import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { clsx } from 'clsx';
import type { CalendarWeek, CurrentWeek } from '../../api/types';
import { useSeasons } from '../../hooks/useGames';
import { ThemeToggle } from '../ui/ThemeToggle';
import { dateRange } from './dateRange';
import type { DayBucket } from './groupByDay';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FIELD_INK = 'text-[#1f4d2c]';

const PLAYOFF_SHORT: Record<string, string> = {
  'wild card': 'WC',
  divisional: 'DIV',
  'conference championship': 'CC',
  'conf champ': 'CC',
  'pro bowl': 'PB',
  'super bowl': 'SB',
};

/** "13" for regular-season weeks, a short tag for playoff rounds. */
export function yardLabel(w: CalendarWeek): string {
  const m = /^Week (\d+)$/i.exec(w.label);
  if (m) return m[1];
  return PLAYOFF_SHORT[w.label.toLowerCase()] ?? w.label.slice(0, 4).toUpperCase();
}

function monthOf(date: string): number | null {
  const m = /^\d{4}-(\d{2})/.exec(date);
  return m ? Number(m[1]) - 1 : null;
}

function yearOf(date: string): string {
  return /^(\d{4})/.exec(date)?.[1] ?? '';
}

type Phase = 'past' | 'current' | 'future';

/** Where a week sits relative to the week being played now. Unknown "now" counts as past. */
function phaseOf(season: number, week: number, current: CurrentWeek | undefined): Phase {
  if (!current || season < current.season) return 'past';
  if (season > current.season) return 'future';
  if (week === current.week) return 'current';
  return week < current.week ? 'past' : 'future';
}

function HashMarks() {
  return (
    <span className="flex w-full justify-between px-px" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} className="h-2 w-px bg-white/25" />
      ))}
    </span>
  );
}

function SeasonSelect({ season }: { season: number }) {
  const navigate = useNavigate();
  const { data: seasons } = useSeasons();
  const options = seasons?.length ? [...seasons].sort((a, b) => b - a) : [season];

  return (
    <label className="relative">
      <span className="sr-only">Season</span>
      <select
        value={season}
        onChange={(e) => navigate(`/season/${e.target.value}`)}
        className="appearance-none rounded-lg border border-white/30 bg-white/10 py-1.5 pl-3 pr-8 text-sm font-semibold text-white hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-yellow-400"
      >
        {options.map((s) => (
          <option key={s} value={s} className="text-gray-900">
            {s} season
          </option>
        ))}
      </select>
      <svg
        className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden="true"
      >
        <path d="M5 8l5 5 5-5" />
      </svg>
    </label>
  );
}

