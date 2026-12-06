# Quarta Para Dois API — integration guide

Full reference: [`SPEC.md`](./SPEC.md). The machine-readable contract is in [`openapi.yaml`](./openapi.yaml) (OpenAPI 3.1). Open it in
[Swagger Editor](https://editor.swagger.io), import it into Postman, or generate a Swift client
with [swift-openapi-generator](https://github.com/apple/swift-openapi-generator).

- **Base URL:** `https://quarta-para-dois-api.onrender.com` (local: `http://localhost:8080`)
- **Auth:** none. All endpoints are `GET`.
- **Cold starts:** the server sleeps after ~15 minutes without traffic, and the first request after that takes 30–60 seconds. Use a 60s timeout.

## Endpoints

| Endpoint | Returns |
|---|---|
| `GET /api/seasons` | `[Int]` seasons, ascending |
| `GET /api/current-week` | `CurrentWeek` (`season`, `week`, `season_type`) |
| `GET /api/seasons/{year}/calendar` | `[CalendarWeek]` (`week`, `label`, `start_date`, `end_date`) |
| `GET /api/seasons/{year}/weeks` | `[Int]` weeks (1–18 regular season, 19+ postseason) |
| `GET /api/seasons/{year}/weeks/{week}/games` | `[Game]` |
| `GET /api/games/{gameID}` | `GameDetail` (`Game` + `officials` + `odds`) |
| `GET /api/games/{gameID}/injuries` | `GameInjuries` (`report` + `in_game`) |
| `GET /api/games/{gameID}/weather` | `GameWeather` (`status` + `hours`) |
| `GET /api/games/{gameID}/boxscore` | `BoxScore` (`team_stats` + `players`, with per-player EPA) |
| `GET /api/games/{gameID}/stats` | `TeamComparisonStats` |
| `GET /api/games/{gameID}/plays?quarter=&drive=` | `[QuarterPlays]` |
| `GET /api/games/{gameID}/drives` | `DriveSummaryResponse` |
| `GET /api/teams/{abbr}/games?season=` | `[Game]` |
| `GET /health` | plain text `ok` |

`gameID` is the nflverse ID `YYYY_WW_AWAY_HOME`, e.g. `2026_06_WAS_SF`. Take it from `Game.game_id`; don't build it yourself.

## Response shape

```json
{ "data": <payload>, "meta": { "cached": false, "season": 2026 } }
```

Errors return a non-2xx status with `{ "error": "game not found" }`.

| Status | Meaning | Suggested UI |
|---|---|---|
| 400 | Malformed year / week / game ID | Bug on our side, log it |
| 404 on `/stats`, `/plays`, `/drives` | Play-by-play not published yet (scheduled/live games, and usually until the day after a game) | Empty state ("Stats available after the game") |
| 404 elsewhere | Week or game doesn't exist | Not found |
| 503 | Upstream (ESPN / nflverse) failed | Retry |

## Gotchas for Codable

1. **All keys are snake_case**, so `decoder.keyDecodingStrategy = .convertFromSnakeCase` works across every endpoint.
2. **Durations come in two formats.**
   - Fields ending in `_ns` (`time_of_possession_ns` on `/stats`, `drive_top_ns` and `top_ns` on `/plays`): `Int64` **nanoseconds** (`/ 1_000_000_000` gives seconds).
   - `/drives` `time_of_possession`: `"M:SS"` string (may be `""`).
3. **Rates are fractions, 0–1** (`success_rate`, `red_zone_pct`, `third_down_pct`...). Multiply by 100 for display.
4. **Nullable fields:** `home_score`, `away_score`, `epa`, `QuarterPlays.drives` (null when no drive started that quarter), `GameDetail.odds` (null when ESPN has none), `odds.result` (null until the game is final, or when the spread or total line is missing) and every `open` / `close` in an `OddsLine`.
5. **Optional fields:** `Game.roof`, `Game.surface`, `Game.stadium_id`, `home_record`, `away_record`, `linescore`, `broadcast`, `leaders`, `odds`, `home_color`, `away_color`, `period` and `clock` are left out of the JSON when unknown (never `0` or `""` as a stand-in). `linescore` is absent before kickoff, and `period` / `clock` appear only while the game is `in_progress`. `leaders[].scope` is `season` for a scheduled game and `game` otherwise, and `leaders[].category` and `scope` may gain values, so decode them as strings. Final games in a week list carry their closing `odds` (`closed: true`); scheduled games carry the current line.
6. **Empty strings mean unknown:** `status` (`""`), `kickoff`, `espn_id`, `location`, `game_type`, `posteam`, player names on plays.
7. **`/drives` quarters are a dictionary keyed by string** (`"1"`…`"4"`, `"5"` = overtime). Decode as `[String: QuarterDriveSummary]` and sort the keys numerically.
8. **Enums should decode leniently.** Use a fallback `unknown` case for `status` and drive `result` so a new value doesn't fail the whole decode.
9. **`yardline`** is yards from the *opponent's* end zone: 75 = own 25, 20 = opponent 20.
10. **`kickoff`** is RFC 3339 UTC (`2026-10-12T00:20:00Z`). `.iso8601` works, but the field can be `""`, so decode it as a `String` first.
11. **Game detail:** `officials` is `[]` (never null) until ESPN announces the crew, Referee first. `odds.spread` is the home team's line (negative: home favored). `odds.closed` is true once the game has started, so `close` is the closing line; before that `close` is the current line. `odds.result` is null until the game is final, and also when ESPN is missing the spread or total line; a pick'em has `favorite: ""`, `favorite_won: null` and `spread: ""`. If ESPN is down the endpoint still returns the game, with `officials: []` and `odds: null`.

## Example: `Game`

DAL @ GB, 2026 week 6 (final, GB 23–13):

```json
{
  "game_id": "2026_06_DAL_GB",
  "espn_id": "401873007",
  "season": 2026,
  "week": 6,
  "game_type": "REG",
  "kickoff": "2026-10-19T00:20:00Z",
  "status": "final",
  "home_team": "GB",
  "away_team": "DAL",
  "home_score": 23,
  "away_score": 13,
  "stadium": "Lambeau Field",
  "location": "Green Bay, WI",
  "indoor": false,
  "roof": "outdoors",
  "surface": "grass",
  "stadium_id": "GNB00",
  "home_record": { "total": "4-2", "home": "2-1", "away": "2-1" },
  "away_record": { "total": "2-4", "home": "1-2", "away": "1-2" },
  "linescore": { "home": [7, 10, 3, 3], "away": [0, 0, 7, 6] },
  "broadcast": "NBC",
  "leaders": [
    { "category": "pass", "scope": "game", "name": "J. Love", "position": "QB", "jersey": "10", "team": "GB", "summary": "23/41, 276 YDS, 1 TD, 1 INT" }
  ],
  "home_color": { "primary": "204e32", "alternate": "ffb612" },
  "away_color": { "primary": "002a5c", "alternate": "b0b7bc" }
}
```

The example shows one leader (a game has up to three, one each for `pass`, `rush` and `rec`) and omits `odds`, which a week list also fills in for a final game. For a game in progress, `period` (e.g. `3`) and `clock` (e.g. `"4:12"`) are added.

`GET /api/games/{gameID}` returns those fields plus (same game; crew shortened to the referee):

```json
{
  "officials": [{ "name": "Craig Wrolstad", "position": "Referee" }],
  "odds": {
    "provider": "DraftKings",
    "closed": true,
    "spread": { "open": -3, "close": 1.5 },
    "total": { "open": 51.5, "close": 54.5 },
    "moneyline_home": { "open": -166, "close": 102 },
    "moneyline_away": { "open": 140, "close": -122 },
    "result": { "favorite": "DAL", "favorite_won": false, "spread": "not_covered", "total": "under" }
  }
}
```

`GET /api/games/{gameID}/injuries` returns:

```json
{
  "report": {
    "status": "available",
    "home": [{ "name": "Jordon Riley", "position": "DE", "injury": "Achilles", "report_status": "Doubtful", "practice_status": "Limited Participation in Practice" }],
    "away": []
  },
  "in_game": {
    "home": [{ "player": "M.Lloyd", "quarter": 1, "clock": "1:53", "returned": true, "return_quarter": 2, "return_clock": "12:44" }],
    "away": []
  }
}
```

- `report.status` is `available`, `not_published` (no rows for the game's week yet; `home` and `away` are `[]`) or `not_available` (seasons before 2009). Treat the last two as "no data", not "no injuries".
- Report players are sorted Out, Doubtful, Questionable, other statuses, then no status; ties by name.
- `in_game` is `null` before kickoff, when ESPN's summary is unavailable, or when it has no play text yet. When present, empty `home`/`away` mean no injuries were noted. Names are as written in play text (e.g. `M.Lloyd`); `clock` is ESPN's game clock as written, not zero-padded (`"1:53"`); `return_quarter` is `0` and `return_clock` is `""` when `returned` is false.

`GET /api/games/{gameID}/boxscore` returns:

```json
{
  "team_stats": [{ "name": "firstDowns", "label": "1st Downs", "home": "20", "away": "24" }],
  "players": [{
    "team": "DAL", "category": "passing", "labels": ["C/ATT", "YDS"], "totals": ["22/33", "255"], "total_epa": -1.8,
    "athletes": [{ "name": "Dak Prescott", "short_name": "D.Prescott", "jersey": "4", "stats": ["22/33", "258"], "epa": -1.8 }]
  }]
}
```

- `team_stats` values are ESPN's display strings, one row per stat with `home` and `away` side by side. `players` lists the away team's categories first, then home. `labels`, `totals` and each athlete's `stats` line up by position. Both lists are `[]` before kickoff.
- `epa` and `total_epa` are only set for `passing`, `rushing` and `receiving`. They are `null` (never `0`) until play-by-play is published, when a player can't be matched by name, and when two athletes in a table share a `short_name`. Show `null` as "no data". `total_epa` sums the athletes that have an EPA.
- 404 `{"error":"box score not available yet"}` when the game has no ESPN id or its box score isn't available yet; 503 `{"error":"failed to fetch box score"}` when ESPN fails to answer.

`GET /api/games/{gameID}/weather` returns hourly conditions from kickoff to about 3.5 hours later, in US units (°F, mph, inches):

```json
{
  "status": "available",
  "source": "observed",
  "roof_pending": false,
  "summary": "Clear 48°F",
  "hours": [{ "time": "2026-10-19T00:00:00Z", "condition": "clear", "temperature_f": 48.2, "precipitation_in": 0, "snowfall_in": 0, "wind_mph": 6.1, "gusts_mph": 12.4 }]
}
```

- `status` is `available`, `indoors` (dome or closed roof), `not_yet` (the game window ends after the provider's forecast horizon, about 15 days ahead) or `not_available` (no kickoff time, unknown stadium, the weather provider failed or the provider returned no data). Only `available` has hours; otherwise `hours` is `[]` and `source` is `""`. The endpoint never returns 5xx because of weather; unknown games are 404.
- `source` is `observed` for finished games and `forecast` otherwise.
- `roof_pending` is true when the roof state is not known yet (retractable roof, decision pending), whatever the `status` (it is never true with `indoors`). Show the forecast as "if the roof is open".
- `summary` is one line, e.g. `"Clear → Rain 61°F → 58°F, 0.12 in precipitation"`. Precipitation includes snow's water equivalent, so it is not "rain"; snowfall is listed separately (`", 1.5 in snow"`).
- `condition` is `clear`, `cloudy`, `fog`, `rain`, `snow` or `storm` (or `""`); treat unknown values as generic. `time` is the start of the hour, UTC.
