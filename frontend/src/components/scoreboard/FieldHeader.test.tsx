import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { CurrentWeek } from '../../api/types';
import { FieldHeader, yardLabel } from './FieldHeader';
import type { DayBucket } from './groupByDay';
import { CALENDAR } from './fixtures';

vi.mock('../../hooks/useGames', () => ({
  useSeasons: () => ({ data: [2025, 2026] }),
}));
vi.mock('../ui/ThemeToggle', () => ({ ThemeToggle: () => null }));

const NOW: CurrentWeek = { season: 2026, week: 6, season_type: 2 };

function renderHeader(week: number, opts: { current?: CurrentWeek; season?: number; days?: DayBucket[] } = {}) {
  return render(
    <MemoryRouter>
      <FieldHeader
        season={opts.season ?? 2026}
        week={week}
        calendar={CALENDAR}
        current={'current' in opts ? opts.current : NOW}
        days={opts.days ?? []}
        timeZone="America/New_York"
      />
    </MemoryRouter>,
  );
}

const yardLine = (name: RegExp) => screen.getByRole('link', { name }).querySelector('[data-phase]')!.getAttribute('data-phase');

describe('FieldHeader', () => {
  it('links to podcast mode for the shown week', () => {
    renderHeader(6);
    expect(screen.getByRole('link', { name: 'Podcast mode' })).toHaveAttribute('href', '/season/2026/week/6/podcast');
  });

  it('titles the selected week with its date range and marks it in the strip', () => {
    renderHeader(6);
    expect(screen.getByRole('heading', { name: 'Week 6' })).toBeInTheDocument();
    expect(screen.getByText('Oct 15 – 19, 2026')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Weeks' });
    expect(nav.querySelector('[aria-current="true"]')).toHaveAttribute('href', '/season/2026/week/6');
  });

  it('draws past weeks solid, this week yellow and later weeks dashed', () => {
    renderHeader(6);
    expect(yardLine(/^Week 5$/)).toBe('past');
    expect(yardLine(/^Week 6 \(this week\)$/)).toBe('current');
    expect(yardLine(/^Week 7$/)).toBe('future');
    expect(screen.getByText('This week')).toBeInTheDocument();
  });

  it('hides the this-week badge when looking at another week or season', () => {
    renderHeader(7);
    expect(screen.queryByText('This week')).not.toBeInTheDocument();
    renderHeader(6, { season: 2025 });
    expect(screen.queryAllByText('This week')).toHaveLength(0);
  });

  it('treats every week as past when the current week is unknown', () => {
    renderHeader(6, { current: undefined });
    expect(yardLine(/^Week 7$/)).toBe('past');
  });

  it('shows a one-day week as a single date', () => {
    render(
      <MemoryRouter>
        <FieldHeader
          season={2025}
          week={22}
          calendar={[{ week: 22, label: 'Super Bowl', start_date: '2026-02-08', end_date: '2026-02-08' }]}
          current={NOW}
          days={[]}
          timeZone="America/New_York"
        />
      </MemoryRouter>,
    );
    expect(screen.getByText('Feb 8, 2026')).toBeInTheDocument();
    expect(yardLabel({ week: 22, label: 'Super Bowl', start_date: '', end_date: '' })).toBe('SB');
  });

  it('scrolls the field so the selected week is centered', () => {
    const rect = (left: number, width: number) =>
      ({ left, width, right: left + width, top: 0, bottom: 0, height: 0, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;
    const spy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.getAttribute('aria-current') === 'true') return rect(500, 100);
      if (this.tagName === 'NAV') return rect(20, 300);
      return rect(0, 0);
    });
    renderHeader(6);
    // selected center 550, field center 170 -> scroll by 380
    expect(screen.getByRole('navigation', { name: 'Weeks' }).scrollLeft).toBe(380);
    spy.mockRestore();
  });

  it('links next and previous weeks', () => {
    renderHeader(6);
    expect(screen.getByRole('link', { name: 'Next week' })).toHaveAttribute('href', '/season/2026/week/7');
    expect(screen.getByRole('link', { name: 'Previous week' })).toHaveAttribute('href', '/season/2026/week/5');
  });

  it('labels yard lines with week numbers and playoff rounds', () => {
    expect(yardLabel(CALENDAR[0])).toBe('5');
    expect(yardLabel(CALENDAR[3])).toBe('WC');
    renderHeader(6);
    expect(screen.getByRole('link', { name: 'Wild Card' })).toHaveAttribute('href', '/season/2026/week/19');
  });

  it('shows one chip per game day and scrolls to it on click', () => {
    const scroll = vi.fn();
    const target = document.createElement('section');
    target.id = 'day-sunday-october-18-2026';
    target.scrollIntoView = scroll;
    document.body.appendChild(target);
    const game = (kickoff: string) => ({ kickoff }) as DayBucket['games'][number];
    renderHeader(6, {
      days: [
        { day: 'Thursday, October 15, 2026', games: [game('2026-10-16T00:15:00Z')] },
        { day: 'Sunday, October 18, 2026', games: [game('2026-10-18T17:00:00Z'), game('2026-10-18T20:25:00Z')] },
      ],
    });
    const bar = screen.getByRole('toolbar', { name: 'Game days' });
    expect(within(bar).getByRole('button', { name: 'Thu 15 1 game' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(bar).getByRole('button', { name: 'Sun 18 2 games' }));
    expect(scroll).toHaveBeenCalled();
    expect(within(bar).getByRole('button', { name: 'Sun 18 2 games' })).toHaveAttribute('aria-pressed', 'true');
    target.remove();
  });
});
