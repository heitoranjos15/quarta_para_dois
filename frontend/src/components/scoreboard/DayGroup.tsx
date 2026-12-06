import { ScoreboardCard } from './ScoreboardCard';
import { dayAnchor } from './FieldHeader';
import type { DayBucket } from './groupByDay';

export function DayGroup({ day, games }: DayBucket) {
  const provider = games.find((g) => g.odds)?.odds?.provider;
  return (
    <section id={dayAnchor(day)} aria-label={day} className="scroll-mt-4 space-y-3">
      <div className="flex items-baseline justify-between gap-2 border-b border-rule pb-1">
        <h2 className="text-sm font-bold text-ink">{day}</h2>
        {provider && <span className="text-xs text-ink-3">Odds by {provider}</span>}
      </div>
      {games.map((g) => (
        <ScoreboardCard key={g.game_id} game={g} />
      ))}
    </section>
  );
}
