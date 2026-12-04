import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { GameDetail } from '../../api/types';
import { Venue } from './Venue';

const game: GameDetail = {
  game_id: '2026_15_JAX_HOU',
  espn_id: '401873120',
  season: 2026,
  week: 15,
  game_type: 'REG',
  kickoff: '2026-12-13T18:00:00Z',
  status: 'scheduled',
  home_team: 'HOU',
  away_team: 'JAX',
  home_score: null,
  away_score: null,
  stadium: 'NRG Stadium',
  location: 'Home',
  indoor: true,
  stadium_id: 'HOU00',
  officials: [],
  odds: null,
};

describe('Venue', () => {
  it('shows a pending roof decision for a scheduled game without a roof, even when ESPN says indoor', () => {
    render(<Venue game={game} />);

    expect(screen.getByText('Retractable roof (decision pending)')).toBeInTheDocument();
    expect(screen.queryByText('Indoors')).not.toBeInTheDocument();
  });

  it('uses the indoor fallback once the game is final', () => {
    render(<Venue game={{ ...game, status: 'final', home_score: 20, away_score: 17 }} />);

    expect(screen.getByText('Indoors')).toBeInTheDocument();
  });

  it('uses the known roof as is', () => {
    render(<Venue game={{ ...game, roof: 'closed' }} />);

    expect(screen.getByText('Retractable roof, closed')).toBeInTheDocument();
  });
});
