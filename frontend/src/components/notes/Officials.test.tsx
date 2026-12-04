import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Officials } from './Officials';

describe('Officials', () => {
  it('says Not announced yet when there are none', () => {
    render(<Officials officials={[]} />);

    expect(screen.getByText('Not announced yet')).toBeInTheDocument();
  });

  it('shows the referee first, then the crew', () => {
    render(
      <Officials
        officials={[
          { name: 'Craig Wrolstad', position: 'Referee' },
          { name: 'Jane Umpire', position: 'Umpire' },
        ]}
      />,
    );

    const names = screen.getAllByText(/Craig Wrolstad|Jane Umpire/).map((e) => e.textContent);
    expect(names[0]).toBe('Craig Wrolstad');
    expect(screen.getByText('Jane Umpire')).toBeInTheDocument();
  });
});
