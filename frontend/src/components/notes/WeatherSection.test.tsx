import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { GameWeather } from '../../api/types';
import { WeatherSection } from './WeatherSection';

const base: GameWeather = { status: 'available', source: 'forecast', roof_pending: false, summary: '', hours: [] };

describe('WeatherSection', () => {
  it('shows Indoors with no temperatures', () => {
    render(<WeatherSection weather={{ ...base, status: 'indoors' }} />);

    expect(screen.getByText('Indoors')).toBeInTheDocument();
    expect(screen.queryByText(/°F/)).not.toBeInTheDocument();
  });

  it.each([
    ['not_yet', 'Forecast not available yet'],
    ['not_available', 'Not available'],
  ])('%s shows its message', (status, text) => {
    render(<WeatherSection weather={{ ...base, status }} />);

    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('flags a pending roof decision', () => {
    render(<WeatherSection weather={{ ...base, roof_pending: true, summary: 'Cloudy 60°F', hours: [{ time: '2026-12-20T18:00:00Z', condition: 'cloudy', temperature_f: 60, precipitation_in: 0, snowfall_in: 0, wind_mph: 5, gusts_mph: 9 }] }} />);

    expect(screen.getByText('Roof decision pending')).toBeInTheDocument();
  });

  it('renders the Celsius summary, the source tag and hourly values (wind and rain in US units)', () => {
    render(
      <WeatherSection
        weather={{
          ...base,
          source: 'observed',
          summary: 'Clear 48°F → 44°F, wind gusts to 18 mph',
          hours: [
            { time: '2026-10-19T00:00:00Z', condition: 'clear', temperature_f: 48, precipitation_in: 0.1, snowfall_in: 0, wind_mph: 9, gusts_mph: 18 },
          ],
        }}
      />,
    );

    expect(screen.getByText('Clear 9°C, wind gusts to 18 mph, 0.10 in precipitation')).toBeInTheDocument();
    expect(screen.queryByText(/°F/)).not.toBeInTheDocument();
    expect(screen.getByText('Observed')).toBeInTheDocument();
    expect(screen.getByText('Clear')).toBeInTheDocument();
    expect(screen.getByText('9°C')).toBeInTheDocument();
    expect(screen.getByText('9 mph, gusts 18 mph')).toBeInTheDocument();
    expect(screen.getByText('0.10 in')).toBeInTheDocument();
    expect(screen.queryByText(/in snow/)).not.toBeInTheDocument();
  });

  it('shows snowfall on an hour that has it', () => {
    render(
      <WeatherSection
        weather={{
          ...base,
          summary: 'Snow 30°F, 0.12 in precipitation, 1.5 in snow',
          hours: [
            { time: '2026-12-20T18:00:00Z', condition: 'snow', temperature_f: 30, precipitation_in: 0.12, snowfall_in: 1.5, wind_mph: 5, gusts_mph: 10 },
          ],
        }}
      />,
    );

    expect(screen.getByText('Snow')).toBeInTheDocument();
    expect(screen.getByText('0.12 in')).toBeInTheDocument();
    expect(screen.getByText('1.5 in snow')).toBeInTheDocument();
  });

  it('invents no values when there are no hours', () => {
    render(<WeatherSection weather={{ ...base, summary: '' }} />);

    expect(screen.queryByText(/0%/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Clear/)).not.toBeInTheDocument();
  });

  it('shows no snow column when no hour has snowfall', () => {
    render(
      <WeatherSection
        weather={{
          ...base,
          summary: 'Clear',
          hours: [
            { time: '2026-12-20T18:00:00Z', condition: 'clear', temperature_f: 40, precipitation_in: 0, snowfall_in: 0, wind_mph: 5, gusts_mph: 9 },
            { time: '2026-12-20T19:00:00Z', condition: 'clear', temperature_f: 38, precipitation_in: 0, snowfall_in: 0, wind_mph: 5, gusts_mph: 9 },
          ],
        }}
      />,
    );

    expect(screen.queryByText(/in snow/)).not.toBeInTheDocument();
  });

  it('shows the snow column on every hour when any hour has snowfall', () => {
    render(
      <WeatherSection
        weather={{
          ...base,
          summary: 'Snow',
          hours: [
            { time: '2026-12-20T18:00:00Z', condition: 'snow', temperature_f: 30, precipitation_in: 0.1, snowfall_in: 1.5, wind_mph: 5, gusts_mph: 9 },
            { time: '2026-12-20T19:00:00Z', condition: 'clear', temperature_f: 29, precipitation_in: 0, snowfall_in: 0, wind_mph: 5, gusts_mph: 9 },
          ],
        }}
      />,
    );

    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    rows.forEach((r) => expect(r).toHaveTextContent(/in snow/));
  });

  it('draws the temperature line with first and last labels', () => {
    render(
      <WeatherSection
        weather={{
          ...base,
          summary: 'Clear',
          hours: [
            { time: '2026-12-20T18:00:00Z', condition: 'clear', temperature_f: 56, precipitation_in: 0, snowfall_in: 0, wind_mph: 5, gusts_mph: 9 },
            { time: '2026-12-20T19:00:00Z', condition: 'clear', temperature_f: 49, precipitation_in: 0, snowfall_in: 0, wind_mph: 5, gusts_mph: 9 },
          ],
        }}
      />,
    );

    expect(screen.getByText('13°')).toBeInTheDocument();
    expect(screen.getByText('9°')).toBeInTheDocument();
  });
});
