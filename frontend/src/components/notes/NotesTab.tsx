import { useMemo } from 'react';
import type { GameDetail } from '../../api/types';
import { useDrives } from '../../hooks/useDrives';
import { useGameInjuries, useGameWeather } from '../../hooks/useGames';
import { usePlays } from '../../hooks/usePlays';
import { injuriesByDrive } from '../pbp/driveInjuries';
import { InjuryLanes } from './InjuryLanes';
import { InjuryReport } from './InjuryReport';
import { LineMovement } from './LineMovement';
import { NotesStrip } from './NotesStrip';
import { Officials } from './Officials';
import { Muted, Section } from './Section';
import { Venue } from './Venue';
import { WeatherSection } from './WeatherSection';

const Loading = ({ title }: { title: string }) => (
  <Section title={title}>
    <Muted>Loading...</Muted>
  </Section>
);

const Unavailable = ({ title }: { title: string }) => (
  <Section title={title}>
    <Muted>Not available</Muted>
  </Section>
);

export function NotesTab({ game, onSelectDrive }: { game: GameDetail; onSelectDrive: (driveId: number) => void }) {
  const injuries = useGameInjuries(game.game_id);
  const weather = useGameWeather(game.game_id);
  const drives = useDrives(game.game_id);
  const plays = usePlays(game.game_id);

  const inGame = injuries.data?.in_game ?? null;
  const tags = useMemo(
    () =>
      injuriesByDrive(
        Object.values(drives.data?.quarters ?? {}).flatMap((q) => q.drives),
        plays.data ?? [],
        inGame,
        { home: game.home_team, away: game.away_team },
      ),
    [drives.data, plays.data, inGame, game.home_team, game.away_team],
  );
  const hasOT = (game.linescore?.home.length ?? 0) > 4;
  const finalTotal =
    game.status === 'final' && game.home_score !== null && game.away_score !== null ? game.home_score + game.away_score : null;

  return (
    <div className="space-y-6">
      <NotesStrip game={game} weather={weather.data ?? null} weatherLoading={weather.isLoading} />
      <LineMovement odds={game.odds} homeTeam={game.home_team} awayTeam={game.away_team} finalTotal={finalTotal} />
      {injuries.isLoading ? (
        <Loading title="Injury report" />
      ) : injuries.data ? (
        <>
          <InjuryReport report={injuries.data.report} inGame={inGame} homeTeam={game.home_team} awayTeam={game.away_team} />
          <InjuryLanes
            inGame={inGame}
            tags={tags}
            homeTeam={game.home_team}
            awayTeam={game.away_team}
            hasOT={hasOT}
            onSelectDrive={onSelectDrive}
          />
        </>
      ) : (
        <Unavailable title="Injury report" />
      )}
      {weather.isLoading ? (
        <Loading title="Weather" />
      ) : weather.data ? (
        <WeatherSection weather={weather.data} />
      ) : (
        <Unavailable title="Weather" />
      )}
      <Venue game={game} />
      <Officials officials={game.officials} />
    </div>
  );
}
