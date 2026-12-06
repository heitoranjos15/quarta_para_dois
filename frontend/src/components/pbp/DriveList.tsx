import { useState } from 'react';
import { ChevronIcon } from '../ui/ChevronIcon';
import { DriveItem } from './DriveItem';
import type { DriveScore, DriveSelection } from './DriveItem';
import type { InjuryTag } from './driveInjuries';
import type { QuarterDriveSummary, DriveSummaryResponse } from '../../api/types';

interface DriveListProps {
  data: DriveSummaryResponse | undefined;
  homeTeam: string;
  awayTeam: string;
  gameScore: { home: number | null; away: number | null };
  bigPlayDrives: Set<number>;
  injuries: Map<number, InjuryTag[]>;
  selection: DriveSelection | null;
  onSelectionHandled?: (token: number) => void;
}

/**
 * The score after each drive from the offense's drive points. Drive points miss defensive and
 * return scores, so when they don't add up to the game score there is no running score at all.
 */
function runningScores(
  quarters: QuarterDriveSummary[],
  homeTeam: string,
  gameScore: DriveListProps['gameScore'],
): Map<number, DriveScore> | null {
  const scores = new Map<number, DriveScore>();
  let home = 0;
  let away = 0;
  for (const d of quarters.flatMap((q) => q.drives)) {
    const side = d.team === homeTeam ? 'home' : 'away';
    if (side === 'home') home += d.points;
    else away += d.points;
    scores.set(d.drive_id, { home, away, scorer: d.points > 0 ? side : null });
  }
  return home === gameScore.home && away === gameScore.away ? scores : null;
}

export function DriveList({ data, homeTeam, awayTeam, gameScore, bigPlayDrives, injuries, selection, onSelectionHandled }: DriveListProps) {
  if (!data) {
    return <div className="card p-8 text-center text-ink-3">Loading drives...</div>;
  }

  const quarters = Object.keys(data.quarters)
    .map(Number)
    .sort((a, b) => a - b);
  const scores = runningScores(
    quarters.map((q) => data.quarters[q]),
    homeTeam,
    gameScore,
  );

  return (
    <div className="space-y-4">
      {scores && <p className="text-xs text-ink-3 text-right">{`Score after each drive, ${awayTeam}–${homeTeam}`}</p>}
      {quarters.map((quarter) => (
        <QuarterDriveAccordion
          key={quarter}
          quarter={quarter}
          summary={data.quarters[quarter]}
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          scores={scores}
          bigPlayDrives={bigPlayDrives}
          injuries={injuries}
          selection={selection}
          onSelectionHandled={onSelectionHandled}
        />
      ))}
    </div>
  );
}

interface QuarterDriveAccordionProps {
  quarter: number;
  summary: QuarterDriveSummary;
  homeTeam: string;
  awayTeam: string;
  scores: Map<number, DriveScore> | null;
  bigPlayDrives: Set<number>;
  injuries: Map<number, InjuryTag[]>;
  selection: DriveSelection | null;
  onSelectionHandled?: (token: number) => void;
}

function QuarterDriveAccordion({
  quarter,
  summary,
  homeTeam,
  awayTeam,
  scores,
  bigPlayDrives,
  injuries,
  selection,
  onSelectionHandled,
}: QuarterDriveAccordionProps) {
  const holdsSelection = summary.drives.some((d) => d.drive_id === selection?.driveId);
  const [open, setOpen] = useState(quarter <= 2 || holdsSelection);
  const [seen, setSeen] = useState(selection);
  const label = quarter >= 5 ? 'OT' : `Q${quarter}`; // overtime is quarter 5

  // A new selection in this quarter opens it, while rendering, so the drive is visible before it scrolls.
  if (selection !== seen) {
    setSeen(selection);
    if (holdsSelection) setOpen(true);
  }

  const homeTotal = summary.total?.home || { drives: 0, points: 0, time_of_possession: '0:00', yards: 0 };
  const awayTotal = summary.total?.away || { drives: 0, points: 0, time_of_possession: '0:00', yards: 0 };

  return (
    <details className="group" open={open}>
      <summary
        onClick={(e) => {
          e.preventDefault();
          setOpen(!open);
        }}
        className="flex flex-wrap items-center justify-between gap-2 p-3 bg-surface-2 border-b border-rule cursor-pointer list-none"
      >
        <h3 className="font-semibold text-ink">
          {label} <span className="text-sm font-normal text-ink-3">({summary.drives.length} drives)</span>
        </h3>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-3">
          <div className="flex items-center gap-2">
            <span className="font-medium text-ink">{homeTeam}</span>
            <span>{homeTotal.points} pts</span>
            <span>{homeTotal.time_of_possession}</span>
            <span>{homeTotal.yards} yds</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-medium text-ink">{awayTeam}</span>
            <span>{awayTotal.points} pts</span>
            <span>{awayTotal.time_of_possession}</span>
            <span>{awayTotal.yards} yds</span>
          </div>
          <ChevronIcon className={`motion-reduce:transition-none ${open ? 'rotate-180' : ''} text-ink-3`} />
        </div>
      </summary>
      <div className="py-2 space-y-1">
        {summary.drives.map((drive) => (
          <DriveItem
            key={drive.drive_id}
            drive={drive}
            bigPlay={bigPlayDrives.has(drive.drive_id)}
            injuries={injuries.get(drive.drive_id) ?? []}
            score={scores?.get(drive.drive_id) ?? null}
            selection={selection}
            onSelectionHandled={onSelectionHandled}
          />
        ))}
      </div>
    </details>
  );
}
