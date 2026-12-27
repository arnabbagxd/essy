import type { Database } from "../db/types";

/**
 * Whether a bot is who it says it is. A name in a user agent proves nothing: anyone can send it. The companies below
 * publish the addresses their bots use, so a request with the bot's name from one of them is real, and one from
 * anywhere else isn't. For bots without a published list nobody can tell, and Essy says so.
 */
const LISTS: Record<string, string> = {
  gptbot: "https://openai.com/gptbot.json",
  searchbot: "https://openai.com/searchbot.json",
  "chatgpt-user": "https://openai.com/chatgpt-user.json",
  claude: "https://claude.com/crawling/bots.json",
  perplexitybot: "https://www.perplexity.ai/perplexitybot.json",
  "perplexity-user": "https://www.perplexity.ai/perplexity-user.json",
  google: "https://developers.google.com/static/crawling/ipranges/common-crawlers.json",
  "google-user": "https://developers.google.com/static/crawling/ipranges/user-triggered-fetchers.json",
  bing: "https://www.bing.com/toolbox/bingbot.json",
  commoncrawl: "https://index.commoncrawl.org/ccbot.json",
  apple: "https://search.developer.apple.com/applebot.json",
};

const BOT_LISTS: Record<string, string> = {
  GPTBot: "gptbot",
  "OAI-SearchBot": "searchbot",
  "ChatGPT-User": "chatgpt-user",
  ClaudeBot: "claude",
  "Claude-SearchBot": "claude",
  "Claude-User": "claude",
  PerplexityBot: "perplexitybot",
  "Perplexity-User": "perplexity-user",
  Googlebot: "google",
  bingbot: "bing",
  CCBot: "commoncrawl",
  Applebot: "apple",
};

/** Whether the bot's owner publishes addresses. */
export const canVerify = (bot: string) => bot in BOT_LISTS;

export const RANGE_LISTS = Object.keys(LISTS).length;

export const RANGES_MAX_AGE = 7 * 86_400_000;
/** After this long without a fresh list nobody is called fake any more: the addresses may have changed. */
const TOO_OLD = 60 * 86_400_000;

/** An address as a number and its length in bits, or null. */
export function parseIp(input: string): { value: bigint; bits: 32 | 128 } | null {
  let ip = input.trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (mapped) ip = mapped[1];
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
    const p = ip.split(".").map(Number);
    if (p.some((n) => n > 255)) return null;
    return { value: p.reduce((a, n) => a * 256n + BigInt(n), 0n), bits: 32 };
  }
  if (!ip.includes(":") || !/^[0-9a-f:]+$/.test(ip)) return null;
  const halves = ip.split("::");
  if (halves.length > 2) return null;
  const part = (s: string) => (s ? s.split(":") : []);
  const [head, tail] = [part(halves[0]), part(halves[1] ?? "")];
  const gap = 8 - head.length - tail.length;
  if (halves.length === 2 ? gap < 1 : gap !== 0) return null;
  const groups = [...head, ...Array<string>(halves.length === 2 ? gap : 0).fill("0"), ...tail];
  if (groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return { value: groups.reduce((a, g) => a * 65536n + BigInt(parseInt(g, 16)), 0n), bits: 128 };
}

export function inRange(ip: string, cidr: string): boolean {
  const [base, size] = cidr.split("/");
  const [a, b] = [parseIp(ip), parseIp(base)];
  const n = Number(size);
  if (!a || !b || a.bits !== b.bits || !Number.isInteger(n) || n < 0 || n > a.bits) return false;
  const shift = BigInt(a.bits - n);
  return a.value >> shift === b.value >> shift;
}

/** The addresses in a list as the companies publish it, or null when it isn't one. */
export function readPrefixes(json: unknown): string[] | null {
  const list = (json as { prefixes?: unknown })?.prefixes;
  if (!Array.isArray(list)) return null;
  const out = list
    .map((p: { ipv4Prefix?: unknown; ipv6Prefix?: unknown }) => p?.ipv4Prefix ?? p?.ipv6Prefix)
    .filter((p): p is string => typeof p === "string" && /^[0-9a-f.:]+\/\d{1,3}$/i.test(p));
  return out.length ? out.slice(0, 5000) : null;
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/** Reads the lists that are a week old again. One that can't be read keeps its old addresses. */
export async function refreshBotRanges(db: Database, now = Date.now(), fetchFn: FetchFn = fetch): Promise<void> {
  const have = new Map((await db.all<{ source: string; fetched_at: number }>("SELECT source, fetched_at FROM bot_ranges")).map((r) => [r.source, Number(r.fetched_at)]));
  await Promise.all(
    Object.entries(LISTS).map(async ([source, url]) => {
      if (now - (have.get(source) ?? 0) < RANGES_MAX_AGE) return;
      try {
        const res = await fetchFn(url, { signal: AbortSignal.timeout(15_000), headers: { Accept: "application/json" } });
        const prefixes = res.ok ? readPrefixes(await res.json()) : null;
        if (!prefixes) throw new Error(`unexpected answer (${res.status})`);
        await db.run(
          "INSERT INTO bot_ranges (source, prefixes, fetched_at) VALUES (?, ?, ?) ON CONFLICT (source) DO UPDATE SET prefixes = excluded.prefixes, fetched_at = excluded.fetched_at",
          [source, JSON.stringify(prefixes), now],
        );
      } catch (err) {
        console.warn(`[essy] couldn't read the bot addresses at ${url}:`, (err as Error).message);
      }
    }),
  );
}

export type Verdict = "verified" | "fake" | "unknown";

/** Loads the lists once and returns a check for many requests. */
export async function botVerifier(db: Database, now = Date.now()): Promise<(bot: string, ip: string | null | undefined) => Verdict> {
  const rows = await db.all<{ source: string; prefixes: string; fetched_at: number }>("SELECT source, prefixes, fetched_at FROM bot_ranges");
  const lists = new Map(rows.filter((r) => now - Number(r.fetched_at) < TOO_OLD).map((r) => [r.source, JSON.parse(r.prefixes) as string[]]));
  const seen = new Map<string, Verdict>();
  return (bot, ip) => {
    const list = lists.get(BOT_LISTS[bot] ?? "");
    if (!list || !ip || !parseIp(ip)) return "unknown";
    const key = `${bot} ${ip}`;
    let v = seen.get(key);
    if (!v) seen.set(key, (v = list.some((c) => inRange(ip, c)) ? "verified" : "fake"));
    return v;
  };
}
