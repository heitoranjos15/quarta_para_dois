import { describe, expect, it } from 'vitest';
import type { Game, PodcastState } from '../../api/types';
import {
  EMPTY_PODCAST,
  applyAction,
  elapsedMs,
  formatDuration,
  hasProgress,
  moveGame,
  visibleGames,
} from './podcastState';

const A = '2026_14_DAL_GB';
const B = '2026_14_NE_CHI';
const NOW = Date.parse('2026-12-07T21:00:00Z');
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const state = (patch: Partial<PodcastState>): PodcastState => ({ ...EMPTY_PODCAST, ...patch });

describe('elapsedMs', () => {
  it('elapsedMs uses server time', () => {
    const t = { elapsed_ms: 1000, started_at: '2026-12-07T21:00:00Z' };
    expect(elapsedMs(t, Date.parse('2026-12-07T21:00:05Z'))).toBe(6000);
  });
  it('returns elapsed_ms when paused', () => {
    expect(elapsedMs({ elapsed_ms: 1234, started_at: null }, NOW)).toBe(1234);
  });
});

describe('formatDuration', () => {
  it.each([
    [0, '0:00'],
    [65_000, '1:05'],
    [3_599_000, '59:59'],
    [3_600_000, '1:00:00'],
    [3_725_000, '1:02:05'],
  ])('%i → %s', (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });
});

describe('visibleGames', () => {
  const g = (game_id: string, kickoff: string) => ({ game_id, kickoff }) as Game;
  const g1 = g('g1', '2026-12-07T13:00:00Z');
  const g2 = g('g2', '2026-12-07T12:00:00Z');
  const g3 = g('g3', '2026-12-07T16:00:00Z');
  const g4 = g('g4', '');

  it('uses kickoff order when nothing is saved, unknown kickoff last', () => {
    expect(visibleGames([g4, g1, g2, g3], EMPTY_PODCAST).map((x) => x.game_id)).toEqual(['g2', 'g1', 'g3', 'g4']);
  });
  it('puts the saved order first and ignores unknown ids', () => {
    expect(visibleGames([g1, g2, g3], state({ order: ['g3', 'unknown'] })).map((x) => x.game_id)).toEqual([
      'g3',
      'g2',
      'g1',
    ]);
  });
  it('hides removed games', () => {
    expect(visibleGames([g1, g2, g3], state({ removed: ['g2'] })).map((x) => x.game_id)).toEqual(['g1', 'g3']);
  });
});

describe('moveGame', () => {
  it('moves a game up', () => {
    expect(moveGame(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
  });
  it('moves a game down', () => {
    expect(moveGame(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b']);
  });
  it('keeps the order at the edges', () => {
    expect(moveGame(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(moveGame(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c']);
  });
});

describe('applyAction', () => {
  it('game_play switches games and leaves main running', () => {
    const s = state({
      version: 4,
      main: { elapsed_ms: 0, started_at: ago(60_000) },
      games: { [A]: { elapsed_ms: 0, started_at: ago(30_000), done: false } },
      running: A,
    });
    const got = applyAction(s, { type: 'game_play', game_id: B }, NOW);
    expect(got.version).toBe(5);
    expect(got.games[A]).toEqual({ elapsed_ms: 30_000, started_at: null, done: false });
    expect(got.games[B].started_at).toBe(new Date(NOW).toISOString());
    expect(got.running).toBe(B);
    expect(got.main.started_at).toBe(ago(60_000));
  });

  it('game_play starts a paused main timer', () => {
    const got = applyAction(EMPTY_PODCAST, { type: 'game_play', game_id: A }, NOW);
    expect(got.main.started_at).toBe(new Date(NOW).toISOString());
  });

  it('main_pause pauses main and the running game', () => {
    const s = state({
      main: { elapsed_ms: 0, started_at: ago(60_000) },
      games: { [A]: { elapsed_ms: 0, started_at: ago(30_000), done: false } },
      running: A,
    });
    const got = applyAction(s, { type: 'main_pause' }, NOW);
    expect(got.main).toEqual({ elapsed_ms: 60_000, started_at: null });
    expect(got.games[A].elapsed_ms).toBe(30_000);
    expect(got.running).toBe('');
  });

  it('toggle_done marks and stops a running game', () => {
    const s = state({ games: { [A]: { elapsed_ms: 0, started_at: ago(5000), done: false } }, running: A });
    const got = applyAction(s, { type: 'toggle_done', game_id: A }, NOW);
    expect(got.games[A]).toEqual({ elapsed_ms: 5000, started_at: null, done: true });
    expect(got.running).toBe('');
  });

  it('reset removes done games and zeroes timers', () => {
    const s = state({
      main: { elapsed_ms: 90_000, started_at: null },
      games: {
        [A]: { elapsed_ms: 40_000, started_at: null, done: true },
        [B]: { elapsed_ms: 20_000, started_at: null, done: false },
      },
      order: [A, B],
    });
    const got = applyAction(s, { type: 'reset' }, NOW);
    expect(got.main).toEqual({ elapsed_ms: 0, started_at: null });
    expect(got.removed).toEqual([A]);
    expect(got.games[A]).toBeUndefined();
    expect(got.games[B].elapsed_ms).toBe(0);
    expect(got.order).toEqual([B]);
  });

  it('does not change the input', () => {
    const s = state({ games: { [A]: { elapsed_ms: 0, started_at: ago(5000), done: false } }, running: A });
    const copy = structuredClone(s);
    applyAction(s, { type: 'reset' }, NOW);
    expect(s).toEqual(copy);
  });
});

describe('hasProgress', () => {
  it('is false for an empty week', () => {
    expect(hasProgress(EMPTY_PODCAST)).toBe(false);
  });
  it('is true once anything happened', () => {
    expect(hasProgress(state({ main: { elapsed_ms: 1, started_at: null } }))).toBe(true);
    expect(hasProgress(state({ main: { elapsed_ms: 0, started_at: ago(1) } }))).toBe(true);
    expect(hasProgress(state({ games: { [A]: { elapsed_ms: 0, started_at: null, done: true } } }))).toBe(true);
    expect(hasProgress(state({ games: { [A]: { elapsed_ms: 5, started_at: null, done: false } } }))).toBe(true);
    expect(hasProgress(state({ removed: [A] }))).toBe(true);
  });
});
