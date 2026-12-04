import type { InGameInjuries as InGame, InGamePlayer } from '../../api/types';
import { Muted, Section } from './Section';

function TeamList({ team, players }: { team: string; players: InGamePlayer[] }) {
  if (players.length === 0) return null;
  return (
    <div>
      <h4 className="font-medium mb-2">{team}</h4>
      <ul className="space-y-1 text-sm">
        {players.map((p) => (
          <li key={`${p.player}-${p.quarter}-${p.clock}`}>
            <span className="font-medium">{p.player}</span>{' '}
            <span className="text-[var(--text-secondary)]">
              Q{p.quarter} {p.clock}
              {p.returned && ` · returned Q${p.return_quarter} ${p.return_clock}`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function InGameInjuries({ inGame, homeTeam, awayTeam }: { inGame: InGame | null; homeTeam: string; awayTeam: string }) {
  if (!inGame) return null;
  const none = inGame.home.length === 0 && inGame.away.length === 0;
  return (
    <Section title="Injured during the game">
      {none ? (
        <Muted>No in-game injuries in the play-by-play</Muted>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          <TeamList team={awayTeam} players={inGame.away} />
          <TeamList team={homeTeam} players={inGame.home} />
        </div>
      )}
    </Section>
  );
}
