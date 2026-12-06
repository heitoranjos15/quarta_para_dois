import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as api from '../api/client';
import type { Game } from '../api/types';
import { liveRefetchInterval } from '../utils/live';

/** The game already loaded by useGame, if any; keeps secondary queries in step with its live status. */
function cachedGame(queryClient: ReturnType<typeof useQueryClient>, gameId: string): Game[] | undefined {
  const game = queryClient.getQueryData<Game>(['game', gameId]);
  return game ? [game] : undefined;
}

export function useGames(season: number, week: number) {
  return useQuery({
    queryKey: ['games', season, week],
    queryFn: () => api.getGames(season, week),
    enabled: !!season && !!week,
    refetchInterval: (query) => liveRefetchInterval(query.state.data),
  });
}

export function useWeeks(season: number) {
  return useQuery({
    queryKey: ['weeks', season],
    queryFn: () => api.getWeeks(season),
    enabled: !!season,
  });
}

export function useSeasons() {
  return useQuery({
    queryKey: ['seasons'],
    queryFn: api.getSeasons,
  });
}

export function useGame(gameId: string) {
  return useQuery({
    queryKey: ['game', gameId],
    queryFn: () => api.getGame(gameId),
    enabled: !!gameId,
    refetchInterval: (query) => liveRefetchInterval(query.state.data ? [query.state.data] : undefined),
  });
}

export function useGameInfo(gameId: string) {
  return useGame(gameId);
}

export function useGameInjuries(gameId: string) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ['gameInjuries', gameId],
    queryFn: () => api.getGameInjuries(gameId),
    enabled: !!gameId,
    refetchInterval: () => liveRefetchInterval(cachedGame(queryClient, gameId)),
  });
}

export function useGameWeather(gameId: string) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ['gameWeather', gameId],
    queryFn: () => api.getGameWeather(gameId),
    enabled: !!gameId,
    refetchInterval: () => liveRefetchInterval(cachedGame(queryClient, gameId)),
  });
}

export function useBoxScore(gameId: string) {
  return useQuery({
    queryKey: ['boxScore', gameId],
    queryFn: () => api.getBoxScore(gameId),
    enabled: !!gameId,
  });
}

export function useCalendar(season: number) {
  return useQuery({
    queryKey: ['calendar', season],
    queryFn: () => api.getCalendar(season),
    enabled: !!season,
  });
}

export function useCurrentWeek() {
  return useQuery({
    queryKey: ['currentWeek'],
    queryFn: api.getCurrentWeek,
  });
}
