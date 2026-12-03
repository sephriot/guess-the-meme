# Multiplayer plan

This is a product and technical plan only. The current single-player game stays as it is until we choose to implement this. No tickets are opened yet.

**Hard constraint: $0, forever.** Everything must run on free plans only. There is no paid upgrade path, not even a few dollars a month. If a limit is reached, multiplayer slows or pauses until the free quota resets; it must never open a bill. Solo play always remains available.

The goal is a shared session: players join with a short room code or a link, everyone sees the same clip sharpening in sync, each person answers once under the same time limit, and the end screen compares scores. Faster correct answers still score more. The first correct answer in a round is celebrated as the fastest, but everyone keeps their own points for the final ranking.

## Recommendation

**Primary: a Cloudflare Worker with one SQLite-backed Durable Object per room, connected by WebSockets, on the Workers Free plan only.**

Official Workers documentation (late 2026) states that Durable Objects are available on the Workers Free plan when they use the SQLite storage backend, and that you can start building without a credit card. The front end can stay a static site. A small API Worker routes each room code to a Durable Object that is the referee: lobby state, the shared meme list, official clocks, answers, and scores. Clients send actions and render snapshots. This fits the existing game engine, which already accepts an injected clock and does not touch the DOM.

On the Free plan, going over any one of the daily Durable Object limits causes further operations of that type to **fail with an error** until 00:00 UTC. Usage is not billed, and we will not switch the account to a paid Workers plan.

Why this over the other $0 options:

| Option | Free-plan facts | Fit |
|---|---|---|
| **Cloudflare Durable Objects** (primary) | Workers Free, SQLite backend only. Daily limits (reset 00:00 UTC): 100,000 Durable Object requests and 13,000 GB-s of duration; 5 million SQL row reads, 100,000 row writes, 5 GB stored. Incoming WebSocket messages count as requests at a 20:1 ratio; outgoing messages are free. The WebSocket Hibernation API keeps clients connected while an idle object sleeps and does not consume duration. Workers themselves include 100,000 requests per day; a WebSocket upgrade is one request, and messages routed through the Worker are not extra Worker requests. | Authoritative server, honest timestamps, the room survives if a player leaves. Best $0 design for a fair, synchronized game. |
| **Supabase Realtime** (fallback) | Free: 200 concurrent connections and 2 million messages per month, then a stop, not a bill. A free project can be paused after inactivity, so a rarely used room service may go to sleep until someone wakes the project. There is no long-lived room process, so fair timing either trusts a client host or needs another always-on free server. | Use only if a Cloudflare account cannot be created. Worse for “leave it running.” |
| Peer-to-peer WebRTC (for example Trystero) | Signaling can use public relays at no cost, so the site can stay fully static. About 10–15% of networks need a TURN relay; a paid TURN service is out of scope, and unpaid public relays are unreliable. A player-host is the referee: they can cheat, and if they leave the room can stall. | Last resort if even the Workers Free plan is unavailable. Not the main path. |
| Other hosted room products | A former hosted rooms platform shut down in 2026; its open-source helper now deploys as a Worker plus Durable Objects on your own free Cloudflare account. Collaboration services with paid entry plans are out of scope. | Not a separate host. |

## Capacity on the free plan

Duration is measured in GB-s and, per official pricing notes, assumes the object’s allocated 128 MB. That makes the 13,000 GB-s daily cap about **104,000 seconds** of wall-clock time across objects that are not eligible for hibernation.

A typical four-player run (short lobby, twelve rounds, one answer each) should send on the order of 100 incoming client messages plus four connection upgrades and a handful of timer alarms: roughly **20–30 request units** after the 20:1 message ratio. That request budget alone would allow a few thousand such games per day.

Duration is the tighter budget if objects stay awake. **Hibernation is therefore required**, including in the lobby and between rounds. With hibernation, an object should only consume duration while it handles a message or a timer, on the order of a minute or less per four-player run. That supports on the order of **about a thousand complete four-player games per day**, or a few dozen rooms at once, with room to spare. Without hibernation, a four-minute always-awake room would use about 240 seconds, and the same daily cap would fall to a few hundred games, so that design is not acceptable.

