import type { DriveDetail, InGameInjuries, PlayDetail } from '../../api/types';
import { elapsedFromClock, elapsedFromNflverse } from '../../utils/gameClock';

export interface InjuryTag {
  player: string;
  team: string;
  at: string; // "Q1 1:53"
  back: string | null; // "Q2 12:44", null when the player did not return
  elapsed: number; // elapsed game seconds when the injury happened
}

const moment = (quarter: number, clock: string) => `${quarter >= 5 ? 'OT' : `Q${quarter}`} ${clock}`;

/** Elapsed range [start, end] of each drive's plays. */
function driveSpans(drives: DriveDetail[], plays: PlayDetail[]): Map<number, [number, number]> {
  const known = new Set(drives.map((d) => d.drive_id));
  const spans = new Map<number, [number, number]>();
  for (const p of plays) {
    if (p.drive_id === 0 || !known.has(p.drive_id)) continue;
    const t = elapsedFromNflverse(p.game_seconds_remaining, p.quarter);
    const span = spans.get(p.drive_id);
    spans.set(p.drive_id, span ? [Math.min(span[0], t), Math.max(span[1], t)] : [t, t]);
  }
  return spans;
}

/** The drive whose plays span `t`; with several, the one that started last. */
function driveAt(spans: Map<number, [number, number]>, t: number): number | null {
  let best: number | null = null;
  let bestStart = -Infinity;
  for (const [id, [start, end]] of spans) {
    if (start <= t && t <= end && start > bestStart) {
      best = id;
      bestStart = start;
    }
  }
  return best;
}

/** In-game injuries keyed by the drive in progress when they happened. Unmatched injuries get no tag. */
export function injuriesByDrive(
  drives: DriveDetail[],
  plays: PlayDetail[],
  inGame: InGameInjuries | null,
  teams: { home: string; away: string },
): Map<number, InjuryTag[]> {
  const tags = new Map<number, InjuryTag[]>();
  if (!inGame) return tags;
  const spans = driveSpans(drives, plays);
  const all = [
    ...inGame.home.map((p) => ({ ...p, team: teams.home })),
    ...inGame.away.map((p) => ({ ...p, team: teams.away })),
  ];
  for (const p of all) {
    const elapsed = elapsedFromClock(p.quarter, p.clock);
    const id = driveAt(spans, elapsed);
    if (id === null) continue;
    const tag: InjuryTag = {
      player: p.player,
      team: p.team,
      at: moment(p.quarter, p.clock),
      back: p.returned ? moment(p.return_quarter, p.return_clock) : null,
      elapsed,
    };
    tags.set(id, [...(tags.get(id) ?? []), tag]);
  }
  return tags;
}

/** For each injury, the id of the last play of `plays` at or before it. Injuries before every play get none. */
export function injuryPlays(plays: PlayDetail[], injuries: InjuryTag[]): Map<number, InjuryTag[]> {
  const byPlay = new Map<number, InjuryTag[]>();
  for (const tag of injuries) {
    let match: number | null = null;
    for (const p of plays) {
      if (elapsedFromNflverse(p.game_seconds_remaining, p.quarter) <= tag.elapsed) match = p.play_id;
    }
    if (match !== null) byPlay.set(match, [...(byPlay.get(match) ?? []), tag]);
  }
  return byPlay;
}
