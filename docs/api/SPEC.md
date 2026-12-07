# Quarta Para Dois API — Specification

Version 0.3.0 · 2026-12-05

A read-only JSON API for NFL schedules, scores, team stats, box scores, drives, play-by-play and the game Notes: injuries, referee, venue, weather and odds. It covers every season from 1999 on. The machine-readable contract is [`openapi.yaml`](./openapi.yaml), and this document describes the same API in prose.

**New in 0.3.0** (all additive; nothing from 0.2.0 is renamed or removed):
- New `GET /api/current-week` and `GET /api/seasons/{year}/calendar`.
- New `GET /api/games/{gameID}/boxscore`, with EPA per player.
- `Game` gains records, line score, broadcast, leaders, odds, team colors and the live clock.
- `PlayDetail` gains `yards_gained`, `game_seconds_remaining` and `posteam`.

See section 5 for the full list of changes since 0.1.0.

---

## 1. Basics

| Item | Value |
|---|---|
| Base URL | `https://quarta-para-dois-api.onrender.com` |
| Local | `http://localhost:8080` |
| Auth | None |
| Methods | `GET` only |
| Format | JSON, all keys `snake_case` |
| Timeout | Use 60 s. The server sleeps after ~15 minutes idle, and the first request after that takes 30–90 s. |

### Response envelope

Every successful response (except `/health`) is wrapped like this:

```json
{ "data": <payload>, "meta": { "cached": false, "season": 2026 } }
```

`meta.cached` is informational only, so don't build logic on it.

### Errors

Errors return a non-2xx status and `{ "error": "<message>" }`.

| Status | When | Suggested UI |
|---|---|---|
| 400 | Malformed year, week or game ID | Client bug: log it |
| 404 on `/stats`, `/plays`, `/drives` | Play-by-play isn't published yet (scheduled or live games, usually until the day after) | Empty state: "Stats available after the game" |
| 404 elsewhere | The week or game doesn't exist | Not found |
| 503 | An upstream source (ESPN, nflverse) failed | Retry |

`/injuries` and `/weather` never return 5xx because of their own data source. They report the problem through a `status` field instead.

### Identifiers

- **Game ID:** `YYYY_WW_AWAY_HOME`, e.g. `2026_06_DAL_GB`, matching `^\d{4}_\d{2}_[A-Z]{2,3}_[A-Z]{2,3}$`. Always take it from `Game.game_id` and never build it yourself, because team abbreviations differ between sources (`LA` is the Rams, for example).
- **Weeks:** the regular season is weeks 1–18, then the playoffs: 19 Wild Card, 20 Divisional, 21 Conference, 22 Super Bowl. Label a week from its games' `game_type`, not from its number.
- **Seasons:** 1999 onward. A season's playoffs (January–February) belong to the previous year's season.

---

## 2. Endpoints

| Endpoint | Returns | Errors |
|---|---|---|
| `GET /api/seasons` | `[Int]` ascending | 503 |
| `GET /api/current-week` **(new)** | `CurrentWeek` | 503 |
| `GET /api/seasons/{year}/calendar` **(new)** | `[CalendarWeek]` ascending | 400, 503 |
| `GET /api/seasons/{year}/weeks` | `[Int]` ascending | 400, 503 |
| `GET /api/seasons/{year}/weeks/{week}/games` | `[Game]` | 400, 404, 503 |
| `GET /api/games/{gameID}` | `GameDetail` | 400, 404, 503 |
| `GET /api/games/{gameID}/injuries` **(new)** | `GameInjuries` | 400, 404, 503 |
| `GET /api/games/{gameID}/weather` **(new)** | `GameWeather` | 400, 404, 503 |
| `GET /api/games/{gameID}/boxscore` **(new)** | `BoxScore` | 400, 404, 503 |
| `GET /api/games/{gameID}/stats` | `TeamComparisonStats` | 400, 404, 503 |
| `GET /api/games/{gameID}/plays?quarter=&drive=` | `[QuarterPlays]` | 400, 404, 503 |
| `GET /api/games/{gameID}/drives` | `DriveSummaryResponse` | 400, 404, 503 |
| `GET /api/teams/{abbr}/games?season=` | `[Game]` | 503 |
| `GET /api/podcast/{season}/{week}` (podcast mode) | `PodcastState` | 400, 503 |
| `POST /api/podcast/{season}/{week}/actions` (podcast mode) | `PodcastState` | 400, 409, 503 |
| `GET /health` | Plain text `ok`, no envelope | — |

