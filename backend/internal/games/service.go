// Package games joins ESPN's schedule and live scores to nflverse's game index.
package games

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"quarta-para-dois/backend/internal/espn"
	"quarta-para-dois/backend/internal/nflverse"
	"quarta-para-dois/backend/internal/weather"
)

var ErrNotFound = errors.New("game not found")

type Game struct {
	GameID    string `json:"game_id"`
	ESPNID    string `json:"espn_id"`
	Season    int    `json:"season"`
	Week      int    `json:"week"`
	GameType  string `json:"game_type"`
	Kickoff   string `json:"kickoff"` // RFC3339 UTC, "" if unknown
	Status    string `json:"status"`  // scheduled | in_progress | final, or "" if unknown
	HomeTeam  string `json:"home_team"`
	AwayTeam  string `json:"away_team"`
	HomeScore *int   `json:"home_score"`
	AwayScore *int   `json:"away_score"`
	Stadium   string `json:"stadium"`
	Location  string `json:"location"`
	Indoor    bool   `json:"indoor"`
	Roof      string `json:"roof,omitempty"`
	Surface   string `json:"surface,omitempty"`
	StadiumID string `json:"stadium_id,omitempty"`

	HomeRecord *Record    `json:"home_record,omitempty"`
	AwayRecord *Record    `json:"away_record,omitempty"`
	LineScore  *LineScore `json:"linescore,omitempty"` // nil before kickoff
	Broadcast  string     `json:"broadcast,omitempty"`
	Leaders    []Leader   `json:"leaders,omitempty"`
	Odds       *Odds      `json:"odds,omitempty"`
	HomeColor  *TeamColor `json:"home_color,omitempty"`
	AwayColor  *TeamColor `json:"away_color,omitempty"`
	Period     int        `json:"period,omitempty"` // in_progress only
	Clock      string     `json:"clock,omitempty"`  // in_progress only
}

type Record struct {
	Total string `json:"total"`
	Home  string `json:"home"`
	Away  string `json:"away"`
}

type LineScore struct {
	Home []int `json:"home"`
	Away []int `json:"away"`
}

// Leader is a statistical leader: of the game once it has started, of the season before.
type Leader struct {
	Category string `json:"category"` // pass | rush | rec
	Scope    string `json:"scope"`    // game | season
	Name     string `json:"name"`
	Position string `json:"position"`
	Jersey   string `json:"jersey"`
	Team     string `json:"team"`
	Summary  string `json:"summary"`
}

// TeamColor is hex without '#'.
type TeamColor struct {
	Primary   string `json:"primary"`
	Alternate string `json:"alternate"`
}

type IndexSource interface {
	GameIndex(ctx context.Context) (*nflverse.GameIndex, error)
}

type ESPNSource interface {
	Scoreboard(ctx context.Context, season, seasonType, week int) ([]espn.Event, error)
	TeamSchedule(ctx context.Context, nflverseAbbr string, season int) ([]espn.Event, error)
	Summary(ctx context.Context, espnID string) (espn.Summary, error)
}

type InjurySource interface {
	Injuries(ctx context.Context, season int) ([]nflverse.Injury, error)
}

type WeatherSource interface {
	Hourly(ctx context.Context, q weather.Query, ttl time.Duration) ([]weather.Hour, error)
}

type Service struct {
	ix    IndexSource
	es    ESPNSource
	inj   InjurySource
	wx    WeatherSource
	plays PlaysSource
	now   func() time.Time
}

func NewService(ix IndexSource, es ESPNSource, inj InjurySource, wx WeatherSource, plays PlaysSource) *Service {
	return &Service{ix: ix, es: es, inj: inj, wx: wx, plays: plays, now: time.Now}
}

func (s *Service) Seasons(ctx context.Context) ([]int, error) {
	ix, err := s.ix.GameIndex(ctx)
	if err != nil {
		return nil, err
	}
	return ix.Seasons(), nil
}

func (s *Service) Weeks(ctx context.Context, season int) ([]int, error) {
	ix, err := s.ix.GameIndex(ctx)
	if err != nil {
		return nil, err
	}
	return ix.Weeks(season), nil
}

