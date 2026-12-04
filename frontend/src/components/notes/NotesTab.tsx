import type { GameDetail } from '../../api/types';
import { useGameInjuries, useGameWeather } from '../../hooks/useGames';
import { InGameInjuries } from './InGameInjuries';
import { InjuryReport } from './InjuryReport';
import { OddsSection } from './OddsSection';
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

export function NotesTab({ game }: { game: GameDetail }) {
  const injuries = useGameInjuries(game.game_id);
  const weather = useGameWeather(game.game_id);

  return (
    <div className="space-y-6">
      {injuries.isLoading ? (
        <Loading title="Injury report" />
      ) : injuries.data ? (
        <>
          <InjuryReport report={injuries.data.report} homeTeam={game.home_team} awayTeam={game.away_team} />
          <InGameInjuries inGame={injuries.data.in_game} homeTeam={game.home_team} awayTeam={game.away_team} />
        </>
      ) : (
        <Unavailable title="Injury report" />
      )}
      <Officials officials={game.officials} />
      <Venue game={game} roofPending={weather.data?.roof_pending ?? false} />
      {weather.isLoading ? (
        <Loading title="Weather" />
      ) : weather.data ? (
        <WeatherSection weather={weather.data} />
      ) : (
        <Unavailable title="Weather" />
      )}
      <OddsSection odds={game.odds} homeTeam={game.home_team} awayTeam={game.away_team} />
    </div>
  );
}
