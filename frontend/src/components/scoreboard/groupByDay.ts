import type { Game } from '../../api/types';

export interface DayBucket {
  day: string;
  games: Game[];
}

const NO_DATE = 'Date not available';

/** Groups games by calendar day in `timeZone`, ordered by kickoff; undated games go last. */
export function groupByDay(games: Game[], timeZone: string): DayBucket[] {
  const fmt = new Intl.DateTimeFormat('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone,
  });
  const time = (g: Game) => {
    const t = new Date(g.kickoff).getTime();
    return isNaN(t) ? Infinity : t;
  };
  const sorted = [...games].sort((a, b) => (time(a) === time(b) ? 0 : time(a) < time(b) ? -1 : 1));
  const buckets: DayBucket[] = [];
  for (const g of sorted) {
    const day = isFinite(time(g)) ? fmt.format(new Date(g.kickoff)) : NO_DATE;
    const last = buckets[buckets.length - 1];
    if (last && last.day === day) last.games.push(g);
    else buckets.push({ day, games: [g] });
  }
  return buckets;
}
