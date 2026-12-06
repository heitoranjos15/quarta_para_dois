import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { WeatherHour } from '../../api/types';
import { TemperatureLine } from './TemperatureLine';

const hour = (i: number, t: number): WeatherHour => ({
  time: `2026-12-20T${String(18 + i).padStart(2, '0')}:00:00Z`,
  condition: 'clear',
  temperature_f: t,
  precipitation_in: 0,
  snowfall_in: 0,
  wind_mph: 5,
  gusts_mph: 9,
});

describe('TemperatureLine', () => {
  it('labels the first and last points and draws one polyline', () => {
    const { container } = render(<TemperatureLine hours={[56, 54, 52, 51, 49].map((t, i) => hour(i, t))} />);

    expect(screen.getByText('13°')).toBeInTheDocument();
    expect(screen.getByText('9°')).toBeInTheDocument();
    expect(container.querySelectorAll('polyline')).toHaveLength(1);
    expect(screen.queryByText(/°F/)).not.toBeInTheDocument();
    expect(screen.queryByText('11°')).not.toBeInTheDocument();
  });

  it('renders nothing without hours', () => {
    const { container } = render(<TemperatureLine hours={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});
