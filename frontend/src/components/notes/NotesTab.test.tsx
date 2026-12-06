import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DriveDetail, GameDetail, PlayDetail } from '../../api/types';
import { NotesTab } from './NotesTab';

const drive = (drive_id: number, team: string): DriveDetail => ({
  drive_id,
  team,
  start_yardline: 0,
  end_yardline: 0,
  plays_count: 0,
  yards: 0,
  time_of_possession: '',
  result: 'PUNT',
  points: 0,
  end_play_description: '',
  end_play_type: '',
  plays: [],
});
const at = (drive_id: number, elapsed: number): PlayDetail =>
  ({ drive_id, quarter: Math.floor(elapsed / 900) + 1, game_seconds_remaining: 3600 - elapsed }) as PlayDetail;

const TOTAL = { home: { drives: 0, points: 0, time_of_possession: '0:00', yards: 0 }, away: { drives: 0, points: 0, time_of_possession: '0:00', yards: 0 } };
const mocks = vi.hoisted(() => ({ injuries: {} as unknown }));

vi.mock('../../hooks/useDrives', () => ({
  useDrives: () => ({ data: { quarters: { 1: { drives: [drive(1, 'DAL'), drive(4, 'GB')], total: TOTAL } } } }),
}));
vi.mock('../../hooks/usePlays', () => ({
  usePlays: () => ({ data: [at(1, 0), at(1, 200), at(4, 760), at(4, 800)] }),
}));
vi.mock('../../hooks/useGames', () => ({
  useGameInjuries: () => ({ data: mocks.injuries, isLoading: false }),
  useGameWeather: () => ({ data: undefined, isLoading: false }),
}));

const game: GameDetail = {
  game_id: 'g',
  espn_id: '1',
  season: 2026,
  week: 15,
  game_type: 'REG',
  kickoff: '2026-12-13T18:00:00Z',
  status: 'final',
  home_team: 'GB',
  away_team: 'DAL',
  home_score: 23,
  away_score: 13,
  stadium: 'Lambeau Field',
  location: 'Home',
  indoor: false,
  officials: [],
  odds: null,
  linescore: { home: [7, 7, 7, 2], away: [3, 3, 7, 0] },
};

beforeEach(() => {
  mocks.injuries = {
    report: { status: 'not_published', home: [], away: [] },
    in_game: {
      home: [{ player: 'M.Lloyd', quarter: 1, clock: '1:53', returned: true, return_quarter: 2, return_clock: '12:44' }],
      away: [],
    },
  };
});

describe('NotesTab wiring', () => {
  it('links a hurt dot to the drive injuriesByDrive maps it to', () => {
    const onSelectDrive = vi.fn();
    render(<NotesTab game={game} onSelectDrive={onSelectDrive} />);

    fireEvent.click(screen.getByRole('button', { name: /M\.Lloyd/ }));

    expect(onSelectDrive).toHaveBeenCalledWith(4);
  });

  it('shows the OT lane only when the linescore has more than 4 entries', () => {
    const { unmount } = render(<NotesTab game={game} onSelectDrive={vi.fn()} />);
    expect(screen.queryByText('OT')).not.toBeInTheDocument();
    unmount();

    render(<NotesTab game={{ ...game, linescore: { home: [7, 7, 7, 2, 3], away: [3, 3, 7, 0, 0] } }} onSelectDrive={vi.fn()} />);
    expect(screen.getByText('OT')).toBeInTheDocument();
  });
});
