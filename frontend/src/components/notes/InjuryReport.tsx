import type { InjuryReport as Report, ReportedPlayer } from '../../api/types';
import { Muted, Section } from './Section';

function TeamList({ team, players }: { team: string; players: ReportedPlayer[] }) {
  return (
    <div>
      <h4 className="font-medium mb-2">{team}</h4>
      {players.length === 0 ? (
        <Muted>No players listed</Muted>
      ) : (
        <ul className="space-y-1 text-sm">
          {players.map((p) => (
            <li key={`${p.name}-${p.position}`} className="flex flex-wrap gap-x-2">
              <span className="font-medium">{p.name}</span>
              <span className="text-[var(--text-secondary)]">{p.position}</span>
              <span className="text-[var(--text-secondary)]">{p.injury}</span>
              <span>{p.report_status || p.practice_status}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function InjuryReport({ report, homeTeam, awayTeam }: { report: Report; homeTeam: string; awayTeam: string }) {
  let body;
  if (report.status === 'available') {
    body = (
      <div className="grid gap-6 md:grid-cols-2">
        <TeamList team={awayTeam} players={report.away} />
        <TeamList team={homeTeam} players={report.home} />
      </div>
    );
  } else if (report.status === 'not_published') {
    body = <Muted>Injury report not published yet</Muted>;
  } else {
    body = <Muted>Not available</Muted>;
  }
  return <Section title="Injury report">{body}</Section>;
}
