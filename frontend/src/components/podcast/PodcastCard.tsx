import { clsx } from 'clsx';
import { Link } from 'react-router-dom';
import type { Game, PodcastAction, PodcastState } from '../../api/types';
import { TeamSwatch } from '../ui/TeamSwatch';
import { useTeamColors } from '../../utils/teamColors';
import { statusText } from '../../utils/gameStatus';
import { elapsedMs, formatDuration } from './podcastState';

const idle = 'text-ink hover:bg-surface-2';
const base =
  'inline-flex h-9 min-w-9 items-center justify-center rounded-md border border-rule px-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-30';

export function PodcastCard({
  game,
  state,
  serverNow,
  isFirst,
  isLast,
  onAction,
  onMove,
}: {
  game: Game;
  state: PodcastState;
  serverNow: () => number;
  isFirst: boolean;
  isLast: boolean;
  onAction: (a: PodcastAction) => void;
  onMove: (dir: -1 | 1) => void;
}) {
  const colors = useTeamColors(game);
  const id = game.game_id;
  const g = state.games[id];
  const running = state.running === id;
  const done = g?.done ?? false;
  const name = `${game.away_team} @ ${game.home_team}`;
  const score =
    game.away_score !== null && game.home_score !== null ? `${game.away_score}–${game.home_score}` : '';

  return (
    <li
      className={clsx(
        'flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3',
        running ? 'border-yellow-400 bg-yellow-400/10 ring-2 ring-yellow-400' : 'border-rule bg-surface',
        done && !running && 'opacity-50',
      )}
    >
      <span className="w-5 text-center text-lg font-bold text-ink" aria-hidden>
        {done ? '✓' : running ? '●' : ''}
      </span>
      <div className="flex min-w-[9rem] flex-1 items-center gap-2">
        <TeamSwatch color={colors.away} hatched size={12} label={game.away_team} />
        <span data-testid="matchup" className="font-bold text-ink">
          {name}
        </span>
        <TeamSwatch color={colors.home} hatched={false} size={12} label={game.home_team} />
      </div>
      <span className="w-32 text-sm text-ink-2">
        {statusText(game)} {score}
      </span>
      <span className="w-20 text-right font-mono text-xl tabular-nums text-ink">
        {formatDuration(g ? elapsedMs(g, serverNow()) : 0)}
      </span>
      <div className="flex gap-1">
        <Link
          to={`/game/${id}`}
          target="_blank"
          rel="noopener noreferrer"
          className={clsx(base, idle)}
          aria-label={`Details for ${name}`}
          title="Game details (new tab)"
        >
          Details ↗
        </Link>
        {running ? (
          <button type="button" className={clsx(base, idle)} aria-label={`Pause ${name}`} onClick={() => onAction({ type: 'game_pause', game_id: id })}>
            ❚❚
          </button>
        ) : (
          <button type="button" className={clsx(base, idle)} aria-label={`Play ${name}`} onClick={() => onAction({ type: 'game_play', game_id: id })}>
            ▶
          </button>
        )}
        <button
          type="button"
          className={clsx(base, done ? 'border-ink bg-ink text-bg' : idle)}
          aria-label={done ? `Unmark ${name}` : `Mark ${name} talked about`}
          aria-pressed={done}
          onClick={() => onAction({ type: 'toggle_done', game_id: id })}
        >
          ✓
        </button>
        <button type="button" className={clsx(base, idle)} aria-label={`Move ${name} up`} disabled={isFirst} onClick={() => onMove(-1)}>
          ▲
        </button>
        <button type="button" className={clsx(base, idle)} aria-label={`Move ${name} down`} disabled={isLast} onClick={() => onMove(1)}>
          ▼
        </button>
      </div>
    </li>
  );
}
