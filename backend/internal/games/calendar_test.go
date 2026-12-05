package games

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"quarta-para-dois/backend/internal/espn"
	"quarta-para-dois/backend/internal/nflverse"
)

// csvIndex builds an index from "game_id,season,type,week,gameday,gametime,away,home,espn" rows.
func csvIndex(t *testing.T, rows ...string) fakeIndex {
	t.Helper()
	body := "game_id,season,game_type,week,gameday,gametime,away_team,home_team,espn\n" + strings.Join(rows, "\n") + "\n"
	ix, err := nflverse.ParseGamesCSV(strings.NewReader(body))
	require.NoError(t, err)
	return fakeIndex{ix}
}

func event(id string, status espn.Status) espn.Event { return espn.Event{ID: id, Status: status} }

// seasonRows: week 6 played, week 7 Thursday game (espn 71) and Sunday game (espn 72), week 8 later.
var seasonRows = []string{
	"2026_06_A_B,2026,REG,6,2026-10-15,20:15,A,B,61",
	"2026_07_C_D,2026,REG,7,2026-10-22,20:15,C,D,71",
	"2026_07_E_F,2026,REG,7,2026-10-25,13:00,E,F,72",
	"2026_08_G_H,2026,REG,8,2026-10-29,20:15,G,H,81",
}

func calendarSvc(t *testing.T, ix fakeIndex, f *fakeESPN, now time.Time) *Service {
	svc := NewService(ix, f, fakeInjuries{}, &fakeWeather{}, nil)
	svc.now = func() time.Time { return now }
	return svc
}

func TestCalendar_2026(t *testing.T) {
	svc := NewService(sampleIndex(t), newFake(t), fakeInjuries{}, &fakeWeather{}, nil)

	weeks, err := svc.Calendar(context.Background(), 2026)
	require.NoError(t, err)

	require.NotEmpty(t, weeks)
	for i := 1; i < len(weeks); i++ {
		assert.Less(t, weeks[i-1].Week, weeks[i].Week)
	}
	var got CalendarWeek
	for _, w := range weeks {
		if w.Week == 6 {
			got = w
		}
	}
	assert.Equal(t, CalendarWeek{Week: 6, Label: "Week 6", StartDate: "2026-10-15", EndDate: "2026-10-19"}, got)
}

func TestCalendar_UsesEasternDates(t *testing.T) {
	// 20:15 ET on the 15th is already the 16th in UTC.
	svc := NewService(csvIndex(t, "2026_06_A_B,2026,REG,6,2026-10-15,20:15,A,B,61"), newFake(t), fakeInjuries{}, &fakeWeather{}, nil)
	weeks, err := svc.Calendar(context.Background(), 2026)
	require.NoError(t, err)
	require.Len(t, weeks, 1)
	assert.Equal(t, "2026-10-15", weeks[0].StartDate)
	assert.Equal(t, "2026-10-15", weeks[0].EndDate)
}

func TestCalendar_PlayoffLabels(t *testing.T) {
	ix := csvIndex(t,
		"2026_19_A_B,2026,WC,19,2027-01-09,16:30,A,B,1",
		"2026_20_C_D,2026,DIV,20,2027-01-16,16:30,C,D,2",
		"2026_21_E_F,2026,CON,21,2027-01-24,15:00,E,F,3",
		"2026_22_G_H,2026,SB,22,2027-02-14,18:30,G,H,4",
	)
	svc := NewService(ix, newFake(t), fakeInjuries{}, &fakeWeather{}, nil)

	weeks, err := svc.Calendar(context.Background(), 2026)
	require.NoError(t, err)

	var labels []string
	for _, w := range weeks {
		labels = append(labels, w.Label)
	}
	assert.Equal(t, []string{"Wild Card", "Divisional", "Conference", "Super Bowl"}, labels)
}

func TestCalendar_UnknownSeasonIsEmpty(t *testing.T) {
	svc := NewService(sampleIndex(t), newFake(t), fakeInjuries{}, &fakeWeather{}, nil)
	weeks, err := svc.Calendar(context.Background(), 1850)
	require.NoError(t, err)
	assert.NotNil(t, weeks)
	assert.Empty(t, weeks)
}

