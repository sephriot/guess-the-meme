# Multiplayer plan

This is a product and technical plan only. The current single-player game stays as it is until we choose to implement this.

**Hard constraint: $0, forever.** Everything must run on free plans only. There is no paid upgrade path, not even a few dollars a month. If a limit is reached, multiplayer slows or pauses until the free quota resets; it must never open a bill. Solo play always remains available.

The goal is a shared session: players gather in a room, everyone sees the same clip sharpening in sync, each person answers once under the same time limit, and a live table shows who is ahead after every question. Faster correct answers still score more, and every correct answer scores. Rounds stay in lockstep, so nobody can pull ahead to a later question.

## Decided rules

These product rules are settled and should be treated as requirements:

- **Scoring.** Every player who answers correctly earns points with the same speed-based formula as solo play. A miss or a timeout scores nothing. The fastest correct answer in a round can still be highlighted, but it is not the only score.
- **Live leaderboard.** After every question the room sees a table of cumulative totals, so everyone knows who is on top. The same ranking appears as the final results at the end of the run.
- **Rooms.** A room is created first. The server issues a short, collision-resistant room id (the join code and the link). The creator may also set a **room name**; that name is only a label and is not unique. Join is always by id or link.
- **Nicknames.** Each player chooses a display name when they join. These are not accounts and need not be unique.
- **Capacity.** A room holds at most **eight seated players**. The run needs at least **two** seated players.
- **Ready and start.** Every seated player must confirm ready. The run starts for everyone at the moment the last seated player becomes ready. There is no separate “start” action. If someone unreadies before that moment, the room keeps waiting. A lone player can be ready and wait for a second person.
- **Lockstep rounds.** Everyone plays the same question at the same time. The next round starts for everyone only after every seated player has answered or the round timer has run out. Nobody may move on early.
- **Identical memes.** The server picks one meme list and one option order for the run. Every client uses that plan, so the clips and the four names are the same for everyone.
- **Late join.** After the run has started, new arrivals may only spectate: they see the same clips and the leaderboard, but they cannot answer, ready-up, or affect lockstep. Join in the lobby (before the run) still takes a seat if one is free.

## Recommendation

**Primary: a Cloudflare Worker with one SQLite-backed Durable Object per room, connected by WebSockets, on the Workers Free plan only.**

Official Workers documentation (late 2026) states that Durable Objects are available on the Workers Free plan when they use the SQLite storage backend, and that you can start building without a credit card. The front end can stay a static site. A small API Worker routes each room id to a Durable Object that is the referee: lobby state, the shared meme list, official clocks, answers, and scores. Clients send actions and render snapshots. This fits the existing game engine, which already accepts an injected clock and does not touch the DOM.

The Worker is reached at a hostname on the account’s existing `workers.dev` subdomain. A custom domain is optional and only if it stays free.

On the Free plan, going over any one of the daily Durable Object limits causes further operations of that type to **fail with an error** until 00:00 UTC. Usage is not billed, and we will not switch the account to a paid Workers plan.

Why this over the other $0 options:

| Option | Free-plan facts | Fit |
|---|---|---|
| **Cloudflare Durable Objects** (primary) | Workers Free, SQLite backend only. Daily limits (reset 00:00 UTC): 100,000 Durable Object requests and 13,000 GB-s of duration; 5 million SQL row reads, 100,000 row writes, 5 GB stored. Incoming WebSocket messages count as requests at a 20:1 ratio; outgoing messages are free. The WebSocket Hibernation API keeps clients connected while an idle object sleeps and does not consume duration. Workers themselves include 100,000 requests per day; a WebSocket upgrade is one request, and messages routed through the Worker are not extra Worker requests. | Authoritative server, honest timestamps, the room survives if a player leaves. Best $0 design for a fair, synchronized game. |
| **Supabase Realtime** (fallback) | Free: 200 concurrent connections and 2 million messages per month, then a stop, not a bill. A free project can be paused after inactivity, so a rarely used room service may go to sleep until someone wakes the project. There is no long-lived room process, so fair timing either trusts a client host or needs another always-on free server. | Use only if a Cloudflare account cannot be used. Worse for “leave it running.” |
| Peer-to-peer WebRTC (for example Trystero) | Signaling can use public relays at no cost, so the site can stay fully static. About 10–15% of networks need a TURN relay; a paid TURN service is out of scope, and unpaid public relays are unreliable. A player-host is the referee: they can cheat, and if they leave the room can stall. | Last resort if even the Workers Free plan is unavailable. Not the main path. |
| Other hosted room products | A former hosted rooms platform shut down in 2026; its open-source helper now deploys as a Worker plus Durable Objects on your own free Cloudflare account. Collaboration services with paid entry plans are out of scope. | Not a separate host. |

## Capacity on the free plan

Duration is measured in GB-s and, per official pricing notes, assumes the object’s allocated 128 MB. That makes the 13,000 GB-s daily cap about **104,000 seconds** of wall-clock time across objects that are not eligible for hibernation.

A typical four-player run (short lobby, twelve rounds, one answer each) should send on the order of 100 incoming client messages plus four connection upgrades and a handful of timer alarms: roughly **20–30 request units** after the 20:1 message ratio. That request budget alone would allow a few thousand such games per day.

