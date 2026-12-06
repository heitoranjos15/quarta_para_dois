import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { GameDetail, GameWeather } from '../../api/types';
import { NotesStrip } from './NotesStrip';

const game: GameDetail = {
  game_id: '2026_15_DAL_GB',
  espn_id: '1',
  season: 2026,
  week: 15,
  game_type: 'REG',
  kickoff: '2026-12-13T18:00:00Z',
  status: 'final',
  home_team: 'GB',
  away_team: 'DAL',
  home_score: 23,
  away_score: 13,
  stadium: 'Lambeau Field',
  location: 'Home',
  indoor: false,
  roof: 'outdoors',
  surface: 'grass',
  officials: [{ name: 'Craig Wrolstad', position: 'Referee' }],
  odds: {
    provider: 'x',
    closed: true,
    spread: { open: -3, close: 1.5 },
    total: { open: 51.5, close: 54.5 },
    moneyline_home: { open: -166, close: 102 },
    moneyline_away: { open: 140, close: -122 },
    result: null,
  },
};
const hr = (t: number) => ({ time: 'x', condition: 'clear', temperature_f: t, precipitation_in: 0, snowfall_in: 0, wind_mph: 0, gusts_mph: 0 });
const weather: GameWeather = { status: 'available', source: 'observed', roof_pending: false, summary: 'Clear 56°F → 49°F', hours: [hr(56), hr(49)] };

const renderStrip = (g: GameDetail = game, w: GameWeather | null = weather, loading = false) =>
  render(<NotesStrip game={g} weather={w} weatherLoading={loading} />);

describe('NotesStrip', () => {
  it('summarizes weather, venue, referee and line', () => {
    renderStrip();

    expect(screen.getByText('Clear 13°C → 9°C')).toBeInTheDocument();
    expect(screen.queryByText(/°F/)).not.toBeInTheDocument();
    expect(screen.getByText('Observed')).toBeInTheDocument();
    expect(screen.getByText('Lambeau Field')).toBeInTheDocument();
    expect(screen.getByText('Outdoors')).toBeInTheDocument();
    expect(screen.getByText('Craig Wrolstad')).toBeInTheDocument();
    expect(screen.getByText('DAL −1.5 · 54.5')).toBeInTheDocument();
  });

  it('labels a forecast', () => {
    renderStrip(game, { ...weather, source: 'forecast' });

    expect(screen.getByText('Forecast')).toBeInTheDocument();
  });

  it('keeps the missing-data copy', () => {
    renderStrip({ ...game, officials: [], odds: null, stadium: '' }, { ...weather, status: 'not_yet' });

    expect(screen.getByText('Forecast not available yet')).toBeInTheDocument();
    expect(screen.getByText('Not announced yet')).toBeInTheDocument();
    expect(screen.getAllByText('Not available').length).toBeGreaterThanOrEqual(2);
  });

  it('says Not available for weather that failed to load, and Indoors for a dome', () => {
    const { unmount } = renderStrip(game, null);
    expect(screen.getAllByText('Not available')).toHaveLength(1);
    unmount();

    renderStrip({ ...game, roof: 'dome' }, { ...weather, status: 'indoors' });
    expect(screen.getAllByText('Indoors').length).toBeGreaterThanOrEqual(1);
  });

  it("reads Pick'em for a zero spread", () => {
    renderStrip({ ...game, odds: { ...game.odds!, spread: { open: -1, close: 0 } } });

    expect(screen.getByText("Pick'em · 54.5")).toBeInTheDocument();
    expect(screen.queryByText('GB 0')).not.toBeInTheDocument();
  });

  it('shows the temperatures when there are hours but no summary', () => {
    const hour = (t: number) => ({ time: 'x', condition: '', temperature_f: t, precipitation_in: 0, snowfall_in: 0, wind_mph: 0, gusts_mph: 0 });
    renderStrip(game, { ...weather, summary: '', hours: [hour(56), hour(49)] });

    expect(screen.getByText('13°C → 9°C')).toBeInTheDocument();
  });

  it('shows the line from the favorite, falling back to the open when there is no close', () => {
    renderStrip({ ...game, odds: { ...game.odds!, spread: { open: -3, close: null }, total: { open: 51.5, close: null } } });

    expect(screen.getByText('GB −3 · 51.5')).toBeInTheDocument();
  });

  it('adds the result chip for a final game', () => {
    const result = { favorite: 'DAL', favorite_won: false, spread: 'not_covered', total: 'under' };
    renderStrip({ ...game, odds: { ...game.odds!, result } });

    expect(screen.getByText('GB covered · Under (36)')).toBeInTheDocument();
  });

  it('has no result chip before the game is final', () => {
    const result = { favorite: 'DAL', favorite_won: false, spread: 'not_covered', total: 'under' };
    renderStrip({ ...game, status: 'in_progress', odds: { ...game.odds!, result } });

    expect(screen.getByText('DAL −1.5 · 54.5')).toBeInTheDocument();
    expect(screen.queryByText(/covered/)).not.toBeInTheDocument();
  });
});
