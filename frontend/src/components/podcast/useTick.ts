import { useEffect, useState } from 'react';

/** Re-renders the calling component every `ms` so running timers move. */
export function useTick(ms: number): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
}
