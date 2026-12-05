import type { ReactNode } from 'react';
import type { GameDetail, GameWeather } from '../../api/types';
import { roofLabel } from './labels';

const SOURCE_TAG: Record<string, string> = { forecast: 'Forecast', observed: 'Observed' };
const MINUS = '−';

function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs uppercase tracking-wide text-ink-3">{label}</p>
      {children}
    </div>
  );
}

const Value = ({ children }: { children: ReactNode }) => <p className="font-medium text-ink">{children}</p>;
const Missing = ({ children }: { children: string }) => <p className="text-ink-3">{children}</p>;

function WeatherCell({ weather, loading }: { weather: GameWeather | null; loading: boolean }) {
  if (loading) return <Missing>Loading...</Missing>;
  if (!weather) return <Missing>Not available</Missing>;
  if (weather.status === 'indoors') return <Value>Indoors</Value>;
  if (weather.status === 'not_yet') return <Missing>Forecast not available yet</Missing>;
  if (weather.status !== 'available' || (!weather.summary && weather.hours.length === 0)) return <Missing>Not available</Missing>;
  const tag = SOURCE_TAG[weather.source];
  const temps = weather.hours.map((h) => `${Math.round(h.temperature_f)}°F`);
  const headline = weather.summary || (temps.length > 1 ? `${temps[0]} → ${temps[temps.length - 1]}` : temps[0]);
  return (
    <>
      <Value>{headline}</Value>
      {tag && <p className="text-xs text-ink-3">{tag}</p>}
    </>
  );
}

function lineLabel(game: GameDetail): string | null {
  const close = game.odds?.spread.close;
  if (close === null || close === undefined) return null;
  if (close === 0) return "Pick'em";
  return `${game.home_team} ${close < 0 ? `${MINUS}${Math.abs(close)}` : `+${close}`}`;
}

export function NotesStrip({ game, weather, weatherLoading }: { game: GameDetail; weather: GameWeather | null; weatherLoading: boolean }) {
  const referee = game.officials.find((o) => o.position === 'Referee');
  const roofPending = !game.roof && game.status !== 'final';
  const line = lineLabel(game);
  return (
    <div className="card grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
      <Cell label="Weather">
        <WeatherCell weather={weather} loading={weatherLoading} />
      </Cell>
      <Cell label="Venue">
        {game.stadium ? <Value>{game.stadium}</Value> : <Missing>Not available</Missing>}
        <p className="text-sm text-ink-2">{roofLabel(game.roof ?? '', game.indoor, roofPending)}</p>
      </Cell>
      <Cell label="Referee">
        {game.officials.length === 0 ? (
          <Missing>Not announced yet</Missing>
        ) : referee ? (
          <Value>{referee.name}</Value>
        ) : (
          <Missing>Not available</Missing>
        )}
      </Cell>
      <Cell label="Line">{line ? <Value>{line}</Value> : <Missing>Not available</Missing>}</Cell>
    </div>
  );
}
