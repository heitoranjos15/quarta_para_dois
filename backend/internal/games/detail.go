package games

import (
	"context"
	"log/slog"
	"math"

	"quarta-para-dois/backend/internal/espn"
)

type Official struct {
	Name     string `json:"name"`
	Position string `json:"position"`
}

type OddsLine struct {
	Open  *float64 `json:"open"`
	Close *float64 `json:"close"`
}

// OddsResult is how a final game landed against its closing lines.
type OddsResult struct {
	Favorite    string `json:"favorite"`     // team abbr; "" for pick'em
	FavoriteWon *bool  `json:"favorite_won"` // nil for pick'em or a tie
	Spread      string `json:"spread"`       // "covered" | "not_covered" | "push" | "" (pick'em)
	Total       string `json:"total"`        // "over" | "under" | "push"
}

type Odds struct {
	Provider      string      `json:"provider"`
	Closed        bool        `json:"closed"` // true once the game has started: Close is the closing line; else it's the current line
	Spread        OddsLine    `json:"spread"` // home team's line
	Total         OddsLine    `json:"total"`
	MoneylineHome OddsLine    `json:"moneyline_home"`
	MoneylineAway OddsLine    `json:"moneyline_away"`
	Result        *OddsResult `json:"result"` // final games only
}

type GameDetail struct {
	Game
	Officials []Official `json:"officials"` // never null; [] until announced
	Odds      *Odds      `json:"odds"`
}

// GameDetail is Game plus ESPN's officials and odds. ESPN trouble never fails the request:
// the game is returned with no officials and no odds.
func (s *Service) GameDetail(ctx context.Context, gameID string) (GameDetail, error) {
	g, err := s.Game(ctx, gameID)
	if err != nil {
		return GameDetail{}, err
	}
	d := GameDetail{Game: g, Officials: []Official{}}
	if g.ESPNID == "" {
		slog.Warn("no ESPN id; game detail without officials and odds", "game_id", gameID)
		return d, nil
	}
	sum, err := s.es.Summary(ctx, g.ESPNID)
	if err != nil {
		slog.Warn("ESPN summary unavailable; game detail without officials and odds", "game_id", gameID, "err", err)
		return d, nil
	}

	for _, o := range sum.Officials {
		d.Officials = append(d.Officials, Official{Name: o.Name, Position: o.Position})
	}
	if d.Surface == "" && sum.VenueGrass != nil {
		d.Surface = "artificial"
		if *sum.VenueGrass {
			d.Surface = "grass"
		}
	}
	if d.Roof == "" && g.Status == string(espn.StatusFinal) && sum.VenueIndoor != nil {
		d.Indoor = *sum.VenueIndoor
	}
	d.Odds = buildOdds(sum.Odds, g, sum.Status != espn.StatusScheduled && sum.Status != "")
	return d, nil
}

func buildOdds(o *espn.Odds, g Game, started bool) *Odds {
	if o == nil {
		return nil
	}
	out := &Odds{
		Provider:      o.Provider,
		Closed:        started,
		Spread:        OddsLine(o.SpreadHome),
		Total:         OddsLine(o.Total),
		MoneylineHome: OddsLine(o.MoneylineHome),
		MoneylineAway: OddsLine(o.MoneylineAway),
	}
	spread, total := finalLine(o.SpreadHome), finalLine(o.Total)
	if g.Status == string(espn.StatusFinal) && g.HomeScore != nil && g.AwayScore != nil && spread != nil && total != nil {
		r := oddsResult(*spread, *total, g.HomeTeam, g.AwayTeam, *g.HomeScore, *g.AwayScore)
		out.Result = &r
	}
	return out
}

// finalLine is the closing line, or the opening one when no close was recorded.
func finalLine(l espn.Line) *float64 {
	if l.Close != nil {
		return l.Close
	}
	return l.Open
}

// oddsResult grades a finished game against the home spread (negative: home favored) and total.
func oddsResult(spreadHome, total float64, home, away string, homeScore, awayScore int) OddsResult {
	var r OddsResult
	switch pts := float64(homeScore + awayScore); {
	case pts > total:
		r.Total = "over"
	case pts < total:
		r.Total = "under"
	default:
		r.Total = "push"
	}
	if spreadHome == 0 {
		return r
	}

	favMargin := float64(homeScore - awayScore)
	r.Favorite = home
	if spreadHome > 0 {
		r.Favorite, favMargin = away, -favMargin
	}
	if favMargin != 0 {
		won := favMargin > 0
		r.FavoriteWon = &won
	}
	switch line := math.Abs(spreadHome); {
	case favMargin > line:
		r.Spread = "covered"
	case favMargin == line:
		r.Spread = "push"
	default:
		r.Spread = "not_covered"
	}
	return r
}
