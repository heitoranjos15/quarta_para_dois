import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PairedBars, summaryPairs } from './PairedBars';
import type { BoxTeamStat } from '../../api/types';

const stat = (name: string, away: string, home: string): BoxTeamStat => ({ name, label: name, home, away });

// DAL (away) @ GB (home), as ESPN sends it.
const TEAM_STATS: BoxTeamStat[] = [
  stat('firstDowns', '20', '22'),
  stat('thirdDownEff', '5-13', '11-18'),
  stat('fourthDownEff', '2-4', '1-1'),
  stat('totalYards', '303', '318'),
  stat('turnovers', '2', '1'),
  stat('totalPenaltiesYards', '11-108', '11-96'),
  stat('possessionTime', '29:09', '30:51'),
  stat('turnovers', '9', '9'),
];

const COLORS = { home: '#204e32', away: '#002a5c' };

describe('summaryPairs', () => {
  it('picks seven rows in the stated order', () => {
    expect(summaryPairs(TEAM_STATS).map((p) => p.label)).toEqual([
      'Total Yards',
      'Turnovers',
      '1st Downs',
      'Penalties',
      '3rd Down',
      '4th Down',
      'Possession',
    ]);
  });

  it('uses the first turnovers entry', () => {
    const row = summaryPairs(TEAM_STATS).find((p) => p.label === 'Turnovers')!;
    expect([row.away, row.home]).toEqual(['2', '1']);
  });

  it('derives bar values from the display strings', () => {
    const by = Object.fromEntries(summaryPairs(TEAM_STATS).map((p) => [p.label, p]));
    expect([by['Penalties'].awayValue, by['Penalties'].homeValue]).toEqual([108, 96]);
    expect([by['3rd Down'].away, by['3rd Down'].home]).toEqual(['5/13', '11/18']);
    expect(by['3rd Down'].awayValue).toBeCloseTo(5 / 13);
    expect([by['Possession'].awayValue, by['Possession'].homeValue]).toEqual([29 * 60 + 9, 30 * 60 + 51]);
  });

  it('leaves out rows ESPN did not send', () => {
    expect(summaryPairs([stat('totalYards', '1', '2')]).map((p) => p.label)).toEqual(['Total Yards']);
  });
});

describe('PairedBars', () => {
  const renderBars = () =>
    render(<PairedBars pairs={summaryPairs(TEAM_STATS)} colors={COLORS} homeTeam="GB" awayTeam="DAL" />);

  it('shows both display values for penalties', () => {
    renderBars();
    expect(screen.getByText('11-108')).toBeTruthy();
    expect(screen.getByText('11-96')).toBeTruthy();
  });

  it('sizes the away segment as its share of the total', () => {
    renderBars();
    const bar = screen.getByRole('img', { name: 'Total Yards: DAL 303, GB 318' });
    const away = bar.querySelector('[data-segment="away"]') as HTMLElement;
    expect(away.style.width).toBe('48.8%');
  });

  it('gives every bar an accessible label', () => {
    renderBars();
    expect(screen.getAllByRole('img')).toHaveLength(7);
    expect(screen.getByRole('img', { name: 'Penalties: DAL 11-108, GB 11-96' })).toBeTruthy();
  });

  it('splits 50/50 and greys both segments when both sides are 0', () => {
    render(
      <PairedBars
        pairs={[{ label: 'Turnovers', away: '0', home: '0', awayValue: 0, homeValue: 0 }]}
        colors={COLORS}
        homeTeam="GB"
        awayTeam="DAL"
      />,
    );
    const bar = screen.getByRole('img', { name: 'Turnovers: DAL 0, GB 0' });
    const away = bar.querySelector('[data-segment="away"]') as HTMLElement;
    const home = bar.querySelector('[data-segment="home"]') as HTMLElement;
    expect(away.style.width).toBe('50%');
    expect(away.className).toContain('bg-ink-3');
    expect(home.className).toContain('bg-ink-3');
  });
});
