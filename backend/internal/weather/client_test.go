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
		times, temps, zeros, codes := "", "", "", ""
		for h := 0; h < 24; h++ {
			sep := ","
			if h == 0 {
				sep = ""
			}
			times += fmt.Sprintf(`%s"2026-10-19T%02d:00"`, sep, h)
			temps += fmt.Sprintf("%s%d.5", sep, 50+h)
			zeros += sep + "0.0"
			codes += fmt.Sprintf("%s%d", sep, []int{0, 3, 61, 73, 95, 4}[h%6])
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = fmt.Fprintf(w, `{"hourly":{"time":[%s],"temperature_2m":[%s],"precipitation":[%s],"snowfall":[%s],"weather_code":[%s],"wind_speed_10m":[%s],"wind_gusts_10m":[%s]}}`,
			times, temps, zeros, zeros, codes, zeros, zeros)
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
