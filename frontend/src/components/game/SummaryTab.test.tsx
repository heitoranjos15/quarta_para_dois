import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoxScore, Game } from '../../api/types';
import { SummaryTab } from './SummaryTab';

const box = vi.hoisted(() => ({ current: { data: undefined as unknown, isLoading: false, error: null as unknown } }));
vi.mock('../../hooks/useGames', () => ({ useBoxScore: () => box.current }));

const GAME = {
  game_id: '2025_13_DAL_GB',
  status: 'final',
  home_team: 'GB',
  away_team: 'DAL',
  home_score: 23,
  away_score: 13,
  home_color: { primary: '204e32', alternate: 'ffb612' },
  away_color: { primary: '002a5c', alternate: 'b0b7bc' },
} as unknown as Game;
const EMPTY: BoxScore = { team_stats: [], players: [] };

describe('SummaryTab team stats message', () => {
  beforeEach(() => {
    box.current = { data: undefined, isLoading: false, error: null };
  });

  it('says available after kickoff for a scheduled game on a 404', () => {
    box.current = { data: undefined, isLoading: false, error: { response: { status: 404 } } };
    render(<SummaryTab game={{ ...GAME, status: 'scheduled' }} />);
    expect(screen.getByText('Team stats available after kickoff')).toBeInTheDocument();
  });

  it('says Not available for a final game when ESPN failed (503)', () => {
    box.current = { data: undefined, isLoading: false, error: { response: { status: 503 } } };
    render(<SummaryTab game={GAME} />);
    expect(screen.getByText('Not available')).toBeInTheDocument();
    expect(screen.queryByText(/available after/)).toBeNull();
  });

  it('says Not available for a final game with an empty box score', () => {
    box.current = { data: EMPTY, isLoading: false, error: null };
    render(<SummaryTab game={GAME} />);
    expect(screen.getByText('Not available')).toBeInTheDocument();
    expect(screen.queryByText(/available after/)).toBeNull();
  });

  it('says Not available for a live game with no data', () => {
    box.current = { data: EMPTY, isLoading: false, error: null };
    render(<SummaryTab game={{ ...GAME, status: 'in_progress' }} />);
    expect(screen.getByText('Not available')).toBeInTheDocument();
  });
});
