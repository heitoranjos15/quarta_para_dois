import type { PlayDetail } from '../../api/types';
import { elapsedFromNflverse } from '../../utils/gameClock';

export interface BigPlay {
  driveId: number;
  team: string;
  player: string;
  yards: number;
  kind: 'pass' | 'run';
  elapsed: number;
  startYardFromAwayEZ: number;
  endYardFromAwayEZ: number;
  quarter: number;
}

const MIN_PASS_YARDS = 20;
const MIN_RUN_YARDS = 10;

/**
 * Yards from the away end zone (0, top) to the home end zone (100, bottom). `yardline100` is
 * nflverse's distance to the offense's target end zone, and the home team attacks up.
 */
export function toFieldYard(yardline100: number, posteam: string, homeTeam: string): number {
  return posteam === homeTeam ? yardline100 : 100 - yardline100;
}

const clampYard = (yard: number) => Math.min(100, Math.max(0, yard));

function isBig(p: PlayDetail): boolean {
  if (p.drive_id === 0) return false;
  if (p.play_type === 'pass') return p.yards_gained >= MIN_PASS_YARDS;
  if (p.play_type === 'run') return p.yards_gained >= MIN_RUN_YARDS;
  return false;
}

/** Scrimmage plays of 20+ yards passing or 10+ yards rushing, in game order. */
export function bigPlays(plays: PlayDetail[], homeTeam: string): BigPlay[] {
  return plays
    .filter(isBig)
    .map((p) => {
      const kind = p.play_type as 'pass' | 'run';
      const player = (kind === 'pass' ? p.receiver : p.rusher) || p.passer || p.rusher || '—';
      return {
        driveId: p.drive_id,
        team: p.posteam,
        player,
        yards: p.yards_gained,
        kind,
        elapsed: elapsedFromNflverse(p.game_seconds_remaining, p.quarter),
        startYardFromAwayEZ: clampYard(toFieldYard(p.yardline, p.posteam, homeTeam)),
        endYardFromAwayEZ: clampYard(toFieldYard(p.yardline - p.yards_gained, p.posteam, homeTeam)),
        quarter: p.quarter,
      };
    })
    .sort((a, b) => a.elapsed - b.elapsed);
}

/** False until nflverse publishes the play-by-play with `yards_gained`. */
export function playsPublished(plays: PlayDetail[]): boolean {
  return plays.some((p) => typeof p.yards_gained === 'number');
}
