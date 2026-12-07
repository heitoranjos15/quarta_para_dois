import type { PodcastAction, PodcastState } from '../../api/types';
import { elapsedMs, formatDuration } from './podcastState';

const btn = 'rounded-md border border-white/40 px-3 py-1.5 text-sm font-semibold hover:bg-white/20';

export function MainTimerBar({
  state,
  serverNow,
  onAction,
  checkedCount,
}: {
  state: PodcastState;
  serverNow: () => number;
  onAction: (a: PodcastAction) => void;
  checkedCount: number;
}) {
  const running = state.main.started_at !== null;
  const reset = () => {
    const games = checkedCount === 1 ? '1 checked game' : `${checkedCount} checked games`;
    if (window.confirm(`Reset for the next episode? ${games} will be removed.`)) onAction({ type: 'reset' });
  };
  const clear = () => {
    if (window.confirm('Clear everything for this week?')) onAction({ type: 'clear' });
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      <span data-testid="main-timer" className="font-mono text-4xl tabular-nums">
        {formatDuration(elapsedMs(state.main, serverNow()))}
      </span>
      {running ? (
        <button type="button" className={btn} aria-label="Pause main timer" onClick={() => onAction({ type: 'main_pause' })}>
          ❚❚
        </button>
      ) : (
        <button type="button" className={btn} aria-label="Start main timer" onClick={() => onAction({ type: 'main_play' })}>
          ▶
        </button>
      )}
      <button type="button" className={btn} onClick={reset}>
        Reset
      </button>
      <button type="button" className={btn} onClick={clear}>
        Clear week
      </button>
    </div>
  );
}
