package podcast

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const (
	season = 2026
	week   = 14
	A      = "2026_14_DAL_GB"
	B      = "2026_14_NE_CHI"
)

var now = time.Date(2026, 12, 7, 21, 0, 0, 0, time.UTC)

func ago(d time.Duration) *time.Time {
	t := now.Add(-d)
	return &t
}

func at(t time.Time) *time.Time { return &t }

// st builds a state with sensible empty collections; fn customises it.
func st(fn func(s *State)) State {
	s := Empty()
	if fn != nil {
		fn(&s)
	}
	return s
}

func TestApply(t *testing.T) {
	tests := []struct {
		name   string
		start  State
		action Action
		want   func(t *testing.T, got State)
	}{
		{
			name:   "main_play on empty starts the main timer",
			start:  Empty(),
			action: Action{Type: "main_play"},
			want: func(t *testing.T, got State) {
				assert.Equal(t, at(now), got.Main.StartedAt)
			},
		},
		{
			name: "main_pause pauses main and the running game",
			start: st(func(s *State) {
				s.Main = Timer{StartedAt: ago(60 * time.Second)}
				s.Games[A] = GameState{Timer: Timer{StartedAt: ago(30 * time.Second)}}
				s.Running = A
			}),
			action: Action{Type: "main_pause"},
			want: func(t *testing.T, got State) {
				assert.Equal(t, int64(60000), got.Main.ElapsedMs)
				assert.Nil(t, got.Main.StartedAt)
				assert.Equal(t, int64(30000), got.Games[A].ElapsedMs)
				assert.Nil(t, got.Games[A].StartedAt)
				assert.Equal(t, "", got.Running)
			},
		},
		{
			name: "game_play switches games and leaves main running",
			start: st(func(s *State) {
				s.Main = Timer{StartedAt: ago(time.Minute)}
				s.Games[A] = GameState{Timer: Timer{StartedAt: ago(30 * time.Second)}}
				s.Running = A
			}),
			action: Action{Type: "game_play", GameID: B},
			want: func(t *testing.T, got State) {
				assert.Equal(t, int64(30000), got.Games[A].ElapsedMs)
				assert.Nil(t, got.Games[A].StartedAt)
				assert.Equal(t, at(now), got.Games[B].StartedAt)
				assert.Equal(t, B, got.Running)
				assert.Equal(t, ago(time.Minute), got.Main.StartedAt)
			},
		},
		{
			name:   "game_play starts a paused main timer",
			start:  Empty(),
			action: Action{Type: "game_play", GameID: A},
			want: func(t *testing.T, got State) {
				assert.Equal(t, at(now), got.Main.StartedAt)
				assert.Equal(t, A, got.Running)
			},
		},
		{
			name: "game_play on the running game changes nothing",
			start: st(func(s *State) {
				s.Main = Timer{StartedAt: ago(time.Minute)}
				s.Games[A] = GameState{Timer: Timer{ElapsedMs: 5, StartedAt: ago(10 * time.Second)}}
				s.Running = A
			}),
			action: Action{Type: "game_play", GameID: A},
			want: func(t *testing.T, got State) {
				assert.Equal(t, GameState{Timer: Timer{ElapsedMs: 5, StartedAt: ago(10 * time.Second)}}, got.Games[A])
				assert.Equal(t, A, got.Running)
			},
		},
		{
			name: "game_pause pauses only that game",
			start: st(func(s *State) {
				s.Main = Timer{StartedAt: ago(time.Minute)}
				s.Games[A] = GameState{Timer: Timer{StartedAt: ago(10 * time.Second)}}
				s.Running = A
			}),
			action: Action{Type: "game_pause", GameID: A},
			want: func(t *testing.T, got State) {
				assert.Equal(t, int64(10000), got.Games[A].ElapsedMs)
				assert.Equal(t, "", got.Running)
				assert.Equal(t, ago(time.Minute), got.Main.StartedAt)
			},
		},
		{
			name: "toggle_done marks and stops a running game",
			start: st(func(s *State) {
				s.Games[A] = GameState{Timer: Timer{StartedAt: ago(5 * time.Second)}}
				s.Running = A
			}),
			action: Action{Type: "toggle_done", GameID: A},
			want: func(t *testing.T, got State) {
				assert.True(t, got.Games[A].Done)
				assert.Equal(t, int64(5000), got.Games[A].ElapsedMs)
				assert.Equal(t, "", got.Running)
			},
		},
		{
			name: "toggle_done again unmarks",
			start: st(func(s *State) {
				s.Games[A] = GameState{Done: true}
			}),
			action: Action{Type: "toggle_done", GameID: A},
			want: func(t *testing.T, got State) {
				assert.False(t, got.Games[A].Done)
			},
		},
		{
			name:   "reorder sets the order",
			start:  st(func(s *State) { s.Order = []string{A, B} }),
			action: Action{Type: "reorder", Order: []string{B, A}},
			want: func(t *testing.T, got State) {
				assert.Equal(t, []string{B, A}, got.Order)
			},
		},
		{
			name: "reset removes done games and zeroes timers",
			start: st(func(s *State) {
				s.Main = Timer{ElapsedMs: 90000}
				s.Games[A] = GameState{Timer: Timer{ElapsedMs: 40000}, Done: true}
				s.Games[B] = GameState{Timer: Timer{ElapsedMs: 20000}}
				s.Order = []string{A, B}
			}),
			action: Action{Type: "reset"},
			want: func(t *testing.T, got State) {
				assert.Equal(t, Timer{}, got.Main)
				assert.Equal(t, []string{A}, got.Removed)
				assert.NotContains(t, got.Games, A)
				assert.Equal(t, int64(0), got.Games[B].ElapsedMs)
				assert.Equal(t, []string{B}, got.Order)
				assert.Equal(t, "", got.Running)
			},
		},
		{
			name: "reset stops a running game",
			start: st(func(s *State) {
				s.Main = Timer{StartedAt: ago(time.Minute)}
				s.Games[B] = GameState{Timer: Timer{StartedAt: ago(time.Second)}}
				s.Running = B
			}),
			action: Action{Type: "reset"},
			want: func(t *testing.T, got State) {
				assert.Equal(t, Timer{}, got.Main)
				assert.Nil(t, got.Games[B].StartedAt)
				assert.Equal(t, "", got.Running)
			},
		},
		{
			name: "clear empties everything",
			start: st(func(s *State) {
				s.Version = 7
				s.Epoch = "e1"
				s.Main = Timer{ElapsedMs: 1}
				s.Games[A] = GameState{Done: true}
				s.Removed = []string{B}
				s.Order = []string{A}
				s.Running = A
			}),
			action: Action{Type: "clear"},
			want: func(t *testing.T, got State) {
				want := Empty()
				want.Version = 8
				want.Epoch = "e1"
				assert.Equal(t, want, got)
			},
		},
		{
			name:  "restore pauses timers",
			start: Empty(),
			action: Action{Type: "restore", State: func() *State {
				s := st(func(s *State) {
					s.Epoch = "old"
					s.Version = 12
					s.Main = Timer{ElapsedMs: 1000, StartedAt: ago(time.Hour)}
					s.Games[A] = GameState{Timer: Timer{ElapsedMs: 500, StartedAt: ago(time.Hour)}}
					s.Running = A
				})
				return &s
			}()},
			want: func(t *testing.T, got State) {
				assert.Equal(t, Timer{ElapsedMs: 1000}, got.Main)
				assert.Equal(t, Timer{ElapsedMs: 500}, got.Games[A].Timer)
				assert.Equal(t, "", got.Running)
				assert.Equal(t, 13, got.Version)
				assert.Equal(t, "old", got.Epoch)
			},
		},
		{
			name:  "restore after presses on a lost week",
			start: st(func(s *State) { s.Epoch = "new"; s.Version = 2; s.Main = Timer{ElapsedMs: 5} }),
			action: Action{Type: "restore", State: func() *State {
				s := st(func(s *State) { s.Epoch = "old"; s.Version = 40; s.Games[A] = GameState{Done: true} })
				return &s
			}()},
			want: func(t *testing.T, got State) {
				assert.Equal(t, "old", got.Epoch)
				assert.Equal(t, 41, got.Version)
				assert.True(t, got.Games[A].Done)
				assert.Equal(t, Timer{}, got.Main)
			},
		},
		{
			name:   "clear keeps the record id",
			start:  st(func(s *State) { s.Epoch = "e1"; s.Version = 3 }),
			action: Action{Type: "clear"},
			want: func(t *testing.T, got State) {
				assert.Equal(t, "e1", got.Epoch)
			},
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, err := Apply(tc.start, tc.action, season, week, now)
			require.NoError(t, err)
			if tc.action.Type != "restore" {
				assert.Equal(t, tc.start.Version+1, got.Version)
			}
			tc.want(t, got)
		})
	}
}

