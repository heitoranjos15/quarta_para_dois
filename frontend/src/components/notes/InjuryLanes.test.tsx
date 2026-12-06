import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { InGameInjuries, InGamePlayer } from '../../api/types';
import type { InjuryTag } from '../pbp/driveInjuries';
import { InjuryLanes } from './InjuryLanes';

const hurt = (player: string, quarter: number, clock: string, back?: [number, string]): InGamePlayer => ({
  player,
  quarter,
  clock,
  returned: !!back,
  return_quarter: back?.[0] ?? 0,
  return_clock: back?.[1] ?? '',
});

const inGame: InGameInjuries = {
  home: [hurt('M.Lloyd', 1, '1:53', [2, '12:44']), hurt('S.Cisse', 4, '8:09'), hurt('T.Kraft', 3, '5:00', [3, '1:00'])],
  away: [hurt('K.Turpin', 1, '15:00'), hurt('D.Winters', 2, '7:00')],
};

const tags = new Map<number, InjuryTag[]>([
  [4, [{ player: 'M.Lloyd', team: 'GB', at: 'Q1 1:53', back: 'Q2 12:44', elapsed: 787 }]],
  [9, [{ player: 'S.Cisse', team: 'GB', at: 'Q4 8:09', back: null, elapsed: 3111 }]],
]);

const renderLanes = (props: Partial<Parameters<typeof InjuryLanes>[0]> = {}) => {
  const onSelectDrive = vi.fn();
  const view = render(
    <InjuryLanes inGame={inGame} tags={tags} homeTeam="GB" awayTeam="DAL" hasOT={false} onSelectDrive={onSelectDrive} {...props} />,
  );
  return { onSelectDrive, ...view };
};

describe('InjuryLanes', () => {
  it('draws one dot per in-game injury', () => {
    renderLanes();

    expect(screen.getAllByTestId('injury-dot')).toHaveLength(5);
  });

  it('draws a return line only for players who came back', () => {
    renderLanes();

    const lines = screen.getAllByTestId('return-line').map((l) => l.getAttribute('data-player'));
    expect(lines.sort()).toEqual(['M.Lloyd', 'T.Kraft']);
  });

  it('opens the drive when a matched dot is clicked', () => {
    const { onSelectDrive } = renderLanes();

    fireEvent.click(screen.getByRole('button', { name: /M\.Lloyd/ }));

    expect(onSelectDrive).toHaveBeenCalledWith(4);
  });

  it('leaves an injury with no matching drive as a plain dot', () => {
    renderLanes();

    expect(screen.queryByRole('button', { name: /Kraft/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Cisse/ })).toBeInTheDocument();
  });

  it('renders nothing when the in-game data is null', () => {
    const { container } = renderLanes({ inGame: null });

    expect(container).toBeEmptyDOMElement();
  });

  it('says so when nobody was hurt', () => {
    renderLanes({ inGame: { home: [], away: [] } });

    expect(screen.getByText('No in-game injuries in the play-by-play')).toBeInTheDocument();
    expect(screen.queryByTestId('injury-dot')).not.toBeInTheDocument();
  });

  it('adds an OT tick only when the game went to overtime or an injury was in OT', () => {
    const { unmount } = renderLanes();
    expect(screen.queryAllByText('OT')).toHaveLength(0);
    unmount();

    renderLanes({ hasOT: true });
    expect(screen.getAllByText('OT').length).toBeGreaterThan(0);
  });

  it('adds the OT tick for an injury in overtime', () => {
    renderLanes({ inGame: { home: [hurt('A.B', 5, '5:00')], away: [] } });

    expect(screen.getAllByText('OT').length).toBeGreaterThan(0);
  });
});
