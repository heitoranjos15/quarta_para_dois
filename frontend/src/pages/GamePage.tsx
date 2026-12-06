import { useCallback, useRef, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useGame, useBoxScore } from '../hooks/useGames';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { Tabs, TabPanel } from '../components/ui/Tabs';
import { GameHeader } from '../components/game/GameHeader';
import { SummaryTab } from '../components/game/SummaryTab';
import { PlayByPlayTab } from '../components/pbp/PlayByPlayTab';
import type { DriveSelection } from '../components/pbp/DriveItem';
import { NotesTab } from '../components/notes';
import { BoxScoreTab } from '../components/boxscore/BoxScoreTab';
import { isNotFound } from '../utils/http';
import { TeamStatsTab } from '../components/stats/TeamStatsTab';
import { useGameStats } from '../hooks/useGameStats';
import { useTeamColors } from '../utils/teamColors';
import type { Game, GameDetail } from '../api/types';

const TABS = [
  { id: 'summary', label: 'Summary' },
  { id: 'boxscore', label: 'Box Score' },
  { id: 'pbp', label: 'Play-by-Play' },
  { id: 'teamstats', label: 'Team Stats' },
  { id: 'notes', label: 'Notes' },
];

const formatKickoff = (kickoff: string) => (kickoff ? new Date(kickoff).toLocaleString() : '');

export function GamePage() {
  const params = useParams();
  const gameId = params.gameId || '';

  const { data: game, isLoading: gameLoading } = useGame(gameId);
  const [searchParams] = useSearchParams();
  const requested = searchParams.get('tab');
  const initialTab = TABS.some((t) => t.id === requested) ? (requested as string) : 'summary';
  const [tab, setTab] = useState(initialTab);
  const [selection, setSelection] = useState<DriveSelection | null>(null);
  const nextToken = useRef(0);

  /** Opens a drive in Play-by-Play, from Big Plays or from elsewhere on the page (Notes). */
  const onSelectDrive = (driveId: number) => {
    setTab('pbp');
    nextToken.current += 1;
    setSelection({ driveId, token: nextToken.current });
  };

  /** A selection is consumed once, by the drive that scrolled to it. */
  const onSelectionHandled = useCallback((token: number) => {
    setSelection((current) => (current?.token === token ? null : current));
  }, []);

  const onTabChange = (id: string) => {
    setTab(id);
    if (id !== 'pbp') setSelection(null);
  };

  if (gameLoading) {
    return <div className="p-8 text-center text-[var(--text-secondary)]">Loading game data...</div>;
  }

  if (!game) {
    return <div className="p-8 text-center text-red-500">Game not found</div>;
  }

  return (
    <div className="min-h-screen bg-[var(--bg-primary)]">
      <header className="bg-[var(--bg-secondary)] shadow-sm border-b border-[var(--border-color)]">
        <div className="max-w-7xl mx-auto px-4 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-[var(--text-primary)]">
              {game.away_team} @ {game.home_team}
            </h1>
            <p className="text-[var(--text-secondary)]">{[game.stadium, formatKickoff(game.kickoff)].filter(Boolean).join(' • ')}</p>
          </div>
          <div className="flex items-center gap-4">
            <Link to={`/season/${game.season}/week/${game.week}`} className="btn-ghost text-sm">
              ← Back
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main className="max-w-7xl mx-auto px-4 py-8">
        <div className="space-y-6">
          <GameHeader game={game} />
          <Tabs
            tabs={TABS}
            active={tab}
            onChange={onTabChange}
          >
            <TabPanel id="summary">
              <SummaryTab game={game} />
            </TabPanel>
            <TabPanel id="boxscore">
              <BoxScorePanel game={game} />
            </TabPanel>
            <TabPanel id="pbp">
              <PlayByPlayTab
                game={game}
                selection={selection}
                onSelectDrive={onSelectDrive}
                onSelectionHandled={onSelectionHandled}
              />
            </TabPanel>
            <TabPanel id="teamstats">
              <TeamStatsPanel game={game} />
            </TabPanel>
            <TabPanel id="notes">
              <NotesTab game={game} onSelectDrive={onSelectDrive} />
            </TabPanel>
          </Tabs>
        </div>
      </main>
    </div>
  );
}

function BoxScorePanel({ game }: { game: GameDetail }) {
  const { data: box, isLoading, error } = useBoxScore(game.game_id);
  return <BoxScoreTab box={box} game={game} isLoading={isLoading} error={error} />;
}

function TeamStatsPanel({ game }: { game: Game }) {
  const colors = useTeamColors(game);
  const { data: box, isLoading: boxLoading } = useBoxScore(game.game_id);
  const { data: efficiency, isLoading: effLoading, error: effError } = useGameStats(game.game_id);
  const efficiencyFailed = effError !== null && !isNotFound(effError);

  if (boxLoading || effLoading) {
    return <div className="card p-8 text-center text-[var(--text-secondary)]">Loading team stats...</div>;
  }

  return (
    <TeamStatsTab
      teamStats={box?.team_stats}
      efficiency={efficiency}
      homeTeam={game.home_team}
      awayTeam={game.away_team}
      colors={colors}
      efficiencyFailed={efficiencyFailed}
    />
  );
}
