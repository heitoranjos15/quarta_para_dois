import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { GamePage } from './GamePage';
import type { Game } from '../api/types';

const GAME = {
  game_id: 'g1',
  season: 2025,
  week: 13,
  kickoff: '',
  status: 'final',
  home_team: 'GB',
  away_team: 'DAL',
  home_score: 23,
  away_score: 13,
} as Game;

vi.mock('../hooks/useGames', () => ({
  useGame: () => ({ data: GAME, isLoading: false }),
  useBoxScore: () => ({ data: undefined, isLoading: false }),
}));
vi.mock('../hooks/useDrives', () => ({ useDrives: () => ({ data: undefined, isLoading: false }) }));
vi.mock('../components/notes', () => ({ NotesTab: () => <div>notes content</div> }));
vi.mock('../components/ui/ThemeToggle', () => ({ ThemeToggle: () => null }));

const open = (search: string) =>
  render(
    <MemoryRouter initialEntries={[`/game/g1${search}`]}>
      <Routes>
        <Route path="/game/:gameId" element={<GamePage />} />
      </Routes>
    </MemoryRouter>,
  );

describe('GamePage ?tab=', () => {
  it('opens the requested tab', () => {
    open('?tab=notes');
    expect(screen.getByText('notes content')).toBeTruthy();
  });
  it('falls back to Summary for an unknown tab', () => {
    open('?tab=bogus');
    expect(screen.getByText('Team stats available after the game')).toBeTruthy();
  });
  it('opens Summary by default', () => {
    open('');
    expect(screen.getByText('Team stats available after the game')).toBeTruthy();
    expect(screen.queryByText('notes content')).toBeNull();
  });
});
