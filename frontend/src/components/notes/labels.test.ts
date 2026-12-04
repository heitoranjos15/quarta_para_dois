import { describe, expect, it } from 'vitest';
import { americanOdds, roofLabel, surfaceLabel } from './labels';

describe('roofLabel', () => {
  it.each([
    ['outdoors', false, false, 'Outdoors'],
    ['dome', true, false, 'Indoors'],
    ['closed', true, false, 'Retractable roof, closed'],
    ['open', false, false, 'Retractable roof, open'],
    ['', false, true, 'Retractable roof (decision pending)'],
    ['', true, false, 'Indoors'],
    ['', false, false, 'Not available'],
  ])('%j indoor=%j pending=%j -> %s', (roof, indoor, pending, want) => {
    expect(roofLabel(roof, indoor, pending)).toBe(want);
  });
});

describe('surfaceLabel', () => {
  it.each([
    ['grass', 'Natural grass'],
    ['fieldturf', 'FieldTurf'],
    ['sportturf', 'SportTurf'],
    ['matrixturf', 'Matrix Turf'],
    ['a_turf', 'A-Turf'],
    ['astroturf', 'AstroTurf'],
    ['artificial', 'Artificial turf'],
    ['', 'Not available'],
    ['dirt', 'dirt'],
  ])('%j -> %s', (surface, want) => {
    expect(surfaceLabel(surface)).toBe(want);
  });
});

describe('americanOdds', () => {
  it('signs positive and negative lines and dashes missing ones', () => {
    expect(americanOdds(102)).toBe('+102');
    expect(americanOdds(-166)).toBe('-166');
    expect(americanOdds(null)).toBe('—');
  });
});