/** The season as a field: weeks are yard lines, this week is the yellow line. */
function YardLines({ season, week, calendar, current }: FieldHeaderProps) {
  const scroller = useRef<HTMLElement>(null);
  const selectedRef = useRef<HTMLAnchorElement>(null);

  // On narrow screens the field scrolls; keep the selected week centered.
  useEffect(() => {
    const box = scroller.current;
    const sel = selectedRef.current;
    if (!box || !sel) return;
    const b = box.getBoundingClientRect();
    const c = sel.getBoundingClientRect();
    box.scrollLeft += c.left - b.left - (b.width - c.width) / 2;
  }, [season, week, calendar]);

  let lastMonth: number | null = null;

  return (
    <nav ref={scroller} aria-label="Weeks" className="-mx-2 overflow-x-auto px-2">
      <ol className="flex min-w-[40rem]">
        {calendar.map((w) => {
          const month = monthOf(w.start_date);
          const monthLabel = month !== null && month !== lastMonth ? MONTHS[month] : '';
          lastMonth = month;
          const phase = phaseOf(season, w.week, current);
          const selected = w.week === week;
          const label = yardLabel(w);

          return (
            <li key={w.week} className="min-w-[2.25rem] flex-1">
              <Link
                ref={selected ? selectedRef : undefined}
                to={`/season/${season}/week/${w.week}`}
                aria-current={selected ? 'true' : undefined}
                aria-label={`${w.label}${phase === 'current' ? ' (this week)' : ''}`}
                className="group flex flex-col items-center focus:outline-none"
              >
                <span className="h-5 text-xs font-semibold text-white/70">{monthLabel}</span>
                <HashMarks />
                <span
                  data-phase={phase}
                  aria-hidden="true"
                  className={clsx(
                    'my-1 h-16',
                    phase === 'current' && 'w-[3px] bg-yellow-400',
                    phase === 'future' && 'w-0 border-l-2 border-dashed border-white/80',
                    phase === 'past' && 'w-[2px] bg-white/60 group-hover:bg-white',
                  )}
                />
                <span
                  className={clsx(
                    'rounded-md px-2 py-1 font-display leading-none transition-colors',
                    'group-focus-visible:ring-2 group-focus-visible:ring-yellow-400',
                    label.length > 2 ? 'text-xl' : 'text-3xl',
                    selected
                      ? clsx('bg-white', FIELD_INK)
                      : phase === 'past' && current
                        ? 'text-white/55 group-hover:bg-white/15 group-hover:text-white'
                        : 'text-white group-hover:bg-white/15',
                  )}
                >
                  {label}
                </span>
                <span className="mt-1 w-full">
                  <HashMarks />
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function WeekArrow({ target, season, label, glyph }: { target?: CalendarWeek; season: number; label: string; glyph: string }) {
  const cls = 'flex h-10 w-10 items-center justify-center rounded-lg border border-white/25 bg-white/10 text-lg text-white';
  return target ? (
    <Link to={`/season/${season}/week/${target.week}`} aria-label={label} className={clsx(cls, 'hover:bg-white/20')}>
      {glyph}
    </Link>
  ) : (
    <span aria-hidden="true" className={clsx(cls, 'opacity-40')}>
      {glyph}
    </span>
  );
}

/** "Fri 4" for the day a bucket's games kick off. */
function chipLabel(bucket: DayBucket, timeZone: string): string {
  const t = new Date(bucket.games[0]?.kickoff ?? '');
  if (isNaN(t.getTime())) return 'TBD';
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone }).format(t);
  const day = new Intl.DateTimeFormat('en-US', { day: 'numeric', timeZone }).format(t);
  return `${weekday} ${day}`;
}

export function dayAnchor(day: string): string {
  return `day-${day.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

function DayChips({ days, timeZone }: { days: DayBucket[]; timeZone: string }) {
  const [active, setActive] = useState<string | undefined>();
  const selected = days.some((d) => d.day === active) ? active : days[0]?.day;

  return (
    <div className="flex flex-wrap gap-2" role="toolbar" aria-label="Game days">
      {days.map((d) => (
        <button
          key={d.day}
          type="button"
          aria-pressed={d.day === selected}
          onClick={() => {
            setActive(d.day);
            document.getElementById(dayAnchor(d.day))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
          className={clsx(
            'rounded-full border px-4 py-2 text-sm transition-colors',
            d.day === selected
              ? clsx('border-white bg-white', FIELD_INK)
              : 'border-white/25 bg-white/10 text-white hover:bg-white/20',
          )}
        >
          <span className="font-semibold">{chipLabel(d, timeZone)}</span>{' '}
          <span className="opacity-80">
            {d.games.length} {d.games.length === 1 ? 'game' : 'games'}
          </span>
        </button>
      ))}
    </div>
  );
}

interface FieldHeaderProps {
  season: number;
  week: number;
  calendar: CalendarWeek[];
  current: CurrentWeek | undefined;
}

export function FieldHeader({
  season,
  week,
  calendar,
  current,
  days,
  timeZone,
}: FieldHeaderProps & { days: DayBucket[]; timeZone: string }) {
  const idx = calendar.findIndex((w) => w.week === week);
  const entry = calendar[idx];
  const prev = idx > 0 ? calendar[idx - 1] : undefined;
  const next = idx >= 0 && idx < calendar.length - 1 ? calendar[idx + 1] : undefined;
  const range = !entry
    ? ''
    : entry.start_date.slice(0, 10) === entry.end_date.slice(0, 10)
      ? dateRange(entry.start_date, entry.end_date).replace(/ – \d+$/, '')
      : dateRange(entry.start_date, entry.end_date);
  const isThisWeek = phaseOf(season, week, current) === 'current';

  return (
    <header className="field-header text-white">
      <div className="mx-auto max-w-6xl px-4 pb-5 pt-6 sm:px-8">
        <div className="flex items-center justify-between gap-4">
          <Link to="/" className="text-lg font-bold tracking-tight">
            Quarta Para Dois
          </Link>
          <div className="flex items-center gap-3">
            <Link
              to={`/season/${season}/week/${week}/podcast`}
              className="rounded-md border border-white/40 px-3 py-1.5 text-sm font-semibold hover:bg-white/20"
            >
              Podcast mode
            </Link>
            <SeasonSelect season={season} />
            <ThemeToggle onDark />
          </div>
        </div>

        <div className="mt-4">
          {calendar.length > 0 ? (
            <YardLines season={season} week={week} calendar={calendar} current={current} />
          ) : (
            <div className="h-[9.5rem]" />
          )}
        </div>

        <div className="mt-5 flex items-center justify-between gap-4">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h1 className="font-display text-5xl leading-none">{entry?.label ?? `Week ${week}`}</h1>
            {range && (
              <span className="text-lg text-white/90">
                {range}, {yearOf(entry!.end_date)}
              </span>
            )}
            {isThisWeek && (
              <span className="self-center rounded bg-yellow-400 px-2 py-0.5 text-sm font-semibold text-gray-900">
                This week
              </span>
            )}
          </div>
          <div className="flex gap-2">
            <WeekArrow target={prev} season={season} label="Previous week" glyph="‹" />
            <WeekArrow target={next} season={season} label="Next week" glyph="›" />
          </div>
        </div>

        {days.length > 0 && (
          <div className="mt-4">
            <DayChips days={days} timeZone={timeZone} />
          </div>
        )}
      </div>
    </header>
  );
}
