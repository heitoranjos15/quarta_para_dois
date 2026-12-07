package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"quarta-para-dois/backend/internal/podcast"
)

type fakePodcast struct {
	err  error
	last podcast.Action
}

var podcastNow = time.Date(2026, 12, 7, 21, 0, 0, 0, time.UTC)

func (f *fakePodcast) Get(_ context.Context, _, _ int) (podcast.State, time.Time, error) {
	if f.err != nil {
		return podcast.State{}, time.Time{}, f.err
	}
	return podcast.Empty(), podcastNow, nil
}

func (f *fakePodcast) Do(_ context.Context, _, _ int, a podcast.Action) (podcast.State, time.Time, error) {
	f.last = a
	if f.err != nil {
		return podcast.State{}, time.Time{}, f.err
	}
	s := podcast.Empty()
	s.Version = 1
	return s, podcastNow, nil
}

func podcastRouter(svc PodcastService) http.Handler {
	r := chi.NewRouter()
	r.Get("/api/podcast/{season}/{week}", PodcastGetHandler(svc))
	r.Post("/api/podcast/{season}/{week}/actions", PodcastActionHandler(svc))
	return r
}

func serve(h http.Handler, method, path, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestPodcastGet(t *testing.T) {
	rec := serve(podcastRouter(&fakePodcast{}), http.MethodGet, "/api/podcast/2026/14", "")
	require.Equal(t, http.StatusOK, rec.Code)
	var body struct {
		Data map[string]json.RawMessage `json:"data"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	assert.JSONEq(t, `0`, string(body.Data["version"]))
	assert.JSONEq(t, `"2026-12-07T21:00:00Z"`, string(body.Data["server_time"]))
	assert.JSONEq(t, `[]`, string(body.Data["order"]))
}

func TestPodcastGetBadPath(t *testing.T) {
	for _, p := range []string{"/api/podcast/abc/14", "/api/podcast/2026/0", "/api/podcast/2026/23"} {
		rec := serve(podcastRouter(&fakePodcast{}), http.MethodGet, p, "")
		assert.Equal(t, http.StatusBadRequest, rec.Code, p)
	}
}

func TestPodcastAction(t *testing.T) {
	f := &fakePodcast{}
	rec := serve(podcastRouter(f), http.MethodPost, "/api/podcast/2026/14/actions", `{"type":"main_play"}`)
	require.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, "main_play", f.last.Type)
	assert.Contains(t, rec.Body.String(), `"version":1`)
}

func TestPodcastActionErrors(t *testing.T) {
	tests := []struct {
		name string
		body string
		err  error
		code int
	}{
		{"bad json", `{`, nil, http.StatusBadRequest},
		{"invalid action", `{"type":"nope"}`, podcast.ErrInvalidAction, http.StatusBadRequest},
		{"conflict", `{"type":"restore","state":{}}`, podcast.ErrConflict, http.StatusConflict},
		{"store down", `{"type":"main_play"}`, errors.New("redis down"), http.StatusServiceUnavailable},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			rec := serve(podcastRouter(&fakePodcast{err: tc.err}), http.MethodPost, "/api/podcast/2026/14/actions", tc.body)
			assert.Equal(t, tc.code, rec.Code)
			assert.Contains(t, rec.Body.String(), `"error"`)
		})
	}
}

func TestPodcastGetStoreDown(t *testing.T) {
	rec := serve(podcastRouter(&fakePodcast{err: errors.New("redis down")}), http.MethodGet, "/api/podcast/2026/14", "")
	assert.Equal(t, http.StatusServiceUnavailable, rec.Code)
}
