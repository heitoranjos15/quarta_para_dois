import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Odds } from '../../api/types';
import { LineMovement } from './LineMovement';

const odds: Odds = {
  provider: 'ESPN BET',
  closed: true,
  spread: { open: -3, close: 1.5 },
  total: { open: 51.5, close: 54.5 },
  moneyline_home: { open: -166, close: 102 },
  moneyline_away: { open: 140, close: -122 },
  result: { favorite: 'DAL', favorite_won: false, spread: 'not_covered', total: 'under' },
};

const renderLine = (o: Odds | null, finalTotal: number | null = 36) =>
  render(<LineMovement odds={o} homeTeam="GB" awayTeam="DAL" finalTotal={finalTotal} />);

describe('LineMovement', () => {
  it("shows the home spread open and close with pick'em between them on the scale", () => {
    renderLine(odds);

    const left = (text: string) => parseFloat((screen.getByText(text).parentElement as HTMLElement).style.left);
    expect(left('GB −3')).toBeLessThan(left("pick'em"));
    expect(left("pick'em")).toBeLessThan(left('GB +1.5'));
  });

  const rowOf = (text: string) => screen.getByText(text).closest('[data-row]')?.getAttribute('data-row');

  it("puts pick'em in its own row when the open is 0", () => {
    renderLine({ ...odds, spread: { open: 0, close: 1.5 } });

    expect(rowOf('GB 0')).toBe('open');
    expect(rowOf("pick'em")).toBe('ref');
  });

  it('puts the final in its own row when it is within a point of the open', () => {
    renderLine({ ...odds, total: { open: 36.5, close: 40 } });

    expect(rowOf('36.5')).toBe('open');
    expect(rowOf('Final 36')).toBe('ref');
  });

  it('draws the connector between open and close only, not out to the final', () => {
    renderLine({ ...odds, spread: { open: -3, close: -2 }, total: { open: 50, close: 52 } }, 90);

    const width = parseFloat(screen.getAllByTestId('connector')[1].style.width);
    // scale is 48..92 (44 wide); open to close spans 2 points
    expect(width).toBeCloseTo((2 / 44) * 100, 1);
  });

  it('says which side covered', () => {
    renderLine(odds);

    expect(screen.getByText('GB covered')).toBeInTheDocument();
  });

  it('says the favorite covered', () => {
    renderLine({ ...odds, result: { ...odds.result!, spread: 'covered' } });

    expect(screen.getByText('DAL covered')).toBeInTheDocument();
  });

  it('measures the total against the closing line', () => {
    renderLine(odds);

    expect(screen.getByText('Under by 18.5')).toBeInTheDocument();
    expect(screen.getByText('Final 36')).toBeInTheDocument();
  });

  it('reads Push for a pushed total and spread', () => {
    renderLine({ ...odds, total: { open: 40, close: 36 }, result: { favorite: 'DAL', favorite_won: true, spread: 'push', total: 'push' } });

    expect(screen.getAllByText('Push')).toHaveLength(2);
  });

  it('writes the moneyline as text', () => {
    renderLine(odds);

    expect(screen.getByText('GB −166 → +102 · DAL +140 → −122')).toBeInTheDocument();
  });

  it('labels the second point Close for a final game', () => {
    renderLine(odds);

    expect(screen.getByText('Close')).toBeInTheDocument();
    expect(screen.queryByText('Current')).not.toBeInTheDocument();
  });

  it('labels it Current for a scheduled game, with no result or final', () => {
    renderLine({ ...odds, closed: false, result: null }, null);

    expect(screen.getByText('Current')).toBeInTheDocument();
    expect(screen.queryByText('Close')).not.toBeInTheDocument();
    expect(screen.queryByText(/covered|Under|Over|Final/)).not.toBeInTheDocument();
  });

  it("says Pick'em when there is no favorite", () => {
    renderLine({ ...odds, result: { favorite: '', favorite_won: null, spread: '', total: 'over' } });

    expect(screen.getByText("Pick'em")).toBeInTheDocument();
    expect(screen.getByText('Over by 18.5')).toBeInTheDocument();
  });

  it('says Not available when there are no odds', () => {
    renderLine(null);

    expect(screen.getByText('Not available')).toBeInTheDocument();
  });

  it('invents no spread when the line is missing', () => {
    renderLine({ ...odds, spread: { open: null, close: null } });

    expect(screen.queryByText("pick'em")).not.toBeInTheDocument();
  });
});
