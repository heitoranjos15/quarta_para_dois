import { useState } from 'react';
import type { BoxAthlete, BoxCategory } from '../../api/types';
import { epaColor, formatSignedEPA } from '../../utils/epa';
import { TeamSwatch } from '../ui/TeamSwatch';

interface CategoryTableProps {
  category: BoxCategory;
  teamName: string;
  color: string;
  hatched: boolean;
}

const CATEGORY_TITLES: Record<string, string> = {
  passing: 'Passing',
  rushing: 'Rushing',
  receiving: 'Receiving',
  defensive: 'Defense',
  kicking: 'Kicking',
  punting: 'Punting',
  kickReturns: 'Kick returns',
  puntReturns: 'Punt returns',
  fumbles: 'Fumbles',
};

const EPA_CATEGORIES = new Set(['passing', 'rushing', 'receiving']);
const SORT_LABEL: Record<string, string> = { rushing: 'YDS', receiving: 'YDS', defensive: 'TOT' };
const COLLAPSED_ROWS = 5;
/** ESPN's "--" placeholder shows as an em dash, like every other missing value. */
const show = (v: string | undefined) => (v === undefined || v === '--' ? '—' : v);
const NUMBER = /^-?\d+(\.\d+)?$/;

/** Sorts by the category's sort column, descending; ties and unsortable categories keep ESPN's order. */
function sortAthletes(category: BoxCategory): BoxAthlete[] {
  const index = category.labels.indexOf(SORT_LABEL[category.category] ?? '');
  if (index < 0) return category.athletes;
  const key = (a: BoxAthlete) => (NUMBER.test(a.stats[index] ?? '') ? Number(a.stats[index]) : -Infinity);
  return category.athletes
    .map((a, i) => ({ a, i }))
    .sort((x, y) => key(y.a) - key(x.a) || x.i - y.i)
    .map(({ a }) => a);
}

/** Indexes of columns whose numeric maximum is bold: needs 2+ numeric values that are not all equal. */
function leaderColumns(athletes: BoxAthlete[], columns: number): Map<number, number> {
  const leaders = new Map<number, number>();
  for (let c = 0; c < columns; c++) {
    const values = athletes.map((a) => a.stats[c]).filter((v) => v !== undefined && NUMBER.test(v)).map(Number);
    if (values.length < 2 || values.every((v) => v === values[0])) continue;
    leaders.set(c, Math.max(...values));
  }
  return leaders;
}

const isLeader = (leaders: Map<number, number>, c: number, value: string | undefined) =>
  value !== undefined && NUMBER.test(value) && leaders.get(c) === Number(value);

export function CategoryTable({ category, teamName, color, hatched }: CategoryTableProps) {
  const [expanded, setExpanded] = useState(false);
  const title = CATEGORY_TITLES[category.category] ?? category.category;
  const showEpa = EPA_CATEGORIES.has(category.category);
  const athletes = sortAthletes(category);
  const visible = expanded ? athletes : athletes.slice(0, COLLAPSED_ROWS);
  const leaders = leaderColumns(athletes, category.labels.length);
  const hidden = athletes.length > COLLAPSED_ROWS;

  return (
    <div className="min-w-0">
      <h3 className="mb-2 flex items-center gap-2 text-base font-semibold text-ink">
        <TeamSwatch color={color} hatched={hatched} size={12} label={teamName} />
        {teamName} {title}
      </h3>
      <div className="overflow-x-auto">
        <table aria-label={`${teamName} ${title}`} className="w-full text-sm">
          <thead>
            <tr className="border-b border-rule text-xs text-ink-2">
              <th scope="col" className="py-1 text-left font-normal">
                <span className="sr-only">Player</span>
              </th>
              {category.labels.map((label) => (
                <th key={label} scope="col" className="py-1 pl-3 text-right font-normal">
                  {label}
                </th>
              ))}
              {showEpa && (
                <th scope="col" className="py-1 pl-3 text-right font-normal">
                  EPA
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {visible.map((a) => (
              <tr key={`${a.name}-${a.jersey}`} className="border-b border-rule">
                <th scope="row" className="whitespace-nowrap py-2 text-left font-normal text-ink">
                  <span className="font-semibold">{a.name}</span>
                  {a.jersey && <span className="ml-1 text-xs text-ink-2">#{a.jersey}</span>}
                </th>
                {category.labels.map((label, c) => (
                  <td
                    key={label}
                    className={`py-2 pl-3 text-right tabular-nums text-ink ${isLeader(leaders, c, a.stats[c]) ? 'font-bold' : ''}`}
                  >
                    {show(a.stats[c])}
                  </td>
                ))}
                {showEpa && <EpaCell epa={a.epa} />}
              </tr>
            ))}
            <tr className="border-t border-rule">
              <th scope="row" className="py-2 text-left font-semibold text-ink">
                Team
              </th>
              {category.labels.map((label, c) => (
                <td key={label} className="py-2 pl-3 text-right tabular-nums text-ink">
                  {show(category.totals[c])}
                </td>
              ))}
              {showEpa && <EpaCell epa={category.total_epa} />}
            </tr>
          </tbody>
        </table>
      </div>
      {hidden && !expanded && (
        <button type="button" className="mt-2 text-sm text-ink-2 underline" onClick={() => setExpanded(true)}>
          Show all ({athletes.length})
        </button>
      )}
    </div>
  );
}

function EpaCell({ epa }: { epa: number | null }) {
  return (
    <td className={`py-2 pl-3 text-right tabular-nums ${epaColor(epa)}`}>
      {epa === null ? '—' : formatSignedEPA(epa, 1)}
    </td>
  );
}
