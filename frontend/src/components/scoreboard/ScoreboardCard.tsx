import { Link } from 'react-router-dom';
import type { Game, Leader } from '../../api/types';
import { TeamSwatch } from '../ui/TeamSwatch';
import { useTeamColors } from '../../utils/teamColors';
import { statusText } from '../../utils/gameStatus';
import { signed, spreadChip, spreadView, totalChip } from './odds';

const CATEGORY: Record<string, string> = { pass: 'Pass', rush: 'Rush', rec: 'Rec' };

function TeamRow({
  game,
  side,
  color,
  winner,
  muted,
}: {
  game: Game;
  side: 'home' | 'away';
  color: string;
  winner: boolean;
  muted: boolean;
}) {
  const team = side === 'home' ? game.home_team : game.away_team;
  const record = side === 'home' ? game.home_record : game.away_record;
  const score = side === 'home' ? game.home_score : game.away_score;
  const periods = game.linescore?.[side] ?? [];
  return (
    <tr data-testid={`row-${team}`} className={muted ? 'text-ink-3' : 'text-ink'}>
      <th scope="row" className="py-1 pr-2 text-left font-normal">
        <div className="flex items-center gap-2">
          <TeamSwatch color={color} hatched={side === 'away'} size={12} label={team} />
          <div className="min-w-0">
            <div className="font-bold">{team}</div>
            {record && (
              <div className="text-xs text-ink-2">
                {record.total} · {side === 'home' ? `${record.home} home` : `${record.away} away`}
              </div>
            )}
          </div>
        </div>
      </th>
      {periods.map((p, i) => (
        <td key={i} className="px-1.5 text-center text-sm tabular-nums text-ink-2">
          {p}
        </td>
      ))}
      <td className={`pl-2 text-right text-xl font-bold tabular-nums ${muted ? 'text-ink-3' : 'text-ink'}`}>
        {score ?? '—'}
      </td>
      <td className="w-4 text-ink" aria-label={winner ? 'winner' : undefined}>
        {winner ? '◂' : ''}
      </td>
    </tr>
  );
}

function OddsBox({ game }: { game: Game }) {
  const odds = game.odds;
  if (!odds) return <p className="text-sm text-ink-3">Odds not available</p>;
  const closed = odds.closed;
  const spread = spreadView(game, odds);
  const total = odds.total.close ?? odds.total.open;
  const sChip = closed ? spreadChip(game, odds) : null;
  const tChip = closed ? totalChip(game, odds) : null;
  const ml = (team: string, line: { open: number | null; close: number | null }) => {
    const v = line.close ?? line.open;
    return v === null ? null : `${team} ${signed(v)}`;
  };
  const moneyline = [ml(game.home_team, odds.moneyline_home), ml(game.away_team, odds.moneyline_away)].filter(Boolean);
  return (
    <div className="rounded-md border border-rule bg-surface-2 p-2 text-sm">
      <div className="mb-1 text-xs font-semibold uppercase text-ink-3">{closed ? 'Closing line' : 'Current line'}</div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-ink-3">Spread</span>
        <span className="font-semibold text-ink">{spread ? spread.label : '—'}</span>
        {!closed && spread?.open && <span className="text-xs text-ink-3">from {spread.open}</span>}
        {sChip && <span className="rounded border border-rule px-1.5 text-xs text-ink-2">{sChip}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-ink-3">Total</span>
        <span className="font-semibold text-ink">{total === null ? '—' : total}</span>
        {!closed && odds.total.open !== null && odds.total.close !== null && (
          <span className="text-xs text-ink-3">from {odds.total.open}</span>
        )}
        {tChip && <span className="rounded border border-rule px-1.5 text-xs text-ink-2">{tChip}</span>}
      </div>
      {!closed && moneyline.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2">
          <span className="text-ink-3">Moneyline</span>
          <span className="font-semibold text-ink">{moneyline.join(' · ')}</span>
        </div>
      )}
    </div>
  );
}

