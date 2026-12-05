import { useQuery } from '@tanstack/react-query';
import * as api from '../api/client';

export function useGames(season: number, week: number) {
  return useQuery({
    queryKey: ['games', season, week],
    queryFn: () => api.getGames(season, week),
    enabled: !!season && !!week,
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
  });
}

export function useGameInfo(gameId: string) {
  return useGame(gameId);
}

export function useGameInjuries(gameId: string) {
  return useQuery({
    queryKey: ['gameInjuries', gameId],
    queryFn: () => api.getGameInjuries(gameId),
    enabled: !!gameId,
  });
}

export function useGameWeather(gameId: string) {
  return useQuery({
    queryKey: ['gameWeather', gameId],
    queryFn: () => api.getGameWeather(gameId),
    enabled: !!gameId,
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
