import type { WeatherHour } from '../../api/types';
import { fToC } from '../../utils/temperature';

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const roundC = (f: number) => Math.round(fToC(f)) + 0; // + 0 turns -0 into 0

/** One-line weather description in °C; mirrors the backend's weather.Summarize rules. */
export function weatherSummaryC(hours: WeatherHour[]): string {
  if (hours.length === 0) return '';
  const first = hours[0];
  const last = hours[hours.length - 1];
  const maxGust = Math.max(...hours.map((h) => h.gusts_mph));
  const precip = hours.reduce((s, h) => s + h.precipitation_in, 0);
  const snow = hours.reduce((s, h) => s + h.snowfall_in, 0);
  const t0 = roundC(first.temperature_f);
  const tN = roundC(last.temperature_f);

  const conds =
    last.condition !== first.condition
      ? `${capitalize(first.condition)} → ${capitalize(last.condition)}`
      : capitalize(first.condition);
  const temps = tN !== t0 ? `${t0}°C → ${tN}°C` : `${t0}°C`;
  let out = [conds, temps].filter(Boolean).join(' ');
  if (Math.round(maxGust) >= 15) out += `, wind gusts to ${Math.round(maxGust)} mph`;
  if (precip > 0) out += `, ${precip.toFixed(2)} in precipitation`;
  if (snow > 0) out += `, ${snow.toFixed(1)} in snow`;
  return out;
}
