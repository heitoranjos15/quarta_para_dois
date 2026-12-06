import { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { CalendarWeek } from '../../api/types';
import { useSeasons } from '../../hooks/useGames';
import { dateRange } from './dateRange';

const arrow = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-rule text-ink';

function WeekPicker({ season, week, calendar }: { season: number; week: number; calendar: CalendarWeek[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const { data: seasons } = useSeasons();

  const open = () => {
    const d = ref.current;
    if (!d) return;
    if (typeof d.showModal === 'function') d.showModal();
    else d.setAttribute('open', '');
  };
  const close = () => {
    const d = ref.current;
    if (!d) return;
    if (typeof d.close === 'function') d.close();
    else d.removeAttribute('open');
  };

  return (
    <>
      <button type="button" aria-label="Choose week" onClick={open} className={arrow}>
        ▦
      </button>
      <dialog ref={ref} aria-label="Select a week" className="w-[min(92vw,22rem)] rounded-lg border border-rule bg-surface p-4 text-ink">
        <div className="mb-3 flex items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-sm">
            Season
            <select
              value={season}
              onChange={(e) => {
                close();
                navigate(`/season/${e.target.value}`);
              }}
              className="rounded border border-rule bg-surface px-2 py-1"
            >
              {(seasons ?? [season]).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={close} className="rounded border border-rule px-2 py-1 text-sm">
            Close
          </button>
        </div>
        <ul className="grid grid-cols-2 gap-2">
          {calendar.map((w) => (
            <li key={w.week}>
              <Link
                to={`/season/${season}/week/${w.week}`}
                onClick={close}
                className={`block rounded border px-2 py-1 text-sm ${w.week === week ? 'border-accent text-ink' : 'border-rule text-ink-2'}`}
              >
                {w.label}
              </Link>
            </li>
          ))}
        </ul>
      </dialog>
    </>
  );
}

export function WeekStrip({ season, week, calendar }: { season: number; week: number; calendar: CalendarWeek[] }) {
  const scroller = useRef<HTMLDivElement>(null);
  const currentRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const box = scroller.current;
    const cur = currentRef.current;
    if (!box || !cur) return;
    const b = box.getBoundingClientRect();
    const c = cur.getBoundingClientRect();
    box.scrollLeft += c.left - b.left - (b.width - c.width) / 2;
  }, [season, week, calendar]);

  const idx = calendar.findIndex((w) => w.week === week);
  const prev = idx > 0 ? calendar[idx - 1] : undefined;
  const next = idx >= 0 && idx < calendar.length - 1 ? calendar[idx + 1] : undefined;
  const step = (target: CalendarWeek | undefined, label: string, glyph: string) =>
    target ? (
      <Link to={`/season/${season}/week/${target.week}`} aria-label={label} className={arrow}>
        {glyph}
      </Link>
    ) : (
      <span aria-hidden="true" className={`${arrow} opacity-40`}>
        {glyph}
      </span>
    );

  return (
    <nav aria-label="Weeks" className="flex min-w-0 items-center gap-2">
      {step(prev, 'Previous week', '‹')}
      <div ref={scroller} className="flex min-w-0 flex-1 snap-x snap-mandatory gap-2 overflow-x-auto">
        {calendar.map((w) => {
          const current = w.week === week;
          const range = dateRange(w.start_date, w.end_date);
          return (
            <Link
              key={w.week}
              ref={current ? currentRef : undefined}
              to={`/season/${season}/week/${w.week}`}
              aria-current={current ? 'true' : undefined}
              className={`shrink-0 snap-center rounded-md border px-3 py-1 text-center ${
                current ? 'border-accent bg-surface-2 text-ink' : 'border-rule text-ink-2'
              }`}
            >
              <div className="text-sm font-semibold">{w.label}</div>
              {range && <div className="text-xs text-ink-3">{range}</div>}
            </Link>
          );
        })}
      </div>
      {step(next, 'Next week', '›')}
      <WeekPicker season={season} week={week} calendar={calendar} />
    </nav>
  );
}
