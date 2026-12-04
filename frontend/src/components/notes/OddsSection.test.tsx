import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Odds } from '../../api/types';
import { OddsSection } from './OddsSection';

const odds: Odds = {
  provider: 'ESPN BET',
  closed: true,
  spread: { open: -3, close: 1.5 },
  total: { open: 44.5, close: 41 },
  moneyline_home: { open: -166, close: 102 },
  moneyline_away: { open: 140, close: -120 },
  result: { favorite: 'DAL', favorite_won: false, spread: 'not_covered', total: 'under' },
};

describe('OddsSection', () => {
  it('shows the final odds with a Close header and the result line', () => {
    render(<OddsSection odds={odds} homeTeam="GB" awayTeam="DAL" />);

    expect(screen.getByText('Close')).toBeInTheDocument();
    expect(screen.getByText('-3 → +1.5')).toBeInTheDocument();
    expect(screen.getByText('44.5 → 41')).toBeInTheDocument();
    expect(screen.getByText('-166 → +102')).toBeInTheDocument();
    expect(screen.getByText("DAL favored · lost · didn't cover · total under")).toBeInTheDocument();
  });

  it('shows a Current header and no result line for a scheduled game', () => {
    render(<OddsSection odds={{ ...odds, closed: false, result: null }} homeTeam="GB" awayTeam="DAL" />);

    expect(screen.getByText('Current')).toBeInTheDocument();
    expect(screen.queryByText(/favored/)).not.toBeInTheDocument();
  });

  it("labels a pick'em result", () => {
    render(
      <OddsSection
        odds={{ ...odds, result: { favorite: '', favorite_won: null, spread: '', total: 'over' } }}
        homeTeam="GB"
        awayTeam="DAL"
      />,
    );

    expect(screen.getByText("Pick'em · total over")).toBeInTheDocument();
  });

  it('says Not available when there are no odds', () => {
    render(<OddsSection odds={null} homeTeam="GB" awayTeam="DAL" />);

    expect(screen.getByText('Not available')).toBeInTheDocument();
  });
});
