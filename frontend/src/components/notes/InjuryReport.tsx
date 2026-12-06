import { useState } from 'react';
import type { InGameInjuries, InGamePlayer, InjuryReport as Report, ReportedPlayer } from '../../api/types';
import { Muted, Section } from './Section';

const STATUS_ICON: Record<string, string> = { Out: '●', Doubtful: '◕', Questionable: '◑' };
const STATUS_ORDER = ['Out', 'Doubtful', 'Questionable'];

const moment = (quarter: number, clock: string) => `${quarter >= 5 ? 'OT' : `Q${quarter}`} ${clock}`;

/** "Saivion Cisse" and "S.Cisse" are the same player: same last name and first initial. */
function samePlayer(reported: string, inGame: string): boolean {
  const split = (n: string) => {
    const parts = n.replace(/\./g, '. ').trim().split(/\s+/);
    while (parts.length > 1 && /^(jr|sr|ii|iii|iv|v)\.?$/i.test(parts[parts.length - 1])) parts.pop();
    return { first: (parts[0] ?? '').charAt(0).toLowerCase(), last: (parts[parts.length - 1] ?? '').toLowerCase() };
  };
  const a = split(reported);
  const b = split(inGame);
  return a.last !== '' && a.last === b.last && a.first === b.first;
}

function countLine(players: ReportedPlayer[], practiceOnly: number): string {
  const parts = STATUS_ORDER.map((s) => [players.filter((p) => p.report_status === s).length, s.toLowerCase()] as const);
  parts.push([practiceOnly, 'practice only']);
  return parts
    .filter(([n]) => n > 0)
    .map(([n, label]) => `${n} ${label}`)
    .join(' · ');
}

function PlayerRow({ p, hurt }: { p: ReportedPlayer; hurt: InGamePlayer | undefined }) {
  const icon = STATUS_ICON[p.report_status];
  return (
    <li className="flex flex-wrap gap-x-2">
      <span className="font-medium">{p.name}</span>
      <span className="text-ink-3">{p.position}</span>
      <span className="text-ink-3">{p.injury}</span>
      <span className="inline-flex items-center gap-1">
        {icon && <span aria-hidden>{icon}</span>}
        <span>{p.report_status || p.practice_status}</span>
      </span>
      {hurt && (
        <span className="inline-flex items-center gap-1 text-ink-2">
          <span aria-hidden>✚</span>
          <span>{`hurt in game, ${moment(hurt.quarter, hurt.clock)}`}</span>
        </span>
      )}
    </li>
  );
}

function TeamList({ team, players, hurtInGame }: { team: string; players: ReportedPlayer[]; hurtInGame: InGamePlayer[] }) {
  const [showPractice, setShowPractice] = useState(false);
  const listed = players
    .filter((p) => p.report_status !== '')
    .sort((a, b) => STATUS_ORDER.indexOf(a.report_status) - STATUS_ORDER.indexOf(b.report_status));
  const practiceOnly = players.filter((p) => p.report_status === '');
  // Two report players matching one in-game name is ambiguous: flag neither.
  const hurtFor = (p: ReportedPlayer) => {
    const h = hurtInGame.find((x) => samePlayer(p.name, x.player));
    if (!h || players.filter((q) => samePlayer(q.name, h.player)).length > 1) return undefined;
    return h;
  };
  const rows = showPractice ? [...listed, ...practiceOnly] : listed;

  return (
    <div>
      <h4 className="font-medium">{team}</h4>
      {players.length === 0 ? (
        <Muted>No players listed</Muted>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-3">{countLine(players, practiceOnly.length)}</p>
          <ul className="space-y-1 text-sm">
            {rows.map((p) => (
              <PlayerRow key={`${p.name}-${p.position}`} p={p} hurt={hurtFor(p)} />
            ))}
          </ul>
          {practiceOnly.length > 0 && (
            <button
              type="button"
              aria-expanded={showPractice}
              onClick={() => setShowPractice((v) => !v)}
              className="mt-2 text-sm text-ink-2 underline"
            >
              {showPractice ? 'Hide practice-only players' : `Show ${practiceOnly.length} practice-only players`}
            </button>
          )}
        </>
      )}
    </div>
  );
}

export function InjuryReport({
  report,
  inGame = null,
  homeTeam,
  awayTeam,
}: {
  report: Report;
  inGame?: InGameInjuries | null;
  homeTeam: string;
  awayTeam: string;
}) {
  let body;
  if (report.status === 'available') {
    body = (
      <div className="grid gap-6 md:grid-cols-2">
        <TeamList team={awayTeam} players={report.away} hurtInGame={inGame?.away ?? []} />
        <TeamList team={homeTeam} players={report.home} hurtInGame={inGame?.home ?? []} />
      </div>
    );
  } else if (report.status === 'not_published') {
    body = <Muted>Injury report not published yet</Muted>;
  } else {
    body = <Muted>Not available</Muted>;
  }
  return <Section title="Injury report">{body}</Section>;
}
