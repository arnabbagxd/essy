# Configuration reference

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `PUBLIC_URL` | derived from requests | Public URL of the instance, used in alert links, emails, webhook URLs shown in the dashboard, and the redirect URI of Connect with Google (`PUBLIC_URL/api/google/callback`). It can include a path, such as `https://example.com/analytics`: see [Serve Essy under a path](sub-path.md). **Forgot password?** needs it: see [Password reset](#password-reset). |
| `ESSY_SECRET` | generated & stored in the DB | Key used to encrypt payment-provider credentials and alert destinations (webhook URLs, Telegram bot tokens) with AES-GCM. Set it explicitly so a database dump alone can't reveal credentials, and keep it: if you set it later, keys saved with the generated secret are still read and re-encrypted, but keys saved with a previous `ESSY_SECRET` can't be read and must be re-entered: payment providers in **Settings → Connections → Payments**, alert destinations in **Settings → Alerts**. Instances that share a database need the same value: one with another value, or none, can't read what the others encrypt. That includes alert destinations, which a scheduled job encrypts again with the current key. |
| `PORT` | `3000` | HTTP port. |
| `HOST` | `0.0.0.0` | Interface to bind. |
| `DATA_DIR` | `./data` (`/data` in Docker) | Directory for the SQLite database and the geolocation database. |
| `DATABASE_URL` | `$DATA_DIR/essy.db` | SQLite file path or `postgres://…` URL. For managed Postgres add `?sslmode=`: it's passed to the driver as-is, so `require` encrypts the connection and `verify-ca` / `verify-full` also verify the server certificate against Node's trusted CAs (add a private CA with `NODE_EXTRA_CA_CERTS`). |
| `DATABASE_POOL_SIZE` | `10` | PostgreSQL connection pool size. |
| `DATABASE_STATEMENT_TIMEOUT` | `30` | PostgreSQL only: seconds a read query may run before Essy cancels it, so one slow query can't hold a pooled connection while other requests wait. `0` turns the limit off. Writes, imports, migrations, CSV exports, revenue recomputes and backfills aren't limited. To also cap queries on the server, set a timeout on the database role: `ALTER ROLE essy SET statement_timeout = '60s';` (works through connection poolers too). That also ends a read whose cancel request didn't reach the server, for example through a connection pooler that doesn't pass cancel requests on: Essy logs "Couldn't cancel a database read" when that happens. |
| `DISABLE_SIGNUP` | `false` | Public sign-ups are closed by default once the first (admin) account exists — people join with invitations, and admins can open sign-ups in **Account → Instance administration**. `true` keeps sign-ups closed regardless of that toggle. With sign-ups open, anyone can create an account and have the instance email addresses they choose (invitations, email alerts) through your email account: keep them closed unless you want that. |
| `RESEND_API_KEY` | — | Sends emails (invitations, email alerts, digests) with [Resend](https://resend.com). Used instead of SMTP when both are set. See [Email](#email). |
| `SMTP_HOST` | — | Sends emails through your own SMTP server instead of Resend. See [Email](#email). |
| `SMTP_PORT` | `587` | SMTP port: `587` (STARTTLS) or `465` (implicit TLS). |
| `SMTP_USER` / `SMTP_PASSWORD` | — | SMTP login (set both or neither). Only ever sent over TLS. |
| `SMTP_SECURE` | `true` on port 465, else `false` | `true`: TLS from the first byte (SMTPS). `false`: plain connection, upgraded with STARTTLS whenever the server offers it (required before logging in). |
| `ESSY_EMAIL_FROM` | `Essy <onboarding@resend.dev>` with Resend; **required** with SMTP | Sender address, e.g. `Essy <analytics@example.com>`. With Resend, on a domain verified in Resend; with SMTP, an address your server lets `SMTP_USER` send as. |
| `ALERT_EMAILS_MEMBERS_ONLY` | `false` | `true`: email alerts and digests only go to people who can see the website in Essy, and other addresses are refused when an alert is saved. See [Email](#email). |
| `RETENTION_DAYS` | — (keep forever) | Delete raw events and sessions older than N days. Payments and app installs are kept. Rows go in small batches in the background, so the first run on a big database can take hours to catch up. With `RAW_MAX_GB`, once daily totals have begun, a day waits until its totals are two days old, so fewer than 5 days works like 5. A day that can't be added up for three days goes without. |
| `RAW_MAX_GB` | — (off) | For busy websites: how many GB the database may grow to. Once it's half that big, Essy adds up every day that is over into daily totals, next to the visits themselves, and checks them against those visits. Reports over more than about three months then read the totals, which is much faster: visitors are an estimate there, everything else is exact. Once the database is bigger than `RAW_MAX_GB`, the visits of the oldest days are deleted, a day at a time: their daily totals are checked once more first, and the day is archived if you set up an archive (`ARCHIVE_DIR`). The last 35 days always stay, and so does everything of people who paid. Of visitors with a user ID, email or customer ID, the first visit and the latest ones stay, so a payment is credited to the right source even a year after they came. A day also waits until its totals are two days old, so a slow backup always has one or the other. If a day can't be deleted, or nothing more can, the Usage card in **Account** says so. Funnels, visitor profiles and filters then only cover the visits that are left, and the dashboard says from which date. This can't be undone. [How it works](busy-websites.md). On PostgreSQL the size is an estimate. |
| `ARCHIVE_DIR` | — | A folder for copies of the visits and events that `RAW_MAX_GB` deletes, as gzipped lines of JSON, one folder per website and day. A day is only deleted after its copy was written and read back. |
| `SITE_CHECKS` | on | `off`: this server never opens the websites themselves, and nobody can turn on the [daily look](../features/site-health.md#a-daily-look-at-your-website) of Site Health. |
| `REPLAY_DIR` | `$DATA_DIR/recordings` with SQLite, — with PostgreSQL | Folder for [session recordings](../features/session-replay.md#storage). It must survive a restart. |
| `REPLAY_S3_ENDPOINT` | Amazon S3 in that region | Keeps session recordings in an S3-compatible bucket instead of a folder, for example `https://s3.eu-central-1.amazonaws.com`. See [Storage](../features/session-replay.md#storage). |
| `REPLAY_S3_BUCKET` | — | The bucket's name. |
| `REPLAY_S3_REGION` | `auto` with an endpoint, `us-east-1` without | The bucket's region. Amazon S3 needs it. |
| `REPLAY_S3_ACCESS_KEY_ID` / `REPLAY_S3_SECRET_ACCESS_KEY` | — | A key that can read, write and delete objects in that bucket, and nothing else. |
| `REPLAY_PREFIX` | — | Comes before every recording's name in the bucket or folder, for a bucket that also holds other files. |
| `REPLAY_MONTHLY_MAX` | — (no limit) | Session recordings a month (UTC) of all websites together, for an Essy for several people or teams. `0` records nothing. Each website's own limit still applies. See [Limits](../features/session-replay.md#limits). |
| `DEMO_MODE` | `false` | Only for instances with made-up data: public share links also show the Visitors tab and visitor profiles. Never set it on an instance that tracks real people. |
| `GOOGLE_CLIENT_ID` | — | Client ID of a Google OAuth client (web application). With `GOOGLE_CLIENT_SECRET`, adds **Connect with Google** for Google Analytics imports and Search Console; without them those features take a service account key. See [Connect with Google](google-oauth.md). |
| `GOOGLE_CLIENT_SECRET` | — | That OAuth client's secret. Both are needed. |
| `GOOGLE_ADS_CONNECT` | off | `1` offers **Connect with Google** for [Google Ads](../revenue/ad-accounts.md) too. Set it once the OAuth client's project has access to the Google Ads API. |
| `META_ADS` | off | `1` offers [Meta Ads](../revenue/meta-ads.md) in **Settings → Connections**. Each website's admin pastes a token of their own Meta app. |
| `GOOGLE_OAUTH_PROXY_URL` | — | Base URL of an OAuth proxy that holds the Google client, for **Connect with Google** on several instances. Needs https. See [Sharing one Google client](google-oauth.md#sharing-one-google-client-between-instances). |
| `GOOGLE_OAUTH_PROXY_CLIENT_ID`, `GOOGLE_OAUTH_PROXY_CLIENT_SECRET` | — | This instance's ID and secret at that proxy. All three are needed, and `GOOGLE_CLIENT_ID` with its secret comes first. |
| `PROVISIONING_SECRET` | — | For an external service, such as a hosting control plane or a monitoring script. It lets the service create the first account, and stops sign-up from creating it: see [First account from a script](#first-account-from-a-script). It also lets the service read instance usage with `Authorization: Bearer <PROVISIONING_SECRET>` from [`GET /api/usage`](../api/README.md#instance-usage) (pageviews per month, per website). Use a long random value (`openssl rand -hex 32`). Without it, sign-up works as usual and only instance admins can read usage. |
| `TRUST_PROXY` | `true` | Read the client IP from `X-Forwarded-For` / `X-Real-IP`. Analytics use the first `X-Forwarded-For` address (the visitor, also when a website proxies the tracker). Login rate limits use the connection's address, or the last `X-Forwarded-For` entry (the one your reverse proxy appends) when the connection comes from a trusted proxy: with `true`, any private or loopback address. Set a comma-separated list of proxy addresses (IPs or IPv4 CIDRs, e.g. `127.0.0.1,10.0.0.0/24`) to trust only those; use it when untrusted clients can reach Essy from the same private network. Set `false` if Essy is exposed without a reverse proxy: analytics and rate limits then use the connection's address. |
| `GEOIP_DB` | — | Path to a MaxMind GeoLite2 / DB-IP `.mmdb` file. |
| `GEOIP_AUTO_DOWNLOAD` | `true` | Download the free DB-IP Lite city database into `DATA_DIR` and refresh it monthly. |
| `BASE_PATH` | — | The path Essy is served under behind a reverse proxy that removes it, such as `/analytics`. See [Serve Essy under a path](sub-path.md). |
| `TRUST_FORWARDED_PREFIX` | `false` | `true`: take that path from each request's `X-Forwarded-Prefix` header, which wins over `BASE_PATH`. Only for a proxy that sets the header and replaces the client's value. |
| `TRACKER_URL` | the instance's address | Where websites load the tracking script from, when it isn't the dashboard's address. Used in the dashboard's snippets. |
| `PROXY_AUTH_SECRET` | — | Turns on sign-in through a trusted proxy: the dashboard accepts only signed tokens from the proxy, and Essy's own sign-in is off. At least 32 characters, or it's ignored. See [Sign in through a proxy](proxy-sign-in.md), which also lists `PROXY_AUTH_HEADER`, `PROXY_AUTH_ISSUER`, `PROXY_AUTH_AUDIENCE`, `PROXY_LOGIN_URL`, `PROXY_LOGOUT_URL` and `PROXY_ACCOUNT_URL`. |
| `ESSY_PRO_URL` | — | Address of the Essy Pro service. Essy Pro isn't open yet: leave it empty. |
| `PUBLIC_DIR` | `dist/public` | Location of the built dashboard (advanced). |

## Email

Invitations, password reset links, email alerts and digests are sent with one of:

- **[Resend](https://resend.com)**: set `RESEND_API_KEY`, and `ESSY_EMAIL_FROM` on a domain verified in Resend.
- **Your own SMTP server** (your email provider, Amazon SES, Postmark, Mailgun, a Postfix relay…): set `SMTP_HOST`,
  `ESSY_EMAIL_FROM` and, usually, `SMTP_USER` and `SMTP_PASSWORD`.

When both are set, **Resend is used** (the startup log says so): unset `RESEND_API_KEY` to switch to SMTP.

```bash
SMTP_HOST=smtp.example.com
SMTP_PORT=587                     # or 465, which uses TLS from the start
SMTP_USER=essy@example.com
SMTP_PASSWORD=app-password
ESSY_EMAIL_FROM='Essy <essy@example.com>'
```

How Essy uses the SMTP server:

- On port 587 (any port but 465, or `SMTP_SECURE=false`) it connects in plain text and switches to TLS with STARTTLS
  whenever the server offers it. With `SMTP_USER` set, STARTTLS is required: when the server doesn't offer it, Essy
  doesn't send the password and the email fails. On port 465 (or `SMTP_SECURE=true`), the connection is TLS from the
  start.
- Server certificates are verified against Node's trusted CAs (add a private CA with `NODE_EXTRA_CA_CERTS`).
- It logs in with AUTH PLAIN, or AUTH LOGIN when the server only offers that.
- Without `SMTP_USER`, a server that doesn't offer STARTTLS gets the email in plain text. Only use that for a relay on
  the same host or a private network, such as a Postfix container next to Essy.
- Each email gives up after 30 seconds.

Without email, everything else works: invitations give you a link to copy, and admins can copy a link that sets a
user's password ([Passwords](../features/team-and-sharing.md#passwords)). When an invitation email can't be sent,
**Settings → Team** shows why (the server's reply code and text, never the password) next to the link, so you can send
it yourself; failed email alerts show their error in the alert history. The startup log says which service
sends emails, and why the SMTP settings can't be used, such as an invalid `SMTP_PORT` or a missing
`ESSY_EMAIL_FROM`.

### Password reset

**Forgot password?** emails a link to this instance. Anyone can ask for that email for any account, so the link's
address can't come from the request's `Host` or `X-Forwarded-Host` header: a forged one would send the account's owner
a working link to someone else's site. Essy uses `PUBLIC_URL`, so **Forgot password?** only appears
when it is set. See [Passwords](../features/team-and-sharing.md#passwords).

## Per-website settings (dashboard → Settings)

| Setting | Description |
|---|---|
| Domain & additional domains | Events from other hostnames are rejected unless *Only accept events from my domains* is turned off. Subdomains are always accepted. |
| Timezone & currency | Used for charts/digests; revenue in other currencies is converted with daily ECB rates (frankfurter.dev) with fallbacks. |
| Attribution model | `last_non_direct` (default), `last_touch` or `first_touch`. Changes apply retroactively. |
| #1 KPI | A goal shown as a headline conversion metric. |
| Cookieless mode | No cookies; visitors are identified with a hash of IP + user agent + a salt that rotates daily. |
| Exclusions | IPs (exact, wildcard `1.2.3.*`, CIDR), paths (`/admin/*`), countries, hostnames. |
| Public dashboard | Read-only share link without personal data. |

Instance admins also get **Account → Usage**: pageviews on all websites of the instance, per calendar month in UTC.
It shows this month so far, last month, the last 12 months and this month per website. Only pageviews count, not
goals, other events or engagement. The same numbers come from [`GET /api/usage`](../api/README.md#instance-usage).

## Scheduled jobs

Essy runs them itself, every minute: traffic-spike alerts and digests (hourly), exchange-rate refresh, and cleanup of expired sessions and old raw data (`RETENTION_DAYS`).

## First account from a script

Normally the first person to sign up becomes the instance admin. When a script sets up the instance instead, such as
a hosting control plane that creates instances for other people, set `PROVISIONING_SECRET` to a long random string
(`openssl rand -hex 32`). Then:

- Sign-up can't create the first account, so nobody can claim the new instance before the script does. The sign-up
  page says the instance isn't set up yet.
- The script creates the owner with `POST /api/setup/owner`, sending the secret:

```bash
curl -X POST https://analytics.example.com/api/setup/owner \
  -H "Authorization: Bearer $PROVISIONING_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"email": "owner@example.com", "name": "Olive", "sendEmail": true}'
```

```json
{
  "user": { "id": "…", "email": "owner@example.com", "name": "Olive", "is_admin": 1 },
  "setPasswordUrl": "https://analytics.example.com/reset-password#…",
  "expiresAt": 1765459200000,
  "emailed": true
}
```

The owner is an instance admin with no password: nobody can sign in to the account until a password is set with
`setPasswordUrl`. The link works once, for 7 days (`expiresAt`, in milliseconds since 1970). With `"sendEmail": true`
and [email](#email) set up, Essy also emails it to the owner: `emailed` says whether it did, and `emailError` why
not. Open sign-up is turned off; the owner can turn it on in **Account → Instance administration**.

Calling it again with the same address returns a new link while that owner is still the only account and hasn't set a
password, so the script can retry when an answer was lost, or replace a link that expired; the old link stops working.
Once the owner has a password, or for any other address, the answer is `409`. It's `401` without the right `Authorization`
header (the secret is compared in constant time), `405` for methods other than POST, and `400` for an invalid email.

With [proxy sign-in](proxy-sign-in.md), this route is off: people come from the proxy, and the script can add them
with [`POST /api/setup/proxy-users`](proxy-sign-in.md#sync-people-from-your-proxy).
Without `PROVISIONING_SECRET` the route doesn't exist (`404`) and sign-up works as usual.
