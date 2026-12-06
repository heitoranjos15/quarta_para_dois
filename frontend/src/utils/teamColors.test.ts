import { describe, expect, it } from 'vitest';
import { BACKGROUND, contrastRatio, resolveTeamColors } from './teamColors';

const GB = { primary: '204e32', alternate: 'ffb612' };
const DAL = { primary: '002a5c', alternate: 'b0b7bc' };
const NE = { primary: '002244', alternate: 'c60c30' };

function rgbDistance(a: string, b: string) {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.replace('#', '').slice(i - 1, i + 1), 16));
  const [x, y] = [p(a), p(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

describe('contrastRatio', () => {
  it('matches the WCAG value, with or without #', () => {
    expect(contrastRatio('#204e32', '#ffffff')).toBeCloseTo(9.6, 1);
    expect(contrastRatio('204e32', 'ffffff')).toBeCloseTo(9.6, 1);
  });
});

describe('resolveTeamColors', () => {
  it('keeps primaries that pass on the light background', () => {
    expect(resolveTeamColors(GB, DAL, BACKGROUND.light, 'light')).toEqual({ home: '#204e32', away: '#002a5c' });
  });

  it('switches to alternates when primaries fail on the dark background', () => {
    expect(resolveTeamColors(GB, DAL, '#15181e', 'dark')).toEqual({ home: '#ffb612', away: '#b0b7bc' });
  });

  it('keeps both teams at 3:1 and apart when navy meets navy in dark mode', () => {
    const { home, away } = resolveTeamColors(DAL, NE, '#15181e', 'dark');
    expect(contrastRatio(home, '#15181e')).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(away, '#15181e')).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(home, away) >= 1.3 || rgbDistance(home, away) >= 60).toBe(true);
  });

  it('separates two identical reds', () => {
    const red = { primary: 'c60c30', alternate: 'c60c30' };
    const { home, away } = resolveTeamColors(red, red, '#ffffff', 'light');
    expect(contrastRatio(away, '#ffffff')).toBeGreaterThanOrEqual(3);
    expect(home).not.toBe(away);
  });

  it('lightens a failing color until it reaches 3:1', () => {
    const dim = { primary: '101010', alternate: '181818' };
    const { home } = resolveTeamColors(dim, GB, '#15181e', 'dark');
    expect(contrastRatio(home, '#15181e')).toBeGreaterThanOrEqual(3);
  });

  it('falls back to neutral colors for missing data', () => {
    for (const theme of ['light', 'dark'] as const) {
      const r = resolveTeamColors(undefined, undefined, BACKGROUND[theme], theme);
      expect(r.home).toMatch(/^#[0-9a-f]{6}$/);
      expect(r.home).not.toBe(r.away);
      expect(contrastRatio(r.home, BACKGROUND[theme])).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(r.away, BACKGROUND[theme])).toBeGreaterThanOrEqual(3);
    }
  });
});
