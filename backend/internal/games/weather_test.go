package games

import (
	"context"
	"encoding/csv"
	"errors"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"quarta-para-dois/backend/internal/espn"
	"quarta-para-dois/backend/internal/nflverse"
	"quarta-para-dois/backend/internal/weather"
)

type queryCall struct {
	q   weather.Query
	ttl time.Duration
}

// fakeWeather records every query and serves the canned hours (or error).
type fakeWeather struct {
	hours []weather.Hour
	err   error
	calls []queryCall
}

func (f *fakeWeather) Hourly(_ context.Context, q weather.Query, ttl time.Duration) ([]weather.Hour, error) {
	f.calls = append(f.calls, queryCall{q, ttl})
	return f.hours, f.err
}

func fiveHours() []weather.Hour {
	start := time.Date(2026, 10, 19, 0, 0, 0, 0, time.UTC)
	out := make([]weather.Hour, 5)
	for i := range out {
		out[i] = weather.Hour{Time: start.Add(time.Duration(i) * time.Hour), Condition: "clear", TemperatureF: 48, WindMph: 6, GustsMph: 12}
	}
	return out
}

var weatherNow = time.Date(2026, 12, 4, 19, 25, 0, 0, time.UTC)

// weatherIndex is games_sample.csv's row `gameID` with the named columns overwritten.
func weatherIndex(t *testing.T, gameID string, edits map[string]string) fakeIndex {
	t.Helper()
	raw, err := os.ReadFile("../nflverse/testdata/games_sample.csv")
	require.NoError(t, err)
	rows, err := csv.NewReader(strings.NewReader(string(raw))).ReadAll()
	require.NoError(t, err)
	col := map[string]int{}
	for i, h := range rows[0] {
		col[h] = i
	}
	out := [][]string{rows[0]}
	for _, r := range rows[1:] {
		if r[0] != gameID {
			continue
		}
		for k, v := range edits {
			i, ok := col[k]
			require.True(t, ok, k)
			r[i] = v
		}
		out = append(out, r)
	}
	require.Len(t, out, 2)
	var sb strings.Builder
	require.NoError(t, csv.NewWriter(&sb).WriteAll(out))
	ix, err := nflverse.ParseGamesCSV(strings.NewReader(sb.String()))
	require.NoError(t, err)
	return fakeIndex{ix}
}

func weatherService(t *testing.T, ix fakeIndex, wx WeatherSource) *Service {
	t.Helper()
	svc := NewService(ix, newFake(t), fakeInjuries{}, wx, nil)
	svc.now = func() time.Time { return weatherNow }
	return svc
}

func TestWeather_OutdoorFinal(t *testing.T) {
	wx := &fakeWeather{hours: fiveHours()}
	svc := weatherService(t, sampleIndex(t), wx)

	got, err := svc.Weather(context.Background(), "2026_06_DAL_GB")

	require.NoError(t, err)
	require.Len(t, wx.calls, 1)
	c, _ := weather.StadiumCoord("GNB00")
	assert.Equal(t, weather.Query{
		Coord: c,
		From:  time.Date(2026, 10, 19, 0, 0, 0, 0, time.UTC),
		To:    time.Date(2026, 10, 19, 4, 0, 0, 0, time.UTC),
	}, wx.calls[0].q)
	assert.Equal(t, 30*24*time.Hour, wx.calls[0].ttl)
	assert.Equal(t, "available", got.Status)
	assert.Equal(t, "observed", got.Source)
	assert.False(t, got.RoofPending)
	assert.NotEmpty(t, got.Summary)
	assert.Len(t, got.Hours, 5)
}

func TestWeather_Dome(t *testing.T) {
	wx := &fakeWeather{hours: fiveHours()}
	svc := weatherService(t, weatherIndex(t, "2026_06_DAL_GB", map[string]string{"roof": "dome"}), wx)

	got, err := svc.Weather(context.Background(), "2026_06_DAL_GB")

	require.NoError(t, err)
	assert.Equal(t, "indoors", got.Status)
	assert.Empty(t, got.Source)
	assert.NotNil(t, got.Hours)
	assert.Empty(t, got.Hours)
	assert.Empty(t, wx.calls)
}

