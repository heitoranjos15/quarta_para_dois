# Podcast Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A shared, live "podcast mode" for one NFL week: a running order of the week's games with a main timer, a per-game timer/▶/✓/▲▼, a Reset for the next episode, and state both hosts see within ~1 s.

**Architecture:** A new Go package `internal/podcast` holds the state rules as a pure `Apply` function, a Redis store (one JSON record per week, TTL 14 days) and a mutex-guarded service; two routes expose it. The React page polls the state every second, computes timers locally from "elapsed + started_at" with a server-clock offset, applies button presses optimistically with a TypeScript mirror of the rules, and keeps a `localStorage` backup to offer a restore if Redis loses the week.

**Tech Stack:** Go 1.23, chi, go-redis v9, testify, miniredis · React 18, TypeScript, TanStack Query v5, ky, Tailwind, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-07-podcast-mode-design.md`

## Global Constraints

- Redis key `podcast:{season}:{week}` (e.g. `podcast:2026:14`), TTL **14 days**, refreshed on every write.
- Routes: `GET /api/podcast/{season}/{week}`, `POST /api/podcast/{season}/{week}/actions`. Responses use the existing `{ "data": …, "meta": … }` envelope (`respond` in `handlers.go`).
- JSON keys are snake_case: `version, order, main, games, running, removed, elapsed_ms, started_at, done, server_time`.
- The server clock decides every `started_at` / elapsed time; clients never send times (except inside `restore`).
- Missing record → empty state with `version: 0`, never 404. Redis error → **503**. Bad action/body/game id → **400**. `restore` when the server already has state (version > 0) → **409**.
- Frontend polls every **1000 ms** while visible; redraws timers every **250 ms**.
- Timer text: `m:ss` under one hour, `h:mm:ss` from one hour.
- Copy: Reset confirm `Reset for the next episode? N checked games will be removed.`; Clear confirm `Clear everything for this week?`; save error `Not saved — retrying`; restore prompt `The server lost this week's progress — Restore from this screen?`.
- Frontend page route: `/season/:season/week/:week/podcast` (GitHub Pages already serves `404.html` = `index.html`, so deep links work).

## Review Focus

1. **Redis lost the week while a screen still shows progress** — the poll returns `version: 0`, which is *lower* than what is on screen; it must not be ignored by the version guard, and must trigger the restore prompt (Task 5 test `accepts version 0 and flags lost progress`).
2. **Both hosts press at the same moment** — actions are serialised server-side and both screens converge on the same `version` (Task 2 test `TestServiceConcurrentActions`).
3. **Host machine clocks disagree** — timers must use the server-time offset, not the local clock (Task 4 test `elapsedMs uses server time`; Task 5 test `computes offset from server_time`).
4. **A game id from another week, a removed game, or an unknown id is sent** — rejected with 400 and nothing saved (Task 1 table rows; Task 3 handler test).
5. **Restore of a state whose timers were running** — restore must pause all timers at their saved elapsed values, so a night's gap isn't added (Task 1 test row `restore pauses timers`).

---

### Task 1: Podcast state rules (pure Go)

**Files:**
- Create: `backend/internal/podcast/state.go`
- Test: `backend/internal/podcast/state_test.go`

**Interfaces:**
- Produces:
  ```go
  type Timer struct {
      ElapsedMs int64      `json:"elapsed_ms"`
      StartedAt *time.Time `json:"started_at"`
  }
  type GameState struct {
      Timer
      Done bool `json:"done"`
  }
  type State struct {
      Version int                  `json:"version"`
      Order   []string             `json:"order"`
      Main    Timer                `json:"main"`
      Games   map[string]GameState `json:"games"`
      Running string               `json:"running"`  // "" = none
      Removed []string             `json:"removed"`
  }
  type Action struct {
      Type   string   `json:"type"`
      GameID string   `json:"game_id,omitempty"`
      Order  []string `json:"order,omitempty"`
      State  *State   `json:"state,omitempty"` // restore only
  }
  var ErrInvalidAction = errors.New("invalid action")
  var ErrConflict = errors.New("state already exists")
  func Empty() State // Version 0, non-nil empty Order/Games/Removed
  func Apply(s State, a Action, season, week int, now time.Time) (State, error)
  ```
  Action types: `main_play, main_pause, game_play, game_pause, toggle_done, reorder, reset, clear, restore`.

