package nflverse

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"quarta-para-dois/backend/internal/cache"
)

func readInjuriesFixture(t *testing.T) []byte {
	t.Helper()
	data, err := os.ReadFile("testdata/injuries_2026.parquet")
	require.NoError(t, err)
	return data
}

func TestParseInjuries_Fixture(t *testing.T) {
	rows, err := ParseInjuries(bytes.NewReader(readInjuriesFixture(t)))
	require.NoError(t, err)
	require.Len(t, rows, 1812)

	var dal, gb []Injury
	for _, r := range rows {
		if r.Season == 2026 && r.Week == 6 && r.Team == "DAL" {
			dal = append(dal, r)
		}
		if r.Season == 2026 && r.Week == 6 && r.Team == "GB" {
			gb = append(gb, r)
		}
	}
	require.Len(t, dal, 13)
	require.Len(t, gb, 14)
	require.Contains(t, dal, Injury{
		Season: 2026, Week: 6, Team: "DAL",
		Name: "Cobie Durant", Position: "CB",
		ReportInjury: "Hamstring", ReportStatus: "Out",
		PracticeInjury: dalDurantPracticeInjury(dal),
		PracticeStatus: "Did Not Participate In Practice",
	})
}

// dalDurantPracticeInjury reads the fixture's own value: the brief doesn't pin it.
func dalDurantPracticeInjury(dal []Injury) string {
	for _, r := range dal {
		if r.Name == "Cobie Durant" {
			return r.PracticeInjury
		}
	}
	return ""
}

type injuriesFixture struct {
	srv       *httptest.Server
	downloads atomic.Int32
	status    atomic.Int32
	now       time.Time
}

func newInjuriesFixture(t *testing.T) *injuriesFixture {
	t.Helper()
	data := readInjuriesFixture(t)
	f := &injuriesFixture{now: time.Date(2026, 10, 21, 12, 0, 0, 0, time.UTC)}
	f.status.Store(http.StatusOK)
	f.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.downloads.Add(1)
		if s := int(f.status.Load()); s != http.StatusOK {
			w.WriteHeader(s)
			return
		}
		_, _ = w.Write(data)
	}))
	t.Cleanup(f.srv.Close)
	return f
}

func (f *injuriesFixture) client() *Client {
	return NewClient(cache.NewRedis("127.0.0.1:1", "", false), "", Options{
		InjuriesURLFormat: f.srv.URL + "/injuries_%d.parquet",
		InjuriesRefetch:   time.Hour,
		Now:               func() time.Time { return f.now },
	})
}

func TestInjuries_Pre2009(t *testing.T) {
	f := newInjuriesFixture(t)
	_, err := f.client().Injuries(context.Background(), 2008)
	require.ErrorIs(t, err, ErrInjuriesNotAvailable)
	require.Zero(t, f.downloads.Load())
}

func TestInjuries_NotPublished(t *testing.T) {
	f := newInjuriesFixture(t)
	f.status.Store(http.StatusNotFound)
	_, err := f.client().Injuries(context.Background(), 2026)
	require.ErrorIs(t, err, ErrInjuriesNotPublished)
}

func TestInjuries_Refetch(t *testing.T) {
	f := newInjuriesFixture(t)
	c := f.client()
	ctx := context.Background()

	first, err := c.Injuries(ctx, 2026)
	require.NoError(t, err)
	require.Len(t, first, 1812)
	_, err = c.Injuries(ctx, 2026)
	require.NoError(t, err)
	require.EqualValues(t, 1, f.downloads.Load())

	f.now = f.now.Add(2 * time.Hour)
	_, err = c.Injuries(ctx, 2026)
	require.NoError(t, err)
	require.EqualValues(t, 2, f.downloads.Load())
}

func TestInjuries_FailedRefetchKeepsLastGoodRows(t *testing.T) {
	f := newInjuriesFixture(t)
	c := f.client()
	ctx := context.Background()

	_, err := c.Injuries(ctx, 2026)
	require.NoError(t, err)

	f.status.Store(http.StatusInternalServerError)
	f.now = f.now.Add(2 * time.Hour)
	rows, err := c.Injuries(ctx, 2026)
	require.NoError(t, err)
	require.Len(t, rows, 1812)
	require.EqualValues(t, 2, f.downloads.Load())

	// The failure is throttled too: no download on every request during an outage.
	_, err = c.Injuries(ctx, 2026)
	require.NoError(t, err)
	require.EqualValues(t, 2, f.downloads.Load())
}
