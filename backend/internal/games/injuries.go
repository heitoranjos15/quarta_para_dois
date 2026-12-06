package games

import (
	"context"
	"errors"
	"log/slog"
	"slices"
	"strings"

	"quarta-para-dois/backend/internal/espn"
	"quarta-para-dois/backend/internal/nflverse"
)

type ReportedPlayer struct {
	Name           string `json:"name"`
	Position       string `json:"position"`
	Injury         string `json:"injury"`          // report injury, else practice injury
	ReportStatus   string `json:"report_status"`   // Out | Doubtful | Questionable | ""
	PracticeStatus string `json:"practice_status"` // practice participation, "" when none
}

type InjuryReport struct {
	Status string           `json:"status"` // "available" | "not_published" | "not_available"
	Home   []ReportedPlayer `json:"home"`   // never null
	Away   []ReportedPlayer `json:"away"`   // never null
}

type InGamePlayer struct {
	Player        string `json:"player"`
	Quarter       int    `json:"quarter"`
	Clock         string `json:"clock"`
	Returned      bool   `json:"returned"`
	ReturnQuarter int    `json:"return_quarter"`
	ReturnClock   string `json:"return_clock"`
}

type InGameInjuries struct {
	Home []InGamePlayer `json:"home"` // never null
	Away []InGamePlayer `json:"away"` // never null
}

type GameInjuries struct {
	Report InjuryReport    `json:"report"`
	InGame *InGameInjuries `json:"in_game"` // null before kickoff or when ESPN can't provide play text
}

// Injuries combines the weekly injury report with injuries noted in the game's play text.
// ESPN trouble only leaves in_game null; the injury source failing is an error.
func (s *Service) Injuries(ctx context.Context, gameID string) (GameInjuries, error) {
	g, err := s.Game(ctx, gameID)
	if err != nil {
		return GameInjuries{}, err
	}
	report, err := s.injuryReport(ctx, g)
	if err != nil {
		return GameInjuries{}, err
	}
	return GameInjuries{Report: report, InGame: s.inGameInjuries(ctx, g)}, nil
}

func (s *Service) injuryReport(ctx context.Context, g Game) (InjuryReport, error) {
	report := InjuryReport{Home: []ReportedPlayer{}, Away: []ReportedPlayer{}}
	rows, err := s.inj.Injuries(ctx, g.Season)
	switch {
	case errors.Is(err, nflverse.ErrInjuriesNotAvailable):
		report.Status = "not_available"
		return report, nil
	case errors.Is(err, nflverse.ErrInjuriesNotPublished):
		report.Status = "not_published"
		return report, nil
	case err != nil:
		return report, err
	}

	for _, r := range rows {
		if r.Season != g.Season || r.Week != g.Week {
			continue
		}
		p := ReportedPlayer{
			Name:           r.Name,
			Position:       r.Position,
			Injury:         cmpFirst(r.ReportInjury, r.PracticeInjury),
			ReportStatus:   r.ReportStatus,
			PracticeStatus: r.PracticeStatus,
		}
		switch r.Team {
		case g.HomeTeam:
			report.Home = append(report.Home, p)
		case g.AwayTeam:
			report.Away = append(report.Away, p)
		}
	}
	report.Status = "available"
	if len(report.Home) == 0 && len(report.Away) == 0 {
		report.Status = "not_published"
	}
	sortReported(report.Home)
	sortReported(report.Away)
	return report, nil
}

func cmpFirst(a, b string) string {
	if a != "" {
		return a
	}
	return b
}

func statusRank(status string) int {
	switch status {
	case "Out":
		return 0
	case "Doubtful":
		return 1
	case "Questionable":
		return 2
	case "":
		return 4
	}
	return 3
}

func sortReported(ps []ReportedPlayer) {
	slices.SortStableFunc(ps, func(a, b ReportedPlayer) int {
		if c := statusRank(a.ReportStatus) - statusRank(b.ReportStatus); c != 0 {
			return c
		}
		return strings.Compare(a.Name, b.Name)
	})
}

func (s *Service) inGameInjuries(ctx context.Context, g Game) *InGameInjuries {
	if g.ESPNID == "" || (g.Status != string(espn.StatusInProgress) && g.Status != string(espn.StatusFinal)) {
		return nil
	}
	sum, err := s.es.Summary(ctx, g.ESPNID)
	if err != nil {
		slog.Warn("ESPN summary unavailable; injuries without in-game section", "game_id", g.GameID, "err", err)
		return nil
	}
	if len(sum.Plays) == 0 {
		return nil // no play text yet: unknown, not "no injuries"
	}
	out := &InGameInjuries{Home: []InGamePlayer{}, Away: []InGamePlayer{}}
	for _, inj := range espn.ParseInGameInjuries(sum.Plays) {
		p := InGamePlayer{
			Player: inj.Player, Quarter: inj.Quarter, Clock: inj.Clock,
			Returned: inj.Returned, ReturnQuarter: inj.ReturnQuarter, ReturnClock: inj.ReturnClock,
		}
		switch espn.NormalizeAbbr(inj.Team) {
		case g.HomeTeam:
			out.Home = append(out.Home, p)
		case g.AwayTeam:
			out.Away = append(out.Away, p)
		}
	}
	return out
}
