package games

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"

	"quarta-para-dois/backend/internal/nflverse"
)

// ErrBoxScoreNotAvailable means ESPN has no box score for the game: it has no ESPN id.
// ESPN failing to answer is a plain error, an upstream failure rather than "not available yet".
var ErrBoxScoreNotAvailable = errors.New("box score not available")

// PlaysSource loads a game's play-by-play, used for per-player EPA.
type PlaysSource interface {
	GamePlays(ctx context.Context, gameID string) ([]nflverse.Play, error)
}

type BoxTeamStat struct {
	Name  string `json:"name"`
	Label string `json:"label"`
	Home  string `json:"home"`
	Away  string `json:"away"`
}

type BoxAthlete struct {
	Name      string   `json:"name"`
	ShortName string   `json:"short_name"`
	Jersey    string   `json:"jersey"`
	Stats     []string `json:"stats"`
	EPA       *float64 `json:"epa"` // null when plays aren't published or the name can't be matched
}

type BoxCategory struct {
	Team     string       `json:"team"`
	Category string       `json:"category"`
	Labels   []string     `json:"labels"`
	Totals   []string     `json:"totals"`
	TotalEPA *float64     `json:"total_epa"`
	Athletes []BoxAthlete `json:"athletes"`
}

type BoxScore struct {
	TeamStats []BoxTeamStat `json:"team_stats"`
	Players   []BoxCategory `json:"players"`
}

// BoxScore is ESPN's box score with each passer, rusher and receiver's EPA from nflverse plays.
// A game without published plays still gets its box score, with every EPA null.
func (s *Service) BoxScore(ctx context.Context, gameID string) (BoxScore, error) {
	g, err := s.Game(ctx, gameID)
	if err != nil {
		return BoxScore{}, err
	}
	if g.ESPNID == "" {
		return BoxScore{}, ErrBoxScoreNotAvailable
	}
	sum, err := s.es.Summary(ctx, g.ESPNID)
	if err != nil {
		return BoxScore{}, fmt.Errorf("ESPN summary for box score: %w", err)
	}

	epa := s.playerEPA(ctx, gameID)
	bs := BoxScore{TeamStats: []BoxTeamStat{}, Players: []BoxCategory{}}
	for _, t := range sum.TeamStats {
		bs.TeamStats = append(bs.TeamStats, BoxTeamStat(t))
	}
	for _, c := range sum.Players {
		out := BoxCategory{
			Team: c.Team, Category: c.Name, Labels: orEmpty(c.Labels), Totals: orEmpty(c.Totals),
			Athletes: make([]BoxAthlete, 0, len(c.Athletes)),
		}
		short := make([]string, len(c.Athletes))
		seen := map[string]int{}
		for i, a := range c.Athletes {
			short[i] = nflverseShortName(a.FirstName, a.LastName)
			seen[short[i]]++
		}
		var total float64
		matched := false
		for i, a := range c.Athletes {
			ba := BoxAthlete{Name: a.Name, ShortName: short[i], Jersey: a.Jersey, Stats: orEmpty(a.Stats)}
			if seen[short[i]] == 1 { // two athletes with one short name can't be told apart
				if v, ok := epa[epaKey{c.Team, c.Name, short[i]}]; ok {
					ba.EPA = &v
					total += v
					matched = true
				}
			}
			out.Athletes = append(out.Athletes, ba)
		}
		if matched {
			out.TotalEPA = &total
		}
		bs.Players = append(bs.Players, out)
	}
	return bs, nil
}

// orEmpty keeps a missing ESPN array an empty JSON array rather than null.
func orEmpty(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}

type epaKey struct{ team, category, name string }

// playerEPA sums play EPA per team, box score category and nflverse short name. It is empty
// when plays aren't published or can't be loaded.
func (s *Service) playerEPA(ctx context.Context, gameID string) map[epaKey]float64 {
	out := map[epaKey]float64{}
	if s.plays == nil {
		return out
	}
	plays, err := s.plays.GamePlays(ctx, gameID)
	if err != nil {
		if !errors.Is(err, nflverse.ErrGameNotFound) {
			slog.Warn("plays unavailable; box score without EPA", "game_id", gameID, "err", err)
		}
		return out
	}
	for _, p := range plays {
		if p.EPA == nil {
			continue
		}
		switch p.PlayType {
		case "pass":
			add(out, p.Posteam, "passing", p.PasserPlayerName, *p.EPA)
			add(out, p.Posteam, "receiving", p.ReceiverPlayerName, *p.EPA)
		case "run":
			add(out, p.Posteam, "rushing", p.RusherPlayerName, *p.EPA)
		}
	}
	return out
}

func add(m map[epaKey]float64, team, category, name string, v float64) {
	if name != "" {
		m[epaKey{team, category, name}] += v
	}
}

// nflverseShortName is how nflverse writes a player: first initial, a dot and the last name
// without its generational suffix ("Pierre", "Strong Jr." -> "P.Strong").
func nflverseShortName(first, last string) string {
	for _, suffix := range []string{" Jr.", " Sr.", " II", " III", " IV"} {
		last = strings.TrimSuffix(last, suffix)
	}
	initial := ""
	if r := []rune(first); len(r) > 0 {
		initial = string(r[0])
	}
	return initial + "." + last
}
