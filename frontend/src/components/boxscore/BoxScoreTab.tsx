import type { BoxCategory, BoxScore, GameDetail } from '../../api/types';
import { useTeamColors } from '../../utils/teamColors';
import { CategoryTable } from './CategoryTable';

interface BoxScoreTabProps {
  box: BoxScore | undefined;
  game: GameDetail;
  isLoading: boolean;
  error: unknown;
}

const ORDER = ['passing', 'rushing', 'receiving', 'defensive', 'kicking', 'punting', 'kickReturns', 'puntReturns', 'fumbles'];

/**
 * Adds an INT column to defense from the interceptions category, matched by athlete name.
 * ESPN lists only players with an interception, so an unlisted defender really has zero.
 */
function withInterceptions(defense: BoxCategory, interceptions: BoxCategory | undefined): BoxCategory {
  const idx = interceptions?.labels.indexOf('INT') ?? -1;
  if (!interceptions || idx < 0) return defense;
  const byName = new Map(interceptions.athletes.map((a) => [a.name, a.stats[idx] ?? '0']));
  const listed = new Set(defense.athletes.map((a) => a.name));
  // A player credited only in the interceptions list has no other defensive data: "—", never 0.
  const interceptionOnly = interceptions.athletes
    .filter((a) => !listed.has(a.name))
    .map((a) => ({ ...a, stats: [...defense.labels.map(() => '—'), a.stats[idx] ?? '0'] }));
  return {
    ...defense,
    labels: [...defense.labels, 'INT'],
    totals: [...defense.totals, interceptions.totals[idx] ?? '0'],
    athletes: [...defense.athletes.map((a) => ({ ...a, stats: [...a.stats, byName.get(a.name) ?? '0'] })), ...interceptionOnly],
  };
}

/** The categories for one team, in display order, with interceptions folded into defense. */
function teamCategories(players: BoxCategory[], team: string): Map<string, BoxCategory> {
  const mine = players.filter((p) => p.team === team);
  const result = new Map<string, BoxCategory>();
  for (const name of ORDER) {
    const c = mine.find((p) => p.category === name);
    if (!c) continue;
    const merged = name === 'defensive' ? withInterceptions(c, mine.find((p) => p.category === 'interceptions')) : c;
    if (merged.athletes.length > 0) result.set(name, merged);
  }
  return result;
}

const Message = ({ children }: { children: string }) => <p className="text-ink-2">{children}</p>;

export function BoxScoreTab({ box, game, isLoading, error }: BoxScoreTabProps) {
  const colors = useTeamColors(game);

  // The message follows the game's status, never the HTTP code alone: once a game has kicked off,
  // a missing box score (404, ESPN failing with a 503, or an empty one) is simply not available.
  const missing = game.status === 'scheduled' ? 'Box score available after kickoff' : 'Not available';

  if (isLoading) return <Message>Loading box score...</Message>;
  if (error || !box) return <Message>{missing}</Message>;

  const away = teamCategories(box.players, game.away_team);
  const home = teamCategories(box.players, game.home_team);
  const categories = ORDER.filter((name) => away.has(name) || home.has(name));
  if (categories.length === 0) return <Message>{missing}</Message>;

  return (
    <div className="space-y-8">
      {categories.map((name) => (
        <div key={name} className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {[
            { team: game.away_team, cat: away.get(name), color: colors.away, hatched: true },
            { team: game.home_team, cat: home.get(name), color: colors.home, hatched: false },
          ].map(
            ({ team, cat, color, hatched }) =>
              cat && <CategoryTable key={team} category={cat} teamName={team} color={color} hatched={hatched} />,
          )}
        </div>
      ))}
    </div>
  );
}
