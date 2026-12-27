# AI bots

See which AI crawlers read your website, which pages they read, and what the visits from AI assistants are worth. The
**AI bots** page shows requests from AI training crawlers (GPTBot, ClaudeBot…), AI search crawlers, AI assistants
fetching a page for someone (ChatGPT-User, Claude-User…) and, for comparison, search engines. Next to them are the
visitors and revenue that came from ChatGPT, Claude, Perplexity and other assistants (the AI channel).

## Why your server reports them

Crawlers don't run JavaScript, so the tracking script never sees them. Your website's server does: it receives every
request with its user agent. A few lines of server code (a Next.js proxy, a Cloudflare Worker, an Express middleware)
send the crawler requests to Essy in the background, without slowing the page down.

## Set up

1. Create a website API key in **Settings → AI tools and API** and add it to your website's server as an environment variable,
   `ESSY_API_KEY`. The key can also send payments and goals, so keep it on the server.
2. Add the code for your platform below, replacing `https://analytics.example.com` with your Essy address. The
   **AI bots** page shows the same code with your address filled in.

## Real or fake, let in or blocked

Two optional fields make the report much more useful, and the examples below send them where they can:

- **`ip`**: the address the request came from. Some companies publish the addresses their bots use. Essy compares the
  two, and leaves fakes out of the count. The address itself is never stored.
- **`status`**: what your website answered. `401`, `403`, `429` and `451` count as **blocked**, and other answers from
  `400` up as **errors**. That's how you find out that your website turns an AI bot away. The Next.js example can't send
  it, because it runs before the page answers.

## Code for your website

Each example only reports requests whose user agent matches a known crawler. `CRAWLERS` lists them: copy the full
expression from the setup panel on the AI bots page, or from the `pattern` field of
[`GET /analytics/crawlers`](../api/README.md#get-analyticscrawlers). The short version below is enough to start. Essy
checks the user agent again and ignores anything it doesn't recognize, so a loose filter does no harm.

```js
const CRAWLERS = /GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Claude-SearchBot|Claude-User|PerplexityBot|Perplexity-User|Google-CloudVertexBot|meta-externalagent|Bytespider|CCBot|Amazonbot|Googlebot|bingbot|Applebot/i;
```

### Next.js

`proxy.ts` next to your `app` folder (Next.js 16). On Next.js 15 or earlier, name the file `middleware.ts` and the
function `middleware`.

```ts
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";

const CRAWLERS = /GPTBot|ClaudeBot|ChatGPT-User|Claude-User|PerplexityBot|Googlebot|bingbot/i; // the full list above
const ESSY_API_KEY = process.env.ESSY_API_KEY;

export function proxy(req: NextRequest, event: NextFetchEvent) {
  const ua = req.headers.get("user-agent") ?? "";
  if (ESSY_API_KEY && CRAWLERS.test(ua)) {
    event.waitUntil(
      fetch("https://analytics.example.com/api/v1/crawls", {
        method: "POST",
        headers: { Authorization: `Bearer ${ESSY_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          path: req.nextUrl.pathname,
          user_agent: ua,
          ip: req.headers.get("x-forwarded-for")?.split(",")[0].trim(),
        }),
      }).catch(() => {}),
    );
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
```

The matcher leaves out Next.js's own assets but keeps `robots.txt` and `sitemap.xml`, which crawlers read first.

### Cloudflare Workers

A Worker in front of your site, with `ESSY_API_KEY` as a secret (`npx wrangler secret put ESSY_API_KEY`). On
Cloudflare Pages, put the same check in `functions/_middleware.js`: `export async function onRequest(context)`, with
`context.request`, `context.env` and `context.waitUntil`, and `return context.next()` at the end.

```js
const CRAWLERS = /GPTBot|ClaudeBot|ChatGPT-User|Claude-User|PerplexityBot|Googlebot|bingbot/i; // the full list above

export default {
  async fetch(request, env, ctx) {
    const ua = request.headers.get("user-agent") || "";
    if (env.ESSY_API_KEY && CRAWLERS.test(ua)) {
      const response = await fetch(request);
      ctx.waitUntil(
        fetch("https://analytics.example.com/api/v1/crawls", {
          method: "POST",
          headers: { Authorization: `Bearer ${env.ESSY_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            path: new URL(request.url).pathname,
            user_agent: ua,
            ip: request.headers.get("cf-connecting-ip"),
            status: response.status,
          }),
        }).catch(() => {}),
      );
      return response;
    }
    return fetch(request);
  },
};
```

### Express and other Node.js servers

Before your routes. Node.js 18 or later has `fetch` built in.

```js
const CRAWLERS = /GPTBot|ClaudeBot|ChatGPT-User|Claude-User|PerplexityBot|Googlebot|bingbot/i; // the full list above
const ESSY_API_KEY = process.env.ESSY_API_KEY;

app.use((req, res, next) => {
  const ua = req.get("user-agent") || "";
  if (ESSY_API_KEY && CRAWLERS.test(ua)) {
    const { path, ip } = req; // behind a proxy, set "trust proxy" so req.ip is the visitor's address
    res.on("finish", () => {
      fetch("https://analytics.example.com/api/v1/crawls", {
        method: "POST",
        headers: { Authorization: `Bearer ${ESSY_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ path, user_agent: ua, ip, status: res.statusCode }),
      }).catch(() => {});
    });
  }
  next();
});
```

### Access logs

Any other server (nginx, Apache, Caddy, a CDN's log export) can send its logs in batches of up to 1,000 requests, with
the time of each one:

```bash
curl -X POST https://analytics.example.com/api/v1/crawls \
  -H "Authorization: Bearer $ESSY_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"hits": [
    {"path": "/pricing", "user_agent": "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)", "timestamp": "2026-10-26T09:12:00Z", "ip": "192.0.2.10", "status": 200},
    {"path": "/blog/launch", "user_agent": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ClaudeBot/1.0; +claudebot@anthropic.com", "ip": "192.0.2.20", "status": 403}
  ]}'
