import type { GameWeather } from '../../api/types';
import { formatTempC } from '../../utils/temperature';
import { Muted, Section } from './Section';
import { TemperatureLine } from './TemperatureLine';
import { weatherSummaryC } from './weatherSummary';

const SOURCE_TAG: Record<string, string> = { forecast: 'Forecast', observed: 'Observed' };

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const hourLabel = (time: string) =>
  new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export function WeatherSection({ weather }: { weather: GameWeather }) {
  let body;
  if (weather.status === 'indoors') {
    body = <p className="font-medium">Indoors</p>;
  } else if (weather.status === 'not_yet') {
    body = <Muted>Forecast not available yet</Muted>;
  } else if (weather.status !== 'available' || weather.hours.length === 0) {
    body = <Muted>Not available</Muted>;
  } else {
    const tag = SOURCE_TAG[weather.source];
    const summary = weatherSummaryC(weather.hours);
    const anySnow = weather.hours.some((h) => h.snowfall_in > 0);
    body = (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium">{summary}</p>
          {tag && <span className="text-xs px-2 py-0.5 rounded border border-[var(--border-color)]">{tag}</span>}
        </div>
        <TemperatureLine hours={weather.hours} />
        {weather.hours.length > 0 && (
          <ul className="space-y-1 text-sm">
            {weather.hours.map((h) => (
              <li key={h.time} className="flex flex-wrap gap-x-4">
                <span className="text-[var(--text-secondary)]">{hourLabel(h.time)}</span>
                {h.condition && <span>{capitalize(h.condition)}</span>}
                <span>{formatTempC(h.temperature_f)}</span>
                <span>{`${Math.round(h.wind_mph)} mph, gusts ${Math.round(h.gusts_mph)} mph`}</span>
                <span>{`${h.precipitation_in.toFixed(2)} in`}</span>
                {anySnow && <span>{`${h.snowfall_in.toFixed(1)} in snow`}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }
  return (
    <Section title="Weather">
      {body}
      {weather.roof_pending && <p className="mt-3 text-sm text-[var(--text-secondary)]">Roof decision pending</p>}
    </Section>
  );
}
