import type { WeatherHour } from '../../api/types';
import { fToC } from '../../utils/temperature';

const W = 200;
const H = 40;
const PAD = 4;

/** Hourly temperatures as a line, labeled at the first and last point only. */
export function TemperatureLine({ hours }: { hours: WeatherHour[] }) {
  if (hours.length === 0) return null;
  const temps = hours.map((h) => fToC(h.temperature_f));
  const lo = Math.min(...temps);
  const hi = Math.max(...temps);
  const span = hi - lo || 1;
  const x = (i: number) => (hours.length === 1 ? W / 2 : (i / (hours.length - 1)) * W);
  const y = (t: number) => H - PAD - ((t - lo) / span) * (H - 2 * PAD);
  const points = temps.map((t, i) => `${x(i)},${y(t)}`).join(' ');
  const label = (t: number) => `${Math.round(t) + 0}°`;

  return (
    <div className="flex items-center gap-2 text-sm font-medium text-ink">
      <span>{label(temps[0])}</span>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-10 min-w-0 flex-1" role="img" aria-label="Temperature by hour">
        <polyline points={points} fill="none" stroke="var(--ink-2)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      {hours.length > 1 && <span>{label(temps[temps.length - 1])}</span>}
    </div>
  );
}
