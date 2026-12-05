# Cancel Anyway (Reddit / Devvit edition)

A daily, shareable browser game about trying to cancel a subscription. You have
60 seconds and 3 lives to clear 5 levels of dark patterns — cookie banners,
auto-renew traps, support-chat guilt trips, exit surveys, and a final offer that
comes at you from two directions at once.

This is a **separate Reddit / Devvit build** of the original game. It runs as a
Devvit Web **Interactive Post**: a splash card in the feed that expands into the
full game, backed by a per-post **daily leaderboard**.

## Play

Open the post in a subreddit that has the app installed and tap **Start run**.
Hold the green button to fill it; when stripes appear, move out of the way (or
lift your finger on touch). Clear all five levels to post a time to today's
leaderboard. A fresh board resets every day at midnight UTC.

## Run locally

```sh
npm install
npm run dev      # devvit playtest — pushes to your playtest subreddit
```

Other commands:

```sh
npm run build      # vite build (client + server)
npm run deploy     # typecheck + lint + devvit upload
npm run launch     # deploy + publish for review
npm run test:unit  # game-engine unit tests
npm run login      # devvit login
```

## How it works

- `src/shared/game.ts` — the deterministic, DOM-free game engine (geometry,
  waves, lives, win/lose). Shared by the client and the unit tests.
- `src/client/game.tsx` — the React game view (pointer + keyboard controls,
  HUD, overlays) driven by the engine.
- `src/client/splash.tsx` — the inline feed card that expands into the game.
- `src/server/routes/api.ts` — `GET /api/init` and `POST /api/submit`, backed
  by a Redis sorted set keyed `ca:board:<postId>:<YYYY-MM-DD>` for the daily
  leaderboard and `ca:best:<postId>:<user>` for personal bests.
- `src/server/core/post.ts` — creates the custom post on install / menu action.

## Leaderboard model

Each day is its own board (`ca:board:<postId>:<day>`). A player's best run of
the day is kept (lowest time; ties broken by fewest hits). The board keeps the
top 10. A player's all-time best for the post is stored separately so the HUD
"Best time" persists across days.

## Credits

Game design and original implementation: the Cancel Anyway project. Fonts are
self-hosted Geist and IBM Plex Mono (licenses in `src/client/fonts/`). Snoo
image from the Devvit React template.