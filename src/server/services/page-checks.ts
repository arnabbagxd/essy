import type { PublicResponse, Runtime } from "../context";
import type { Database } from "../db/types";
import { crawlerByName, CRAWLERS } from "../lib/crawlers";
import { publicUrl } from "../lib/net";
import { headerNoindex, parseRobots, readPage, robotsAllow, type Robots } from "../lib/page-check";
import { CHECK_AGENT } from "./health-check";
import type { Site } from "./sites";

/**
 * The AI check-up: opens pages of the website the way an AI bot does (no scripts run) and notes four things: can bots
 * open it, can they read it, does it answer early, and how old it is. Only the website's own domain is opened, and
 * `Runtime.openPage` refuses names that lead to private addresses. Nothing of the page is kept but these facts.
 */

const AGENT = `Mozilla/5.0 (compatible; ${CHECK_AGENT}/1.0; +https://github.com/arnabbagxd/essy)`;
const MAX_BYTES = 1024 * 1024;
const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 4;
export const MAX_PAGES_PER_CHECK = 20;
/** Fewer words than this in the HTML means bots that run no scripts see next to nothing. */
export const FEW_WORDS = 50;
const OLD_MS = 365 * 86_400_000;

/** Bots that put pages into AI answers and search results. Blocking these costs visits; blocking training bots doesn't. */
export const SEARCH_BOTS = CRAWLERS.filter((c) => c.category === "ai_search" || c.name === "Googlebot" || c.name === "bingbot").map((c) => c.name);

export interface PageCheck {
  path: string;
  checked_at: number;
  /** The status the page answered with, or null when it couldn't be opened. */
  status: number | null;
  error: string | null;
  noindex: boolean;
  words: number;
  /** The page has scripts, so missing text may be added by them. */
  scripts: boolean;
  title: string | null;
  heading: string | null;
  /** A paragraph of text comes right after the main heading. */
  answers_first: boolean;
  updated_at: number | null;
  old: boolean;
  /** Search bots that robots.txt keeps away from this page. */
  blocked: string[];
  /** The page was longer than what was read, so the text facts may miss something. */
  partial: boolean;
}

const SKIP = new Set(["script", "style", "noscript", "template", "svg", "head", "nav", "footer"]);
const BLOCK = /^(p|div|li|h[1-6]|br|tr|td|section|article|main|header|ul|ol|table|blockquote|dd|dt)$/;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", hellip: "…" };
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (all, e: string) => {
    if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? all;
    const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}

/** The visible text of a page as blocks, read once from start to end so a broken page can't make it slow. */
export function readText(html: string): { blocks: { tag: string; text: string }[]; scripts: boolean } {
  const lower = html.toLowerCase();
  const blocks: { tag: string; text: string }[] = [];
  let [tag, text, scripts] = ["", "", false];
  const push = () => {
    const t = decodeEntities(text).replace(/\s+/g, " ").trim();
    if (t) blocks.push({ tag, text: t });
    text = "";
  };
  let i = 0;
  const gone = new Set<string>();
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt < 0) {
      text += html.slice(i);
      break;
    }
    text += html.slice(i, lt);
    if (lower.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      if (end < 0) break;
      i = end + 3;
      continue;
    }
    const gt = html.indexOf(">", lt);
    if (gt < 0) break;
    const m = /^<(\/?)([a-z][a-z0-9]*)/.exec(lower.slice(lt, lt + 24));
    i = gt + 1;
    if (!m) continue;
    const [, close, name] = m;
    if (name === "script") scripts = true;
    if (!close && SKIP.has(name) && html[gt - 1] !== "/" && !gone.has(name)) {
      const end = lower.indexOf(`</${name}`, i);
      // Never closed: from here on it isn't looked for again.
      if (end < 0) gone.add(name);
      else i = Math.max(i, html.indexOf(">", end) + 1);
      continue;
    }
    if (BLOCK.test(name)) {
      push();
      tag = close ? "" : name;
    }
  }
  push();
  return { blocks, scripts };
}

/** Words, counting languages without spaces by their characters. */
export function countWords(text: string): number {
  const dense = text.match(/[\u3040-\u30ff\u3400-\u9fff\u0e00-\u0e7f]/g)?.length ?? 0;
  const rest = text.replace(/[\u3040-\u30ff\u3400-\u9fff\u0e00-\u0e7f]/g, " ").match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0;
  return rest + Math.round(dense / 2);
}

export function updatedAt(html: string, headers: Record<string, string>, now: number): number | null {
  const found = [
    /"dateModified"\s*:\s*"([^"]{8,40})"/.exec(html)?.[1],
    /article:modified_time"[^>]{0,80}content="([^"]{8,40})"/.exec(html)?.[1],
    /<time[^>]{0,200}datetime="([^"]{8,40})"/i.exec(html)?.[1],
    headers["last-modified"],
  ];
  for (const f of found) {
    const t = f ? Date.parse(f) : NaN;
    // A page made fresh for each request says "now", which tells nothing about its text.
    if (t > 0 && t < now - 60_000) return t;
  }
  return null;
}

type Opened = { res: PublicResponse; url: URL } | { error: string };

function ours(site: Site, url: URL): boolean {
  const bare = (h: string) => h.toLowerCase().replace(/^www\./, "");
  return bare(url.hostname) === bare(site.domain) && !url.port;
}

