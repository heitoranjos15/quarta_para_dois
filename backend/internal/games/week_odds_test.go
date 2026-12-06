package games

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"quarta-para-dois/backend/internal/espn"
)

// gaugeFake counts Summary calls and the most that were ever in flight at once.
type gaugeFake struct {
	*fakeESPN
	summary  espn.Summary
	err      error
	calls    atomic.Int32
	inFlight atomic.Int32
	maxSeen  atomic.Int32
}

func (f *gaugeFake) Summary(context.Context, string) (espn.Summary, error) {
	f.calls.Add(1)
	n := f.inFlight.Add(1)
	defer f.inFlight.Add(-1)
	for {
		m := f.maxSeen.Load()
		if n <= m || f.maxSeen.CompareAndSwap(m, n) {
			break
		}
	}
	time.Sleep(10 * time.Millisecond)
	return f.summary, f.err
}

func findGame(t *testing.T, gs []Game, id string) Game {
	t.Helper()
	for _, g := range gs {
		if g.GameID == id {
			return g
		}
	}
	require.Failf(t, "game not found", "%s in %v", id, ids(gs))
	return Game{}
}

func TestWeek_GameExtras(t *testing.T) {
	svc := NewService(sampleIndex(t), newFake(t), fakeInjuries{}, &fakeWeather{}, nil)

	gs, err := svc.Week(context.Background(), 2026, 6)
	require.NoError(t, err)

	g := findGame(t, gs, "2026_06_DAL_GB")
	require.NotNil(t, g.HomeRecord)
	assert.Equal(t, "4-2", g.HomeRecord.Total)
	require.NotNil(t, g.AwayRecord)
	assert.Equal(t, "2-4", g.AwayRecord.Total)
	require.NotNil(t, g.LineScore)
	assert.Equal(t, []int{7, 10, 3, 3}, g.LineScore.Home)
	assert.Equal(t, []int{0, 0, 7, 6}, g.LineScore.Away)
	assert.Equal(t, "NBC", g.Broadcast)
	require.NotEmpty(t, g.Leaders)
	assert.Equal(t, "game", g.Leaders[0].Scope)
	assert.Equal(t, "pass", g.Leaders[0].Category)
	assert.Equal(t, "J. Love", g.Leaders[0].Name)
	require.NotNil(t, g.HomeColor)
	assert.Equal(t, "204e32", g.HomeColor.Primary)
	assert.Zero(t, g.Period)
	assert.Empty(t, g.Clock)
}

func TestWeek_InProgressClock(t *testing.T) {
	f := newFake(t)
	f.scoreboards[[3]int{2026, 2, 6}] = []espn.Event{{
		ID: "401873007", Status: espn.StatusInProgress, Period: 3, Clock: "4:12",
	}}
	svc := NewService(sampleIndex(t), f, fakeInjuries{}, &fakeWeather{}, nil)

	gs, err := svc.Week(context.Background(), 2026, 6)

	require.NoError(t, err)
	require.Len(t, gs, 1)
	assert.Equal(t, 3, gs[0].Period)
	assert.Equal(t, "4:12", gs[0].Clock)
	assert.Nil(t, gs[0].LineScore, "no line score without per-period points")
}

func finalWeek(n int) []espn.Event {
	events := make([]espn.Event, n)
	for i := range events {
		events[i] = espn.Event{
			ID: fmt.Sprintf("9%03d", i), Week: 6, Status: espn.StatusFinal,
			HomeAbbr: "SF", AwayAbbr: "KC", HomeScore: new(int), AwayScore: new(int),
		}
	}
	return events
}

func TestWeek_FinalGetsClosingOdds(t *testing.T) {
	sum := summaryFromFixture(t, "summary_final_401873007.json")
	g := &gaugeFake{fakeESPN: newFake(t), summary: sum}
	g.scoreboards[[3]int{2026, 2, 6}] = eventsFromFixture(t, "scoreboard_week6_final.json")
	svc := NewService(sampleIndex(t), g, fakeInjuries{}, &fakeWeather{}, nil)

	gs, err := svc.Week(context.Background(), 2026, 6)
	require.NoError(t, err)

	gb := findGame(t, gs, "2026_06_DAL_GB")
	require.NotNil(t, gb.Odds)
	assert.True(t, gb.Odds.Closed)
	require.NotNil(t, gb.Odds.Result)
	assert.Equal(t, "not_covered", gb.Odds.Result.Spread)
}

func TestWeek_ClosingOddsAtMostFourAtOnce(t *testing.T) {
	g := &gaugeFake{fakeESPN: newFake(t), summary: summaryFromFixture(t, "summary_final_401873007.json")}
	g.scoreboards[[3]int{2026, 2, 6}] = finalWeek(14)
	svc := NewService(sampleIndex(t), g, fakeInjuries{}, &fakeWeather{}, nil)

	gs, err := svc.Week(context.Background(), 2026, 6)
	require.NoError(t, err)

	assert.Len(t, gs, 14)
	assert.Equal(t, int32(14), g.calls.Load())
	assert.LessOrEqual(t, g.maxSeen.Load(), int32(4))
	assert.GreaterOrEqual(t, g.maxSeen.Load(), int32(2), "the calls should overlap, not run one by one")
}

