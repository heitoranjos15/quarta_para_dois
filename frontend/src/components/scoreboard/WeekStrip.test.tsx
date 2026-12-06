import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { WeekStrip } from './WeekStrip';
import { CALENDAR } from './fixtures';

vi.mock('../../hooks/useGames', () => ({
  useSeasons: () => ({ data: [2026, 2025] }),
}));

const renderStrip = (week: number) =>
  render(
    <MemoryRouter>
      <WeekStrip season={2026} week={week} calendar={CALENDAR} />
    </MemoryRouter>,
  );

describe('WeekStrip', () => {
  it('marks the current week and shows its date range', () => {
    renderStrip(6);
    const current = screen.getByRole('navigation', { name: 'Weeks' }).querySelector('[aria-current="true"]') as HTMLElement;
    expect(current).toHaveTextContent('Week 6');
    expect(current).toHaveTextContent('Oct 15 – 19');
    expect(current).toHaveAttribute('href', '/season/2026/week/6');
  });

  it('links to the next and previous weeks', () => {
    renderStrip(6);
    expect(screen.getByRole('link', { name: 'Next week' })).toHaveAttribute('href', '/season/2026/week/7');
    expect(screen.getByRole('link', { name: 'Previous week' })).toHaveAttribute('href', '/season/2026/week/5');
  });

  it('names playoff weeks', () => {
    renderStrip(6);
    expect(screen.getByRole('link', { name: /Wild Card/ })).toHaveAttribute('href', '/season/2026/week/19');
  });
});
