import type { Game } from '../../api/types';
import { useBoxScore } from '../../hooks/useGames';
import { useTeamColors } from '../../utils/teamColors';
import { PairedBars, summaryPairs } from '../stats/PairedBars';
import { TeamSwatch } from '../ui/TeamSwatch';
import { Leaders } from './Leaders';

export function SummaryTab({ game }: { game: Game }) {
  const colors = useTeamColors(game);
  const { data: box, isLoading } = useBoxScore(game.game_id);
  const pairs = box ? summaryPairs(box.team_stats) : [];

  return (
    <div className="space-y-8">
      <section aria-label="Team stats">
        {isLoading ? (
          <p className="text-ink-2">Loading team stats...</p>
        ) : pairs.length === 0 ? (
          <p className="text-ink-2">{game.status === 'scheduled' ? 'Team stats available after kickoff' : 'Not available'}</p>
        ) : (
          <>
            <div className="mb-3 flex justify-between text-sm font-semibold text-ink">
              <span className="flex items-center gap-2">
                <TeamSwatch color={colors.away} hatched size={12} label={game.away_team} />
                {game.away_team}
              </span>
              <span className="flex items-center gap-2">
                {game.home_team}
                <TeamSwatch color={colors.home} hatched={false} size={12} label={game.home_team} />
              </span>
            </div>
            <PairedBars pairs={pairs} colors={colors} homeTeam={game.home_team} awayTeam={game.away_team} />
          </>
        )}
      </section>
      {game.leaders && <Leaders leaders={game.leaders} />}
    </div>
  );
}