func TestWeek_ClosingOddsErrorLeavesOddsNil(t *testing.T) {
	g := &gaugeFake{fakeESPN: newFake(t), err: errors.New("espn down")}
	svc := NewService(sampleIndex(t), g, fakeInjuries{}, &fakeWeather{}, nil)

	gs, err := svc.Week(context.Background(), 2026, 6)

	require.NoError(t, err)
	require.NotEmpty(t, gs)
	for _, game := range gs {
		assert.Nil(t, game.Odds)
	}
}

func TestWeek_ScheduledUsesScoreboardOdds(t *testing.T) {
	g := &gaugeFake{fakeESPN: newFake(t)}
	g.scoreboards[[3]int{2026, 2, 7}] = eventsFromFixture(t, "scoreboard_week7_scheduled.json")
	svc := NewService(sampleIndex(t), g, fakeInjuries{}, &fakeWeather{}, nil)

	gs, err := svc.Week(context.Background(), 2026, 7)
	require.NoError(t, err)

	ne := findGame(t, gs, "2026_07_NE_CHI")
	require.NotNil(t, ne.Odds)
	assert.False(t, ne.Odds.Closed)
	assert.Equal(t, OddsLine{Open: f64(-1.5), Close: f64(-3)}, ne.Odds.Spread)
	require.NotEmpty(t, ne.Leaders)
	assert.Equal(t, "season", ne.Leaders[0].Scope)
	assert.Nil(t, ne.LineScore)
	assert.Zero(t, g.calls.Load(), "no Summary calls for scheduled games")
}

func TestGame_ScoreboardDownNoNewFields(t *testing.T) {
	f := newFake(t)
	f.err = errors.New("espn down")
	svc := NewService(sampleIndex(t), f, fakeInjuries{}, &fakeWeather{}, nil)

	g, err := svc.Game(context.Background(), "2026_06_DAL_GB")
	require.NoError(t, err)

	assert.Nil(t, g.HomeRecord)
	assert.Nil(t, g.LineScore)
	assert.Nil(t, g.Leaders)
	assert.Nil(t, g.Odds)
	assert.Nil(t, g.HomeColor)
	raw, err := json.Marshal(g)
	require.NoError(t, err)
	var m map[string]any
	require.NoError(t, json.Unmarshal(raw, &m))
	for _, k := range []string{"leaders", "odds", "home_record", "linescore", "broadcast", "home_color", "period", "clock"} {
		assert.NotContains(t, m, k)
	}
}

func TestGameDetail_SingleOddsKey(t *testing.T) {
	d := GameDetail{
		Game:      Game{GameID: "x", Odds: &Odds{Provider: "embedded"}},
		Officials: []Official{},
		Odds:      &Odds{Provider: "outer"},
	}

	raw, err := json.Marshal(d)
	require.NoError(t, err)

	assert.Equal(t, 1, countKey(t, raw, "odds"))
	var m map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(raw, &m))
	var o Odds
	require.NoError(t, json.Unmarshal(m["odds"], &o))
	assert.Equal(t, "outer", o.Provider)
}

// countKey counts occurrences of a top-level key in a JSON object.
func countKey(t *testing.T, raw []byte, key string) int {
	t.Helper()
	dec := json.NewDecoder(bytes.NewReader(raw))
	_, err := dec.Token() // {
	require.NoError(t, err)
	n := 0
	for dec.More() {
		k, err := dec.Token()
		require.NoError(t, err)
		if k == key {
			n++
		}
		var skip json.RawMessage
		require.NoError(t, dec.Decode(&skip))
	}
	return n
}

// hangingFake is an ESPN whose summary hangs until the caller gives up.
type hangingFake struct{ *fakeESPN }

func (f hangingFake) Summary(ctx context.Context, _ string) (espn.Summary, error) {
	<-ctx.Done()
	return espn.Summary{}, ctx.Err()
}

func TestWeek_HangingSummaryTimesOut(t *testing.T) {
	assert.Equal(t, 3*time.Second, closingOddsTimeout)
	defer func(d time.Duration) { closingOddsTimeout = d }(closingOddsTimeout)
	closingOddsTimeout = 50 * time.Millisecond

	g := hangingFake{fakeESPN: newFake(t)}
	g.scoreboards[[3]int{2026, 2, 6}] = eventsFromFixture(t, "scoreboard_week6_final.json")
	svc := NewService(sampleIndex(t), g, fakeInjuries{}, &fakeWeather{}, nil)

	type result struct {
		gs  []Game
		err error
	}
	done := make(chan result, 1)
	go func() {
		gs, err := svc.Week(context.Background(), 2026, 6)
		done <- result{gs, err}
	}()
	select {
	case r := <-done:
		require.NoError(t, r.err)
		assert.Nil(t, findGame(t, r.gs, "2026_06_DAL_GB").Odds)
	case <-time.After(5 * time.Second):
		t.Fatal("a hanging ESPN summary stalled the week list")
	}
}
