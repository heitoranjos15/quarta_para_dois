import type { ReactNode } from 'react';

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card p-6">
      <h3 className="text-lg font-semibold text-nfl-dark dark:text-nfl-light mb-4">{title}</h3>
      {children}
    </section>
  );
}

export function Muted({ children }: { children: ReactNode }) {
  return <p className="text-[var(--text-secondary)]">{children}</p>;
}
