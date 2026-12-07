package main

import (
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os"
	"time"

	"github.com/go-chi/chi/v5"
	chimiddleware "github.com/go-chi/chi/v5/middleware"

	"quarta-para-dois/backend/internal/cache"
	"quarta-para-dois/backend/internal/config"
	"quarta-para-dois/backend/internal/espn"
	"quarta-para-dois/backend/internal/games"
	"quarta-para-dois/backend/internal/handlers"
	"quarta-para-dois/backend/internal/middleware"
	"quarta-para-dois/backend/internal/nflverse"
	"quarta-para-dois/backend/internal/podcast"
	"quarta-para-dois/backend/internal/weather"
)

func newLogger(env string, w io.Writer) *slog.Logger {
	if env == "production" {
		return slog.New(slog.NewJSONHandler(w, nil))
	}
	return slog.New(slog.NewTextHandler(w, nil))
}

func newServer(addr string, h http.Handler) *http.Server {
	return &http.Server{
		Addr:              addr,
		Handler:           h,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
}

func main() {
	cfg, err := config.Load()
	if err != nil {
		slog.Error("load config", "err", err)
		os.Exit(1)
	}

	logger := newLogger(cfg.Env, os.Stdout)
	slog.SetDefault(logger)

	var sharedCache *cache.Redis
	if cfg.RedisURL != "" {
		sharedCache, err = cache.NewRedisFromURL(cfg.RedisURL)
		if err != nil {
			slog.Error("parse REDIS_URL", "err", err)
			os.Exit(1)
		}
	} else {
		sharedCache = cache.NewRedis(cfg.RedisAddr, cfg.RedisPassword, cfg.RedisTLS)
	}
	nflClient := nflverse.NewClient(sharedCache, cfg.GitHubToken, nflverse.Options{
		PBPURLFormat: cfg.PBPURLFormat,
		GamesCSVURL:  cfg.GamesCSVURL,
	})
	espnClient := espn.NewClient(sharedCache, espn.Options{BaseURL: cfg.ESPNBaseURL})
	gameService := games.NewService(nflClient, espnClient, nflClient, weather.NewClient(sharedCache, weather.Options{}), nflClient)

	podcastService := podcast.NewService(podcast.NewRedisStore(sharedCache.Client()), time.Now)

	r := chi.NewRouter()
	r.Use(chimiddleware.RequestID)
	r.Use(middleware.RequestLogger(logger))
	r.Use(chimiddleware.Recoverer)
	r.Use(middleware.Cors)

	r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte("ok"))
	})

	r.Route("/api", func(r chi.Router) {
		// Seasons
		r.Get("/seasons", handlers.SeasonsListHandler(gameService))
		r.Get("/current-week", handlers.CurrentWeekHandler(gameService))
		r.Get("/seasons/{year}/calendar", handlers.SeasonCalendarHandler(gameService))
		r.Get("/seasons/{year}/weeks", handlers.SeasonsWeeksHandler(gameService))
		r.Get("/seasons/{year}/weeks/{week}/games", handlers.SeasonsGamesHandler(gameService))

		// Games - specific routes first (chi matches in order)
		r.Get("/games/{gameID}/stats", handlers.GameStatsHandler(nflClient))
		r.Get("/games/{gameID}/plays", handlers.GamePlaysHandler(nflClient))
		r.Get("/games/{gameID}/drives", handlers.GameDrivesHandler(nflClient))
		r.Get("/games/{gameID}/injuries", handlers.GameInjuriesHandler(gameService))
		r.Get("/games/{gameID}/boxscore", handlers.GameBoxScoreHandler(gameService))
		r.Get("/games/{gameID}/weather", handlers.GameWeatherHandler(gameService))
		r.Get("/games/{gameID}", handlers.GameDetailHandler(gameService))

		// Podcast mode: shared running order and timers for one week
		r.Get("/podcast/{season}/{week}", handlers.PodcastGetHandler(podcastService))
		r.Post("/podcast/{season}/{week}/actions", handlers.PodcastActionHandler(podcastService))

		// Teams
		r.Get("/teams/{abbr}/games", handlers.TeamGamesHandler(gameService))
	})

	logger.Info("server starting", "port", cfg.Port)
	if err := newServer(":"+cfg.Port, r).ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		logger.Error("server stopped", "err", err)
		os.Exit(1)
	}
}
