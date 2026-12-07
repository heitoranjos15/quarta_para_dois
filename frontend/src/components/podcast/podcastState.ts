import type { Game, PodcastAction, PodcastGame, PodcastState, PodcastTimer } from '../../api/types';

export const EMPTY_PODCAST: PodcastState = {
  epoch: '',
  version: 0,
  order: [],
  main: { elapsed_ms: 0, started_at: null },
  games: {},
  running: '',
  removed: [],
};

/** Live value of a timer at the given server time (ms since epoch). */
export function elapsedMs(t: PodcastTimer, serverNowMs: number): number {
  if (!t.started_at) return t.elapsed_ms;
  return t.elapsed_ms + Math.max(0, serverNowMs - Date.parse(t.started_at));
}

/** "m:ss" under an hour, "h:mm:ss" from one hour. */
export function formatDuration(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

const byKickoff = (a: Game, b: Game) => {
  if (!a.kickoff || !b.kickoff) return a.kickoff ? -1 : b.kickoff ? 1 : 0;
  return a.kickoff.localeCompare(b.kickoff);
};

/** The week's games in running order: saved order first, the rest by kickoff; removed games hidden. */
export function visibleGames(games: Game[], state: PodcastState): Game[] {
  const removed = new Set(state.removed);
  const byId = new Map(games.map((g) => [g.game_id, g]));
  const ordered = state.order.flatMap((id) => (byId.has(id) && !removed.has(id) ? [byId.get(id)!] : []));
  const placed = new Set(ordered.map((g) => g.game_id));
  const rest = games.filter((g) => !placed.has(g.game_id) && !removed.has(g.game_id)).sort(byKickoff);
  return [...ordered, ...rest];
}

/** Moves gameId one place up (-1) or down (1); unchanged at the edges. */
export function moveGame(order: string[], gameId: string, dir: -1 | 1): string[] {
  const i = order.indexOf(gameId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return order;
  const out = [...order];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

export function hasProgress(s: PodcastState): boolean {
  return (
    s.main.elapsed_ms > 0 ||
    s.main.started_at !== null ||
    s.removed.length > 0 ||
    Object.values(s.games).some((g) => g.done || g.elapsed_ms > 0 || g.started_at !== null)
  );
}

const stop = <T extends PodcastTimer>(t: T, nowMs: number): T => ({
  ...t,
  elapsed_ms: elapsedMs(t, nowMs),
  started_at: null,
});

const NO_GAME: PodcastGame = { elapsed_ms: 0, started_at: null, done: false };

/**
 * Mirror of the server's rules (backend/internal/podcast/state.go) so a press
 * shows at once; the server's answer replaces it. Validation stays on the server.
 */
export function applyAction(state: PodcastState, action: PodcastAction, nowMs: number): PodcastState {
  const s: PodcastState = structuredClone(state);
  const nowIso = new Date(nowMs).toISOString();
  const stopRunning = () => {
    if (!s.running) return;
    s.games[s.running] = stop(s.games[s.running] ?? NO_GAME, nowMs);
    s.running = '';
  };

  switch (action.type) {
    case 'main_play':
      if (!s.main.started_at) s.main.started_at = nowIso;
      break;
    case 'main_pause':
      s.main = stop(s.main, nowMs);
      stopRunning();
      break;
    case 'game_play':
      if (s.running === action.game_id) break;
      stopRunning();
      s.games[action.game_id] = { ...(s.games[action.game_id] ?? NO_GAME), started_at: nowIso };
      s.running = action.game_id;
      if (!s.main.started_at) s.main.started_at = nowIso;
      break;
    case 'game_pause':
      if (s.running === action.game_id) stopRunning();
      break;
    case 'toggle_done': {
      if (s.running === action.game_id) stopRunning();
      const g = s.games[action.game_id] ?? NO_GAME;
      s.games[action.game_id] = { ...g, done: !g.done };
      break;
    }
    case 'reorder':
      s.order = [...action.order];
      break;
    case 'reset':
      stopRunning();
      s.main = { elapsed_ms: 0, started_at: null };
      for (const [id, g] of Object.entries(s.games)) {
        if (g.done) {
          s.removed.push(id);
          delete s.games[id];
        } else {
          s.games[id] = { ...NO_GAME };
        }
      }
      s.removed.sort();
      s.order = s.order.filter((id) => !s.removed.includes(id));
      break;
    case 'clear':
      return { ...structuredClone(EMPTY_PODCAST), epoch: s.epoch, version: s.version + 1 };
    case 'restore': {
      // Like the server: paused at the saved values, so the gap since the loss isn't counted.
      const r = structuredClone(action.state);
      r.main.started_at = null;
      for (const g of Object.values(r.games)) g.started_at = null;
      return { ...r, running: '', version: r.version + 1 };
    }
  }
  s.version += 1;
  return s;
}
