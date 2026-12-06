package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"quarta-para-dois/backend/internal/aggregation"
	"quarta-para-dois/backend/internal/games"
	"quarta-para-dois/backend/internal/nflverse"
	"quarta-para-dois/backend/internal/weather"
)

type mockPlaysSource struct {
	pbpData []nflverse.Play
	err     error
}

// GamePlays returns the plays of one game, or ErrGameNotFound when there are none.
func (m *mockPlaysSource) GamePlays(ctx context.Context, gameID string) ([]nflverse.Play, error) {
	if m.err != nil {
		return nil, m.err
	}
	var out []nflverse.Play
	for _, p := range m.pbpData {
		if p.GameID == gameID {
			out = append(out, p)
		}
	}
	if len(out) == 0 {
		return nil, nflverse.ErrGameNotFound
	}
	return out, nil
}

type fakeGameService struct {
	games  []games.Game
	err    error
	boxErr error
}

func (f *fakeGameService) Seasons(context.Context) ([]int, error) { return []int{2023, 2024}, f.err }
func (f *fakeGameService) Weeks(context.Context, int) ([]int, error) {
	return []int{1, 2, 17, 18, 19}, f.err
}
func (f *fakeGameService) Calendar(context.Context, int) ([]games.CalendarWeek, error) {
	return []games.CalendarWeek{{Week: 6, Label: "Week 6", StartDate: "2026-10-15", EndDate: "2026-10-19"}}, f.err
}
func (f *fakeGameService) CurrentWeek(context.Context) (games.CurrentWeek, error) {
	return games.CurrentWeek{Season: 2026, Week: 7, SeasonType: 2}, f.err
}
func (f *fakeGameService) Week(context.Context, int, int) ([]games.Game, error) {
	return f.games, f.err
}
func (f *fakeGameService) TeamGames(context.Context, string, int) ([]games.Game, error) {
	return f.games, f.err
}
func (f *fakeGameService) Game(_ context.Context, id string) (games.Game, error) {
	if f.err != nil {
		return games.Game{}, f.err
	}
	for _, g := range f.games {
		if g.GameID == id {
			return g, nil
		}
	}
	return games.Game{}, games.ErrNotFound
}

func (f *fakeGameService) GameDetail(ctx context.Context, id string) (games.GameDetail, error) {
	g, err := f.Game(ctx, id)
	if err != nil {
		return games.GameDetail{}, err
	}
	return games.GameDetail{
		Game:      g,
		Officials: []games.Official{{Name: "Ref One", Position: "Referee"}},
		Odds:      &games.Odds{Provider: "ESPN BET", Closed: true},
	}, nil
}

func (f *fakeGameService) Injuries(ctx context.Context, id string) (games.GameInjuries, error) {
	if _, err := f.Game(ctx, id); err != nil {
		return games.GameInjuries{}, err
	}
	return games.GameInjuries{
		Report: games.InjuryReport{
			Status: "available",
			Home:   []games.ReportedPlayer{{Name: "A B", Position: "QB", Injury: "Knee", ReportStatus: "Out"}},
			Away:   []games.ReportedPlayer{},
		},
	}, nil
}

func (f *fakeGameService) Weather(ctx context.Context, id string) (games.GameWeather, error) {
	if _, err := f.Game(ctx, id); err != nil {
		return games.GameWeather{}, err
	}
	return games.GameWeather{Status: "indoors", Hours: []weather.Hour{}}, nil
}

func (f *fakeGameService) BoxScore(ctx context.Context, id string) (games.BoxScore, error) {
	if _, err := f.Game(ctx, id); err != nil {
		return games.BoxScore{}, err
	}
	if f.boxErr != nil {
		return games.BoxScore{}, f.boxErr
	}
	return games.BoxScore{
		TeamStats: []games.BoxTeamStat{{Name: "firstDowns", Label: "1st Downs", Home: "20", Away: "24"}},
		Players:   []games.BoxCategory{{Team: "DEN", Category: "passing", Athletes: []games.BoxAthlete{{Name: "Bo Nix", ShortName: "B.Nix"}}}},
	}, nil
}

func testGame() games.Game {
	return games.Game{
		GameID: "2024_01_DEN_LAC", Season: 2024, Week: 1, Status: "final",
		HomeTeam: "LAC", AwayTeam: "DEN", Stadium: "SoFi Stadium", Roof: "dome", Surface: "turf", Indoor: true,
	}
}

