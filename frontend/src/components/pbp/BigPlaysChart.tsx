import { useId } from 'react';
import type { KeyboardEvent } from 'react';
import { REG_SECONDS, gameLengthSeconds } from '../../utils/gameClock';
import type { BigPlay } from './bigPlays';

interface BigPlaysChartProps {
  plays: BigPlay[];
  hasOT: boolean;
  colors: { home: string; away: string };
  homeTeam: string;
  awayTeam: string;
  onSelect: (driveId: number) => void;
}

// Field: yards from the away end zone (top) to the home end zone (bottom); time runs left to right.
const WIDTH = 660;
const HEIGHT = 380;
const X0 = 50;
const X1 = 640;
const Y0 = 40;
const PX_PER_YARD = 3;
const EZ_HEIGHT = 22;
const COL_WIDTH = 9;
const LABEL_GAP = 9;
const CROWDED_SECONDS = 150; // a play this close after another puts its label on the left
const YARD_LINES = [10, 20, 30, 40, 50, 60, 70, 80, 90];

const y = (yard: number) => Y0 + yard * PX_PER_YARD;

interface Slot {
  label: string;
  start: number;
  end: number;
}

function slots(hasOT: boolean): Slot[] {
  const quarters = [0, 1, 2, 3].map((i) => ({ label: `Q${i + 1}`, start: i * 900, end: (i + 1) * 900 }));
  return hasOT ? [...quarters, { label: 'OT', start: REG_SECONDS, end: gameLengthSeconds(true) }] : quarters;
}

const slotLabel = (quarter: number) => (quarter >= 5 ? 'OT' : `Q${quarter}`);

function chartDescription(plays: BigPlay[], homeTeam: string, awayTeam: string, empty: string[]): string {
  const count = (team: string) => plays.filter((p) => p.team === team).length;
  const total = `${plays.length} big ${plays.length === 1 ? 'play' : 'plays'}: ${homeTeam} ${count(homeTeam)}, ${awayTeam} ${count(awayTeam)}.`;
  return empty.length ? `${total} No big plays in ${empty.join(', ')}.` : total;
}

export function BigPlaysChart({ plays, hasOT, colors, homeTeam, awayTeam, onSelect }: BigPlaysChartProps) {
  const id = useId();
  const titleId = `${id}-title`;
  const descId = `${id}-desc`;
  const length = gameLengthSeconds(hasOT);
  const x = (seconds: number) => X0 + (seconds / length) * (X1 - X0);
  const allSlots = slots(hasOT);
  const emptySlots = allSlots.filter((s) => !plays.some((p) => slotLabel(p.quarter) === s.label));

  const onKeyDown = (driveId: number) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(driveId);
    }
  };

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="group"
      aria-labelledby={titleId}
      aria-describedby={descId}
      className="block w-full min-w-[560px] h-auto"
    >
      <title id={titleId}>{`Big plays, ${awayTeam} at ${homeTeam}`}</title>
      <desc id={descId}>{chartDescription(plays, homeTeam, awayTeam, emptySlots.map((s) => s.label))}</desc>
      <defs>
        <pattern id="hatch-away" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="5" stroke={colors.away} strokeWidth="2" />
        </pattern>
      </defs>

      <g aria-hidden="true" className="text-[10px]">
        <rect x={X0} y={Y0 - EZ_HEIGHT} width={X1 - X0} height={EZ_HEIGHT} rx="3" className="fill-surface-2 stroke-rule" />
        <text x={(X0 + X1) / 2} y={Y0 - 7} textAnchor="middle" className="fill-ink-3 uppercase tracking-wider">
          {`${awayTeam} end zone ↑ ${homeTeam} attacks`}
        </text>
        <rect x={X0} y={y(100)} width={X1 - X0} height={EZ_HEIGHT} rx="3" className="fill-surface-2 stroke-rule" />
        <text x={(X0 + X1) / 2} y={y(100) + 15} textAnchor="middle" className="fill-ink-3 uppercase tracking-wider">
          {`${homeTeam} end zone ↓ ${awayTeam} attacks`}
        </text>
        {YARD_LINES.map((yard) => (
          <g key={yard}>
            <line x1={X0} x2={X1} y1={y(yard)} y2={y(yard)} className="stroke-grid" />
            <text x={X0 - 6} y={y(yard) + 3} textAnchor="end" className="fill-ink-3">
              {yard === 50 ? '50' : yard < 50 ? `${awayTeam} ${yard}` : `${homeTeam} ${100 - yard}`}
            </text>
          </g>
        ))}
        {allSlots.map((s) => {
          const mid = x((s.start + s.end) / 2);
          return (
            <g key={s.label}>
              {s.start > 0 && (
                <line
                  data-slot-start={s.start}
                  x1={x(s.start)}
                  x2={x(s.start)}
                  y1={Y0}
                  y2={y(100)}
                  strokeDasharray="3 4"
                  className="stroke-rule"
                />
              )}
              <text x={mid} y={14} textAnchor="middle" className="fill-ink-2 text-[11px] font-semibold">
                {s.label}
              </text>
              {emptySlots.includes(s) && (
                <text x={mid} y={y(50) + 4} textAnchor="middle" className="fill-ink-3 text-[11px] italic">
                  No big plays
                </text>
              )}
            </g>
          );
        })}
      </g>

      {plays.map((p, i) => {
        const home = p.team === homeTeam;
        const color = home ? colors.home : colors.away;
        const px = x(p.elapsed);
        const ys = y(p.startYardFromAwayEZ);
        const ye = y(p.endYardFromAwayEZ);
        const next = plays[i + 1];
        const labelLeft = (next && next.elapsed - p.elapsed < CROWDED_SECONDS) || px > X1 - 100;
        return (
          <g
            key={`${p.driveId}-${p.elapsed}-${p.player}`}
            role="button"
            tabIndex={0}
            aria-label={`${p.team} ${p.player}, ${p.yards}-yard ${p.kind}, open drive ${p.driveId}`}
            onClick={() => onSelect(p.driveId)}
            onKeyDown={onKeyDown(p.driveId)}
            className="group cursor-pointer outline-none"
          >
            <rect
              x={px - COL_WIDTH / 2}
              y={Math.min(ys, ye)}
              width={COL_WIDTH}
              height={Math.abs(ye - ys)}
              rx={COL_WIDTH / 2}
              fill={home ? color : 'url(#hatch-away)'}
              stroke={color}
              strokeWidth="1.5"
            />
            <circle cx={px} cy={ys} r="4.5" stroke={color} strokeWidth="2" className="fill-surface" />
            <circle cx={px} cy={ye} r="4.5" fill={color} strokeWidth="1.5" className="stroke-surface" />
            <rect
              x={px - COL_WIDTH}
              y={Math.min(ys, ye) - COL_WIDTH}
              width={COL_WIDTH * 2}
              height={Math.abs(ye - ys) + COL_WIDTH * 2}
              rx={COL_WIDTH}
              strokeWidth="2"
              className="fill-none stroke-accent opacity-0 group-focus-visible:opacity-100"
            />
            <text
              x={labelLeft ? px - LABEL_GAP : px + LABEL_GAP}
              y={ye + 4}
              textAnchor={labelLeft ? 'end' : 'start'}
              className="fill-ink text-[10.5px] font-semibold"
            >
              {`${p.team} ${p.player} `}
              <tspan className="fill-ink-3 font-medium">{`${p.yards} `}</tspan>
              <tspan className="fill-ink-2 font-medium">{p.kind}</tspan>
            </text>
          </g>
        );
      })}
    </svg>
  );
}
