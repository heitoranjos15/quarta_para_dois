import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { Game } from '../../api/types';
import { ScoreboardCard } from './ScoreboardCard';
import { FINAL_GAME, SCHEDULED_GAME } from './fixtures';

const renderCard = (game: Game) =>
  render(
    <MemoryRouter>
      <ScoreboardCard game={game} />
    </MemoryRouter>,
  );

describe('ScoreboardCard', () => {
  it('renders a final game with line score, result chips and leaders', () => {
    renderCard(FINAL_GAME);
    expect(screen.getByText('Final')).toBeInTheDocument();
    const away = screen.getByTestId('row-DAL');
    expect(within(away).getAllByRole('cell').slice(0, 5).map((c) => c.textContent)).toEqual(['0', '0', '7', '6', '13']);
    expect(within(away).getByText('2-4 · 1-2 away')).toBeInTheDocument();
    expect(within(away).getByText('13')).toHaveClass('text-ink-3');
    expect(within(screen.getByTestId('row-GB')).getByText('◂')).toBeInTheDocument();
    expect(screen.getByText('Closing line')).toBeInTheDocument();
    expect(screen.getByText('DAL −1.5')).toBeInTheDocument();
    expect(screen.getByText('GB covered')).toBeInTheDocument();
    expect(screen.getByText('Under · 36')).toBeInTheDocument();
    expect(screen.getByText('Game leaders')).toBeInTheDocument();
    expect(screen.getByText('J. Love')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Game' })).toHaveAttribute('href', '/game/2026_06_DAL_GB');
    expect(screen.getByRole('link', { name: 'Box Score' })).toHaveAttribute('href', '/game/2026_06_DAL_GB?tab=boxscore');
  });

  it('renders a scheduled game with current line, season leaders and a Preview link', () => {
    renderCard(SCHEDULED_GAME);
    expect(screen.getAllByText(/Prime Video/).length).toBeGreaterThan(0);
    expect(screen.getByText('Current line')).toBeInTheDocument();
    expect(screen.getByText('CHI −3')).toBeInTheDocument();
    expect(screen.getByText('from −1.5')).toBeInTheDocument();
    expect(screen.getByText('Season leaders')).toBeInTheDocument();
    expect(screen.getByText('D. Maye')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Preview' })).toHaveAttribute('href', '/game/2026_07_NE_CHI?tab=notes');
    expect(screen.queryByRole('link', { name: 'Box Score' })).toBeNull();
  });

  it('names the open favorite when the close is pick\'em', () => {
    const odds = { ...SCHEDULED_GAME.odds!, spread: { open: -2, close: 0 } };
    renderCard({ ...SCHEDULED_GAME, odds });
    expect(screen.getByText("Pick'em")).toBeInTheDocument();
    expect(screen.getByText('from CHI −2')).toBeInTheDocument();
  });

  it('survives a minimal game without placeholders', () => {
    const minimal = {
      game_id: 'g', espn_id: '', season: 2026, week: 1, game_type: 'REG', kickoff: '', status: 'scheduled',
      home_team: 'CHI', away_team: 'NE', home_score: null, away_score: null, stadium: '', location: '', indoor: false,
    } as Game;
    const { container } = renderCard(minimal);
    expect(screen.getByText('CHI')).toBeInTheDocument();
    expect(screen.getByText('NE')).toBeInTheDocument();
    expect(screen.getByText('Odds not available')).toBeInTheDocument();
    expect(screen.queryByText('Game leaders')).toBeNull();
    expect(screen.queryByText('Season leaders')).toBeNull();
    expect(container.textContent).not.toMatch(/(^|\s)0(\s|$)/);
  });
});
