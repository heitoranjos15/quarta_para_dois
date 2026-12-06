import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TeamSwatch } from './TeamSwatch';

describe('TeamSwatch', () => {
  it('draws a hatch pattern only when hatched', () => {
    render(
      <>
        <TeamSwatch color="#002a5c" hatched label="DAL" />
        <TeamSwatch color="#204e32" hatched={false} label="GB" />
      </>,
    );
    expect(screen.getByRole('img', { name: /DAL/ }).getAttribute('style')).toContain('repeating-linear-gradient');
    expect(screen.getByRole('img', { name: /GB/ }).getAttribute('style')).not.toContain('repeating-linear-gradient');
  });

  it('says in its label whether it is hatched', () => {
    render(<TeamSwatch color="#002a5c" hatched label="DAL" />);
    expect(screen.getByRole('img', { name: 'DAL, hatched' })).toBeTruthy();
  });
});
