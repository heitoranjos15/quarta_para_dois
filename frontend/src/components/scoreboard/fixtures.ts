import type { CalendarWeek, Game } from '../../api/types';

export const FINAL_GAME: Game = {
  game_id: '2026_06_DAL_GB',
  espn_id: '401873007',
  season: 2026,
  week: 6,
  game_type: 'REG',
  kickoff: '2026-10-19T00:20:00Z',
  status: 'final',
  home_team: 'GB',
  away_team: 'DAL',
  home_score: 23,
  away_score: 13,
  stadium: 'Lambeau Field',
  location: 'Green Bay, WI',
  indoor: false,
  broadcast: 'NBC',
  home_record: { total: '4-2', home: '2-1', away: '2-1' },
  away_record: { total: '2-4', home: '1-2', away: '1-2' },
  linescore: { home: [7, 10, 3, 3], away: [0, 0, 7, 6] },
  leaders: [
    { category: 'pass', scope: 'game', name: 'J. Love', position: 'QB', jersey: '10', team: 'GB', summary: '23/41, 276 YDS, 1 TD, 1 INT' },
  ],
  odds: {
    provider: 'DraftKings',
    closed: true,
    spread: { open: -3, close: 1.5 },
    total: { open: 51.5, close: 54.5 },
    moneyline_home: { open: null, close: null },
    moneyline_away: { open: null, close: null },
    result: { favorite: 'DAL', favorite_won: false, spread: 'not_covered', total: 'under' },
  },
};

export const SCHEDULED_GAME: Game = {
  game_id: '2026_07_NE_CHI',
  espn_id: '1',
  season: 2026,
  week: 7,
  game_type: 'REG',
  kickoff: '2026-10-23T00:15:00Z',
  status: 'scheduled',
  home_team: 'CHI',
  away_team: 'NE',
  home_score: null,
  away_score: null,
  stadium: 'Soldier Field',
  location: 'Chicago, IL',
  indoor: false,
  broadcast: 'Prime Video',
  leaders: [
    { category: 'pass', scope: 'season', name: 'D. Maye', position: 'QB', jersey: '10', team: 'NE', summary: '1463 YDS, 11 TD, 7 INT' },
  ],
  odds: {
    provider: 'DraftKings',
    closed: false,
    spread: { open: -1.5, close: -3 },
    total: { open: 47.5, close: 50.5 },
    moneyline_home: { open: -120, close: -155 },
    moneyline_away: { open: 100, close: 130 },
    result: null,
  },
};

export const CALENDAR: CalendarWeek[] = [
  { week: 5, label: 'Week 5', start_date: '2026-10-08', end_date: '2026-10-12' },
  { week: 6, label: 'Week 6', start_date: '2026-10-15', end_date: '2026-10-19' },
  { week: 7, label: 'Week 7', start_date: '2026-10-22', end_date: '2026-10-26' },
  { week: 19, label: 'Wild Card', start_date: '2027-01-09', end_date: '2027-01-12' },
];
