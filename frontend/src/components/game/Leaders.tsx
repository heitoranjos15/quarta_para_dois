import type { Leader } from '../../api/types';

const CATEGORY: Record<string, string> = { pass: 'Pass', rush: 'Rush', rec: 'Rec' };

export function Leaders({ leaders }: { leaders: Leader[] }) {
  if (leaders.length === 0) return null;
  return (
    <section aria-label="Leaders">
      <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-2">Leaders</h3>
      <ul className="divide-y divide-rule">
        {leaders.map((l) => (
          <li key={`${l.category}-${l.team}-${l.name}`} className="flex flex-wrap items-baseline gap-x-2 py-2 text-sm">
            <span className="w-12 shrink-0 text-xs font-semibold uppercase text-ink-3">
              {CATEGORY[l.category] ?? l.category}
            </span>
            <span className="font-semibold text-ink">{l.name}</span>
            <span className="text-ink-2">
              {[l.position, l.jersey && `#${l.jersey}`].filter(Boolean).join(' ')} · {l.team}
            </span>
            <span className="tabular-nums text-ink-2">{l.summary}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
