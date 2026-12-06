interface TeamSwatchProps {
  color: string;
  hatched: boolean;
  size?: number;
  label?: string;
}

/** Team color chip. The away team is hatched so color is never the only signal. */
export function TeamSwatch({ color, hatched, size = 12, label }: TeamSwatchProps) {
  const style = hatched
    ? {
        background: `repeating-linear-gradient(135deg, ${color} 0 2px, transparent 2px 4px)`,
        boxShadow: `inset 0 0 0 1.5px ${color}`,
      }
    : { background: color };
  const name = `${label ?? 'Team'}${hatched ? ', hatched' : ''}`;
  return (
    <span
      role="img"
      aria-label={name}
      className="inline-block shrink-0 rounded-sm"
      style={{ width: size, height: size, ...style }}
    />
  );
}
