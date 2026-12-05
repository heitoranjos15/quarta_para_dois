package aggregation

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"quarta-para-dois/backend/internal/nflverse"
)

func loadPlayStatsTestPlays() []nflverse.Play {
	return withFixedDrives([]nflverse.Play{
		{
			PlayID:               1,
			GameID:               "2024_01_LAC_DEN",
			Quarter:              1,
			Down:                 1,
			YardsToGo:            10,
			PlayType:             "pass",
			Description:          "Herbert pass complete to Williams for 15 yards",
			EPA:                  f64(1.2),
			Posteam:              "LAC",
			Defteam:              "DEN",
			Yardline100:          75,
			YardsGained:          15,
			PassAttempt:          1,
			RushAttempt:          0,
			CompletePass:         1,
			Touchdown:            0,
			Interception:         0,
			FumbleLost:           0,
			Sack:                 0,
			PasserPlayerName:     "J.Herbert",
			ReceiverPlayerName:   "M.Williams",
			RusherPlayerName:     "",
			TacklerPlayerName:    "P.Surtain",
			ThirdDownConverted:   0,
			FourthDownConverted:  0,
			GameSecondsRemaining: 3600,
			Drive:                1,
			HomeTeam:             "LAC",
			AwayTeam:             "DEN",
		},
		{
			PlayID:               2,
			GameID:               "2024_01_LAC_DEN",
			Quarter:              1,
			Down:                 1,
			YardsToGo:            10,
			PlayType:             "run",
			Description:          "Ekeler rush for 5 yards",
			EPA:                  f64(0.3),
			Posteam:              "LAC",
			Defteam:              "DEN",
			Yardline100:          60,
			YardsGained:          5,
			PassAttempt:          0,
			RushAttempt:          1,
			CompletePass:         0,
			Touchdown:            0,
			Interception:         0,
			FumbleLost:           0,
			Sack:                 0,
			PasserPlayerName:     "",
			ReceiverPlayerName:   "",
			RusherPlayerName:     "A.Ekeler",
			TacklerPlayerName:    "J.Simmons",
			ThirdDownConverted:   0,
			FourthDownConverted:  0,
			GameSecondsRemaining: 3560,
			Drive:                1,
			HomeTeam:             "LAC",
			AwayTeam:             "DEN",
		},
		{
			PlayID:               3,
			GameID:               "2024_01_LAC_DEN",
			Quarter:              1,
			Down:                 3,
			YardsToGo:            5,
			PlayType:             "pass",
			Description:          "Herbert pass complete to Allen for 8 yards, 1st down",
			EPA:                  f64(0.8),
			Posteam:              "LAC",
			Defteam:              "DEN",
			Yardline100:          55,
			YardsGained:          8,
			PassAttempt:          1,
			RushAttempt:          0,
			CompletePass:         1,
			Touchdown:            0,
			Interception:         0,
			FumbleLost:           0,
			Sack:                 0,
			PasserPlayerName:     "J.Herbert",
			ReceiverPlayerName:   "K.Allen",
			RusherPlayerName:     "",
			TacklerPlayerName:    "",
			ThirdDownConverted:   1,
			FourthDownConverted:  0,
			GameSecondsRemaining: 3520,
			Drive:                1,
			HomeTeam:             "LAC",
			AwayTeam:             "DEN",
		},
		{
			PlayID:               4,
			GameID:               "2024_01_LAC_DEN",
			Quarter:              1,
			Down:                 1,
			YardsToGo:            10,
			PlayType:             "pass",
			Description:          "Herbert pass complete to Everett for 25 yards, TD",
			EPA:                  f64(4.2),
			Posteam:              "LAC",
			Defteam:              "DEN",
			Yardline100:          25,
			YardsGained:          25,
			PassAttempt:          1,
			RushAttempt:          0,
			CompletePass:         1,
			Touchdown:            1,
			Interception:         0,
			FumbleLost:           0,
			Sack:                 0,
			PasserPlayerName:     "J.Herbert",
			ReceiverPlayerName:   "G.Everett",
			RusherPlayerName:     "",
			TacklerPlayerName:    "",
			ThirdDownConverted:   0,
			FourthDownConverted:  0,
			GameSecondsRemaining: 3480,
			Drive:                1,
			HomeTeam:             "LAC",
			AwayTeam:             "DEN",
		},
		{
			PlayID:               5,
			GameID:               "2024_01_LAC_DEN",
			Quarter:              2,
			Down:                 1,
			YardsToGo:            10,
			PlayType:             "pass",
			Description:          "Wilson pass incomplete",
			EPA:                  f64(-0.5),
			Posteam:              "DEN",
			Defteam:              "LAC",
			Yardline100:          25,
			YardsGained:          0,
			PassAttempt:          1,
			RushAttempt:          0,
			CompletePass:         0,
			Touchdown:            0,
			Interception:         0,
			FumbleLost:           0,
			Sack:                 0,
			PasserPlayerName:     "R.Wilson",
			ReceiverPlayerName:   "",
			RusherPlayerName:     "",
			TacklerPlayerName:    "D.James",
			ThirdDownConverted:   0,
			FourthDownConverted:  0,
			GameSecondsRemaining: 1800,
			Drive:                2,
			HomeTeam:             "LAC",
			AwayTeam:             "DEN",
		},
		{
			PlayID:               6,
			GameID:               "2024_01_LAC_DEN",
			Quarter:              2,
			Down:                 2,
			YardsToGo:            10,
			PlayType:             "run",
			Description:          "Williams rush for 12 yards",
			EPA:                  f64(1.5),
			Posteam:              "DEN",
			Defteam:              "LAC",
			Yardline100:          25,
			YardsGained:          12,
			PassAttempt:          0,
			RushAttempt:          1,
			CompletePass:         0,
			Touchdown:            0,
			Interception:         0,
			FumbleLost:           0,
			Sack:                 0,
			PasserPlayerName:     "",
			ReceiverPlayerName:   "",
			RusherPlayerName:     "J.Williams",
			TacklerPlayerName:    "K.Mack",
			ThirdDownConverted:   0,
			FourthDownConverted:  0,
			GameSecondsRemaining: 1760,
			Drive:                2,
			HomeTeam:             "LAC",
			AwayTeam:             "DEN",
		},
		{
			PlayID:               7,
			GameID:               "2024_01_LAC_DEN",
			Quarter:              2,
			Down:                 1,
			YardsToGo:            10,
			PlayType:             "pass",
			Description:          "Wilson intercepted by James",
			EPA:                  f64(-3.0),
			Posteam:              "DEN",
			Defteam:              "LAC",
			Yardline100:          50,
			YardsGained:          0,
			PassAttempt:          1,
			RushAttempt:          0,
			CompletePass:         0,
			Touchdown:            0,
			Interception:         1,
			FumbleLost:           0,
			Sack:                 0,
			PasserPlayerName:     "R.Wilson",
			ReceiverPlayerName:   "",
			RusherPlayerName:     "",
			TacklerPlayerName:    "D.James",
			ThirdDownConverted:   0,
			FourthDownConverted:  0,
			GameSecondsRemaining: 1720,
			Drive:                2,
			HomeTeam:             "LAC",
			AwayTeam:             "DEN",
		},
	})
}

