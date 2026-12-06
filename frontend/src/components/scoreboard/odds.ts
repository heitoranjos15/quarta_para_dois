import type { Game, Odds } from '../../api/types';

const MINUS = '−';

/** Signed line text with U+2212 for negatives; "PK" for zero. */
export function signed(n: number): string {
  if (n === 0) return 'PK';
  return `${n < 0 ? MINUS : '+'}${Math.abs(n)}`;
}

export interface SpreadView {
  favorite: string; // '' = pick'em
  label: string; // "DAL −1.5" | "Pick'em"
  open: string | null; // signed from the favorite's perspective
}

/** The spread is stored as the home team's line; a negative home line means home is favored. */
export function spreadView(game: Game, odds: Odds): SpreadView | null {
  const line = odds.spread.close ?? odds.spread.open;
  if (line === null) return null;
  const homeFav = line < 0;
  const favorite = line === 0 ? '' : homeFav ? game.home_team : game.away_team;
  const open = odds.spread.open === null ? null : signed(homeFav || line === 0 ? odds.spread.open : -odds.spread.open);
  return {
    favorite,
    label: favorite ? `${favorite} ${MINUS}${Math.abs(line)}` : "Pick'em",
    open,
  };
}

/** Chip text for the spread result, or null when it cannot be stated. */
export function spreadChip(game: Game, odds: Odds): string | null {
  const r = odds.result;
  if (!r) return null;
  const underdog = r.favorite === game.home_team ? game.away_team : game.home_team;
  switch (r.spread) {
    case 'covered':
      return `${r.favorite} covered`;
    case 'not_covered':
      return `${underdog} covered`;
    case 'push':
      return 'Push';
    case '':
      return "Pick'em";
    default:
      return null;
  }
}

export function totalChip(game: Game, odds: Odds): string | null {
  const r = odds.result;
  if (!r || game.home_score === null || game.away_score === null) return null;
  const sum = game.home_score + game.away_score;
  if (r.total === 'over') return `Over · ${sum}`;
  if (r.total === 'under') return `Under · ${sum}`;
  if (r.total === 'push') return `Push · ${sum}`;
  return null;
}
