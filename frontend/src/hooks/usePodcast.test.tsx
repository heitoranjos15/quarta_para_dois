import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../api/client';
import type { PodcastResponse, PodcastState } from '../api/types';
import { EMPTY_PODCAST } from '../components/podcast/podcastState';
import { usePodcast } from './usePodcast';

vi.mock('../api/client', () => ({ getPodcast: vi.fn(), postPodcastAction: vi.fn() }));
const getPodcast = vi.mocked(api.getPodcast);
const postPodcastAction = vi.mocked(api.postPodcastAction);

const KEY = 'podcast:2026:14';
const A = '2026_14_DAL_GB';
const resp = (patch: Partial<PodcastState>, serverOffsetMs = 0): PodcastResponse => ({
  ...EMPTY_PODCAST,
  ...patch,
  server_time: new Date(Date.now() + serverOffsetMs).toISOString(),
});

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const render = () => renderHook(() => usePodcast(2026, 14), { wrapper });
const refetch = () => act(() => client.refetchQueries({ queryKey: ['podcast', 2026, 14] }));

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  localStorage.clear();
  getPodcast.mockReset();
  postPodcastAction.mockReset();
});
afterEach(() => client.clear());

describe('usePodcast', () => {
  it('computes offset from server_time', async () => {
    getPodcast.mockImplementation(async () => resp({ version: 1 }, 10_000));
    const { result } = render();
    await waitFor(() => expect(result.current.state?.version).toBe(1));
    expect(Math.abs(result.current.serverNow() - Date.now() - 10_000)).toBeLessThan(50);
  });

  it('ignores an older poll', async () => {
    getPodcast.mockResolvedValueOnce(resp({ version: 5 })).mockResolvedValue(resp({ version: 4 }));
    const { result } = render();
    await waitFor(() => expect(result.current.state?.version).toBe(5));
    await refetch();
    expect(getPodcast).toHaveBeenCalledTimes(2);
    expect(result.current.state?.version).toBe(5);
  });

  it('saves each server state locally', async () => {
    getPodcast.mockResolvedValue(resp({ version: 3, removed: [A] }));
    const { result } = render();
    await waitFor(() => expect(result.current.state?.version).toBe(3));
    expect(JSON.parse(localStorage.getItem(KEY)!).removed).toEqual([A]);
  });

  it('accepts version 0 and flags lost progress', async () => {
    const stored: PodcastState = { ...EMPTY_PODCAST, version: 9, games: { [A]: { elapsed_ms: 0, started_at: null, done: true } } };
    localStorage.setItem(KEY, JSON.stringify(stored));
    getPodcast.mockResolvedValueOnce(resp({ version: 9, games: stored.games })).mockResolvedValue(resp({ version: 0 }));
    postPodcastAction.mockResolvedValue(resp({ ...stored, version: 10 }));
    const { result } = render();
    await waitFor(() => expect(result.current.state?.version).toBe(9));
    await refetch();
    await waitFor(() => expect(result.current.state?.version).toBe(0));
    expect(result.current.lostProgress).toEqual(stored);

    act(() => result.current.restore());
    expect(postPodcastAction).toHaveBeenCalledWith(2026, 14, { type: 'restore', state: stored });
    await waitFor(() => expect(result.current.lostProgress).toBeNull());
  });

  it('does not flag after clear', async () => {
    localStorage.setItem(KEY, JSON.stringify({ ...EMPTY_PODCAST, version: 8, removed: [A] }));
    getPodcast.mockResolvedValue(resp({ version: 9 }));
    const { result } = render();
    await waitFor(() => expect(result.current.state?.version).toBe(9));
    expect(result.current.lostProgress).toBeNull();
  });

  it('act is optimistic', async () => {
    getPodcast.mockResolvedValue(resp({ version: 1 }));
    postPodcastAction.mockReturnValue(new Promise(() => {}));
    const { result } = render();
    await waitFor(() => expect(result.current.state?.version).toBe(1));
    act(() => result.current.act({ type: 'main_play' }));
    expect(result.current.state?.main.started_at).not.toBeNull();
    expect(postPodcastAction).toHaveBeenCalledWith(2026, 14, { type: 'main_play' });
  });

  it('saveError on failed POST, and the screen goes back to the server state', async () => {
    getPodcast.mockResolvedValue(resp({ version: 1 }));
    postPodcastAction.mockRejectedValue(new Error('down'));
    const { result } = render();
    await waitFor(() => expect(result.current.state?.version).toBe(1));
    act(() => result.current.act({ type: 'main_play' }));
    await waitFor(() => expect(result.current.saveError).toBe(true));
    expect(result.current.state?.main.started_at).toBeNull();
    expect(result.current.state?.version).toBe(1);
  });

  it('clears saveError after a successful POST', async () => {
    getPodcast.mockResolvedValue(resp({ version: 1 }));
    postPodcastAction.mockRejectedValueOnce(new Error('down')).mockResolvedValue(resp({ version: 2 }));
    const { result } = render();
    await waitFor(() => expect(result.current.state?.version).toBe(1));
    act(() => result.current.act({ type: 'main_play' }));
    await waitFor(() => expect(result.current.saveError).toBe(true));
    act(() => result.current.act({ type: 'main_play' }));
    await waitFor(() => expect(result.current.saveError).toBe(false));
    expect(result.current.state?.version).toBe(2);
  });
});
