import type { Game, Odds } from '../../api/types';

const MINUS = '−';

/** Signed number with U+2212 for negatives (moneylines). */
export function signed(n: number): string {
  return `${n < 0 ? MINUS : '+'}${Math.abs(n)}`;
}

/** Spread text for `team`: "GB −2", "GB +2", or "Pick'em" at zero. */
export function spreadText(team: string, line: number): string {
  return line === 0 ? "Pick'em" : `${team} ${signed(line)}`;
}

export interface SpreadView {
  label: string; // "DAL −1.5" | "Pick'em"
  open: string | null; // from the favorite's perspective ("−1.5"); names the team when the line is now pick'em
}

/** Signed spread number (U+2212 for negatives). */
function signedSpread(n: number): string {
  return n === 0 ? 'PK' : signed(n);
}

/** The spread is stored as the home team's line; a negative home line means home is favored. */
export function spreadView(game: Game, odds: Odds): SpreadView | null {
  const line = odds.spread.close ?? odds.spread.open;
  if (line === null) return null;
  const { open } = odds.spread;
  if (line === 0) {
    const text = open === null ? null : open === 0 ? "Pick'em" : open < 0 ? spreadText(game.home_team, open) : spreadText(game.away_team, -open);
    return { label: "Pick'em", open: text };
  }
  const homeFav = line < 0;
  const favorite = homeFav ? game.home_team : game.away_team;
  return {
    label: `${favorite} ${MINUS}${Math.abs(line)}`,
    open: open === null ? null : signedSpread(homeFav ? open : -open),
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
