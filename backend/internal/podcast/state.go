// Package podcast keeps the shared state of podcast mode: the running order
// of one week's games, a main timer for the recording and a timer per game.
package podcast

import (
	"errors"
	"fmt"
	"slices"
	"time"

	"quarta-para-dois/backend/internal/nflverse"
)

// Timer is time already counted plus when it last started (nil when paused).
// Screens compute the live value themselves, so the record only changes on a press.
type Timer struct {
	ElapsedMs int64      `json:"elapsed_ms"`
	StartedAt *time.Time `json:"started_at"`
}

type GameState struct {
	Timer
	Done bool `json:"done"`
}

// State is the whole podcast-mode record for one season/week.
type State struct {
	// Epoch identifies this record. The server sets a new one when it creates
	// the record, so a screen can tell the week was lost and started over.
	Epoch   string               `json:"epoch"`
	Version int                  `json:"version"`
	Order   []string             `json:"order"`
	Main    Timer                `json:"main"`
	Games   map[string]GameState `json:"games"`
	Running string               `json:"running"` // "" = no game running
	Removed []string             `json:"removed"`
}

// Action is one button press sent by a screen.
type Action struct {
	Type   string   `json:"type"`
	GameID string   `json:"game_id,omitempty"`
	Order  []string `json:"order,omitempty"`
	State  *State   `json:"state,omitempty"` // restore only
}

var (
	ErrInvalidAction = errors.New("invalid action")
	ErrConflict      = errors.New("state already exists")
)

// Empty is the state of a week nobody has touched yet.
func Empty() State {
	return State{Order: []string{}, Games: map[string]GameState{}, Removed: []string{}}
}

// Apply returns the state after action a, at server time now. The input is not modified.
func Apply(s State, a Action, season, week int, now time.Time) (State, error) {
	s = clone(s)
	validGame := func(id string) error {
		ys, wk, ok := nflverse.ParseGameID(id)
		if !ok || ys != season || wk != week {
			return fmt.Errorf("%w: game %q is not in %d week %d", ErrInvalidAction, id, season, week)
		}
		if slices.Contains(s.Removed, id) {
			return fmt.Errorf("%w: game %q was removed", ErrInvalidAction, id)
		}
		return nil
	}
	stopRunning := func() {
		if s.Running == "" {
			return
		}
		g := s.Games[s.Running]
		stop(&g.Timer, now)
		s.Games[s.Running] = g
		s.Running = ""
	}

	switch a.Type {
	case "main_play":
		if s.Main.StartedAt == nil {
			s.Main.StartedAt = &now
		}
	case "main_pause":
		stop(&s.Main, now)
		stopRunning()
	case "game_play":
		if err := validGame(a.GameID); err != nil {
			return State{}, err
		}
		if s.Running == a.GameID {
			break
		}
		stopRunning()
		g := s.Games[a.GameID]
		g.StartedAt = &now
		s.Games[a.GameID] = g
		s.Running = a.GameID
		if s.Main.StartedAt == nil {
			s.Main.StartedAt = &now
		}
	case "game_pause":
		if err := validGame(a.GameID); err != nil {
			return State{}, err
		}
		if s.Running == a.GameID {
			stopRunning()
		}
	case "toggle_done":
		if err := validGame(a.GameID); err != nil {
			return State{}, err
		}
		if s.Running == a.GameID {
			stopRunning()
		}
		g := s.Games[a.GameID]
		g.Done = !g.Done
		s.Games[a.GameID] = g
	case "reorder":
		seen := map[string]bool{}
		for _, id := range a.Order {
			if err := validGame(id); err != nil {
				return State{}, err
			}
			if seen[id] {
				return State{}, fmt.Errorf("%w: game %q appears twice", ErrInvalidAction, id)
			}
			seen[id] = true
		}
		s.Order = append([]string{}, a.Order...)
	case "reset":
		stopRunning()
		s.Main = Timer{}
		for id, g := range s.Games {
			if g.Done {
				s.Removed = append(s.Removed, id)
				delete(s.Games, id)
				continue
			}
			s.Games[id] = GameState{}
		}
		slices.Sort(s.Removed)
		s.Order = slices.DeleteFunc(s.Order, func(id string) bool { return slices.Contains(s.Removed, id) })
	case "clear":
		v, e := s.Version, s.Epoch
		s = Empty()
		s.Version, s.Epoch = v, e
	case "restore":
		if a.State == nil {
			return State{}, fmt.Errorf("%w: restore needs a state", ErrInvalidAction)
		}
		if a.State.Epoch == "" {
			return State{}, fmt.Errorf("%w: restore needs the backup's epoch", ErrInvalidAction)
		}
		// Only a backup of another record may replace this one; a second screen
		// restoring the same backup gets a conflict.
		if a.State.Epoch == s.Epoch {
			return State{}, ErrConflict
		}
		r := clone(*a.State)
		// Pause everything at its saved value so the gap since the loss isn't counted.
		r.Main.StartedAt = nil
		for id, g := range r.Games {
			g.StartedAt = nil
			r.Games[id] = g
		}
		r.Running = ""
		s = r
	default:
		return State{}, fmt.Errorf("%w: unknown type %q", ErrInvalidAction, a.Type)
	}
	s.Version++
	return s, nil
}

func stop(t *Timer, now time.Time) {
	if t.StartedAt == nil {
		return
	}
	t.ElapsedMs += now.Sub(*t.StartedAt).Milliseconds()
	t.StartedAt = nil
}

// clone deep-copies s and fills in nil collections.
func clone(s State) State {
	out := s
	out.Order = append([]string{}, s.Order...)
	out.Removed = append([]string{}, s.Removed...)
	out.Games = make(map[string]GameState, len(s.Games))
	for id, g := range s.Games {
		if g.StartedAt != nil {
			t := *g.StartedAt
			g.StartedAt = &t
		}
		out.Games[id] = g
	}
	if s.Main.StartedAt != nil {
		t := *s.Main.StartedAt
		out.Main.StartedAt = &t
	}
	return out
}
