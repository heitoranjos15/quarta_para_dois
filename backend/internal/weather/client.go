// Package weather reads hourly weather from Open-Meteo (free, no key), in US units.
package weather

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strconv"
	"time"

	"quarta-para-dois/backend/internal/cache"
)

const (
	defaultForecastURL = "https://api.open-meteo.com/v1/forecast"
	defaultArchiveURL  = "https://archive-api.open-meteo.com/v1/archive"

	// Bump when the cached value's shape changes, so values from older builds are ignored.
	cacheVersion = "v1"

	hourlyVars = "temperature_2m,precipitation,snowfall,weather_code,wind_speed_10m,wind_gusts_10m"
)

// Hour is one hour of weather; Time is UTC.
type Hour struct {
	Time            time.Time `json:"time"`
	Condition       string    `json:"condition"` // clear | cloudy | fog | rain | snow | storm | ""
	TemperatureF    float64   `json:"temperature_f"`
	PrecipitationIn float64   `json:"precipitation_in"`
	SnowfallIn      float64   `json:"snowfall_in"`
	WindMph         float64   `json:"wind_mph"`
	GustsMph        float64   `json:"gusts_mph"`
}

// Query asks for the hours in [From, To], both whole UTC hours.
type Query struct {
	Coord    Coord
	From, To time.Time
	Archive  bool // use the historical archive instead of the forecast
}

type Options struct {
	ForecastURL, ArchiveURL string
	HTTP                    *http.Client
}

type Client struct {
	cache    cache.Cache
	http     *http.Client
	forecast string
	archive  string
}

func NewClient(c cache.Cache, opts Options) *Client {
	if opts.ForecastURL == "" {
		opts.ForecastURL = defaultForecastURL
	}
	if opts.ArchiveURL == "" {
		opts.ArchiveURL = defaultArchiveURL
	}
	if opts.HTTP == nil {
		opts.HTTP = &http.Client{Timeout: 10 * time.Second}
	}
	return &Client{cache: c, http: opts.HTTP, forecast: opts.ForecastURL, archive: opts.ArchiveURL}
}

// Hourly returns the hours in [q.From, q.To]. A ttl of 0 skips the cache entirely.
func (c *Client) Hourly(ctx context.Context, q Query, ttl time.Duration) ([]Hour, error) {
	base, kind := c.forecast, "forecast"
	if q.Archive {
		base, kind = c.archive, "archive"
	}
	key := fmt.Sprintf("weather:%s:%.3f:%.3f:%d:%d:%s", cacheVersion, q.Coord.Lat, q.Coord.Lon, q.From.Unix(), q.To.Unix(), kind)

	if ttl > 0 {
		var cached []Hour
		if ok, err := c.cache.Get(ctx, key, &cached); err != nil {
			slog.Warn("cache get", "key", key, "err", err)
		} else if ok {
			return cached, nil
		}
	}

	hours, err := c.fetch(ctx, base, q)
	if err != nil {
		return nil, err
	}

	if ttl > 0 && len(hours) > 0 { // an empty answer may just be data not published yet
		if err := c.cache.Set(ctx, key, hours, ttl); err != nil {
			slog.Warn("cache set", "key", key, "err", err)
		}
	}
	return hours, nil
}

func (c *Client) fetch(ctx context.Context, base string, q Query) ([]Hour, error) {
	params := url.Values{}
	params.Set("latitude", strconv.FormatFloat(q.Coord.Lat, 'f', -1, 64))
	params.Set("longitude", strconv.FormatFloat(q.Coord.Lon, 'f', -1, 64))
	params.Set("hourly", hourlyVars)
	params.Set("temperature_unit", "fahrenheit")
	params.Set("wind_speed_unit", "mph")
	params.Set("precipitation_unit", "inch")
	params.Set("timezone", "GMT")
	params.Set("start_date", q.From.UTC().Format(time.DateOnly))
	params.Set("end_date", q.To.UTC().Format(time.DateOnly))

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"?"+params.Encode(), nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/json")

	resp, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("open-meteo returned status %d", resp.StatusCode)
	}
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}

	var doc struct {
		Hourly struct {
			Time          []string   `json:"time"`
			Temperature   []*float64 `json:"temperature_2m"`
			Precipitation []*float64 `json:"precipitation"`
			Snowfall      []*float64 `json:"snowfall"`
			WeatherCode   []*int     `json:"weather_code"`
			WindSpeed     []*float64 `json:"wind_speed_10m"`
			WindGusts     []*float64 `json:"wind_gusts_10m"`
		} `json:"hourly"`
	}
	if err := json.Unmarshal(body, &doc); err != nil {
		return nil, err
	}

	h := doc.Hourly
	hours := []Hour{}
	for i, ts := range h.Time {
		t, err := time.ParseInLocation("2006-01-02T15:04", ts, time.UTC)
		if err != nil {
			return nil, fmt.Errorf("open-meteo time %q: %w", ts, err)
		}
		if t.Before(q.From) || t.After(q.To) {
			continue
		}
		temp, precip, snow := at(h.Temperature, i), at(h.Precipitation, i), at(h.Snowfall, i)
		wind, gusts := at(h.WindSpeed, i), at(h.WindGusts, i)
		if temp == nil || precip == nil || snow == nil || wind == nil || gusts == nil {
			continue // a missing reading must not pass for calm or dry weather
		}
		hour := Hour{
			Time:            t,
			TemperatureF:    *temp,
			PrecipitationIn: *precip,
			SnowfallIn:      *snow,
			WindMph:         *wind,
			GustsMph:        *gusts,
		}
		if code := at(h.WeatherCode, i); code != nil {
			hour.Condition = Condition(*code)
		}
		hours = append(hours, hour)
	}
	return hours, nil
}

func at[T any](s []*T, i int) *T {
	if i < len(s) {
		return s[i]
	}
	return nil
}