func TestWeather_FinalWithoutRoofUsesESPNIndoor(t *testing.T) {
	wx := &fakeWeather{hours: fiveHours()}
	ix := weatherIndex(t, "2026_06_DAL_GB", map[string]string{"roof": ""})
	svc := NewService(ix, summaryFake{fakeESPN: newFake(t), summary: espn.Summary{Status: espn.StatusFinal, VenueIndoor: bptr(true)}}, fakeInjuries{}, wx, nil)
	svc.now = func() time.Time { return weatherNow }

	got, err := svc.Weather(context.Background(), "2026_06_DAL_GB")

	require.NoError(t, err)
	assert.Equal(t, "indoors", got.Status)
	assert.Empty(t, wx.calls)
}

func TestWeather_RetractableRoofPending(t *testing.T) {
	wx := &fakeWeather{hours: fiveHours()}
	ix := weatherIndex(t, "2026_15_ATL_WAS", map[string]string{"roof": "", "stadium_id": "ATL97", "gameday": "2026-12-10"})
	svc := weatherService(t, ix, wx)

	got, err := svc.Weather(context.Background(), "2026_15_ATL_WAS")

	require.NoError(t, err)
	assert.Equal(t, "available", got.Status)
	assert.Equal(t, "forecast", got.Source)
	assert.True(t, got.RoofPending)
	require.Len(t, wx.calls, 1)
	assert.Equal(t, time.Hour, wx.calls[0].ttl)
	c, _ := weather.StadiumCoord("ATL97")
	assert.Equal(t, c, wx.calls[0].q.Coord)
}

func TestWeather_TooFarAhead(t *testing.T) {
	wx := &fakeWeather{hours: fiveHours()}
	ix := weatherIndex(t, "2026_15_ATL_WAS", map[string]string{"gameday": "2026-12-24"})
	svc := weatherService(t, ix, wx)

	got, err := svc.Weather(context.Background(), "2026_15_ATL_WAS")

	require.NoError(t, err)
	assert.Equal(t, "not_yet", got.Status)
	assert.NotNil(t, got.Hours)
	assert.Empty(t, wx.calls)
}

func TestWeather_ForecastHorizon(t *testing.T) {
	cases := []struct {
		name, gameday, gametime string // gametime is ET (UTC-5 in December)
		status                  string
		queries                 int
	}{
		{"kickoff 2026-12-20T18:00Z is past the horizon", "2026-12-20", "13:00", "not_yet", 0},
		{"kickoff 2026-12-19T17:00Z is the last day", "2026-12-19", "12:00", "available", 1},
		{"window ending 2026-12-20T02:00Z crosses it", "2026-12-19", "17:00", "not_yet", 0},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			wx := &fakeWeather{hours: fiveHours()}
			ix := weatherIndex(t, "2026_15_ATL_WAS", map[string]string{"gameday": c.gameday, "gametime": c.gametime})
			svc := weatherService(t, ix, wx)

			got, err := svc.Weather(context.Background(), "2026_15_ATL_WAS")

			require.NoError(t, err)
			assert.Equal(t, c.status, got.Status)
			assert.Len(t, wx.calls, c.queries)
		})
	}
}

func TestWeather_OldGameUsesArchive(t *testing.T) {
	wx := &fakeWeather{hours: fiveHours()}
	ix := weatherIndex(t, "2026_06_DAL_GB", map[string]string{"gameday": "2024-09-08", "gametime": "13:00", "espn": ""})
	svc := weatherService(t, ix, wx)

	got, err := svc.Weather(context.Background(), "2026_06_DAL_GB")

	require.NoError(t, err)
	assert.Equal(t, "available", got.Status)
	require.Len(t, wx.calls, 1)
	assert.True(t, wx.calls[0].q.Archive)
}

func TestWeather_UnknownStadium(t *testing.T) {
	wx := &fakeWeather{hours: fiveHours()}
	svc := weatherService(t, weatherIndex(t, "2026_06_DAL_GB", map[string]string{"stadium_id": "ZZZ99"}), wx)

	got, err := svc.Weather(context.Background(), "2026_06_DAL_GB")

	require.NoError(t, err)
	assert.Equal(t, "not_available", got.Status)
	assert.NotNil(t, got.Hours)
	assert.Empty(t, wx.calls)
}

