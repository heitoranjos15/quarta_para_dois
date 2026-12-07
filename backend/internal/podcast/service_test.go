package podcast

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type memStore struct {
	mu    sync.Mutex
	s     map[[2]int]State
	saves int
}

func (m *memStore) Load(_ context.Context, season, week int) (State, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if s, ok := m.s[[2]int{season, week}]; ok {
		return s, nil
	}
	return Empty(), nil
}

func (m *memStore) Save(_ context.Context, season, week int, s State) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.s == nil {
		m.s = map[[2]int]State{}
	}
	m.s[[2]int{season, week}] = s
	m.saves++
	return nil
}

func fixedNow() time.Time { return now }

func TestServiceDoSavesAndReturns(t *testing.T) {
	store := &memStore{}
	svc := NewService(store, fixedNow)
	got, serverTime, err := svc.Do(context.Background(), season, week, Action{Type: "main_play"})
	require.NoError(t, err)
	assert.Equal(t, 1, got.Version)
	assert.Equal(t, now, serverTime)
	saved, _ := store.Load(context.Background(), season, week)
	assert.Equal(t, 1, saved.Version)
}

func TestServiceDoInvalidDoesNotSave(t *testing.T) {
	store := &memStore{}
	svc := NewService(store, fixedNow)
	_, _, err := svc.Do(context.Background(), season, week, Action{Type: "game_play", GameID: "garbage"})
	assert.ErrorIs(t, err, ErrInvalidAction)
	assert.Equal(t, 0, store.saves)
}

func TestServiceGet(t *testing.T) {
	svc := NewService(&memStore{}, fixedNow)
	got, serverTime, err := svc.Get(context.Background(), season, week)
	require.NoError(t, err)
	assert.Equal(t, Empty(), got)
	assert.Equal(t, now, serverTime)
}

func TestServiceConcurrentActions(t *testing.T) {
	store, _ := newMiniStore(t)
	svc := NewService(store, time.Now)
	var wg sync.WaitGroup
	for i := 0; i < 50; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, _, err := svc.Do(context.Background(), season, week, Action{Type: "reorder", Order: []string{A, B}})
			assert.NoError(t, err)
		}()
	}
	wg.Wait()
	got, err := store.Load(context.Background(), season, week)
	require.NoError(t, err)
	assert.Equal(t, 50, got.Version)
}

func TestServiceStampsRecordID(t *testing.T) {
	store := &memStore{}
	svc := NewService(store, fixedNow)
	first, _, err := svc.Do(context.Background(), season, week, Action{Type: "main_play"})
	require.NoError(t, err)
	assert.NotEmpty(t, first.Epoch)
	second, _, err := svc.Do(context.Background(), season, week, Action{Type: "main_pause"})
	require.NoError(t, err)
	assert.Equal(t, first.Epoch, second.Epoch)

	// The record is lost: the next write starts a new one with a different id.
	store.s = nil
	third, _, err := svc.Do(context.Background(), season, week, Action{Type: "main_play"})
	require.NoError(t, err)
	assert.NotEmpty(t, third.Epoch)
	assert.NotEqual(t, first.Epoch, third.Epoch)
}
