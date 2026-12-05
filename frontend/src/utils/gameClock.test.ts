import { describe, expect, it } from 'vitest';
import { OT_SECONDS, REG_SECONDS, elapsedFromClock, elapsedFromNflverse, gameLengthSeconds } from './gameClock';

describe('elapsedFromNflverse', () => {
  it('counts regulation from the kickoff', () => {
    expect(elapsedFromNflverse(3600, 1)).toBe(0);
    expect(elapsedFromNflverse(0, 4)).toBe(3600);
  });
  it('restarts the countdown at 600 in overtime', () => {
    expect(elapsedFromNflverse(600, 5)).toBe(3600);
    expect(elapsedFromNflverse(0, 5)).toBe(4200);
  });
});

describe('elapsedFromClock', () => {
  it('converts regulation clocks', () => {
    expect(elapsedFromClock(1, '15:00')).toBe(0);
    expect(elapsedFromClock(1, '1:53')).toBe(787);
  });
  it('converts overtime clocks', () => {
    expect(elapsedFromClock(5, '10:00')).toBe(3600);
    expect(elapsedFromClock(5, '4:00')).toBe(3960);
  });
});

describe('gameLengthSeconds', () => {
  it('adds the overtime period only when played', () => {
    expect(REG_SECONDS).toBe(3600);
    expect(OT_SECONDS).toBe(600);
    expect(gameLengthSeconds(false)).toBe(3600);
    expect(gameLengthSeconds(true)).toBe(4200);
  });
});
