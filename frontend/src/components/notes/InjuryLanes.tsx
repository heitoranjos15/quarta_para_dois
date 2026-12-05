import type { InGameInjuries, InGamePlayer } from '../../api/types';
import { REG_SECONDS, elapsedFromClock, gameLengthSeconds } from '../../utils/gameClock';
import type { InjuryTag } from '../pbp/driveInjuries';
import { Muted, Section } from './Section';

const moment = (quarter: number, clock: string) => `${quarter >= 5 ? 'OT' : `Q${quarter}`} ${clock}`;

interface LaneProps {
  team: string;
  players: InGamePlayer[];
  length: number;
  driveOf: (player: string, team: string, at: string) => number | undefined;
  onSelectDrive: (driveId: number) => void;
}

function Lane({ team, players, length, driveOf, onSelectDrive }: LaneProps) {
  if (players.length === 0) return null;
  const pct = (elapsed: number) => `${Math.min(100, Math.max(0, (elapsed / length) * 100))}%`;
  return (
    <div>
      <h4 className="mb-1 font-medium">{team}</h4>
      <div className="relative mx-3 h-8">
        <div className="absolute left-0 right-0 top-1/2 h-px bg-[var(--rule)]" />
        {players.map((p) => {
          const at = moment(p.quarter, p.clock);
          const start = elapsedFromClock(p.quarter, p.clock);
          const driveId = driveOf(p.player, team, at);
          const label = `${p.player}, ${at}${p.returned ? `, returned ${moment(p.return_quarter, p.return_clock)}` : ''}`;
          const dot = 'absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--ink)]';
          return (
            <span key={`${p.player}-${at}`}>
              {p.returned && (
                <span
                  data-testid="return-line"
                  data-player={p.player}
                  className="absolute top-1/2 h-0.5 bg-[var(--ink-3)]"
                  style={{ left: pct(start), width: `${((elapsedFromClock(p.return_quarter, p.return_clock) - start) / length) * 100}%` }}
                />
              )}
              {driveId !== undefined ? (
                <button
                  type="button"
                  data-testid="injury-dot"
                  aria-label={`${label}, open drive`}
                  title={label}
                  onClick={() => onSelectDrive(driveId)}
                  className={`${dot} cursor-pointer`}
                  style={{ left: pct(start) }}
                />
              ) : (
                <span data-testid="injury-dot" role="img" aria-label={label} title={label} className={dot} style={{ left: pct(start) }} />
              )}
            </span>
          );
        })}
      </div>
      <ul className="mt-1 space-y-0.5 text-sm text-ink-2">
        {players.map((p) => (
          <li key={`${p.player}-${p.quarter}-${p.clock}`}>
            <span className="font-medium text-ink">{p.player}</span>{' '}
            {moment(p.quarter, p.clock)}
            {p.returned ? ` · returned ${moment(p.return_quarter, p.return_clock)}` : ' · did not return'}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function InjuryLanes({
  inGame,
  tags,
  homeTeam,
  awayTeam,
  hasOT,
  onSelectDrive,
}: {
  inGame: InGameInjuries | null;
  tags: Map<number, InjuryTag[]>;
  homeTeam: string;
  awayTeam: string;
  hasOT: boolean;
  onSelectDrive: (driveId: number) => void;
}) {
  if (!inGame) return null;
  const all = [...inGame.home, ...inGame.away];
  if (all.length === 0) {
    return (
      <Section title="Injured during the game">
        <Muted>No in-game injuries in the play-by-play</Muted>
      </Section>
    );
  }
  const showOT = hasOT || all.some((p) => p.quarter >= 5 || p.return_quarter >= 5);
  const length = gameLengthSeconds(showOT);
  const driveOf = (player: string, team: string, at: string) => {
    for (const [id, list] of tags) {
      if (list.some((t) => t.player === player && t.team === team && t.at === at)) return id;
    }
    return undefined;
  };
  const ticks = [
    ...[1, 2, 3, 4].map((q) => ({ label: `Q${q}`, start: (q - 1) * 900 })),
    ...(showOT ? [{ label: 'OT', start: REG_SECONDS }] : []),
  ];
  return (
    <Section title="Injured during the game">
      <div className="space-y-4">
        <div className="relative mx-3 h-4 text-xs text-ink-3" aria-hidden>
          {ticks.map((t) => (
            <span key={t.label} className="absolute whitespace-nowrap" style={{ left: `${(t.start / length) * 100}%` }}>
              {t.label}
            </span>
          ))}
        </div>
        <Lane team={awayTeam} players={inGame.away} length={length} driveOf={driveOf} onSelectDrive={onSelectDrive} />
        <Lane team={homeTeam} players={inGame.home} length={length} driveOf={driveOf} onSelectDrive={onSelectDrive} />
      </div>
    </Section>
  );
}
