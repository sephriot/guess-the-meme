# Multiplayer plan

This is a product and technical plan only. The current single-player game stays as it is until we choose to implement this. No tickets are opened yet.

The goal is a shared session: players join with a short room code or a link, everyone sees the same clip sharpening in sync, each person answers once under the same time limit, and the end screen compares scores. Faster correct answers still score more. The first correct answer in a round is celebrated as the fastest, but everyone keeps their own points for the final ranking.

## Recommendation

**Primary: a Cloudflare Worker with one Durable Object per room, connected by WebSockets.**

The front end can stay a static site. A small API Worker routes each room code to a Durable Object that is the referee: it holds lobby state, the shared meme list, official clocks, answers, and scores. Clients send actions and render snapshots. This fits the existing game engine, which already accepts an injected clock and does not touch the DOM.

Why this over the alternatives (as of late 2026):

| Option | Cost and limits | Latency | Fit |
|---|---|---|---|
| **Cloudflare Durable Objects** (primary) | Workers Free includes Durable Objects with a SQLite backend: 100,000 Durable Object requests per day and 13,000 GB-s of duration per day (reset 00:00 UTC). Incoming WebSocket messages count as requests at a 20:1 ratio; outgoing messages are free. Use the WebSocket Hibernation API so idle lobbies are not billed for duration. Workers Paid is $5 per month and includes 1 million Durable Object requests and 400,000 GB-s, then $0.15 per million requests and $12.50 per million GB-s. | Low, single-region object per room. | Authoritative server, no “host left” hole, honest timestamps, simple room model. |
| **Supabase Realtime** (fallback) | Free: 200 concurrent connections and 2 million messages per month, then a hard stop. Pro starts at a paid org plan with 500 connections and 5 million messages, then about $10 per 1,000 extra peak connections and $2.50 per million extra messages. | Low broadcast. | Easy channels and presence, and the front end can stay static. There is no long-lived room process, so fair timing either trusts a client host or needs an extra always-on server. Use this if a Cloudflare account is not available. |
| Peer-to-peer WebRTC (for example Trystero or PeerJS) | No room server. Public relays can do signaling. About 10–15% of networks need a TURN relay, which is a separate service and cost. | Fine when the direct path works. | The site can stay fully static, but a player-host is the referee: they can cheat, and if they leave the room dies unless you rebuild leadership. Not reliable enough as the main path. |
| Liveblocks | Free is capped (and branding plus non-commercial limits apply). Pro starts at $30 per month. | Low. | Built for document collaboration, not a game referee. Poor fit. |
| PartyKit as a hosted product | The hosted PartyKit platform shut down in October 2026. The open-source room helper now deploys as a Worker plus Durable Objects on your own Cloudflare account. | Same as Durable Objects. | Useful later as a library on the primary stack, not a separate host. |

For early playtests, the Cloudflare Free plan is enough: a handful of rooms with a few players and a dozen rounds uses a small fraction of the daily request budget. Upgrade to Workers Paid ($5 per month) only if daily limits start to fail.

## Player flow

1. **Create or join.** From the start screen, create a room (the game issues a short code and a link) or enter a code. Each player picks a display name.
2. **Lobby.** Everyone sees who is in the room and a ready state. The creator starts the run when at least two players are ready. A small cap (suggested: eight) keeps the board readable on one screen.
3. **Load wait.** Before each round, clients prefetch the clip. The room waits until every connected player reports ready, or a short timeout expires (that player sees the usual clip-unavailable path and can still score zero and continue).
4. **Round.** The server starts the official clock. Every client shows the same four answers and the same clip, with blur driven by server time so the picture sharpens in sync. Each player may answer once. After time runs out or everyone has answered, the clip is sharp, the overlay shows the answer, points, and who was first, then the next round begins automatically.
5. **Results and rematch.** The end screen ranks players by total score (ties broken as below). The creator can start the same group again with a new meme set. Anyone can leave for the solo game.

## Architecture

