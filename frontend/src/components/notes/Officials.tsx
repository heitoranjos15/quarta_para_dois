import type { Official } from '../../api/types';
import { Muted, Section } from './Section';

export function Officials({ officials }: { officials: Official[] }) {
  const referee = officials.find((o) => o.position === 'Referee');
  return (
    <Section title="Referee">
      {officials.length === 0 ? (
        <Muted>Not announced yet</Muted>
      ) : (
        <>
          {referee && <p className="font-medium">{referee.name}</p>}
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-[var(--text-secondary)]">Full crew</summary>
            <ul className="mt-2 space-y-1">
              {[...officials]
                .sort((a, b) => Number(b === referee) - Number(a === referee))
                .map((o) => (
                  <li key={`${o.position}-${o.name}`} className="flex gap-2">
                    <span className="font-medium">{o.name}</span>
                    <span className="text-[var(--text-secondary)]">{o.position}</span>
                  </li>
                ))}
            </ul>
          </details>
        </>
      )}
    </Section>
  );
}
