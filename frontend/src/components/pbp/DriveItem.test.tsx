import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { DriveDetail, PlayDetail } from '../../api/types';
import { DriveItem } from './DriveItem';

const PLAY = {
  play_id: 11,
  down: 3,
  distance: 7,
  play_type: 'pass',
  description: 'Prescott pass incomplete',
  epa: -0.84,
} as PlayDetail;

const DRIVE: DriveDetail = {
  drive_id: 1,
  team: 'DAL',
  start_yardline: 75,
  end_yardline: 56,
  plays_count: 9,
  yards: 19,
  time_of_possession: '3:47',
  result: 'PUNT',
  points: 0,
  end_play_description: 'B.Anger punts 45 yards',
  end_play_type: 'punt',
  plays: [PLAY],
};

/** The innermost element showing `text`, even when a number in it is wrapped in <em>. */
const scoreText = (text: string) => (_: string, el: Element | null) =>
  el?.textContent === text && ![...el.children].some((c) => c.textContent === text);

const TURPIN = { player: 'K.Turpin', team: 'DAL', at: 'Q1 15:00', back: null };
const LLOYD = { player: 'M.Lloyd', team: 'GB', at: 'Q1 1:53', back: 'Q2 12:44' };

describe('DriveItem', () => {
  it('shows the result word next to the dot', () => {
    render(<DriveItem drive={DRIVE} bigPlay={false} injuries={[]} score={null} selection={null} />);
    expect(screen.getByText('Punt')).toBeInTheDocument();
    expect(screen.getByText('9 plays, 19 yds, 3:47')).toBeInTheDocument();
  });

  it('tags big plays and injuries', () => {
    render(<DriveItem drive={DRIVE} bigPlay injuries={[TURPIN, LLOYD]} score={null} selection={null} />);
    expect(screen.getByText('BIG PLAY')).toBeInTheDocument();
    expect(screen.getByText('Injury · K.Turpin (DAL)')).toHaveAttribute('title', 'Injured Q1 15:00');
    expect(screen.getByText('Injury · M.Lloyd (GB) · back Q2 12:44')).toHaveAttribute('title', 'Injured Q1 1:53');
  });

  it('has no tags when there is nothing to tag', () => {
    render(<DriveItem drive={DRIVE} bigPlay={false} injuries={[]} score={null} selection={null} />);
    expect(screen.queryByText('BIG PLAY')).toBeNull();
    expect(screen.queryByText(/Injury/)).toBeNull();
  });

  it('shows the score after the drive, away first, emphasizing the team that scored', () => {
    render(
      <DriveItem
        drive={{ ...DRIVE, team: 'GB', result: 'TOUCHDOWN', points: 7 }}
        bigPlay={false}
        injuries={[]}
        score={{ away: 0, home: 7, scorer: 'home' }}
        selection={null}
      />,
    );
    const score = screen.getByText(scoreText('0–7'));
    expect(score.querySelector('em')).toHaveTextContent('7');
  });

  it('opens to the plays with EPA', () => {
    render(<DriveItem drive={DRIVE} bigPlay={false} injuries={[]} score={null} selection={null} />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('Prescott pass incomplete')).toBeInTheDocument();
    expect(screen.getByText('EPA: -0.8')).toBeInTheDocument();
  });
});