These figures are planning estimates, not a guarantee. Recheck official limits at implementation time, and ship the guardrails below from day one.

## Guardrails (keep it at $0)

- Use only the Workers Free plan and SQLite-backed Durable Objects. Do not enable a paid Workers plan, attach usage-based billing, or add a spending “upgrade when full” path.
- Cap a room at **eight** players and cap **how many rooms can be live at once** (a starting number to tune in a playtest: on the order of twenty).
- Send as few messages as possible: no chatty heartbeats; use hibernation auto-responses for keep-alives; one official timer (Durable Object alarm) per round, not a tick every frame.
- Track daily request and duration use in the Worker. When a limit is close or a Durable Object call fails with a quota error, **refuse new rooms and new joins**. Show a clear English message such as “Multiplayer is busy right now. Try again later, or play solo.” Existing rooms should be allowed to finish if the platform still accepts their messages.
- Solo play never depends on the Worker. If multiplayer is down for the rest of the UTC day, the single-player game is unchanged.
- Expire empty rooms quickly so they stop consuming storage writes and later duration.

## Player flow

1. **Create or join.** From the start screen, create a room (the game issues a short code and a link) or enter a code. Each player picks a display name. If the free quota is exhausted, this step offers solo play instead of failing silently.
2. **Lobby.** Everyone sees who is in the room and a ready state. The creator starts the run when at least two players are ready. The eight-player cap keeps the board readable on one screen.
3. **Load wait.** Before each round, clients prefetch the clip. The room waits until every connected player reports ready, or a short timeout expires (that player sees the usual clip-unavailable path and can still score zero and continue).
4. **Round.** The server starts the official clock. Every client shows the same four answers and the same clip, with blur driven by server time so the picture sharpens in sync. Each player may answer once. After time runs out or everyone has answered, the clip is sharp, the overlay shows the answer, points, and who was first, then the next round begins automatically.
5. **Results and rematch.** The end screen ranks players by total score (ties broken as below). The creator can start the same group again with a new meme set, unless the daily free quota is already exhausted. Anyone can leave for the solo game.

## Architecture

- **Authority.** The Durable Object is the only source of truth for membership, the meme list, option order, clocks, answers, and scores. Clients do not decide when a round starts or what a guess is worth.
- **Shared seed.** When the run starts, the server picks a seed and twelve unique memes, and precomputes options with the existing distractor logic. It sends that plan to every client so they can prefetch clips. The same seed plus the existing generator must be reproducible in tests.
- **Time.** The server records `roundStartedAt` in its clock. Clients request a time offset on join and on reconnect (client now versus server now). Blur and the countdown use `serverNow - roundStartedAt`, not a local `Date.now()` inside the engine. The engine already accepts an injected `nowMs`.
- **Answers.** The client sends only the chosen option id. The server stamps the receive time, ignores a second guess, and scores with the current formula. Do not trust a client-reported elapsed time.
- **Tie-breaks.** For “first correct” in a round: earlier server receive time wins; if those match, the player who joined the room earlier wins. For final rank: higher total, then more correct answers, then earlier join.
- **Media.** Clips still stream from Giphy by stored id. The room server never fetches or stores media.

## Hosting and requirements

- Keep the current static front-end host for the game UI (it is already free).
- Add a free Cloudflare account and a Worker project (API + SQLite-backed Durable Object) on the Workers Free plan, with no payment method required for that plan. A custom domain is optional and only if it stays free; local development uses the local Worker.
- Secrets: none required for play if clips keep using direct media URLs. Do not put a Giphy key in the Worker unless a fallback is still needed.
- Accounts: no player login in the first multiplayer version. The room code is the capability; names are chosen in the lobby and are not unique accounts.
- Cost: **$0**. There is no monthly budget and no fallback paid plan.

## Protocol sketch

Transport is a single WebSocket per player to `/room/:code`. Payloads are small JSON messages.

