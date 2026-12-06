package games

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/alicebob/miniredis/v2"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"quarta-para-dois/backend/internal/cache"
	"quarta-para-dois/backend/internal/espn"
	"quarta-para-dois/backend/internal/nflverse"
)

func f64(v float64) *float64 { return &v }
func bptr(v bool) *bool      { return &v }

// summaryFake serves a canned summary (or error) on top of the shared fakeESPN.
type summaryFake struct {
	*fakeESPN
	summary espn.Summary
	err     error
}

func (f summaryFake) Summary(context.Context, string) (espn.Summary, error) {
	return f.summary, f.err
}

// summaryFromFixture parses a summary fixture through a real espn.Client.
func summaryFromFixture(t *testing.T, file string) espn.Summary {
	t.Helper()
	body, err := os.ReadFile("../espn/testdata/" + file)
	require.NoError(t, err)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write(body)
	}))
	t.Cleanup(srv.Close)
	c := espn.NewClient(cache.NewRedis(miniredis.RunT(t).Addr(), "", false), espn.Options{BaseURL: srv.URL})
	sum, err := c.Summary(context.Background(), "1")
	require.NoError(t, err)
	return sum
}

func detailFake(t *testing.T, sum espn.Summary, err error) summaryFake {
	f := newFake(t)
	f.scoreboards[[3]int{2026, 2, 7}] = eventsFromFixture(t, "scoreboard_week7_scheduled.json")
	return summaryFake{fakeESPN: f, summary: sum, err: err}
}

// blankSurfaceIndex is games_sample.csv's DAL_GB row with the surface blanked.
func blankSurfaceIndex(t *testing.T) fakeIndex {
	t.Helper()
	return blankVenueIndex(t, ",outdoors,grass,", ",outdoors,,")
}

// blankVenueIndex is games_sample.csv's DAL_GB row with the roof/surface cells rewritten.
func blankVenueIndex(t *testing.T, from, to string) fakeIndex {
	t.Helper()
	raw, err := os.ReadFile("../nflverse/testdata/games_sample.csv")
	require.NoError(t, err)
	lines := strings.Split(string(raw), "\n")
	out := []string{lines[0]}
	for _, l := range lines[1:] {
		if strings.HasPrefix(l, "2026_06_DAL_GB,") {
			l = strings.Replace(l, from, to, 1)
			require.NotContains(t, l, "grass")
			out = append(out, l)
		}
	}
	ix, err := nflverse.ParseGamesCSV(strings.NewReader(strings.Join(out, "\n")))
	require.NoError(t, err)
	return fakeIndex{ix}
}

func TestGameDetail_Final(t *testing.T) {
	sum := summaryFromFixture(t, "summary_final_401873007.json")
	svc := NewService(blankSurfaceIndex(t), detailFake(t, sum, nil), fakeInjuries{}, &fakeWeather{}, nil)

	d, err := svc.GameDetail(context.Background(), "2026_06_DAL_GB")

	require.NoError(t, err)
	require.NotEmpty(t, d.Officials)
	assert.Equal(t, Official{Name: "Craig Wrolstad", Position: "Referee"}, d.Officials[0])
	require.NotNil(t, d.Odds)
	assert.True(t, d.Odds.Closed)
	assert.Equal(t, OddsLine{Open: f64(-3), Close: f64(1.5)}, d.Odds.Spread)
	require.NotNil(t, d.Odds.Result)
	assert.Equal(t, OddsResult{Favorite: "DAL", FavoriteWon: bptr(false), Spread: "not_covered", Total: "under"}, *d.Odds.Result)
	assert.Equal(t, "grass", d.Surface)
}

func TestGameDetail_Scheduled(t *testing.T) {
	sum := summaryFromFixture(t, "summary_scheduled_401873010.json")
	svc := NewService(sampleIndex(t), detailFake(t, sum, nil), fakeInjuries{}, &fakeWeather{}, nil)

	d, err := svc.GameDetail(context.Background(), "2026_07_NE_CHI")

	require.NoError(t, err)
	assert.NotNil(t, d.Officials)
	assert.Empty(t, d.Officials)
	require.NotNil(t, d.Odds)
	assert.False(t, d.Odds.Closed)
	assert.Nil(t, d.Odds.Result)
}

func TestGameDetail_SummaryDown(t *testing.T) {
	svc := NewService(sampleIndex(t), detailFake(t, espn.Summary{}, errors.New("espn down")), fakeInjuries{}, &fakeWeather{}, nil)

	d, err := svc.GameDetail(context.Background(), "2026_06_DAL_GB")

	require.NoError(t, err)
	assert.NotNil(t, d.Officials)
	assert.Empty(t, d.Officials)
	assert.Nil(t, d.Odds)
	assert.Equal(t, "2026_06_DAL_GB", d.GameID)
	assert.Equal(t, "GB", d.HomeTeam)
}

func TestGameDetail_VenueFallbackIndoor(t *testing.T) {
	sum := espn.Summary{Status: espn.StatusFinal, VenueIndoor: bptr(true), VenueGrass: bptr(false)}
	svc := NewService(blankVenueIndex(t, ",outdoors,grass,", ",,,"), detailFake(t, sum, nil), fakeInjuries{}, &fakeWeather{}, nil)

	d, err := svc.GameDetail(context.Background(), "2026_06_DAL_GB")

	require.NoError(t, err)
	assert.Equal(t, "artificial", d.Surface)
	assert.True(t, d.Indoor)
	assert.Empty(t, d.Roof)
}

func TestOddsResult_PushAndPickem(t *testing.T) {
	// Home favored by 3 and wins by exactly 3: a push, but the favorite still won.
	r := oddsResult(-3, 44, "GB", "DAL", 23, 20)
	assert.Equal(t, OddsResult{Favorite: "GB", FavoriteWon: bptr(true), Spread: "push", Total: "under"}, r)

	// Total equals the points scored.
	assert.Equal(t, "push", oddsResult(-3, 44, "GB", "DAL", 24, 20).Total)
	assert.Equal(t, "over", oddsResult(-3, 40, "GB", "DAL", 24, 20).Total)

	// Pick'em: no favorite, nothing to cover.
	r = oddsResult(0, 40, "GB", "DAL", 23, 20)
	assert.Equal(t, OddsResult{Favorite: "", FavoriteWon: nil, Spread: "", Total: "over"}, r)

	// Tied game: no winner.
	r = oddsResult(-3, 44, "GB", "DAL", 20, 20)
	assert.Nil(t, r.FavoriteWon)
	assert.Equal(t, "not_covered", r.Spread)

	// Away favorite covering.
	r = oddsResult(2.5, 44, "GB", "DAL", 17, 24)
	assert.Equal(t, OddsResult{Favorite: "DAL", FavoriteWon: bptr(true), Spread: "covered", Total: "under"}, r)
}
