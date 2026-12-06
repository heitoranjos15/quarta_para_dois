import { describe, expect, it } from 'vitest';
import { fToC, formatTempC } from './temperature';

describe('temperature', () => {
  it('converts F to unrounded C', () => {
    expect(fToC(212)).toBeCloseTo(100);
    expect(fToC(32)).toBe(0);
  });

  it.each([
    [56, '13°C'],
    [49, '9°C'],
    [32, '0°C'],
    [31.5, '0°C'],
    [-4, '-20°C'],
  ])('formatTempC(%s) = %s', (f, out) => {
    expect(formatTempC(f)).toBe(out);
  });
});
