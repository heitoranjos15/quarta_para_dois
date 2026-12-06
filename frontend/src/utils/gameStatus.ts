import type { Game } from '../api/types';

const kickoffFormat = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
});

/** "Final", "Q3 4:12", "Halftime", "End of Q3", or the kickoff time in the viewer's zone. */
export function statusText(game: Game): string {
  if (game.status === 'final') return 'Final';
  if (game.status === 'in_progress') {
    if (!game.period) return 'Live';
    const period = game.period >= 5 ? 'OT' : `Q${game.period}`;
    if (game.clock === '0:00') return game.period === 2 ? 'Halftime' : `End of ${period}`;
    return `${period}${game.clock ? ` ${game.clock}` : ''}`;
  }
  if (!game.kickoff) return 'Kickoff time not available';
  const date = new Date(game.kickoff);
  return isNaN(date.getTime()) ? 'Kickoff time not available' : kickoffFormat.format(date);
}