func TestProcessPlays(t *testing.T) {
	plays := loadPlayStatsTestPlays()
	details := ProcessPlays(plays)

	require.Len(t, details, 2) // Q1 and Q2

	// Check Q1
	q1 := details[0]
	assert.Equal(t, 1, q1.Quarter)
	assert.Len(t, q1.Plays, 4)
	assert.Contains(t, q1.Plays[0].Description, "pass")

	// Check Q2
	q2 := details[1]
	assert.Equal(t, 2, q2.Quarter)
	assert.Len(t, q2.Plays, 3)
}

func TestProcessPlays_PlayDetailFields(t *testing.T) {
	plays := loadPlayStatsTestPlays()
	details := ProcessPlays(plays)

	q1 := details[0]
	play := q1.Plays[0]

	assert.Equal(t, 1, play.PlayID)
	assert.Equal(t, 1, play.Quarter)
	assert.Equal(t, 1, play.Down)
	assert.Equal(t, 10, play.Distance)
	assert.Equal(t, 75, play.Yardline)
	assert.Equal(t, "pass", play.PlayType)
	assert.Contains(t, play.Description, "Herbert")
	require.NotNil(t, play.EPA)
	assert.Equal(t, 1.2, *play.EPA)
	assert.Equal(t, "J.Herbert", play.Passer)
	assert.Equal(t, "M.Williams", play.Receiver)
	assert.Equal(t, "", play.Rusher)
	assert.Equal(t, "P.Surtain", play.Tackler)
	assert.False(t, play.IsScoringPlay)
	assert.Equal(t, 1, play.DriveID)
}