Endpoint notes:

- **`/seasons`:** `meta.season` is the latest season.
- **`/current-week`:** `{"season": 2026, "week": 7, "season_type": 2}`; `meta.season` equals `season`. It is the latest week whose first game (earliest kickoff) is final on ESPN, so a week becomes current once its Thursday game ends. Before any game of the latest season is final it is the previous season's last week. `season_type` is 2 for the regular season, 3 for the postseason. If ESPN is unreachable the answer is 503, not a guess.
- **`/seasons/{year}/calendar`:** `[{"week": 6, "label": "Week 6", "start_date": "2026-10-15", "end_date": "2026-10-19"}]`. Same weeks as `/weeks`. `label` is "Week N", "Wild Card", "Divisional", "Conference" or "Super Bowl"; treat it as display text. Dates are `YYYY-MM-DD` in US Eastern, from the week's earliest and latest kickoff; both are `""` if no kickoff is known. An unknown season returns `[]`.
- **`/seasons/{year}/weeks`:** an unknown season returns `[]`.
- **`/seasons/{year}/weeks/{week}/games`:** an upcoming regular-season week still returns its games (from ESPN). An unknown playoff week returns 404.
- **`/games/{gameID}`:** if ESPN can't provide the game, it still comes back from nflverse's schedule. In that case `status` may be `""` and scores may be `null`.
- **`/plays`:**
  - `quarter` is 1–5, where 5 is overtime.
  - `drive` is a `drive_id`.
  - Filters that match nothing return `[]`.
- **`/teams/{abbr}/games`:**
  - `abbr` is case-insensitive.
  - An unknown team returns 503, not 404.
  - `season` defaults to the current season.

- **`/podcast/{season}/{week}`:** shared state of the website's podcast mode (running order, main timer, per-game timers). A week nobody has used returns an empty state with `version: 0`, not 404. Stored in Redis for 14 days; it may be lost if Redis restarts.
- **`/podcast/{season}/{week}/actions`:** body is one action, `{"type": ...}`, and the response is the new state. Types: `main_play`, `main_pause`, `game_play`/`game_pause`/`toggle_done` (with `game_id`), `reorder` (with the full `order`), `reset` (main timer to 0, games marked done removed, other game timers to 0), `clear`, `restore` (with a backup `state`; 409 if the backup's `epoch` is the record's own). An unknown type, or a game id outside the week or removed, is 400.

---

## 3. Data types

Notation: `T?` means the value can be `null`. "Optional" means the key may be missing from the JSON.

### 3.1 Game

