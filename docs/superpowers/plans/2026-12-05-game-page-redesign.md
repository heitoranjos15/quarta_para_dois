# Game Page and Scoreboard Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the game page and home scoreboard after ESPN. The work adds team colors checked for contrast, paired stat bars, a box score with per-player EPA, a Big Plays field chart, drive tags, a restyled Notes tab, and a week scoreboard with odds and leaders. Recharts is dropped.

**Architecture:**
- **Backend:** extends what it already reads from ESPN and nflverse. The scoreboard event gains records, line score, broadcast, leaders, odds and colors. The summary gains the box score. nflverse plays gain yards gained, clock and possession. Those feed:
  - new fields on `Game`
  - `/boxscore`
  - `/current-week`
  - `/seasons/{y}/calendar`
- **Frontend:** a token-based theme plus small hand-written SVG and CSS charts. It's built page by page: game page tabs first, then Notes, then the home scoreboard.

**Tech Stack:** Go 1.26, chi, go-redis, testify, miniredis; React 18, TypeScript, TanStack Query 5, Tailwind, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-04-game-page-redesign-design.md`. Mockups: `docs/superpowers/specs/2026-12-04-game-page-redesign-mockups.html`. When the spec and the mockups disagree, the spec wins.

## Global Constraints

- **Free data only:** ESPN public APIs, nflverse, Open-Meteo.
- **API changes are additive only:** no existing field is renamed, removed or retyped, because the iOS client depends on them. Every API change updates `docs/api/openapi.yaml`, `docs/api/README.md` and `docs/api/SPEC.md` in the same task. Values that may grow are documented as open strings.
- **Never show placeholder data as real:** missing → hide the field, or show "Not available" / "—". Never 0.
- **Freshness:**
  - final: 30 days
  - upcoming: ≤ 1 hour and never past kickoff
  - live: not cached
  - `games.csv`: about a day (unchanged)
- **ESPN cache shape:** any change to a cached ESPN type bumps `cacheVersion` in `backend/internal/espn/client.go` (currently `"v2"`), so values cached by the old build are ignored.
- **Colors:**
  - Team colors must contrast **≥ 3:1** with the page background. Otherwise use the alternate color. If both fail, lighten the color (dark theme) or darken it (light theme) until it passes.
  - The away team is **always hatched**.
  - A view uses team colors **or** result colors, never both.
  - Color is never the only signal.
- **Units:** US units (°F, mph, in). Kickoff shown in the viewer's time zone with the zone abbreviation.
- **Gates:**
  - Backend after every backend task: `cd backend && go test ./... && test -z "$(gofmt -l .)" && go vet ./...`
  - Frontend after every frontend task: `cd frontend && npm run test && npm run lint && npm run build`
- **Branch and commits:** branch `feat/game-page-redesign`. Conventional commits, each ending with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Both team colors fail or clash** (e.g. DAL #002a5c vs NE #002244 in dark mode). Both must end up ≥ 3:1 on the background and clearly different from each other, never two identical navies. Test in Task 7 (`resolveTeamColors` cases).
2. **Overtime game.** Big Plays and the injury lanes get a fifth slot, and an OT play lands in it, not past Q4. Tests in Task 7 (`elapsedFromNflverse`, `elapsedFromClock` OT cases) and Task 11 (`BigPlaysChart` OT test).
3. **ESPN down or missing a game.** `/games/{id}` and week lists still return `Game` without the new fields, and the card and header render without leaders, odds or records, with no crash and no zeros. Tests in Task 3 (`TestWeek_ScoreboardDownNoNewFields`) and Task 13 (`GameCard` minimal-game test).
4. **Box score before nflverse play-by-play is published** (game final, no pbp yet). Every `epa` is `null` and the column shows "—". Tests in Task 6 (`TestBoxScore_NoPlaysEPANull`) and Task 10.
5. **A cached `Event` or `Summary` from the old build** (no new fields). It must not be served after deploy. Test in Task 1 (`TestCacheKeysUseV3`).

---

### Task 1: ESPN scoreboard event — records, line score, broadcast, leaders, odds, colors, clock

**Files:**
- Modify: `backend/internal/espn/client.go` (`Event`, `rawEvent`, `toEvent`, `cacheVersion` → `"v3"`)
- Test: `backend/internal/espn/client_test.go` (fixtures `testdata/scoreboard_week6_final.json`, `testdata/scoreboard_week7_scheduled.json` already exist)

**Interfaces:**
- Produces (in `package espn`):
  ```go
  type Record struct{ Total, Home, Away string }          // "4-2"; "" when absent
  type TeamColor struct{ Primary, Alternate string }      // hex without '#', as ESPN sends
  type Leader struct {
      Category string // "pass" | "rush" | "rec"
      Name, Position, Jersey, Team string // Team = nflverse-normalized abbr ("WAS","LA")
      Summary string                      // ESPN displayValue, e.g. "23/41, 276 YDS, 1 TD, 1 INT"
  }
  // Event gains:
  HomeRecord, AwayRecord Record
  HomeLines, AwayLines   []int     // per-period points; nil when not started
  Broadcast              string    // first national broadcast name, "" if none
  Leaders                []Leader  // from competitions[0].leaders, at most one per category, order pass, rush, rec
  Odds                   *Odds     // scoreboard odds[0], same shape as Summary.Odds; nil when absent
  HomeColor, AwayColor   TeamColor
  Period                 int       // status.period (0 before kickoff)
  Clock                  string    // status.displayClock; "" unless in progress
  ```
  - **Leader mapping:** ESPN names `passingYards`→`pass`, `rushingYards`→`rush`, `receivingYards`→`rec`. Data comes from `leaders[0].athlete.{shortName, position.abbreviation, jersey}` and `leaders[0].displayValue`. `Team` is resolved by matching `leaders[0].team.id` to a competitor's `team.id`, then normalizing the abbreviation (`WSH`→`WAS`, `LAR`→`LA`, the same rule as `games.normalizeAbbr`; move that helper into `espn` as `NormalizeAbbr(string) string` and have `games` call it).
  - **Odds:** reuse `rawOpenClose` and `Line` from `summary.go`. The fields are `odds[0].pointSpread.home`, `odds[0].total.over` and `odds[0].moneyline.{home,away}`, and `Provider` is `odds[0].provider.name`.

- [ ] **Step 1: Write failing tests** in `client_test.go`:
  - `TestScoreboard_FinalEventExtras`: week 6, event `401873007`:
    - `HomeRecord == Record{"4-2","2-1","2-1"}`, `AwayRecord == Record{"2-4","1-2","1-2"}`
    - `HomeLines == []int{7,10,3,3}`, `AwayLines == []int{0,0,7,6}`
    - `Broadcast == "NBC"`
    - `Leaders[0] == Leader{"pass","J. Love","QB","10","GB","23/41, 276 YDS, 1 TD, 1 INT"}`
    - `Leaders[2].Name == "M. Golden"`
    - `Odds == nil` (ESPN drops odds once a game is final)
    - `HomeColor.Primary == "204e32"`
  - `TestScoreboard_ScheduledEventExtras`: week 7, event `401873010`:
    - `Leaders[0].Name == "D. Maye"`, `Leaders[0].Team == "NE"`
    - `Odds.Provider == "DraftKings"`
    - `Odds.SpreadHome == Line{-1.5, -3}`, `Odds.Total == Line{47.5, 50.5}`
    - `Odds.MoneylineHome == Line{-120, -155}`, `Odds.MoneylineAway == Line{100, 130}`
    - `HomeLines == nil`, `Period == 0`, `Clock == ""`
  - `TestScoreboard_InProgressClock`: mutate the week 6 fixture's event status to `state:"in"`, `period:3`, `displayClock:"7:42"` → `Period == 3`, `Clock == "7:42"`.
  - `TestCacheKeysUseV3` *(Review Focus 5)*: after one `Scoreboard` call, the fake cache's keys all start with `espn:v3:`.
- [ ] **Step 2: Run** `cd backend && go test ./internal/espn/ -run 'Scoreboard|CacheKeys'`. Expect FAIL (unknown fields).
- [ ] **Step 3: Implement** the new fields, decoding only what's listed. Bump `cacheVersion` to `"v3"`. Move `normalizeAbbr` to `espn.NormalizeAbbr` and update `games`.
- [ ] **Step 4: Run** the full backend gate. Expect PASS.
- [ ] **Step 5: Commit** `feat(espn): scoreboard records, line score, broadcast, leaders, odds, colors and clock`.

---

### Task 2: ESPN summary — box score and team colors

**Files:**
- Modify: `backend/internal/espn/summary.go`
- Test: `backend/internal/espn/summary_test.go` (fixture `testdata/summary_final_401873007.json`)

**Interfaces:**
- Produces:
  ```go
  type TeamStat struct{ Name, Label, Home, Away string } // ESPN name, label, displayValues
  type BoxAthlete struct {
      Name      string   // athlete.displayName
      FirstName string
      LastName  string
      Jersey    string
      Stats     []string
  }
  type BoxCategory struct {
      Team     string   // normalized abbr
      Name     string   // ESPN name: passing, rushing, receiving, fumbles, defensive, interceptions, kickReturns, puntReturns, kicking, punting
      Labels   []string
      Totals   []string
      Athletes []BoxAthlete
  }
  // Summary gains:
  TeamStats            []TeamStat     // ESPN order from boxscore.teams[*].statistics, paired by name+position
  Players              []BoxCategory  // away team's categories first, then home, each in ESPN order
  HomeColor, AwayColor TeamColor      // from boxscore.teams[].team.{color, alternateColor}
  ```
  - ESPN sends `"Interceptions thrown"` twice. Keep both rows, pairing by index position, not by name.
  - Home/away come from `header.competitions[0].competitors[].homeAway` matched by team id. Decode those competitors.
  - The cache key already uses `cacheVersion`, which is `"v3"` after Task 1.

- [ ] **Step 1: Write failing tests:**
  - `TestSummary_BoxScore` (DAL @ GB):
    - `TeamStats[0] == TeamStat{"firstDowns","1st Downs","20","24"}` (GB home, DAL away)
    - the `"totalYards"` row is `{Home:"318", Away:"303"}`
    - `len(TeamStats) == 25`
  - Same test, players:
    - the DAL `"passing"` category has `Labels[0] == "C/ATT"`
    - `Athletes[0] == BoxAthlete{Name:"Dak Prescott", FirstName:"Dak", LastName:"Prescott", Jersey:"4", Stats:[...]}`, with `Stats[1] == "258"`
    - `Totals[1] == "255"`
  - Same test, colors: `HomeColor == TeamColor{"204e32","ffb612"}`.
  - `TestSummary_ScheduledNoBoxScore`: the NE @ CHI fixture gives `TeamStats` and `Players` both empty (non-nil not required), with no error.
- [ ] **Step 2: Run** `go test ./internal/espn/ -run 'BoxScore|ScheduledNoBox'`. Expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the backend gate. Expect PASS.
- [ ] **Step 5: Commit** `feat(espn): box score team stats, player categories and team colors from the summary`.

---

### Task 3: `Game` gains records, line score, broadcast, leaders, odds, colors, live clock

**Files:**
- Modify: `backend/internal/games/service.go` (`Game`, `toGame`), `backend/internal/games/detail.go` (reuse `buildOdds`)
- Create: `backend/internal/games/week_odds.go` (closing odds for final games in a week)
- Test: `backend/internal/games/service_test.go`, `backend/internal/games/week_odds_test.go`
- Docs: `docs/api/openapi.yaml`, `docs/api/README.md`, `docs/api/SPEC.md`

**Interfaces:**
- Consumes: Task 1 `espn.Event` fields; the existing `buildOdds(o *espn.Odds, g Game, started bool) *Odds`.
- Produces (JSON is snake_case; every new field is `omitempty` or nullable):
  ```go
  type Record struct { Total string `json:"total"`; Home string `json:"home"`; Away string `json:"away"` }
  type LineScore struct { Home []int `json:"home"`; Away []int `json:"away"` }
  type Leader struct {
      Category string `json:"category"`; Scope string `json:"scope"` // "game" | "season"
      Name string `json:"name"`; Position string `json:"position"`; Jersey string `json:"jersey"`
      Team string `json:"team"`; Summary string `json:"summary"`
  }
  type TeamColor struct { Primary string `json:"primary"`; Alternate string `json:"alternate"` }
  // Game gains:
  HomeRecord *Record    `json:"home_record,omitempty"`
  AwayRecord *Record    `json:"away_record,omitempty"`
  LineScore  *LineScore `json:"linescore,omitempty"` // nil before kickoff
  Broadcast  string     `json:"broadcast,omitempty"`
  Leaders    []Leader   `json:"leaders,omitempty"`
  Odds       *Odds      `json:"odds,omitempty"`
  HomeColor  *TeamColor `json:"home_color,omitempty"`
  AwayColor  *TeamColor `json:"away_color,omitempty"`
  Period     int        `json:"period,omitempty"` // in_progress only
  Clock      string     `json:"clock,omitempty"`  // in_progress only
  ```
  - `Scope` is `"season"` when the status is `scheduled`, otherwise `"game"`.
  - **One `odds` key on the game detail:** `GameDetail` embeds `Game`, which now also has `Odds`. `GameDetail` keeps its own `Odds` field, and Go's JSON encoder uses the shallower field, so the response has exactly one `odds` key, `GameDetail`'s. Assert that in a test.
  - The spec lists `position` on box-score athletes, but ESPN's box score doesn't carry it, so Task 6 omits it.
  - `func (s *Service) withClosingOdds(ctx context.Context, games []Game) []Game`: for each `final` game with `Odds == nil` and an `ESPNID`, call `s.es.Summary`, then `buildOdds(sum.Odds, g, true)`. Use at most 4 concurrent calls (`errgroup` with `SetLimit(4)`, or a semaphore). On error, log `slog.Warn` and leave odds nil. Only `Service.Week` calls it.

- [ ] **Step 1: Write failing tests:**
  - `TestWeek_GameExtras` (fake ESPN serving the Task 1 fixtures), `2026_06_DAL_GB`:
    - `HomeRecord.Total == "4-2"`, `LineScore.Home == []int{7,10,3,3}`, `Broadcast == "NBC"`
    - `Leaders[0].Scope == "game"`, `HomeColor.Primary == "204e32"`
  - `TestWeek_FinalGetsClosingOdds`: the fake Summary returns the `summary_final_401873007.json` odds, giving `Odds.Closed == true` and `Odds.Result.Spread == "not_covered"`. The fake records ≤ 4 concurrent Summary calls on a 14-game week (use a counter with a max-in-flight gauge).
  - `TestWeek_ScheduledUsesScoreboardOdds`: for week 7 NE @ CHI, `Odds.Closed == false`, `Odds.Spread == {-1.5,-3}`, `Leaders[0].Scope == "season"`, and **0** Summary calls.
  - `TestWeek_ScoreboardDownNoNewFields` *(Review Focus 3)*: the scoreboard errors and the game comes from games.csv. `HomeRecord == nil`, `Leaders == nil`, `Odds == nil`, and the marshalled JSON has no `leaders` key.
  - `TestGameDetail_SingleOddsKey`: marshal a `GameDetail` with both the embedded and the outer odds set, and the JSON has one `odds` key equal to the outer value.
- [ ] **Step 2: Run** `go test ./internal/games/`. Expect FAIL.
- [ ] **Step 3: Implement.** Map `espn.Event` to the new fields in `toGame`, only when present (empty strings and nils stay absent). Add `withClosingOdds` and call it from `Week`.
- [ ] **Step 4: Update docs:** add these fields to the `Game` schema and examples in all three docs, mark them optional, and note that closing odds for final games appear in week lists and on the game detail.
- [ ] **Step 5: Run** the backend gate. Expect PASS.
- [ ] **Step 6: Commit** `feat(api): records, line score, broadcast, leaders, odds and team colors on Game`.

---

### Task 4: `GET /api/current-week` and `GET /api/seasons/{year}/calendar`

**Files:**
- Create: `backend/internal/games/calendar.go`, `backend/internal/games/calendar_test.go`
- Modify: `backend/internal/handlers/handlers.go` (`CurrentWeekHandler`, `SeasonCalendarHandler`; `GameService` gains both methods), `backend/internal/handlers/handlers_test.go`, `backend/cmd/api/main.go` (routes)
- Docs: the three API docs

**Interfaces:**
- Consumes: `nflverse.GameIndex` (`GameRef.Kickoff`, `GameType`, `Week`, `Season`), `Service.weekEvents`.
- Produces:
  ```go
  type CalendarWeek struct {
      Week int `json:"week"`; Label string `json:"label"`
      StartDate string `json:"start_date"`; EndDate string `json:"end_date"` // "2026-10-15", ET dates
  }
  type CurrentWeek struct { Season int `json:"season"`; Week int `json:"week"`; SeasonType int `json:"season_type"` }
  func (s *Service) Calendar(ctx context.Context, season int) ([]CalendarWeek, error)
  func (s *Service) CurrentWeek(ctx context.Context) (CurrentWeek, error)
  ```
  - **Labels:** `REG` gives "Week N". `WC`, `DIV`, `CON` and `SB` give "Wild Card", "Divisional", "Conference" and "Super Bowl".
  - **Dates:** the earliest and latest kickoff dates of the week's games, in `America/New_York`.
  - **Current-week rule:** start from the latest season in the index. Find the latest week whose earliest-kickoff game is `final` on ESPN. Check the week's scoreboard, newest week first, and stop at the first week whose first game is final. If no week in that season qualifies, use the last week of the previous season.
  - **Season type:** 3 for weeks with `GameType != "REG"`, otherwise 2.
  - Routes: `r.Get("/current-week", ...)` and `r.Get("/seasons/{year}/calendar", ...)`.

- [ ] **Step 1: Write failing tests:**
  - `TestCalendar_2026`: the sample index gives week 6 `{6, "Week 6", "2026-10-15", "2026-10-19"}`. Weeks are ascending.
  - `TestCalendar_PlayoffLabels`: an in-test CSV with WC/DIV/CON/SB rows for weeks 19–22 gives labels "Wild Card", "Divisional", "Conference", "Super Bowl".
  - `TestCurrentWeek_FirstGameFinal`: the fake week 7 scoreboard has its first event (Thursday) final and week 8 all scheduled → `{2026, 7, 2}`.
  - `TestCurrentWeek_NotStartedYet`: week 7's first event is scheduled → week 6.
  - `TestCurrentWeek_Offseason`: no 2026 week has a final first game → the previous season's last week.
  - Handler tests for 200 and the JSON keys, plus 400 for a bad year.
- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement.** Cache nothing new: scoreboards are already cached by Task 1's rules.
- [ ] **Step 4: Update docs** for both endpoints.
- [ ] **Step 5: Run** the backend gate. Expect PASS.
- [ ] **Step 6: Commit** `feat(api): current week and season calendar endpoints`.

---

### Task 5: plays gain `yards_gained`, `game_seconds_remaining`, `posteam`

**Files:**
- Modify: `backend/internal/aggregation/play_stats.go` (`PlayDetail`, `playDetails`), `backend/internal/nflverse/pbp_parse.go` (only if `game_seconds_remaining` and `yards_gained` aren't already read; `Play` has both fields)
- Test: `backend/internal/aggregation/play_stats_test.go`
- Docs: the three API docs (`PlayDetail`)

**Interfaces:**
- Produces: `PlayDetail` gains `YardsGained int \`json:"yards_gained"\``, `GameSecondsRemaining int \`json:"game_seconds_remaining"\`` and `Posteam string \`json:"posteam"\``, filled from the nflverse `Play`.
- **Cache:** if play details are cached anywhere with a versioned key, bump it. Check `pbp_store.go`'s `gamePlaysKey`. It caches raw `[]nflverse.Play`, which already contains these fields, so no bump is needed if parsing already reads the columns.

