import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TeamStatsTab } from './TeamStatsTab';
import type { BoxTeamStat, TeamComparisonStats, TeamUnitStats } from '../../api/types';

const stat = (name: string, label: string, away: string, home: string): BoxTeamStat => ({ name, label, away, home });

// DAL (away) @ GB (home): ESPN's real labels and values (backend/internal/espn/testdata/summary_final_401873007.json).
const TEAM_STATS: BoxTeamStat[] = [
  stat('firstDowns', '1st Downs', '24', '20'),
  stat('firstDownsPassing', 'Passing 1st downs', '16', '13'),
  stat('firstDownsRushing', 'Rushing 1st downs', '4', '4'),
  stat('firstDownsPenalty', '1st downs from penalties', '4', '3'),
  stat('thirdDownEff', '3rd down efficiency', '5-13', '11-18'),
  stat('fourthDownEff', '4th down efficiency', '2-4', '1-1'),
  stat('totalOffensivePlays', 'Total Plays', '70', '70'),
  stat('totalYards', 'Total Yards', '303', '318'),
  stat('yardsPerPlay', 'Yards per Play', '4.3', '4.5'),
  stat('totalDrives', 'Total Drives', '10', '10'),
  stat('netPassingYards', 'Passing', '255', '261'),
  stat('completionAttempts', 'Comp/Att', '34/54', '23/41'),
  stat('yardsPerPass', 'Yards per pass', '4.6', '5.9'),
  stat('interceptions', 'Interceptions thrown', '2', '1'),
  stat('sacksYardsLost', 'Sacks-Yards Lost', '1-3', '3-15'),
  stat('rushingYards', 'Rushing', '48', '57'),
  stat('rushingAttempts', 'Rushing Attempts', '15', '26'),
  stat('yardsPerRushAttempt', 'Yards per rush', '3.2', '2.2'),
  stat('redZoneAttempts', 'Red Zone (Made-Att)', '2-4', '2-4'),
  stat('totalPenaltiesYards', 'Penalties', '11-108', '11-96'),
  stat('turnovers', 'Turnovers', '2', '1'),
  stat('fumblesLost', 'Fumbles lost', '0', '0'),
  stat('interceptions', 'Interceptions thrown', '2', '1'),
  stat('defensiveTouchdowns', 'Defensive / Special Teams TDs', '0', '0'),
  stat('possessionTime', 'Possession', '29:09', '30:51'),
];

const unit = (o: Partial<TeamUnitStats>): TeamUnitStats => ({
  plays: 60, epa_per_play: 0, success_rate: 0, pass_rate: 0, rush_epa: 0, pass_epa: 0,
  red_zone_trips: 0, red_zone_tds: 0, red_zone_pct: 0, third_down_pct: 0, fourth_down_pct: 0,
  time_of_possession: '', time_of_possession_seconds: 0, explosive_plays: 0, turnovers: 0, ...o,
});

const base = unit({});
const EFFICIENCY: TeamComparisonStats = {
  home_team: 'GB', away_team: 'DAL',
  away_offense: unit({ epa_per_play: -0.098, success_rate: 0.4507, pass_epa: -6.92, rush_epa: -0.06, explosive_plays: 1, red_zone_trips: 4, red_zone_tds: 2 }),
  home_offense: unit({ epa_per_play: 0.02, success_rate: 0.3824, pass_epa: 3.25, rush_epa: -1.89, explosive_plays: 6, red_zone_trips: 4, red_zone_tds: 2 }),
  away_defense: base, home_defense: base,
};

const COLORS = { home: '#204e32', away: '#002a5c' };
const renderTab = (over: Partial<Parameters<typeof TeamStatsTab>[0]> = {}) =>
  render(<TeamStatsTab teamStats={TEAM_STATS} efficiency={EFFICIENCY} homeTeam="GB" awayTeam="DAL" colors={COLORS} {...over} />);

const texts = (row: HTMLElement) => Array.from(row.querySelectorAll('th,td')).map((c) => c.textContent);
const rowOf = (text: string) => screen.getByText(text).closest('tr') as HTMLElement;

