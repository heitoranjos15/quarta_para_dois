package espn

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"quarta-para-dois/backend/internal/cache"
)

func ptr[T any](v T) *T { return &v }

func TestSummary_Final(t *testing.T) {
	f := newFakeESPN(t, fixture(t, "summary_final_401873007.json"))

	s, err := f.client(t).Summary(context.Background(), "401873007")
	require.NoError(t, err)

	assert.Equal(t, "/summary?event=401873007", f.lastURL.Load())
	assert.Equal(t, StatusFinal, s.Status)

	require.NotEmpty(t, s.Officials)
	assert.Equal(t, "Craig Wrolstad", s.Officials[0].Name)
	assert.Equal(t, "Referee", s.Officials[0].Position)

	require.NotNil(t, s.VenueGrass)
	assert.True(t, *s.VenueGrass)

	require.NotNil(t, s.Odds)
	assert.Equal(t, "DraftKings", s.Odds.Provider)
	assert.Equal(t, Line{Open: ptr(-3.0), Close: ptr(1.5)}, s.Odds.SpreadHome)
	assert.Equal(t, Line{Open: ptr(51.5), Close: ptr(54.5)}, s.Odds.Total)
	assert.Equal(t, Line{Open: ptr(-166.0), Close: ptr(102.0)}, s.Odds.MoneylineHome)
	assert.Equal(t, Line{Open: ptr(140.0), Close: ptr(-122.0)}, s.Odds.MoneylineAway)

	var found bool
	for _, p := range s.Plays {
		if p.Quarter == 1 && p.Clock == "15:00" &&
			strings.Contains(p.Text, "DAL-K.Turpin was injured during the play") {
			found = true
		}
	}
	assert.True(t, found, "injury play not found")
}

func TestSummary_Scheduled(t *testing.T) {
	f := newFakeESPN(t, fixture(t, "summary_scheduled_401873010.json"))

	s, err := f.client(t).Summary(context.Background(), "401873010")
	require.NoError(t, err)

	assert.Equal(t, StatusScheduled, s.Status)
	assert.Empty(t, s.Officials)
	assert.Empty(t, s.Plays)
	require.NotNil(t, s.Odds)
	assert.Equal(t, Line{Open: ptr(-1.5), Close: ptr(-3.0)}, s.Odds.SpreadHome)
	assert.Equal(t, Line{Open: ptr(47.5), Close: ptr(50.5)}, s.Odds.Total)
	assert.Equal(t, Line{Open: ptr(-120.0), Close: ptr(-155.0)}, s.Odds.MoneylineHome)
	assert.Equal(t, Line{Open: ptr(100.0), Close: ptr(130.0)}, s.Odds.MoneylineAway)
}

func TestParseLine(t *testing.T) {
	tests := []struct {
		in   string
		want *float64
	}{
		{"+1.5", ptr(1.5)},
		{"-3", ptr(-3.0)},
		{"o54.5", ptr(54.5)},
		{"u54.5", ptr(54.5)},
		{"-166", ptr(-166.0)},
		{"+102", ptr(102.0)},
		{"EVEN", ptr(100.0)},
		{"PK", ptr(0.0)},
		{"pk", ptr(0.0)},
		{"", nil},
		{"junk", nil},
	}
	for _, tt := range tests {
		t.Run(tt.in, func(t *testing.T) {
			assert.Equal(t, tt.want, parseLine(tt.in))
		})
	}
}

func liveSummary(t *testing.T) []byte {
	t.Helper()
	var doc map[string]any
	require.NoError(t, json.Unmarshal(fixture(t, "summary_final_401873007.json"), &doc))
	typ := doc["header"].(map[string]any)["competitions"].([]any)[0].(map[string]any)["status"].(map[string]any)["type"].(map[string]any)
	typ["state"], typ["completed"], typ["name"] = "in", false, "STATUS_IN_PROGRESS"
	out, err := json.Marshal(doc)
	require.NoError(t, err)
	return out
}

func TestSummary_InProgressNotCached(t *testing.T) {
	f := newFakeESPN(t, liveSummary(t))
	c := f.client(t)

	s, err := c.Summary(context.Background(), "401873007")
	require.NoError(t, err)
	assert.Equal(t, StatusInProgress, s.Status)
	_, err = c.Summary(context.Background(), "401873007")
	require.NoError(t, err)

	assert.Equal(t, int32(2), f.requests.Load())
}

func TestSummary_FinalCached(t *testing.T) {
	f := newFakeESPN(t, fixture(t, "summary_final_401873007.json"))
	c := f.client(t)

	first, err := c.Summary(context.Background(), "401873007")
	require.NoError(t, err)
	second, err := c.Summary(context.Background(), "401873007")
	require.NoError(t, err)

	assert.Equal(t, int32(1), f.requests.Load())
	assert.Equal(t, first, second)
}