Duration is the tighter budget if objects stay awake. **Hibernation is therefore required**, including in the lobby and between rounds. With hibernation, an object should only consume duration while it handles a message or a timer, on the order of a minute or less per four-player run. That supports on the order of **about a thousand complete four-player games per day**, or a few dozen rooms at once, with room to spare. Without hibernation, a four-minute always-awake room would use about 240 seconds, and the same daily cap would fall to a few hundred games, so that design is not acceptable.

These figures are planning estimates, not a guarantee. Recheck official limits at implementation time, and ship the guardrails below from day one.

## Guardrails (keep it at $0)

- Use only the Workers Free plan and SQLite-backed Durable Objects. Do not enable a paid Workers plan, attach usage-based billing, or add a spending “upgrade when full” path.
- Cap a room at **eight** seated players, cap spectators (a starting number to tune: eight), and cap **how many rooms can be live at once** (a starting number to tune in a playtest: on the order of twenty).
- Send as few messages as possible: no chatty heartbeats; use hibernation auto-responses for keep-alives; one official timer (Durable Object alarm) per round, not a tick every frame.
- Track daily request and duration use in the Worker. When a limit is close or a Durable Object call fails with a quota error, **refuse new rooms and new joins**. Show a clear English message such as “Multiplayer is busy right now. Try again later, or play solo.” Existing rooms should be allowed to finish if the platform still accepts their messages.
- Solo play never depends on the Worker. If multiplayer is down for the rest of the UTC day, the single-player game is unchanged.
- Expire empty rooms quickly so they stop consuming storage writes and later duration.

## Player flow

1. **Create or join.** From the start screen, create a room (the game issues a short id and a link; the creator may type an optional room name) or enter a room id. Each player picks a nickname. If the free quota is exhausted, this step offers solo play instead of failing silently. A ninth seated join is rejected while the lobby is open.
2. **Lobby.** Everyone sees the room name (if any), the room id, who is in the room, and each player’s ready state. There is no start button. When at least two seated players are present and every seated player is ready, the run starts immediately for all of them.
3. **Load wait.** Before each round, clients prefetch the official clip for that round. The room waits until every connected seated player reports ready, or a short timeout expires (that player sees the usual clip-unavailable path and can still score zero and continue). Spectators wait with the room but are not required to report.
4. **Round.** The server starts the official clock. Every client, including spectators, shows the same four answers and the same clip, with blur driven by server time so the picture sharpens in sync. Each seated player may answer once. After every seated player has answered, or the timer runs out, the round ends for everyone together. The clip is sharp; the overlay shows the answer, points earned, who was first, and the **updated cumulative leaderboard**. After the usual short pause, the next round begins for everyone.
5. **Results and rematch.** The end screen shows the final leaderboard (ties broken as below). The room returns to a lobby-like rematch state: seated players ready up again, and a new run with a new meme set starts when the last of at least two ready seated players confirms, unless the daily free quota is already exhausted. Anyone can leave for the solo game. Spectators stay spectators for a rematch unless a later decision opens seats.

## Architecture

- **Authority.** The Durable Object is the only source of truth for membership, roles (seated or spectator), the room name, the meme list, option order, clocks, answers, and scores. Clients do not decide when a round starts or what a guess is worth.
- **Shared seed.** When the run starts, the server picks a seed and twelve unique memes, and precomputes options with the existing distractor logic. It sends that plan to every client so they can prefetch clips. The same seed plus the existing generator must be reproducible in tests. Clients must not pick their own memes or reshuffle options.
- **Time.** The server records `roundStartedAt` in its clock. Clients request a time offset on join and on reconnect (client now versus server now). Blur and the countdown use `serverNow - roundStartedAt`, not a local `Date.now()` inside the engine. The engine already accepts an injected `nowMs`.
- **Answers.** The client sends only the chosen option id. The server stamps the receive time, ignores a second guess, ignores answers from spectators, and scores with the current formula. Do not trust a client-reported elapsed time. A disconnected seated player does not block the round past the official timer.
- **Tie-breaks.** For “first correct” in a round: earlier server receive time wins; if those match, the player who joined the room earlier wins. For the live and final leaderboard: higher total, then more correct answers, then earlier join.
- **Media.** Clips still stream from Giphy by stored id. The room server never fetches or stores media.

## Hosting and requirements

- Keep the current static front-end host for the game UI (it is already free).
- Add a Worker project (API + SQLite-backed Durable Object) on the Workers Free plan. The account already has a `workers.dev` subdomain; deploy there. Local development uses the local Worker.
- Secrets for deploy belong in the host’s CI, not in the repository. None are required for play if clips keep using direct media URLs. Do not put a Giphy key in the Worker unless a fallback is still needed.
- Accounts: no player login in the first multiplayer version. The room id is the capability; nicknames and the room name are labels only.
- Cost: **$0**. There is no monthly budget and no fallback paid plan.

## Protocol sketch