describe('TeamStatsTab', () => {
  it('renders the 1st Downs header row with away then home', () => {
    renderTab();
    expect(texts(rowOf('1st Downs'))).toEqual(['1st Downs', '24', '20']);
  });

  it('renders Passing once, as a header, with indented children that do not repeat it', () => {
    renderTab();
    expect(screen.getAllByText('Passing')).toHaveLength(1);
    expect(screen.getByText('1st downs from penalties')).toBeTruthy();
    expect(screen.getByText('Passing 1st downs')).toBeTruthy();
    expect(within(rowOf('Passing')).getByText('Passing').className).toMatch(/font-semibold/);
    const child = rowOf('Comp/Att');
    expect(texts(child)).toEqual(['Comp/Att', '34/54', '23/41']);
    expect(within(child).getByText('Comp/Att').className).toMatch(/pl-/);
  });

  it('uses the first interceptions under Passing and the second under Turnovers', () => {
    const distinct = TEAM_STATS.map((s, i) => (s.name === 'interceptions' && i > 15 ? stat('interceptions', s.label, '77', '88') : s));
    renderTab({ teamStats: distinct });
    const rows = screen.getAllByText('Interceptions thrown').map((e) => e.closest('tr') as HTMLElement);
    expect(rows).toHaveLength(2);
    expect(texts(rows[0])).toEqual(['Interceptions thrown', '2', '1']);
    expect(texts(rows[1])).toEqual(['Interceptions thrown', '77', '88']);
  });

  it('omits defensiveTouchdowns and uses fixed header labels', () => {
    renderTab();
    expect(screen.queryByText('Defensive TDs')).toBeNull();
    for (const h of ['Total Yards', 'Rushing', 'Red Zone (made-att)', 'Penalties', 'Turnovers', 'Possession']) {
      expect(screen.getAllByText(h).length).toBeGreaterThan(0);
    }
  });

  it('omits a group whose header stat is missing and never renders empty cells', () => {
    renderTab({ teamStats: TEAM_STATS.filter((s) => s.name !== 'netPassingYards' && s.name !== 'yardsPerRushAttempt') });
    expect(screen.queryByText('Comp/Att')).toBeNull();
    expect(screen.queryByText('Yards per rush')).toBeNull();
    expect(screen.getByText('Rushing Attempts')).toBeTruthy();
  });

  it('shows signed EPA with a real minus sign', () => {
    renderTab();
    const row = rowOf('EPA/play');
    expect(within(row).getByText('−0.10')).toBeTruthy();
    expect(within(row).getByText('+0.02')).toBeTruthy();
    expect(within(rowOf('Pass EPA')).getByText('−6.9')).toBeTruthy();
    expect(within(rowOf('Pass EPA')).getByText('+3.3')).toBeTruthy();
  });

  it('shows success rate, explosive plays with note, and red zone', () => {
    renderTab();
    expect(within(rowOf('Success rate')).getByText('45%')).toBeTruthy();
    expect(within(rowOf('Success rate')).getByText('38%')).toBeTruthy();
    expect(screen.getByText('20+ pass, 10+ run')).toBeTruthy();
    expect(within(rowOf('Explosive plays')).getByText('6')).toBeTruthy();
    expect(within(rowOf('Red zone')).getAllByText('2 of 4')).toHaveLength(2);
  });

  it('says Available after the game when efficiency is undefined', () => {
    renderTab({ efficiency: undefined });
    expect(screen.getByText('Available after the game')).toBeTruthy();
    expect(screen.queryByText('EPA/play')).toBeNull();
  });

  it('says Not available, not Available after the game, when efficiency failed', () => {
    renderTab({ efficiency: undefined, efficiencyFailed: true });
    expect(screen.getByText('Not available')).toBeTruthy();
    expect(screen.queryByText('Available after the game')).toBeNull();
  });

  it('says Not available when the box score is missing', () => {
    renderTab({ teamStats: undefined });
    expect(screen.getByText('Not available')).toBeTruthy();
  });

  it('scrolls inside its own container', () => {
    const { container } = renderTab();
    expect(container.querySelector('table')?.parentElement?.className).toMatch(/overflow-x-auto/);
  });
});
