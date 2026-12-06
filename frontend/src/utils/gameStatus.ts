import type { Game } from '../api/types';

const kickoffFormat = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
});

/** "Final", "Q3 4:12", or the kickoff time in the viewer's zone. */
export function statusText(game: Game): string {
  if (game.status === 'final') return 'Final';
  if (game.status === 'in_progress') {
    if (!game.period) return 'Live';
    return `${game.period >= 5 ? 'OT' : `Q${game.period}`}${game.clock ? ` ${game.clock}` : ''}`;
  }
  if (!game.kickoff) return 'Kickoff time not available';
  const date = new Date(game.kickoff);
  return isNaN(date.getTime()) ? 'Kickoff time not available' : kickoffFormat.format(date);
}