Transport is a single WebSocket per player to `/room/:id`. Creating a room can be a small HTTP POST that returns the id (and echoes the optional room name) before the client opens the socket. Payloads are small JSON messages.

| Direction | Type | Role |
|---|---|---|
| Client → server | `hello` | Nickname, optional resume token, optional spectator preference |
| Client → server | `set-room-name` | Creator (or current room host) updates the display name |
| Client → server | `ready` / `unready` | Lobby or rematch; seated players only; ignored after a run has started |
| Client → server | `clip-ready` / `clip-failed` | Per-round media state, seated players |
| Client → server | `answer` | `{ optionId }` only; seated players; once per round |
| Client → server | `leave` | Explicit exit |
| Server → client | `welcome` | Player id, role (seated or spectator), resume token, snapshot, server time |
| Server → client | `lobby` | Room id, room name, members, ready flags, seated and spectator lists |
| Server → client | `run-plan` | Seed, meme ids, options for all rounds (for prefetch). Identical for every client |
| Server → client | `round-wait` | Who is still loading |
| Server → client | `round-start` | Round index, `roundStartedAt` |
| Server → client | `round-reveal` | Correct id, each seated player’s result, first-correct id, **cumulative leaderboard** |
| Server → client | `run-end` | Final leaderboard, rematch lobby snapshot |
| Server → client | `error` | Unknown room, full room, already seated, **quota exhausted** (“try later, or play solo”), and similar |

There is no client `start-run` message. The server starts the run when the last required ready arrives.

The server may also send a compact `state` snapshot after any change so a reconnecting client can catch up without replaying history.

## Edge cases

- **Late join.** Allowed as a seated player only while the lobby (or rematch lobby) is open and a seat is free. After the run has started, accept the connection as a **spectator** or, if the spectator cap is reached, reject it. Do not insert a mid-run arrival into scoring.
- **Disconnect and reconnect.** Give each player a short-lived resume token at `welcome`. On reconnect, restore their seat or spectator role, remaining time, and whether they already answered. If a seated player is gone longer than one round, mark them disconnected and continue; they may rejoin as a spectator for the rest of the run. Lockstep waits only for currently connected seated players, or for the timer — a dropped connection must not stall the room past the time limit.
- **Room host leaves.** The Durable Object keeps the room. Pass the “can edit the room name” role to the next connected seated member. An empty room expires after a short idle period.
- **Slow or failed clips.** Wait for all seated `clip-ready` signals, with a timeout of a few seconds. A failed load does not block the others. That player can still answer from memory of the name options, or skip for zero, matching solo behaviour.
- **Free-plan quota.** New rooms and joins are refused with a solo fallback. In-progress rooms try to finish. After 00:00 UTC the quota resets and create/join works again.
- **Cheating.** The server owns time and scoring. Hide other players’ choices until reveal. Rate-limit joins and answers. Room ids should be unguessable enough for casual play (short, but not three characters). This is not a tournament-grade anti-cheat.

## Changes in the existing code

Do not alter solo behaviour. Multiplayer should wrap the current engine rather than fork it.

- **Engine.** Reuse selection, distractors, and scoring. Drive `tick` with server-aligned `nowMs`. Add a thin “remote run” adapter that applies official reveal, scores, and leaderboard snapshots from the server instead of deciding them locally.
- **UI.** New screens: create/join (nickname, optional room name, room id), lobby (ready states, no start button), a compact live leaderboard, and a final results table. The round screen stays one-viewport: the overlay can name the fastest player and show the updated table without adding a scrollbar. Create/join must include the “busy, play solo” state. Spectator views hide the answer controls or make them inert.
- **Config and data.** Same twelve-round, ten-second rules and the same meme file. No media in the repo.
- **Build.** The static app gains a WebSocket client and a room-code UI. A new Worker package lives beside it, not inside the current solo bundle.

## Phased work

1. **Worker foundations.** Package, local Durable Object, protocol types, tests, and a free-plan deploy to the existing `workers.dev` subdomain.
2. **Rooms and lobby.** Short ids, optional room name, nicknames, eight-player cap, ready states, auto-start when the last player is ready, reconnect with a token, and the lobby UI.
3. **Shared lockstep run.** Server-built meme plan, load-wait, official `round-start`, blur and timer from server time, answers stamped on receipt, next round only after everyone has answered or time is up.
4. **Scoring and results.** Everyone who is correct scores, live leaderboard after each question, final table, rematch through the same all-ready rule.
5. **Hardening and polish.** Spectators, disconnect and clip timeouts, rate limits, room and concurrency caps, quota tracking, the busy/solo fallback, and a one-viewport playtest on a phone.

## Open questions

The scoring, late-join, room-size, ready, lockstep, and room-name questions are settled in “Decided rules” above.

Still open, and not required for the first multiplayer version:

- Should display names or room names be checked for slurs? (No sign-in in this version.)
- If the same room rematches, should recently played clips be hidden from the next set?

A public or discoverable room list is **out of scope** for the first version: it would use more of the daily free cap, and join-by-id (plus an optional room name on the lobby screen) is enough.

Free-plan limits cited above should be rechecked against the official Cloudflare (and, if used, Supabase) documentation at implementation time; they change.
