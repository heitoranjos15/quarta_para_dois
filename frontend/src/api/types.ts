// '' when only games.csv is available and the game is past kickoff without a score.
export type GameStatus = 'scheduled' | 'in_progress' | 'final' | '';

export interface Game {
  game_id: string;
  espn_id: string;
  season: number;
  week: number;
  game_type: string;
  kickoff: string; // RFC3339 UTC, "" if unknown
  status: GameStatus;
  home_team: string;
  away_team: string;
  home_score: number | null;
  away_score: number | null;
  stadium: string;
  location: string;
  indoor: boolean;
  roof?: string;
  surface?: string;
  stadium_id?: string;
  home_record?: TeamRecord;
  away_record?: TeamRecord;
  linescore?: LineScore;
  broadcast?: string;
  leaders?: Leader[];
  odds?: Odds | null;
  home_color?: TeamColor;
  away_color?: TeamColor;
  period?: number; // only while in_progress; 5 = overtime
  clock?: string; // only while in_progress
}

export interface TeamRecord {
  total: string;
  home: string;
  away: string;
}

export interface LineScore {
  home: number[];
  away: number[];
}

export interface Leader {
  category: string; // pass | rush | rec
  scope: string; // season | game
  name: string;
  position: string;
  jersey: string;
  team: string;
  summary: string;
}

export interface TeamColor {
  primary: string; // hex without '#'
  alternate: string;
}

export interface CalendarWeek {
  week: number;
  label: string;
  start_date: string;
  end_date: string;
}

export interface CurrentWeek {
  season: number;
  week: number;
  season_type: number;
}

export interface BoxTeamStat {
  name: string;
  label: string;
  home: string;
  away: string;
}

export interface BoxAthlete {
  name: string;
  short_name: string;
  jersey: string;
  stats: string[];
  epa: number | null;
}

export interface BoxCategory {
  team: string;
  category: string;
  labels: string[];
  totals: string[];
  total_epa: number | null;
  athletes: BoxAthlete[];
}

export interface BoxScore {
  team_stats: BoxTeamStat[];
  players: BoxCategory[];
}

export interface TeamComparisonStats {
  home_team: string;
  away_team: string;
  home_offense: TeamUnitStats;
  home_defense: TeamUnitStats;
  away_offense: TeamUnitStats;
  away_defense: TeamUnitStats;
}

export interface TeamUnitStats {
  plays: number;
  epa_per_play: number;
  success_rate: number;
  pass_rate: number;
  rush_epa: number;
  pass_epa: number;
  red_zone_trips: number;
  red_zone_tds: number;
  red_zone_pct: number;
  third_down_pct: number;
  fourth_down_pct: number;
  time_of_possession: string;
  time_of_possession_seconds: number;
  explosive_plays: number;
  turnovers: number;
}

export interface TeamComparisonStatsAPI {
  home_team: string;
  away_team: string;
  home_offense: TeamUnitStatsAPI;
  home_defense: TeamUnitStatsAPI;
  away_offense: TeamUnitStatsAPI;
  away_defense: TeamUnitStatsAPI;
}

export interface TeamUnitStatsAPI extends Omit<TeamUnitStats, 'time_of_possession' | 'time_of_possession_seconds'> {
  time_of_possession_ns: number;
}

export function mapTeamComparisonStats(api: TeamComparisonStatsAPI): TeamComparisonStats {
  return {
    home_team: api.home_team,
    away_team: api.away_team,
    home_offense: mapTeamUnitStats(api.home_offense),
    home_defense: mapTeamUnitStats(api.home_defense),
    away_offense: mapTeamUnitStats(api.away_offense),
    away_defense: mapTeamUnitStats(api.away_defense),
  };
}

function mapTeamUnitStats({ time_of_possession_ns, ...api }: TeamUnitStatsAPI): TeamUnitStats {
  return {
    ...api,
    time_of_possession: formatTimeOfPossession(time_of_possession_ns),
    time_of_possession_seconds: Math.floor(time_of_possession_ns / 1_000_000_000),
  };
}

