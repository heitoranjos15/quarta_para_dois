# Podcast mode — design

Date: 2026-12-07 · Status: draft, awaiting approval

## Intent

The two hosts of Quarta Para Dois record an episode about one NFL week, spread
as **two episodes, recorded on two days**. They want a screen to run the show from: the
week's games as a running order, a timer for the whole recording, and a timer
per game so they can see how long they spend on each. Both hosts have the
screen open at the same time on different machines, so **both must see the
same state, live**. Once the first episode is done they reset: the main timer
goes back to zero and the games they already covered disappear, so episode 2
starts from the games that are left.

Success: they open the week in podcast mode, press play on a game, talk, press
✓, move to the next one; the other host's screen follows within about a
second; the next day the ✓ marks and game times are still there.

## Goals

- A podcast mode for one season/week, reached from the week (scoreboard) view.
- Shows only that week's games, as compact cards in a running order.
- One **main timer** for the recording: runs until its pause button is pressed.
- A **timer and ▶ button on every game card**. Pressing ▶ on a game stops the
  game that was running and starts this one. Only one game timer runs at a
  time. Switching games never stops the main timer.
- A **✓ button per card** to mark a game as talked about (manual, not
  automatic). It can be undone.
- **▲ / ▼ buttons** to move a card up or down the running order.
- Shared and live: every action from either host shows on the other screen
  within ~1–2 s.
- A **Reset** button for the next episode: main timer back to 0:00 and every
  ✓ game removed from the list.
- State lasts across the two recording days (best effort, see Constraints).

## Non-goals

- Keeping times after the episode is done. They can be erased; a new week
  replaces the old one.
- Exporting times (YouTube chapters, show notes, history across episodes).
- Accounts, login or permissions. Anyone with the link can press buttons.
- Recording audio or anything to do with the recording software.
- Drag-and-drop reordering.

## Anti-goals

- The two screens disagreeing about which game is running or what the time is.
- A timer that jumps or stutters every time the screen syncs.
- An accidental tap marking a game as talked about (why ✓ is manual).
- A new service, account or paid plan to maintain.

## Constraints

- Frontend is a static site on GitHub Pages; the API is a single Go instance
  on Render's free plan. Shared state must live in the API.
- Render's free web service sleeps after ~15 min idle and **wipes its local
  disk** on sleep/redeploy, so a JSON file on the server would not survive the
  night. The free Render Key Value (Redis) keeps running while the API sleeps.