func setupTestRouter() *chi.Mux {
	client := &mockPlaysSource{
		pbpData: []nflverse.Play{
			{
				PlayID:               1,
				GameID:               "2024_01_DEN_LAC",
				Quarter:              1,
				Down:                 1,
				YardsToGo:            10,
				PlayType:             "pass",
				Description:          "Herbert pass complete to Williams for 15 yards",
				EPA:                  f64(1.2),
				Posteam:              "LAC",
				Defteam:              "DEN",
				Yardline100:          75,
				YardsGained:          15,
				PassAttempt:          1,
				RushAttempt:          0,
				CompletePass:         1,
				Touchdown:            0,
				PasserPlayerName:     "J.Herbert",
				ReceiverPlayerName:   "M.Williams",
				RusherPlayerName:     "",
				TacklerPlayerName:    "P.Surtain",
				ThirdDownConverted:   0,
				GameSecondsRemaining: 3600,
				Drive:                1,
				HomeTeam:             "LAC",
				AwayTeam:             "DEN",
			},
			{
				PlayID:               2,
				GameID:               "2024_01_DEN_LAC",
				Quarter:              1,
				Down:                 1,
				YardsToGo:            10,
				PlayType:             "run",
				Description:          "Ekeler rush for 5 yards",
				EPA:                  f64(0.3),
				Posteam:              "LAC",
				Defteam:              "DEN",
				Yardline100:          60,
				YardsGained:          5,
				PassAttempt:          0,
				RushAttempt:          1,
				CompletePass:         0,
				Touchdown:            0,
				PasserPlayerName:     "",
				ReceiverPlayerName:   "",
				RusherPlayerName:     "A.Ekeler",
				TacklerPlayerName:    "J.Simmons",
				ThirdDownConverted:   0,
				GameSecondsRemaining: 3560,
				Drive:                1,
				HomeTeam:             "LAC",
				AwayTeam:             "DEN",
			},
		},
	}

	gs := &fakeGameService{games: []games.Game{testGame()}}

	r := chi.NewRouter()
	r.Route("/api", func(r chi.Router) {
		r.Get("/seasons", SeasonsListHandler(gs))
		r.Get("/current-week", CurrentWeekHandler(gs))
		r.Get("/seasons/{year}/calendar", SeasonCalendarHandler(gs))
		r.Get("/seasons/{year}/weeks", SeasonsWeeksHandler(gs))
		r.Get("/seasons/{year}/weeks/{week}/games", SeasonsGamesHandler(gs))
		r.Get("/games/{gameID}/injuries", GameInjuriesHandler(gs))
		r.Get("/games/{gameID}/weather", GameWeatherHandler(gs))
		r.Get("/games/{gameID}/boxscore", GameBoxScoreHandler(gs))
		r.Get("/games/{gameID}", GameDetailHandler(gs))
		r.Get("/games/{gameID}/stats", GameStatsHandler(client))
		r.Get("/games/{gameID}/plays", GamePlaysHandler(client))
		r.Get("/teams/{abbr}/games", TeamGamesHandler(gs))
	})
	return r
}

