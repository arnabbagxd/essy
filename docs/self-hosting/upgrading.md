# Upgrading, backups & data

## Upgrading

| How you run it | Command |
|---|---|
| Docker | `git pull && docker compose up -d --build` |
| Node.js | `git pull && npm install && npm run build`, then restart Essy |

Make a [backup](#backups) first.

Database migrations run automatically when the new version starts. They are safe to run concurrently (on PostgreSQL, instances that start at the same moment take turns: each migration runs in a transaction under an advisory lock, and applies once), and almost all of them only add tables, columns or indexes.

## Backups

| Database | Backup |
|---|---|
| SQLite | With Docker: `docker compose stop`, then `docker compose cp essy:/data ./essy-backup`, then `docker compose start`. With Node.js: `sqlite3 data/essy.db ".backup backup.db"`, also while Essy runs. |
| PostgreSQL | `pg_dump "$DATABASE_URL" > essy.sql` |

[Session recordings](../features/session-replay.md#storage) aren't in the database: back up their folder or bucket separately if you want to keep them.

With an [archive](busy-websites.md#archive) of deleted visits, back up its folder too.

Keep `ESSY_SECRET` with your backups — it's needed to decrypt stored payment-provider credentials (you can always re-enter them).

## Exporting data

Every website can export raw sessions, events, payments and visitors as CSV from **Settings → Your data**, or programmatically with the [API](../api/README.md). Text cells that start with `=`, `+`, `-` or `@` are prefixed with an apostrophe (`'`) so spreadsheet apps don't run them as formulas. With [`RAW_MAX_GB`](busy-websites.md), an export only has the visits that are left; the archive has the rest.

## Moving between databases

Export CSVs from the old instance or use the database's own tools; the schema (`src/server/db/migrations.ts`) is the same on SQLite and PostgreSQL.
