export const REG_SECONDS = 3600;
export const OT_SECONDS = 600;
const QUARTER_SECONDS = 900;

/** nflverse `game_seconds_remaining` counts down from 3600, and restarts at 600 in overtime. */
export function elapsedFromNflverse(gameSecondsRemaining: number, quarter: number): number {
  if (quarter >= 5) return REG_SECONDS + (OT_SECONDS - gameSecondsRemaining);
  return REG_SECONDS - gameSecondsRemaining;
}

/** Elapsed game seconds from a period and its "m:ss" clock. */
export function elapsedFromClock(quarter: number, clock: string): number {
  const [m, s] = clock.split(':').map(Number);
  const remaining = (m || 0) * 60 + (s || 0);
  if (quarter >= 5) return REG_SECONDS + (OT_SECONDS - remaining);
  return quarter * QUARTER_SECONDS - remaining;
}

export function gameLengthSeconds(hasOT: boolean): number {
  return hasOT ? REG_SECONDS + OT_SECONDS : REG_SECONDS;
}