func TestSeasonsListHandler(t *testing.T) {
	router := setupTestRouter()
	req := httptest.NewRequest(http.MethodGet, "/api/seasons", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	var resp APIResponse[[]int]
	_ = json.Unmarshal(w.Body.Bytes(), &resp)
	assert.NotNil(t, resp.Data)
	assert.Greater(t, len(resp.Data), 0)
	assert.Contains(t, resp.Data, 2024)
}

func TestSeasonsWeeksHandler(t *testing.T) {
	router := setupTestRouter()
	req := httptest.NewRequest(http.MethodGet, "/api/seasons/2024/weeks", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	var resp APIResponse[[]int]
	_ = json.Unmarshal(w.Body.Bytes(), &resp)
	assert.NotNil(t, resp.Data)
	assert.Contains(t, resp.Data, 1)
}

func TestSeasonsGamesHandler(t *testing.T) {
	router := setupTestRouter()
	req := httptest.NewRequest(http.MethodGet, "/api/seasons/2024/weeks/1/games", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	var resp APIResponse[[]games.Game]
	_ = json.Unmarshal(w.Body.Bytes(), &resp)
	assert.NotNil(t, resp.Data)
	assert.Len(t, resp.Data, 1)
	assert.Equal(t, "2024_01_DEN_LAC", resp.Data[0].GameID)
}

func TestGameDetailHandler(t *testing.T) {
	router := setupTestRouter()
	req := httptest.NewRequest(http.MethodGet, "/api/games/2024_01_DEN_LAC", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	var resp APIResponse[games.GameDetail]
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &resp))
	assert.Equal(t, "2024_01_DEN_LAC", resp.Data.GameID)
	assert.Equal(t, []games.Official{{Name: "Ref One", Position: "Referee"}}, resp.Data.Officials)
	require.NotNil(t, resp.Data.Odds)
	assert.Equal(t, "ESPN BET", resp.Data.Odds.Provider)
	assert.True(t, resp.Data.Odds.Closed)

	var raw struct {
		Data map[string]any `json:"data"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &raw))
	assert.Contains(t, raw.Data, "officials")
	assert.Contains(t, raw.Data, "odds")
	assert.Contains(t, raw.Data["odds"], "moneyline_home")
}

func TestGameInjuriesHandler(t *testing.T) {
	router := setupTestRouter()
	w := httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/games/2024_01_DEN_LAC/injuries", nil))

	assert.Equal(t, http.StatusOK, w.Code)
	var raw struct {
		Data map[string]any `json:"data"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &raw))
	assert.Contains(t, raw.Data, "in_game")
	assert.Nil(t, raw.Data["in_game"])
	report, ok := raw.Data["report"].(map[string]any)
	require.True(t, ok)
	assert.Equal(t, "available", report["status"])
	assert.Equal(t, []any{}, report["away"])

	w = httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/games/2024_01_XXX_YYY/injuries", nil))
	assert.Equal(t, http.StatusNotFound, w.Code)
}

func TestGameWeatherHandler(t *testing.T) {
	router := setupTestRouter()
	w := httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/games/2024_01_DEN_LAC/weather", nil))

	assert.Equal(t, http.StatusOK, w.Code)
	var raw struct {
		Data map[string]any `json:"data"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &raw))
	assert.Equal(t, "indoors", raw.Data["status"])
	assert.Equal(t, []any{}, raw.Data["hours"])
	assert.Contains(t, raw.Data, "roof_pending")

	w = httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/games/2024_01_XXX_YYY/weather", nil))
	assert.Equal(t, http.StatusNotFound, w.Code)
}

func TestGameStatsHandler(t *testing.T) {
	router := setupTestRouter()
	req := httptest.NewRequest(http.MethodGet, "/api/games/2024_01_DEN_LAC/stats", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	var resp APIResponse[aggregation.TeamComparisonStats]
	_ = json.Unmarshal(w.Body.Bytes(), &resp)
	require.NotNil(t, resp.Data)
	assert.Equal(t, "LAC", resp.Data.HomeTeam)
	assert.Equal(t, "DEN", resp.Data.AwayTeam)
	assert.Greater(t, resp.Data.HomeOffense.Plays, 0)
}

func TestGamePlaysHandler(t *testing.T) {
	router := setupTestRouter()
	req := httptest.NewRequest(http.MethodGet, "/api/games/2024_01_DEN_LAC/plays", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	var resp APIResponse[[]aggregation.QuarterPlays]
	_ = json.Unmarshal(w.Body.Bytes(), &resp)
	require.NotNil(t, resp.Data)
	assert.Len(t, resp.Data, 1) // Only Q1 in test data
	assert.Len(t, resp.Data[0].Plays, 2)
}

func TestGameStatsHandler_SnakeCaseKeys(t *testing.T) {
	router := setupTestRouter()
	w := httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/games/2024_01_DEN_LAC/stats", nil))

	var raw struct {
		Data map[string]any `json:"data"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &raw))
	assert.ElementsMatch(t, []string{"home_team", "away_team", "home_offense", "home_defense", "away_offense", "away_defense"}, keys(raw.Data))
	assert.ElementsMatch(t, []string{"plays", "epa_per_play", "success_rate", "pass_rate", "rush_epa", "pass_epa",
		"red_zone_trips", "red_zone_tds", "red_zone_pct", "third_down_pct", "fourth_down_pct",
		"time_of_possession_ns", "explosive_plays", "turnovers"}, keys(raw.Data["home_offense"].(map[string]any)))
}

