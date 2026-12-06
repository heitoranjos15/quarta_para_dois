import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { DriveDetail, PlayDetail } from '../../api/types';
import { DriveItem } from './DriveItem';
import { injuriesByDrive } from './driveInjuries';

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

const TURPIN = { player: 'K.Turpin', team: 'DAL', at: 'Q1 15:00', back: null, elapsed: 0 };
const LLOYD = { player: 'M.Lloyd', team: 'GB', at: 'Q1 1:53', back: 'Q2 12:44', elapsed: 787 };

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

describe('DriveItem injury play', () => {
  // DAL @ GB: a play at an elapsed regulation second (game_seconds_remaining = 3600 − elapsed).
  const at = (play_id: number, drive_id: number, elapsed: number, description: string): PlayDetail =>
    ({
      ...PLAY,
      play_id,
      drive_id,
      description,
      quarter: Math.floor(elapsed / 900) + 1,
      game_seconds_remaining: 3600 - elapsed,
    }) as PlayDetail;
  const D1 = [at(1, 1, 0, 'DAL kickoff return'), at(2, 1, 200, 'DAL punt')];
  const D4 = [at(41, 4, 760, 'Love pass short'), at(42, 4, 780, 'Jacobs run left'), at(43, 4, 800, 'Love pass deep')];
  const drives = [
    { ...DRIVE, drive_id: 1, team: 'DAL', plays: D1 },
    { ...DRIVE, drive_id: 4, team: 'GB', plays: D4 },
  ];
  // M.Lloyd hurt at Q1 1:53 = elapsed 787, during drive 4: the last play at or before it is Jacobs's run.
  const tags = injuriesByDrive(drives, [...D1, ...D4], { home: [{ player: 'M.Lloyd', quarter: 1, clock: '1:53', returned: true, return_quarter: 2, return_clock: '12:44' }], away: [] }, { home: 'GB', away: 'DAL' });

  it('flags M.Lloyd on the matching play inside his drive and on no other play', () => {
    for (const d of drives) {
      render(<DriveItem drive={d} bigPlay={false} injuries={tags.get(d.drive_id) ?? []} score={null} selection={null} />);
    }
    for (const b of screen.getAllByRole('button')) fireEvent.click(b);

    const flags = screen.getAllByText('Injury · M.Lloyd (GB)');
    expect(flags).toHaveLength(1);
    expect(flags[0].closest('[data-play-id]')).toHaveAttribute('data-play-id', '42');
  });
});