func (s *Service) Week(ctx context.Context, season, week int) ([]Game, error) {
	ix, err := s.ix.GameIndex(ctx)
	if err != nil {
		return nil, err
	}
	events, err := s.weekEvents(ctx, ix, season, week)
	if err != nil {
		return nil, err
	}
	return s.withClosingOdds(ctx, toGames(ix, events, season, week)), nil
}

// Game finds one game with a single scoreboard request for its week. A game games.csv knows
// is still returned from games.csv alone when ESPN can't provide it (no ESPN id, ESPN down,
// or the event missing from the scoreboard).
func (s *Service) Game(ctx context.Context, gameID string) (Game, error) {
	ix, err := s.ix.GameIndex(ctx)
	if err != nil {
		return Game{}, err
	}

	if ref, ok := ix.ByGameID(gameID); ok {
		if ref.ESPNID == "" {
			return fromRef(ref, s.now()), nil
		}
		events, err := s.weekEvents(ctx, ix, ref.Season, ref.Week)
		if err != nil {
			slog.Warn("ESPN scoreboard unavailable; using games.csv", "game_id", gameID, "err", err)
			return fromRef(ref, s.now()), nil
		}
		for _, e := range events {
			if e.ID == ref.ESPNID {
				return toGame(ix, e, ref.Season, ref.Week), nil
			}
		}
		return fromRef(ref, s.now()), nil
	}

	// Not in games.csv yet: it may still be a game ESPN lists under a fallback ID.
	season, week, ok := nflverse.ParseGameID(gameID)
	if !ok {
		return Game{}, ErrNotFound
	}
	events, err := s.weekEvents(ctx, ix, season, week)
	if err != nil {
		return Game{}, err
	}
	for _, g := range toGames(ix, events, season, week) {
		if g.GameID == gameID {
			return g, nil
		}
	}
	return Game{}, ErrNotFound
}

func (s *Service) TeamGames(ctx context.Context, abbr string, season int) ([]Game, error) {
	ix, err := s.ix.GameIndex(ctx)
	if err != nil {
		return nil, err
	}
	events, err := s.es.TeamSchedule(ctx, abbr, season)
	if err != nil {
		return nil, err
	}
	out := make([]Game, 0, len(events))
	for _, e := range events {
		out = append(out, toGame(ix, e, season, e.Week))
	}
	return out, nil
}

// weekEvents loads one week's ESPN scoreboard. A regular-season week that games.csv
// doesn't list yet is still asked for, so a newly published week isn't empty.
func (s *Service) weekEvents(ctx context.Context, ix *nflverse.GameIndex, season, week int) ([]espn.Event, error) {
	seasonType, espnWeek, ok := ix.ESPNWeek(season, week)
	if !ok {
		if week < 1 || week > 18 {
			return nil, ErrNotFound
		}
		seasonType, espnWeek = 2, week
	}
	return s.es.Scoreboard(ctx, season, seasonType, espnWeek)
}

func toGames(ix *nflverse.GameIndex, events []espn.Event, season, week int) []Game {
	out := make([]Game, 0, len(events))
	for _, e := range events {
		out = append(out, toGame(ix, e, season, week))
	}
	return out
}

// toGame builds a Game from an ESPN event. When games.csv knows the event, the IDs,
// teams, week and type come from it; otherwise ESPN's data is used as a fallback.
func toGame(ix *nflverse.GameIndex, e espn.Event, season, week int) Game {
	g := baseGame(ix, e, season, week)
	addExtras(&g, e)
	return g
}

