import type { Game } from '../api/types';

export const LIVE_REFETCH_MS = 60_000;

/** Poll while any game is in progress; otherwise leave the data alone. */
export function liveRefetchInterval(games: Game[] | undefined): number | false {
  return games?.some((g) => g.status === 'in_progress') ? LIVE_REFETCH_MS : false;
}