func TestGamePlaysHandler_SnakeCaseKeys(t *testing.T) {
	router := setupTestRouter()
	w := httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/games/2024_01_DEN_LAC/plays", nil))

	var raw struct {
		Data []map[string]any `json:"data"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &raw))
	require.NotEmpty(t, raw.Data)
	assert.ElementsMatch(t, []string{"quarter", "plays", "drives"}, keys(raw.Data[0]))
	play := raw.Data[0]["plays"].([]any)[0].(map[string]any)
	assert.ElementsMatch(t, []string{"play_id", "quarter", "down", "distance", "yardline", "play_type", "description",
		"epa", "passer", "receiver", "rusher", "tackler", "is_scoring_play", "drive_id", "drive_play_count",
		"drive_yards", "drive_result", "drive_top_ns", "yards_gained", "game_seconds_remaining", "posteam"}, keys(play))

	// The test plays have no drives, so check the drive shape directly.
	b, err := json.Marshal(aggregation.DriveSummary{})
	require.NoError(t, err)
	var drive map[string]any
	require.NoError(t, json.Unmarshal(b, &drive))
	assert.ElementsMatch(t, []string{"drive_id", "start_yardline", "end_yardline", "yards", "play_count", "result", "top_ns"},
		keys(drive))
}

func keys(m map[string]any) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	return out
}

func TestGameDetailHandler_NotFound(t *testing.T) {
	router := setupTestRouter()
	w := httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/games/2024_01_XXX_YYY", nil))

	assert.Equal(t, http.StatusNotFound, w.Code)
}

func TestGameDetailHandler_InvalidID(t *testing.T) {
	router := setupTestRouter()
	w := httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/games/bad", nil))

	assert.Equal(t, http.StatusBadRequest, w.Code)
}

func TestSeasonsGamesHandler_UpstreamError(t *testing.T) {
	r := chi.NewRouter()
	r.Get("/api/seasons/{year}/weeks/{week}/games", SeasonsGamesHandler(&fakeGameService{err: assert.AnError}))
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/seasons/2024/weeks/1/games", nil))

	assert.Equal(t, http.StatusServiceUnavailable, w.Code)
}

func TestTeamGamesHandler(t *testing.T) {
	router := setupTestRouter()
	req := httptest.NewRequest(http.MethodGet, "/api/teams/LAC/games?season=2024", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	var resp APIResponse[[]games.Game]
	_ = json.Unmarshal(w.Body.Bytes(), &resp)
	assert.NotNil(t, resp.Data)
}

func TestGameStatsHandler_NotFound(t *testing.T) {
	client := &mockPlaysSource{
		pbpData: []nflverse.Play{}, // Empty - no plays for this game
	}

	r := chi.NewRouter()
	r.Route("/api", func(r chi.Router) {
		r.Get("/games/{gameID}/stats", GameStatsHandler(client))
	})

	req := httptest.NewRequest(http.MethodGet, "/api/games/2024_01_DEN_LAC/stats", nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	assert.Equal(t, http.StatusNotFound, w.Code)
}

func TestGameStatsHandler_Error(t *testing.T) {
	client := &mockPlaysSource{
		err: assert.AnError,
	}

	r := chi.NewRouter()
	r.Route("/api", func(r chi.Router) {
		r.Get("/games/{gameID}/stats", GameStatsHandler(client))
	})

	req := httptest.NewRequest(http.MethodGet, "/api/games/2024_01_DEN_LAC/stats", nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	assert.Equal(t, http.StatusServiceUnavailable, w.Code)
}

func f64(v float64) *float64 { return &v }

func statsRouter(src PlaysSource) http.Handler {
	r := chi.NewRouter()
	r.Get("/api/games/{gameID}/stats", GameStatsHandler(src))
	return r
}

func TestGameStatsHandler_InvalidID(t *testing.T) {
	w := httptest.NewRecorder()
	statsRouter(&mockPlaysSource{}).ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/games/not-an-id/stats", nil))

	assert.Equal(t, http.StatusBadRequest, w.Code)
}

func TestGameStatsHandler_NotAvailableYet(t *testing.T) {
	src := &mockPlaysSource{err: nflverse.ErrGameNotFound}
	w := httptest.NewRecorder()
	statsRouter(src).ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/games/2026_06_WAS_SF/stats", nil))

	assert.Equal(t, http.StatusNotFound, w.Code)
	assert.JSONEq(t, `{"error":"game not available yet"}`, w.Body.String())
}

func TestGameStatsHandler_UpstreamErrorIs503(t *testing.T) {
	src := &mockPlaysSource{err: assert.AnError}
	w := httptest.NewRecorder()
	statsRouter(src).ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/games/2026_06_WAS_SF/stats", nil))

	assert.Equal(t, http.StatusServiceUnavailable, w.Code)
}

func TestCurrentWeekHandler(t *testing.T) {
	w := httptest.NewRecorder()
	setupTestRouter().ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/current-week", nil))

	assert.Equal(t, http.StatusOK, w.Code)
	var raw struct {
		Data map[string]any `json:"data"`
		Meta Meta           `json:"meta"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &raw))
	assert.Equal(t, map[string]any{"season": 2026.0, "week": 7.0, "season_type": 2.0}, raw.Data)
	assert.Equal(t, 2026, raw.Meta.Season)
}