| Field | Type | Notes |
|---|---|---|
| `game_id` | String | `2026_06_DAL_GB` |
| `espn_id` | String | May be `""` |
| `season` | Int | |
| `week` | Int | |
| `game_type` | String | `REG`, `WC`, `DIV`, `CON`, `SB`; may be `""` |
| `kickoff` | String | RFC 3339 UTC, or `""` when unknown. Decode as String, then parse. |
| `status` | String | `scheduled`, `in_progress`, `final`, or `""` (unknown) |
| `home_team`, `away_team` | String | Team abbreviations |
| `home_score`, `away_score` | Int? | `null` until there is a score |
| `stadium` | String | |
| `location` | String | May be `""` |
| `indoor` | Bool | Roof is `dome` or `closed` (or ESPN marks the venue indoor) |
| `roof` | String, optional | `outdoors`, `dome`, `closed`, `open`; missing when unknown |
| `surface` | String, optional | e.g. `grass`, `fieldturf`, `sportturf`, `matrixturf`, `a_turf`, `astroturf`, `artificial`; missing when unknown |
| `stadium_id` | String, optional **(new)** | nflverse stadium ID, e.g. `GNB00` |
| `home_record`, `away_record` | `TeamRecord`, optional **(new)** | `total`, `home`, `away` (Strings, e.g. `"4-2"`). Left out when ESPN has none. |
| `linescore` | `LineScore`, optional **(new)** | `home` and `away`: `[Int]` points per period (OT as a fifth entry). Left out before kickoff. |
| `broadcast` | String, optional **(new)** | First national broadcast, e.g. `NBC` |
| `leaders` | `[Leader]`, optional **(new)** | Up to one per `category` (`pass`, `rush`, `rec`). Left out when ESPN has none. |
| `odds` | `Odds`, optional **(new)** | Current line of scheduled and live games; closing line (`closed: true`, with `result`) of final games, in week lists and on game detail. Left out when ESPN has none. On `/games/{gameID}` read `GameDetail.odds`, which is always present. |
| `home_color`, `away_color` | `TeamColor`, optional **(new)** | `primary` and `alternate`, hex without `#` |
| `period` | Int, optional **(new)** | Current period; only while `in_progress` |
| `clock` | String, optional **(new)** | Game clock display; only while `in_progress` |

**Leader:** `category` (String, `pass` / `rush` / `rec`), `scope` (String: `season` while the game is `scheduled`, otherwise `game`), `name`, `position`, `jersey`, `team` (abbreviation), `summary` (String, e.g. `23/41, 276 YDS, 1 TD, 1 INT`). `category` and `scope` may gain values, so decode them as strings.

An absent value is an absent key, never `0` or `""`.

### 3.2 GameDetail (`/games/{gameID}`) — changed

`GameDetail` is every `Game` field, at the same level, plus the fields below. The response has one `odds` key, the one below.

| Field | Type | Notes |
|---|---|---|
| `officials` | `[Official]` | Never null. It is `[]` until ESPN announces the crew, and the Referee comes first. |
| `odds` | `Odds?` | `null` when ESPN has no line for the game |

**Official:** `name` (String), `position` (String, e.g. `Referee`, `Umpire`, `Line Judge`).

**Odds**

| Field | Type | Notes |
|---|---|---|
| `provider` | String | e.g. `DraftKings` |
| `closed` | Bool | `true` once the game has started, which makes `close` the closing line. Before that, `close` is the current line. |
| `spread` | `OddsLine` | The **home** team's spread. Negative means home is favored. |
| `total` | `OddsLine` | Over/under points |
| `moneyline_home` | `OddsLine` | American odds |
| `moneyline_away` | `OddsLine` | American odds |
| `result` | `OddsResult?` | `null` until the game is final, and also when the spread or total line is missing |

**OddsLine:** `open` (Double?), `close` (Double?).

**OddsResult**

| Field | Type | Values |
|---|---|---|
| `favorite` | String | Team abbreviation, or `""` for a pick'em |
| `favorite_won` | Bool? | `null` for a pick'em or a tie |
| `spread` | String | `covered`, `not_covered`, `push`, or `""` for a pick'em |
| `total` | String | `over`, `under`, `push` |

If ESPN is down, `/games/{gameID}` still returns the game with `officials: []` and `odds: null`.

Example (DAL @ GB, 2026 week 6, final, GB won 23–13; only the fields added to `Game` are shown, and the crew is shortened to the referee):