- Render Key Value free: 25 MB, **not persisted**, `allkeys-lru` eviction
  (it is shared with the API's data cache). A Redis restart, or the cache
  filling up, can drop the podcast record. Accepted by the hosts; softened by
  the local backup below.
- The API takes up to ~1 min to wake. Open the page a minute before recording.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (picked)** | One JSON record per week in the existing Redis; both screens poll the API every second | Nothing new to run. May lose state if Redis restarts or evicts it — accepted |
| B | Same, but in a real database (Render free Postgres) | Never loses data, but new piece to run, and the free DB expires after 30 days |
| C | Hosted live-sync service (Firebase/Supabase) | Instant updates, but new account, keys and frontend library; state lives outside the project |
| — | JSON file on the API's disk | Rejected: Render's free disk is wiped whenever the API sleeps, so day 1 would be lost every time |

The hosts picked **A**: "it can be erased no issue", "no problem if [saving]
is too much headache, we can live without it", and they wanted a plain JSON
record overwritten each week.

## Design

### What the hosts see

Route: `/season/:season/week/:week/podcast` — a link both hosts can open. A
"Podcast mode" toggle in the week view's header goes there; the same toggle in
podcast mode goes back to the normal week view.

```
 PODCAST MODE · 2026 Week 14     ⏱ 0:42:10  [❚❚]   [End] [Reset]
 ───────────────────────────────────────────────────────────────────────
 ✓ DAL @ GB      FINAL 24–31      12:40   [▶]   [✓]   ▲ ▼
 ✓ KC  @ BUF     FINAL 17–20      09:05   [▶]   [✓]   ▲ ▼
 ● NE  @ CHI     FINAL 10–27      03:12   [❚❚]  [✓]   ▲ ▼    ← running
   SF  @ SEA     FINAL 21–14      00:00   [▶]   [✓]   ▲ ▼
```

- Cards are compact: teams (logos/abbreviations), status and score, the game's
  timer, ▶/❚❚, ✓, ▲/▼. No day grouping, no odds/leaders. Tapping the matchup
  does nothing (no navigation mid-show).
- The running card is clearly highlighted. Talked-about cards are dimmed with a
  ✓ but **stay where they are** in the order.
- Timers show `m:ss`, or `h:mm:ss` from one hour.

### Behaviour

| Action | Effect |
|---|---|
| Main ▶ | Starts the main timer. |
| Main ❚❚ | Pauses the main timer **and** the running game (a break). The game is remembered as "last running" but not auto-resumed. |
| Game ▶ | Stops the running game (if any), starts this one. If the main timer is paused, starts it too. |
| Game ❚❚ (on the running game) | Pauses that game; main keeps running. |
| ✓ | Toggles "talked about". If the game is running, it is also paused. |
| ▲ / ▼ | Moves the card one place. Disabled at the top/bottom. |
| End (server action `reset`) | Main timer back to 0:00 and paused; running game stopped. **Every ✓ game is removed from the list.** The games left keep their order, and their timers go back to 0:00. Asks for confirmation ("End this episode? 5 checked games will be removed."). |
| Reset (server action `clear`) | Everything back to empty: timers 0, no ✓, kickoff order, removed games back. Asks for confirmation ("Reset this week? All games come back and every timer goes to 0:00."). |

"Removed" only hides a game from podcast mode for this week; the game itself
is untouched and still shows in the normal week view. There is no way to bring
back a single removed game except "Reset".

### Stored state (one JSON record per week)

Redis key `podcast:{season}:{week}`, e.g. `podcast:2026:14`, TTL 14 days
(refreshed on every write), so old weeks clean themselves up.

```json
{
  "version": 37,
  "order": ["2026_14_DAL_GB", "2026_14_KC_BUF", "..."],
  "main":  { "elapsed_ms": 2530000, "started_at": "2026-12-07T21:03:12Z" },
  "games": {
    "2026_14_DAL_GB": { "elapsed_ms": 760000, "started_at": null, "done": true }
  },
  "running": "2026_14_NE_CHI",
  "removed": ["2026_14_DAL_GB", "2026_14_KC_BUF"]
}
```

Timers are stored as **"time already counted + when it last started"**
(`started_at` null when paused), never as a ticking number. Each screen
computes the live value itself, so the display is smooth and both screens agree
without constant writes. `version` goes up by one on every change.

`order` is empty until the first ▲/▼; until then the order is kickoff order.
Games in `removed` are never shown. Other games in the week but missing from
`order` are appended in kickoff order;
ids in `order` that are no longer in the week are ignored.

### API

- `GET  /api/podcast/{season}/{week}` → `{ "data": { ...state, "server_time": "…" } }`.
  Missing record → an empty state (version 0), not a 404.
- `POST /api/podcast/{season}/{week}/actions` with one action, returns the new
  state in the same shape:
  - `{ "type": "main_play" }`, `{ "type": "main_pause" }`
  - `{ "type": "game_play", "game_id": "…" }`, `{ "type": "game_pause", "game_id": "…" }`
  - `{ "type": "toggle_done", "game_id": "…" }`
  - `{ "type": "reorder", "order": ["…", "…"] }` (full new order)
  - `{ "type": "reset" }`, `{ "type": "clear" }`
  - `{ "type": "restore", "state": { … } }` (see Local backup)
- The **server's clock** decides every `started_at` and elapsed time; clients
  never send times (except `restore`).
- Actions are applied as read → change → write under a mutex in the Go process
  (there is one API instance), so two hosts pressing at the same moment are
  applied one after the other; the last one wins.
- Unknown action / bad body → 400. Redis error → 503, and the screen shows
  "Not saved — retrying".
- Needs its own small Redis store (read errors must be reported, not treated
  as a cache miss as `cache.Cache` does).

### Live sync on the screens

- TanStack Query polls `GET` every **1 s** while the podcast page is open and
  visible.
- `server_time` gives each screen its offset from the server clock; timers are
  computed as `elapsed_ms + (now + offset − started_at)` and redrawn every
  ~250 ms locally.
- Pressing a button updates the screen immediately (optimistic), then takes
  the state the `POST` returns. A poll response with a lower `version` than
  the one on screen is ignored.

### Local backup (softens Redis loss)

Each screen keeps the last state it saw in `localStorage`
(`podcast:{season}:{week}`). Every record carries an `epoch`, a random id the
server sets when it creates the record. If the server's state has a different
`epoch` from the local copy, and the local copy has progress, the server lost
the week, even if someone has pressed buttons since. The screen then shows
"The server lost this week's progress — Restore from this screen?" with
Restore and Dismiss buttons, and leaves the local copy untouched until one of
them is pressed. `restore` keeps the backup's `epoch`, so the other screen's
prompt clears by itself, and a second restore of the same backup gets 409.
Nothing is restored without asking, and "Reset" keeps the `epoch`, so a
reset week never triggers the prompt.

(Changed after the final review: the first version detected a loss only by
`version 0`, which a single press after the loss hid.)

## Left to the builder

- Exact card styling (follow the existing scoreboard/Tailwind look and the
  light/dark theme).
- Where the toggle sits in `FieldHeader`.
- Component and file layout, Go package name (e.g. `internal/podcast`).
- Tests: the action rules (backend, table-driven), timer maths and order
  merging (frontend), and the page with a mocked API.

## Calls I made (for the hosts to check)

- Main ❚❚ also pauses the running game; game ▶ starts the main timer if paused.
- Reset also puts the remaining games' timers back to 0:00 (a new episode starts clean).
- Talked-about cards stay in place (dimmed) instead of moving to the bottom.
- Confirm dialogs on "End" and "Reset" only.
- 1-second polling instead of a push connection.
- Local backup with a "Restore?" prompt when Redis loses the week.