func TestWeather_UpstreamError(t *testing.T) {
	wx := &fakeWeather{err: errors.New("open-meteo down")}
	svc := weatherService(t, sampleIndex(t), wx)

	got, err := svc.Weather(context.Background(), "2026_06_DAL_GB")

	require.NoError(t, err)
	assert.Equal(t, "not_available", got.Status)
	assert.Empty(t, got.Source)
	assert.NotNil(t, got.Hours)
}

func TestWeather_NoHoursIsNotAvailable(t *testing.T) {
	svc := weatherService(t, sampleIndex(t), &fakeWeather{})

	got, err := svc.Weather(context.Background(), "2026_06_DAL_GB")

	require.NoError(t, err)
	assert.Equal(t, "not_available", got.Status)
	assert.NotNil(t, got.Hours)
}

func TestWeather_InProgressNotCached(t *testing.T) {
	wx := &fakeWeather{hours: fiveHours()}
	f := newFake(t)
	for i := range f.scoreboards[[3]int{2026, 2, 6}] {
		f.scoreboards[[3]int{2026, 2, 6}][i].Status = espn.StatusInProgress
	}
	svc := NewService(sampleIndex(t), f, fakeInjuries{}, wx, nil)
	svc.now = func() time.Time { return weatherNow }

	got, err := svc.Weather(context.Background(), "2026_06_DAL_GB")

	require.NoError(t, err)
	assert.Equal(t, "available", got.Status)
	assert.Equal(t, "forecast", got.Source)
	require.Len(t, wx.calls, 1)
	assert.Zero(t, wx.calls[0].ttl)
}

func TestWeather_GameNotFound(t *testing.T) {
	svc := weatherService(t, sampleIndex(t), &fakeWeather{})
	_, err := svc.Weather(context.Background(), "2026_06_XXX_YYY")
	assert.ErrorIs(t, err, ErrNotFound)
}

// countingSummary counts ESPN summary downloads on top of the shared fakeESPN.
type countingSummary struct {
	*fakeESPN
	summary espn.Summary
	n       *int
}

func (f countingSummary) Summary(context.Context, string) (espn.Summary, error) {
	*f.n++
	return f.summary, nil
}

// A retractable roof with no decision is pending whatever the weather status is.
func TestWeather_RoofPendingOnEveryStatus(t *testing.T) {
	cases := []struct {
		name   string
		edits  map[string]string
		status string
	}{
		{"not_yet", map[string]string{"roof": "", "stadium_id": "ATL97", "gameday": "2026-12-24"}, "not_yet"},
		{"not_available", map[string]string{"roof": "", "stadium_id": "ZZZ99", "gameday": "2026-12-10"}, "not_available"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			svc := weatherService(t, weatherIndex(t, "2026_15_ATL_WAS", c.edits), &fakeWeather{hours: fiveHours()})

			got, err := svc.Weather(context.Background(), "2026_15_ATL_WAS")

			require.NoError(t, err)
			assert.Equal(t, c.status, got.Status)
			assert.True(t, got.RoofPending)
		})
	}
}

// Only a final game without an nflverse roof needs ESPN's venue.indoor; nothing else downloads the summary.
func TestWeather_SummaryOnlyForFinalWithoutRoof(t *testing.T) {
	cases := []struct {
		name   string
		gameID string
		edits  map[string]string
		want   int
	}{
		{"scheduled, roof unknown", "2026_15_ATL_WAS", map[string]string{"roof": "", "stadium_id": "ATL97", "gameday": "2026-12-10"}, 0},
		{"final, roof known", "2026_06_DAL_GB", map[string]string{}, 0},
		{"final, roof unknown", "2026_06_DAL_GB", map[string]string{"roof": ""}, 1},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			n := 0
			es := countingSummary{fakeESPN: newFake(t), summary: espn.Summary{Status: espn.StatusFinal, VenueIndoor: bptr(false)}, n: &n}
			svc := NewService(weatherIndex(t, c.gameID, c.edits), es, fakeInjuries{}, &fakeWeather{hours: fiveHours()}, nil)
			svc.now = func() time.Time { return weatherNow }

			got, err := svc.Weather(context.Background(), c.gameID)

			require.NoError(t, err)
			assert.Equal(t, "available", got.Status)
			assert.Equal(t, c.want, n)
		})
	}
}