function formatTimeOfPossession(nanos: number): string {
  const totalSeconds = Math.floor(nanos / 1_000_000_000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

export interface PlayDetail {
  play_id: number;
  quarter: number;
  down: number;
  distance: number;
  yardline: number;
  play_type: string;
  description: string;
  epa: number | null;
  passer: string;
  receiver: string;
  rusher: string;
  tackler: string;
  is_scoring_play: boolean;
  drive_id: number;
  drive_play_count: number;
  drive_yards: number;
  drive_result: string;
  drive_top: string;
  yards_gained: number;
  game_seconds_remaining: number;
  posteam: string;
}

export interface PlayDetailAPI extends Omit<PlayDetail, 'drive_top'> {
  drive_top_ns: number;
}

export function mapPlayDetail({ drive_top_ns, ...api }: PlayDetailAPI): PlayDetail {
  return {
    ...api,
    play_type: api.play_type.toLowerCase(),
    drive_top: formatTimeOfPossession(drive_top_ns),
  };
}

export interface PlayByPlayResponseAPI {
  quarter: number;
  plays: PlayDetailAPI[];
  drives: DriveAPI[] | null;
}

export interface DriveAPI {
  drive_id: number;
  start_yardline: number;
  end_yardline: number;
  yards: number;
  play_count: number;
  result: string;
  top_ns: number;
}

export interface Official {
  name: string;
  position: string;
}

export interface OddsLine {
  open: number | null;
  close: number | null;
}

export interface OddsResult {
  favorite: string; // "" = pick'em
  favorite_won: boolean | null;
  spread: string; // covered | not_covered | push | ""
  total: string; // over | under | push
}

export interface Odds {
  provider: string;
  closed: boolean;
  spread: OddsLine; // the home team's line
  total: OddsLine;
  moneyline_home: OddsLine;
  moneyline_away: OddsLine;
  result: OddsResult | null;
}

export interface GameDetail extends Game {
  officials: Official[]; // [] until announced
  odds: Odds | null;
}

export interface ReportedPlayer {
  name: string;
  position: string;
  injury: string;
  report_status: string;
  practice_status: string;
}

export interface InjuryReport {
  status: 'available' | 'not_published' | 'not_available' | (string & {});
  home: ReportedPlayer[];
  away: ReportedPlayer[];
}

export interface InGamePlayer {
  player: string;
  quarter: number;
  clock: string;
  returned: boolean;
  return_quarter: number;
  return_clock: string;
}

export interface InGameInjuries {
  home: InGamePlayer[];
  away: InGamePlayer[];
}

export interface GameInjuries {
  report: InjuryReport;
  in_game: InGameInjuries | null;
}

export interface WeatherHour {
  time: string; // RFC3339 UTC
  condition: string;
  temperature_f: number;
  precipitation_in: number;
  snowfall_in: number;
  wind_mph: number;
  gusts_mph: number;
}

export interface GameWeather {
  status: 'available' | 'indoors' | 'not_yet' | 'not_available' | (string & {});
  source: 'forecast' | 'observed' | '' | (string & {});
  roof_pending: boolean;
  summary: string;
  hours: WeatherHour[];
}

export interface DriveDetail {
  drive_id: number;
  team: string;
  start_yardline: number;
  end_yardline: number;
  plays_count: number;
  yards: number;
  time_of_possession: string;
  result: string;
  points: number;
  end_play_description: string;
  end_play_type: string;
  plays: PlayDetail[];
}

export interface TeamDriveTotal {
  drives: number;
  points: number;
  time_of_possession: string;
  yards: number;
}

export interface QuarterDriveSummary {
  drives: DriveDetail[];
  total: {
    home: TeamDriveTotal;
    away: TeamDriveTotal;
  };
}

export interface DriveSummaryResponse {
  quarters: Record<number, QuarterDriveSummary>; // overtime is quarter 5
}

interface DriveDetailAPI extends Omit<DriveDetail, 'plays'> {
  plays: PlayDetailAPI[] | null;
}

interface QuarterDriveSummaryAPI {
  drives: DriveDetailAPI[] | null;
  total: QuarterDriveSummary['total'] | null;
}

export interface DriveSummaryResponseAPI {
  quarters: Record<number, QuarterDriveSummaryAPI> | null;
}

function mapQuarterDriveSummary(q: QuarterDriveSummaryAPI): QuarterDriveSummary {
  return {
    drives: (q.drives ?? []).map((d) => ({
      ...d,
      plays: (d.plays ?? []).map(mapPlayDetail),
    })),
    total: q.total ?? {
      home: { drives: 0, points: 0, time_of_possession: '0:00', yards: 0 },
      away: { drives: 0, points: 0, time_of_possession: '0:00', yards: 0 },
    },
  };
}

export function mapDriveSummary(api: DriveSummaryResponseAPI): DriveSummaryResponse {
  const quarters: Record<number, QuarterDriveSummary> = {};
  Object.entries(api.quarters ?? {}).forEach(([q, summary]) => {
    quarters[Number(q)] = mapQuarterDriveSummary(summary);
  });
  return { quarters };
}

export interface APIResponse<T> {
  data: T;
  meta: { cached: boolean; season: number };
}

// Podcast mode: shared running order and timers for one week.
export interface PodcastTimer {
  elapsed_ms: number;
  started_at: string | null; // RFC3339, null when paused
}

export interface PodcastGame extends PodcastTimer {
  done: boolean;
}

export interface PodcastState {
  epoch: string; // id of the server record; changes if the server lost the week
  version: number;
  order: string[];
  main: PodcastTimer;
  games: Record<string, PodcastGame>;
  running: string; // '' when no game is running
  removed: string[];
}

export interface PodcastResponse extends PodcastState {
  server_time: string;
}

export type PodcastAction =
  | { type: 'main_play' | 'main_pause' | 'reset' | 'clear' }
  | { type: 'game_play' | 'game_pause' | 'toggle_done'; game_id: string }
  | { type: 'reorder'; order: string[] }
  | { type: 'restore'; state: PodcastState };
