import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import App from './App';

const state = vi.hoisted(() => ({ currentWeek: { data: { season: 2026, week: 13, season_type: 2 }, isError: false } as Record<string, unknown> }));

vi.mock('./hooks/useGames', () => ({
  useCurrentWeek: () => state.currentWeek,
  useSeasons: () => ({ data: [2026, 2025] }),
  useCalendar: (season: number) => ({
    data: season ? [{ week: 1, label: 'Week 1', start_date: '', end_date: '' }, { week: 18, label: 'Week 18', start_date: '', end_date: '' }] : undefined,
  }),
}));
vi.mock('./pages/ScoreboardPage', async () => {
  const { useParams } = await import('react-router-dom');
  return { ScoreboardPage: () => { const p = useParams(); return <div>scoreboard {p.season} {p.week}</div>; } };
});
vi.mock('./pages/GamePage', () => ({ GamePage: () => <div>game page</div> }));

const at = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);

describe('App routing', () => {
  it('redirects / to the current week', () => {
    state.currentWeek = { data: { season: 2026, week: 13, season_type: 2 }, isError: false };
    at('/');
    expect(screen.getByText('scoreboard 2026 13')).toBeInTheDocument();
  });

  it('redirects a past season to its last calendar week', () => {
    state.currentWeek = { data: { season: 2026, week: 13, season_type: 2 }, isError: false };
    at('/season/2025');
    expect(screen.getByText('scoreboard 2025 18')).toBeInTheDocument();
  });

  it('shows a skeleton while the current week loads', () => {
    state.currentWeek = { data: undefined, isError: false };
    at('/');
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('falls back to the latest season week 1 when the current week fails', () => {
    state.currentWeek = { data: undefined, isError: true };
    at('/');
    expect(screen.getByText('scoreboard 2026 1')).toBeInTheDocument();
  });
});
