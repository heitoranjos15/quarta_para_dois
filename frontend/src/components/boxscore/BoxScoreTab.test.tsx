import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BoxScoreTab } from './BoxScoreTab';
import type { BoxAthlete, BoxCategory, BoxScore, GameDetail } from '../../api/types';

const ath = (name: string, jersey: string, stats: string[], epa: number | null = null): BoxAthlete => ({
  name,
  short_name: name,
  jersey,
  stats,
  epa,
});

const cat = (team: string, category: string, labels: string[], totals: string[], athletes: BoxAthlete[], total_epa: number | null = null): BoxCategory => ({
  team,
  category,
  labels,
  totals,
  total_epa,
  athletes,
});

const REC = ['REC', 'YDS', 'AVG', 'TD', 'LONG', 'TGTS'];
const DEF = ['TOT', 'SOLO', 'SACKS', 'TFL', 'PD', 'QB HTS', 'TD'];

// DAL (away) @ GB (home), shaped like backend/internal/espn/testdata/summary_final_401873007.json.
// Lamb is listed before Pickens on purpose, so sorting by YDS is observable.
const PLAYERS: BoxCategory[] = [
  cat('DAL', 'passing', ['C/ATT', 'YDS', 'AVG', 'TD', 'INT', 'SACKS', 'QBR', 'RTG'], ['34/54', '255', '4.8', '1', '2', '1-3', '--', '65.2'], [
    ath('Dak Prescott', '4', ['34/54', '258', '4.8', '1', '2', '1-3', '60.6', '65.2'], -6.92),
  ], -6.92),
  cat('DAL', 'rushing', ['CAR', 'YDS', 'AVG', 'TD', 'LONG'], ['15', '48', '3.2', '1', '8'], [
    ath('Javonte Williams', '33', ['11', '41', '3.7', '1', '8'], null),
  ], null),
  cat('DAL', 'receiving', REC, ['34', '258', '7.6', '1', '21', '54'], [
    ath('CeeDee Lamb', '88', ['9', '70', '7.8', '0', '17', '18'], -12.41),
    ath('George Pickens', '3', ['6', '73', '12.2', '0', '21', '11'], 3.84),
    ath('Ryan Flournoy', '19', ['7', '40', '5.7', '1', '11', '9'], 3.45),
    ath('Brevyn Spann-Ford', '89', ['4', '35', '8.8', '0', '13', '5'], null),
    ath('Jake Ferguson', '87', ['2', '13', '6.5', '0', '7', '3'], null),
    ath('Tyler Goodson', '32', ['1', '9', '9.0', '0', '9', '3'], null),
    ath('Hunter Luepke', '30', ['3', '9', '3.0', '0', '5', '3'], null),
  ], null),
  cat('DAL', 'fumbles', ['FUM', 'LOST', 'REC'], ['1', '0', '0'], [ath('Dak Prescott', '4', ['1', '0', '0'])]),
  cat('DAL', 'defensive', DEF, ['62', '40', '3', '7', '8', '2', '0'], [
    ath('Markquese Bell', '14', ['5', '4', '0', '0', '0', '0', '0']),
    ath('Dee Winters', '53', ['3', '2', '0', '0', '0', '0', '0']),
    ath('Caleb Downs', '13', ['12', '6', '0', '0', '0', '0', '0']),
  ]),
  cat('DAL', 'interceptions', ['INT', 'YDS', 'TD'], ['1', '0', '0'], [ath('Dee Winters', '53', ['1', '0', '0'])]),
  cat('GB', 'passing', ['C/ATT', 'YDS', 'AVG', 'TD', 'INT', 'SACKS', 'QBR', 'RTG'], ['23/41', '261', '6.4', '1', '1', '3-15', '--', '74.8'], [
    ath('Jordan Love', '10', ['23/41', '276', '6.7', '1', '1', '3-15', '70.1', '74.8'], 3.25),
  ], 3.25),
  cat('GB', 'fumbles', ['FUM', 'LOST', 'REC'], [], []),
];

const BOX: BoxScore = { team_stats: [], players: PLAYERS };

const GAME = {
  game_id: '2025_13_DAL_GB',
  home_team: 'GB',
  away_team: 'DAL',
  home_color: { primary: '204e32', alternate: 'ffb612' },
  away_color: { primary: '002a5c', alternate: 'b0b7bc' },
} as unknown as GameDetail;

const renderTab = (over: Partial<Parameters<typeof BoxScoreTab>[0]> = {}) =>
  render(<BoxScoreTab box={BOX} game={GAME} isLoading={false} error={null} {...over} />);

const tableFor = (name: string) => screen.getByRole('table', { name }) as HTMLElement;
const rowOf = (table: HTMLElement, text: string) => within(table).getByText(text).closest('tr') as HTMLElement;
const cells = (row: HTMLElement) => Array.from(row.querySelectorAll('th,td')).map((c) => c.textContent);

