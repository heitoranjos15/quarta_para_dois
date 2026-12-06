import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { GameHeader } from './GameHeader';
import type { Game } from '../../api/types';

const BASE: Game = {
  game_id: '2025_13_DAL_GB',
  espn_id: '401873007',
  season: 2025,
  week: 13,
  game_type: 'REG',
  kickoff: '2025-11-27T21:30:00Z',
  status: 'final',
  home_team: 'GB',
  away_team: 'DAL',
  home_score: 23,
  away_score: 13,
  stadium: 'Lambeau Field',
  location: 'Green Bay, WI',
  indoor: false,
  home_record: { total: '8-3-1', home: '4-1', away: '4-2' },
  away_record: { total: '6-5-1', home: '4-2', away: '2-4' },
  linescore: { home: [7, 10, 3, 3], away: [0, 0, 7, 6] },
};

const renderHeader = (game: Game) =>
  render(<GameHeader game={game} />);

describe('GameHeader', () => {
  it('mutes the loser and marks the winner of a final game', () => {
    renderHeader(BASE);
    expect(within(screen.getByTestId('team-DAL')).getByText('13').className).toContain('text-ink-3');
    expect(within(screen.getByTestId('team-GB')).getByText('23').className).not.toContain('text-ink-3');
    const winner = screen.getByTestId('team-GB');
    expect(within(winner).getByText('◂')).toBeTruthy();
    expect(within(screen.getByTestId('team-DAL')).queryByText('◂')).toBeNull();
    expect(screen.getByText('Final')).toBeTruthy();
  });

  it('shows records', () => {
    renderHeader(BASE);
    expect(screen.getByText('6-5-1 · 2-4 away')).toBeTruthy();
    expect(screen.getByText('8-3-1 · 4-1 home')).toBeTruthy();
  });

  it('renders the line score cells', () => {
    renderHeader(BASE);
    const rows = screen.getAllByRole('row');
    const cells = (i: number) => within(rows[i]).getAllByRole('cell').map((c) => c.textContent);
    expect(cells(1)).toEqual(['0', '0', '7', '6', '13']);
    expect(cells(2)).toEqual(['7', '10', '3', '3', '23']);
    expect(screen.queryByRole('columnheader', { name: 'OT' })).toBeNull();
  });

  it('takes T from the game score and never invents a 0', () => {
    renderHeader({ ...BASE, home_score: null, linescore: { home: [], away: [0, 0, 7, 6] } });
    const rows = screen.getAllByRole('row');
    const last = (i: number) => within(rows[i]).getAllByRole('cell').slice(-1)[0].textContent;
    expect(last(1)).toBe('13');
    expect(last(2)).toBe('—');
  });

  it('shows OT for a live period of 5 or more', () => {
    renderHeader({ ...BASE, status: 'in_progress', period: 5, clock: '3:10' });
    expect(screen.getByText('OT 3:10')).toBeTruthy();
  });

  it('does not throw on an unparseable kickoff', () => {
    renderHeader({ ...BASE, status: 'scheduled', kickoff: 'garbage', home_score: null, away_score: null });
    expect(screen.getByTestId('game-status').textContent).toBe('Kickoff time not available');
  });

  it('adds an OT column for a fifth entry', () => {
    renderHeader({ ...BASE, linescore: { home: [7, 10, 3, 3, 3], away: [0, 0, 7, 6, 0] } });
    expect(screen.getByRole('columnheader', { name: 'OT' })).toBeTruthy();
  });

  it('shows the period and clock when live', () => {
    renderHeader({ ...BASE, status: 'in_progress', period: 3, clock: '7:42' });
    expect(screen.getByText('Q3 7:42')).toBeTruthy();
    expect(screen.queryByText('◂')).toBeNull();
  });

  it('shows the kickoff time for a scheduled game, without scores', () => {
    renderHeader({
      ...BASE,
      status: 'scheduled',
      home_score: null,
      away_score: null,
      linescore: undefined,
    });
    expect(screen.getByTestId('game-status').textContent).toMatch(/\d/);
    expect(screen.queryByRole('table')).toBeNull();
  });
});
