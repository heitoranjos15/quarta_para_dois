import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DriveDetail, DriveSummaryResponse } from '../../api/types';
import { DriveList } from './DriveList';

const drive = (drive_id: number, team: string, result: string, points: number): DriveDetail => ({
  drive_id,
  team,
  start_yardline: 75,
  end_yardline: 50,
  plays_count: 5,
  yards: 25,
  time_of_possession: '2:00',
  result,
  points,
  end_play_description: `end of drive ${drive_id}`,
  end_play_type: '',
  plays: [],
});

const TOTAL = { home: { drives: 0, points: 0, time_of_possession: '0:00', yards: 0 }, away: { drives: 0, points: 0, time_of_possession: '0:00', yards: 0 } };
const DATA: DriveSummaryResponse = {
  quarters: {
    1: { drives: [drive(1, 'DAL', 'PUNT', 0), drive(2, 'GB', 'TOUCHDOWN', 7)], total: TOTAL },
    3: { drives: [drive(11, 'DAL', 'TOUCHDOWN', 7), drive(12, 'GB', 'FIELD_GOAL', 3)], total: TOTAL },
  },
};

const renderList = (props: Partial<Parameters<typeof DriveList>[0]> = {}) =>
  render(
    <DriveList
      data={DATA}
      homeTeam="GB"
      awayTeam="DAL"
      gameScore={{ home: 10, away: 7 }}
      bigPlayDrives={new Set([2])}
      injuries={new Map([[1, [{ player: 'K.Turpin', team: 'DAL', at: 'Q1 15:00', back: null, elapsed: 0 }]]])}
      selection={null}
      {...props}
    />,
  );

/** The innermost element showing `text`, even when a number in it is wrapped in <em>. */
const scoreText = (text: string) => (_: string, el: Element | null) =>
  el?.textContent === text && ![...el.children].some((c) => c.textContent === text);

const row = (id: number) => document.getElementById(`drive-${id}`)!;

describe('DriveList', () => {
  const scrollIntoView = vi.fn();
  beforeEach(() => {
    Element.prototype.scrollIntoView = scrollIntoView;
  });
  afterEach(() => {
    scrollIntoView.mockReset();
    vi.unstubAllGlobals();
  });

  it('shows the running score after each drive', () => {
    renderList();
    expect(within(row(1)).getByText(scoreText('0–0'))).toBeInTheDocument();
    expect(within(row(2)).getByText(scoreText('0–7'))).toBeInTheDocument();
    expect(within(row(11)).getByText(scoreText('7–7'))).toBeInTheDocument();
    expect(within(row(12)).getByText(scoreText('7–10'))).toBeInTheDocument();
  });

  it('hides the running score when the drives do not add up to the game score', () => {
    // e.g. a pick-six or safety the offense's drive points don't carry
    renderList({ gameScore: { home: 17, away: 7 } });
    expect(screen.queryByText(scoreText('7–10'))).toBeNull();
    expect(screen.queryByText(scoreText('0–0'))).toBeNull();
  });

  it('tags the drives', () => {
    renderList();
    expect(within(row(2)).getByText('BIG PLAY')).toBeInTheDocument();
    expect(within(row(1)).getByText('Injury · K.Turpin (DAL)')).toBeInTheDocument();
  });

  it('opens, highlights and centers the selected drive, even in a closed quarter', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(prefers-reduced-motion: reduce)' }));
    const { rerender } = renderList();
    expect(screen.queryByText(/end of drive 11/)).toBeNull();

    rerender(
      <DriveList
        data={DATA}
        homeTeam="GB"
        awayTeam="DAL"
        gameScore={{ home: 10, away: 7 }}
        bigPlayDrives={new Set()}
        injuries={new Map()}
        selection={{ driveId: 11, token: 1 }}
      />,
    );

    expect(screen.getByText(/end of drive 11/)).toBeVisible();
    expect(row(11)).toHaveAttribute('aria-current', 'true');
    expect(row(12)).not.toHaveAttribute('aria-current');
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'auto' });
    expect(scrollIntoView.mock.contexts[0]).toBe(row(11));
  });
});
