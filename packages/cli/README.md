# essy-cli

[Essy](https://github.com/arnabbagxd/essy) analytics in your terminal: visitors, revenue and profit, top pages
and sources, live visitors, MRR, payments, app installs, page speed and what to fix on your website. No dependencies;
Node.js 18.3 or later.

It isn't on npm yet. Install it from a copy of the repository, and keep that folder:

```bash
npm install -g ./packages/cli
essy login     # your Essy address and an API key (Settings → AI tools and API)
essy stats     # visitors, revenue and conversion for the last 7 days
```

```text
lumen.app  Overview · 2026-09-27 → 2026-10-26

  Visitors                       9,355  ▲ 45%
  Pageviews                     26,989  ▲ 44%
  Bounce rate                      34%  ▼ 2.3%
  Visit duration                2m 28s  ▲ 3.1%
  Revenue                   $25,460.00  ▲ 28%
  Customers                        326  ▲ 92%
  Conversion rate                2.12%  ▲ 19%
  Revenue per visitor            $2.72  ▼ 11%

  Visitors  ▃▄▄▄▄▄▃▃▄█▇▅▄▃▃▄▄▄▄▄▃▃▄▄▄▄▅▃▃▁
  Revenue   ▁▆▃▂▂▃▂▅▄▆█▂▃▂▅▃▁▃▄▄▃▄▄▄▃▇▁▂▃▁
```

| Command | Shows |
| --- | --- |
| `essy stats` | The overview, compared with the previous period |
| `essy top <report>` | Top `pages`, `referrers`, `channels`, `countries`, `campaigns`, `devices`, `goals`… (`--by revenue`) |
| `essy live [--watch]` | Visitors online now |
| `essy mrr` | MRR, churn and net revenue retention |
| `essy payments` | Recent payments and what brought them |
| `essy profit [group]` | Costs next to the revenue they brought in, by `channels`, `sources`, `campaigns`, `ad-groups` or `ads` |
| `essy traced` | How much revenue has a source, and why the rest has none |
| `essy keywords` | Google search keywords and their revenue |
| `essy social` | Posts on 𝕏 and Hacker News and what they brought |
| `essy crawlers` | AI crawler requests |
| `essy installs [group]` | App installs and what those people paid, by `campaigns`, `ad-groups` or `ads` |
| `essy speed` | How fast pages load for visitors, and which to fix first |
| `essy health` | What's wrong with the website, and what to do about it |
| `essy crawls send <log>` | Send the crawler requests in nginx or Apache access logs |
| `essy sites` | Websites the key can read |

Options: `-p 30d` (or `today`, `mtd`, `12m`…), `--from`/`--to`, `-s <site>`, `-n <rows>`, `--json`. In scripts, set
`ESSY_URL` and `ESSY_API_KEY` instead of logging in. A key whose member can't see revenue gets the reports without
it.

Full guide: [docs/guides/cli.md](https://github.com/arnabbagxd/essy/blob/main/docs/guides/cli.md). What's new:
[CHANGELOG.md](https://github.com/arnabbagxd/essy/blob/main/packages/cli/CHANGELOG.md). MIT license.
