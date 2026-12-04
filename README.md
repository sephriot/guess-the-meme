# Guess the Meme

A browser game: a meme clip starts heavily blurred and sharpens over 10 seconds. Pick the right name from four English answers before it becomes obvious. Twelve rounds, faster correct guesses score more, and your high score is saved locally. You can also play with friends in a named room; solo play never depends on the room server.

The interface is available in English (default), Polish, Spanish, French and Italian.

**Play:** https://sephriot.github.io/guess-the-meme/

## How it plays

- Each round shows a meme clip that starts heavily blurred and sharpens over 10 seconds.
- Choose one of four English answers. A correct guess scores more the faster you pick; a wrong guess or timeout scores zero.
- A run is 12 rounds of 10 seconds. Correct answers in a row build a streak bonus.
- The game keeps a local high score in your browser.

## Docs

- [ROADMAP.md](./ROADMAP.md) — product vision, principles, and what is next.
- [AGENTS.md](./AGENTS.md) — conventions for coding agents.
- [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md) — setup, API key, adding memes, tests, build, deploy, known limits.
- [docs/MULTIPLAYER.md](./docs/MULTIPLAYER.md) — rooms, rules, and the $0 room-server plan.
- [CONTENT.md](./CONTENT.md) — SFW content policy and media rules.

No Giphy media is stored in this repository; clips are fetched from Giphy at play time. “Powered by GIPHY” attribution is shown in the game.

## License

Released under the [MIT License](./LICENSE).