const withPlayers = (extra: BoxCategory[]) => ({ ...BOX, players: [...PLAYERS, ...extra] });

describe('BoxScoreTab', () => {
  it('keeps a player listed only in interceptions, with INT and em dashes elsewhere', () => {
    renderTab({ box: withPlayers([cat('GB', 'defensive', DEF, ['9', '5', '0', '0', '0', '0', '0'], [ath('Xavier McKinney', '29', ['9', '5', '0', '0', '0', '0', '0'])]), cat('GB', 'interceptions', ['INT', 'YDS', 'TD'], ['1', '0', '0'], [ath('Nate Hobbs', '39', ['1', '0', '0'])])]) });
    const row = rowOf(tableFor('GB Defense'), 'Nate Hobbs');
    expect(cells(row).slice(1)).toEqual(['—', '—', '—', '—', '—', '—', '—', '1']);
    expect(cells(rowOf(tableFor('GB Defense'), 'Xavier McKinney')).pop()).toBe('0');
  });

  it('renders the defense table when only interceptions have athletes', () => {
    renderTab({ box: withPlayers([cat('GB', 'defensive', DEF, [], []), cat('GB', 'interceptions', ['INT', 'YDS', 'TD'], ['1', '0', '0'], [ath('Nate Hobbs', '39', ['1', '0', '0'])])]) });
    expect(within(tableFor('GB Defense')).getByText('Nate Hobbs')).toBeTruthy();
  });

  it('shows ESPN "--" as an em dash', () => {
    renderTab();
    expect(cells(rowOf(tableFor('DAL Passing'), 'Team'))).not.toContain('--');
    expect(cells(rowOf(tableFor('DAL Passing'), 'Team'))).toContain('—');
  });

  it('sorts negative yardage below zero', () => {
    renderTab({ box: withPlayers([cat('GB', 'rushing', ['CAR', 'YDS', 'AVG', 'TD', 'LONG'], ['3', '8', '2.7', '0', '6'], [ath('Kaleb Johnson', '26', ['1', '-2', '-2.0', '0', '-2']), ath('Josh Jacobs', '8', ['1', '0', '0.0', '0', '0']), ath('Emanuel Wilson', '31', ['1', '10', '10.0', '0', '10'])])]) });
    const names = within(tableFor('GB Rushing')).getAllByRole('row').map((r) => r.querySelector('th')?.textContent ?? '');
    expect(names.slice(1, 4).map((n) => n.replace(/#\d+/, ''))).toEqual(['Emanuel Wilson', 'Josh Jacobs', 'Kaleb Johnson']);
  });

  it('shows the passer EPA with a true minus sign', () => {
    renderTab();
    const row = rowOf(tableFor('DAL Passing'), 'Dak Prescott');
    expect(within(row).getByText('−6.9')).toBeTruthy();
  });

  it('sorts receiving rows by YDS descending and shows signed EPA', () => {
    renderTab();
    const table = tableFor('DAL Receiving');
    const names = within(table).getAllByRole('row').map((r) => r.querySelector('th')?.textContent ?? '');
    expect(names.slice(1, 4).map((n) => n.replace(/#\d+/, ''))).toEqual(['George Pickens', 'CeeDee Lamb', 'Ryan Flournoy']);
    expect(within(rowOf(table, 'CeeDee Lamb')).getByText('−12.4')).toBeTruthy();
    expect(within(rowOf(table, 'George Pickens')).getByText('+3.8')).toBeTruthy();
  });

  it('shows an em dash, never 0.0, for every null EPA', () => {
    renderTab();
    const table = tableFor('DAL Rushing');
    expect(within(rowOf(table, 'Javonte Williams')).getByText('—')).toBeTruthy();
    expect(within(rowOf(table, 'Team')).getByText('—')).toBeTruthy();
    expect(screen.queryByText('0.0')).toBeNull();
    expect(screen.queryByText('+0.0')).toBeNull();
  });

  it('shows the team EPA on the totals row, last', () => {
    renderTab();
    const rows = within(tableFor('DAL Passing')).getAllByRole('row');
    expect(cells(rows[rows.length - 1])).toContain('−6.9');
    expect(rows[rows.length - 1].textContent).toMatch(/^Team/);
  });

  it('shows 5 rows and "Show all (7)", and clicking reveals all 7', () => {
    renderTab();
    const table = tableFor('DAL Receiving');
    // header + 5 athletes + team
    expect(within(table).getAllByRole('row')).toHaveLength(7);
    fireEvent.click(screen.getByRole('button', { name: 'Show all (7)' }));
    expect(within(tableFor('DAL Receiving')).getAllByRole('row')).toHaveLength(9);
    expect(screen.queryByRole('button', { name: 'Show all (7)' })).toBeNull();
  });

  it('bolds the column maximum for numeric columns, never the team row', () => {
    renderTab();
    const table = tableFor('DAL Receiving');
    const bold = (row: HTMLElement, i: number) => (row.querySelectorAll('td')[i] as HTMLElement).className.includes('font-bold');
    const pickens = rowOf(table, 'George Pickens');
    expect(bold(pickens, 1)).toBe(true); // YDS 73
    expect(bold(rowOf(table, 'CeeDee Lamb'), 1)).toBe(false);
    expect(bold(rowOf(table, 'CeeDee Lamb'), 0)).toBe(true); // REC 9
    expect(Array.from(rowOf(table, 'Team').querySelectorAll('td')).some((c) => c.className.includes('font-bold'))).toBe(false);
  });

  it('does not bold non-numeric columns', () => {
    renderTab();
    const row = rowOf(tableFor('GB Passing'), 'Jordan Love');
    expect((row.querySelectorAll('td')[0] as HTMLElement).className).not.toMatch(/font-bold/);
  });

  it('folds interceptions into defense as an INT column, with real zeros', () => {
    renderTab();
    const table = tableFor('DAL Defense');
    const headers = Array.from(table.querySelectorAll('thead th')).map((h) => h.textContent);
    expect(headers[headers.length - 1]).toBe('INT');
    const lastCell = (name: string) => cells(rowOf(table, name)).pop();
    expect(lastCell('Dee Winters')).toBe('1');
    expect(lastCell('Markquese Bell')).toBe('0');
    expect(lastCell('Team')).toBe('1');
  });

  it('sorts defense by TOT descending', () => {
    renderTab();
    const names = within(tableFor('DAL Defense')).getAllByRole('row').map((r) => r.querySelector('th')?.textContent ?? '');
    expect(names[1]).toMatch(/Caleb Downs/);
    expect(names[2]).toMatch(/Markquese Bell/);
    expect(names[3]).toMatch(/Dee Winters/);
  });

  it('hides empty fumbles tables and has no EPA column on defense', () => {
    renderTab();
    expect(screen.queryByRole('table', { name: 'GB Fumbles' })).toBeNull();
    expect(screen.getByRole('table', { name: 'DAL Fumbles' })).toBeTruthy();
    expect(within(tableFor('DAL Defense')).queryByText('EPA')).toBeNull();
    expect(within(tableFor('DAL Passing')).getByText('EPA')).toBeTruthy();
  });

  it('marks the away team with a hatched swatch and scrolls each table in its own container', () => {
    renderTab();
    expect(screen.getAllByRole('img', { name: 'DAL, hatched' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('img', { name: 'GB' }).length).toBeGreaterThan(0);
    expect(tableFor('DAL Passing').parentElement?.className).toMatch(/overflow-x-auto/);
  });

  it('says the box score is available after kickoff for a scheduled game on a 404', () => {
    renderTab({ game: { ...GAME, status: 'scheduled' }, box: undefined, error: { response: { status: 404 } } });
    expect(screen.getByText('Box score available after kickoff')).toBeTruthy();
  });

  it('says the box score is available after kickoff for a scheduled game with an empty box score', () => {
    renderTab({ game: { ...GAME, status: 'scheduled' }, box: { team_stats: [], players: [] } });
    expect(screen.getByText('Box score available after kickoff')).toBeTruthy();
  });

  it('says Not available, never "after kickoff", for a final game on a 503, a 404 or an empty box score', () => {
    const final = { ...GAME, status: 'final' } as GameDetail;
    for (const over of [
      { error: { response: { status: 503 } }, box: undefined },
      { error: { response: { status: 404 } }, box: undefined },
      { error: null, box: { team_stats: [], players: [] } },
    ]) {
      const { unmount } = renderTab({ game: final, ...over });
      expect(screen.getByText('Not available')).toBeTruthy();
      expect(screen.queryByText(/after kickoff/)).toBeNull();
      unmount();
    }
  });

  it('says Not available for a live game on a 404', () => {
    renderTab({ game: { ...GAME, status: 'in_progress' }, box: undefined, error: { response: { status: 404 } } });
    expect(screen.getByText('Not available')).toBeTruthy();
  });

  it('says Not available for other errors and for missing data', () => {
    const { unmount } = renderTab({ box: undefined, error: { response: { status: 500 } } });
    expect(screen.getByText('Not available')).toBeTruthy();
    unmount();
    renderTab({ box: undefined });
    expect(screen.getByText('Not available')).toBeTruthy();
  });

  it('shows a loading state', () => {
    renderTab({ box: undefined, isLoading: true });
    expect(screen.getByText('Loading box score...')).toBeTruthy();
  });
});
