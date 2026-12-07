package podcast

import (
	"context"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func newMiniStore(t *testing.T) (*RedisStore, *miniredis.Miniredis) {
	t.Helper()
	mr := miniredis.RunT(t)
	return NewRedisStore(redis.NewClient(&redis.Options{Addr: mr.Addr()})), mr
}

func TestRedisStoreMissReturnsEmpty(t *testing.T) {
	store, _ := newMiniStore(t)
	got, err := store.Load(context.Background(), 2026, 14)
	require.NoError(t, err)
	assert.Equal(t, Empty(), got)
}

func TestRedisStoreRoundTrip(t *testing.T) {
	store, mr := newMiniStore(t)
	s := st(func(s *State) {
		s.Version = 3
		s.Main = Timer{ElapsedMs: 7, StartedAt: at(now)}
		s.Games[A] = GameState{Done: true}
		s.Order = []string{A}
	})
	require.NoError(t, store.Save(context.Background(), 2026, 14, s))

	got, err := store.Load(context.Background(), 2026, 14)
	require.NoError(t, err)
	assert.Equal(t, s.Version, got.Version)
	assert.True(t, s.Main.StartedAt.Equal(*got.Main.StartedAt))
	assert.Equal(t, s.Games, got.Games)
	assert.Equal(t, s.Order, got.Order)
	assert.Equal(t, 14*24*time.Hour, mr.TTL("podcast:2026:14"))
}

func TestRedisStoreErrorSurfaces(t *testing.T) {
	store, mr := newMiniStore(t)
	// SetError, not Close: a closed miniredis frees its port, which a parallel
	// test package can grab, turning the expected error into a clean miss.
	mr.SetError("boom")
	_, err := store.Load(context.Background(), 2026, 14)
	assert.Error(t, err)
}
