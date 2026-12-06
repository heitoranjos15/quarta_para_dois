const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseDay(s: string): { m: number; d: number } | null {
  const match = /^\d{4}-(\d{2})-(\d{2})/.exec(s);
  if (!match) return null;
  const m = Number(match[1]) - 1;
  return m >= 0 && m < 12 ? { m, d: Number(match[2]) } : null;
}

/** "Oct 15 – 19", or "Oct 29 – Nov 2" across months; '' when the dates are unusable. */
export function dateRange(start: string, end: string): string {
  const a = parseDay(start);
  const b = parseDay(end);
  if (!a || !b) return '';
  return a.m === b.m
    ? `${MONTHS[a.m]} ${a.d} – ${b.d}`
    : `${MONTHS[a.m]} ${a.d} – ${MONTHS[b.m]} ${b.d}`;
}
