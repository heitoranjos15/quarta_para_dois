package podcast

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/redis/go-redis/v9"
)

// TTL keeps a week around for both recording days; old weeks clean themselves up.
const TTL = 14 * 24 * time.Hour

// Store loads and saves one week's state. Unlike the data cache, errors are
// reported, never treated as a miss.
type Store interface {
	Load(ctx context.Context, season, week int) (State, error) // Empty() on miss
	Save(ctx context.Context, season, week int, s State) error
}

type RedisStore struct {
	client *redis.Client
}

func NewRedisStore(c *redis.Client) *RedisStore { return &RedisStore{client: c} }

func key(season, week int) string { return fmt.Sprintf("podcast:%d:%d", season, week) }

func (r *RedisStore) Load(ctx context.Context, season, week int) (State, error) {
	data, err := r.client.Get(ctx, key(season, week)).Bytes()
	if errors.Is(err, redis.Nil) {
		return Empty(), nil
	}
	if err != nil {
		return State{}, err
	}
	var s State
	if err := json.Unmarshal(data, &s); err != nil {
		return State{}, err
	}
	return clone(s), nil
}

func (r *RedisStore) Save(ctx context.Context, season, week int, s State) error {
	data, err := json.Marshal(s)
	if err != nil {
		return err
	}
	return r.client.Set(ctx, key(season, week), data, TTL).Err()
}