func TestCurrentWeekHandler_UpstreamError(t *testing.T) {
	r := chi.NewRouter()
	r.Get("/api/current-week", CurrentWeekHandler(&fakeGameService{err: assert.AnError}))
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/current-week", nil))
	assert.Equal(t, http.StatusServiceUnavailable, w.Code)
}

func TestSeasonCalendarHandler(t *testing.T) {
	w := httptest.NewRecorder()
	setupTestRouter().ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/seasons/2026/calendar", nil))

	assert.Equal(t, http.StatusOK, w.Code)
	var raw struct {
		Data []map[string]any `json:"data"`
		Meta Meta             `json:"meta"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &raw))
	require.Len(t, raw.Data, 1)
	assert.Equal(t, map[string]any{"week": 6.0, "label": "Week 6", "start_date": "2026-10-15", "end_date": "2026-10-19"}, raw.Data[0])
	assert.Equal(t, 2026, raw.Meta.Season)
}

func TestSeasonCalendarHandler_BadYear(t *testing.T) {
	for _, year := range []string{"abc", "1998"} {
		w := httptest.NewRecorder()
		setupTestRouter().ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/seasons/"+year+"/calendar", nil))
		assert.Equal(t, http.StatusBadRequest, w.Code, year)
	}
}

func TestSeasonCalendarHandler_UpstreamError(t *testing.T) {
	r := chi.NewRouter()
	r.Get("/api/seasons/{year}/calendar", SeasonCalendarHandler(&fakeGameService{err: assert.AnError}))
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/seasons/2026/calendar", nil))
	assert.Equal(t, http.StatusServiceUnavailable, w.Code)
}

func TestGameBoxScoreHandler(t *testing.T) {
	get := func(gs *fakeGameService, id string) *httptest.ResponseRecorder {
		r := chi.NewRouter()
		r.Get("/api/games/{gameID}/boxscore", GameBoxScoreHandler(gs))
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/games/"+id+"/boxscore", nil))
		return w
	}
	gs := &fakeGameService{games: []games.Game{testGame()}}

	w := get(gs, "2024_01_DEN_LAC")
	assert.Equal(t, http.StatusOK, w.Code)
	var ok struct {
		Data struct {
			TeamStats []map[string]any `json:"team_stats"`
			Players   []map[string]any `json:"players"`
		} `json:"data"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &ok))
	assert.Equal(t, "20", ok.Data.TeamStats[0]["home"])
	assert.Contains(t, ok.Data.Players[0], "total_epa")
	assert.Nil(t, ok.Data.Players[0]["total_epa"])

	w = get(&fakeGameService{games: gs.games, boxErr: games.ErrBoxScoreNotAvailable}, "2024_01_DEN_LAC")
	assert.Equal(t, http.StatusNotFound, w.Code)
	assert.JSONEq(t, `{"error":"box score not available yet"}`, w.Body.String())

	assert.Equal(t, http.StatusNotFound, get(gs, "2024_01_XXX_YYY").Code)
	assert.Equal(t, http.StatusBadRequest, get(gs, "bogus").Code)
	// ESPN failing is a 503, never the 404 "not available yet".
	w = get(&fakeGameService{games: gs.games, boxErr: fmt.Errorf("ESPN summary for box score: %w", errors.New("ESPN returned status 500"))}, "2024_01_DEN_LAC")
	assert.Equal(t, http.StatusServiceUnavailable, w.Code)
	assert.JSONEq(t, `{"error":"failed to fetch box score"}`, w.Body.String())
}