- [ ] **Step 1: Write the failing table test `TestApply`**

  Fixed `now := time.Date(2026,12,7,21,0,0,0,time.UTC)`, `season, week := 2026, 14`, ids `A="2026_14_DAL_GB"`, `B="2026_14_NE_CHI"`. Each row: start state, action, want state (or want error). Rows and assertions:
  - `main_play` on empty → `Main.StartedAt == now`, `Version == 1`.
  - `main_pause` with main started 60 s ago and A running for 30 s → `Main.ElapsedMs == 60000`, `Main.StartedAt == nil`, `Games[A].ElapsedMs == 30000`, `Games[A].StartedAt == nil`, `Running == ""`.
  - `game_play B` while A running 30 s and main running → A stopped at 30000, `Games[B].StartedAt == now`, `Running == B`, main still running (StartedAt unchanged).
  - `game_play A` while main paused → main started at `now`.
  - `game_play A` while A already running → state unchanged except `Version`.
  - `game_pause A` while A running 10 s → `Games[A].ElapsedMs == 10000`, `Running == ""`, main untouched.
  - `toggle_done A` while A running 5 s → `Done == true`, A stopped at 5000, `Running == ""`; applying again → `Done == false`.
  - `reorder [B, A]` → `Order == [B, A]`.
  - `reset` with main 90 s paused, A done (40 s), B not done (20 s), Order `[A, B]` → `Main == Timer{}`, `Removed == [A]`, `Games` has no A, `Games[B].ElapsedMs == 0`, `Order == [B]`, `Running == ""`.
  - `clear` from a state with Version 7 → equals `Empty()` except `Version == 8`.
  - `restore` on Version 0 with a state whose main has `StartedAt` 1 h before `now` and `ElapsedMs 1000`, A running → `Main.ElapsedMs == 1000`, all `StartedAt == nil`, `Running == ""`, `Version == restored.Version + 1` (**restore pauses timers**).
  - `restore` on Version 3 → `ErrConflict`.
  - Errors (`ErrorIs ErrInvalidAction`): unknown type `"nope"`; `game_play` with `""`; `game_play "2026_13_DAL_GB"` (other week); `game_play "garbage"`; `game_play A` when A is in `Removed`; `reorder` with a duplicate id; `reorder` with an id from another week; `restore` with nil `State`.
  - Every successful row: `Version == start.Version + 1` and the input state is not mutated (deep-copy check on one row).

- [ ] **Step 2: Run it and see it fail**

  Run: `cd backend && go test ./internal/podcast/ -run TestApply -v`
  Expected: FAIL (package does not compile: `Apply` undefined).

