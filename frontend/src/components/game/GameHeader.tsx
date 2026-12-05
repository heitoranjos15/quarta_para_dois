import type { Game, TeamRecord } from '../../api/types';
import { TeamSwatch } from '../ui/TeamSwatch';
import { useTeamColors } from '../../utils/teamColors';

const kickoffFormat = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
});

function statusText(game: Game): string {
  if (game.status === 'final') return 'Final';
  if (game.status === 'in_progress') {
    if (!game.period) return 'Live';
    return `${game.period >= 5 ? 'OT' : `Q${game.period}`}${game.clock ? ` ${game.clock}` : ''}`;
  }
  if (!game.kickoff) return 'Kickoff time not available';
  const date = new Date(game.kickoff);
  return isNaN(date.getTime()) ? 'Kickoff time not available' : kickoffFormat.format(date);
}

function TeamBlock({
  testId,
  team,
  color,
  hatched,
  score,
  muted,
  winner,
  record,
  venue,
}: {
  testId: string;
  team: string;
  color: string;
  hatched: boolean;
  score: number | null;
  muted: boolean;
  winner: boolean;
  record?: TeamRecord;
  venue: 'home' | 'away';
}) {
  return (
    <div data-testid={testId} className="flex min-w-0 flex-1 flex-col items-center gap-1">
      <div className="flex items-center gap-2">
        <TeamSwatch color={color} hatched={hatched} size={14} label={team} />
        <span className="text-lg font-bold text-ink">{team}</span>
      </div>
      <div className="flex items-center gap-1">
        <span className={`text-4xl font-bold tabular-nums ${muted ? 'text-ink-3' : 'text-ink'}`}>
          {score ?? '—'}
        </span>
        {winner && (
          <span className="text-ink">
            <span aria-hidden="true">◂</span>
            <span className="sr-only">winner</span>
          </span>
        )}
      </div>
      {record && (
        <span className="text-xs text-ink-2">
          {record.total} · {venue === 'home' ? `${record.home} home` : `${record.away} away`}
        </span>
      )}
    </div>
  );
}

function LineScore({ game }: { game: Game }) {
  const ls = game.linescore;
  if (!ls || (ls.home.length === 0 && ls.away.length === 0)) return null;
  const periods = Math.max(ls.home.length, ls.away.length);
  const heads = Array.from({ length: periods }, (_, i) => (i < 4 ? String(i + 1) : i === 4 ? 'OT' : `OT${i - 3}`));
  const row = (team: string, pts: number[], total: number | null) => (
    <tr>
      <th scope="row" className="py-0.5 pr-3 text-left font-semibold text-ink">
        {team}
      </th>
      {heads.map((_, i) => (
        <td key={i} className="px-2 text-center tabular-nums text-ink-2">
          {pts[i] ?? '—'}
        </td>
      ))}
      <td className="pl-2 text-center font-bold tabular-nums text-ink">{total ?? '—'}</td>
    </tr>
  );
  return (
    <table className="mx-auto mt-4 text-sm">
      <thead>
        <tr>
          <th className="pr-3" />
          {heads.map((h) => (
            <th key={h} scope="col" className="px-2 text-center text-xs font-medium text-ink-3">
              {h}
            </th>
          ))}
          <th scope="col" className="pl-2 text-center text-xs font-medium text-ink-3">
            T
          </th>
        </tr>
      </thead>
      <tbody>
        {row(game.away_team, ls.away, game.away_score)}
        {row(game.home_team, ls.home, game.home_score)}
      </tbody>
    </table>
  );
}

export function GameHeader({ game }: { game: Game }) {
  const colors = useTeamColors(game);
  const final = game.status === 'final';
  const { home_score: hs, away_score: as } = game;
  const decided = final && hs !== null && as !== null && hs !== as;
  const homeWon = decided && hs > as;
  const awayWon = decided && as > hs;

  return (
    <div className="rounded-lg border border-rule bg-surface p-4 sm:p-6">
      <div className="flex items-start gap-2">
        <TeamBlock
          testId={`team-${game.away_team}`}
          team={game.away_team}
          color={colors.away}
          hatched
          score={as}
          muted={decided && !awayWon}
          winner={awayWon}
          record={game.away_record}
          venue="away"
        />
        <div className="shrink-0 pt-2 text-center">
          <span data-testid="game-status" className="text-sm font-semibold text-ink-2">
            {statusText(game)}
          </span>
        </div>
        <TeamBlock
          testId={`team-${game.home_team}`}
          team={game.home_team}
          color={colors.home}
          hatched={false}
          score={hs}
          muted={decided && !homeWon}
          winner={homeWon}
          record={game.home_record}
          venue="home"
        />
      </div>
      <LineScore game={game} />
    </div>
  );
}
