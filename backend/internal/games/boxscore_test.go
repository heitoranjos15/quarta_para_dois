package games

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"quarta-para-dois/backend/internal/espn"
	"quarta-para-dois/backend/internal/nflverse"
)

type fakePlays struct {
	plays []nflverse.Play
	err   error
}

func (f fakePlays) GamePlays(context.Context, string) ([]nflverse.Play, error) {
	return f.plays, f.err
}

func play(team, playType, passer, rusher, receiver string, epa float64) nflverse.Play {
	return nflverse.Play{
		Posteam: team, PlayType: playType, EPA: &epa,
		PasserPlayerName: passer, RusherPlayerName: rusher, ReceiverPlayerName: receiver,
	}
}

func ath(first, last string) espn.BoxAthlete {
	return espn.BoxAthlete{Name: first + " " + last, FirstName: first, LastName: last, Jersey: "1", Stats: []string{"1"}}
}

func cat(team, name string, athletes ...espn.BoxAthlete) espn.BoxCategory {
	return espn.BoxCategory{Team: team, Name: name, Labels: []string{"X"}, Totals: []string{"9"}, Athletes: athletes}
}

func boxService(t *testing.T, sum espn.Summary, plays PlaysSource) *Service {
	return NewService(sampleIndex(t), detailFake(t, sum, nil), fakeInjuries{}, &fakeWeather{}, plays)
}

func findCat(t *testing.T, bs BoxScore, team, category string) BoxCategory {
	t.Helper()
	for _, c := range bs.Players {
		if c.Team == team && c.Category == category {
			return c
		}
	}
	t.Fatalf("no %s %s category", team, category)
	return BoxCategory{}
}

func TestNflverseShortName(t *testing.T) {
	assert.Equal(t, "C.Lamb", nflverseShortName("CeeDee", "Lamb"))
	assert.Equal(t, "P.Strong", nflverseShortName("Pierre", "Strong Jr."))
	assert.Equal(t, "M.Harrison", nflverseShortName("Marvin", "Harrison Jr."))
	assert.Equal(t, "K.Walker", nflverseShortName("Kenneth", "Walker III"))
}

func TestBoxScore_EPA(t *testing.T) {
	sum := espn.Summary{Players: []espn.BoxCategory{
		cat("DAL", "passing", ath("Dak", "Prescott")),
		cat("DAL", "rushing", ath("Javonte", "Williams")),
		cat("DAL", "receiving", ath("CeeDee", "Lamb")),
		cat("GB", "passing", ath("Jordan", "Love")),
	}}
	plays := fakePlays{plays: []nflverse.Play{
		play("DAL", "pass", "D.Prescott", "", "C.Lamb", -3.0),
		play("DAL", "pass", "D.Prescott", "", "", 1.0),
		play("DAL", "run", "", "J.Williams", "", 0.5),
		play("DAL", "pass", "D.Prescott", "", "J.Williams", 99),            // not in a receiving table
		{Posteam: "DAL", PlayType: "pass", PasserPlayerName: "D.Prescott"}, // EPA unknown: ignored
		play("GB", "pass", "D.Prescott", "", "", 50),                       // other team's play
	}}
	bs, err := boxService(t, sum, plays).BoxScore(context.Background(), "2026_06_DAL_GB")
	require.NoError(t, err)

	pass := findCat(t, bs, "DAL", "passing")
	require.NotNil(t, pass.Athletes[0].EPA)
	// Prescott: -3.0 + 1.0 + 99 (Williams' catch is still a Prescott pass).
	assert.InDelta(t, 97.0, *pass.Athletes[0].EPA, 1e-9)
	require.NotNil(t, pass.TotalEPA)
	assert.InDelta(t, 97.0, *pass.TotalEPA, 1e-9)

	rec := findCat(t, bs, "DAL", "receiving")
	require.NotNil(t, rec.Athletes[0].EPA)
	assert.InDelta(t, -3.0, *rec.Athletes[0].EPA, 1e-9)
	require.NotNil(t, rec.TotalEPA)
	assert.InDelta(t, -3.0, *rec.TotalEPA, 1e-9)

	rush := findCat(t, bs, "DAL", "rushing")
	require.NotNil(t, rush.Athletes[0].EPA)
	assert.InDelta(t, 0.5, *rush.Athletes[0].EPA, 1e-9)

	gb := findCat(t, bs, "GB", "passing")
	assert.Nil(t, gb.Athletes[0].EPA, "no matching GB play for that name")
	assert.Nil(t, gb.TotalEPA)
}

func TestBoxScore_OtherCategoriesHaveNoEPA(t *testing.T) {
	sum := espn.Summary{Players: []espn.BoxCategory{cat("GB", "defensive", ath("Micah", "Parsons"))}}
	plays := fakePlays{plays: []nflverse.Play{play("GB", "pass", "M.Parsons", "M.Parsons", "M.Parsons", 2)}}
	bs, err := boxService(t, sum, plays).BoxScore(context.Background(), "2026_06_DAL_GB")
	require.NoError(t, err)
	d := findCat(t, bs, "GB", "defensive")
	assert.Nil(t, d.Athletes[0].EPA)
	assert.Nil(t, d.TotalEPA)
}

