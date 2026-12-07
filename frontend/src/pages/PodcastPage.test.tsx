import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Game, PodcastState } from '../api/types';
import { EMPTY_PODCAST } from '../components/podcast/podcastState';
import { PodcastPage } from './PodcastPage';

const game = (game_id: string, away_team: string, home_team: string, kickoff: string) =>
  ({ game_id, away_team, home_team, kickoff, status: 'final', home_score: 20, away_score: 10, season: 2026, week: 14 }) as Game;
const G1 = game('2026_14_DAL_GB', 'DAL', 'GB', '2026-12-07T18:00:00Z');
const G2 = game('2026_14_NE_CHI', 'NE', 'CHI', '2026-12-07T19:00:00Z');
const G3 = game('2026_14_SF_SEA', 'SF', 'SEA', '2026-12-07T20:00:00Z');

const actFn = vi.fn();
const restoreFn = vi.fn();
const dismissFn = vi.fn();
let podcast: { state: PodcastState; saveError: boolean; lostProgress: PodcastState | null };

vi.mock('../hooks/useGames', () => ({ useGames: () => ({ data: [G1, G2, G3], isLoading: false }) }));
vi.mock('../hooks/usePodcast', () => ({
  usePodcast: () => ({
    ...podcast,
    serverNow: () => Date.parse('2026-12-07T21:00:00Z'),
    act: actFn,
    restore: restoreFn,
    dismissLost: dismissFn,
    isLoading: false,
  }),
}));
vi.mock('../components/ui/ThemeToggle', () => ({ ThemeToggle: () => null }));

const open = () =>
  render(
    <MemoryRouter initialEntries={['/season/2026/week/14/podcast']}>
      <Routes>
        <Route path="/season/:season/week/:week/podcast" element={<PodcastPage />} />
      </Routes>
    </MemoryRouter>,
  );

const cards = () => screen.getAllByRole('listitem');

beforeEach(() => {
  actFn.mockReset();
  restoreFn.mockReset();
  podcast = { state: { ...EMPTY_PODCAST, version: 1 }, saveError: false, lostProgress: null };
});

describe('PodcastPage', () => {
  it('shows only visible games, in running order', () => {
    podcast.state = { ...podcast.state, order: [G3.game_id], removed: [G2.game_id] };
    open();
    expect(cards().map((c) => within(c).getByTestId('matchup').textContent)).toEqual(['SF @ SEA', 'DAL @ GB']);
  });

  it('plays a game', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Play NE @ CHI' }));
    expect(actFn).toHaveBeenCalledWith({ type: 'game_play', game_id: G2.game_id });
  });

  it('shows pause on the running game', () => {
    podcast.state = {
      ...podcast.state,
      running: G2.game_id,
      games: { [G2.game_id]: { elapsed_ms: 0, started_at: '2026-12-07T20:59:00Z', done: false } },
    };
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Pause NE @ CHI' }));
    expect(actFn).toHaveBeenCalledWith({ type: 'game_pause', game_id: G2.game_id });
    expect(screen.queryByRole('button', { name: 'Play NE @ CHI' })).toBeNull();
    expect(within(cards()[1]).getByText('1:00')).toBeInTheDocument();
  });

  it('marks a game talked about', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Mark DAL @ GB talked about' }));
    expect(actFn).toHaveBeenCalledWith({ type: 'toggle_done', game_id: G1.game_id });
  });

  it('moves games and disables the edges', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Move NE @ CHI up' }));
    expect(actFn).toHaveBeenCalledWith({ type: 'reorder', order: [G2.game_id, G1.game_id, G3.game_id] });
    expect(screen.getByRole('button', { name: 'Move DAL @ GB up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move SF @ SEA down' })).toBeDisabled();
  });

  it('asks before ending the episode', () => {
    podcast.state = {
      ...podcast.state,
      games: {
        [G1.game_id]: { elapsed_ms: 0, started_at: null, done: true },
        [G2.game_id]: { elapsed_ms: 0, started_at: null, done: true },
      },
    };
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    open();
    fireEvent.click(screen.getByRole('button', { name: 'End' }));
    expect(confirm).toHaveBeenCalledWith('End this episode? 2 checked games will be removed.');
    expect(actFn).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'End' }));
    expect(actFn).toHaveBeenCalledWith({ type: 'reset' });
  });

  it('asks before resetting the week', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(confirm).toHaveBeenCalledWith('Reset this week? All games come back and every timer goes to 0:00.');
    expect(actFn).toHaveBeenCalledWith({ type: 'clear' });
  });

  it('runs the main timer', () => {
    podcast.state = { ...podcast.state, main: { elapsed_ms: 3_725_000, started_at: null } };
    open();
    expect(screen.getByTestId('main-timer')).toHaveTextContent('1:02:05');
    fireEvent.click(screen.getByRole('button', { name: 'Start main timer' }));
    expect(actFn).toHaveBeenCalledWith({ type: 'main_play' });
  });

  it('shows the save error', () => {
    podcast.saveError = true;
    open();
    expect(screen.getByText('Not saved — try again')).toBeInTheDocument();
  });

  it('offers a restore when the server lost the week', () => {
    podcast.lostProgress = { ...EMPTY_PODCAST, version: 4 };
    open();
    expect(screen.getByText("The server lost this week's progress — Restore from this screen?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    expect(restoreFn).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(dismissFn).toHaveBeenCalled();
  });

  it('opens game details in a new tab', () => {
    open();
    const link = screen.getByRole('link', { name: 'Details for NE @ CHI' });
    expect(link).toHaveAttribute('href', '/game/2026_14_NE_CHI');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('links back to the week', () => {
    open();
    expect(screen.getByRole('link', { name: 'Exit podcast mode' })).toHaveAttribute('href', '/season/2026/week/14');
  });
});
