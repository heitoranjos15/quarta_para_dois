package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"

	"quarta-para-dois/backend/internal/podcast"
)

// PodcastService reads and changes the shared podcast-mode state of one week.
type PodcastService interface {
	Get(ctx context.Context, season, week int) (podcast.State, time.Time, error)
	Do(ctx context.Context, season, week int, a podcast.Action) (podcast.State, time.Time, error)
}

// PodcastResponse is the state plus the server's clock, so screens can line up their timers.
type PodcastResponse struct {
	podcast.State
	ServerTime time.Time `json:"server_time"`
}

const maxActionBody = 64 << 10

func podcastWeek(w http.ResponseWriter, r *http.Request) (season, week int, ok bool) {
	season, err := strconv.Atoi(chi.URLParam(r, "season"))
	if err != nil {
		respondError(w, "invalid season", http.StatusBadRequest)
		return 0, 0, false
	}
	week, err = strconv.Atoi(chi.URLParam(r, "week"))
	if err != nil || week < 1 || week > 22 {
		respondError(w, "invalid week", http.StatusBadRequest)
		return 0, 0, false
	}
	return season, week, true
}

func respondPodcast(w http.ResponseWriter, s podcast.State, at time.Time, season int, err error) {
	switch {
	case err == nil:
		respond(w, PodcastResponse{State: s, ServerTime: at.UTC()}, false, season, http.StatusOK)
	case errors.Is(err, podcast.ErrInvalidAction):
		respondError(w, err.Error(), http.StatusBadRequest)
	case errors.Is(err, podcast.ErrConflict):
		respondError(w, err.Error(), http.StatusConflict)
	default:
		slog.Error("podcast store", "err", err)
		respondError(w, "podcast state unavailable", http.StatusServiceUnavailable)
	}
}

// PodcastGetHandler serves GET /api/podcast/{season}/{week}.
func PodcastGetHandler(svc PodcastService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		season, week, ok := podcastWeek(w, r)
		if !ok {
			return
		}
		s, at, err := svc.Get(r.Context(), season, week)
		respondPodcast(w, s, at, season, err)
	}
}

// PodcastActionHandler serves POST /api/podcast/{season}/{week}/actions.
func PodcastActionHandler(svc PodcastService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		season, week, ok := podcastWeek(w, r)
		if !ok {
			return
		}
		var a podcast.Action
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxActionBody)).Decode(&a); err != nil {
			respondError(w, "invalid body", http.StatusBadRequest)
			return
		}
		s, at, err := svc.Do(r.Context(), season, week, a)
		respondPodcast(w, s, at, season, err)
	}
}