func baseGame(ix *nflverse.GameIndex, e espn.Event, season, week int) Game {
	g := Game{
		ESPNID:    e.ID,
		Season:    season,
		Week:      week,
		Status:    string(e.Status),
		HomeScore: e.HomeScore,
		AwayScore: e.AwayScore,
		Stadium:   e.Venue,
		Location:  location(e.City, e.State),
		Indoor:    e.Indoor,
	}
	if !e.Kickoff.IsZero() {
		g.Kickoff = e.Kickoff.UTC().Format(time.RFC3339)
	}

	if ref, ok := ix.ByESPNID(e.ID); ok {
		g.GameID, g.Season, g.Week, g.GameType = ref.GameID, ref.Season, ref.Week, ref.GameType
		g.HomeTeam, g.AwayTeam = ref.HomeTeam, ref.AwayTeam
		g.Roof, g.Surface, g.StadiumID = ref.Roof, ref.Surface, ref.StadiumID
		if g.Stadium == "" {
			g.Stadium = ref.Stadium
		}
		return g
	}

	if e.Week > 0 {
		g.Week = e.Week
	}
	g.HomeTeam, g.AwayTeam = espn.NormalizeAbbr(e.HomeAbbr), espn.NormalizeAbbr(e.AwayAbbr)
	g.GameID = fmt.Sprintf("%d_%02d_%s_%s", g.Season, g.Week, g.AwayTeam, g.HomeTeam)
	return g
}

// addExtras copies ESPN's records, line score, broadcast, leaders, odds, colors and live clock
// onto g (whose teams and score are already set), leaving each one absent when ESPN has nothing for it.
func addExtras(g *Game, e espn.Event) {
	if e.HomeRecord != (espn.Record{}) {
		r := Record(e.HomeRecord)
		g.HomeRecord = &r
	}
	if e.AwayRecord != (espn.Record{}) {
		r := Record(e.AwayRecord)
		g.AwayRecord = &r
	}
	if len(e.HomeLines) > 0 || len(e.AwayLines) > 0 {
		g.LineScore = &LineScore{Home: e.HomeLines, Away: e.AwayLines}
	}
	g.Broadcast = e.Broadcast

	scope := "game"
	if e.Status == espn.StatusScheduled {
		scope = "season"
	}
	for _, l := range e.Leaders {
		g.Leaders = append(g.Leaders, Leader{
			Category: l.Category, Scope: scope, Name: l.Name, Position: l.Position,
			Jersey: l.Jersey, Team: l.Team, Summary: l.Summary,
		})
	}

	if e.HomeColor != (espn.TeamColor{}) {
		c := TeamColor(e.HomeColor)
		g.HomeColor = &c
	}
	if e.AwayColor != (espn.TeamColor{}) {
		c := TeamColor(e.AwayColor)
		g.AwayColor = &c
	}
	if e.Status == espn.StatusInProgress {
		g.Period, g.Clock = e.Period, e.Clock
	}
	started := e.Status != espn.StatusScheduled && e.Status != ""
	g.Odds = buildOdds(e.Odds, *g, started)
}

// fromRef builds a Game from games.csv alone. games.csv has scores only once a game is over,
// so a game past kickoff without scores gets no status rather than a guess.
func fromRef(ref nflverse.GameRef, now time.Time) Game {
	g := Game{
		GameID:    ref.GameID,
		ESPNID:    ref.ESPNID,
		Season:    ref.Season,
		Week:      ref.Week,
		GameType:  ref.GameType,
		HomeTeam:  ref.HomeTeam,
		AwayTeam:  ref.AwayTeam,
		HomeScore: ref.HomeScore,
		AwayScore: ref.AwayScore,
		Stadium:   ref.Stadium,
		Indoor:    ref.Roof == "dome" || ref.Roof == "closed",
		Roof:      ref.Roof,
		Surface:   ref.Surface,
		StadiumID: ref.StadiumID,
	}
	if !ref.Kickoff.IsZero() {
		g.Kickoff = ref.Kickoff.Format(time.RFC3339)
	}
	switch {
	case ref.HomeScore != nil && ref.AwayScore != nil:
		g.Status = string(espn.StatusFinal)
	case ref.Kickoff.After(now):
		g.Status = string(espn.StatusScheduled)
	}
	return g
}

func location(city, state string) string {
	switch {
	case city != "" && state != "":
		return city + ", " + state
	case city != "":
		return city
	}
	return state
}