```

The [essy CLI](../guides/cli.md) does it for you: `essy crawls send /var/log/nginx/access.log.1` reads a
log in the default "combined" format (nginx and Apache) and sends its crawler requests. Run it once a day on the
previous day's log: sending the same log twice counts its requests twice.

Without Node.js packages, this script does the same:

```js
// node send-crawls.mjs /var/log/nginx/access.log.1
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";

const ESSY = "https://analytics.example.com";
const CRAWLERS = /GPTBot|ClaudeBot|ChatGPT-User|Claude-User|PerplexityBot|Googlebot|bingbot/i; // the full list above
// 1.2.3.4 - - [26/Oct/2026:09:12:00 +0000] "GET /pricing HTTP/1.1" 200 5120 "-" "Mozilla/5.0 (compatible; GPTBot/1.2)"
const LINE = /^(\S+) \S+ \S+ \[([^\]]+)\] "(?:GET|HEAD) ([^\s"]+)(?: [^"]*)?" (\d{3}) \S+ "[^"]*" "([^"]*)"/;

const send = async (hits) => {
  const res = await fetch(`${ESSY}/api/v1/crawls`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.ESSY_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ hits }),
  });
  if (!res.ok) throw new Error(`Essy answered ${res.status}: ${await res.text()}`);
};

let batch = [];
let sent = 0;
for await (const line of createInterface({ input: createReadStream(process.argv[2]) })) {
  const m = LINE.exec(line);
  if (!m) continue;
  const [, ip, time, path, status, user_agent] = m;
  if (!CRAWLERS.test(user_agent)) continue;
  // "26/Oct/2026:09:12:00 +0000" → "26 Oct 2026 09:12:00 +0000"
  const timestamp = Date.parse(time.replace(":", " ").replaceAll("/", " "));
  batch.push({ path, user_agent, timestamp, ip, status: Number(status) });
  if (batch.length === 1000) {
    await send(batch);
    sent += batch.length;
    batch = [];
  }
}
if (batch.length) await send(batch);
console.log(`Sent ${sent + batch.length} crawler requests`);
```

## What Essy counts

- One request is one hit. Essy keeps the number of hits per day, crawler and page, how many
  were real, fake, blocked or got an error. No IP addresses and no full user agents.
- Pages are stored like entry pages: the path, without the query string or a trailing slash.
- Requests from user agents Essy doesn't recognize are ignored, and the response says how many
  (`{"recorded": 12, "ignored": 3}`).
- Days follow the website's time zone. Without a `timestamp`, a hit counts at the time Essy receives it.
- Hits are stored per day, at midnight in the time zone the website had then. If you change the website's time zone
  later, hits already stored can show up a day earlier or later.
- Because hits are counted per day, a report covers whole days: **Last 24 hours** shows yesterday's and today's hits.
- **Visitors from AI** and **Revenue from AI** are visits and payments from the AI channel: people who came from
  ChatGPT, Claude, Perplexity, Gemini, Copilot and other assistants. They come from the tracking script, like the rest
  of the dashboard, and use your attribution model.

## Categories and crawlers

| Category | What it means | Crawlers |
| --- | --- | --- |
| AI training | Collect pages to train AI models | GPTBot, ClaudeBot, anthropic-ai, meta-externalagent, Amazonbot, Bytespider, CCBot, cohere-ai, AI2Bot, Diffbot, Timpibot |
| AI search | Index pages for AI search and answer engines | OAI-SearchBot, Claude-SearchBot, PerplexityBot, DuckAssistBot, YouBot |
| AI assistants | Fetch a page because a person asked an AI assistant about it: the closest thing to a visit | ChatGPT-User, Claude-User, Perplexity-User, Google-CloudVertexBot, meta-externalfetcher, MistralAI-User |
| Search engines | Classic search crawlers, for comparison | Googlebot, bingbot, Applebot, DuckDuckBot, YandexBot, Baiduspider |

A crawler is recognized by its token anywhere in the user agent, as a whole word: `Googlebot-Image` counts as
Googlebot, `NotGooglebot` doesn't. The list is in
[`src/server/lib/crawlers.ts`](../../src/server/lib/crawlers.ts); pull requests for new crawlers are welcome.

## Limits

- Anyone can copy a bot's user agent. Without `ip`, or for a bot whose company publishes no addresses, Essy can't tell
  whether it's real.
- Filters (country, campaign…) don't apply: crawler hits have no visitor attributes.
- Every reported request is a call to Essy. On a busy site, send search engines' requests from logs in batches, or
  drop `Googlebot` and `bingbot` from your `CRAWLERS` expression.
- Shared dashboards show the AI bots page once the server has reported crawler requests.

## API and MCP

- `POST /api/v1/crawls` records requests: `{ "path": "/pricing", "user_agent": "…" }`, or `{ "hits": [...] }` with up to
  1,000 of them. `url` and `userAgent` work too. `ip`, `status` and `timestamp` are optional (milliseconds, seconds or ISO 8601). See the
  [REST API](../api/README.md#post-crawls).
- `GET /api/v1/analytics/crawlers?period=30d` returns the report: `summary`, `timeseries`, `crawlers`, `pages` and
  `pattern`. `category` (`ai_training`, `ai_search`, `ai_user` or `search`) narrows the crawlers and pages.
- AI assistants can use the MCP tool `get_crawlers`, for example: *"Which pages did AI crawlers read most last month?"*
