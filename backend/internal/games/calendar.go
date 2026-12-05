package games

import (
	"context"
	"fmt"
	"time"

	"quarta-para-dois/backend/internal/espn"
	"quarta-para-dois/backend/internal/nflverse"
)

// CalendarWeek is one week of a season: its label and the Eastern-time dates of its games.
type CalendarWeek struct {
	Week      int    `json:"week"`
	Label     string `json:"label"`
	StartDate string `json:"start_date"` // YYYY-MM-DD, America/New_York
	EndDate   string `json:"end_date"`   // YYYY-MM-DD, America/New_York
}

// CurrentWeek is the week the scoreboard opens on.
type CurrentWeek struct {
	Season     int `json:"season"`
	Week       int `json:"week"`
	SeasonType int `json:"season_type"` // 2 regular season, 3 postseason
}

var easternZone = func() *time.Location {
	loc, err := time.LoadLocation("America/New_York")
	if err != nil {
		panic(err) // nflverse embeds time/tzdata, so this is unreachable
	}
	return loc
}()

func weekLabel(gameType string, week int) string {
	switch gameType {
	case "WC":
		return "Wild Card"
	case "DIV":
		return "Divisional"
	case "CON":
		return "Conference"
	case "SB":
		return "Super Bowl"
	}
	return fmt.Sprintf("Week %d", week)
}

func seasonType(gameType string) int {
	if gameType == "REG" {
		return 2
	}
	return 3
}

// Calendar lists a season's weeks ascending, with each week's first and last game date.
// A week whose kickoffs are all unknown has empty dates.
func (s *Service) Calendar(ctx context.Context, season int) ([]CalendarWeek, error) {
	ix, err := s.ix.GameIndex(ctx)
	if err != nil {
		return nil, err
	}
	out := []CalendarWeek{}
	for _, week := range ix.Weeks(season) {
		refs := ix.WeekGames(season, week)
		cw := CalendarWeek{Week: week, Label: weekLabel(refs[0].GameType, week)}
		if first, last, ok := kickoffRange(refs); ok {
			cw.StartDate = first.In(easternZone).Format("2006-01-02")
			cw.EndDate = last.In(easternZone).Format("2006-01-02")
		}
		out = append(out, cw)
	}
	return out, nil
}

func kickoffRange(refs []nflverse.GameRef) (first, last time.Time, ok bool) {
	for _, r := range refs {
		if r.Kickoff.IsZero() {
			continue
		}
		if !ok || r.Kickoff.Before(first) {
			first = r.Kickoff
		}
		if !ok || r.Kickoff.After(last) {
			last = r.Kickoff
		}
		ok = true
	}
	return first, last, ok
}

// CurrentWeek is the latest week of the latest season whose first game is final. Weeks
// that haven't kicked off yet are skipped without asking ESPN. Before any game of the
// latest season is final it falls back to the previous season's last week.
func (s *Service) CurrentWeek(ctx context.Context) (CurrentWeek, error) {
	ix, err := s.ix.GameIndex(ctx)
	if err != nil {
		return CurrentWeek{}, err
	}
	seasons := ix.Seasons()
	if len(seasons) == 0 {
		return CurrentWeek{}, ErrNotFound
	}
	latest := seasons[len(seasons)-1]

	weeks := ix.Weeks(latest)
	now := s.now()
	for i := len(weeks) - 1; i >= 0; i-- {
		refs := ix.WeekGames(latest, weeks[i])
		first, ok := earliest(refs)
		if ok && first.Kickoff.After(now) {
			continue
		}
		final, err := s.firstGameFinal(ctx, ix, latest, weeks[i], first)
		if err != nil {
			return CurrentWeek{}, err
		}
		if final {
			return CurrentWeek{Season: latest, Week: weeks[i], SeasonType: seasonType(first.GameType)}, nil
		}
	}

	if len(seasons) < 2 {
		return CurrentWeek{}, ErrNotFound
	}
	prev := seasons[len(seasons)-2]
	prevWeeks := ix.Weeks(prev)
	last := prevWeeks[len(prevWeeks)-1]
	return CurrentWeek{Season: prev, Week: last, SeasonType: seasonType(ix.WeekGames(prev, last)[0].GameType)}, nil
}

// earliest is the week's earliest-kickoff game, or its first listed game when no kickoff is known.
func earliest(refs []nflverse.GameRef) (nflverse.GameRef, bool) {
	best, ok := refs[0], false
	for _, r := range refs {
		if r.Kickoff.IsZero() {
			continue
		}
		if !ok || r.Kickoff.Before(best.Kickoff) {
			best, ok = r, true
		}
	}
	return best, ok
}

func (s *Service) firstGameFinal(ctx context.Context, ix *nflverse.GameIndex, season, week int, first nflverse.GameRef) (bool, error) {
	events, err := s.weekEvents(ctx, ix, season, week)
	if err != nil {
		return false, err
	}
	for _, e := range events {
		if e.ID == first.ESPNID && first.ESPNID != "" {
			return e.Status == espn.StatusFinal, nil
		}
	}
	return false, nil
}
