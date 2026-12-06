import { describe, expect, it } from 'vitest';
import type { DriveDetail, InGameInjuries, InGamePlayer, PlayDetail } from '../../api/types';
import { injuriesByDrive } from './driveInjuries';

const drive = (drive_id: number, team: string): DriveDetail => ({
  drive_id,
  team,
  start_yardline: 0,
  end_yardline: 0,
  plays_count: 0,
  yards: 0,
  time_of_possession: '',
  result: 'PUNT',
  points: 0,
  end_play_description: '',
  end_play_type: '',
  plays: [],
});

// A play at an elapsed regulation second (game_seconds_remaining = 3600 − elapsed).
const at = (drive_id: number, elapsed: number): PlayDetail =>
  ({ drive_id, quarter: Math.floor(elapsed / 900) + 1, game_seconds_remaining: 3600 - elapsed }) as PlayDetail;

const hurt = (player: string, quarter: number, clock: string, back?: [number, string]): InGamePlayer => ({
  player,
  quarter,
  clock,
  returned: !!back,
  return_quarter: back?.[0] ?? 0,
  return_clock: back?.[1] ?? '',
});

const DRIVES = [drive(1, 'DAL'), drive(4, 'GB'), drive(6, 'GB'), drive(7, 'DAL')];
const PLAYS = [
  at(1, 0), at(1, 200),
  at(4, 760), at(4, 800), // spans 787 = Q1 1:53
  at(6, 1000), at(6, 1100),
  at(7, 1090), at(7, 1200), // overlaps drive 6
  at(0, 1500), // outside any drive
];
const TEAMS = { home: 'GB', away: 'DAL' };

describe('injuriesByDrive', () => {
  const inGame: InGameInjuries = {
    home: [hurt('M.Lloyd', 1, '1:53', [2, '12:44'])],
    away: [hurt('K.Turpin', 1, '15:00')],
  };
  const tags = injuriesByDrive(DRIVES, PLAYS, inGame, TEAMS);

  it('puts M.Lloyd (Q1 1:53, elapsed 787) on the drive whose plays span it, with his return', () => {
    expect(tags.get(4)).toEqual([{ player: 'M.Lloyd', team: 'GB', at: 'Q1 1:53', back: 'Q2 12:44', elapsed: 787 }]);
  });

  it('tags a player who did not return with back null', () => {
    expect(tags.get(1)).toEqual([{ player: 'K.Turpin', team: 'DAL', at: 'Q1 15:00', back: null, elapsed: 0 }]);
  });

  it('gives no tag to an injury outside every drive', () => {
    const outside = injuriesByDrive(DRIVES, PLAYS, { home: [], away: [hurt('D.Winters', 2, '7:00')] }, TEAMS);
    expect(outside.size).toBe(0);
  });

  it('picks the drive that started last when several span the moment', () => {
    // Q2 11:45 = elapsed 1095, inside both drive 6 and drive 7.
    const both = injuriesByDrive(DRIVES, PLAYS, { home: [hurt('T.Kraft', 2, '11:45')], away: [] }, TEAMS);
    expect([...both.keys()]).toEqual([7]);
  });

  it('is empty without in-game injuries', () => {
    expect(injuriesByDrive(DRIVES, PLAYS, null, TEAMS).size).toBe(0);
  });
});