- [ ] **Step 1: Write a failing test** `TestProcessPlays_NewFields`: a play with `YardsGained 27`, `GameSecondsRemaining 3058` and `Posteam "GB"` gives a `PlayDetail` with the same values. Also add a JSON-key assertion for `yards_gained`, `game_seconds_remaining` and `posteam`.
- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement.** Confirm `pbp_parse.go` reads `yards_gained`, `game_seconds_remaining` and `posteam`, and add any missing column to its projection.
- [ ] **Step 4: Update docs.**
- [ ] **Step 5: Run** the backend gate. Expect PASS.
- [ ] **Step 6: Commit** `feat(api): yards gained, game clock and possession team on plays`.

---

### Task 6: `GET /api/games/{gameID}/boxscore` with per-player EPA

**Files:**
- Create: `backend/internal/games/boxscore.go`, `backend/internal/games/boxscore_test.go`
- Modify: `backend/internal/games/service.go` (`NewService` gains a `PlaysSource` parameter, the same interface as `handlers.PlaysSource`; update every caller), `backend/internal/handlers/handlers.go` (`GameBoxScoreHandler`), `backend/cmd/api/main.go`
- Docs: the three API docs

**Interfaces:**
- Consumes: Task 2 `espn.Summary.TeamStats` and `Players`; `nflverse.Play` (`Passer`, `Rusher`, `Receiver` like `C.Lamb`, `PlayType`, `EPA`, `Posteam`).
- Produces:
  ```go
  type BoxTeamStat struct { Name string `json:"name"`; Label string `json:"label"`; Home string `json:"home"`; Away string `json:"away"` }
  type BoxAthlete struct {
      Name string `json:"name"`; ShortName string `json:"short_name"`; Jersey string `json:"jersey"`
      Stats []string `json:"stats"`; EPA *float64 `json:"epa"`
  }
  type BoxCategory struct {
      Team string `json:"team"`; Category string `json:"category"`; Labels []string `json:"labels"`
      Totals []string `json:"totals"`; TotalEPA *float64 `json:"total_epa"`; Athletes []BoxAthlete `json:"athletes"`
  }
  type BoxScore struct { TeamStats []BoxTeamStat `json:"team_stats"`; Players []BoxCategory `json:"players"` }
  func (s *Service) BoxScore(ctx context.Context, gameID string) (BoxScore, error)
  func nflverseShortName(first, last string) string
  ```
  - `nflverseShortName` returns the first letter of `first`, then ".", then `last` with a trailing ` Jr.`, ` Sr.`, ` II`, ` III` or ` IV` removed, e.g. `("Pierre","Strong Jr.")` → `"P.Strong"`.
  - **EPA rules** (spec): plays with `EPA != nil`, grouped by `Posteam == team`:
    - passing: the player's `Passer`, with `PlayType == "pass"`
    - rushing: the player's `Rusher`, with `PlayType == "run"`
    - receiving: the player's `Receiver`, with `PlayType == "pass"`
  - **Ambiguity:** if two athletes in the same team and category share a short name, both get `nil`. Other categories have no EPA (`epa` null, `total_epa` null).
  - `TotalEPA` is the sum of the matched athletes' EPA, or nil when none matched.
  - **Errors:** a missing ESPN id or a Summary error returns `ErrNotAvailable`, mapped to 404 `"box score not available yet"`. When plays aren't published (the `PlaysSource` returns its "not available" error), the box score is still returned with every EPA `null`.
  - Route: `r.Get("/games/{gameID}/boxscore", handlers.GameBoxScoreHandler(gameService))`.

