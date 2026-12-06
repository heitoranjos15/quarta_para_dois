import { useLocation, useParams } from 'react-router-dom';
import { useCalendar, useCurrentWeek, useGames } from '../hooks/useGames';
import { DayGroup } from '../components/scoreboard/DayGroup';
import { groupByDay } from '../components/scoreboard/groupByDay';
import { FieldHeader } from '../components/scoreboard/FieldHeader';

function Skeleton() {
  return (
    <div role="status" aria-label="Loading games" className="space-y-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-32 animate-pulse rounded-lg border border-rule bg-surface-2" />
      ))}
    </div>
  );
}

export function ScoreboardPage() {
  const params = useParams();
  const location = useLocation();
  const season = Number(params.season);
  const week = Number(params.week);
  const { data: calendar } = useCalendar(season);
  const { data: current } = useCurrentWeek();
  const { data: games, isLoading, error } = useGames(season, week);
  const fellBack = (location.state as { currentWeekError?: boolean } | null)?.currentWeekError;
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const days = games ? groupByDay(games, timeZone) : [];

  return (
    <div className="min-h-screen bg-bg">
      <FieldHeader season={season} week={week} calendar={calendar ?? []} current={current} days={days} timeZone={timeZone} />
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-8">
        {fellBack && <p className="text-sm text-ink-2">Couldn't find the current week</p>}
        {isLoading ? (
          <Skeleton />
        ) : error ? (
          <p className="py-12 text-center text-ink-2">Couldn't load games</p>
        ) : !games || games.length === 0 ? (
          <p className="py-12 text-center text-ink-3">No games found for this week</p>
        ) : (
          days.map((b) => <DayGroup key={b.day} {...b} />)
        )}
      </main>
    </div>
  );
}
