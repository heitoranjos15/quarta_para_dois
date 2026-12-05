import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { InGameInjuries, InjuryReport as Report, ReportedPlayer } from '../../api/types';
import { InjuryReport } from './InjuryReport';

const empty: Report = { status: 'available', home: [], away: [] };

function renderReport(report: Report, inGame: InGameInjuries | null = null) {
  return render(<InjuryReport report={report} inGame={inGame} homeTeam="GB" awayTeam="DAL" />);
}

const player = (name: string, report_status: string, practice_status = ''): ReportedPlayer => ({
  name,
  position: 'LB',
  injury: 'Hip',
  report_status,
  practice_status,
});

describe('InjuryReport', () => {
  it('says not available, not "not published", when the source failed', () => {
    renderReport({ ...empty, status: 'not_available' });

    expect(screen.getByText('Not available')).toBeInTheDocument();
    expect(screen.queryByText(/not published/i)).not.toBeInTheDocument();
  });

  it('says the report is not published yet', () => {
    renderReport({ ...empty, status: 'not_published' });

    expect(screen.getByText('Injury report not published yet')).toBeInTheDocument();
  });

  it('lists players by team with report status, falling back to practice status', () => {
    renderReport({
      status: 'available',
      home: [
        { name: 'Cobie Durant', position: 'CB', injury: 'Hamstring', report_status: 'Out', practice_status: 'Did not participate' },
      ],
      away: [
        { name: 'Practice Only', position: 'WR', injury: 'Knee', report_status: '', practice_status: 'Limited' },
      ],
    });

    expect(screen.getByText('Injury report')).toBeInTheDocument();
    expect(screen.getByText('Cobie Durant')).toBeInTheDocument();
    expect(screen.getByText('Out')).toBeInTheDocument();
    expect(screen.queryByText('Did not participate')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show 1 practice-only players' }));
    expect(screen.getByText('Limited')).toBeInTheDocument();
    expect(screen.getByText('GB')).toBeInTheDocument();
    expect(screen.getByText('DAL')).toBeInTheDocument();
  });

  describe('with a full report', () => {
    const gb = [
      ...['A', 'B', 'C', 'D'].map((n) => player(`Out ${n}`, 'Out', 'Did not participate')),
      player('Doubt One', 'Doubtful', 'Limited'),
      player('Saivion Cisse', 'Questionable', 'Limited'),
      ...['B', 'C', 'D', 'E'].map((n) => player(`Quest ${n}`, 'Questionable', 'Limited')),
      ...['P', 'Q', 'R', 'S'].map((n) => player(`Practice ${n}`, '', 'Limited')),
    ];
    const report: Report = { status: 'available', home: gb, away: [] };
    const inGame: InGameInjuries = {
      home: [{ player: 'S.Cisse', quarter: 4, clock: '8:09', returned: false, return_quarter: 0, return_clock: '' }],
      away: [],
    };

    it('summarizes the counts, leaving zero counts out', () => {
      renderReport(report);

      expect(screen.getByText('4 out · 1 doubtful · 5 questionable · 4 practice only')).toBeInTheDocument();
      expect(screen.queryByText(/0 /)).not.toBeInTheDocument();
    });

    it('marks each status with a shape and the word', () => {
      renderReport(report);

      expect(screen.getAllByText('Out')).toHaveLength(4);
      expect(screen.getAllByText('●').length).toBeGreaterThan(0);
      expect(screen.getByText('◕')).toBeInTheDocument();
      expect(screen.getAllByText('◑')).toHaveLength(5);
    });

    it('flags a player who was also hurt in the game', () => {
      renderReport(report, inGame);

      expect(screen.getByText(/hurt in game, Q4 8:09/)).toBeInTheDocument();
    });

    it('collapses practice-only players until asked', () => {
      renderReport(report);

      expect(screen.queryByText('Practice P')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Show 4 practice-only players' }));
      expect(screen.getByText('Practice P')).toBeInTheDocument();
    });

    it('matches through a Jr. suffix', () => {
      const r: Report = { status: 'available', home: [player('Marvin Harrison Jr.', 'Out')], away: [] };
      const g: InGameInjuries = {
        home: [{ player: 'M.Harrison', quarter: 2, clock: '3:00', returned: false, return_quarter: 0, return_clock: '' }],
        away: [],
      };
      renderReport(r, g);

      expect(screen.getByText(/hurt in game, Q2 3:00/)).toBeInTheDocument();
    });

    it('flags neither player when two share initial and surname', () => {
      const r: Report = { status: 'available', home: [player('Marcus Smith', 'Out'), player('Mike Smith', 'Questionable')], away: [] };
      const g: InGameInjuries = {
        home: [{ player: 'M.Smith', quarter: 2, clock: '3:00', returned: false, return_quarter: 0, return_clock: '' }],
        away: [],
      };
      renderReport(r, g);

      expect(screen.queryByText(/hurt in game/)).not.toBeInTheDocument();
    });
  });
});
