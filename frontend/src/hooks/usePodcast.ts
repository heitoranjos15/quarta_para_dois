import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as api from '../api/client';
import type { PodcastAction, PodcastResponse, PodcastState } from '../api/types';
import { EMPTY_PODCAST, applyAction, hasProgress } from '../components/podcast/podcastState';

const POLL_MS = 1000;

function strip(res: PodcastResponse): PodcastState {
  const { epoch, version, order, main, games, running, removed } = res;
  return { epoch, version, order, main, games, running, removed };
}

function readBackup(key: string): PodcastState | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as PodcastState) : null;
  } catch {
    return null;
  }
}

/**
 * The shared podcast-mode state of one week, kept in step with the other
 * host's screen by polling. Presses show at once and are then replaced by
 * the server's answer.
 */
export function usePodcast(season: number, week: number) {
  const storageKey = `podcast:${season}:${week}`;
  const offsetRef = useRef(0);
  const lastSavedAtRef = useRef(0); // when the last press reply arrived
  const shownRef = useRef<PodcastState | undefined>(undefined);
  const serverRef = useRef<PodcastState | undefined>(undefined); // last state the server confirmed
  const [shown, setShown] = useState<PodcastState | undefined>(undefined);
  const [saveError, setSaveError] = useState(false);
  const [lostProgress, setLostProgress] = useState<PodcastState | null>(null);

  const show = useCallback((s: PodcastState) => {
    shownRef.current = s;
    setShown(s);
  }, []);

  /**
   * Takes a state from the server unless the screen already shows a newer one
   * of the same record. A different epoch means the record was recreated, so
   * it is always taken.
   */
  const accept = useCallback(
    (res: PodcastResponse) => {
      const s = strip(res);
      const cur = shownRef.current;
      if (cur && s.epoch === cur.epoch && s.version < cur.version) return;
      serverRef.current = s;
      show(s);
      // A backup of another record with real progress: the server lost the
      // week. Keep the backup untouched until someone restores or dismisses.
      const backup = readBackup(storageKey);
      if (backup && backup.epoch && backup.epoch !== s.epoch && hasProgress(backup)) {
        setLostProgress(backup);
        return;
      }
      setLostProgress(null);
      if (s.epoch) localStorage.setItem(storageKey, JSON.stringify(s));
    },
    [show, storageKey],
  );

  const query = useQuery({
    queryKey: ['podcast', season, week],
    queryFn: async () => {
      const sent = Date.now();
      const res = await api.getPodcast(season, week);
      offsetRef.current = Date.parse(res.server_time) - (sent + Date.now()) / 2;
      return { res, sent };
    },
    enabled: !!season && !!week,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
    staleTime: 0,
  });

  useEffect(() => {
    // A poll sent before the last press was saved can only show an older state.
    if (query.data && query.data.sent >= lastSavedAtRef.current) accept(query.data.res);
  }, [query.data, query.dataUpdatedAt, accept]);

  const serverNow = useCallback(() => Date.now() + offsetRef.current, []);

  const act = useCallback(
    (action: PodcastAction) => {
      show(applyAction(shownRef.current ?? EMPTY_PODCAST, action, serverNow()));
      api.postPodcastAction(season, week, action).then(
        (res) => {
          lastSavedAtRef.current = Date.now();
          setSaveError(false);
          accept(res);
        },
        () => {
          // Not resent (a second toggle_done would undo the first); go back to what the server has.
          setSaveError(true);
          if (serverRef.current) show(serverRef.current);
        },
      );
    },
    [accept, season, serverNow, show, week],
  );

  const restore = useCallback(() => {
    if (lostProgress) act({ type: 'restore', state: lostProgress });
  }, [act, lostProgress]);

  const dismissLost = useCallback(() => {
    localStorage.removeItem(storageKey);
    setLostProgress(null);
    if (serverRef.current?.epoch) localStorage.setItem(storageKey, JSON.stringify(serverRef.current));
  }, [storageKey]);

  return { state: shown, serverNow, act, saveError, lostProgress, restore, dismissLost, isLoading: query.isLoading };
}
