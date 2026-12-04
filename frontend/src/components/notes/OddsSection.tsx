import type { Odds, OddsLine, OddsResult } from '../../api/types';
import { americanOdds, signed } from './labels';
import { Muted, Section } from './Section';

const plain = (n: number | null) => (n === null ? '—' : String(n));

function Row({ label, line, format }: { label: string; line: OddsLine; format: (n: number | null) => string }) {
  return (
    <tr>
      <td className="py-1 pr-4 text-[var(--text-secondary)]">{label}</td>
      <td className="py-1 font-medium">{`${format(line.open)} → ${format(line.close)}`}</td>
    </tr>
  );
}

const COVER: Record<string, string> = { covered: 'covered', not_covered: "didn't cover", push: 'push' };

function resultLine(r: OddsResult): string {
  const parts: string[] = [];
  if (r.favorite === '') {
    parts.push("Pick'em");
  } else {
    parts.push(`${r.favorite} favored`);
    if (r.favorite_won !== null) parts.push(r.favorite_won ? 'won' : 'lost');
    if (COVER[r.spread]) parts.push(COVER[r.spread]);
  }
  if (r.total) parts.push(`total ${r.total}`);
  return parts.join(' · ');
}

export function OddsSection({ odds, homeTeam, awayTeam }: { odds: Odds | null; homeTeam: string; awayTeam: string }) {
  if (!odds) {
    return (
      <Section title="Odds">
        <Muted>Not available</Muted>
      </Section>
    );
  }
  return (
    <Section title="Odds">
      <table className="text-sm">
        <thead>
          <tr className="text-left text-[var(--text-secondary)]">
            <th className="pr-4 font-normal">Line</th>
            <th className="font-normal">
              Open → <span>{odds.closed ? 'Close' : 'Current'}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <Row label={`Spread (${homeTeam})`} line={odds.spread} format={signed} />
          <Row label="Total" line={odds.total} format={plain} />
          <Row label={`Moneyline ${homeTeam}`} line={odds.moneyline_home} format={americanOdds} />
          <Row label={`Moneyline ${awayTeam}`} line={odds.moneyline_away} format={americanOdds} />
        </tbody>
      </table>
      {odds.result && <p className="mt-3 text-sm">{resultLine(odds.result)}</p>}
    </Section>
  );
}
