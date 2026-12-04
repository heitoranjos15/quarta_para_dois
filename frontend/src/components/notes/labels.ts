const ROOF: Record<string, string> = {
  outdoors: 'Outdoors',
  dome: 'Indoors',
  closed: 'Retractable roof, closed',
  open: 'Retractable roof, open',
};

const SURFACE: Record<string, string> = {
  grass: 'Natural grass',
  fieldturf: 'FieldTurf',
  sportturf: 'SportTurf',
  matrixturf: 'Matrix Turf',
  a_turf: 'A-Turf',
  astroturf: 'AstroTurf',
  artificial: 'Artificial turf',
};

export function roofLabel(roof: string, indoor: boolean, pending: boolean): string {
  if (ROOF[roof]) return ROOF[roof];
  if (pending) return 'Retractable roof (decision pending)';
  if (indoor) return 'Indoors';
  return 'Not available';
}

export function surfaceLabel(surface: string): string {
  if (surface === '') return 'Not available';
  return SURFACE[surface] ?? surface;
}

export function signed(n: number | null): string {
  if (n === null) return '—';
  return n > 0 ? `+${n}` : String(n);
}

export function americanOdds(n: number | null): string {
  return signed(n);
}