func TestBoxScore_AmbiguousNameNull(t *testing.T) {
	sum := espn.Summary{Players: []espn.BoxCategory{
		cat("DAL", "receiving", ath("John", "Smith"), ath("Jane", "Smith"), ath("CeeDee", "Lamb")),
	}}
	plays := fakePlays{plays: []nflverse.Play{
		play("DAL", "pass", "D.Prescott", "", "J.Smith", 4),
		play("DAL", "pass", "D.Prescott", "", "C.Lamb", 1),
	}}
	bs, err := boxService(t, sum, plays).BoxScore(context.Background(), "2026_06_DAL_GB")
	require.NoError(t, err)
	rec := findCat(t, bs, "DAL", "receiving")
	assert.Nil(t, rec.Athletes[0].EPA)
	assert.Nil(t, rec.Athletes[1].EPA)
	require.NotNil(t, rec.Athletes[2].EPA)
	require.NotNil(t, rec.TotalEPA)
	assert.InDelta(t, 1.0, *rec.TotalEPA, 1e-9, "ambiguous athletes are left out of the total")
}

func TestBoxScore_NoPlaysEPANull(t *testing.T) {
	sum := summaryFromFixture(t, "summary_final_401873007.json")
	for name, src := range map[string]PlaysSource{
		"not found": fakePlays{err: nflverse.ErrGameNotFound},
		"empty":     fakePlays{},
		"error":     fakePlays{err: errors.New("boom")},
	} {
		t.Run(name, func(t *testing.T) {
			bs, err := boxService(t, sum, src).BoxScore(context.Background(), "2026_06_DAL_GB")
			require.NoError(t, err)
			assert.NotEmpty(t, bs.TeamStats)
			require.NotEmpty(t, bs.Players)
			for _, c := range bs.Players {
				assert.Nil(t, c.TotalEPA)
				for _, a := range c.Athletes {
					assert.Nil(t, a.EPA)
				}
			}
		})
	}
}

func TestBoxScore_NotAvailable(t *testing.T) {
	ix := csvIndex(t, "2026_06_A_B,2026,REG,6,2026-10-15,20:15,A,B,")
	svc := NewService(ix, newFake(t), fakeInjuries{}, &fakeWeather{}, fakePlays{})
	_, err := svc.BoxScore(context.Background(), "2026_06_A_B")
	assert.ErrorIs(t, err, ErrBoxScoreNotAvailable)

	// ESPN failing is an upstream error (503), not "not available yet" (404).
	svc = NewService(sampleIndex(t), detailFake(t, espn.Summary{}, errors.New("espn down")), fakeInjuries{}, &fakeWeather{}, fakePlays{})
	_, err = svc.BoxScore(context.Background(), "2026_06_DAL_GB")
	require.Error(t, err)
	assert.NotErrorIs(t, err, ErrBoxScoreNotAvailable)
	assert.ErrorContains(t, err, "espn down")

	_, err = svc.BoxScore(context.Background(), "2026_06_XXX_YYY")
	assert.ErrorIs(t, err, ErrNotFound)
}

func TestBoxScore_TeamStatsHomeAway(t *testing.T) {
	sum := summaryFromFixture(t, "summary_final_401873007.json")
	bs, err := boxService(t, sum, fakePlays{}).BoxScore(context.Background(), "2026_06_DAL_GB")
	require.NoError(t, err)
	require.Len(t, bs.TeamStats, 25)
	assert.Equal(t, BoxTeamStat{"firstDowns", "1st Downs", "20", "24"}, bs.TeamStats[0])
}

func TestBoxScore_ScheduledGameIsEmptyNotNull(t *testing.T) {
	bs, err := boxService(t, espn.Summary{}, fakePlays{}).BoxScore(context.Background(), "2026_06_DAL_GB")
	require.NoError(t, err)
	assert.NotNil(t, bs.TeamStats)
	assert.NotNil(t, bs.Players)
}

func TestBoxScore_NilArraysMarshalEmpty(t *testing.T) {
	sum := espn.Summary{Players: []espn.BoxCategory{{
		Team: "DAL", Name: "passing", Labels: nil, Totals: nil,
		Athletes: []espn.BoxAthlete{{Name: "Dak Prescott", FirstName: "Dak", LastName: "Prescott", Stats: nil}},
	}}}
	bs, err := boxService(t, sum, fakePlays{}).BoxScore(context.Background(), "2026_06_DAL_GB")
	require.NoError(t, err)
	raw, err := json.Marshal(bs)
	require.NoError(t, err)
	assert.Contains(t, string(raw), `"totals":[]`)
	assert.Contains(t, string(raw), `"labels":[]`)
	assert.Contains(t, string(raw), `"stats":[]`)
}

func TestBoxScore_NilPlaysSourceEPANull(t *testing.T) {
	sum := espn.Summary{Players: []espn.BoxCategory{cat("DAL", "passing", ath("Dak", "Prescott"))}}
	svc := NewService(sampleIndex(t), detailFake(t, sum, nil), fakeInjuries{}, &fakeWeather{}, nil)
	bs, err := svc.BoxScore(context.Background(), "2026_06_DAL_GB")
	require.NoError(t, err)
	pass := findCat(t, bs, "DAL", "passing")
	assert.Nil(t, pass.TotalEPA)
	assert.Nil(t, pass.Athletes[0].EPA)
}