- [ ] **Step 3: Implement `Empty` and `Apply` in `state.go`**

  Deep-copy the input first (maps/slices/pointers). A helper `stop(t *Timer, now)` adds `now - *StartedAt` to `ElapsedMs` and nils `StartedAt`. Game ids are valid when `nflverse.ParseGameID(id)` returns `ok` with the same season/week. `Version++` on every success. `main_pause` clears `Running` (the spec's "remembered as last running" has no visible effect, so nothing is stored for it).

- [ ] **Step 4: Run it and see it pass**

  Run: `cd backend && go test ./internal/podcast/ -v`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add backend/internal/podcast
  git commit -m "feat(podcast): state rules for podcast mode"
  ```

---

### Task 2: Redis store and service

**Files:**
- Create: `backend/internal/podcast/store.go`, `backend/internal/podcast/service.go`
- Modify: `backend/internal/cache/cache.go` (add `func (c *Redis) Client() *redis.Client`)
- Modify: `backend/go.mod` (miniredis becomes a direct test dependency: `go mod tidy`)
- Test: `backend/internal/podcast/store_test.go`, `backend/internal/podcast/service_test.go`

**Interfaces:**
- Consumes: `State`, `Action`, `Empty`, `Apply`, errors from Task 1.
- Produces:
  ```go
  type Store interface {
      Load(ctx context.Context, season, week int) (State, error) // Empty() on miss
      Save(ctx context.Context, season, week int, s State) error
  }
  func NewRedisStore(c *redis.Client) *RedisStore // key "podcast:%d:%d", TTL 14*24h
  type Service struct { /* store, sync.Mutex, now func() time.Time */ }
  func NewService(store Store, now func() time.Time) *Service
  func (s *Service) Get(ctx context.Context, season, week int) (State, time.Time, error) // state, server time
  func (s *Service) Do(ctx context.Context, season, week int, a Action) (State, time.Time, error)
  ```

- [ ] **Step 1: Write failing tests**
  - `TestRedisStoreMissReturnsEmpty`: miniredis; `Load(2026,14)` → `Empty()`, nil error.
  - `TestRedisStoreRoundTrip`: Save a state with Version 3 and a running main → Load equals it; `mr.TTL("podcast:2026:14") == 14*24*time.Hour`.
  - `TestRedisStoreErrorSurfaces`: `mr.Close()` then `Load` → non-nil error (not `Empty()`).
  - `TestServiceDoSavesAndReturns`: in-memory fake store; `Do(main_play)` → returned Version 1, fake store holds Version 1, returned time equals the injected `now`.
  - `TestServiceDoInvalidDoesNotSave`: `Do(game_play "garbage")` → `ErrInvalidAction`, fake store `Save` never called.
  - `TestServiceConcurrentActions`: 50 goroutines each `Do(reorder …)` on the same week via miniredis store → final `Load` has `Version == 50`.

- [ ] **Step 2: Run and see them fail**

  Run: `cd backend && go test ./internal/podcast/ -v`
  Expected: FAIL (`NewRedisStore` / `NewService` undefined).

- [ ] **Step 3: Implement `RedisStore`, `Service`, and `cache.Redis.Client()`**

  `Do` holds the mutex across Load → Apply → Save. One process on Render, so the mutex is enough.

- [ ] **Step 4: Run and see them pass**

  Run: `cd backend && go mod tidy && go test ./internal/podcast/ ./internal/cache/ -v`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add backend/internal/podcast backend/internal/cache backend/go.mod backend/go.sum
  git commit -m "feat(podcast): redis store and serialised service"
  ```

---

### Task 3: HTTP routes

**Files:**
- Create: `backend/internal/handlers/podcast.go`
- Modify: `backend/cmd/api/main.go` (build `podcast.NewService(podcast.NewRedisStore(sharedCache.Client()), time.Now)`, register routes in `/api`)
- Modify: `docs/api/SPEC.md`, `docs/api/openapi.yaml` (document both routes and the action list), add `bruno/quarta-para-dois/podcast-get.bru` and `podcast-action.bru`
- Test: `backend/internal/handlers/podcast_test.go`

**Interfaces:**
- Consumes: `podcast.Service` methods, errors (Task 2/1).
- Produces:
  ```go
  type PodcastService interface {
      Get(ctx context.Context, season, week int) (podcast.State, time.Time, error)
      Do(ctx context.Context, season, week int, a podcast.Action) (podcast.State, time.Time, error)
  }
  type PodcastResponse struct {
      podcast.State
      ServerTime time.Time `json:"server_time"`
  }
  func PodcastGetHandler(svc PodcastService) http.HandlerFunc
  func PodcastActionHandler(svc PodcastService) http.HandlerFunc
  ```

- [ ] **Step 1: Write failing tests** (fake `PodcastService`, chi router as in `handlers_test.go`)
  - `GET /api/podcast/2026/14` → 200, `data.version`, `data.server_time` present, `data.order` is `[]` not `null`.
  - `GET /api/podcast/abc/14` → 400; `week` `0` and `23` → 400.
  - `POST …/actions` `{"type":"main_play"}` → 200 with new state.
  - `POST` with invalid JSON → 400; fake returns `ErrInvalidAction` → 400; `ErrConflict` → 409; other error → 503 and body `{"error": …}`.

- [ ] **Step 2: Run and see them fail**

  Run: `cd backend && go test ./internal/handlers/ -run Podcast -v`
  Expected: FAIL (handlers undefined).

- [ ] **Step 3: Implement handlers and register routes**; body size limit 64 KB (`http.MaxBytesReader`).

- [ ] **Step 4: Run the whole backend**

  Run: `cd backend && go test ./... && golangci-lint run`
  Expected: all PASS, no lint findings.

- [ ] **Step 5: Commit**

  ```bash
  git add backend docs/api bruno
  git commit -m "feat(api): podcast mode routes"
  ```

---

### Task 4: Frontend types, client and pure helpers

**Files:**
- Modify: `frontend/src/api/types.ts`, `frontend/src/api/client.ts`
- Create: `frontend/src/components/podcast/podcastState.ts`
- Test: `frontend/src/components/podcast/podcastState.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface PodcastTimer { elapsed_ms: number; started_at: string | null }
  export interface PodcastGame extends PodcastTimer { done: boolean }
  export interface PodcastState {
    version: number; order: string[]; main: PodcastTimer;
    games: Record<string, PodcastGame>; running: string; removed: string[];
  }
  export interface PodcastResponse extends PodcastState { server_time: string }
  export type PodcastAction =
    | { type: 'main_play' | 'main_pause' | 'reset' | 'clear' }
    | { type: 'game_play' | 'game_pause' | 'toggle_done'; game_id: string }
    | { type: 'reorder'; order: string[] }
    | { type: 'restore'; state: PodcastState };
  // client.ts
  export const getPodcast: (season: number, week: number) => Promise<PodcastResponse>;
  export const postPodcastAction: (season: number, week: number, action: PodcastAction) => Promise<PodcastResponse>;
  // podcastState.ts
  export const EMPTY_PODCAST: PodcastState;
  export function elapsedMs(t: PodcastTimer, serverNowMs: number): number;
  export function formatDuration(ms: number): string;
  export function visibleGames(games: Game[], state: PodcastState): Game[];
  export function applyAction(state: PodcastState, action: PodcastAction, serverNowMs: number): PodcastState;
  export function hasProgress(state: PodcastState): boolean;
  export function moveGame(order: string[], gameId: string, dir: -1 | 1): string[];
  ```

- [ ] **Step 1: Write failing tests**
  - `elapsedMs uses server time`: `{elapsed_ms: 1000, started_at: '2026-12-07T21:00:00Z'}` at server-now `21:00:05Z` → `6000`; paused timer → its `elapsed_ms`.
  - `formatDuration`: `0 → '0:00'`, `65_000 → '1:05'`, `3_599_000 → '59:59'`, `3_600_000 → '1:00:00'`, `3_725_000 → '1:02:05'`.
  - `visibleGames`: with games `[g1 kickoff 13:00, g2 12:00, g3 16:00]` and empty state → `[g2, g1, g3]`; with `order: [g3, 'unknown']` → `[g3, g2, g1]`; with `removed: [g2]` → g2 absent.
  - `moveGame`: `(['a','b','c'], 'b', -1) → ['b','a','c']`; moving the first up / last down returns the same order.
  - `applyAction` mirrors Task 1 rows `game_play B while A running`, `main_pause`, `toggle_done`, `reset` (same expectations, version + 1).
  - `hasProgress`: `EMPTY_PODCAST` → false; any game with time, any `done`, or main elapsed > 0 → true.

- [ ] **Step 2: Run and see them fail**

  Run: `cd frontend && npx vitest run src/components/podcast`
  Expected: FAIL (module not found).

- [ ] **Step 3: Implement** types, the two client calls (ky, `extractData`), and `podcastState.ts`. `visibleGames` takes the full week order as `state.order` (filtered to week ids) followed by the rest by kickoff (`''` kickoff last), minus `removed`.

- [ ] **Step 4: Run and see them pass**

  Run: `cd frontend && npx vitest run src/components/podcast`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add frontend/src/api frontend/src/components/podcast
  git commit -m "feat(frontend): podcast state helpers and client"
  ```

---

### Task 5: `usePodcast` hook (sync, optimistic, backup)

**Files:**
- Create: `frontend/src/hooks/usePodcast.ts`
- Test: `frontend/src/hooks/usePodcast.test.tsx`

**Interfaces:**
- Consumes: Task 4 client and helpers.
- Produces:
  ```ts
  export function usePodcast(season: number, week: number): {
    state: PodcastState | undefined;
    serverNow: () => number;        // Date.now() + offset from the last server_time
    act: (action: PodcastAction) => void;
    saveError: boolean;             // last POST failed (shows "Not saved — retrying")
    lostProgress: PodcastState | null; // local backup when server returned version 0
    restore: () => void;            // sends { type: 'restore', state: lostProgress }
    isLoading: boolean;
  }
  ```
  Behaviour: `useQuery(['podcast', season, week])`, `refetchInterval: 1000`, `refetchIntervalInBackground: false`, `staleTime: 0`. Offset = `Date.parse(server_time) − (request start + response arrival)/2`. Shown state = the newest by `version`, except `version 0` always wins. On every accepted state with `version > 0`, write it to `localStorage['podcast:{season}:{week}']`. `act` applies `applyAction` locally at once, POSTs, replaces with the response; on failure sets `saveError` and retries once after 2 s, then leaves the next poll to correct the screen.

- [ ] **Step 1: Write failing tests** (mock `../api/client`, fake timers, `QueryClientProvider` wrapper)
  - `computes offset from server_time`: server_time 10 s ahead of mocked `Date.now()` → `serverNow() − Date.now() ≈ 10000` (±50).
  - `ignores an older poll`: shown version 5, next poll returns version 4 → state stays version 5.
  - `accepts version 0 and flags lost progress`: localStorage holds a state with `hasProgress` true, poll returns version 0 → `state.version === 0` and `lostProgress` equals the stored state; after `restore()`, `postPodcastAction` called with `{type: 'restore', state: stored}`.
  - `does not flag after clear`: poll returns an empty state with version 9 → `lostProgress === null`.
  - `act is optimistic`: `act({type: 'main_play'})` → `state.main.started_at` set before the POST resolves.
  - `saveError on failed POST`: POST rejects → `saveError === true`.

- [ ] **Step 2: Run and see them fail**

  Run: `cd frontend && npx vitest run src/hooks/usePodcast.test.tsx`
  Expected: FAIL (module not found).

- [ ] **Step 3: Implement `usePodcast`.**

- [ ] **Step 4: Run and see them pass**

  Run: `cd frontend && npx vitest run src/hooks/usePodcast.test.tsx`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add frontend/src/hooks/usePodcast.ts frontend/src/hooks/usePodcast.test.tsx
  git commit -m "feat(frontend): live podcast state hook"
  ```

---

### Task 6: Podcast page, cards and toggle

**Files:**
- Create: `frontend/src/components/podcast/PodcastCard.tsx`, `frontend/src/components/podcast/MainTimerBar.tsx`, `frontend/src/components/podcast/useTick.ts`, `frontend/src/pages/PodcastPage.tsx`
- Modify: `frontend/src/App.tsx` (route `/season/:season/week/:week/podcast` → `PodcastPage`), `frontend/src/components/scoreboard/FieldHeader.tsx` (a "Podcast mode" link to `/season/{season}/week/{week}/podcast`; on the podcast page the same control links back to `/season/{season}/week/{week}`)
- Test: `frontend/src/pages/PodcastPage.test.tsx`

**Interfaces:**
- Consumes: `usePodcast` (Task 5), `useGames(season, week)` (existing), `visibleGames`, `elapsedMs`, `formatDuration`, `moveGame` (Task 4), `TeamSwatch`, `statusText`.
- Produces: `useTick(ms: number): void` (re-render every `ms`), `PodcastCard({ game, state, serverNow, isFirst, isLast, onAction })`, `MainTimerBar({ state, serverNow, onAction, checkedCount })`.

Layout per the spec sketch: header bar with week title, main timer, ▶/❚❚, Reset, Clear week; then one compact row per visible game (away @ home, `statusText` + score, game timer, ▶ or ❚❚ when running, ✓ toggle, ▲, ▼). Running row highlighted; done rows dimmed with ✓. Buttons have `aria-label`s: `Play {AWAY} @ {HOME}`, `Pause {AWAY} @ {HOME}`, `Mark {AWAY} @ {HOME} talked about`, `Move {AWAY} @ {HOME} up`, `… down`, `Start main timer`, `Pause main timer`, `Reset`, `Clear week`. Confirms use `window.confirm` with the copy in Global Constraints. Show `Not saved — retrying` when `saveError`; show the restore prompt with a "Restore" button when `lostProgress`.

- [ ] **Step 1: Write failing tests** (mock `usePodcast` and `useGames`, as `GamePage.test.tsx` does)
  - Renders visible games only, in `visibleGames` order; a removed game is absent.
  - Clicking `Play NE @ CHI` calls `act({type: 'game_play', game_id: …})`.
  - Running game shows `Pause …` instead of `Play …`.
  - `Move … up` on the second card calls `act({type: 'reorder', order: [second, first, …]})`; the first card's up button is disabled, the last card's down button is disabled.
  - Reset with 2 done games: `window.confirm` called with `Reset for the next episode? 2 checked games will be removed.`; on `true` → `act({type: 'reset'})`; on `false` → no call.
  - Timer text: main `{elapsed_ms: 3_725_000, started_at: null}` shows `1:02:05`.
  - `saveError` shows `Not saved — retrying`; `lostProgress` shows the restore prompt and the Restore button calls `restore`.

- [ ] **Step 2: Run and see them fail**

  Run: `cd frontend && npx vitest run src/pages/PodcastPage.test.tsx`
  Expected: FAIL (module not found).

- [ ] **Step 3: Implement the components, page, route and toggle.** Follow the scoreboard's Tailwind tokens (`bg-bg`, `border-rule`, `bg-surface-2`, `text-ink*`) so light/dark both work.

- [ ] **Step 4: Run the whole frontend**

  Run: `cd frontend && npm run test && npm run lint && npm run build`
  Expected: all PASS, no lint errors, build succeeds.

- [ ] **Step 5: Check it by hand** — run API (`cd backend && go run ./cmd/api` with local Redis from `docker-compose up -d`) and `npm run dev`; open the podcast URL in two browser windows; press ▶ on a game in one and see it running in the other within ~1 s; ✓ two games, Reset, confirm they disappear and main shows `0:00`.

- [ ] **Step 6: Commit**

  ```bash
  git add frontend/src
  git commit -m "feat(frontend): podcast mode page"
  ```
