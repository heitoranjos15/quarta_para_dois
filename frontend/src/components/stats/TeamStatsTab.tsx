import type { BoxTeamStat, TeamComparisonStats } from '../../api/types';
import { epaColor, formatSignedEPA } from '../../utils/epa';
import { TeamSwatch } from '../ui/TeamSwatch';

interface TeamStatsTabProps {
  teamStats: BoxTeamStat[] | undefined;
  efficiency: TeamComparisonStats | undefined;
  homeTeam: string;
  awayTeam: string;
  colors: { home: string; away: string };
  /** The request failed for a reason other than "not published yet". */
  efficiencyFailed?: boolean;
}

interface Group {
  header: string;
  headerName: string;
  children: string[];
}

const GROUPS: Group[] = [
  { header: '1st Downs', headerName: 'firstDowns', children: ['firstDownsPassing', 'firstDownsRushing', 'firstDownsPenalty', 'thirdDownEff', 'fourthDownEff'] },
  { header: 'Total Yards', headerName: 'totalYards', children: ['totalOffensivePlays', 'yardsPerPlay', 'totalDrives'] },
  { header: 'Passing', headerName: 'netPassingYards', children: ['completionAttempts', 'yardsPerPass', 'interceptions', 'sacksYardsLost'] },
  { header: 'Rushing', headerName: 'rushingYards', children: ['rushingAttempts', 'yardsPerRushAttempt'] },
  { header: 'Red Zone (made-att)', headerName: 'redZoneAttempts', children: [] },
  { header: 'Penalties', headerName: 'totalPenaltiesYards', children: [] },
  { header: 'Turnovers', headerName: 'turnovers', children: ['fumblesLost', 'interceptions'] },
  { header: 'Possession', headerName: 'possessionTime', children: [] },
];

interface Row {
  key: string;
  label: string;
  away: string;
  home: string;
  child: boolean;
}

const present = (v: string | undefined): v is string => v !== undefined && v.trim() !== '';

/** `interceptions` appears twice in ESPN's list: the first is Passing's, the second Turnovers'. */
function buildRows(stats: BoxTeamStat[]): Row[] {
  const rows: Row[] = [];
  GROUPS.forEach((group, g) => {
    const head = stats.find((s) => s.name === group.headerName);
    if (!head || !present(head.away) || !present(head.home)) return;
    rows.push({ key: `${g}-head`, label: group.header, away: head.away, home: head.home, child: false });
    // Turnovers is the last group using a repeated name, so it takes the later occurrence.
    const occurrence = group.headerName === 'turnovers' ? 1 : 0;
    for (const name of group.children) {
      const matches = stats.filter((s) => s.name === name);
      const stat = name === 'interceptions' ? matches[occurrence] : matches[0];
      if (!stat || !present(stat.away) || !present(stat.home)) continue;
      rows.push({ key: `${g}-${name}`, label: stat.label, away: stat.away, home: stat.home, child: true });
    }
  });
  return rows;
}

function Heading({ colors, homeTeam, awayTeam }: Pick<TeamStatsTabProps, 'colors' | 'homeTeam' | 'awayTeam'>) {
  return (
    <thead>
      <tr className="border-b border-rule text-sm text-ink">
        <th scope="col" className="py-2 text-left font-normal">
          <span className="sr-only">Stat</span>
        </th>
        <th scope="col" className="py-2 pl-3 text-right font-semibold">
          <span className="inline-flex items-center gap-2">
            <TeamSwatch color={colors.away} hatched size={12} label={awayTeam} />
            {awayTeam}
          </span>
        </th>
        <th scope="col" className="py-2 pl-3 text-right font-semibold">
          <span className="inline-flex items-center gap-2">
            <TeamSwatch color={colors.home} hatched={false} size={12} label={homeTeam} />
            {homeTeam}
          </span>
        </th>
      </tr>
    </thead>
  );
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

function EfficiencyRows({ away, home }: { away: TeamComparisonStats['away_offense']; home: TeamComparisonStats['home_offense'] }) {
  const rows: { label: string; note?: string; away: string; home: string; awayClass?: string; homeClass?: string }[] = [
    { label: 'EPA/play', away: formatSignedEPA(away.epa_per_play, 2), home: formatSignedEPA(home.epa_per_play, 2), awayClass: epaColor(away.epa_per_play), homeClass: epaColor(home.epa_per_play) },
    { label: 'Success rate', away: pct(away.success_rate), home: pct(home.success_rate) },
    { label: 'Pass EPA', away: formatSignedEPA(away.pass_epa, 1), home: formatSignedEPA(home.pass_epa, 1), awayClass: epaColor(away.pass_epa), homeClass: epaColor(home.pass_epa) },
    { label: 'Rush EPA', away: formatSignedEPA(away.rush_epa, 1), home: formatSignedEPA(home.rush_epa, 1), awayClass: epaColor(away.rush_epa), homeClass: epaColor(home.rush_epa) },
    { label: 'Explosive plays', note: '20+ pass, 10+ run', away: String(away.explosive_plays), home: String(home.explosive_plays) },
    { label: 'Red zone', away: `${away.red_zone_tds} of ${away.red_zone_trips}`, home: `${home.red_zone_tds} of ${home.red_zone_trips}` },
  ];
  return (
    <tbody>
      {rows.map((r) => (
        <tr key={r.label} className="border-b border-rule">
          <th scope="row" className="py-2 text-left font-normal text-ink">
            {r.label}
            {r.note && <span className="block text-xs text-ink-2">{r.note}</span>}
          </th>
          <td className={`py-2 pl-3 text-right tabular-nums ${r.awayClass ?? 'text-ink'}`}>{r.away}</td>
          <td className={`py-2 pl-3 text-right tabular-nums ${r.homeClass ?? 'text-ink'}`}>{r.home}</td>
        </tr>
      ))}
    </tbody>
  );
}

export function TeamStatsTab({ teamStats, efficiency, homeTeam, awayTeam, colors, efficiencyFailed }: TeamStatsTabProps) {
  const rows = teamStats ? buildRows(teamStats) : [];
  const heading = { colors, homeTeam, awayTeam };

  return (
    <div className="space-y-8">
      <section aria-label="Full team stats">
        <h2 className="mb-3 text-lg font-semibold text-ink">Full team stats</h2>
        {rows.length === 0 ? (
          <p className="text-ink-2">Not available</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[20rem] text-sm">
              <Heading {...heading} />
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className="border-b border-rule">
                    <th
                      scope="row"
                      className={r.child ? 'py-2 pl-4 text-left font-normal text-ink-2' : 'py-2 text-left font-semibold text-ink'}
                    >
                      {r.label}
                    </th>
                    <td className={`py-2 pl-3 text-right tabular-nums ${r.child ? 'text-ink-2' : 'font-semibold text-ink'}`}>{r.away}</td>
                    <td className={`py-2 pl-3 text-right tabular-nums ${r.child ? 'text-ink-2' : 'font-semibold text-ink'}`}>{r.home}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section aria-label="Efficiency">
        <h2 className="mb-3 text-lg font-semibold text-ink">Efficiency</h2>
        {efficiency ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[20rem] text-sm">
              <Heading {...heading} />
              <EfficiencyRows away={efficiency.away_offense} home={efficiency.home_offense} />
            </table>
          </div>
        ) : (
          <p className="text-ink-2">{efficiencyFailed ? 'Not available' : 'Available after the game'}</p>
        )}
      </section>
    </div>
  );
}
