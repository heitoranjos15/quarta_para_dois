import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useGame, useBoxScore } from '../hooks/useGames';
import { useDrives } from '../hooks/useDrives';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { Tabs, TabPanel } from '../components/ui/Tabs';
import { GameHeader } from '../components/game/GameHeader';
import { SummaryTab } from '../components/game/SummaryTab';
import { DriveList } from '../components/pbp/DriveList';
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
            defaultTab={initialTab}
          >
            <TabPanel id="summary">
              <SummaryTab game={game} />
            </TabPanel>
            <TabPanel id="boxscore">
              <BoxScorePanel game={game} />
            </TabPanel>
            <TabPanel id="pbp">
              <DriveByPlayWrapper gameId={gameId} homeTeam={game.home_team} awayTeam={game.away_team} />
            </TabPanel>
            <TabPanel id="teamstats">
              <TeamStatsPanel game={game} />
            </TabPanel>
            <TabPanel id="notes">
              <NotesTab game={game} />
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

function DriveByPlayWrapper({ gameId, homeTeam, awayTeam }: { gameId: string; homeTeam: string; awayTeam: string }) {
  const { data: drives, isLoading } = useDrives(gameId);

  if (isLoading) {
    return <div className="card p-8 text-center text-[var(--text-secondary)]">Loading drives...</div>;
  }

  if (!drives) {
    return <div className="card p-8 text-center text-[var(--text-secondary)]">No drive data available</div>;
  }

  return <DriveList data={drives} homeTeam={homeTeam} awayTeam={awayTeam} />;
}
