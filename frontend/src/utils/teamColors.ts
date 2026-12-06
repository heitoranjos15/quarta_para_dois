import { useEffect, useMemo, useState } from 'react';
import type { TeamColor } from '../api/types';

export type Theme = 'light' | 'dark';

/** The page surface per theme (the `--surface` token). */
export const BACKGROUND: Record<Theme, string> = { light: '#ffffff', dark: '#15181e' };

// Neutral fallbacks: the `--ink-2` (home) and `--ink-3` (away) tokens per theme.
const FALLBACK: Record<Theme, { home: string; away: string }> = {
  light: { home: '#4a5160', away: '#868d9b' },
  dark: { home: '#b4bac6', away: '#7c8493' },
};

const MIN_CONTRAST = 3;
const MAX_STEPS = 10;

function parse(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

function toHex([r, g, b]: [number, number, number]): string {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

function luminance(hex: string): number {
  const [r, g, b] = parse(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const [a, b] = [luminance(hexA), luminance(hexB)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function rgbDistance(a: string, b: string): number {
  const [p, q] = [parse(a), parse(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** Mix `pct` (0..1) of the way from `hex` toward white or black. */
function mix(hex: string, toward: 'white' | 'black', pct: number): string {
  const t = toward === 'white' ? 255 : 0;
  return toHex(parse(hex).map((v) => v + (t - v) * pct) as [number, number, number]);
}

function normalize(hex: string): string {
  return '#' + hex.replace('#', '').toLowerCase();
}

/** The color if it passes 3:1, else lightened (dark) or darkened (light) in 10% steps. */
function ensureContrast(hex: string, background: string, theme: Theme): string {
  if (contrastRatio(hex, background) >= MIN_CONTRAST) return hex;
  const toward = theme === 'dark' ? 'white' : 'black';
  for (let i = 1; i <= MAX_STEPS; i++) {
    const c = mix(hex, toward, i / 10);
    if (contrastRatio(c, background) >= MIN_CONTRAST) return c;
  }
  return mix(hex, toward, 1);
}

function pick(color: TeamColor | undefined, fallback: string, background: string, theme: Theme): string {
  if (!color) return ensureContrast(fallback, background, theme);
  const primary = normalize(color.primary);
  if (contrastRatio(primary, background) >= MIN_CONTRAST) return primary;
  const alternate = normalize(color.alternate);
  if (contrastRatio(alternate, background) >= MIN_CONTRAST) return alternate;
  return ensureContrast(primary, background, theme);
}

function tooClose(a: string, b: string): boolean {
  return contrastRatio(a, b) < 1.3 && rgbDistance(a, b) < 60;
}

export function resolveTeamColors(
  home: TeamColor | undefined,
  away: TeamColor | undefined,
  background: string,
  theme: Theme,
): { home: string; away: string } {
  const fb = FALLBACK[theme];
  const h = pick(home, fb.home, background, theme);
  let a = pick(away, fb.away, background, theme);
  if (!tooClose(h, a)) return { home: h, away: a };

  if (away) {
    const alt = ensureContrast(normalize(away.alternate), background, theme);
    if (!tooClose(h, alt)) return { home: h, away: alt };
    a = alt;
  }
  // Still too close: move the away color away from the home color, keeping 3:1.
  const toward = luminance(a) >= luminance(h) ? 'white' : 'black';
  for (let i = 1; i <= MAX_STEPS && tooClose(h, a); i++) {
    const c = mix(a, toward, i / 10);
    if (contrastRatio(c, background) < MIN_CONTRAST) break;
    a = c;
  }
  return { home: h, away: a };
}

function currentTheme(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

function useTheme(): Theme {
  const [theme, setTheme] = useState<Theme>(currentTheme);
  useEffect(() => {
    const update = () => setTheme(currentTheme());
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);
  return theme;
}

export function useTeamColors(game: { home_color?: TeamColor; away_color?: TeamColor }): {
  home: string;
  away: string;
} {
  const theme = useTheme();
  const { home_color, away_color } = game;
  return useMemo(
    () => resolveTeamColors(home_color, away_color, BACKGROUND[theme], theme),
    [home_color, away_color, theme],
  );
}
