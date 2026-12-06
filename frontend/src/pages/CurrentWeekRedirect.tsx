import { Navigate, useParams } from 'react-router-dom';
import { useCalendar, useCurrentWeek, useSeasons } from '../hooks/useGames';

function Skeleton() {
  return <div role="status" aria-label="Finding the current week" className="m-4 h-32 animate-pulse rounded-lg bg-surface-2" />;
}

/** `/` and `/season/:season`: resolve to a concrete `/season/:s/week/:w`. */
export function CurrentWeekRedirect() {
  const params = useParams();
  const requested = params.season ? Number(params.season) : 0;
  const current = useCurrentWeek();
  const seasons = useSeasons();
  const pastSeason = !!requested && !!current.data && requested < current.data.season;
  const calendar = useCalendar(pastSeason ? requested : 0);

  if (current.data) {
    const { season, week } = current.data;
    if (!requested || requested === season) {
      return <Navigate to={`/season/${season}/week/${week}`} replace />;
    }
    if (requested > season) return <Navigate to={`/season/${requested}/week/1`} replace />;
    const last = calendar.data?.[calendar.data.length - 1];
    if (last) return <Navigate to={`/season/${requested}/week/${last.week}`} replace />;
    if (calendar.isError || calendar.data) {
      return <Navigate to={`/season/${requested}/week/1`} replace state={{ currentWeekError: true }} />;
    }
    return <Skeleton />;
  }

  if (current.isError) {
    const latest = requested || (seasons.data?.length ? Math.max(...seasons.data) : 0);
    if (latest) return <Navigate to={`/season/${latest}/week/1`} replace state={{ currentWeekError: true }} />;
    if (seasons.isError || seasons.data) return <p className="p-8 text-center text-ink-2">Couldn't find the current week</p>;
  }
  return <Skeleton />;
}
