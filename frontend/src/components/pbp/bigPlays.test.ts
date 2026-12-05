import { describe, expect, it } from 'vitest';
import type { PlayDetail } from '../../api/types';
import { bigPlays, playsPublished, toFieldYard } from './bigPlays';

const BASE: PlayDetail = {
  play_id: 0,
  quarter: 1,
  down: 1,
  distance: 10,
  yardline: 75,
  play_type: 'pass',
  description: '',
  epa: 0,
  passer: '',
  receiver: '',
  rusher: '',
  tackler: '',
  is_scoring_play: false,
  drive_id: 1,
  drive_play_count: 0,
  drive_yards: 0,
  drive_result: '',
  drive_top: '',
  yards_gained: 0,
  game_seconds_remaining: 3600,
  posteam: 'GB',
};

let nextId = 1;
const play = (over: Partial<PlayDetail>): PlayDetail => ({ ...BASE, play_id: nextId++, ...over });

// DAL @ GB, from nflverse. game_seconds_remaining = 3600 − elapsed in regulation.
const PLAYS: PlayDetail[] = [
  play({ quarter: 1, drive_id: 1, posteam: 'DAL', play_type: 'kickoff', yards_gained: 30, game_seconds_remaining: 3600 }),
  play({ quarter: 1, drive_id: 2, posteam: 'GB', yardline: 73, yards_gained: 27, game_seconds_remaining: 3238, passer: 'J.Love', receiver: 'C.Watson' }),
  play({ quarter: 1, drive_id: 2, posteam: 'GB', yardline: 46, yards_gained: 37, game_seconds_remaining: 3167, passer: 'J.Love', receiver: 'M.Golden' }),
  play({ quarter: 1, drive_id: 3, posteam: 'DAL', yardline: 60, yards_gained: 15, game_seconds_remaining: 3000, passer: 'D.Prescott', receiver: 'C.Lamb' }),
  play({ quarter: 1, drive_id: 3, posteam: 'DAL', play_type: 'punt', yardline: 55, yards_gained: 45, game_seconds_remaining: 2950 }),
  play({ quarter: 2, drive_id: 6, posteam: 'GB', yardline: 71, yards_gained: 28, game_seconds_remaining: 2514, passer: 'J.Love', receiver: 'C.Watson' }),
  play({ quarter: 2, drive_id: 6, posteam: 'GB', play_type: 'run', yardline: 38, yards_gained: 13, game_seconds_remaining: 2437, rusher: 'J.Love' }),
  play({ quarter: 2, drive_id: 6, posteam: 'GB', play_type: 'run', yardline: 25, yards_gained: 9, game_seconds_remaining: 2400, rusher: 'J.Jacobs' }),
  play({ quarter: 2, drive_id: 8, posteam: 'GB', yardline: 23, yards_gained: 21, game_seconds_remaining: 1842, passer: 'J.Love', receiver: 'M.Golden' }),
  play({ quarter: 2, drive_id: 0, posteam: 'GB', yardline: 60, yards_gained: 25, game_seconds_remaining: 1810, passer: 'J.Love', receiver: 'R.Doubs' }),
  play({ quarter: 4, drive_id: 16, posteam: 'GB', yardline: 51, yards_gained: 21, game_seconds_remaining: 774, passer: 'J.Love', receiver: 'M.Golden' }),
  play({ quarter: 4, drive_id: 19, posteam: 'DAL', yardline: 51, yards_gained: 21, game_seconds_remaining: 114, passer: 'D.Prescott', receiver: 'G.Pickens' }),
];

describe('bigPlays', () => {
  const result = bigPlays(PLAYS, 'GB');

  it('finds the seven DAL @ GB big plays in game order', () => {
    expect(result.map((p) => `${p.team} ${p.player} ${p.yards} ${p.kind}`)).toEqual([
      'GB C.Watson 27 pass',
      'GB M.Golden 37 pass',
      'GB C.Watson 28 pass',
      'GB J.Love 13 run',
      'GB M.Golden 21 pass',
      'GB M.Golden 21 pass',
      'DAL G.Pickens 21 pass',
    ]);
  });

  it('places GB Watson 27 pass at elapsed 362 (Q1 8:58), on its field yards', () => {
    expect(result[0]).toEqual({
      driveId: 2,
      team: 'GB',
      player: 'C.Watson',
      yards: 27,
      kind: 'pass',
      elapsed: 362,
      startYardFromAwayEZ: 73,
      endYardFromAwayEZ: 46,
      quarter: 1,
    });
  });

  it('flips the away team onto the same field: DAL attacks down', () => {
    const pickens = result.find((p) => p.player === 'G.Pickens')!;
    expect(pickens).toMatchObject({ driveId: 19, startYardFromAwayEZ: 49, endYardFromAwayEZ: 70, elapsed: 3486 });
  });

  it('includes GB Love 13 run', () => {
    expect(result.find((p) => p.kind === 'run')).toMatchObject({ player: 'J.Love', yards: 13, driveId: 6 });
  });

  it('excludes a 15-yard pass and a 9-yard run', () => {
    expect(result.some((p) => p.player === 'C.Lamb')).toBe(false);
    expect(result.some((p) => p.player === 'J.Jacobs')).toBe(false);
  });

  it('excludes kickoffs and punts even at 25+ yards, and plays outside a drive', () => {
    expect(result.some((p) => p.driveId === 1 || p.driveId === 3)).toBe(false);
    expect(result.some((p) => p.player === 'R.Doubs')).toBe(false);
  });

  it('falls back to the passer when a pass has no receiver, then to a dash', () => {
    const [a] = bigPlays([play({ yards_gained: 22, passer: 'J.Love', receiver: '' })], 'GB');
    const [b] = bigPlays([play({ play_type: 'run', yards_gained: 12, rusher: '' })], 'GB');
    expect(a.player).toBe('J.Love');
    expect(b.player).toBe('—');
  });

  it('clamps the end yard to the field', () => {
    const [p] = bigPlays([play({ play_type: 'run', yardline: 8, yards_gained: 12, rusher: 'J.Jacobs' })], 'GB');
    expect(p.endYardFromAwayEZ).toBe(0);
  });

  it('puts overtime plays after regulation', () => {
    const [p] = bigPlays([play({ quarter: 5, yards_gained: 30, game_seconds_remaining: 300, receiver: 'M.Golden' })], 'GB');
    expect(p.elapsed).toBe(3900);
    expect(p.quarter).toBe(5);
  });
});

describe('toFieldYard', () => {
  it('keeps the home yard line and flips the away one', () => {
    expect(toFieldYard(73, 'GB', 'GB')).toBe(73);
    expect(toFieldYard(51, 'DAL', 'GB')).toBe(49);
  });
});

describe('playsPublished', () => {
  it('is false with no plays or no yards_gained data', () => {
    expect(playsPublished([])).toBe(false);
    expect(playsPublished([{ ...BASE, yards_gained: undefined as unknown as number }])).toBe(false);
  });

  it('is true once plays carry yards_gained', () => {
    expect(playsPublished(PLAYS)).toBe(true);
  });
});
