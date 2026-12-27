# Contributing to Essy Data

Thanks for helping! Keep changes focused and tested.

## Setup

```bash
git clone https://github.com/arnabbagxd/essy.git && cd essy
npm install
npm run dev          # http://localhost:5173 (dashboard) + :3000 (API), SQLite in ./data
```

To try the tracker locally, add a test page with `data-allow-localhost="true"` and enable *Accept events from localhost* in the website settings.

## Checks

```bash
npm run typecheck
npm test                                    # SQLite + PGlite (Postgres in WASM)
TEST_DATABASE_URL=postgres://... npm test   # also against a real PostgreSQL
npm run build
```

## Where things are

```
src/
  tracker/        browser script, and the files for page speed, replay and heatmaps
  server/
    db/           SQLite and Postgres adapters + migrations
    lib/          UA parsing, bot detection, channel classification, timezone and currency math
    services/     ingestion, stats, payments and attribution, costs, Site Health, alerts, scheduler
    providers/    payment provider adapters (Stripe, Paddle, Polar, ...)
    routes/       dashboard API, public REST API v1, MCP server, webhooks
  runtime/        the Node.js entry point
  dashboard/      React + Tailwind dashboard
  shared/         code that the server and the dashboard both use
packages/         SDKs for Swift, Android and React Native, and the command-line tool
```

## Ground rules

- **No Node built-ins in shared code.** Code under `src/server` uses Web APIs (`fetch`, `crypto.subtle`). What needs Node lives in `src/runtime/` and the database adapters `src/server/db/sqlite-node.ts` and `postgres.ts`, and reaches shared code through the `Runtime` object (e.g. `postPublic`, `smtpConnect`).
- **Portable SQL.** Queries run on SQLite and PostgreSQL. Use `?` placeholders, `COALESCE` (not `IFNULL`), `CASE` (not `MAX(a,b)`), `ON CONFLICT … DO UPDATE`, and no dialect-specific functions. Tests run every query on both engines.
- **Migrations are append-only.** Add a new entry to `src/server/db/migrations.ts`; never edit a shipped one.
- **Tracker size matters.** Keep `src/tracker/script.ts` dependency-free and small.

## Adding a payment provider

One file in `src/server/providers/` implementing `PaymentProvider`, registered in `providers/index.ts`, with tests in `tests/providers/` and a guide in `docs/revenue/`. See [docs/revenue/custom-provider.md](docs/revenue/custom-provider.md).

## Commits & PRs

Small, focused PRs with a clear description. Include tests for behaviour changes and update the docs when user-facing behaviour changes.

## Versions

`version` in `package.json` and `VERSION` in `src/server/context.ts` have to match; a test checks it. Nothing is published
to npm, Maven Central or a Docker registry yet: people build Essy Data and its packages from this repository.

## Licence of your changes

By sending a change, you agree that it's shared under the licence of the part you change: AGPL-3.0-or-later for the app,
MIT for `src/tracker` and `packages`.