func TestCurrentWeek_FirstGameFinal(t *testing.T) {
	f := newFake(t)
	f.scoreboards[[3]int{2026, 2, 7}] = []espn.Event{event("71", espn.StatusFinal), event("72", espn.StatusScheduled)}
	f.scoreboards[[3]int{2026, 2, 8}] = []espn.Event{event("81", espn.StatusScheduled)}
	svc := calendarSvc(t, csvIndex(t, seasonRows...), f, time.Date(2026, 10, 23, 12, 0, 0, 0, time.UTC))

	cw, err := svc.CurrentWeek(context.Background())
	require.NoError(t, err)
	assert.Equal(t, CurrentWeek{Season: 2026, Week: 7, SeasonType: 2}, cw)
	assert.NotContains(t, f.calls, [3]int{2026, 2, 8}, "weeks starting after now need no ESPN call")
}

func TestCurrentWeek_NotStartedYet(t *testing.T) {
	f := newFake(t)
	f.scoreboards[[3]int{2026, 2, 6}] = []espn.Event{event("61", espn.StatusFinal)}
	f.scoreboards[[3]int{2026, 2, 7}] = []espn.Event{event("71", espn.StatusScheduled), event("72", espn.StatusScheduled)}
	// Thursday night's kickoff has passed but ESPN still lists the game as scheduled.
	svc := calendarSvc(t, csvIndex(t, seasonRows...), f, time.Date(2026, 10, 23, 12, 0, 0, 0, time.UTC))

	cw, err := svc.CurrentWeek(context.Background())
	require.NoError(t, err)
	assert.Equal(t, CurrentWeek{Season: 2026, Week: 6, SeasonType: 2}, cw)
}

func TestCurrentWeek_FirstGameMissingFromESPNIsNotFinal(t *testing.T) {
	f := newFake(t)
	f.scoreboards[[3]int{2026, 2, 6}] = []espn.Event{event("61", espn.StatusFinal)}
	f.scoreboards[[3]int{2026, 2, 7}] = []espn.Event{event("72", espn.StatusFinal)}
	svc := calendarSvc(t, csvIndex(t, seasonRows...), f, time.Date(2026, 10, 26, 12, 0, 0, 0, time.UTC))

	cw, err := svc.CurrentWeek(context.Background())
	require.NoError(t, err)
	assert.Equal(t, 6, cw.Week)
}

func TestCurrentWeek_Offseason(t *testing.T) {
	ix := csvIndex(t,
		"2025_18_A_B,2025,REG,18,2026-01-04,13:00,A,B,11",
		"2025_19_C_D,2025,WC,19,2026-01-10,16:30,C,D,12",
		"2025_22_E_F,2025,SB,22,2026-02-08,18:30,E,F,13",
		"2026_01_G_H,2026,REG,1,2026-09-10,20:20,G,H,21",
	)
	f := newFake(t)
	f.scoreboards[[3]int{2026, 2, 1}] = []espn.Event{event("21", espn.StatusScheduled)}
	svc := calendarSvc(t, ix, f, time.Date(2026, 9, 11, 12, 0, 0, 0, time.UTC))

	cw, err := svc.CurrentWeek(context.Background())
	require.NoError(t, err)
	assert.Equal(t, CurrentWeek{Season: 2025, Week: 22, SeasonType: 3}, cw)
}

func TestCurrentWeek_PostseasonSeasonType(t *testing.T) {
	ix := csvIndex(t,
		"2026_18_A_B,2026,REG,18,2027-01-03,13:00,A,B,11",
		"2026_19_C_D,2026,WC,19,2027-01-09,16:30,C,D,12",
	)
	f := newFake(t)
	f.scoreboards[[3]int{2026, 3, 1}] = []espn.Event{event("12", espn.StatusFinal)}
	svc := calendarSvc(t, ix, f, time.Date(2027, 1, 10, 12, 0, 0, 0, time.UTC))

	cw, err := svc.CurrentWeek(context.Background())
	require.NoError(t, err)
	assert.Equal(t, CurrentWeek{Season: 2026, Week: 19, SeasonType: 3}, cw)
}

func TestCurrentWeek_ESPNErrorIsReturned(t *testing.T) {
	f := newFake(t)
	f.err = assert.AnError
	svc := calendarSvc(t, csvIndex(t, seasonRows...), f, time.Date(2026, 10, 23, 12, 0, 0, 0, time.UTC))

	_, err := svc.CurrentWeek(context.Background())
	assert.ErrorIs(t, err, assert.AnError)
}
