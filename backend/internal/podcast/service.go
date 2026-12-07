package podcast

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"sync"
	"time"
)

// Service applies actions one at a time (there is a single API instance),
// so two hosts pressing at the same moment are applied in turn.
type Service struct {
	store Store
	mu    sync.Mutex
	now   func() time.Time
}

func NewService(store Store, now func() time.Time) *Service {
	return &Service{store: store, now: now}
}

// Get returns the week's state and the server time it was read at.
func (s *Service) Get(ctx context.Context, season, week int) (State, time.Time, error) {
	st, err := s.store.Load(ctx, season, week)
	return st, s.now(), err
}

// Do applies one action and saves the result.
func (s *Service) Do(ctx context.Context, season, week int, a Action) (State, time.Time, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	cur, err := s.store.Load(ctx, season, week)
	if err != nil {
		return State{}, time.Time{}, err
	}
	at := s.now()
	next, err := Apply(cur, a, season, week, at)
	if err != nil {
		return State{}, time.Time{}, err
	}
	if next.Epoch == "" {
		next.Epoch = newEpoch()
	}
	if err := s.store.Save(ctx, season, week, next); err != nil {
		return State{}, time.Time{}, err
	}
	return next, at, nil
}

func newEpoch() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}
