import { describe, expect, it } from 'vitest';
import type { WeatherHour } from '../../api/types';
import { weatherSummaryC } from './weatherSummary';

const hours = (temps: number[], gusts: number[], condition = 'clear'): WeatherHour[] =>
  temps.map((t, i) => ({
    time: `2026-12-20T${String(18 + i).padStart(2, '0')}:00:00Z`,
    condition,
    temperature_f: t,
    precipitation_in: 0,
    snowfall_in: 0,
    wind_mph: 5,
    gusts_mph: gusts[i],
  }));

describe('weatherSummaryC', () => {
  it('summarizes the DAL @ GB hours in Celsius', () => {
    expect(weatherSummaryC(hours([56, 54, 52, 51, 49], [16.3, 16, 17, 15, 13]))).toBe('Clear 13°C → 9°C, wind gusts to 17 mph');
  });

  it('keeps the temperature when only the condition changes', () => {
    const h = hours([40, 40], [0, 0]);
    h[1].condition = 'cloudy';
    expect(weatherSummaryC(h)).toBe('Clear → Cloudy 4°C');
  });

  it('adds precipitation and snow totals', () => {
    const h = hours([30, 30], [0, 0], 'snow');
    h[0].precipitation_in = 0.12;
    h[1].snowfall_in = 1.5;
    expect(weatherSummaryC(h)).toBe('Snow -1°C, 0.12 in precipitation, 1.5 in snow');
  });

  it('omits an empty condition', () => {
    expect(weatherSummaryC(hours([56, 49], [0, 0], ''))).toBe('13°C → 9°C');
  });

  it('is empty without hours', () => {
    expect(weatherSummaryC([])).toBe('');
  });
});
