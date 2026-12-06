import { describe, expect, it } from 'vitest';
import type { Game } from '../../api/types';
import { groupByDay } from './groupByDay';
import { liveRefetchInterval } from '../../utils/live';
import { FINAL_GAME, SCHEDULED_GAME } from './fixtures';

describe('groupByDay', () => {
  it('groups by the viewer-zone calendar day', () => {
    const groups = groupByDay([FINAL_GAME, SCHEDULED_GAME], 'America/New_York');
    expect(groups.map((g) => g.day)).toEqual(['Sunday, October 18, 2026', 'Thursday, October 22, 2026']);
    expect(groups[0].games).toEqual([FINAL_GAME]);
  });

  it('puts games without a kickoff in their own group', () => {
    const groups = groupByDay([{ ...FINAL_GAME, kickoff: '' } as Game], 'America/New_York');
    expect(groups[0].day).toBe('Date not available');
  });
});

describe('liveRefetchInterval', () => {
  it('polls every minute while any game is live', () => {
    expect(liveRefetchInterval([FINAL_GAME, { ...SCHEDULED_GAME, status: 'in_progress' }])).toBe(60_000);
  });
  it('stops when nothing is live', () => {
    expect(liveRefetchInterval([FINAL_GAME])).toBe(false);
    expect(liveRefetchInterval(undefined)).toBe(false);
  });
});