function LeaderRow({ leader }: { leader: Leader }) {
  const who = [leader.position, leader.jersey ? `#${leader.jersey}` : ''].filter(Boolean).join(' ');
  return (
    <li className="text-sm text-ink-2">
      <span className="font-semibold text-ink-3">{CATEGORY[leader.category] ?? leader.category}</span>{' '}
      <span className="font-semibold text-ink">{leader.name}</span>
      {who && ` · ${who}`}
      {leader.team && ` · ${leader.team}`}
      {leader.summary && <div className="text-xs">{leader.summary}</div>}
    </li>
  );
}

const actionClass =
  'rounded-md border border-rule px-3 py-1.5 text-center text-sm font-semibold text-ink hover:bg-surface-2';

export function ScoreboardCard({ game }: { game: Game }) {
  const colors = useTeamColors(game);
  const final = game.status === 'final';
  const live = game.status === 'in_progress';
  const { home_score: hs, away_score: as } = game;
  const decided = final && hs !== null && as !== null && hs !== as;
  const homeWon = decided && hs > as;
  const awayWon = decided && as > hs;
  const periods = Math.max(game.linescore?.home.length ?? 0, game.linescore?.away.length ?? 0);
  const heads = Array.from({ length: periods }, (_, i) => (i < 4 ? String(i + 1) : i === 4 ? 'OT' : `OT${i - 3}`));
  const venue = [game.stadium, game.location].filter(Boolean).join(' · ');
  const leaders = game.leaders ?? [];
  const status = statusText(game);

  return (
    <article className="grid gap-4 rounded-lg border border-rule bg-surface p-4 min-[760px]:grid-cols-[1.4fr_1.2fr_1.2fr_auto]">
      <section aria-label="Score">
        <div className="mb-1 text-xs font-semibold text-ink-2">
          {status}
          {!final && !live && game.broadcast ? ` · ${game.broadcast}` : ''}
        </div>
        <table className="w-full">
          {heads.length > 0 && (
            <thead>
              <tr>
                <th />
                {heads.map((h) => (
                  <th key={h} scope="col" className="px-1.5 text-center text-xs font-medium text-ink-3">
                    {h}
                  </th>
                ))}
                <th scope="col" className="pl-2 text-right text-xs font-medium text-ink-3">
                  T
                </th>
                <th />
              </tr>
            </thead>
          )}
          <tbody>
            <TeamRow game={game} side="away" color={colors.away} winner={awayWon} muted={decided && !awayWon} />
            <TeamRow game={game} side="home" color={colors.home} winner={homeWon} muted={decided && !homeWon} />
          </tbody>
        </table>
      </section>

      <section aria-label="Odds and venue" className="space-y-2">
        <div className="text-sm text-ink-2">
          {venue && <div>{venue}</div>}
          {game.broadcast && <div>{game.broadcast}</div>}
        </div>
        <OddsBox game={game} />
      </section>

      <section aria-label="Leaders">
        {leaders.length > 0 && (
          <>
            <h3 className="mb-1 text-xs font-semibold uppercase text-ink-3">
              {leaders[0].scope === 'game' ? 'Game leaders' : 'Season leaders'}
            </h3>
            <ul className="space-y-1">
              {leaders.map((l) => (
                <LeaderRow key={`${l.category}-${l.name}`} leader={l} />
              ))}
            </ul>
          </>
        )}
      </section>

      <section aria-label="Actions" className="flex gap-2 min-[760px]:flex-col">
        {final || live ? (
          <>
            <Link className={actionClass} to={`/game/${game.game_id}`}>
              Game
            </Link>
            <Link className={actionClass} to={`/game/${game.game_id}?tab=boxscore`}>
              Box Score
            </Link>
          </>
        ) : (
          <Link className={actionClass} to={`/game/${game.game_id}?tab=notes`}>
            Preview
          </Link>
        )}
      </section>
    </article>
  );
}
