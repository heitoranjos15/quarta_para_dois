package weather

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync/atomic"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"quarta-para-dois/backend/internal/cache"
)

type fakeMeteo struct {
	srv      *httptest.Server
	requests atomic.Int32
	lastPath atomic.Value // string
	lastQ    atomic.Value // url.Values
}

func newFakeMeteo(t *testing.T) *fakeMeteo {
	t.Helper()
	f := &fakeMeteo{}
	f.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.requests.Add(1)
		f.lastPath.Store(r.URL.Path)
		f.lastQ.Store(r.URL.Query())
		times, temps, codes := "", "", ""
		precip, snow, wind, gusts := "", "", "", ""
		for h := 0; h < 24; h++ {
			sep := ","
			if h == 0 {
				sep = ""
			}
			times += fmt.Sprintf(`%s"2026-10-19T%02d:00"`, sep, h)
			temps += fmt.Sprintf("%s%d.5", sep, 50+h)
			precip += fmt.Sprintf("%s0.%02d", sep, h+1)
			snow += fmt.Sprintf("%s1.%d", sep, h)
			wind += fmt.Sprintf("%s%d.5", sep, 5+h)
			gusts += fmt.Sprintf("%s%d.5", sep, 20+h)
			codes += fmt.Sprintf("%s%d", sep, []int{0, 3, 61, 73, 95, 4}[h%6])
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = fmt.Fprintf(w, `{"hourly":{"time":[%s],"temperature_2m":[%s],"precipitation":[%s],"snowfall":[%s],"weather_code":[%s],"wind_speed_10m":[%s],"wind_gusts_10m":[%s]}}`,
			times, temps, precip, snow, codes, wind, gusts)
	}))
	t.Cleanup(f.srv.Close)
	return f
}

func (f *fakeMeteo) client(t *testing.T) *Client {
	t.Helper()
	mr := miniredis.RunT(t)
	return NewClient(cache.NewRedis(mr.Addr(), "", false), Options{ForecastURL: f.srv.URL + "/forecast", ArchiveURL: f.srv.URL + "/archive"})
}

var testQuery = Query{
	Coord: Coord{Lat: 44.501, Lon: -88.062},
	From:  time.Date(2026, 10, 19, 0, 0, 0, 0, time.UTC),
	To:    time.Date(2026, 10, 19, 4, 0, 0, 0, time.UTC),
}

func TestHourly_RequestAndFilter(t *testing.T) {
	f := newFakeMeteo(t)
	hours, err := f.client(t).Hourly(context.Background(), testQuery, 0)
	require.NoError(t, err)

	assert.Equal(t, "/forecast", f.lastPath.Load())
	q := f.lastQ.Load().(url.Values)
	want := map[string]string{
		"latitude":           "44.501",
		"longitude":          "-88.062",
		"hourly":             "temperature_2m,precipitation,snowfall,weather_code,wind_speed_10m,wind_gusts_10m",
		"temperature_unit":   "fahrenheit",
		"wind_speed_unit":    "mph",
		"precipitation_unit": "inch",
		"timezone":           "GMT",
		"start_date":         "2026-10-19",
		"end_date":           "2026-10-19",
	}
	for k, v := range want {
		assert.Equal(t, []string{v}, q[k], k)
	}

	require.Len(t, hours, 5)
	assert.Equal(t, testQuery.From, hours[0].Time)
	assert.Equal(t, testQuery.To, hours[4].Time)
	assert.Equal(t, []string{"clear", "cloudy", "rain", "snow", "storm"},
		[]string{hours[0].Condition, hours[1].Condition, hours[2].Condition, hours[3].Condition, hours[4].Condition})
	assert.InDelta(t, 51.5, hours[1].TemperatureF, 0.001)
	assert.InDelta(t, 0.02, hours[1].PrecipitationIn, 0.0001)
	assert.InDelta(t, 1.1, hours[1].SnowfallIn, 0.0001)
	assert.InDelta(t, 6.5, hours[1].WindMph, 0.0001)
	assert.InDelta(t, 21.5, hours[1].GustsMph, 0.0001)
}

func TestHourly_Archive(t *testing.T) {
	f := newFakeMeteo(t)
	q := testQuery
	q.Archive = true
	_, err := f.client(t).Hourly(context.Background(), q, 0)
	require.NoError(t, err)
	assert.Equal(t, "/archive", f.lastPath.Load())
}

func TestHourly_TTLZeroNotCached(t *testing.T) {
	f := newFakeMeteo(t)
	c := f.client(t)
	for range 2 {
		_, err := c.Hourly(context.Background(), testQuery, 0)
		require.NoError(t, err)
	}
	assert.Equal(t, int32(2), f.requests.Load())

	f2 := newFakeMeteo(t)
	c2 := f2.client(t)
	for range 2 {
		hours, err := c2.Hourly(context.Background(), testQuery, time.Hour)
		require.NoError(t, err)
		assert.Len(t, hours, 5)
	}
	assert.Equal(t, int32(1), f2.requests.Load())
}

func TestHourly_Non200NotCached(t *testing.T) {
	var n atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		n.Add(1)
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	defer srv.Close()
	mr := miniredis.RunT(t)
	c := NewClient(cache.NewRedis(mr.Addr(), "", false), Options{ForecastURL: srv.URL})
	for range 2 {
		_, err := c.Hourly(context.Background(), testQuery, time.Hour)
		require.Error(t, err)
	}
	assert.Equal(t, int32(2), n.Load())
}

func serveBody(t *testing.T, body string, n *atomic.Int32) *Client {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		n.Add(1)
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(srv.Close)
	mr := miniredis.RunT(t)
	return NewClient(cache.NewRedis(mr.Addr(), "", false), Options{ForecastURL: srv.URL})
}

func TestHourly_DropsHoursWithMissingReadings(t *testing.T) {
	var n atomic.Int32
	c := serveBody(t, `{"hourly":{"time":["2026-10-19T00:00","2026-10-19T01:00","2026-10-19T02:00"],
		"temperature_2m":[50,51,52],"precipitation":[0,0,0],"snowfall":[0,0,0],"weather_code":[0,null,3],
		"wind_speed_10m":[5,6,7],"wind_gusts_10m":[9,null,11]}}`, &n)
	hours, err := c.Hourly(context.Background(), testQuery, 0)
	require.NoError(t, err)
	require.Len(t, hours, 2)
	assert.Equal(t, 0, hours[0].Time.Hour())
	assert.Equal(t, 2, hours[1].Time.Hour())
}

func TestHourly_NullWeatherCodeKeepsHour(t *testing.T) {
	var n atomic.Int32
	c := serveBody(t, `{"hourly":{"time":["2026-10-19T00:00"],"temperature_2m":[50],"precipitation":[0],
		"snowfall":[0],"weather_code":[null],"wind_speed_10m":[5],"wind_gusts_10m":[9]}}`, &n)
	hours, err := c.Hourly(context.Background(), testQuery, 0)
	require.NoError(t, err)
	require.Len(t, hours, 1)
	assert.Equal(t, "", hours[0].Condition)
}

func TestHourly_EmptyResultNotCached(t *testing.T) {
	var n atomic.Int32
	c := serveBody(t, `{"hourly":{"time":[]}}`, &n)
	for range 2 {
		hours, err := c.Hourly(context.Background(), testQuery, time.Hour)
		require.NoError(t, err)
		assert.Empty(t, hours)
	}
	assert.Equal(t, int32(2), n.Load())
}
