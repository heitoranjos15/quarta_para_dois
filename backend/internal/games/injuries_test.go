package games

import (
	"context"
	"errors"
	"os"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"quarta-para-dois/backend/internal/nflverse"
)

type fakeInjuries struct {
	rows []nflverse.Injury
	err  error
}

func (f fakeInjuries) Injuries(context.Context, int) ([]nflverse.Injury, error) {
	return f.rows, f.err
}

func injuriesFromFixture(t *testing.T) fakeInjuries {
	t.Helper()
	fh, err := os.Open("../nflverse/testdata/injuries_2026.parquet")
	require.NoError(t, err)
	defer func() { _ = fh.Close() }()
	rows, err := nflverse.ParseInjuries(fh)
	require.NoError(t, err)
	return fakeInjuries{rows: rows}
}

func injuryService(t *testing.T, inj InjurySource, sumErr error) *Service {
	t.Helper()
	f := detailFake(t, summaryFromFixture(t, "summary_final_401873007.json"), sumErr)
	return NewService(sampleIndex(t), f, inj, &fakeWeather{}, nil)
}

func names(ps []ReportedPlayer) []string {
	out := make([]string, len(ps))
	for i, p := range ps {
		out[i] = p.Name
	}
	return out
}

func TestInjuries_ReportSortedBySeverity(t *testing.T) {
	got, err := injuryService(t, injuriesFromFixture(t), nil).Injuries(context.Background(), "2026_06_DAL_GB")
	require.NoError(t, err)

	assert.Equal(t, "available", got.Report.Status)
	require.Len(t, got.Report.Home, 14)
	require.Len(t, got.Report.Away, 13)
	assert.Equal(t, []string{"Benjamin St-Juste", "Javon Hargrave", "Jonathan Ford", "Skyy Moore"}, names(got.Report.Home[:4]))
	for _, p := range got.Report.Home[:4] {
		assert.Equal(t, "Out", p.ReportStatus)
	}
	assert.Equal(t, "Jordon Riley", got.Report.Home[4].Name)
	assert.Equal(t, "Doubtful", got.Report.Home[4].ReportStatus)
	assert.Equal(t, []string{"Cobie Durant", "Drew Shelton"}, names(got.Report.Away[:2]))
}

func TestInjuries_InGameFinal(t *testing.T) {
	got, err := injuryService(t, injuriesFromFixture(t), nil).Injuries(context.Background(), "2026_06_DAL_GB")
	require.NoError(t, err)

	require.NotNil(t, got.InGame)
	var away, home []string
	for _, p := range got.InGame.Away {
		away = append(away, p.Player)
	}
	for _, p := range got.InGame.Home {
		home = append(home, p.Player)
	}
	assert.Equal(t, []string{"K.Turpin", "D.Winters"}, away)
	assert.Equal(t, []string{"M.Lloyd", "T.Kraft", "B.Cisse"}, home)
	assert.True(t, got.InGame.Home[0].Returned)
	assert.Equal(t, 2, got.InGame.Home[0].ReturnQuarter)
	assert.Equal(t, "12:44", got.InGame.Home[0].ReturnClock)
}

// A summary without play text (ESPN hasn't published plays yet) can't say "no injuries".
func TestInjuries_NoPlaysIsUnknown(t *testing.T) {
	sum := summaryFromFixture(t, "summary_final_401873007.json")
	sum.Plays = nil
	f := detailFake(t, sum, nil)
	svc := NewService(sampleIndex(t), f, injuriesFromFixture(t), &fakeWeather{}, nil)

	got, err := svc.Injuries(context.Background(), "2026_06_DAL_GB")
	require.NoError(t, err)
	assert.Nil(t, got.InGame)
	assert.Equal(t, "available", got.Report.Status)
}

func TestInjuries_Scheduled(t *testing.T) {
	got, err := injuryService(t, injuriesFromFixture(t), nil).Injuries(context.Background(), "2026_07_NE_CHI")
	require.NoError(t, err)

	assert.Nil(t, got.InGame)
	assert.Equal(t, "available", got.Report.Status) // the fixture carries week 7 practice reports
	assert.NotEmpty(t, got.Report.Home)
	assert.NotEmpty(t, got.Report.Away)
}

func TestInjuries_NoRowsForWeek(t *testing.T) {
	all := injuriesFromFixture(t)
	var rows []nflverse.Injury
	for _, r := range all.rows {
		if r.Week != 7 {
			rows = append(rows, r)
		}
	}
	got, err := injuryService(t, fakeInjuries{rows: rows}, nil).Injuries(context.Background(), "2026_07_NE_CHI")
	require.NoError(t, err)

	assert.Nil(t, got.InGame)
	assert.Equal(t, "not_published", got.Report.Status)
	assert.NotNil(t, got.Report.Home)
	assert.NotNil(t, got.Report.Away)
	assert.Empty(t, got.Report.Home)
	assert.Empty(t, got.Report.Away)
}

func TestInjuries_SummaryDown(t *testing.T) {
	got, err := injuryService(t, injuriesFromFixture(t), errors.New("espn down")).Injuries(context.Background(), "2026_06_DAL_GB")
	require.NoError(t, err)

	assert.Nil(t, got.InGame)
	assert.Equal(t, "available", got.Report.Status)
	assert.Len(t, got.Report.Home, 14)
}

func TestInjuries_Pre2009(t *testing.T) {
	got, err := injuryService(t, fakeInjuries{err: nflverse.ErrInjuriesNotAvailable}, nil).Injuries(context.Background(), "2026_06_DAL_GB")
	require.NoError(t, err)

	assert.Equal(t, "not_available", got.Report.Status)
	assert.Empty(t, got.Report.Home)
	assert.NotNil(t, got.Report.Away)
}

func TestInjuries_NotPublishedSentinel(t *testing.T) {
	got, err := injuryService(t, fakeInjuries{err: nflverse.ErrInjuriesNotPublished}, nil).Injuries(context.Background(), "2026_06_DAL_GB")
	require.NoError(t, err)

	assert.Equal(t, "not_published", got.Report.Status)
	assert.NotNil(t, got.Report.Home)
	assert.NotNil(t, got.Report.Away)
	assert.Empty(t, got.Report.Home)
	assert.Empty(t, got.Report.Away)
}

func TestInjuries_SourceErrorFails(t *testing.T) {
	_, err := injuryService(t, fakeInjuries{err: errors.New("boom")}, nil).Injuries(context.Background(), "2026_06_DAL_GB")
	assert.Error(t, err)
}

func TestInjuries_UnknownGame(t *testing.T) {
	_, err := injuryService(t, injuriesFromFixture(t), nil).Injuries(context.Background(), "2026_06_XXX_YYY")
	assert.ErrorIs(t, err, ErrNotFound)
}