func TestSummary_Upstream500(t *testing.T) {
	var requests int
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests++
		w.WriteHeader(http.StatusInternalServerError)
	}))
	t.Cleanup(srv.Close)
	mr := miniredis.RunT(t)
	c := NewClient(cache.NewRedis(mr.Addr(), "", false), Options{BaseURL: srv.URL})

	_, err := c.Summary(context.Background(), "401873007")
	require.Error(t, err)
	_, err = c.Summary(context.Background(), "401873007")
	require.Error(t, err)

	assert.Equal(t, 2, requests)
	assert.Empty(t, mr.Keys())
}

func TestSummaryTTL(t *testing.T) {
	now := time.Date(2026, 10, 22, 12, 0, 0, 0, time.UTC)
	ttl, ok := summaryTTL(Summary{Status: StatusFinal}, now)
	assert.True(t, ok)
	assert.Equal(t, 30*24*time.Hour, ttl)
	ttl, ok = summaryTTL(Summary{Status: StatusScheduled}, now)
	assert.True(t, ok)
	assert.Equal(t, time.Hour, ttl)
	ttl, ok = summaryTTL(Summary{Status: StatusScheduled, Kickoff: now.Add(5 * time.Hour)}, now)
	assert.True(t, ok)
	assert.Equal(t, time.Hour, ttl)
	_, ok = summaryTTL(Summary{Status: StatusInProgress}, now)
	assert.False(t, ok)
}

// A page view shortly before kickoff must not cache a no-plays summary into the live game.
func TestSummaryTTL_EndsAtKickoff(t *testing.T) {
	now := time.Date(2026, 10, 22, 12, 0, 0, 0, time.UTC)
	ttl, ok := summaryTTL(Summary{Status: StatusScheduled, Kickoff: now.Add(10 * time.Minute)}, now)
	assert.True(t, ok)
	assert.LessOrEqual(t, ttl, 10*time.Minute)
	assert.Equal(t, 10*time.Minute, ttl)
}

func TestSummaryTTL_PastKickoffStillScheduled(t *testing.T) {
	now := time.Date(2026, 10, 22, 12, 0, 0, 0, time.UTC)
	ttl, ok := summaryTTL(Summary{Status: StatusScheduled, Kickoff: now.Add(-5 * time.Minute)}, now)
	assert.True(t, ok)
	assert.Equal(t, recheckTTL, ttl)
}

func TestSummary_DecodesKickoff(t *testing.T) {
	f := newFakeESPN(t, fixture(t, "summary_scheduled_401873010.json"))
	s, err := f.client(t).Summary(context.Background(), "401873010")
	require.NoError(t, err)
	assert.True(t, s.Kickoff.Equal(time.Date(2026, 10, 23, 0, 15, 0, 0, time.UTC)), s.Kickoff)

	var raw rawSummary
	require.NoError(t, json.Unmarshal([]byte(`{"header":{"competitions":[{"date":"2026-10-23T00:15:00-04:00"}]}}`), &raw))
	assert.True(t, raw.toSummary().Kickoff.Equal(time.Date(2026, 10, 23, 4, 15, 0, 0, time.UTC)))
}

func TestSummary_BoxScore(t *testing.T) {
	f := newFakeESPN(t, fixture(t, "summary_final_401873007.json"))
	s, err := f.client(t).Summary(context.Background(), "401873007")
	require.NoError(t, err)

	// GB is home, DAL away.
	require.Len(t, s.TeamStats, 25)
	assert.Equal(t, TeamStat{"firstDowns", "1st Downs", "20", "24"}, s.TeamStats[0])
	for _, row := range s.TeamStats {
		if row.Name == "totalYards" {
			assert.Equal(t, "318", row.Home)
			assert.Equal(t, "303", row.Away)
		}
	}

	var passing *BoxCategory
	for i, c := range s.Players {
		if c.Team == "DAL" && c.Name == "passing" {
			passing = &s.Players[i]
		}
	}
	require.NotNil(t, passing)
	assert.Equal(t, "C/ATT", passing.Labels[0])
	assert.Equal(t, "255", passing.Totals[1])
	require.NotEmpty(t, passing.Athletes)
	a := passing.Athletes[0]
	assert.Equal(t, BoxAthlete{Name: "Dak Prescott", FirstName: "Dak", LastName: "Prescott", Jersey: "4", Stats: a.Stats}, a)
	assert.Equal(t, "258", a.Stats[1])
	assert.Equal(t, "DAL", s.Players[0].Team, "away categories first")

	assert.Equal(t, TeamColor{"204e32", "ffb612"}, s.HomeColor)
}

func TestSummary_ScheduledNoBoxScore(t *testing.T) {
	f := newFakeESPN(t, fixture(t, "summary_scheduled_401873010.json"))
	s, err := f.client(t).Summary(context.Background(), "401873010")
	require.NoError(t, err)
	assert.Empty(t, s.TeamStats)
	assert.Empty(t, s.Players)
}