- **Authority.** The Durable Object is the only source of truth for membership, the meme list, option order, clocks, answers, and scores. Clients do not decide when a round starts or what a guess is worth.
- **Shared seed.** When the run starts, the server picks a seed and twelve unique memes, and precomputes options with the existing distractor logic. It sends that plan to every client so they can prefetch clips. The same seed plus the existing generator must be reproducible in tests.
- **Time.** The server records `roundStartedAt` in its clock. Clients request a time offset on join and on reconnect (client now versus server now). Blur and the countdown use `serverNow - roundStartedAt`, not a local `Date.now()` inside the engine. The engine already accepts an injected `nowMs`.
- **Answers.** The client sends only the chosen option id. The server stamps the receive time, ignores a second guess, and scores with the current formula. Do not trust a client-reported elapsed time.
- **Tie-breaks.** For “first correct” in a round: earlier server receive time wins; if those match, the player who joined the room earlier wins. For final rank: higher total, then more correct answers, then earlier join.
- **Media.** Clips still stream from Giphy by stored id. The room server never fetches or stores media.

## Hosting and requirements

- Keep the current static front-end host for the game UI.
- Add a Cloudflare account and a Worker project (API + Durable Object). A custom domain for the API is optional; in development the Worker runs locally.
- Secrets: none required for play if clips keep using direct media URLs. Do not put a Giphy key in the Worker unless a fallback is still needed.
- Accounts: no player login in the first multiplayer version. The room code is the capability; names are chosen in the lobby and are not unique accounts.
- Cost estimate: $0 on the Workers Free plan for casual rooms; budget $5 per month if you outgrow the daily free limits.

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
| Server → client | `error` | Unknown room, full room, run already started, and similar |

The server may also send a compact `state` snapshot after any change so a reconnecting client can catch up without replaying history.

## Edge cases

- **Late join.** Allowed in the lobby. After the run has started, reject or offer spectator mode (no answers). Do not insert a mid-run player into scoring without a clear product decision (see open questions).
- **Disconnect and reconnect.** Give each player a short-lived resume token at `welcome`. On reconnect, restore their seat, remaining time, and whether they already answered. If they are gone longer than one round, mark them disconnected and continue; they may rejoin as a spectator for the rest of the run.
- **Creator leaves.** The Durable Object keeps the room. Pass the “can start / rematch” role to the next connected member. An empty room expires after a short idle period.
- **Slow or failed clips.** Wait for all `clip-ready` signals, with a timeout of a few seconds. A failed load does not block the others. That player can still answer from memory of the name options, or skip for zero, matching solo behaviour.
- **Cheating.** The server owns time and scoring. Hide other players’ choices until reveal. Rate-limit joins and answers. Room codes should be unguessable enough for casual play (short, but not three characters). This is not a tournament-grade anti-cheat.

## Changes in the existing code

Do not alter solo behaviour. Multiplayer should wrap the current engine rather than fork it.

- **Engine.** Reuse selection, distractors, and scoring. Drive `tick` with server-aligned `nowMs`. Add a thin “remote run” adapter that applies official reveal and scores from the server instead of deciding them locally.
- **UI.** New screens: create/join, lobby, and a results table for several players. The round screen stays one-viewport: the overlay can name the fastest player; a small roster can sit in the existing chrome without adding a scrollbar.
- **Config and data.** Same twelve-round, ten-second rules and the same meme file. No media in the repo.
- **Build.** The static app gains a WebSocket client and a room-code UI. A new Worker package lives beside it, not inside the current solo bundle.

## Phased work

1. **Spike.** One Worker, one Durable Object, two browsers: create, join, lobby presence, reconnect with a token.
2. **Shared run.** Server-built meme plan, load-wait, official `round-start`, blur and timer from server time, answers stamped on receipt.
3. **Scoring and close.** Reveal overlay, first-correct highlight, results ranking, rematch, creator hand-off, idle expiry.
4. **Hardening.** Late-join policy, clip timeouts, rate limits, a small cap on room size, and a playtest pass for layout on a phone.
5. **Launch polish.** Clear error copy, expired-code handling, and a short “how to invite” line on the start screen.

## Open questions

- May every player score in a round (recommended, same formula as solo), or does only the first correct answer get points?
- Are late joiners spectators, or is join closed once the run starts?
- What is the room size cap, and are public/discoverable rooms needed, or are private codes enough?
- Should display names be checked for slurs, and is any sign-in wanted later?
- If two groups share a meme file, do we hide recently played clips across rematches in the same room?

Pricing and limits cited above should be rechecked against the official Cloudflare and Supabase documentation at implementation time; they change.
