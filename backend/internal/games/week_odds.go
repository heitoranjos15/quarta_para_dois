package games

import (
	"context"
	"log/slog"
	"time"

	"golang.org/x/sync/errgroup"

	"quarta-para-dois/backend/internal/espn"
)

// closingOddsConcurrency caps the summary requests one week list makes at once.
const closingOddsConcurrency = 4

// closingOddsTimeout bounds each closing-odds summary, so a hanging ESPN can't stall the week list.
var closingOddsTimeout = 3 * time.Second

// withClosingOdds fills in the closing odds of final games, which ESPN's scoreboard no longer
// carries, from each game's summary. A summary that fails or takes longer than closingOddsTimeout
// leaves that game without odds.
func (s *Service) withClosingOdds(ctx context.Context, games []Game) []Game {
	var g errgroup.Group
	g.SetLimit(closingOddsConcurrency)
	for i := range games {
		game := &games[i]
		if game.Status != string(espn.StatusFinal) || game.Odds != nil || game.ESPNID == "" {
			continue
		}
		g.Go(func() error {
			ctx, cancel := context.WithTimeout(ctx, closingOddsTimeout)
			defer cancel()
			sum, err := s.es.Summary(ctx, game.ESPNID)
			if err != nil {
				slog.Warn("ESPN summary unavailable; game without closing odds", "game_id", game.GameID, "err", err)
				return nil
			}
			game.Odds = buildOdds(sum.Odds, *game, true)
			return nil
		})
	}
	_ = g.Wait() // the workers never return an error
	return games
}
