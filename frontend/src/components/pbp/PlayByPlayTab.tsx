import { useMemo, useState } from 'react';
import type { Game } from '../../api/types';
import { useDrives } from '../../hooks/useDrives';
import { useGameInjuries } from '../../hooks/useGames';
import { usePlays } from '../../hooks/usePlays';
import { isNotFound } from '../../utils/http';
import { useTeamColors } from '../../utils/teamColors';
import { TeamSwatch } from '../ui/TeamSwatch';
import { BigPlaysChart } from './BigPlaysChart';
import { bigPlays, playsPublished } from './bigPlays';
import { injuriesByDrive } from './driveInjuries';
import { DriveList } from './DriveList';
import type { DriveSelection } from './DriveItem';

type View = 'drives' | 'bigplays';

const VIEWS: { id: View; label: string }[] = [
  { id: 'drives', label: 'Drives' },
  { id: 'bigplays', label: 'Big Plays' },
];

interface PlayByPlayTabProps {
  game: Game;
  selection: DriveSelection | null;
  onSelectDrive: (driveId: number) => void;
  onSelectionHandled?: (token: number) => void;
}

const Message = ({ children }: { children: string }) => (
  <div className="card p-8 text-center text-ink-3">{children}</div>
);

export function PlayByPlayTab({ game, selection, onSelectDrive, onSelectionHandled }: PlayByPlayTabProps) {
  const [view, setView] = useState<View>('drives');
  const colors = useTeamColors(game);
  const drives = useDrives(game.game_id);
  const plays = usePlays(game.game_id);
  const injuries = useGameInjuries(game.game_id);

  const allPlays = useMemo(() => plays.data ?? [], [plays.data]);
  const big = useMemo(() => bigPlays(allPlays, game.home_team), [allPlays, game.home_team]);
  const bigPlayDrives = useMemo(() => new Set(big.map((p) => p.driveId)), [big]);
  const inGame = injuries.data?.in_game ?? null;
  const injuryTags = useMemo(
    () =>
      injuriesByDrive(
        Object.values(drives.data?.quarters ?? {}).flatMap((q) => q.drives),
        allPlays,
        inGame,
        { home: game.home_team, away: game.away_team },
      ),
    [drives.data, allPlays, inGame, game.home_team, game.away_team],
  );

  const selectFromChart = (driveId: number) => {
    setView('drives');
    onSelectDrive(driveId);
  };

  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-md border border-rule p-0.5">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={view === v.id}
            onClick={() => setView(v.id)}
            className={`px-3 py-1 rounded text-sm font-medium ${view === v.id ? 'bg-surface-2 text-ink' : 'text-ink-3 hover:text-ink-2'}`}
          >
            {v.label}
          </button>
        ))}
      </div>

      {view === 'drives' ? (
        drives.isLoading ? (
          <Message>Loading drives...</Message>
        ) : !drives.data ? (
          <Message>No drive data available</Message>
        ) : (
          <DriveList
            data={drives.data}
            homeTeam={game.home_team}
            awayTeam={game.away_team}
            gameScore={{ home: game.home_score, away: game.away_score }}
            bigPlayDrives={bigPlayDrives}
            injuries={injuryTags}
            selection={selection}
            onSelectionHandled={onSelectionHandled}
          />
        )
      ) : plays.isLoading ? (
        <Message>Loading plays...</Message>
      ) : plays.error && !isNotFound(plays.error) ? (
        <Message>Not available</Message>
      ) : !playsPublished(allPlays) ? (
        <Message>Available after the game</Message>
      ) : (
        <div className="space-y-2">
          <div className="overflow-x-auto">
            <BigPlaysChart
              plays={big}
              hasOT={allPlays.some((p) => p.quarter >= 5)}
              colors={colors}
              homeTeam={game.home_team}
              awayTeam={game.away_team}
              onSelect={selectFromChart}
            />
          </div>
          <div className="flex flex-wrap gap-4 text-sm text-ink-2">
            <span className="inline-flex items-center gap-1.5">
              <TeamSwatch color={colors.away} hatched label={game.away_team} />
              {`${game.away_team} hatched, attacks ↓`}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <TeamSwatch color={colors.home} hatched={false} label={game.home_team} />
              {`${game.home_team} solid, attacks ↑`}
            </span>
            <span>○ start · ● end</span>
          </div>
        </div>
      )}
    </div>
  );
}