```json
{
  "game_id": "2026_06_DAL_GB",
  "status": "final",
  "home_team": "GB", "away_team": "DAL",
  "home_score": 23, "away_score": 13,
  "stadium": "Lambeau Field", "roof": "outdoors", "surface": "grass", "stadium_id": "GNB00",
  "home_record": { "total": "4-2", "home": "2-1", "away": "2-1" },
  "away_record": { "total": "2-4", "home": "1-2", "away": "1-2" },
  "linescore": { "home": [7, 10, 3, 3], "away": [0, 0, 7, 6] },
  "broadcast": "NBC",
  "leaders": [{ "category": "pass", "scope": "game", "name": "J. Love", "position": "QB", "jersey": "10", "team": "GB", "summary": "23/41, 276 YDS, 1 TD, 1 INT" }],
  "home_color": { "primary": "204e32", "alternate": "ffb612" },
  "away_color": { "primary": "002a5c", "alternate": "b0b7bc" },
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

GB opened as a 3-point favorite and closed as a 1.5-point underdog. DAL was the favorite at the close, lost, and didn't cover, and the 36 total points went under 54.5.

### 3.3 GameInjuries (`/games/{gameID}/injuries`) — new

| Field | Type | Notes |
|---|---|---|
| `report` | `InjuryReport` | The official weekly injury report (nflverse) |
| `in_game` | `InGameInjuries?` | Injuries during the game, parsed from ESPN play text |

**InjuryReport**

| Field | Type | Notes |
|---|---|---|
| `status` | String | `available`, `not_published`, or `not_available`. Other values may appear. |
| `home`, `away` | `[ReportedPlayer]` | Never null |

What each `status` means:
- **`not_published`:** the report for the game's week isn't out yet. `home` and `away` are `[]`.
- **`not_available`:** the season is before 2009, which has no data.
- **Showing it:** treat both of these as "no data", **never** as "no injuries".

**ReportedPlayer**

| Field | Type | Notes |
|---|---|---|
| `name` | String | Full name |
| `position` | String | e.g. `CB` |
| `injury` | String | The game-report injury, or the practice injury if there isn't one |
| `report_status` | String | `Out`, `Doubtful`, `Questionable`, or `""` (not on the game report). Other values may appear. |
| `practice_status` | String | e.g. `Limited Participation in Practice` |

Players are sorted by status in this order: Out, Doubtful, Questionable, other statuses, then players with no status. Ties are sorted by name. When `report_status` is `""`, show `practice_status`.

**InGameInjuries:** `home`, `away` (`[InGamePlayer]`).

When `in_game` is `null`:
- The game hasn't started.
- ESPN's summary is unavailable.
- ESPN has no play text yet.

When `in_game` is present, empty lists mean no injuries were noted in the play-by-play.

**InGamePlayer**

| Field | Type | Notes |
|---|---|---|
| `player` | String | As written in the play text, e.g. `M.Lloyd`, `Jos.Allen` |
| `quarter` | Int | 1–4, or 5 for OT |
| `clock` | String | Game clock as ESPN writes it, not zero-padded (`"1:53"`) |
| `returned` | Bool | |
| `return_quarter` | Int | `0` when not returned |
| `return_clock` | String | `""` when not returned |

Example:

```json
{
  "report": {
    "status": "available",
    "home": [{ "name": "Benjamin St-Juste", "position": "CB", "injury": "Hamstring", "report_status": "Out", "practice_status": "Did Not Participate In Practice" }],
    "away": [{ "name": "Cobie Durant", "position": "CB", "injury": "Hamstring", "report_status": "Out", "practice_status": "Did Not Participate In Practice" }]
  },
  "in_game": {
    "home": [{ "player": "M.Lloyd", "quarter": 1, "clock": "1:53", "returned": true, "return_quarter": 2, "return_clock": "12:44" }],
    "away": [{ "player": "K.Turpin", "quarter": 1, "clock": "15:00", "returned": false, "return_quarter": 0, "return_clock": "" }]
  }
}
```

### 3.4 GameWeather (`/games/{gameID}/weather`) — new

Hourly conditions from the kickoff hour to about 3.5 hours later, at the stadium. Units are US: °F, mph and inches.

| Field | Type | Notes |
|---|---|---|
| `status` | String | `available`, `indoors`, `not_yet`, or `not_available`. Other values may appear. |
| `source` | String | `observed` (finished games), `forecast`, or `""` when there are no hours |
| `roof_pending` | Bool | `true` when the roof state isn't known yet (a retractable roof before its decision), whatever the `status`. It is never `true` with `indoors`. |
| `summary` | String | One line, e.g. `"Clear 56°F → 49°F, wind gusts to 17 mph"`. It is `""` when there are no hours. |
| `hours` | `[WeatherHour]` | Never null; `[]` unless `status` is `available` |

What each `status` means:

| `status` | Meaning | Suggested UI |
|---|---|---|
| `available` | Hours are present | Summary + hourly rows; tag "Forecast" or "Observed" |
| `indoors` | Dome or closed roof | "Indoors" |
| `not_yet` | The game window ends beyond the forecast horizon (~15 days ahead) | "Forecast not available yet" |
| `not_available` | No kickoff time, unknown stadium, or the provider failed or returned no data | "Not available" |

When `roof_pending` is true, show the forecast as "if the roof is open".

**WeatherHour**

| Field | Type | Notes |
|---|---|---|
| `time` | String | Start of the hour, RFC 3339 UTC |
| `condition` | String | `clear`, `cloudy`, `fog`, `rain`, `snow`, `storm`, or `""`. Treat unknown values as generic. |
| `temperature_f` | Double | °F |
| `precipitation_in` | Double | Inches. This includes snow's water equivalent, so don't call it "rain". |
| `snowfall_in` | Double | Inches |
| `wind_mph` | Double | |
| `gusts_mph` | Double | |

Hours with a missing reading are dropped, not filled with zeros.

Example:

```json
{
  "status": "available",
  "source": "observed",
  "roof_pending": false,
  "summary": "Clear 56°F → 49°F, wind gusts to 17 mph",
  "hours": [
    { "time": "2026-10-19T00:00:00Z", "condition": "clear", "temperature_f": 56, "precipitation_in": 0, "snowfall_in": 0, "wind_mph": 5.9, "gusts_mph": 16.3 }
  ]
}
```

### 3.5 BoxScore (`/games/{gameID}/boxscore`) — new

| Field | Type | Notes |
|---|---|---|
| `team_stats` | `[BoxTeamStat]` | ESPN's order; `[]` before kickoff |
| `players` | `[BoxCategory]` | Away team's categories first, then home; `[]` before kickoff |

**BoxTeamStat:** `name` (ESPN key, e.g. `firstDowns`), `label` (e.g. `1st Downs`), `home` and `away` (String, ESPN's display values).

**BoxCategory**

| Field | Type | Notes |
|---|---|---|
| `team` | String | Team abbreviation |
| `category` | String | `passing`, `rushing`, `receiving`, `fumbles`, `defensive`, ... Open string; other values may appear |
| `labels` | `[String]` | Column headers |
| `totals` | `[String]` | Team row, aligned with `labels` |
| `total_epa` | Double? | Sum of the athletes' EPA; `null` when none have one |
| `athletes` | `[BoxAthlete]` | |

**BoxAthlete:** `name`, `short_name` (nflverse style, e.g. `D.Prescott`), `jersey` (String, may be `""`), `stats` (`[String]`, aligned with `labels`), `epa` (Double?).

EPA rules:
- Only `passing`, `rushing` and `receiving` have EPA; other categories are always `null`.
- `epa` is the sum over the player's passes (passing), rushes (rushing) or targets (receiving) in nflverse play-by-play.
- `epa` and `total_epa` are `null`, **never** `0`, when play-by-play isn't published yet, when no play matched the player, or when two athletes in the same team and category share a `short_name`. Show `null` as "no data".
- A game with no ESPN id, or whose box score isn't available yet, is a 404 `{"error":"box score not available yet"}`. ESPN failing to answer is a 503 `{"error":"failed to fetch box score"}`.

### 3.6 TeamComparisonStats (`/games/{gameID}/stats`)

`home_team` and `away_team` (String), plus four `TeamUnitStats` objects: `home_offense`, `home_defense`, `away_offense` and `away_defense`. A defense unit holds the stats it allowed to the opposing offense.

| Field | Type | Notes |
|---|---|---|
| `plays` | Int | Scrimmage plays |
| `epa_per_play`, `rush_epa`, `pass_epa` | Double | Expected points added |
| `success_rate`, `pass_rate` | Double | Fraction 0–1 |
| `red_zone_trips`, `red_zone_tds` | Int | Drives reaching the opponent's 20, and those that ended in a TD |
| `red_zone_pct`, `third_down_pct`, `fourth_down_pct` | Double | Fraction 0–1 |
| `time_of_possession_ns` | Int64 | **Nanoseconds** |
| `explosive_plays`, `turnovers` | Int | |

### 3.7 QuarterPlays (`/games/{gameID}/plays`)

The response is an array with one entry per quarter: `quarter` (Int, 5 = OT), `plays` (`[PlayDetail]`) and `drives` (`[DriveSummary]?`). `drives` is `null` when no drive started in that quarter.

**PlayDetail**

| Field | Type | Notes |
|---|---|---|
| `play_id` | Int | Plays are sorted by this |
| `quarter`, `down`, `distance` | Int | `down` is 0 for kickoffs, PATs and similar plays |
| `yardline` | Int | Yards from the **opponent's** end zone: 75 = own 25, 20 = opponent 20 |
| `yards_gained` | Int | The offense's net yards on the play |
| `game_seconds_remaining` | Int | Seconds left in the game. Counts down from 3600 in regulation; in overtime it counts from 600 |
| `posteam` | String | Team with the ball, nflverse abbreviation (e.g. `GB`); `""` when unknown |
| `play_type` | String | `pass`, `run`, `punt`, `field_goal`, `kickoff`, `extra_point`, `qb_kneel`, `qb_spike`, `no_play`, or `""` |
| `description` | String | |
| `epa` | Double? | |
| `passer`, `receiver`, `rusher`, `tackler` | String | `""` when not applicable |
| `is_scoring_play` | Bool | Touchdowns only |
| `drive_id` | Int | 0 when the play isn't part of a drive |
| `drive_play_count`, `drive_yards` | Int | |
| `drive_result` | `DriveResult` | |
| `drive_top_ns` | Int64 | **Nanoseconds** |

**DriveSummary:** `drive_id`, `start_yardline`, `end_yardline`, `yards` and `play_count` (Int), `result` (`DriveResult`), and `top_ns` (Int64, nanoseconds).

### 3.8 DriveSummaryResponse (`/games/{gameID}/drives`)

`quarters` is a dictionary keyed by the quarter **as a string** (`"1"`–`"4"`, with `"5"` for OT). Quarters with no drive starts are left out. Sort the keys numerically.

- **QuarterDriveSummary:** `drives` (`[DriveDetail]`) and `total`, which has `home` and `away` fields, each a `TeamDriveTotal`.
- **TeamDriveTotal:** `drives`, `points` and `yards` (Int), and `time_of_possession` (String, `"M:SS"`).
- **DriveDetail:**
  - Int fields: `drive_id`, `start_yardline`, `end_yardline`, `plays_count`, `yards`, `points`.
  - `team` (String): the offense.
  - `time_of_possession` (String): `"M:SS"`, or `""`.
  - `result` (`DriveResult`).
  - `end_play_description`, `end_play_type` (String).
  - `plays` (`[PlayDetail]`).
  - Inside `/drives`, each play's `drive_*` fields are zero or empty. Read those values from the `DriveDetail` instead. `yards_gained`, `game_seconds_remaining` and `posteam` are filled there too.

### 3.9 DriveResult

`TOUCHDOWN`, `FIELD_GOAL`, `MISSED_FIELD_GOAL`, `PUNT`, `DOWNS`, `INTERCEPTION`, `FUMBLE_LOST`, `SAFETY`, `END_OF_HALF`, `END_OF_GAME`, `OTHER`, or `""`.

### 3.10 PodcastState (`/podcast/{season}/{week}`)

```json
{
  "epoch": "9f2c41d07ab3e655",
  "version": 37,
  "order": ["2026_14_DAL_GB", "2026_14_KC_BUF"],
  "main": { "elapsed_ms": 2530000, "started_at": "2026-12-07T21:03:12Z" },
  "games": { "2026_14_DAL_GB": { "elapsed_ms": 760000, "started_at": null, "done": true } },
  "running": "2026_14_NE_CHI",
  "removed": [],
  "server_time": "2026-12-07T21:45:00Z"
}
```

A timer's live value is `elapsed_ms + (server now − started_at)`; `started_at` is `null` when paused. `running` is `""` when no game is running. `version` goes up by one on every action. `epoch` is set when the server creates the record (`""` before the first action); a new `epoch` means the week was lost and started over. Games of the week missing from `order` follow it in kickoff order; games in `removed` are hidden.

---

## 4. Client notes (iOS / Codable)

1. Use `keyDecodingStrategy = .convertFromSnakeCase`.
2. **Decode growing values as strings, or as enums with an `unknown` fallback.** This applies to every `status` field, `report_status`, `condition`, `game_type` and `DriveResult`. A new value must not fail the whole response.
3. **Durations come in two formats:**
   - `_ns` fields are Int64 nanoseconds. Divide by 1,000,000,000 to get seconds.
   - `/drives` `time_of_possession` is an `"M:SS"` string.
4. Rates and percentages are fractions from 0 to 1. Multiply by 100 for display.
5. `kickoff` can be `""`. Decode it as a String, then parse it as ISO 8601.
6. `/drives` `quarters` is `[String: QuarterDriveSummary]`.
7. Data availability by game status:

| `status` | `/games/{id}` | `/injuries` | `/weather` | `/stats`, `/plays`, `/drives` |
|---|---|---|---|---|
| `scheduled` | Teams, kickoff, venue, odds (current), officials once announced | Report (fills in during the week), `in_game: null` | Forecast within ~15 days, else `not_yet` | 404 |
| `in_progress` | Live score, odds closed | Report + live `in_game` | Forecast | 404 |
| `final` (play-by-play pending) | Final score, odds result | Report + `in_game` | Observed | 404 |
| `final` (play-by-play published) | Same | Same | Observed | 200 |

8. **Freshness:** finished games are cached for 30 days and upcoming games for up to an hour. Live games are not cached. To follow a live game, poll `/api/games/{id}` every 30–60 s while it's on screen.

## 5. Changes

### From 0.2.0 to 0.3.0

| Change | Action for clients |
|---|---|
| `GET /api/current-week` added | New model `CurrentWeek`; use it to open the app on the current week |
| `GET /api/seasons/{year}/calendar` added | New model `CalendarWeek`; week labels and date ranges |
| `GET /api/games/{id}/boxscore` added | New models `BoxScore`, `BoxTeamStat`, `BoxCategory`, `BoxAthlete`; `epa` is nullable |
| `Game` gains `home_record`, `away_record`, `linescore`, `broadcast`, `leaders`, `odds`, `home_color`, `away_color`, `period`, `clock` | All optional; decode as optionals. Week lists include closing odds for final games; team schedules don't |
| `PlayDetail` gains `yards_gained`, `game_seconds_remaining`, `posteam` | Present on `/plays` and `/drives` |

### From 0.1.0 to 0.2.0

| Change | Action for clients |
|---|---|
| `GET /api/games/{id}/notes` removed | Use `Game.stadium` / `roof` / `surface` / `indoor`, plus `/weather` |
| `GET /api/games/{id}` returns `GameDetail` | Add `officials` and `odds` to the model |
| `Game.stadium_id` added (optional) | Optional field |
| `GET /api/games/{id}/injuries` added | New model |
| `GET /api/games/{id}/weather` added | New model |
