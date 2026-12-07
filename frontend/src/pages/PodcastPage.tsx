import { Link, useParams } from 'react-router-dom';
import { useGames } from '../hooks/useGames';
import { usePodcast } from '../hooks/usePodcast';
import { MainTimerBar } from '../components/podcast/MainTimerBar';
import { PodcastCard } from '../components/podcast/PodcastCard';
import { moveGame, visibleGames } from '../components/podcast/podcastState';
import { useTick } from '../components/podcast/useTick';
import { ThemeToggle } from '../components/ui/ThemeToggle';

export function PodcastPage() {
  const params = useParams();
  const season = Number(params.season);
  const week = Number(params.week);
  const { data: games, isLoading: gamesLoading, error } = useGames(season, week);
  const { state, serverNow, act, saveError, lostProgress, restore, dismissLost, isLoading } = usePodcast(season, week);
  useTick(250);

  const list = games && state ? visibleGames(games, state) : [];
  const ids = list.map((g) => g.game_id);
  const checkedCount = state ? Object.values(state.games).filter((g) => g.done).length : 0;

  return (
    <div className="min-h-screen bg-bg">
      <header className="field-header text-white">
        <div className="mx-auto max-w-6xl space-y-4 px-4 py-5 sm:px-8">
          <div className="flex items-center justify-between gap-4">
            <h1 className="font-display text-3xl leading-none">
              Podcast mode · {season} Week {week}
            </h1>
            <div className="flex items-center gap-3">
              <Link
                to={`/season/${season}/week/${week}`}
                className="rounded-md border border-white/40 px-3 py-1.5 text-sm font-semibold hover:bg-white/20"
              >
                Exit podcast mode
              </Link>
              <ThemeToggle onDark />
            </div>
          </div>
          {state && <MainTimerBar state={state} serverNow={serverNow} onAction={act} checkedCount={checkedCount} />}
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-3 px-4 py-6 sm:px-8">
        {saveError && <p className="rounded-md bg-red-500/10 px-3 py-2 text-sm text-red-600">Not saved — try again</p>}
        {lostProgress && (
          <div className="flex items-center gap-3 rounded-md border border-yellow-400 bg-yellow-400/10 px-3 py-2 text-sm text-ink">
            <span>The server lost this week's progress — Restore from this screen?</span>
            <button type="button" className="rounded-md border border-rule px-2 py-1 font-semibold" onClick={restore}>
              Restore
            </button>
            <button type="button" className="rounded-md border border-rule px-2 py-1" onClick={dismissLost}>
              Dismiss
            </button>
          </div>
        )}
        {gamesLoading || isLoading ? (
          <p role="status" className="py-12 text-center text-ink-3">
            Loading…
          </p>
        ) : error || !state ? (
          <p className="py-12 text-center text-ink-2">Couldn't load podcast mode</p>
        ) : list.length === 0 ? (
          <p className="py-12 text-center text-ink-3">No games left for this week</p>
        ) : (
          <ul className="space-y-2">
            {list.map((game, i) => (
              <PodcastCard
                key={game.game_id}
                game={game}
                state={state}
                serverNow={serverNow}
                isFirst={i === 0}
                isLast={i === list.length - 1}
                onAction={act}
                onMove={(dir) => act({ type: 'reorder', order: moveGame(ids, game.game_id, dir) })}
              />
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