func TestProcessPlays_NewFields(t *testing.T) {
	plays := withFixedDrives([]nflverse.Play{{
		PlayID:               7,
		GameID:               "2024_05_GB_CHI",
		Quarter:              2,
		Down:                 2,
		YardsToGo:            8,
		PlayType:             "pass",
		Description:          "Love pass complete for 27 yards",
		Posteam:              "GB",
		Defteam:              "CHI",
		Yardline100:          60,
		YardsGained:          27,
		GameSecondsRemaining: 3058,
		HomeTeam:             "GB",
		AwayTeam:             "CHI",
	}})
	details := ProcessPlays(plays)
	require.Len(t, details, 1)
	require.Len(t, details[0].Plays, 1)
	play := details[0].Plays[0]

	assert.Equal(t, 27, play.YardsGained)
	assert.Equal(t, 3058, play.GameSecondsRemaining)
	assert.Equal(t, "GB", play.Posteam)

	raw, err := json.Marshal(play)
	require.NoError(t, err)
	var keys map[string]any
	require.NoError(t, json.Unmarshal(raw, &keys))
	assert.Equal(t, float64(27), keys["yards_gained"])
	assert.Equal(t, float64(3058), keys["game_seconds_remaining"])
	assert.Equal(t, "GB", keys["posteam"])
}

func TestProcessPlays_ScoringPlay(t *testing.T) {
	plays := loadPlayStatsTestPlays()
	details := ProcessPlays(plays)

	// Q1, 4th play is TD
	tdPlay := details[0].Plays[3]
	assert.True(t, tdPlay.IsScoringPlay)
	require.NotNil(t, tdPlay.EPA)
	assert.Equal(t, 4.2, *tdPlay.EPA)
}

func TestProcessPlays_Interception(t *testing.T) {
	plays := loadPlayStatsTestPlays()
	details := ProcessPlays(plays)

	// Q2, 3rd play is INT
	intPlay := details[1].Plays[2]
	assert.Equal(t, "pass", intPlay.PlayType)
	require.NotNil(t, intPlay.EPA)
	assert.Equal(t, -3.0, *intPlay.EPA)
	assert.Equal(t, "R.Wilson", intPlay.Passer)
}

func TestProcessPlays_DriveGrouping(t *testing.T) {
	plays := loadPlayStatsTestPlays()
	details := ProcessPlays(plays)

	// Should have drives in Q1
	q1 := details[0]
	assert.Len(t, q1.Drives, 1)

	drive := q1.Drives[0]
	assert.Equal(t, 1, drive.DriveID)
	assert.Equal(t, 4, drive.PlayCount) // 4 plays in drive 1
	assert.Equal(t, 53, drive.Yards)    // 15+5+8+25
	assert.Equal(t, "TOUCHDOWN", drive.Result)
	assert.Equal(t, 2*time.Minute+40*time.Second, drive.TOP)
}

func TestProcessPlays_EmptyPlays(t *testing.T) {
	plays := []nflverse.Play{}
	details := ProcessPlays(plays)

	assert.Len(t, details, 0)
}

func TestProcessPlays_SortedByPlayID(t *testing.T) {
	plays := loadPlayStatsTestPlays()
	// Shuffle
	plays[0], plays[1] = plays[1], plays[0]
	plays[2], plays[3] = plays[3], plays[2]

	details := ProcessPlays(plays)

	// Should be sorted by play_id within quarter
	q1 := details[0]
	for i := 1; i < len(q1.Plays); i++ {
		assert.Less(t, q1.Plays[i-1].PlayID, q1.Plays[i].PlayID, "plays should be sorted by play_id")
	}
}

func f64(v float64) *float64 { return &v }

func TestProcessPlays_UsesSameDriveResult(t *testing.T) {
	plays := onePlayDrive("Punt",
		nflverse.Play{PlayType: "pass", Down: 3},
		nflverse.Play{PlayType: "punt", Down: 4},
	)

	quarters := ProcessPlays(plays)

	require.Len(t, quarters, 1)
	require.Len(t, quarters[0].Drives, 1)
	assert.Equal(t, "PUNT", quarters[0].Drives[0].Result)
}

func TestProcessPlays_CrossQuarterDriveIsOneDrive(t *testing.T) {
	plays := onePlayDrive("Field goal",
		nflverse.Play{PlayType: "pass", Down: 1, Quarter: 1, YardsGained: 30},
		nflverse.Play{PlayType: "run", Down: 1, Quarter: 2, YardsGained: 25},
		nflverse.Play{PlayType: "field_goal", Down: 4, Quarter: 2, FieldGoalResult: "made"},
	)
	for i := range plays {
		plays[i].DriveQuarterStart, plays[i].DriveQuarterEnd = 1, 2
		plays[i].DriveTimeOfPossession = "4:10"
	}

	quarters := ProcessPlays(plays)

	require.Len(t, quarters, 2)
	require.Len(t, quarters[0].Drives, 1, "listed in the quarter it started")
	assert.Empty(t, quarters[1].Drives)
	for _, q := range quarters {
		for _, p := range q.Plays {
			assert.Equal(t, 3, p.DrivePlayCount)
			assert.Equal(t, 55, p.DriveYards)
			assert.Equal(t, "FIELD_GOAL", p.DriveResult)
			assert.Equal(t, 4*time.Minute+10*time.Second, p.DriveTOP)
		}
	}
}
