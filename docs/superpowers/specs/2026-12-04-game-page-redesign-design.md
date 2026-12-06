# Design: game page and scoreboard redesign

Date: 2026-12-04 · Repo state: `5dd714e3` on `master` (Notes tab #12 and API spec #13 merged)

Mockups with real DAL @ GB data, in light and dark mode: [`2026-12-04-game-page-redesign-mockups.html`](./2026-12-04-game-page-redesign-mockups.html) (also published at https://claude.ai/artifact/BNSbm4H5CBmjgP6mdYXJ8H). When this document and the mockups disagree, this document wins.

## Intent

The owner reviews the week's games, mostly on Wednesday. Today the game page is hard to read: the colors are poor, the Recharts radar and bar charts break basic data-visualization rules, and there are no player stats. The home page is a plain week list.

This work redesigns the game page and the home scoreboard after ESPN's layout, following [Data visualization for designers](https://brainy.ink/paper/data-visualization-for-designers). Every view should answer its question in about three seconds:
- Who won, and how?
- Which team moved the ball?
- Who made the plays?
- Where did the game break open?
- What are the conditions and the line?

## Goals

1. Team stats, box score, play-by-play, Big Plays and Notes, each readable at a glance in light and dark mode.
2. Player stats (a box score) with EPA per player.
3. A Big Plays field chart.
4. An ESPN-style home scoreboard, with odds on every game.
5. The app opens on the current week (Part 2 of the previous spec, folded in here).

## Non-goals

- Videos and highlights.
- Live push updates; the page refreshes on its own schedule.
- Charts beyond the ones listed here.
- Line-movement history between open and close (still issue #7).
- Ticket links.

## Anti-goals (failure even if it "works")

- **Placeholder data shown as real.** The rule from the Notes spec still applies everywhere: missing data means hide the item or say "Not available".
- **Color as the only signal.** Away team bars are hatched. Results and statuses carry a word or a shape. EPA carries a sign.
- **Team colors that disappear on the background,** e.g. DAL navy on the dark theme.
- **Breaking the iOS client.** All API changes are additive. Existing response shapes stay as they are.

## Constraints

- Free data only: ESPN public APIs, nflverse, Open-Meteo. Project rule.
- The stack stays as it is (Go 1.26 + chi; React 18 + TanStack Query + Tailwind). Recharts is removed, and the charts are hand-written SVG.
- API on Render's free tier with a 25 MB Key Value (Redis-compatible) cache. Frontend on GitHub Pages.
- `docs/api/openapi.yaml`, `docs/api/README.md` and `docs/api/SPEC.md` are updated with every API change. Values that may grow are documented as open strings, never closed enums.

## Approaches considered

1. **Restyle the current components.** Keep Recharts, change colors and layout. Rejected: the radar chart, the legends and `domain: auto` are the problem, and the user asked to drop the graphs.
2. **A charting library with a custom theme** (e.g. visx). It is flexible, but adds a dependency for three small charts.
3. **Hand-written SVG and HTML, with design tokens (chosen).** The paired bars are CSS, the Big Plays chart and the temperature line are small SVG components, and everything else is tables. This gives full control over the article's rules (zero baselines, direct labels, muted chrome, hatch patterns) at the lowest cost.

The user approved the design as shown in the mockups.

## The design

### Color system

- **Theme tokens:** surfaces, ink levels, rules and gridlines, defined for both themes (see the mockups' `:root`). They replace the ad-hoc Tailwind grays.
- **Team colors** come from ESPN: the team's primary and alternate color on the summary and scoreboard.
  - A team uses its primary color if it contrasts at least **3:1** with the page background (WCAG non-text). Otherwise it uses its alternate. If neither passes, the primary is lightened in dark mode or darkened in light mode until it reaches 3:1.
  - If the two resolved team colors are too close to each other, the **away** team switches to its alternate.
  - Example: GB uses #204e32 in light mode (9.6:1) and #ffb612 gold in dark mode. DAL uses #002a5c in light mode and #b0b7bc silver in dark mode.
  - **The away team is always hatched,** whatever its color, and every value is labeled with its team.
- **Drive-result colors stay as they are** (user): TD, FG, turnover, downs, punt, end of half or game. They become shared tokens, and each always appears next to its word.
- **EPA colors stay as they are** (user): green and red, always with a sign.
- **Never mix palettes:** a view uses either team colors or result colors, not both.

### Navigation and header

- **Tabs:** Summary · Box Score · Play-by-Play · Team Stats · Notes. Summary is the default tab.
- **Header:** both teams with record (total plus home or away), the score with the loser muted, the line score by quarter (OT column when played), and the status.

### Summary tab (my call; the user can override)

- The seven paired bars:
  - total yards
  - turnovers
  - 1st downs
  - penalties (bar on yards)
  - 3rd down (bar on conversion rate, label made/att)
  - 4th down (same as 3rd down)
  - possession
- The three game leaders: pass, rush, receiving.

Each bar is a split of the two teams' combined total. Values sit at the bar ends, the away segment is hatched, and there's no axis and no legend.

### Team Stats tab

- The full grouped table in ESPN's groups:
  - 1st downs (passing, rushing, penalty, 3rd down, 4th down)
  - Total yards (plays, yards per play, drives)
  - Passing (comp/att, yards per pass, interceptions, sacks–yards)
  - Rushing (attempts, yards per rush)
  - Red zone
  - Penalties
  - Turnovers (fumbles lost, interceptions)
  - Possession
- An **Efficiency** table from our nflverse aggregation: EPA per play, success rate, pass EPA, rush EPA, explosive plays, red zone TD rate.

### Box Score tab (new)

- Per team, one table each for passing, rushing, receiving, defense (interceptions folded in as a column), kicking, punting and returns, in the categories and column labels ESPN gives.
- **Sorting:** rushing and receiving by yards, defense by total tackles. The team total row comes last, and the column leader is bold.
- **Long tables:** more than 5 rows collapse behind "Show all".
- **EPA column** on passing, rushing and receiving (user). It's the sum of `epa` over the player's plays in nflverse play-by-play:
  - passing: plays where he is the passer, `play_type == pass` (sacks included)
  - rushing: he is the rusher, `play_type == run`
  - receiving: he is the receiver, `play_type == pass` (every target)
  - Players are matched to box-score athletes by nflverse short name (e.g. `C.Lamb`) within the team.
  - EPA is `null` until play-by-play is published, or when a name can't be matched.
  - The team row is the sum of its players.

### Play-by-Play tab

The Drives / Big Plays toggle sits at the top.

**Drives:**
- Today's list grouped by quarter. Each row shows:
  - the team
  - a result dot plus the result word
  - plays, yards and time
  - the score after the drive, with the scoring team's number emphasized
- Tags on a drive row:
  - **BIG PLAY** when the drive contains a big play.
  - **Injury · {player} ({team})**, with "· back {Qn m:ss}" when the player returned (user). The tag is a dashed neutral outline with ✚ and adds no new color. An injury belongs to the drive whose plays span its quarter and clock.
- Opening a drive shows its plays with EPA, as today, with the injury play flagged.

**Big Plays:**
- Shows one column per **big play** (user decisions):
  - **What counts:** a scrimmage play of **20+ yards passing or 10+ yards rushing**, nflverse `yards_gained`. This is the same rule as `explosive_plays` (my call: no sacks, no returns).
  - **Across:** the play's moment, from `game_seconds_remaining`.
  - **Up and down:** the field, with the home end zone at the bottom and the away end zone at the top. Home attacks up.
  - **Column:** runs from the start yard line (○) to the end yard line (●).
  - **Color:** by **team** (user): home solid, away hatched.
  - **Label:** "{TEAM} {player} {yards} {pass|run}" (user).
- Every quarter keeps its width. A quarter with no big plays shows "No big plays" (user). OT gets a fifth slot when played.
- **Interaction:** clicking or pressing Enter on a column switches to Drives, opens that drive, highlights it and scrolls to it (user).
- **Before play-by-play is published:** "Available after the game", the same as `/stats` today (my call).

### Notes tab

Same data as #12, reordered and restyled:

1. **A four-number strip:** weather summary (forecast or observed), venue (roof and surface), referee, and the line (current or closing) with its result.
2. **Line movement:** one dumbbell per line, open ○ → close/current ●.
   - The spread uses the home team's line, on a scale with a real zero marked "pick'em".
   - The total's scale includes the final score once known.
   - Moneyline is text.
   - Each result is a sentence, never a color.
3. **Injury report:** the two teams side by side.
   - A count line on top, e.g. "4 out · 1 doubtful · 5 questionable · 4 practice only".
   - Status is a word plus a fill shape (● Out, ◕ Doubtful, ◑ Questionable).
   - Practice-only players are collapsed.
   - A reported player who was also hurt in the game is flagged in place.
4. **Hurt during the game:** one lane per team on the Q1–Q4 scale, with a dot at the injury and a line to the return if any. A dot opens its drive. The section is hidden before kickoff.
5. **Weather:**
   - The summary line.
   - A temperature line over the game window, labeled at both ends.
   - The hourly table (sky, °C, wind, gusts, precipitation). A snow column appears only when snowfall is above 0.
   - Temperatures show in °C on the web app, converted from the API's °F (which stays unchanged for the iOS client); wind stays in mph and precipitation and snowfall in inches. The summary line is built on the web from the hours.
   - The Forecast or Observed tag, and "Roof decision pending" when it applies.

### Home scoreboard

- **Week strip:**
  - Week labels with date ranges ("Week 6 · Oct 15 – 19"), taken from the first and last game day of each week in ET.
  - Arrows to move between weeks.
  - On a phone it scrolls sideways with scroll snap.
  - A picker button opens the season and the weeks, with playoff rounds named.
- **Opening week:** from `GET /api/current-week`, the latest week whose first game is final, as in spec Part 2.
- **Games grouped by day.** Each day header says "Odds by DraftKings".
- **Each card has four columns,** in the same order for every game state:
  1. **Score:**
     - Final: "Final", the line score, records and a winner ◂ arrow, with the loser muted.
     - Upcoming: kickoff time and TV network.
     - Live: quarter and clock plus the line score.
  2. **Odds and venue:** stadium, city and network, plus a box:
     - Final: closing spread and total with a word result ("GB covered", "Under · 36").
     - Upcoming or live: current spread and total, what they opened at, and the moneyline.
  3. **Leaders:** game leaders once the game starts, season leaders before, with "Pass / Rush / Rec", player, position, jersey and team.
  4. **Actions:**
     - Final: "Game" and "Box Score".
     - Upcoming: "Preview", which opens Notes.
- **Odds source:** DraftKings via ESPN everywhere (my call; the user can override).
  - Upcoming games use the scoreboard's odds.
  - Finished games use the ESPN game summary's pickcenter, which the scoreboard drops. That's one cached summary per final game.
  - Fetched in parallel with a cap of 4. A failure leaves that card's odds "Not available".
- **Kickoff times** use the viewer's own time zone, with the zone shown, e.g. "9:15 PM BRT" (my call).

### API additions (all additive)

| Endpoint | Change |
|---|---|
| `GET /api/current-week` | New: `{season, week, season_type}` (Part 2 rule). |
| `GET /api/seasons/{year}/calendar` | New: `[{week, label, start_date, end_date}]`. Label e.g. "Week 6", "Wild Card". |
| `Game` (every endpoint that returns it) | New fields:<br>• `home_record`, `away_record`: `{total, home, away}` strings<br>• `linescore`: `{home: [Int], away: [Int]}`<br>• `broadcast`: String<br>• `leaders`: `[{category: pass\|rush\|rec, scope: game\|season, name, position, jersey, team, summary}]`<br>• `odds`: the existing `Odds` shape, or null<br>• `home_color`, `away_color`: `{primary, alternate}`, hex without `#` as ESPN sends it |
| `GET /api/games/{id}/boxscore` | New. `team_stats` are ESPN's team statistics as `[{group, label, home, away}]`. `players` is `[{team, category, labels, athletes: [{name, short_name, jersey, position, stats: [String], epa: Double?}], totals}]`. Built from the cached ESPN summary plus nflverse play-by-play for EPA. |
| `PlayDetail` | New `yards_gained` (Int), `game_seconds_remaining` (Int) and `posteam` (String, offense), from nflverse. The end yard line is `yardline - yards_gained` (both measured from the offense's view, nflverse `yardline_100`). The chart converts it to the absolute field using `posteam`. |

The existing `Odds` and `OddsResult` shapes are reused. The scoreboard and summary caches keep their current freshness rules: final games 30 days, upcoming up to an hour and never past kickoff, live games not cached.

## Decisions from the builder check (my calls)

1. **One time axis for everything.** Big Plays, injury lanes and drive matching all use *elapsed game seconds*.
   - Regulation is 4 × 900 s. OT gets a fifth slot of 600 s, shown only when the game went to OT.
   - nflverse plays: elapsed = 3600 − `game_seconds_remaining` in regulation. In OT, nflverse counts from 600, so elapsed = 3600 + (600 − `game_seconds_remaining`).
   - ESPN injury quarter + clock: elapsed = (q − 1) × 900 + (900 − clock) for Q1–Q4, and 3600 + (600 − clock) in OT.
   - The conversion is one shared helper, `frontend/src/utils/gameClock.ts`, with tests for each case.
2. **Injury → drive match happens in the frontend, with no new API.** An injury belongs to the drive whose plays' elapsed range contains its elapsed time. If several drives match, the injury goes to the one starting last at or before it. With no match, the injury shows in the lane but not as a drive tag. The click-through uses `drive_id`, which plays already carry.
3. **Live games:**
   - The card shows the quarter and clock from ESPN's `status.period` and `status.displayClock`, decoded defensively: missing fields mean the clock isn't shown.
   - The frontend refetches the game, the week list and Notes every **60 s** while any shown game is `in_progress` and the tab is visible (TanStack `refetchInterval`). It stops when no shown game is live.
   - Live leaders use **game** scope.
4. **Leaders: three per game** (Pass, Rush, Rec, either team), taken from the scoreboard's *competition-level* `leaders`. Final and live games carry game values. Scheduled games carry season values. The sample payloads confirm both cases, so no summary call is needed for leaders. Competitor-level leaders are ignored.
5. **New `Game` fields come only from the week scoreboard,** which is already fetched.
   - When ESPN is unavailable, the fields are absent or null.
   - **Closing odds for final games** need the summary, so they're added only by `GET /api/seasons/{y}/weeks/{w}/games` (the home page) and `GET /api/games/{id}` (which already has them). `GET /api/teams/{abbr}/games` returns scoreboard odds only, which is null for final games.
   - Summaries for final games are cached for 30 days, so a week costs about 16 summary calls once.
6. **Box-score EPA matching:**
   - nflverse short name (`C.Lamb`) within the team.
   - Ambiguous or unmatched players get `epa: null`.
   - Defense has no EPA column.
7. **`/api/current-week`** follows the previous spec's Part 2:
   - The latest week whose first game is final.
   - Offseason and preseason: the last week played.
   - `season_type` is 2 for regular season, 3 for playoffs, and weeks use nflverse numbering (19–22).
   - The calendar's labels are "Week N", "Wild Card", "Divisional", "Conference", "Super Bowl".
8. **Base branch:** `feat/game-page-redesign` from `master` (`5dd714e3`), which already contains the Notes tab. The untracked `frontend/src/components/notes/` in the main checkout is the stale pre-#12 draft. The owner should delete it; it's not part of this work.

## Left to the builder

- Component and file layout. Keep the existing folders: `components/stats`, `pbp`, `notes`, `game`, plus a new `components/boxscore`.
- The exact contrast algorithm, within the stated 3:1 rule, and what counts as "too close" between two team colors. A simple RGB distance or ΔE threshold is fine.
- Whether team colors are resolved in the backend or the frontend. The frontend is suggested, because it knows the active theme.
- Loading skeletons and the empty-state wording beyond what's specified.
- How the box score matches athletes to nflverse names, as long as unmatched players get `epa: null`, never 0.
