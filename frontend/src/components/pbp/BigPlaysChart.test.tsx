import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BigPlaysChart } from './BigPlaysChart';
import type { BigPlay } from './bigPlays';

const bp = (
  driveId: number, team: string, player: string, yards: number, kind: 'pass' | 'run',
  elapsed: number, start: number, end: number,
): BigPlay => ({
  driveId, team, player, yards, kind, elapsed,
  startYardFromAwayEZ: start, endYardFromAwayEZ: end, quarter: elapsed >= 3600 ? 5 : Math.floor(elapsed / 900) + 1,
});

// DAL @ GB big plays (GB home).
const PLAYS: BigPlay[] = [
  bp(2, 'GB', 'Watson', 27, 'pass', 362, 73, 46),
  bp(2, 'GB', 'Golden', 37, 'pass', 433, 46, 9),
  bp(6, 'GB', 'Watson', 28, 'pass', 1086, 71, 43),
  bp(6, 'GB', 'Love', 13, 'run', 1163, 38, 25),
  bp(8, 'GB', 'Golden', 21, 'pass', 1758, 23, 2),
  bp(16, 'GB', 'Golden', 21, 'pass', 2826, 51, 30),
  bp(19, 'DAL', 'Pickens', 21, 'pass', 3486, 49, 70),
];
const COLORS = { home: '#203731', away: '#003594' };

const renderChart = (plays = PLAYS, hasOT = false, onSelect = vi.fn()) => {
  const utils = render(
    <BigPlaysChart plays={plays} hasOT={hasOT} colors={COLORS} homeTeam="GB" awayTeam="DAL" onSelect={onSelect} />,
  );
  return { ...utils, onSelect };
};

const centerX = (button: HTMLElement) => {
  const rect = button.querySelector('rect')!;
  return Number(rect.getAttribute('x')) + Number(rect.getAttribute('width')) / 2;
};

describe('BigPlaysChart', () => {
  it('renders one button per big play and "No big plays" in Q3 only', () => {
    renderChart();
    expect(screen.getAllByRole('button')).toHaveLength(7);
    const empty = screen.getAllByText('No big plays');
    expect(empty).toHaveLength(1);
    expect(empty[0].getAttribute('x')).toBe(screen.getByText('Q3').getAttribute('x'));
  });

  it('has a title and a description', () => {
    renderChart();
    expect(screen.getByRole('group', { name: 'Big plays, DAL at GB' })).toHaveAccessibleDescription(
      '7 big plays: GB 6, DAL 1. No big plays in Q3.',
    );
  });

  it('labels each play with team, player, yards and pass or run', () => {
    renderChart();
    expect(screen.getByRole('button', { name: 'GB Golden, 37-yard pass, open drive 2' })).toHaveTextContent(
      'GB Golden 37 pass',
    );
    expect(screen.getByRole('button', { name: 'GB Love, 13-yard run, open drive 6' })).toBeInTheDocument();
  });

  it('selects the play\'s drive on click, Enter and Space', () => {
    const { onSelect } = renderChart();
    fireEvent.click(screen.getByRole('button', { name: /Golden, 37-yard/ }));
    fireEvent.keyDown(screen.getByRole('button', { name: /Pickens/ }), { key: 'Enter' });
    fireEvent.keyDown(screen.getByRole('button', { name: /Love/ }), { key: ' ' });
    expect(onSelect.mock.calls).toEqual([[2], [19], [6]]);
  });

  it('makes every play focusable', () => {
    renderChart();
    screen.getAllByRole('button').forEach((b) => expect(b).toHaveAttribute('tabindex', '0'));
  });

  it('fills home plays with the home color and hatches away plays', () => {
    const { container } = renderChart();
    const home = screen.getByRole('button', { name: /Golden, 37-yard/ }).querySelector('rect')!;
    const away = screen.getByRole('button', { name: /Pickens/ }).querySelector('rect')!;
    expect(home).toHaveAttribute('fill', COLORS.home);
    expect(away).toHaveAttribute('fill', 'url(#hatch-away)');
    expect(away).toHaveAttribute('stroke', COLORS.away);
    expect(container.querySelector('pattern#hatch-away line')).toHaveAttribute('stroke', COLORS.away);
  });

  it('draws the column from the start to the end yard line', () => {
    renderChart();
    const golden = screen.getByRole('button', { name: /Golden, 37-yard/ });
    const [start, end] = golden.querySelectorAll('circle');
    // Field runs top (away end zone) to bottom (home end zone): GB moved up from 46 to 9.
    expect(Number(start.getAttribute('cy'))).toBeGreaterThan(Number(end.getAttribute('cy')));
  });

  it('labels the yard lines from the away 10 through 50 to the home 10', () => {
    renderChart();
    for (const t of ['DAL 10', 'DAL 40', '50', 'GB 40', 'GB 10']) expect(screen.getByText(t)).toBeInTheDocument();
  });

  it('adds an OT slot when the game went to overtime, holding OT plays', () => {
    const { container } = renderChart([bp(24, 'GB', 'Golden', 30, 'pass', 3900, 60, 30)], true);
    expect(screen.getByText('OT')).toBeInTheDocument();
    const dividers = [...container.querySelectorAll('line[data-slot-start]')];
    const otStart = dividers.find((l) => l.getAttribute('data-slot-start') === '3600')!;
    const right = Number(container.querySelector('svg')!.getAttribute('viewBox')!.split(' ')[2]);
    const x = centerX(screen.getByRole('button'));
    expect(x).toBeGreaterThan(Number(otStart.getAttribute('x1')));
    expect(x).toBeLessThan(right);
  });

  it('has no OT slot in regulation', () => {
    renderChart();
    expect(screen.queryByText('OT')).toBeNull();
  });
});
