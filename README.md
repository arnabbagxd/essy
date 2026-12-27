# Essy Data

**See how AI brings visitors and money to each page of your website, and what to fix next.**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/overview-dark.png">
  <img src="docs/images/overview-light.png" alt="Essy Data's Overview: AI brought 504 of 5,160 visits, with visits and money for each day">
</picture>

Essy Data is free, open source website analytics that you run yourself. It counts visits and sales like other analytics tools.
It also answers a newer question: **is AI sending you customers, and to which pages?**

For every page, Essy Data puts these side by side:

1. **AI finds you:** how often AI bots read the page.
2. **Google shows you:** how often the page appeared in Google's AI answers.
3. **People come:** how many visitors came from ChatGPT, Claude, Perplexity, Gemini and other AI apps.
4. **You earn:** what those visitors paid.

Then it tells you which page to fix first, why, and how. Your visitors' data stays on your own server.

> **Project status: shared as it is.** Essy Data is an early version, and nobody is actively working on it right now. It hasn't
> been used on real, busy websites. You're welcome to use it, copy it and build on it. See
> [what has and hasn't been tested](#what-has-and-hasnt-been-tested) first.

## Screenshots

Every number and name in these pictures is made up.

**Which page to fix first**

![The Pages screen: visits, money, Google AI views and bot reads for each page, with steps to fix one](docs/images/pages-light.png)

**Who is on your website right now**

![The Live screen: a globe with the people online and what they just did](docs/images/live-light.png)

| What to fix, in order | What AI says about you |
| --- | --- |
| ![The Fixes screen](docs/images/fixes-light.png) | ![The AI answers screen: how often AI mentions you and your competitors](docs/images/answers-light.png) |
| **AI bots that read your pages** | **Money, and how much came from AI** |
| ![The AI bots screen](docs/images/bots-light.png) | ![The Money screen](docs/images/money-light.png) |

## What you can do for free

Everything that tracks and explains is free.

- **Visits:** visitors, pages, sources, countries, devices, campaigns, and who is online now.
- **Money:** which source, page and visitor each sale came from. Works with Stripe, Paddle, Polar, Lemon Squeezy, Dodo
  Payments, Creem, Gumroad, Shopify, WooCommerce, Razorpay and Paystack, or
  [any other provider](docs/revenue/custom-provider.md).
- **AI visitors:** how many people came from AI apps, and what they paid.
- **AI bots:** which AI bots read your pages, whether they're real, and whether your website blocks them. Your server has
  to [report them](docs/features/ai-crawlers.md).
- **Google's AI answers:** how often your pages were shown in them, once you connect Google Search Console.
- **What AI says about you:** ask ChatGPT, Gemini and Google AI Mode your own questions. This needs your own
  [DataForSEO](https://dataforseo.com) account, and they charge you for each answer.
- **What to fix next:** a list of problems on your pages, with the reason and the steps.
- **What people do:** goals, funnels, journeys, recordings and heatmaps.
- **Page speed**, and errors in your website's scripts.

Recordings, heatmaps, page speed and script errors are off until you turn them on.

## What about "Pro"?

You'll see "Pro" in a few places in the app. The idea was a paid service that writes a fix and publishes it after you
approve it. **That service was never opened, and there is nothing to buy.** Everything in the list above works without
it, and every fix comes with steps you can follow yourself.

## Install

You need a computer or server with [Docker](https://docs.docker.com/get-docker/) and git. Then run:

```bash
git clone https://github.com/arnabbagxd/essy.git && cd essy && docker compose up -d --build
```

The first time takes a few minutes, because Docker builds Essy Data on your computer. When it's done, open
[http://localhost:3000](http://localhost:3000).

No Docker? [Run it with Node.js](docs/self-hosting/node.md).

## First steps

1. **Create your account.** The first account is the admin. After that, only people you invite can join.
2. **Add your website.** Type its address, such as `example.com`.
3. **Add the tracking code.** Copy it from **Settings → Connections → Website script** and paste it into the `<head>` of every page.
   There are [guides](docs/tracking/install.md) for WordPress, Shopify, Webflow, Framer, Next.js and more.
4. **Open your website.** Your own visit should show up in Essy Data within a few seconds.

Real visitors can only reach Essy Data at a public address, so put it on a server before you add the code to a live website.

## Look around with made-up data

No website to connect yet? With [Node.js](docs/self-hosting/node.md), create an account and add a website such as
`shop.example`. Its id is in the browser's address, after `/sites/`. Stop Essy Data, then run:

```bash
node scripts/demo-data.mjs data/essy.db YOUR_WEBSITE_ID
```

Start Essy Data again, and the website has 90 days of invented visits, sales and AI data.

## Put it on the internet

1. Point a domain, such as `analytics.example.com`, at your server.
2. Run a small program in front of Essy Data that adds https. [Caddy](https://caddyserver.com) is the easiest, and
   [the Docker guide](docs/self-hosting/docker.md#https-with-a-reverse-proxy) has the few lines you need.
3. In Essy Data's folder, run `cp .env.example .env`. Open `.env` and fill in:
   - `PUBLIC_URL`: your address, such as `https://analytics.example.com`. Links in emails, payment messages and
     **Forgot password?** need it.
   - `ESSY_SECRET`: a long random text that locks the keys you save in Essy Data. Make one with `openssl rand -hex 32`, and
     keep a copy. Without it, those keys can't be read again.
4. Run `docker compose up -d` again.

**About `TRUST_PROXY`.** Essy Data finds a visitor's country from their address. Behind a program like Caddy, that address
comes in a note the program adds, and Essy Data trusts that note by default. If nothing runs in front of Essy Data, add
`TRUST_PROXY=false` to `.env`, because then visitors could write that note themselves.

All settings are in the [configuration guide](docs/self-hosting/configuration.md).

## Connect the rest

- **Stripe:** open **Settings → Connections → Payments**, connect Stripe, and add the address Essy Data shows you as a webhook in Stripe. To
  know which visit led to a sale, your checkout also has to pass on the visitor's id.
  [Step by step](docs/revenue/stripe.md). The [other providers](docs/revenue/README.md#providers) work in a similar way.
- **Google Search Console:** connect it with a key file from Google, or set up **Connect with Google** first.
  [Step by step](docs/features/search-console.md).
- **AI bots:** bots don't run the tracking code, so your website's server has to report them. Add a few lines of code, or
  send your server's log. [Step by step](docs/features/ai-crawlers.md).

## Back up and update

**Back up** the folder with all your data:

```bash
docker compose stop && docker compose cp essy:/data ./essy-backup && docker compose start
```

Keep a copy of `.env` too. With PostgreSQL it works [differently](docs/self-hosting/upgrading.md#backups).

**Update** to the newest version, after a backup:

```bash
git pull && docker compose up -d --build
```

## What has and hasn't been tested

**Tested:** automatic tests cover the tracking, payments, reports and permissions, on SQLite and on a small built-in
PostgreSQL. The main screens were opened in a browser with made-up data: light, dark and phone size.

**Not tested yet:**

- the Docker install, start to finish
- real accounts at Stripe or the other payment providers, Google Search Console, DataForSEO, WordPress and GitHub
- a busy website with real visitors

**Be careful with recordings.** They're off until you turn them on. In one test run on a very busy computer, the recorder
sent text from a page that was set to be left out. It passed every time on a computer that wasn't busy, but a slow phone
might do the same. Don't record pages with private information until this is fixed.

**Known gaps:** Journeys ignores filters and shows three steps. Social finds posts on X and Hacker News, not Reddit.
Script errors don't send alerts.

Found a problem? [Open an issue](https://github.com/arnabbagxd/essy/issues) or fix it and send a pull request. Replies may
be slow.

## Privacy

- Your data goes to your server and nowhere else, unless you connect another service.
- Visitors' addresses (IP) are used to find the country, and are never saved.
- There's a mode without cookies, and one that waits for the visitor's consent.

[What Essy Data collects](docs/tracking/privacy-and-cookies.md)

## More

[All guides](docs/README.md) · [API](docs/api/README.md) · [Fix common problems](docs/guides/troubleshooting.md) ·
[Report a security problem](SECURITY.md) · [Help build Essy Data](CONTRIBUTING.md)

## Licence and credits

Essy Data is free software under the [AGPL-3.0](LICENSE), or any later version. If you change Essy Data and let other people use
your version over the internet, you have to offer them your changed code.

The [website script](src/tracker/LICENSE) and the [packages](packages) for apps and the command line use the MIT licence,
so putting them in your website or app doesn't change your own licence.

Essy Data's tracking and payments started as a copy of [OpenRev](https://github.com/CrowdLinker/OpenRev) (MIT). Recordings use
[rrweb](https://github.com/rrweb-io/rrweb), and countries come from [DB-IP](https://db-ip.com) (CC BY 4.0). [NOTICE](NOTICE)
has the details. These projects don't make or endorse Essy Data.