| Direction | Type | Role |
|---|---|---|
| Client → server | `hello` | Display name, optional resume token |
| Client → server | `ready` / `unready` | Lobby |
| Client → server | `start-run` | Creator starts when the lobby allows it |
| Client → server | `clip-ready` / `clip-failed` | Per-round media state |
| Client → server | `answer` | `{ optionId }` only |
| Client → server | `leave` | Explicit exit |
| Server → client | `welcome` | Player id, resume token, snapshot, server time |
| Server → client | `lobby` | Members, ready flags, who can start |
| Server → client | `run-plan` | Seed, meme ids, options for all rounds (for prefetch) |
| Server → client | `round-wait` | Who is still loading |
| Server → client | `round-start` | Round index, `roundStartedAt` |
| Server → client | `round-reveal` | Correct id, each player’s result, first-correct id, scores |
| Server → client | `run-end` | Final ranking |
| Server → client | `error` | Unknown room, full room, run already started, **quota exhausted** (“try later, or play solo”), and similar |

The server may also send a compact `state` snapshot after any change so a reconnecting client can catch up without replaying history.

## Edge cases

- **Late join.** Allowed in the lobby. After the run has started, reject or offer spectator mode (no answers). Do not insert a mid-run player into scoring without a clear product decision (see open questions).
- **Disconnect and reconnect.** Give each player a short-lived resume token at `welcome`. On reconnect, restore their seat, remaining time, and whether they already answered. If they are gone longer than one round, mark them disconnected and continue; they may rejoin as a spectator for the rest of the run.
- **Creator leaves.** The Durable Object keeps the room. Pass the “can start / rematch” role to the next connected member. An empty room expires after a short idle period.
- **Slow or failed clips.** Wait for all `clip-ready` signals, with a timeout of a few seconds. A failed load does not block the others. That player can still answer from memory of the name options, or skip for zero, matching solo behaviour.
- **Free-plan quota.** New rooms and joins are refused with a solo fallback. In-progress rooms try to finish. After 00:00 UTC the quota resets and create/join works again.
- **Cheating.** The server owns time and scoring. Hide other players’ choices until reveal. Rate-limit joins and answers. Room codes should be unguessable enough for casual play (short, but not three characters). This is not a tournament-grade anti-cheat.

## Changes in the existing code

Do not alter solo behaviour. Multiplayer should wrap the current engine rather than fork it.

- **Engine.** Reuse selection, distractors, and scoring. Drive `tick` with server-aligned `nowMs`. Add a thin “remote run” adapter that applies official reveal and scores from the server instead of deciding them locally.
- **UI.** New screens: create/join, lobby, and a results table for several players. The round screen stays one-viewport: the overlay can name the fastest player; a small roster can sit in the existing chrome without adding a scrollbar. Create/join must include the “busy, play solo” state.
- **Config and data.** Same twelve-round, ten-second rules and the same meme file. No media in the repo.
- **Build.** The static app gains a WebSocket client and a room-code UI. A new Worker package lives beside it, not inside the current solo bundle.

## Phased work

1. **Spike.** One Worker, one Durable Object, two browsers: create, join, lobby presence, reconnect with a token, and confirm hibernation is in use.
2. **Shared run.** Server-built meme plan, load-wait, official `round-start`, blur and timer from server time, answers stamped on receipt.
3. **Scoring and close.** Reveal overlay, first-correct highlight, results ranking, rematch, creator hand-off, idle expiry.
4. **Hardening.** Late-join policy, clip timeouts, rate limits, room and concurrency caps, quota tracking, and the busy/solo fallback. Playtest the layout on a phone.
5. **Launch polish.** Clear error copy, expired-code handling, and a short “how to invite” line on the start screen.

## Open questions

- May every player score in a round (recommended, same formula as solo), or does only the first correct answer get points?
- Are late joiners spectators, or is join closed once the run starts?
- Are private codes enough, or are public/discoverable rooms needed (they would also consume more of the daily free cap)?
- Should display names be checked for slurs, and is any sign-in wanted later?
- If two groups share a meme file, do we hide recently played clips across rematches in the same room?

Free-plan limits cited above should be rechecked against the official Cloudflare (and, if used, Supabase) documentation at implementation time; they change.
