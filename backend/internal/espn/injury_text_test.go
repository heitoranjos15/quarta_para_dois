package espn

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestParseInGameInjuries_Fixture(t *testing.T) {
	f := newFakeESPN(t, fixture(t, "summary_final_401873007.json"))
	s, err := f.client(t).Summary(context.Background(), "401873007")
	require.NoError(t, err)

	assert.Equal(t, []InGameInjury{
		{Team: "DAL", Player: "K.Turpin", Quarter: 1, Clock: "15:00"},
		{Team: "GB", Player: "M.Lloyd", Quarter: 1, Clock: "1:53", Returned: true, ReturnQuarter: 2, ReturnClock: "12:44"},
		{Team: "DAL", Player: "D.Winters", Quarter: 2, Clock: "13:36"},
		{Team: "GB", Player: "T.Kraft", Quarter: 2, Clock: "1:45", Returned: true, ReturnQuarter: 3, ReturnClock: "14:55"},
		{Team: "GB", Player: "B.Cisse", Quarter: 4, Clock: "8:09"},
	}, ParseInGameInjuries(s.Plays))
}

func TestParseInGameInjuries_JerseyNumber(t *testing.T) {
	got := ParseInGameInjuries([]SummaryPlay{
		{Text: "WAS-17-T.McLaurin was injured during the play."},
	})
	assert.Equal(t, []InGameInjury{{Team: "WAS", Player: "T.McLaurin"}}, got)
}

func TestParseInGameInjuries_NameShapes(t *testing.T) {
	got := ParseInGameInjuries([]SummaryPlay{
		{Text: "DET-A.St. Brown was injured during the play."},
		{Text: "SEA-J.Smith-Njigba was injured during the play."},
	})
	require.Len(t, got, 2)
	assert.Equal(t, "A.St. Brown", got[0].Player)
	assert.Equal(t, "J.Smith-Njigba", got[1].Player)
}

func TestParseInGameInjuries_ReturnInSamePlayAsPenalty(t *testing.T) {
	got := ParseInGameInjuries([]SummaryPlay{
		{Text: "GB-T.Kraft was injured during the play.", Quarter: 2, Clock: "1:45"},
		{Text: "Injury Update: GB-T.Kraft has returned to the game. PENALTY on GB-S.Rhyan, Offensive Holding", Quarter: 3, Clock: "14:55"},
	})
	assert.Equal(t, []InGameInjury{
		{Team: "GB", Player: "T.Kraft", Quarter: 2, Clock: "1:45", Returned: true, ReturnQuarter: 3, ReturnClock: "14:55"},
	}, got)
}

func TestParseInGameInjuries_TwiceInjured(t *testing.T) {
	got := ParseInGameInjuries([]SummaryPlay{
		{Text: "GB-T.Kraft was injured during the play.", Quarter: 1, Clock: "10:00"},
		{Text: "Injury Update: GB-T.Kraft has returned to the game.", Quarter: 1, Clock: "5:00"},
		{Text: "GB-T.Kraft was injured during the play.", Quarter: 3, Clock: "2:00"},
	})
	require.Len(t, got, 2)
	assert.True(t, got[0].Returned)
	assert.False(t, got[1].Returned)
	assert.Equal(t, 3, got[1].Quarter)
}

func TestParseInGameInjuries_MultiLetterInitials(t *testing.T) {
	got := ParseInGameInjuries([]SummaryPlay{
		{Text: "JAX-41-Jos.Allen was injured during the play.", Quarter: 1, Clock: "9:12"},
		{Text: "BUF-Ja.Williams was injured during the play.", Quarter: 2, Clock: "4:00"},
		{Text: "Injury Update: BUF-Ja.Williams has returned to the game.", Quarter: 3, Clock: "15:00"},
	})
	assert.Equal(t, []InGameInjury{
		{Team: "JAX", Player: "Jos.Allen", Quarter: 1, Clock: "9:12"},
		{Team: "BUF", Player: "Ja.Williams", Quarter: 2, Clock: "4:00", Returned: true, ReturnQuarter: 3, ReturnClock: "15:00"},
	}, got)
}
