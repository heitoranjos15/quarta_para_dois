package games

import (
	"context"
	"log/slog"
	"time"

	"quarta-para-dois/backend/internal/espn"
	"quarta-para-dois/backend/internal/weather"
)

const (
	forecastHorizonDays = 15                  // Open-Meteo's forecast API accepts dates up to today's UTC date + 15 days
	archiveAfter        = 60 * 24 * time.Hour // older games come from the archive API
	gameLength          = 3*time.Hour + 30*time.Minute
	finalTTL            = 30 * 24 * time.Hour
	scheduledTTL        = time.Hour
)

type GameWeather struct {
	Status      string         `json:"status"`       // "available" | "indoors" | "not_yet" | "not_available"
	Source      string         `json:"source"`       // "forecast" | "observed" | ""
	RoofPending bool           `json:"roof_pending"` // retractable roof, decision not known yet
	Summary     string         `json:"summary"`
	Hours       []weather.Hour `json:"hours"` // never null
}

func noWeather(status string, roofPending bool) GameWeather {
	return GameWeather{Status: status, RoofPending: roofPending, Hours: []weather.Hour{}}
}

// Weather is the conditions for the game's kickoff window: observed once the game is final,
// forecast before. Weather trouble never fails the request; only a missing game does.
func (s *Service) Weather(ctx context.Context, gameID string) (GameWeather, error) {
	g, err := s.Game(ctx, gameID)
	if err != nil {
		return GameWeather{}, err
	}
	final := g.Status == string(espn.StatusFinal)
	if g.Roof == "" && final {
		// Only a finished game without an nflverse roof needs ESPN's venue.indoor (GameDetail's fallback).
		d, err := s.GameDetail(ctx, gameID)
		if err != nil {
			return GameWeather{}, err
		}
		g = d.Game
	}

	if g.Roof == "dome" || g.Roof == "closed" || (g.Roof == "" && final && g.Indoor) {
		return noWeather("indoors", false), nil
	}
	// A retractable roof with no decision yet; reported with every status below.
	roofPending := g.Roof == "" && !final

	kickoff, err := time.Parse(time.RFC3339, g.Kickoff)
	if err != nil {
		return noWeather("not_available", roofPending), nil
	}
	coord, ok := weather.StadiumCoord(g.StadiumID)
	if !ok {
		slog.Warn("no coordinates for stadium; weather not available", "game_id", gameID, "stadium_id", g.StadiumID)
		return noWeather("not_available", roofPending), nil
	}

	now := s.now()
	kickoff = kickoff.UTC()
	q := weather.Query{
		Coord:   coord,
		From:    kickoff.Truncate(time.Hour),
		To:      kickoff.Add(gameLength).Truncate(time.Hour),
		Archive: kickoff.Before(now.Add(-archiveAfter)),
	}
	if q.To.Before(kickoff.Add(gameLength)) {
		q.To = q.To.Add(time.Hour)
	}
	// Compared on whole UTC dates: the provider rejects any window ending past the last allowed day.
	lastForecastDay := now.UTC().Truncate(24*time.Hour).AddDate(0, 0, forecastHorizonDays)
	if q.To.Truncate(24 * time.Hour).After(lastForecastDay) {
		return noWeather("not_yet", roofPending), nil
	}

	var ttl time.Duration
	source := "forecast"
	switch g.Status {
	case string(espn.StatusFinal):
		ttl, source = finalTTL, "observed"
	case string(espn.StatusScheduled):
		ttl = scheduledTTL
	}

	hours, err := s.wx.Hourly(ctx, q, ttl)
	if err != nil {
		slog.Warn("weather unavailable", "game_id", gameID, "err", err)
		return noWeather("not_available", roofPending), nil
	}
	if len(hours) == 0 {
		return noWeather("not_available", roofPending), nil
	}
	return GameWeather{
		Status:      "available",
		Source:      source,
		RoofPending: roofPending,
		Summary:     weather.Summarize(hours),
		Hours:       hours,
	}, nil
}
