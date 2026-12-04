import type { GameDetail } from '../../api/types';
import { roofLabel, surfaceLabel } from './labels';
import { Section } from './Section';

export function Venue({ game, roofPending }: { game: GameDetail; roofPending: boolean }) {
  const fields: [string, string][] = [
    ['Stadium', game.stadium || 'Not available'],
    ['Roof', roofLabel(game.roof ?? '', game.indoor, roofPending)],
    ['Surface', surfaceLabel(game.surface ?? '')],
  ];
  return (
    <Section title="Venue">
      <div className="grid gap-4 md:grid-cols-3">
        {fields.map(([label, value]) => (
          <div key={label}>
            <p className="text-sm text-[var(--text-secondary)]">{label}</p>
            <p className="font-medium">{value}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}
