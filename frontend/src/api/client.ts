import ky from 'ky';
import type {
  Game,
  GameDetail,
  GameInjuries,
  GameWeather,
  BoxScore,
  CalendarWeek,
  CurrentWeek,
  PodcastAction,
  PodcastResponse,
  TeamComparisonStatsAPI,
  PlayByPlayResponseAPI,
  DriveSummaryResponseAPI,
  APIResponse,
} from './types';
import {
  mapTeamComparisonStats,
  mapPlayDetail,
  mapDriveSummary,
} from './types';

const api = ky.create({
  prefixUrl: import.meta.env.VITE_API_URL || 'http://localhost:8080',
  timeout: 60000, // free hosting sleeps when idle; waking takes up to ~1 min
  retry: 1,
});

const extractData = <T,>(response: APIResponse<T>) => response.data;

export const getSeasons = () =>
  api.get('api/seasons').json<APIResponse<number[]>>().then(extractData);

export const getWeeks = (season: number) =>
  api.get(`api/seasons/${season}/weeks`).json<APIResponse<number[]>>().then(extractData);

export const getGames = (season: number, week: number) =>
  api
    .get(`api/seasons/${season}/weeks/${week}/games`)
    .json<APIResponse<Game[]>>()
    .then(extractData);

export const getGame = (gameId: string) =>
  api
    .get(`api/games/${gameId}`)
    .json<APIResponse<GameDetail>>()
    .then(extractData);

export const getGameStats = (gameId: string) =>
  api
    .get(`api/games/${gameId}/stats`)
    .json<APIResponse<TeamComparisonStatsAPI>>()
    .then(extractData)
    .then(mapTeamComparisonStats);

export const getPlays = (
  gameId: string,
  params?: { quarter?: number; drive?: number }
) =>
  api
    .get(`api/games/${gameId}/plays`, { searchParams: params })
    .json<APIResponse<PlayByPlayResponseAPI | PlayByPlayResponseAPI[]>>()
    .then(extractData)
    .then((response) => {
      // Handle both single quarter (when quarter param provided) and all quarters (array)
      const quarters = Array.isArray(response) ? response : [response];
      return quarters.flatMap((q) => q.plays.map(mapPlayDetail));
    });

export const getGameInjuries = (gameId: string) =>
  api
    .get(`api/games/${gameId}/injuries`)
    .json<APIResponse<GameInjuries>>()
    .then(extractData);

export const getGameWeather = (gameId: string) =>
  api
    .get(`api/games/${gameId}/weather`)
    .json<APIResponse<GameWeather>>()
    .then(extractData);

export const getDrives = (gameId: string) =>
  api
    .get(`api/games/${gameId}/drives`)
    .json<APIResponse<DriveSummaryResponseAPI>>()
    .then(extractData)
    .then(mapDriveSummary);

export const getBoxScore = (gameId: string) =>
  api
    .get(`api/games/${gameId}/boxscore`)
    .json<APIResponse<BoxScore>>()
    .then(extractData);

export const getCalendar = (season: number) =>
  api
    .get(`api/seasons/${season}/calendar`)
    .json<APIResponse<CalendarWeek[]>>()
    .then(extractData);

export const getCurrentWeek = () =>
  api.get('api/current-week').json<APIResponse<CurrentWeek>>().then(extractData);

export const getPodcast = (season: number, week: number) =>
  api.get(`api/podcast/${season}/${week}`).json<APIResponse<PodcastResponse>>().then(extractData);

// No retry: a repeated action (e.g. toggle_done) would undo itself.
export const postPodcastAction = (season: number, week: number, action: PodcastAction) =>
  api
    .post(`api/podcast/${season}/${week}/actions`, { json: action, retry: 0 })
    .json<APIResponse<PodcastResponse>>()
    .then(extractData);
