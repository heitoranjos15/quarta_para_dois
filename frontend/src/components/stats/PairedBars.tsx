import type { BoxTeamStat } from '../../api/types';

export interface Pair {
  label: string;
  away: string;
  home: string;
  awayValue: number;
  homeValue: number;
}

interface PairedBarsProps {
  pairs: Pair[];
  colors: { home: string; away: string };
  homeTeam: string;
  awayTeam: string;
}

const num = (s: string) => {
  const n = Number(s);
  return s.trim() !== '' && Number.isFinite(n) ? n : null;
};

/** "11-96" -> 96 (the part after the dash). */
const afterDash = (s: string) => {
  const parts = s.split('-');
  return parts.length === 2 ? num(parts[1]) : null;
};

/** "5-13" -> 5/13; 0 when there were no attempts. */
const madeOverAttempts = (s: string) => {
  const [made, att] = s.split('-').map(num);
  if (s.split('-').length !== 2 || made === null || att === null) return null;
  return att === 0 ? 0 : made / att;
};

/** "29:09" -> 1749 seconds. */
const clockSeconds = (s: string) => {
  const [m, sec] = s.split(':').map(num);
  if (s.split(':').length !== 2 || m === null || sec === null) return null;
  return m * 60 + sec;
};

interface Spec {
  name: string;
  label: string;
  value: (s: string) => number | null;
  display?: (s: string) => string;
}

const SPECS: Spec[] = [
  { name: 'totalYards', label: 'Total Yards', value: num },
  { name: 'turnovers', label: 'Turnovers', value: num },
  { name: 'firstDowns', label: '1st Downs', value: num },
  { name: 'totalPenaltiesYards', label: 'Penalties', value: afterDash },
  { name: 'thirdDownEff', label: '3rd Down', value: madeOverAttempts, display: (s) => s.replace('-', '/') },
  { name: 'fourthDownEff', label: '4th Down', value: madeOverAttempts, display: (s) => s.replace('-', '/') },
  { name: 'possessionTime', label: 'Possession', value: clockSeconds },
];

/** The seven Summary rows, in order. A stat ESPN did not send (or sent unreadably) is left out. */
// eslint-disable-next-line react-refresh/only-export-components -- the brief puts summaryPairs beside PairedBars
export function summaryPairs(teamStats: BoxTeamStat[]): Pair[] {
  const pairs: Pair[] = [];
  for (const spec of SPECS) {
    const stat = teamStats.find((s) => s.name === spec.name);
    if (!stat) continue;
    const awayValue = spec.value(stat.away);
    const homeValue = spec.value(stat.home);
    if (awayValue === null || homeValue === null) continue;
    const show = spec.display ?? ((s: string) => s);
    pairs.push({ label: spec.label, away: show(stat.away), home: show(stat.home), awayValue, homeValue });
  }
  return pairs;
}

export function PairedBars({ pairs, colors, homeTeam, awayTeam }: PairedBarsProps) {
  return (
    <div className="space-y-4">
      {pairs.map((p) => {
        const total = p.awayValue + p.homeValue;
        const empty = total === 0;
        const awayPct = empty ? 50 : (p.awayValue / total) * 100;
        const width = (pct: number) => `${Number(pct.toFixed(1))}%`;
        return (
          <div key={p.label}>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-sm tabular-nums">
              <span className="font-semibold text-ink">{p.away}</span>
              <span className="text-xs uppercase tracking-wide text-ink-2">{p.label}</span>
              <span className="font-semibold text-ink">{p.home}</span>
            </div>
            <div
              role="img"
              aria-label={`${p.label}: ${awayTeam} ${p.away}, ${homeTeam} ${p.home}`}
              className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-sm"
            >
              <div
                data-segment="away"
                className={empty ? 'bg-ink-3' : undefined}
                style={{
                  width: width(awayPct),
                  ...(empty
                    ? {}
                    : {
                        background: `repeating-linear-gradient(135deg, ${colors.away} 0 2px, transparent 2px 4px)`,
                        boxShadow: `inset 0 0 0 1.5px ${colors.away}`,
                      }),
                }}
              />
              <div
                data-segment="home"
                className={empty ? 'bg-ink-3' : undefined}
                style={{ width: width(100 - awayPct), ...(empty ? {} : { background: colors.home }) }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