export async function openOwnPage(rt: Pick<Runtime, "openPage">, site: Site, path: string): Promise<Opened> {
  if (!rt.openPage) return { error: "Essy can't open pages on this server" };
  let url = publicUrl(`https://${site.domain}`);
  if (!url) return { error: "The website's address isn't public" };
  try {
    url = new URL(path.startsWith("/") && !path.startsWith("//") ? path : `/${path.replace(/^\/+/, "")}`, url);
  } catch {
    return { error: "This isn't a page address" };
  }
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    if (!publicUrl(url.href) || !ours(site, url)) return { error: "It sends visitors to another website" };
    let res: PublicResponse;
    try {
      res = await rt.openPage(url, { "user-agent": AGENT, accept: "text/html,*/*;q=0.5" }, { timeoutMs: TIMEOUT_MS, maxBytes: MAX_BYTES });
    } catch {
      return { error: "The website didn't answer" };
    }
    const to = res.status >= 300 && res.status < 400 ? res.headers.location : undefined;
    if (!to) return { res, url };
    try {
      url = new URL(to, url);
    } catch {
      return { error: "It redirects to an address that doesn't work" };
    }
  }
  return { error: "It redirects too many times" };
}

export function judgePage(site: Site, path: string, opened: Opened, robots: Robots | null, now: number): PageCheck {
  const check: PageCheck = {
    path, checked_at: now, status: null, error: null, noindex: false, words: 0, scripts: false, title: null, heading: null,
    answers_first: false, updated_at: null, old: false, blocked: robots ? SEARCH_BOTS.filter((b) => !robotsAllow(robots, b, path)) : [], partial: false,
  };
  if ("error" in opened) return { ...check, error: opened.error };
  const { res } = opened;
  check.status = res.status;
  if (res.status >= 400) return check;
  const facts = readPage(res.body, site.id, res.truncated);
  const { blocks, scripts } = readText(res.body);
  check.noindex = facts.noindex || headerNoindex(res.headers["x-robots-tag"]);
  check.words = countWords(blocks.map((b) => b.text).join(" "));
  check.scripts = scripts;
  check.partial = res.truncated;
  const title = /<title[^>]{0,200}>([^<]{1,300})/i.exec(res.body)?.[1];
  check.title = title ? decodeEntities(title).replace(/\s+/g, " ").trim() : null;
  const h1 = blocks.findIndex((b) => b.tag === "h1");
  check.heading = h1 >= 0 ? blocks[h1].text.slice(0, 300) : null;
  const after = blocks.slice(h1 + 1);
  const nextHeading = after.findIndex((b) => /^h[1-6]$/.test(b.tag));
  check.answers_first = after.slice(0, nextHeading < 0 ? 6 : Math.min(nextHeading, 6)).some((b) => countWords(b.text) >= 12);
  check.updated_at = updatedAt(res.body, res.headers, now);
  check.old = check.updated_at !== null && now - check.updated_at > OLD_MS;
  return check;
}

/** Null when there's no telling, so a hiccup is never reported as "blocked" or "open". */
export async function readRobots(rt: Pick<Runtime, "openPage">, site: Site): Promise<{ robots: Robots; text: string } | null> {
  const opened = await openOwnPage(rt, site, "/robots.txt");
  if ("error" in opened) return null;
  if (opened.res.status >= 500) return null;
  const text = opened.res.status >= 400 || /^\s*</.test(opened.res.body) ? "" : opened.res.body;
  return { robots: parseRobots(text), text };
}

/** `obey`: for looks nobody asked for by hand, pages that robots.txt keeps Essy away from aren't opened. */
export async function checkPages(rt: Runtime, site: Site, paths: string[], now = Date.now(), opts: { obey?: boolean } = {}): Promise<PageCheck[]> {
  const robots = await readRobots(rt, site);
  const out: PageCheck[] = [];
  // One after another, so a small website doesn't notice.
  for (const path of [...new Set(paths)].slice(0, MAX_PAGES_PER_CHECK)) {
    const away = opts.obey && robots && !robotsAllow(robots.robots, CHECK_AGENT, path);
    out.push(judgePage(site, path, away ? { error: "robots.txt asks Essy not to open this page" } : await openOwnPage(rt, site, path), robots?.robots ?? null, now));
  }
  if (out.length) {
    await rt.db.batch(
      out.map((c) => ({
        sql: "INSERT INTO page_checks (site_id, path, checked_at, result) VALUES (?, ?, ?, ?) ON CONFLICT (site_id, path) DO UPDATE SET checked_at = excluded.checked_at, result = excluded.result",
        params: [site.id, c.path, now, JSON.stringify(c)],
      })),
    );
  }
  return out;
}

export async function savedChecks(db: Database, siteId: string): Promise<PageCheck[]> {
  const rows = await db.all<{ result: string }>("SELECT result FROM page_checks WHERE site_id = ? ORDER BY checked_at DESC, path LIMIT 500", [siteId]);
  return rows.map((r) => JSON.parse(r.result) as PageCheck);
}

export const isSearchBot = (bot: string) => SEARCH_BOTS.includes(bot) || crawlerByName(bot)?.category === "ai_user";
