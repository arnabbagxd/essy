# The essy CLI

Your Essy numbers in the terminal: visitors, revenue and profit, top pages and sources, live visitors, MRR,
payments, app installs, page speed, and what to fix on your website. It talks to the [REST API](../api/README.md) with an API key, has no
dependencies, and runs on Node.js 18.3 or later.

The command-line tool isn't on npm yet. Install it from this repository:

```bash
git clone https://github.com/arnabbagxd/essy.git && cd essy
npm install -g ./packages/cli
essy login
essy stats
```

`npm install -g` links to that folder, so keep it.

AI assistants are better served by the [MCP server](../api/README.md#mcp-server), which exposes the same data.

## Log in

Create an API key in Essy, **Settings → AI tools and API**: a website key (`or_…`) for one website, or an account token
(`ort_…`) for all of yours. Then:

```bash
essy login
# Essy address (https://analytics.example.com): analytics.example.com
# API key (Settings → AI tools and API): ••••••••
```

The address and key are saved in `~/.config/essy/config.json` (or `$XDG_CONFIG_HOME/essy/config.json`;
`%APPDATA%\essy\config.json` on Windows), readable only by you. `essy logout` deletes it. In scripts and CI,
use environment variables instead: `ESSY_URL` and `ESSY_API_KEY` (and `ESSY_SITE`).

With an account token that reads several websites, pick one with `--site example.com` (a domain or website id), or
save a default: `essy login --site example.com`.

Keys see revenue when the member who created them has
[**Can see revenue**](../features/team-and-sharing.md#who-sees-revenue) on the website. Otherwise the reports leave out
the revenue lines and columns, and `essy mrr`, `payments`, `profit` and `traced` say the key can't see revenue.

## Commands

| Command | Shows |
| --- | --- |
| `essy stats` | Visitors, pageviews, bounce rate, visit duration, revenue, customers, conversion rate and revenue per visitor, each compared with the previous period, and a chart of visitors and revenue. The default command. |
| `essy top <report>` | The top `pages`, `referrers`, `channels`, `countries`, `regions`, `cities`, `campaigns`, `devices`, `browsers`, `os`, `goals`, `entry-pages`, `exit-pages`, `hostnames` or `exit-clicks`, with visitors, revenue and conversion rate. `--by revenue` or `--by conversion` sorts them. |
| `essy live` | Visitors online now: their page, source and location, and the payments of the last 24 hours. `--watch` refreshes every 5 seconds until you press Ctrl+C. |
| `essy mrr` | MRR, ARR, subscribers, churn, net revenue retention, and the movements (new, expansion, reactivation, contraction, churn). |
| `essy payments` | Recent payments, with the customer, source, campaign and country. |
| `essy profit` | [Costs next to the revenue they brought in](../revenue/costs.md#profit-and-return): profit, return, cost per new customer and how long until customers paid the costs back. By channel, or `essy profit sources`, `campaigns`, `ad-groups` or `ads` (the last two for a connected ad account). |
| `essy traced` | [How much of your revenue has a source](../revenue/README.md#revenue-traced), and why the rest has none. |
| `essy keywords` | [Google search keywords](../features/search-console.md) with clicks, position and estimated revenue. `--by revenue` sorts by revenue. |
| `essy social` | [Posts on 𝕏 and Hacker News](../features/social.md) and the visitors and revenue each one brought. |
| `essy crawlers` | [AI crawler](../features/ai-crawlers.md) and search engine requests, by crawler. |
| `essy installs` | [App installs](../tracking/app-installs.md) by where they came from, and what those people paid since. By campaign, or `essy installs ad-groups` or `ads`. |
| `essy speed` | [Page speed](../tracking/page-speed.md) from real visitors, the pages to fix first, and whether slow visits convert less. |
| `essy health` | [Site Health](../features/site-health.md): what's wrong with the website now and what to do about it, the worst first. It has no period. |
| `essy crawls send <log>` | Sends the crawler requests in access logs to Essy (see below). |
| `essy sites` | The websites the key can read. |


Options for every report:

- `-p, --period`: `today`, `yesterday`, `24h`, `7d` (the default), `30d`, `90d`, `wtd`, `mtd`, `ytd`, `12m` or `all`.
- `--from 2026-09-01 --to 2026-09-30`: a date range, in the website's time zone.
- `-n, --limit`: how many rows, from 1 to 200 (10 by default).
- `--json`: the API's JSON, for `jq` and scripts.
- `--no-color` (or `NO_COLOR=1`): plain text. Colors are off anyway when the output isn't a terminal.

```bash
essy top referrers -p 30d --by revenue
essy top pages --from 2026-09-01 --to 2026-09-30 -n 20
essy stats -p mtd --json | jq '.overview.data.revenue'
essy live --watch
essy profit campaigns -p 30d
essy health --json | jq -r '.data.problems[] | .level + " " + .title'
```

## Send crawler requests from access logs

`essy crawls send` reads access logs in the "combined" format (the default for nginx and Apache), keeps the
`GET` and `HEAD` requests from known crawlers, and sends them to Essy in batches of 1,000 with their time, address and status. The address is only used to check that
the bot is real, and isn't stored. The
crawler list comes from your Essy server, so it stays current.

```bash
essy crawls send /var/log/nginx/access.log.1
essy crawls send access.log --dry-run      # count, send nothing
zcat access.log.*.gz | essy crawls send -   # "-" reads standard input
```

Sending the same log twice counts its requests twice, so send each log once, for example yesterday's rotated log from
a daily cron job:

```bash
15 0 * * * ESSY_URL=https://analytics.example.com ESSY_API_KEY=or_xxx essy crawls send /var/log/nginx/access.log.1
```

It needs a key whose user is an admin of the website.

## Exit codes

`0` on success, `1` when the API or a file returns an error (the message says what to do), `2` for an unknown option.
