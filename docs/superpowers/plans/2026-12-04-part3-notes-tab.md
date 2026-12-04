# Part 3: Notes Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the Notes tab into a real pre-game and post-game briefing (injury report, in-game injuries, referee, venue, weather, odds) for every game, before kickoff and after.

**Architecture:** Three new upstream readers: the ESPN game summary (officials, venue fallbacks, odds, play text), the nflverse injuries parquet, and Open-Meteo hourly weather. Each is cached by game state. The `games` service merges them into three endpoints organized by what the data is: `GET /api/games/{id}` (now with officials and odds), `GET /api/games/{id}/injuries` and `GET /api/games/{id}/weather`. `/notes` goes away. The React Notes tab renders one section per data kind and never shows placeholders.

**Tech Stack:** Go 1.26 + chi, Apache Arrow v16 (parquet), go-redis, React 18 + TanStack Query + Tailwind, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-10-21-fixes-landing-week-notes-design.md`, Part 3 (3.1–3.8). Payload samples: `docs/research/espn-payloads/` (see its README).

## Global Constraints

- Free data only: ESPN public site API (no key), nflverse GitHub releases, Open-Meteo (no key). No paid service.
- **Never show placeholder data as real.** Missing → hide the field or say "Not available" / "Not announced yet" / "Injury report not published yet". No hard-coded "Clear", no 0% humidity, no "No injuries reported" when we lack data.
- US units throughout: °F, mph, inches.
- Freshness: finished games cache 30 days; upcoming games about 1 hour; **live games are not cached**; `games.csv` about a day (already done).
- Endpoints are organized by what the data is, not by upstream. `/stats`, `/plays`, `/drives` stay unchanged.
- All JSON keys snake_case. Every successful response uses the existing `{data, meta}` envelope via `respond`.
- Every API change updates `docs/api/openapi.yaml` and `docs/api/README.md` in the same task (an iOS client is being built from them).
- Backend: `cd backend && go test ./... && test -z "$(gofmt -l .)"` passes after every task. Frontend: `cd frontend && npm run test && npm run lint && npm run build` passes after Task 8.
- Default branch `master`; work on `feat/notes-tab`; conventional commits.

## Decisions this plan makes where the spec left room

- **One ESPN call for ESPN data.** The game summary (`/summary?event={espnId}`) has officials, `venue.grass`/`venue.indoor`, `pickcenter` open/close odds and play text with quarter and clock. It replaces the core odds API from 3.6. "Favorite won / covered / over-under" is derived from the closing line and the final score, which is exactly what `moneylineWinner`/`spreadWinner` encode.
- **In-game injuries come from ESPN play text only** (3.2 listed nflverse `desc` first, ESPN as fallback). It's the same wording, it works for live and just-finished games, and it saves a second parser.
- **Stadium coordinates** come from a static table of the 47 `stadium_id`s used since 2016 (Task 6). Coordinates are approximate (±0.01°), which is finer than Open-Meteo's grid. An ID missing from the table → weather `not_available` and a `slog.Warn`. The geocoding fallback is dropped (YAGNI). Only pre-2016 venues are affected.
- **Weather window:** the UTC hours from kickoff's hour through kickoff + 3.5 h, rounded up (5 hourly points for a 00:20Z kickoff: 00Z–04Z). The actual end time isn't used.
- **Forecast vs archive:** forecast API when kickoff is within the last 60 days or in the future; archive API otherwise. Kickoff more than 16 days ahead → `not_yet` with no upstream call.
- `surface` is blank for 115 of 272 games in 2026 `games.csv`, so the ESPN `venue.grass` fallback is the common path, not an edge case.
- The untracked drafts in `frontend/src/components/notes/` (`GameNotes.tsx`, `Injuries.tsx`, `VegasLines.tsx`, `Weather.tsx`, `index.ts`) target a shape the API never had. Task 8 deletes and replaces them.

## Review Focus

1. **Retractable roof before kickoff** (`games.csv` `roof` is `""` for 13 upcoming 2026 games, e.g. ATL97, PHO00, HOU00, IND00): weather shows the forecast with `roof_pending: true`, not "Indoors" and not hidden. Test in Task 7 (`TestWeather_RetractableRoofPending`).
2. **ESPN summary unavailable** (5xx, timeout, or no ESPN id): `GET /api/games/{id}` still returns 200 with `officials: []` and `odds: null`, and `/injuries` still returns the nflverse report with `in_game: null`. Tests in Task 3 (`TestGameDetail_SummaryDown`) and Task 5 (`TestInjuries_SummaryDown`).
3. **Push or pick'em** (final margin equals the spread, total equals the line, or spread 0): reported as `push`, or with no favorite, never as a win or loss. Test in Task 3 (`TestOddsResult_PushAndPickem`).
4. **Season before 2009**: injuries are `not_available` without any download, and the frontend says "Not available", not "not published yet". Tests in Task 4 (`TestInjuries_Pre2009`) and Task 8 (`InjuryReport.test.tsx`).
5. **Game more than 16 days ahead**: weather is `not_yet` with zero Open-Meteo requests. Test in Task 7 (`TestWeather_TooFarAhead`).

---

### Task 1: ESPN game summary client

**Files:**
- Create: `backend/internal/espn/summary.go`, `backend/internal/espn/summary_test.go`
- Create: `backend/internal/espn/testdata/summary_final_401873007.json`, `summary_scheduled_401873010.json` (copy from `docs/research/espn-payloads/summary-401873007-DAL-at-GB-final.json` and `summary-401873010-NE-at-CHI-scheduled.json`)

**Interfaces:**
- Produces:
  ```go
  type Official struct { Name, Position string; Order int }
  type Line struct { Open, Close *float64 } // nil when ESPN gives nothing parseable
  type Odds struct {
      Provider      string
      SpreadHome    Line // home team's spread: -3 = home favored by 3
      Total         Line
      MoneylineHome Line
      MoneylineAway Line
  }
  type SummaryPlay struct { Text string; Quarter int; Clock string } // Clock "15:00"
  type Summary struct {
      Status      Status
      Officials   []Official // sorted Referee first, then by Order
      VenueGrass  *bool      // gameInfo.venue.grass
      VenueIndoor *bool      // gameInfo.venue.indoor
      Odds        *Odds      // pickcenter[0]; nil when absent
      Plays       []SummaryPlay // drives.previous then drives.current, in order
  }
  func (c *Client) Summary(ctx context.Context, espnID string) (Summary, error)
  func parseLine(s string) *float64 // "+1.5"→1.5, "-3"→-3, "o54.5"/"u54.5"→54.5, "-166"→-166, "EVEN"→100, ""/junk→nil
  func summaryTTL(s Summary) (time.Duration, bool) // final 30d; scheduled 1h; in progress → not cacheable
  ```
- URL: `{base}/summary?event={espnID}`. Cache key `espn:v2:summary:{espnID}`. Status comes from `header.competitions[0].status.type` with the same mapping as `rawEvent.toEvent`.

- [ ] **Step 1: Write the failing tests** in `summary_test.go` (httptest server serving the fixtures; fake cache like the existing scoreboard tests):
  - `TestSummary_Final`: status `final`; the first official is `{Name:"Craig Wrolstad", Position:"Referee"}`; `*VenueGrass == true`; `Odds.Provider == "DraftKings"`; `SpreadHome {Open:-3, Close:1.5}`, `Total {51.5, 54.5}`, `MoneylineHome {-166, 102}`, `MoneylineAway {140, -122}`; `Plays` contains a play with `Text` containing `"DAL-K.Turpin was injured during the play"`, `Quarter 1`, `Clock "15:00"`.
  - `TestSummary_Scheduled`: status `scheduled`; `Officials` empty (ESPN `officials: null`); `SpreadHome {-1.5, -3}`, `Total {47.5, 50.5}`, `MoneylineHome {-120, -155}`, `MoneylineAway {100, 130}`; `Plays` empty.
  - `TestParseLine`: the table in the interface comment.
  - `TestSummary_InProgressNotCached`: a fixture whose status state is `"in"`, called twice → 2 upstream requests. `TestSummary_FinalCached`: called twice → 1 request.
  - `TestSummary_Upstream500`: returns an error and caches nothing.
- [ ] **Step 2: Run** `cd backend && go test ./internal/espn/ -run 'Summary|ParseLine'`. Expect FAIL (undefined).
- [ ] **Step 3: Implement** `summary.go`, decoding only the fields above (`gameInfo.officials[].{fullName,position.name,order}`, `gameInfo.venue.{grass,indoor}`, `pickcenter[0].{provider.name,pointSpread.home,total.over,moneyline.home,moneyline.away}.{open,close}.{line|odds}`, `drives.{previous,current}[].plays[].{text,period.number,clock.displayValue}`). Spread uses `pointSpread.home.*.line`, total uses `total.over.*.line`, moneylines use `*.odds`.
- [ ] **Step 4: Run** the same command. Expect PASS.
- [ ] **Step 5: Commit** `feat(espn): game summary client with officials, venue, odds and play text`.

---

### Task 2: In-game injuries from play text

**Files:**
- Create: `backend/internal/espn/injury_text.go`, `backend/internal/espn/injury_text_test.go`

**Interfaces:**
- Consumes: `SummaryPlay` (Task 1).
- Produces:
  ```go
  type InGameInjury struct {
      Team, Player           string // Team is ESPN's abbreviation as written ("DAL", "WSH")
      Quarter                int
      Clock                  string
      Returned               bool
      ReturnQuarter          int
      ReturnClock            string
  }
  func ParseInGameInjuries(plays []SummaryPlay) []InGameInjury // in play order
  ```
- Patterns (one play's text can contain several): `TEAM-[NN-]Name was injured during the play` and `Injury Update: TEAM-[NN-]Name has returned to the game`. `TEAM` is 2–3 capital letters, `NN` an optional jersey number, `Name` like `K.Turpin`, `A.St. Brown`, `J.Smith-Njigba`. A return matches the most recent unreturned injury with the same team and player. A player injured twice gets two entries.

- [ ] **Step 1: Write the failing tests:**
  - `TestParseInGameInjuries_Fixture`: the plays of `testdata/summary_final_401873007.json` (through `Summary`, or decode the fixture in the test) give exactly 5 injuries in this order: `DAL K.Turpin Q1 15:00 not returned`; `GB M.Lloyd Q1 1:53 returned Q2 12:44`; `DAL D.Winters Q2 13:36 not returned`; `GB T.Kraft Q2 1:45 returned Q3 14:55`; `GB B.Cisse Q4 8:09 not returned`.
  - `TestParseInGameInjuries_JerseyNumber`: `"WAS-17-T.McLaurin was injured during the play."` → `{Team:"WAS", Player:"T.McLaurin"}`.
  - `TestParseInGameInjuries_ReturnInSamePlayAsPenalty`: `"Injury Update: GB-T.Kraft has returned to the game. PENALTY on GB-S.Rhyan, Offensive Holding"` after a Kraft injury → returned, and no injury for S.Rhyan.
  - `TestParseInGameInjuries_TwiceInjured`: injured, returned, injured again → 2 entries, the second not returned.
- [ ] **Step 2: Run** `go test ./internal/espn/ -run InGame`. Expect FAIL.
- [ ] **Step 3: Implement** with two package-level `regexp.MustCompile` patterns.
- [ ] **Step 4: Run.** Expect PASS.
- [ ] **Step 5: Commit** `feat(espn): parse in-game injuries and returns from play text`.

---

### Task 3: Game detail with officials, odds and venue fallbacks; remove `/notes`

**Files:**
- Create: `backend/internal/games/detail.go`, `backend/internal/games/detail_test.go`
- Modify: `backend/internal/games/service.go` (`ESPNSource` gains `Summary`; `Game` gains `StadiumID`), `backend/internal/games/service_test.go` (the fake implements `Summary`)
- Modify: `backend/internal/handlers/handlers.go` (`GameService` gains `GameDetail`; `GameDetailHandler` uses it; delete `GameNotes` and `GameNotesHandler`), `backend/internal/handlers/handlers_test.go`
- Modify: `backend/cmd/api/main.go` (drop the `/notes` route)
- Modify: `docs/api/openapi.yaml`, `docs/api/README.md`

**Interfaces:**
- Consumes: `espn.Summary`, `espn.Odds`, `espn.Official` (Task 1).
- Produces:
  ```go
  // service.go
  type ESPNSource interface { /* existing */ ; Summary(ctx context.Context, espnID string) (espn.Summary, error) }
  // Game gains: StadiumID string `json:"stadium_id,omitempty"` (from GameRef.StadiumID in toGame and fromRef)

  // detail.go
  type Official struct { Name string `json:"name"`; Position string `json:"position"` }
  type OddsLine struct { Open *float64 `json:"open"`; Close *float64 `json:"close"` }
  type OddsResult struct {
      Favorite    string `json:"favorite"`     // team abbr; "" for pick'em
      FavoriteWon *bool  `json:"favorite_won"` // nil for pick'em or a tie
      Spread      string `json:"spread"`       // "covered" | "not_covered" | "push" | "" (pick'em)
      Total       string `json:"total"`        // "over" | "under" | "push"
  }
  type Odds struct {
      Provider      string      `json:"provider"`
      Closed        bool        `json:"closed"` // true once the game has started: Close is the closing line; else it's the current line
      Spread        OddsLine    `json:"spread"` // home team's line
      Total         OddsLine    `json:"total"`
      MoneylineHome OddsLine    `json:"moneyline_home"`
      MoneylineAway OddsLine    `json:"moneyline_away"`
      Result        *OddsResult `json:"result"` // final games only
  }
  type GameDetail struct {
      Game
      Officials []Official `json:"officials"` // never null; [] until announced
      Odds      *Odds      `json:"odds"`
  }
  func (s *Service) GameDetail(ctx context.Context, gameID string) (GameDetail, error)
  func oddsResult(spreadHome, total float64, home, away string, homeScore, awayScore int) OddsResult
  ```
- Venue fallbacks applied in `GameDetail`: `Surface == ""` and `VenueGrass != nil` → `"grass"` or `"artificial"`. `Roof == ""`, game final and `VenueIndoor != nil` → `Indoor = *VenueIndoor` (Roof stays `""`).
- A summary error, or an empty `ESPNID`, is logged with `slog.Warn` and gives `Officials: []`, `Odds: nil`. Never a 5xx.

- [ ] **Step 1: Write the failing tests** (`detail_test.go`, fake ESPN source returning the Task 1 fixtures):
  - `TestGameDetail_Final` (`2026_06_DAL_GB`, fake scoreboard with GB 23, DAL 13): `Officials[0] == {"Craig Wrolstad","Referee"}`; `Odds.Closed == true`; `Odds.Spread == {-3, 1.5}`; `Odds.Result == {Favorite:"DAL", FavoriteWon:false, Spread:"not_covered", Total:"under"}`; `Surface == "grass"` when the index ref has a blank surface.
  - `TestGameDetail_Scheduled` (`2026_07_NE_CHI`): `Officials` is non-nil and empty; `Odds.Closed == false`; `Odds.Result == nil`.
  - `TestGameDetail_SummaryDown` *(Review Focus 2)*: Summary returns an error → no error, `Officials` empty, `Odds == nil`, the game fields are still filled.
  - `TestOddsResult_PushAndPickem` *(Review Focus 3)*: spread −3 home, home wins by 3 → `Spread:"push"`, `FavoriteWon:true`; total 44 with a 44-point game → `"push"`; spread 0 → `Favorite:""`, `FavoriteWon:nil`, `Spread:""`; tied game → `FavoriteWon:nil`.
  - `handlers_test.go`: `TestGameDetailHandler` decodes `officials` and `odds`. Delete the `GameNotesHandler` tests. The compiler then guarantees `/notes` is gone, since the handler no longer exists.
- [ ] **Step 2: Run** `go test ./internal/games/ ./internal/handlers/ ./cmd/api/`. Expect FAIL.
- [ ] **Step 3: Implement.** `GameDetail` calls `s.Game`, then `s.es.Summary` when `ESPNID != ""`. Favorite = home if close spread < 0, away if > 0. Covered when the favorite's margin > |spread|, push when equal. Use Close lines; if a Close is nil, fall back to Open; if both are nil, no Result.
- [ ] **Step 4: Update docs:** add `Official`, `Odds`, `OddsLine`, `OddsResult` and `GameDetail` schemas to `openapi.yaml` and make `GET /api/games/{gameID}` return `GameDetail`; add `stadium_id` to `Game`; delete the `/notes` path and the `GameNotes` schema; update the endpoint table and Gotchas in `docs/api/README.md` (`odds.closed`, `result` null until final, `officials` `[]` until announced).
- [ ] **Step 5: Run** `go test ./... && test -z "$(gofmt -l .)"`. Expect PASS.
- [ ] **Step 6: Commit** `feat(api): game detail with officials, odds and venue fallbacks; drop /notes`.

---

### Task 4: nflverse injury report reader

**Files:**
- Create: `backend/internal/nflverse/injuries.go`, `backend/internal/nflverse/injuries_test.go`
- Create: `backend/internal/nflverse/testdata/injuries_2026.parquet` (copy of `docs/research/espn-payloads/nflverse/injuries_2026.parquet`, 48 KB)
- Modify: `backend/internal/nflverse/pbp_store.go` (`Options.InjuriesURLFormat`, `Options.InjuriesRefetch` defaults), `backend/internal/nflverse/client.go` (per-season injuries state)

**Interfaces:**
- Produces:
  ```go
  type Injury struct {
      Season, Week                       int
      Team, Name, Position               string
      ReportInjury, ReportStatus         string // report_primary_injury, report_status ("" when null)
      PracticeInjury, PracticeStatus     string // practice_primary_injury, practice_status
  }
  var ErrInjuriesNotAvailable = errors.New("injury data not available for this season") // season < 2009
  var ErrInjuriesNotPublished = errors.New("injury report not published yet")           // upstream 404
  func (c *Client) Injuries(ctx context.Context, season int) ([]Injury, error)
  func ParseInjuries(r parquet.ReaderAtSeeker) ([]Injury, error)
  ```
- Defaults: `InjuriesURLFormat = "https://github.com/nflverse/nflverse-data/releases/download/injuries/injuries_%d.parquet"`, `InjuriesRefetch = time.Hour`. Parsed rows are kept in memory per season and re-downloaded at most once per `InjuriesRefetch` (singleflight, like pbp seasons). A failed refetch keeps serving the last good rows. Columns are located by name; nulls become `""`.

- [ ] **Step 1: Write the failing tests:**
  - `TestParseInjuries_Fixture`: 1812 rows. The week 6 DAL rows number 13 and include `{Name:"Cobie Durant", Position:"CB", ReportInjury:"Hamstring", ReportStatus:"Out", PracticeStatus:"Did Not Participate In Practice"}`. Week 6 GB has 14 rows.
  - `TestInjuries_Pre2009` *(Review Focus 4)*: `Injuries(ctx, 2008)` → `ErrInjuriesNotAvailable` and zero HTTP requests.
  - `TestInjuries_NotPublished`: upstream 404 → `ErrInjuriesNotPublished`.
  - `TestInjuries_Refetch`: two calls within `InjuriesRefetch` → 1 download; after advancing `Options.Now` past it → 2. A failing second download still returns the first rows.
- [ ] **Step 2: Run** `go test ./internal/nflverse/ -run Injur`. Expect FAIL.
- [ ] **Step 3: Implement** with `pqarrow` + `array.NewTableReader`, as in `pbp_parse.go`.
- [ ] **Step 4: Run.** Expect PASS.
- [ ] **Step 5: Commit** `feat(nflverse): injury report reader with per-season refresh`.

---

### Task 5: `GET /api/games/{gameID}/injuries`

**Files:**
- Create: `backend/internal/games/injuries.go`, `backend/internal/games/injuries_test.go`
- Modify: `backend/internal/games/service.go` (`NewService` takes the new sources; update every `NewService` call in `service_test.go`), `backend/internal/handlers/handlers.go` (`GameInjuriesHandler`), `backend/cmd/api/main.go` (route + wiring), `docs/api/openapi.yaml`, `docs/api/README.md`

**Interfaces:**
- Consumes: `nflverse.Injury`, `ErrInjuriesNotAvailable`, `ErrInjuriesNotPublished` (Task 4); `espn.ParseInGameInjuries` (Task 2); `Service.Game` and `ESPNSource.Summary` (Task 3).
- Produces:
  ```go
  type InjurySource interface { Injuries(ctx context.Context, season int) ([]nflverse.Injury, error) }
  func NewService(ix IndexSource, es ESPNSource, inj InjurySource) *Service // Task 7 appends a WeatherSource parameter
  type ReportedPlayer struct {
      Name           string `json:"name"`
      Position       string `json:"position"`
      Injury         string `json:"injury"`          // report injury, else practice injury
      ReportStatus   string `json:"report_status"`   // Out | Doubtful | Questionable | ""
      PracticeStatus string `json:"practice_status"`
  }
  type InjuryReport struct {
      Status string           `json:"status"` // "available" | "not_published" | "not_available"
      Home   []ReportedPlayer `json:"home"`   // never null
      Away   []ReportedPlayer `json:"away"`
  }
  type InGamePlayer struct {
      Player         string `json:"player"`
      Quarter        int    `json:"quarter"`
      Clock          string `json:"clock"`
      Returned       bool   `json:"returned"`
      ReturnQuarter  int    `json:"return_quarter"`
      ReturnClock    string `json:"return_clock"`
  }
  type InGameInjuries struct { Home []InGamePlayer `json:"home"`; Away []InGamePlayer `json:"away"` }
  type GameInjuries struct {
      Report InjuryReport    `json:"report"`
      InGame *InGameInjuries `json:"in_game"` // null before kickoff or when ESPN can't provide play text
  }
  func (s *Service) Injuries(ctx context.Context, gameID string) (GameInjuries, error)
  ```
- Report rows: `Season == game.Season && Week == game.Week && Team ∈ {home, away}`. No rows → `not_published`. Sort: `ReportStatus` Out < Doubtful < Questionable < any other non-empty value < empty, then by `Name`.
- In-game: only when `Status` is `in_progress` or `final` and `ESPNID != ""`. ESPN team abbreviations go through `normalizeAbbr` before home/away assignment; an injury whose team matches neither side is dropped.
- Handler: `ErrNotFound` → 404, other errors → 503, like `GameDetailHandler`. A Summary error alone does not fail the request.

- [ ] **Step 1: Write the failing tests** (`injuries_test.go`, fake `InjurySource` backed by `nflverse.ParseInjuries` on the Task 4 fixture):
  - `TestInjuries_ReportSortedBySeverity` (`2026_06_DAL_GB`): `Report.Status == "available"`; `len(Home) == 14`, `len(Away) == 13`; `Home[0..3]` names are `Benjamin St-Juste, Javon Hargrave, Jonathan Ford, Skyy Moore` (all Out), `Home[4]` is `Jordon Riley` (Doubtful); `Away[0..1]` are `Cobie Durant, Drew Shelton`.
  - `TestInjuries_InGameFinal`: `InGame.Away` = K.Turpin and D.Winters; `InGame.Home` = M.Lloyd (returned Q2 12:44), T.Kraft, B.Cisse.
  - `TestInjuries_Scheduled`: `InGame == nil`; a week with no rows gives `Report.Status == "not_published"` and empty, non-null slices.
  - `TestInjuries_SummaryDown` *(Review Focus 2)*: the report is still filled, `InGame == nil`, no error.
  - `TestInjuries_Pre2009`: the source returns `ErrInjuriesNotAvailable` → `Report.Status == "not_available"`.
  - `handlers_test.go` `TestGameInjuriesHandler`: 200 and the JSON keys `report.status`, `in_game`.
- [ ] **Step 2: Run** `go test ./internal/games/ ./internal/handlers/`. Expect FAIL.
- [ ] **Step 3: Implement**, register `r.Get("/games/{gameID}/injuries", handlers.GameInjuriesHandler(gameService))`, and pass `nflClient` as the `InjurySource` in `main.go`.
- [ ] **Step 4: Update docs:** the path and schemas in `openapi.yaml`; the endpoint table in `docs/api/README.md`, plus a note that `in_game` is null before kickoff.
- [ ] **Step 5: Run** `go test ./... && test -z "$(gofmt -l .)"`. Expect PASS.
- [ ] **Step 6: Commit** `feat(api): injuries endpoint with injury report and in-game injuries`.

---

### Task 6: Open-Meteo weather client and helpers

**Files:**
- Create: `backend/internal/weather/client.go`, `stadiums.go`, `conditions.go`, `summary.go`, and a `_test.go` for each

**Interfaces:**
- Produces:
  ```go
  package weather
  type Coord struct{ Lat, Lon float64 }
  func StadiumCoord(stadiumID string) (Coord, bool)
  type Hour struct {
      Time            time.Time `json:"time"`      // UTC
      Condition       string    `json:"condition"` // clear | cloudy | fog | rain | snow | storm | ""
      TemperatureF    float64   `json:"temperature_f"`
      PrecipitationIn float64   `json:"precipitation_in"`
      SnowfallIn      float64   `json:"snowfall_in"`
      WindMph         float64   `json:"wind_mph"`
      GustsMph        float64   `json:"gusts_mph"`
  }
  type Query struct { Coord Coord; From, To time.Time; Archive bool } // From/To: whole UTC hours, inclusive
  type Options struct { ForecastURL, ArchiveURL string; HTTP *http.Client } // defaults below, 10s timeout
  func NewClient(c cache.Cache, opts Options) *Client
  func (c *Client) Hourly(ctx context.Context, q Query, ttl time.Duration) ([]Hour, error) // ttl 0 = don't cache
  func Condition(wmoCode int) string
  func Summarize(hours []Hour) string
  ```
- Defaults: `ForecastURL = "https://api.open-meteo.com/v1/forecast"`, `ArchiveURL = "https://archive-api.open-meteo.com/v1/archive"`. Query string: `latitude`, `longitude`, `hourly=temperature_2m,precipitation,snowfall,weather_code,wind_speed_10m,wind_gusts_10m`, `temperature_unit=fahrenheit`, `wind_speed_unit=mph`, `precipitation_unit=inch`, `timezone=GMT`, `start_date`/`end_date` = the UTC dates of From/To. Returned hours are filtered to `[From, To]`. Cache key `weather:v1:{lat:.3f}:{lon:.3f}:{From unix}:{To unix}:{forecast|archive}`.
- `Condition`: 0,1 → clear; 2,3 → cloudy; 45,48 → fog; 51–57, 61–67, 80–82 → rain; 71–77, 85, 86 → snow; 95–99 → storm; else `""`.
- `Summarize` (empty input → `""`): `"{Cond0} {T0}°F"`. If the last hour's condition differs: `"{Cond0} → {CondN} {T0}°F"`. If the rounded last temperature differs: `"… {T0}°F → {TN}°F"`. Then `", wind gusts to {max gust} mph"` when the max gust ≥ 15, `", {sum precip:.2f} in precipitation"` when > 0 (Open-Meteo's precipitation includes snow's water equivalent), `", {sum snow:.1f} in snow"` when > 0. Conditions are capitalized and temperatures and gusts rounded to whole numbers. Example: `"Clear 56°F → 49°F, wind gusts to 17 mph"`.
- `stadiums.go`, approximate coordinates:

  | id | lat, lon | id | lat, lon | id | lat, lon |
  |---|---|---|---|---|---|
  | ATL00 | 33.758, -84.401 | ATL97 | 33.755, -84.401 | BAL00 | 39.278, -76.623 |
  | BOS00 | 42.091, -71.264 | BUF00 | 42.774, -78.787 | CAR00 | 35.226, -80.853 |
  | CHI98 | 41.862, -87.617 | CIN00 | 39.095, -84.516 | CLE00 | 41.506, -81.700 |
  | DAL00 | 32.748, -97.093 | DEN00 | 39.744, -105.020 | DET00 | 42.340, -83.046 |
  | FRA00 | 50.069, 8.645 | GER00 | 48.219, 11.625 | GNB00 | 44.501, -88.062 |
  | HOU00 | 29.685, -95.411 | IND00 | 39.760, -86.164 | JAX00 | 30.324, -81.637 |
  | KAN00 | 39.049, -94.484 | LAX01 | 33.953, -118.339 | LAX97 | 33.864, -118.261 |
  | LAX99 | 34.014, -118.288 | LON00 | 51.556, -0.280 | LON01 | 51.456, -0.342 |
  | LON02 | 51.604, -0.066 | MAD01 | 40.453, -3.688 | MEL00 | -37.820, 144.983 |
  | MEX00 | 19.303, -99.150 | MIA00 | 25.958, -80.239 | MIN01 | 44.974, -93.258 |
  | MUN01 | 48.219, 11.625 | NAS00 | 36.166, -86.771 | NOR00 | 29.951, -90.081 |
  | NYC01 | 40.814, -74.074 | OAK00 | 37.752, -122.201 | PAR00 | 48.924, 2.360 |
  | PHI00 | 39.901, -75.168 | PHO00 | 33.528, -112.263 | PIT00 | 40.447, -80.016 |
  | RIO00 | -22.912, -43.230 | SAO00 | -23.545, -46.474 | SDG00 | 32.783, -117.120 |
  | SEA00 | 47.595, -122.332 | SFO01 | 37.403, -121.970 | TAM00 | 27.976, -82.503 |
  | VEG00 | 36.091, -115.184 | WAS00 | 38.908, -76.865 | | |

- [ ] **Step 1: Write the failing tests:**
  - `TestStadiumCoord`: `GNB00` → `{44.501, -88.062}`, true; all 47 IDs present; `XXX00` → false.
  - `TestCondition`: one code from each band, plus `4 → ""`.
  - `TestSummarize`: the example above (hours: clear 56°F, …, clear 49°F, max gust 17); a constant-temperature, gusts-below-15 case → `"Cloudy 40°F"`; rain 0.12 in + clear → rain → `"Clear → Rain 61°F → 58°F, 0.12 in precipitation"`; clear → cloudy at a constant 40°F → `"Clear → Cloudy 40°F"`; empty → `""`.
  - `TestHourly_RequestAndFilter` (httptest): asserts the query parameters above (units, `timezone=GMT`, `start_date=2026-10-19`, `end_date=2026-10-19` for From 00:00Z / To 04:00Z) and returns 24 hourly rows; the result has exactly 5 hours with mapped conditions.
  - `TestHourly_Archive`: `Archive: true` hits the archive URL.
  - `TestHourly_TTLZeroNotCached`: two calls with ttl 0 → 2 requests; with ttl 1h → 1.
- [ ] **Step 2: Run** `go test ./internal/weather/`. Expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expect PASS.
- [ ] **Step 5: Commit** `feat(weather): Open-Meteo hourly client, stadium coordinates and summary line`.

---

### Task 7: `GET /api/games/{gameID}/weather`

**Files:**
- Create: `backend/internal/games/weather.go`, `backend/internal/games/weather_test.go`
- Modify: `backend/internal/handlers/handlers.go` (`GameWeatherHandler`), `backend/cmd/api/main.go` (weather client, route, `NewService` wiring), `docs/api/openapi.yaml`, `docs/api/README.md`

**Interfaces:**
- Consumes: `weather.Client.Hourly`, `weather.StadiumCoord`, `weather.Summarize`, `weather.Hour` (Task 6); `Game.StadiumID`, `Game.Roof`, `Service.GameDetail` (Task 3).
- Produces:
  ```go
  type WeatherSource interface { Hourly(ctx context.Context, q weather.Query, ttl time.Duration) ([]weather.Hour, error) }
  func NewService(ix IndexSource, es ESPNSource, inj InjurySource, wx WeatherSource) *Service // update every caller
  type GameWeather struct {
      Status      string         `json:"status"`       // "available" | "indoors" | "not_yet" | "not_available"
      Source      string         `json:"source"`       // "forecast" | "observed" | ""
      RoofPending bool           `json:"roof_pending"` // retractable roof, decision not known yet
      Summary     string         `json:"summary"`
      Hours       []weather.Hour `json:"hours"`        // never null
  }
  func (s *Service) Weather(ctx context.Context, gameID string) (GameWeather, error)
  ```
- Rules, in order:
  1. Roof `dome` or `closed`, or (Roof `""` and the game is final and `Indoor`) → `indoors`.
  2. Roof `""` and not final → treat as outdoors with `RoofPending: true`.
  3. No kickoff, or no coordinates for `StadiumID` → `not_available` (and `slog.Warn` for a missing ID).
  4. Kickoff > now + 16 days → `not_yet`, no upstream call.
  5. Window From = kickoff truncated to the hour, To = kickoff + 3h30m rounded up to the hour. `Archive` when kickoff < now − 60 days.
  6. TTL: final 30 days; scheduled 1 hour; in progress 0. `Source` = `observed` when final, else `forecast`.
  7. An upstream error → `not_available` and `slog.Warn`. The endpoint still returns 200.
- Use `GameDetail` (not `Game`) so the ESPN indoor fallback from Task 3 applies.

- [ ] **Step 1: Write the failing tests** (fake `WeatherSource` that records queries; fixed `s.now`):
  - `TestWeather_OutdoorFinal` (DAL @ GB, kickoff `2026-10-19T00:20Z`, now 2026-12-04): one query with From `00:00Z`, To `04:00Z`, `Archive: false`, ttl 30 days, coord GNB00; `Source "observed"`; `Summary` non-empty.
  - `TestWeather_Dome`: roof `dome` → `indoors`, zero queries.
  - `TestWeather_RetractableRoofPending` *(Review Focus 1)*: roof `""`, status scheduled, stadium ATL97 → `available`, `RoofPending: true`, ttl 1h.
  - `TestWeather_TooFarAhead` *(Review Focus 5)*: kickoff now + 20 days → `not_yet`, zero queries.
  - `TestWeather_OldGameUsesArchive`: kickoff 2024-09-08 → `Archive: true`.
  - `TestWeather_UnknownStadium` and `TestWeather_UpstreamError` → `not_available`, no error.
  - `TestWeather_InProgressNotCached`: ttl 0.
  - `handlers_test.go` `TestGameWeatherHandler`: 200 and the keys `status`, `hours`.
- [ ] **Step 2: Run** `go test ./internal/games/ ./internal/handlers/`. Expect FAIL.
- [ ] **Step 3: Implement**; register `r.Get("/games/{gameID}/weather", handlers.GameWeatherHandler(gameService))`; build `weather.NewClient(sharedCache, weather.Options{})` in `main.go` and pass it to `NewService`.
- [ ] **Step 4: Update docs:** the path, the `GameWeather` and `WeatherHour` schemas, and the units (°F, mph, inches) in `openapi.yaml` and `docs/api/README.md`.
- [ ] **Step 5: Run** `go test ./... && test -z "$(gofmt -l .)"`. Then a manual check: `go run ./cmd/api` with local Redis and `curl localhost:8080/api/games/2026_06_DAL_GB/weather` → `available` with 5 hours.
- [ ] **Step 6: Commit** `feat(api): weather endpoint with forecast, observed conditions and roof handling`.

---

### Task 8: Notes tab UI

**Files:**
- Delete: `frontend/src/components/notes/` (the untracked drafts)
- Create: `frontend/src/components/notes/NotesTab.tsx`, `InjuryReport.tsx`, `InGameInjuries.tsx`, `Officials.tsx`, `Venue.tsx`, `WeatherSection.tsx`, `OddsSection.tsx`, `labels.ts`, `index.ts`
- Create tests: `labels.test.ts`, `InjuryReport.test.tsx`, `WeatherSection.test.tsx`, `OddsSection.test.tsx`, `Officials.test.tsx`
- Modify: `frontend/src/api/types.ts` (add `GameDetail`, `Official`, `Odds`, `OddsLine`, `OddsResult`, `GameInjuries`, `InjuryReport`, `ReportedPlayer`, `InGameInjuries`, `InGamePlayer`, `GameWeather`, `WeatherHour`, matching the Go JSON exactly; delete `GameNotes`; `Game` gains `stadium_id?: string`), `frontend/src/api/client.ts` (`getGame` returns `GameDetail`; add `getGameInjuries`, `getGameWeather`; delete `getGameNotes`), `frontend/src/hooks/useGames.ts` (add `useGameInjuries`, `useGameWeather`; delete `useGameNotes`), `frontend/src/pages/GamePage.tsx` (Notes tab renders `<NotesTab game={game} />`; delete the inline `GameNotesPanel`)

**Interfaces:**
- Consumes: the JSON from Tasks 3, 5 and 7.
- Produces:
  ```ts
  // labels.ts
  export function roofLabel(roof: string, indoor: boolean, pending: boolean): string
  //  outdoors→"Outdoors", dome→"Indoors", closed→"Retractable roof, closed", open→"Retractable roof, open",
  //  "" + pending→"Retractable roof (decision pending)", "" + indoor→"Indoors", else→"Not available"
  export function surfaceLabel(surface: string): string
  //  grass→"Natural grass", fieldturf→"FieldTurf", sportturf→"SportTurf", matrixturf→"Matrix Turf",
  //  a_turf→"A-Turf", astroturf→"AstroTurf", artificial→"Artificial turf", ""→"Not available", other→as is
  export function americanOdds(n: number | null): string // 102→"+102", -166→"-166", null→"—"
  export function NotesTab(props: { game: GameDetail }): JSX.Element
  ```
- Section order: Injury report, Injured during the game, Referee, Venue, Weather, Odds. Each section owns its loading state, so a slow weather call doesn't hold the others.
- Copy (exact):
  - Injury report title `"Injury report"`. Statuses: `not_published` → `"Injury report not published yet"`; `not_available` → `"Not available"`. Grouped by team; each row shows name, position, injury, and `report_status` if set, else `practice_status`.
  - Injured during the game: hidden when `in_game` is null. Otherwise a list per team, `"Q{quarter} {clock}"`, plus `" · returned Q{n} {clock}"` when returned. When both lists are empty: `"No in-game injuries in the play-by-play"`. That sentence is a real fact here, because play text exists.
  - Referee: the Referee's name, with the full crew in a collapsible list; officials `[]` → `"Not announced yet"`.
  - Venue: stadium, `roofLabel`, `surfaceLabel`.
  - Weather: `indoors` → `"Indoors"`; `not_yet` → `"Forecast not available yet"`; `not_available` → `"Not available"`; `available` → the summary line, an hourly row (local time, condition, °F, wind/gusts mph, precipitation in), a `"Forecast"` or `"Observed"` tag from `source`, and `"Roof decision pending"` when `roof_pending`.
  - Odds: `odds` null → `"Not available"`. Otherwise three rows (Spread with home team's line, Total, Moneyline home/away) showing `open → close`, with the second column headed `"Close"` when `closed` and `"Current"` otherwise. Under it when `result` is set: `"{favorite} favored · won|lost · covered|didn't cover|push · total over|under|push"`; pick'em → `"Pick'em · total …"`.

- [ ] **Step 1: Delete the drafts:** `rm -r frontend/src/components/notes`.
- [ ] **Step 2: Write the failing tests:**
  - `labels.test.ts`: every mapping listed above.
  - `InjuryReport.test.tsx` *(Review Focus 4)*: `not_available` shows `"Not available"` and not `"not published"`; `not_published` shows `"Injury report not published yet"`; `available` shows `Cobie Durant` with `"Out"`, and for a practice-only player their `practice_status`.
  - `WeatherSection.test.tsx`: `indoors` → `"Indoors"` and no temperatures; `roof_pending` → `"Roof decision pending"`; `available` renders the summary text verbatim; no `"0%"` or `"Clear"` appears when `hours` is empty.
  - `OddsSection.test.tsx`: DAL @ GB final odds → header `"Close"`, spread `-3 → +1.5`, `"DAL favored · lost · didn't cover · total under"`; scheduled → header `"Current"`, no result line; null → `"Not available"`.
  - `Officials.test.tsx`: `[]` → `"Not announced yet"`; the crew shows `"Craig Wrolstad"` first.
- [ ] **Step 3: Run** `cd frontend && npx vitest run src/components/notes`. Expect FAIL.
- [ ] **Step 4: Implement** the types, client, hooks, components and `GamePage` wiring. Hooks: `useGameInjuries(gameId)` → `['gameInjuries', gameId]`; `useGameWeather(gameId)` → `['gameWeather', gameId]`; both `enabled: !!gameId`.
- [ ] **Step 5: Run** `npm run test && npm run lint && npm run build`. Expect PASS. Then the manual check: `npm run dev` against the local API, and open `/game/2026_06_DAL_GB` and a scheduled game's Notes tab.
- [ ] **Step 6: Commit** `feat(frontend): Notes tab with injuries, referee, venue, weather and odds`.
