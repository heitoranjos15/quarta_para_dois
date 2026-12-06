import { useEffect, useRef, useState } from 'react';
import { ChevronIcon } from '../ui/ChevronIcon';
import type { DriveDetail, PlayDetail } from '../../api/types';
import { epaColor, formatEPA } from '../../utils/epa';
import { injuryPlays } from './driveInjuries';
import type { InjuryTag } from './driveInjuries';

/**
 * A request to open a drive. Each request carries a new token, so the same drive can be asked for again.
 * A selection is consumed once: the drive reports its token as handled and the page drops the selection,
 * so a drive mounted later (back from another tab or view) neither scrolls nor opens again.
 */
export interface DriveSelection {
  driveId: number;
  token: number;
}

/** The score after a drive. `scorer` is the side that scored on it, if any. */
export interface DriveScore {
  away: number;
  home: number;
  scorer: 'home' | 'away' | null;
}

interface DriveItemProps {
  drive: DriveDetail;
  bigPlay: boolean;
  injuries: InjuryTag[];
  score: DriveScore | null;
  selection: DriveSelection | null;
  onSelectionHandled?: (token: number) => void;
}

const RESULTS: Record<string, { word: string; dot: string }> = {
  TOUCHDOWN: { word: 'Touchdown', dot: 'bg-result-td' },
  FIELD_GOAL: { word: 'Field goal', dot: 'bg-result-fg' },
  PUNT: { word: 'Punt', dot: 'bg-result-punt' },
  MISSED_FIELD_GOAL: { word: 'Missed field goal', dot: 'bg-result-to' },
  INTERCEPTION: { word: 'Interception', dot: 'bg-result-to' },
  FUMBLE_LOST: { word: 'Fumble lost', dot: 'bg-result-to' },
  DOWNS: { word: 'Downs', dot: 'bg-result-downs' },
  SAFETY: { word: 'Safety', dot: 'bg-result-downs' },
  END_OF_HALF: { word: 'End of half', dot: 'bg-result-end' },
  END_OF_GAME: { word: 'End of game', dot: 'bg-result-end' },
};

function resultOf(result: string) {
  return (
    RESULTS[result] ?? {
      word: result.charAt(0) + result.slice(1).toLowerCase().replace(/_/g, ' '),
      dot: 'bg-result-punt',
    }
  );
}

function scrollBehavior(): ScrollBehavior {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'auto' : 'smooth';
}

export function DriveItem({ drive, bigPlay, injuries, score, selection, onSelectionHandled }: DriveItemProps) {
  const selected = selection?.driveId === drive.drive_id;
  const [expanded, setExpanded] = useState(selected);
  const [highlighted, setHighlighted] = useState(selected);
  const [seen, setSeen] = useState(selection);
  const rowRef = useRef<HTMLDivElement>(null);
  const result = resultOf(drive.result);
  const injuredOn = injuryPlays(drive.plays, injuries);

  // A new selection of this drive opens it, adjusting state while rendering so it is open before the scroll.
  // A selection that goes away (consumed) leaves the drive as it is.
  if (selection !== seen) {
    setSeen(selection);
    if (selection) {
      setHighlighted(selected);
      if (selected) setExpanded(true);
    }
  }

  useEffect(() => {
    if (!selection || !selected) return;
    rowRef.current?.scrollIntoView({ block: 'center', behavior: scrollBehavior() });
    onSelectionHandled?.(selection.token);
  }, [selection, selected, onSelectionHandled]);

  return (
    <div
      ref={rowRef}
      id={`drive-${drive.drive_id}`}
      aria-current={highlighted ? 'true' : undefined}
      className={`rounded-md border-b border-grid ${highlighted ? 'bg-[color-mix(in_srgb,var(--accent)_14%,transparent)]' : ''}`}
    >
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className="w-full grid grid-cols-[2.75rem_minmax(0,1fr)_auto] items-center gap-3 px-2 py-2.5 text-left"
      >
        <span className="text-center font-bold text-ink">{drive.team}</span>
        <span className="flex flex-col gap-0.5 min-w-0">
          <span className="flex flex-wrap items-center gap-2 font-semibold text-ink">
            <span aria-hidden="true" className={`inline-block w-[9px] h-[9px] rounded-full shrink-0 ${result.dot}`} />
            <span>{result.word}</span>
            {bigPlay && (
              <span className="text-[0.7rem] font-semibold tracking-wide text-accent border border-current rounded-full px-1.5">
                BIG PLAY
              </span>
            )}
            {injuries.map((j) => (
              <span
                key={`${j.player}-${j.at}`}
                title={`Injured ${j.at}`}
                className={INJURY_BADGE}
              >
                {`Injury · ${j.player} (${j.team})${j.back ? ` · back ${j.back}` : ''}`}
              </span>
            ))}
          </span>
          <small className="text-ink-3 text-[0.8rem] tabular-nums">
            {`${drive.plays_count} plays, ${drive.yards} yds, ${drive.time_of_possession}`}
          </small>
        </span>
        <span className="flex items-center gap-2">
          {score && <Score score={score} />}
          <ChevronIcon className={`motion-reduce:transition-none ${expanded ? 'rotate-180' : ''} text-ink-3`} />
        </span>
      </button>
      {expanded && (
        <div className="p-4 border-t border-grid bg-surface-2">
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {drive.plays.map((play) => (
              <DrivePlayRow key={play.play_id} play={play} injuries={injuredOn.get(play.play_id) ?? []} />
            ))}
            <div className="pt-2 border-t border-grid">
              <p className="text-xs text-ink-2 font-medium">END PLAY: {drive.end_play_description}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Score({ score }: { score: DriveScore }) {
  const num = (side: 'home' | 'away') =>
    score.scorer === side ? <em className="not-italic text-ink">{score[side]}</em> : score[side];
  return (
    <span className="font-semibold tabular-nums text-right text-ink-2">
      {num('away')}–{num('home')}
    </span>
  );
}

const INJURY_BADGE =
  "text-[0.7rem] font-semibold text-ink-2 border border-dashed border-current rounded-full px-1.5 whitespace-nowrap before:content-['✚_']";

function DrivePlayRow({ play, injuries }: { play: PlayDetail; injuries: InjuryTag[] }) {
  const playTypeIcon = getPlayTypeIcon(play.play_type);

  return (
    <div data-play-id={play.play_id} className="flex items-start gap-2 text-xs">
      <span className="w-10 font-mono text-ink-3">{play.down}&{play.distance}</span>
      <span className="w-6">{playTypeIcon}</span>
      <span className="flex-1 text-ink-2">
        {play.description}
        {injuries.map((j) => (
          <span key={`${j.player}-${j.at}`} title={`Injured ${j.at}`} className={`ml-2 inline-block ${INJURY_BADGE}`}>
            {`Injury · ${j.player} (${j.team})`}
          </span>
        ))}
      </span>
      <span className={`${epaColor(play.epa)} font-mono whitespace-nowrap`}>EPA: {formatEPA(play.epa)}</span>
    </div>
  );
}

function getPlayTypeIcon(playType: string) {
  switch (playType.toLowerCase()) {
    case 'pass':
      return '↗';
    case 'run':
      return '→';
    case 'punt':
      return '↑';
    case 'field_goal':
      return '☁';
    case 'kickoff':
      return '⚡';
    case 'extra_point':
      return '★';
    case 'qb_kneel':
      return '▼';
    case 'qb_spike':
      return '⏹';
    default:
      return '•';
  }
}
