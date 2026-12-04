import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { InjuryReport as Report } from '../../api/types';
import { InjuryReport } from './InjuryReport';

const empty: Report = { status: 'available', home: [], away: [] };

function renderReport(report: Report) {
  return render(<InjuryReport report={report} homeTeam="GB" awayTeam="DAL" />);
}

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
    expect(screen.getByText('Limited')).toBeInTheDocument();
    expect(screen.getByText('GB')).toBeInTheDocument();
    expect(screen.getByText('DAL')).toBeInTheDocument();
  });
});
