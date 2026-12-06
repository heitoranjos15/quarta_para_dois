import { describe, expect, it } from 'vitest';
import type { Game } from '../api/types';
import { statusText } from './gameStatus';

const live = (period: number, clock: string) => ({ status: 'in_progress', period, clock }) as Game;

describe('statusText for a live game', () => {
  it('shows the period and clock while it runs', () => {
    expect(statusText(live(3, '4:12'))).toBe('Q3 4:12');
    expect(statusText(live(5, '7:30'))).toBe('OT 7:30');
  });

  it('shows Halftime at the end of Q2', () => {
    expect(statusText(live(2, '0:00'))).toBe('Halftime');
  });

  it('shows the end of any other period', () => {
    expect(statusText(live(1, '0:00'))).toBe('End of Q1');
    expect(statusText(live(3, '0:00'))).toBe('End of Q3');
    expect(statusText(live(4, '0:00'))).toBe('End of Q4');
    expect(statusText(live(5, '0:00'))).toBe('End of OT');
    expect(statusText(live(6, '0:00'))).toBe('End of OT');
  });
});
