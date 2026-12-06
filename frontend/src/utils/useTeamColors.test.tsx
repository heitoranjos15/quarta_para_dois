import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useTeamColors } from './teamColors';

const game = {
  home_color: { primary: '204e32', alternate: 'ffb612' },
  away_color: { primary: '002a5c', alternate: 'b0b7bc' },
};

describe('useTeamColors', () => {
  afterEach(() => document.documentElement.classList.remove('dark'));

  it('re-resolves when the dark class toggles', async () => {
    const { result } = renderHook(() => useTeamColors(game));
    expect(result.current).toEqual({ home: '#204e32', away: '#002a5c' });

    await act(async () => {
      document.documentElement.classList.add('dark');
    });
    expect(result.current).toEqual({ home: '#ffb612', away: '#b0b7bc' });
  });
});
