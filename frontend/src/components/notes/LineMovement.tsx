import type { Odds, OddsLine, OddsResult } from '../../api/types';
import { Muted, Section } from './Section';

const MINUS = '−';

function fmt(n: number | null, plus = false): string {
  if (n === null) return '—';
  const abs = Math.abs(n);
  if (n < 0) return `${MINUS}${abs}`;
  return plus && n > 0 ? `+${abs}` : String(abs);
}

interface Point {
  key: string;
  value: number;
  label: string;
  glyph: string;
  row: 'open' | 'close' | 'ref';
}

/** Open, close and reference markers (final, pick'em) each get their own row so labels never overprint. */
function Dumbbell({ title, points, from, to }: { title: string; points: Point[]; from: number; to: number }) {
  const pos = (v: number) => `${((v - from) / (to - from)) * 100}%`;
  const rows: Point['row'][] = ['open', 'close', 'ref'];
  const bar = points.filter((p) => p.row !== 'ref').map((p) => p.value);
  const lo = Math.min(...bar);
  const hi = Math.max(...bar);
  return (
    <div className="mb-2">
      <p className="text-sm text-ink-3">{title}</p>
      <div className="mx-6 text-xs">
        {rows.map((row) => (
          <div key={row} data-row={row} className="relative h-5">
            {row === 'close' && (
              <div className="absolute left-0 right-0 top-0 h-px bg-[var(--rule)]" aria-hidden />
            )}
            {row === 'close' && bar.length > 1 && (
              <div
                data-testid="connector"
                className="absolute top-0 h-0.5 bg-[var(--ink-3)]"
                style={{ left: pos(lo), width: `${((hi - lo) / (to - from)) * 100}%` }}
                aria-hidden
              />
            )}
            {points
              .filter((p) => p.row === row)
              .map((p) => (
                <div key={p.key} className="absolute top-0.5 -translate-x-1/2 whitespace-nowrap" style={{ left: pos(p.value) }}>
                  <span aria-hidden className="mr-1 text-ink">
                    {p.glyph}
                  </span>
                  <span className={row === 'ref' ? 'text-ink-3' : 'font-medium text-ink'}>{p.label}</span>
                </div>
              ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function spreadSentence(r: OddsResult, home: string, away: string): string | null {
  if (r.favorite === '') return "Pick'em";
  const underdog = r.favorite === home ? away : home;
  if (r.spread === 'covered') return `${r.favorite} covered`;
  if (r.spread === 'not_covered') return `${underdog} covered`;
  if (r.spread === 'push') return 'Push';
  return null;
}

function totalSentence(r: OddsResult, close: number | null, finalTotal: number | null): string | null {
  if (close === null || finalTotal === null) return null;
  const diff = Math.abs(finalTotal - close);
  if (diff === 0 || r.total === 'push') return 'Push';
  const margin = diff.toFixed(1);
  if (r.total === 'under') return `Under by ${margin}`;
  if (r.total === 'over') return `Over by ${margin}`;
  return null;
}

const hasLine = (l: OddsLine) => l.open !== null || l.close !== null;

export function LineMovement({
  odds,
  homeTeam,
  awayTeam,
  finalTotal,
}: {
  odds: Odds | null;
  homeTeam: string;
  awayTeam: string;
  finalTotal: number | null;
}) {
  if (!odds) {
    return (
      <Section title="Line movement">
        <Muted>Not available</Muted>
      </Section>
    );
  }
  const closeWord = odds.closed ? 'Close' : 'Current';
  const { spread, total, result } = odds;

  const spreadPoints: Point[] = [];
  if (spread.open !== null) spreadPoints.push({ key: 'so', value: spread.open, label: `${homeTeam} ${fmt(spread.open, true)}`, glyph: '○', row: 'open' });
  if (spread.close !== null) spreadPoints.push({ key: 'sc', value: spread.close, label: `${homeTeam} ${fmt(spread.close, true)}`, glyph: '●', row: 'close' });
  const spreadVals = spreadPoints.map((p) => p.value);
  const spreadFrom = Math.min(...spreadVals, 0) - 1;
  const spreadTo = Math.max(...spreadVals, 0) + 1;
  spreadPoints.push({ key: 'pk', value: 0, label: "pick'em", glyph: '┆', row: 'ref' });

  const totalPoints: Point[] = [];
  if (total.open !== null) totalPoints.push({ key: 'to', value: total.open, label: fmt(total.open), glyph: '○', row: 'open' });
  if (total.close !== null) totalPoints.push({ key: 'tc', value: total.close, label: fmt(total.close), glyph: '●', row: 'close' });
  const showFinal = finalTotal !== null && result !== null;
  const totalVals = [...totalPoints.map((p) => p.value), ...(showFinal ? [finalTotal] : [])];
  if (showFinal) totalPoints.push({ key: 'tf', value: finalTotal, label: `Final ${finalTotal}`, glyph: '◆', row: 'ref' });

  const spreadText = result ? spreadSentence(result, homeTeam, awayTeam) : null;
  const totalText = result ? totalSentence(result, total.close, finalTotal) : null;
  const ml = (l: OddsLine) => `${fmt(l.open, true)} → ${fmt(l.close, true)}`;

  return (
    <Section title="Line movement">
      <p className="mb-3 flex gap-4 text-sm text-ink-3">
        <span>
          <span aria-hidden>○</span> <span>Open</span>
        </span>
        <span>
          <span aria-hidden>●</span> <span>{closeWord}</span>
        </span>
      </p>
      {hasLine(spread) && (
        <>
          <Dumbbell title={`Spread (${homeTeam})`} points={spreadPoints} from={spreadFrom} to={spreadTo} />
          {spreadText && <p className="mb-4 text-sm font-medium">{spreadText}</p>}
        </>
      )}
      {hasLine(total) && (
        <>
          <Dumbbell title="Total" points={totalPoints} from={Math.min(...totalVals) - 2} to={Math.max(...totalVals) + 2} />
          {totalText && <p className="mb-4 text-sm font-medium">{totalText}</p>}
        </>
      )}
      {(hasLine(odds.moneyline_home) || hasLine(odds.moneyline_away)) && (
        <p className="text-sm">{`${homeTeam} ${ml(odds.moneyline_home)} · ${awayTeam} ${ml(odds.moneyline_away)}`}</p>
      )}
    </Section>
  );
}
