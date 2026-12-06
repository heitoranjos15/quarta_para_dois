import type { ReactNode } from 'react';
import type { GameDetail, GameWeather } from '../../api/types';
import { spreadChip, spreadView } from '../scoreboard/odds';
import { roofLabel } from './labels';
import { weatherSummaryC } from './weatherSummary';

const SOURCE_TAG: Record<string, string> = { forecast: 'Forecast', observed: 'Observed' };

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
  if (weather.status !== 'available' || weather.hours.length === 0) return <Missing>Not available</Missing>;
  const tag = SOURCE_TAG[weather.source];
  const headline = weatherSummaryC(weather.hours);
  return (
    <>
      <Value>{headline}</Value>
      {tag && <p className="text-xs text-ink-3">{tag}</p>}
    </>
  );
}

const TOTAL_RESULT: Record<string, string> = { over: 'Over', under: 'Under', push: 'Push' };

/** The line from the favorite's side, as on the scoreboard card: "DAL −1.5 · 54.5". Close, else open. */
function lineLabel(game: GameDetail): string | null {
  if (!game.odds) return null;
  const spread = spreadView(game, game.odds)?.label;
  const total = game.odds.total.close ?? game.odds.total.open;
  const parts = [spread, total === null ? null : String(total)].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

/** The result once final: "GB covered · Under (36)". */
function resultLabel(game: GameDetail): string | null {
  const odds = game.odds;
  if (game.status !== 'final' || !odds?.result) return null;
  const sum = game.home_score !== null && game.away_score !== null ? game.home_score + game.away_score : null;
  const total = TOTAL_RESULT[odds.result.total];
  const parts = [spreadChip(game, odds), total && sum !== null ? `${total} (${sum})` : null].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

export function NotesStrip({ game, weather, weatherLoading }: { game: GameDetail; weather: GameWeather | null; weatherLoading: boolean }) {
  const referee = game.officials.find((o) => o.position === 'Referee');
  const roofPending = !game.roof && game.status !== 'final';
  const line = lineLabel(game);
  const result = resultLabel(game);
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
      <Cell label="Line">
        {line ? <Value>{line}</Value> : <Missing>Not available</Missing>}
        {result && (
          <p className="mt-1 inline-block rounded border border-rule px-1.5 text-xs text-ink-2">{result}</p>
        )}
      </Cell>
    </div>
  );
}
