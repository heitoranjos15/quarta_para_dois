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

describe('WeekStrip centering', () => {
  it('scrolls the strip so the current item is centered, using rects relative to the scroller', () => {
    const rect = (left: number, width: number) => ({ left, width, right: left + width, top: 0, bottom: 0, height: 0, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;
    const spy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.getAttribute('aria-current') === 'true') return rect(500, 100);
      if (this.tagName === 'DIV' && this.className.includes('snap-x')) return rect(20, 300);
      return rect(0, 0);
    });
    renderStrip(6);
    const scroller = screen.getByRole('navigation', { name: 'Weeks' }).querySelector('.snap-x') as HTMLElement;
    // item center 550, scroller center 170 -> scroll by 380
    expect(scroller.scrollLeft).toBe(380);
    spy.mockRestore();
  });
});
