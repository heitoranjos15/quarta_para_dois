import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GamePage } from './GamePage';
import type { DriveDetail, DriveSummaryResponse, Game, PlayDetail } from '../api/types';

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

// One GB touchdown drive with a 37-yard pass (Q1 7:47), after a DAL punt.
const GOLDEN = {
  play_id: 2, quarter: 1, drive_id: 2, posteam: 'GB', play_type: 'pass', yardline: 46, yards_gained: 37,
  game_seconds_remaining: 3167, passer: 'J.Love', receiver: 'M.Golden', rusher: '', description: 'Love to Golden for 37', epa: 2.1,
} as PlayDetail;
const PUNT = { play_id: 1, quarter: 1, drive_id: 1, posteam: 'DAL', play_type: 'punt', yardline: 60, yards_gained: 0, game_seconds_remaining: 3400, description: 'DAL punts', epa: 0 } as PlayDetail;
const driveOf = (drive_id: number, team: string, result: string, points: number, plays: PlayDetail[]) =>
  ({ drive_id, team, result, points, plays, plays_count: plays.length, yards: 0, time_of_possession: '1:00', end_play_description: '' }) as unknown as DriveDetail;
const DRIVES: DriveSummaryResponse = {
  quarters: { 1: { drives: [driveOf(1, 'DAL', 'PUNT', 0, [PUNT]), driveOf(2, 'GB', 'TOUCHDOWN', 7, [GOLDEN])], total: undefined as never } },
};

vi.mock('../hooks/useGames', () => ({
  useGame: () => ({ data: GAME, isLoading: false }),
  useBoxScore: () => ({ data: undefined, isLoading: false }),
  useGameInjuries: () => ({ data: undefined, isLoading: false }),
}));
vi.mock('../hooks/useDrives', () => ({ useDrives: () => ({ data: DRIVES, isLoading: false }) }));
vi.mock('../hooks/usePlays', () => ({ usePlays: () => ({ data: [PUNT, GOLDEN], isLoading: false, error: null }) }));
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

describe('GamePage Play-by-Play', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('opens the drive of a big play clicked on the chart', () => {
    open('?tab=pbp');
    fireEvent.click(screen.getByRole('button', { name: 'Big Plays' }));
    fireEvent.click(screen.getByRole('button', { name: /M\.Golden, 37-yard pass/ }));

    expect(screen.getByRole('button', { name: 'Drives' })).toHaveAttribute('aria-pressed', 'true');
    expect(document.getElementById('drive-2')).toHaveAttribute('aria-current', 'true');
    expect(screen.getByText('Love to Golden for 37')).toBeInTheDocument();
  });

  it('consumes a drive selection once: leaving and coming back does not scroll or highlight it again', () => {
    open('?tab=pbp');
    fireEvent.click(screen.getByRole('button', { name: 'Big Plays' }));
    fireEvent.click(screen.getByRole('button', { name: /M\.Golden, 37-yard pass/ }));
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('tab', { name: 'Notes' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Play-by-Play' }));

    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(document.getElementById('drive-2')).not.toHaveAttribute('aria-current');
  });

  it('does not re-open a consumed selection when switching Big Plays and back to Drives', () => {
    open('?tab=pbp');
    fireEvent.click(screen.getByRole('button', { name: 'Big Plays' }));
    fireEvent.click(screen.getByRole('button', { name: /M\.Golden, 37-yard pass/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Big Plays' }));
    fireEvent.click(screen.getByRole('button', { name: 'Drives' }));

    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(document.getElementById('drive-2')).not.toHaveAttribute('aria-current');
  });
});