- [ ] **Step 1: Write failing tests** (fake plays built from a small table, not the parquet):
  - `TestNflverseShortName`: `("CeeDee","Lamb")`→`"C.Lamb"`, `("Pierre","Strong Jr.")`→`"P.Strong"`, `("Marvin","Harrison Jr.")`→`"M.Harrison"`.
  - `TestBoxScore_EPA`:
    - plays: DAL passer `D.Prescott` with pass EPA −2.0 and +1.0; receiver `C.Lamb` with −3.0; rusher `J.Williams` with run +0.5
    - result: Prescott `epa == -1.0`, Lamb `-3.0`, Williams `+0.5`
    - DAL receiving `TotalEPA == -3.0`
    - defense athletes have `epa == nil`
  - `TestBoxScore_AmbiguousNameNull`: two DAL receivers who both map to `J.Smith` get `nil` for both.
  - `TestBoxScore_NoPlaysEPANull` *(Review Focus 4)*: the plays source returns "not available". Every `epa` and `total_epa` is nil, team stats are present, and there's no error.
  - `TestBoxScore_NotAvailable`: a game with no ESPN id gives the 404 error from the handler.
  - `TestBoxScore_TeamStatsHomeAway`: from the Task 2 fixture, `team_stats[0] == {"firstDowns","1st Downs","20","24"}`.
- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Update docs:** the endpoint and its schemas, including that `epa` is null until play-by-play is published or when a name can't be matched.
- [ ] **Step 5: Run** the backend gate. Expect PASS.
- [ ] **Step 6: Commit** `feat(api): box score endpoint with per-player EPA`.

---

### Task 7: Frontend foundations — tokens, team colors, game clock, API types, drop Recharts

**Files:**
- Modify: `frontend/src/index.css` (theme tokens), `frontend/tailwind.config.*` (map tokens), `frontend/package.json` (remove `recharts`)
- Create: `frontend/src/utils/teamColors.ts` + `teamColors.test.ts`, `frontend/src/utils/gameClock.ts` + `gameClock.test.ts`, `frontend/src/components/ui/TeamSwatch.tsx`
- Modify: `frontend/src/api/types.ts`, `frontend/src/api/client.ts`, `frontend/src/hooks/useGames.ts` (+ `useBoxScore`, `useCalendar`, `useCurrentWeek`)
- Delete: `frontend/src/components/stats/TeamComparisonCharts.tsx` (its use in `GamePage` is replaced by a placeholder `<div>` until Task 8)

**Interfaces:**
- Produces:
  ```ts
  // utils/teamColors.ts
  export type Theme = 'light' | 'dark';
  export function contrastRatio(hexA: string, hexB: string): number;   // WCAG; accepts with/without '#'
  export function resolveTeamColors(
    home: { primary: string; alternate: string } | undefined,
    away: { primary: string; alternate: string } | undefined,
    background: string, theme: Theme,
  ): { home: string; away: string };                                  // '#rrggbb', each ≥ 3:1 vs background
  export const BACKGROUND: Record<Theme, string>;                      // light '#ffffff', dark '#15181e' (surface tokens)
  export function useTeamColors(game: { home_color?: TeamColor; away_color?: TeamColor }): { home: string; away: string }; // reads current theme
  // utils/gameClock.ts
  export const REG_SECONDS = 3600; export const OT_SECONDS = 600;
  export function elapsedFromNflverse(gameSecondsRemaining: number, quarter: number): number;
  export function elapsedFromClock(quarter: number, clock: string): number; // "1:53"
  export function gameLengthSeconds(hasOT: boolean): number;
  // ui/TeamSwatch.tsx
  export function TeamSwatch(props: { color: string; hatched: boolean; size?: number; label?: string }): JSX.Element;
  ```
  - **Tokens** (from the mockups' `:root`): `--bg --surface --surface-2 --ink --ink-2 --ink-3 --rule --grid --accent`, result colors `--r-td --r-fg --r-to --r-downs --r-punt --r-end`, `--epa-pos --epa-neg`, with light and dark values exactly as in the mockups. Dark mode keeps the app's existing `dark` class mechanism; the tokens are redefined under it.
  - **Fallbacks in `resolveTeamColors`:**
    - A missing color falls back to `--ink-2` for home and `--ink-3` for away.
    - **Too close** means a contrast between the two resolved colors of < 1.3 **and** an RGB distance < 60. In that case the away team uses its alternate (re-checked against the background). If still too close, the away color is lightened or darkened away from the home color in 10% steps until either condition clears.
    - **Lighten or darken:** mix toward white (dark theme) or black (light theme) in 10% steps until ≥ 3:1, at most 10 steps.
  - **Types:** TS types for every Task 1–6 API addition, with the exact snake_case keys.

- [ ] **Step 1: Write failing tests:**
  - `teamColors.test.ts`:
    - `contrastRatio('#204e32','#ffffff')` ≈ 9.6 (to 1 decimal)
    - `resolveTeamColors(GB, DAL, '#ffffff','light')` → `{home:'#204e32', away:'#002a5c'}`
    - `resolveTeamColors(GB, DAL, '#15181e','dark')` → `{home:'#ffb612', away:'#b0b7bc'}`
    - *(Review Focus 1)* DAL `{002a5c,b0b7bc}` vs NE `{002244,c60c30}` in dark mode: both results are ≥ 3:1 on `#15181e`, and `contrastRatio(home, away) >= 1.3` or their RGB distance is ≥ 60
    - an undefined color returns the fallback
  - `gameClock.test.ts`:
    - `elapsedFromNflverse(3600,1) === 0`, `elapsedFromNflverse(0,4) === 3600`
    - `elapsedFromNflverse(600,5) === 3600`, `elapsedFromNflverse(0,5) === 4200` *(Review Focus 2)*
    - `elapsedFromClock(1,'15:00') === 0`, `elapsedFromClock(1,'1:53') === 787`, `elapsedFromClock(5,'10:00') === 3600`, `elapsedFromClock(5,'4:00') === 3960`
  - `TeamSwatch` renders a hatched pattern only when `hatched`, and has an accessible label.
- [ ] **Step 2: Run** `npx vitest run src/utils src/components/ui`. Expect FAIL.
- [ ] **Step 3: Implement.** Remove `recharts` (`npm uninstall recharts`) and delete `TeamComparisonCharts.tsx`.
- [ ] **Step 4: Run** the frontend gate. Expect PASS. `grep -r recharts frontend/src` → no matches.
- [ ] **Step 5: Commit** `feat(frontend): theme tokens, team color resolver, game clock helpers; drop Recharts`.

---

### Task 8: Game header, tabs and Summary tab (paired bars + leaders)

**Files:**
- Create: `frontend/src/components/game/GameHeader.tsx` (+ test), `frontend/src/components/stats/PairedBars.tsx` (+ test), `frontend/src/components/game/Leaders.tsx`, `frontend/src/components/game/SummaryTab.tsx`
- Modify: `frontend/src/pages/GamePage.tsx` (tabs: `summary | boxscore | pbp | teamstats | notes`, default `summary`), `frontend/src/components/ui/Tabs.tsx` (support controlled `active` + `onChange`, so Big Plays can switch tabs and drives later)
- Delete: `frontend/src/components/stats/StatRow.tsx` + `StatRow.test.tsx`

**Interfaces:**
- Consumes: Task 7 `useTeamColors`, `TeamSwatch`, types; `useGame`, `useBoxScore`.
- Produces:
  ```ts
  export interface Pair { label: string; away: string; home: string; awayValue: number; homeValue: number }
  export function PairedBars(props: { pairs: Pair[]; colors: { home: string; away: string }; homeTeam: string; awayTeam: string }): JSX.Element;
  export function summaryPairs(teamStats: BoxTeamStat[]): Pair[]; // in stats/PairedBars.tsx
  export function Tabs(props: { tabs: Tab[]; active?: string; defaultTab?: string; onChange?: (id: string) => void; children: React.ReactNode }): JSX.Element;
  ```
  - **`summaryPairs` picks seven rows, in this order:**
    - Total Yards (`totalYards`)
    - Turnovers (`turnovers`, the first occurrence)
    - 1st Downs (`firstDowns`)
    - Penalties: label `totalPenaltiesYards`, bar value = yards after the dash
    - 3rd Down: label "5/13"; ESPN sends "5-13", show with a slash; bar value = made/att
    - 4th Down: same as 3rd Down
    - Possession: bar value = seconds from "29:09"
  - **Bar rule:** `awayWidth = away/(away+home)`. When both are 0, split 50/50 and grey both segments.
  - **Header:**
    - each team with swatch and record ("2-4 · 1-2 away")
    - the score with the loser muted (`--ink-3`), and a winner ◂ when final
    - the line score table, with an OT column when it has more than 4 entries
    - status: "Final", or `Q{period} {clock}` when live, or kickoff with the zone abbreviation
  - **Summary:** `PairedBars` plus `Leaders`, which renders `game.leaders` as "Pass/Rush/Rec · name · position #jersey · team · summary".
  - **Before play-by-play is published:** the bars come from the box score's `team_stats`. If `/boxscore` is 404, show "Team stats available after the game".

- [ ] **Step 1: Write failing tests:**
  - `PairedBars.test.tsx`:
    - The DAL @ GB `team_stats` fixture (from `docs/research/espn-payloads/summary-401873007-DAL-at-GB-final.json` via a test helper, or an inline literal) gives 7 rows in the stated order.
    - The "Penalties" row shows "11-108" and "11-96".
    - The away segment's inline width for Total Yards is `48.8%` (303/621).
    - Every bar has `role="img"` and an aria-label like "Total Yards: DAL 303, GB 318".
  - `GameHeader.test.tsx`:
    - final DAL @ GB: "13" has the muted class, the ◂ is next to GB, and line score cells are 0 0 7 6 / 7 10 3 3
    - live game `{period:3, clock:"7:42"}` shows "Q3 7:42"
    - a game with a 5-entry line score renders an "OT" column header
- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement.** Use the token classes only, no literal colors.
- [ ] **Step 4: Run** the frontend gate. Expect PASS.
- [ ] **Step 5: Commit** `feat(frontend): game header with line score, new tabs and Summary tab`.

---

### Task 9: Team Stats tab — grouped table + Efficiency

**Files:**
- Create: `frontend/src/components/stats/TeamStatsTab.tsx` (+ test)
- Modify: `frontend/src/pages/GamePage.tsx`

**Interfaces:**
- Consumes: `BoxTeamStat[]` (Task 6), `TeamComparisonStats` (existing `/stats`), `formatEPA` and `epaColor` (existing `utils/epa.ts`).
- Produces: `TeamStatsTab(props: { teamStats: BoxTeamStat[] | undefined; efficiency: TeamComparisonStats | undefined; homeTeam: string; awayTeam: string; colors })`.
  - **Groups,** each led by a header row: a group's first ESPN name is the bold header, and the rest are indented children.
    - `firstDowns` → [firstDownsPassing, firstDownsRushing, firstDownsPenalty, thirdDownEff, fourthDownEff]
    - `totalYards` → [totalOffensivePlays, yardsPerPlay, totalDrives]
    - `netPassingYards` → [completionAttempts, yardsPerPass, interceptions, sacksYardsLost]
    - `rushingYards` → [rushingAttempts, yardsPerRushAttempt]
    - `redZoneAttempts`
    - `totalPenaltiesYards`
    - `turnovers` → [fumblesLost, interceptions]
    - `possessionTime`
  - Away column first, home second, both right-aligned with tabular numbers.
  - **Efficiency rows** (offense only):
    - EPA/play (2 decimals, signed)
    - success rate (%)
    - pass EPA and rush EPA (1 decimal, signed)
    - explosive plays, with a "20+ pass, 10+ run" note
    - red zone "2 of 4"
  - If `/stats` is 404, Efficiency says "Available after the game".

- [ ] **Step 1: Write failing tests:**
  - the DAL @ GB fixture renders the "1st Downs" header row with 24 / 20
  - "Passing" is a header with an indented "Comp/Att" 34/54 · 23/41
  - Efficiency shows "−0.10" and "+0.02", each with its sign
  - `efficiency` undefined → "Available after the game"
- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the frontend gate. Expect PASS.
- [ ] **Step 5: Commit** `feat(frontend): Team Stats tab with grouped table and efficiency`.

---

### Task 10: Box Score tab

**Files:**
- Create: `frontend/src/components/boxscore/BoxScoreTab.tsx`, `CategoryTable.tsx` (+ tests)
- Modify: `frontend/src/pages/GamePage.tsx`

**Interfaces:**
- Consumes: `BoxScore` (Task 6), `TeamSwatch` and `useTeamColors` (Task 7), `formatEPA` and `epaColor`.
- Produces: `BoxScoreTab(props: { box: BoxScore | undefined; game: GameDetail; isLoading: boolean; error: unknown })`, `CategoryTable(props: { category: BoxCategory; teamName: string; color: string; hatched: boolean })`.
  - **Category order:** passing, rushing, receiving, defensive (interceptions folded in as an `INT` column matched by athlete name), kicking, punting, kickReturns, puntReturns. Fumbles is shown only if non-empty.
  - **Layout:** away and home tables side by side at ≥ 768px, stacked below that.
  - **Sorting:** rushing and receiving by `YDS` descending, defensive by `TOT` descending. Other categories keep ESPN order.
  - **Display:**
    - Each column's maximum is bold.
    - The team totals row comes last.
    - More than 5 athletes: show 5 and a "Show all (n)" button.
    - The `EPA` column appears on passing, rushing and receiving: signed, 1 decimal, colored, and "—" when `null`.
  - **Errors:** 404 shows "Box score available after kickoff". Other errors show "Not available".

- [ ] **Step 1: Write failing tests:**
  - DAL @ GB fixture with EPA values (Prescott −6.92, Lamb −12.41, Pickens 3.84):
    - "−6.9" is shown in the passing row
    - the receiving rows are sorted Pickens 73, Lamb 70, Flournoy 40…
    - "−12.4" is shown for Lamb
  - *(Review Focus 4)* every `epa: null` renders "—", never "0.0"
  - a 7-athlete category shows 5 rows and "Show all (7)", and clicking shows 7
  - 404 shows "Box score available after kickoff"
- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the frontend gate. Expect PASS.
- [ ] **Step 5: Commit** `feat(frontend): Box Score tab with per-player EPA`.

---

### Task 11: Play-by-Play — Drives list with tags, Big Plays chart

**Files:**
- Create: `frontend/src/components/pbp/BigPlaysChart.tsx` (+ test), `frontend/src/components/pbp/bigPlays.ts` (+ test), `frontend/src/components/pbp/driveInjuries.ts` (+ test)
- Modify: `frontend/src/components/pbp/DriveList.tsx`, `DriveItem.tsx` (result word next to dot, running score, tags, highlight and scroll on select), `frontend/src/pages/GamePage.tsx` (Drives/Big Plays toggle, shared selected-drive state)

**Interfaces:**
- Consumes: plays with `yards_gained`, `game_seconds_remaining` and `posteam` (Task 5); `/drives`; `/injuries` `in_game` (existing); Task 7 `elapsedFromNflverse`, `elapsedFromClock`, `gameLengthSeconds`, `useTeamColors`.
- Produces:
  ```ts
  export interface BigPlay { driveId: number; team: string; player: string; yards: number; kind: 'pass' | 'run';
    elapsed: number; startYardFromAwayEZ: number; endYardFromAwayEZ: number; quarter: number }
  export function bigPlays(quarters: QuarterPlays[], homeTeam: string): BigPlay[]; // pass ≥20 or run ≥10 by yards_gained, play_type pass|run only
  export function toFieldYard(yardline100: number, posteam: string, homeTeam: string): number; // 0 = away end zone (top), 100 = home end zone (bottom)
  export function injuriesByDrive(drives: DriveDetail[], quarters: QuarterPlays[], inGame: InGameInjuries | null): Map<number, InjuryTag[]>;
  export interface InjuryTag { player: string; team: string; at: string; back: string | null } // at "Q1 1:53", back "Q2 12:44" | null
  export function BigPlaysChart(props: { plays: BigPlay[]; hasOT: boolean; colors: { home: string; away: string }; homeTeam: string; awayTeam: string; onSelect: (driveId: number) => void }): JSX.Element;
  ```
  - **Field geometry:** the away end zone is at the top and the home team attacks up, so `toFieldYard` = `yardline100` when posteam is home, and `100 − yardline100` when away.
  - **End yard line** is `yardline − yards_gained`, converted the same way.
  - **Player name:** receiver for passes, rusher for runs.
  - **Drive matching (spec decision 2):** an injury at elapsed `t` belongs to the drive whose plays' elapsed range `[min,max]` contains `t`. If several do, the one with the latest start ≤ `t`. If none, there's no tag.
  - **Chart:**
    - SVG with a viewBox, gridlines every 10 yards labeled "DAL 10 … 50 … GB 10", and quarter dividers.
    - An empty quarter shows "No big plays".
    - The OT slot appears when `hasOT`.
    - Each play is a rounded rect from start ○ to end ●: home solid, away filled with an SVG hatch pattern.
    - Label: "{TEAM} {player} {yards} {pass|run}".
    - Each play is a `role="button"` `<g>` with `tabindex=0` and an aria-label; Enter and click call `onSelect(driveId)`.
    - If no play has `yards_gained` data (pbp not published), show "Available after the game".
  - **Drive row tags:**
    - **BIG PLAY** (accent outline) when `bigPlays` has the drive.
    - **Injury:** "✚ Injury · {player} ({team})" plus " · back {back}". It's a dashed neutral outline with the title "Injured {at}".
    - The running score after each drive sits on the right, with the scoring team's number emphasized.
  - **Selecting a drive** (from the chart or a hurt-dot in Task 12): switch to Drives, open the drive, add a highlight class, and `scrollIntoView({block:'center'})`. Use `behavior:'auto'` under reduced motion.

- [ ] **Step 1: Write failing tests:**
  - `bigPlays.test.ts`, with DAL @ GB plays from an inline literal:
    - the plays include GB Watson 27 pass at elapsed 362 (Q1 8:58), DAL Pickens 21 pass, and GB Love 13 run
    - a 15-yard pass and a 9-yard run are excluded
    - kickoffs and punts are excluded even at 25+ yards
    - `toFieldYard(73,'GB','GB') === 73`, `toFieldYard(51,'DAL','GB') === 49`
  - `driveInjuries.test.ts`:
    - M.Lloyd at Q1 1:53 maps to the drive whose plays span elapsed 787
    - the tag has `back: "Q2 12:44"`
    - an injury outside every drive gives no tag
  - `BigPlaysChart.test.tsx`:
    - renders 7 play buttons for the fixture, and Q3 shows "No big plays"
    - clicking Golden 37 calls `onSelect(2)`
    - *(Review Focus 2)* `hasOT` plus a play at elapsed 3900 renders an "OT" label, and that play's x lies inside the OT slot
    - home rects use the home color and away rects use `url(#hatch-away)`
  - `DriveItem`:
    - a drive with tags renders "BIG PLAY" and "Injury · K.Turpin (DAL)"
    - the result dot is accompanied by the word "Punt"
- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the frontend gate. Expect PASS.
- [ ] **Step 5: Commit** `feat(frontend): Big Plays field chart and drive tags for big plays and injuries`.

---

### Task 12: Notes tab restyle — strip, line movement, injury counts, injury lanes, temperature line

**Files:**
- Create: `frontend/src/components/notes/NotesStrip.tsx`, `LineMovement.tsx`, `InjuryLanes.tsx`, `TemperatureLine.tsx` (+ tests for each)
- Modify: `frontend/src/components/notes/NotesTab.tsx` (new order), `InjuryReport.tsx` (count line, status shapes, practice-only collapsed, in-game flag), `WeatherSection.tsx` (uses `TemperatureLine`, snow column only when any `snowfall_in > 0`), `OddsSection.tsx` (replaced by `LineMovement`; delete it and its test if fully superseded)

**Interfaces:**
- Consumes: the existing Notes data (`GameDetail`, `GameInjuries`, `GameWeather`); Task 7 clock helpers and colors; Task 11 `onSelect(driveId)` and `injuriesByDrive` (to link hurt dots to drives).
- Produces: `NotesTab(props: { game: GameDetail; onSelectDrive: (driveId: number) => void })` (the signature changes, so update `GamePage`).
  - **Order:** NotesStrip → LineMovement → InjuryReport → InjuryLanes → WeatherSection.
  - **Strip:** four cells (weather summary with Forecast/Observed, venue, referee, line), each with the existing missing-data copy.
  - **Line movement:**
    - Spread uses the home team's line, on a scale that includes 0 (labeled "pick'em") and both values.
    - Total uses a scale that includes the final score once final.
    - ○ open, ● close or current.
    - A result sentence: "GB covered" / "Under by 18.5" / "Push".
    - Moneyline is text: "GB −166 → +102 · DAL +140 → −122".
  - **Injury report:**
    - Count line: "{n} out · {n} doubtful · {n} questionable · {n} practice only"; zero counts are omitted.
    - Status markers are ● Out, ◕ Doubtful, ◑ Questionable, as an icon plus the word.
    - Practice-only players are collapsed behind "Show {n} practice-only players".
    - A player who also appears in `in_game` gets "✚ hurt in game, Q{q} {clock}".
  - **Injury lanes:**
    - one lane per team on the 0–3600 scale, plus OT
    - a dot at the injury, and a line to the return when there is one
    - the dot is a button calling `onSelectDrive(driveId)` when `injuriesByDrive` matched it
    - hidden when `in_game` is null
  - **Temperature line:** an SVG polyline over the hours, labeled at the first and last points ("56°" and "49°"), with no legend.

- [ ] **Step 1: Write failing tests:**
  - `LineMovement`:
    - DAL @ GB shows "GB −3" ○ and "GB +1.5" ●, with "pick'em" between them
    - the total shows "Under by 18.5"
    - scheduled odds show "Current", not "Close"
    - `odds: null` shows "Not available"
  - `InjuryReport`:
    - GB count line "4 out · 1 doubtful · 5 questionable · 4 practice only"
    - Cisse shows "hurt in game, Q4 8:09"
    - practice-only players are hidden until "Show 4 practice-only players" is clicked
  - `InjuryLanes`:
    - 5 dots for the fixture
    - Lloyd and Kraft have return lines
    - clicking Lloyd calls `onSelectDrive` with the drive Task 11 maps him to
    - `in_game: null` renders nothing
  - `TemperatureLine`: 5 hours give the labels "56°" and "49°"; 0 hours render nothing.
  - `WeatherSection`: no snow column when all `snowfall_in` are 0; a column when any is > 0.
- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement.** Keep every existing missing-data string from #12 unchanged.
- [ ] **Step 4: Run** the frontend gate. Expect PASS.
- [ ] **Step 5: Commit** `feat(frontend): Notes tab restyle with line movement, injury lanes and temperature line`.

---

### Task 13: Home scoreboard — week strip, current week, day groups, four-column cards, live refresh

**Files:**
- Create: `frontend/src/components/scoreboard/WeekStrip.tsx`, `DayGroup.tsx`, `ScoreboardCard.tsx` (+ tests), `frontend/src/pages/ScoreboardPage.tsx`
- Modify: `frontend/src/App.tsx` (`/` and `/season/:season` redirect to `/season/{s}/week/{w}` from `useCurrentWeek`; `/season/:season/week/:week` renders `ScoreboardPage`), `frontend/src/hooks/useGames.ts` (`refetchInterval` while live)
- Delete: `frontend/src/pages/WeekPage.tsx`, `frontend/src/pages/SeasonPage.tsx`, `frontend/src/components/game/GameCard.tsx` + test, and `getCurrentNFLWeek`/`getCurrentNFLSeason` in `utils/nfl.ts` (delete the file if empty)

**Interfaces:**
- Consumes: Task 3 `Game` fields, Task 4 `useCalendar` and `useCurrentWeek`, Task 7 colors and `TeamSwatch`.
- Produces:
  - `ScoreboardCard(props: { game: Game })`
  - `WeekStrip(props: { season: number; week: number; calendar: CalendarWeek[] })`
  - `groupByDay(games: Game[], timeZone: string): { day: string; games: Game[] }[]`, using `Intl.DateTimeFormat` with weekday, month, day and year, e.g. "Sunday, October 18, 2026"
  - `liveRefetchInterval(games: Game[] | undefined): number | false`, which returns 60_000 when any game is `in_progress`, else `false`
- **Week strip:**
  - Items "Week 6 / Oct 15 – 19", using the label from the calendar; the date range is formatted from `start_date`/`end_date`.
  - The current item has `aria-current="true"`.
  - ‹ › go to the previous and next week.
  - A grid button opens a `<dialog>` picker listing the season's calendar weeks (playoff labels by name) plus a season `<select>` from `/seasons`.
  - Horizontal scroll with snap, and the current week scrolled into the center on mount.
- **Card columns**, which stack on screens under 760px:
  1. **Score:**
     - status line "Final" / `Q{period} {clock}` / kickoff "8:15 PM {zone}" · broadcast
     - team rows with swatch, short name, record ("2-4 · 1-2 away"), line score and total
     - winner ◂ and the loser muted
  2. **Odds and venue:** stadium, city and broadcast, then a box:
     - final: "Closing line", spread "{FAV} −1.5" with a chip "{TEAM} covered|Push", total with a chip "Over · 54"/"Under · 36"
     - otherwise: "Current line", spread and total, each with "from {open}", plus the moneyline
     - no odds: "Odds not available"
  3. **Leaders:** "Game leaders" or "Season leaders" from `leaders[0].scope`; rows "Pass/Rush/Rec · name · {position} #{jersey} · {team} · summary". Hidden when `leaders` is empty.
  4. **Actions:**
     - final or live: "Game" (`/game/{id}`) and "Box Score" (`/game/{id}?tab=boxscore`)
     - scheduled: "Preview" (`/game/{id}?tab=notes`)
     - `GamePage` reads the `tab` query param as its initial tab.
- Each day header carries "Odds by DraftKings" when any of its games has odds.

- [ ] **Step 1: Write failing tests:**
  - `ScoreboardCard.test.tsx`:
    - final DAL @ GB (the Task 3 shape) shows "Final", line score 0 0 7 6, a muted "13", "GB covered", "Under · 36", "Game leaders" and "J. Love"
    - scheduled NE @ CHI shows "Prime Video", "from −1.5", "Season leaders", "D. Maye" and a "Preview" link to `/game/2026_07_NE_CHI?tab=notes`
    - *(Review Focus 3)* a minimal `Game` (no records, leaders, odds or linescore) renders team names and "Odds not available", with no "0" placeholders and no crash
  - `WeekStrip.test.tsx`:
    - the calendar fixture renders "Week 6" and "Oct 15 – 19" with `aria-current`
    - › links to week 7
    - the playoff week 19 shows "Wild Card"
  - `groupByDay` with `America/New_York`: a game at `2026-10-19T00:20Z` falls on "Sunday, October 18, 2026"
  - `liveRefetchInterval`: one `in_progress` game gives 60000, and all final gives `false`
  - App routing: `/` with a mocked `useCurrentWeek` → `{2026,13,2}` redirects to `/season/2026/week/13`
- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement.** Also apply `liveRefetchInterval` to `useGame`, `useGameInjuries` and `useGameWeather` (refetch while the game is live).
- [ ] **Step 4: Run** the frontend gate. Expect PASS. Then run a manual check with Playwright against the local API (`VITE_API_URL=http://localhost:8080 npx vite`):
  - `/season/2026/week/6`
  - `/game/2026_06_DAL_GB` with every tab
  - a scheduled game's Preview
  - light and dark mode, plus 390px width with no horizontal overflow
- [ ] **Step 5: Commit** `feat(frontend): ESPN-style scoreboard home with week strip, odds and leaders`.