func TestApplyErrors(t *testing.T) {
	removed := st(func(s *State) { s.Removed = []string{A} })
	tests := []struct {
		name   string
		start  State
		action Action
		err    error
	}{
		{"unknown type", Empty(), Action{Type: "nope"}, ErrInvalidAction},
		{"game_play without id", Empty(), Action{Type: "game_play"}, ErrInvalidAction},
		{"game_play other week", Empty(), Action{Type: "game_play", GameID: "2026_13_DAL_GB"}, ErrInvalidAction},
		{"game_play garbage", Empty(), Action{Type: "game_play", GameID: "garbage"}, ErrInvalidAction},
		{"game_play removed game", removed, Action{Type: "game_play", GameID: A}, ErrInvalidAction},
		{"toggle_done removed game", removed, Action{Type: "toggle_done", GameID: A}, ErrInvalidAction},
		{"reorder duplicate", Empty(), Action{Type: "reorder", Order: []string{A, A}}, ErrInvalidAction},
		{"reorder other week", Empty(), Action{Type: "reorder", Order: []string{"2025_14_DAL_GB"}}, ErrInvalidAction},
		{"restore nil state", Empty(), Action{Type: "restore"}, ErrInvalidAction},
		{"restore over the same record", st(func(s *State) { s.Epoch = "e1"; s.Version = 3 }), Action{Type: "restore", State: &State{Epoch: "e1"}}, ErrConflict},
		{"restore without a record id", Empty(), Action{Type: "restore", State: &State{}}, ErrInvalidAction},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			_, err := Apply(tc.start, tc.action, season, week, now)
			assert.ErrorIs(t, err, tc.err)
		})
	}
}

func TestApplyDoesNotMutateInput(t *testing.T) {
	start := st(func(s *State) {
		s.Main = Timer{StartedAt: ago(time.Minute)}
		s.Games[A] = GameState{Timer: Timer{StartedAt: ago(time.Second)}, Done: true}
		s.Games[B] = GameState{Timer: Timer{ElapsedMs: 10}}
		s.Order = []string{A, B}
		s.Running = A
	})
	before := st(func(s *State) {
		s.Main = Timer{StartedAt: ago(time.Minute)}
		s.Games[A] = GameState{Timer: Timer{StartedAt: ago(time.Second)}, Done: true}
		s.Games[B] = GameState{Timer: Timer{ElapsedMs: 10}}
		s.Order = []string{A, B}
		s.Running = A
	})
	_, err := Apply(start, Action{Type: "reset"}, season, week, now)
	require.NoError(t, err)
	assert.Equal(t, before, start)
}
