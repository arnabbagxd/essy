import type { Runtime } from "../context";
import type { Database } from "../db/types";
import { decryptString, encryptString } from "../lib/crypto";
import { randomId } from "../lib/ids";
import { getSecret } from "./instance";
import { getSite, type Site } from "./sites";

/**
 * What AI apps say about the brand. The owner writes questions; Essy asks them through DataForSEO, with the owner's own
 * account, and keeps every full answer with its sources. AI answers change from one time to the next, so results are
 * always shown with how many answers they come from and a likely range. A check that failed says nothing either way.
 */

const API = "https://api.dataforseo.com/v3";
export const SERVICES = {
  chatgpt: { name: "ChatGPT", path: "/ai_optimization/chat_gpt/llm_scraper/live/advanced" },
  gemini: { name: "Gemini", path: "/ai_optimization/gemini/llm_scraper/live/advanced" },
  google_ai_mode: { name: "Google AI Mode", path: "/serp/google/ai_mode/live/advanced" },
} as const;
export type Service = keyof typeof SERVICES;
export const isService = (v: unknown): v is Service => typeof v === "string" && Object.hasOwn(SERVICES, v);
export const MAX_QUESTIONS = 20;
export const MAX_REPEATS = 5;
/** What one check is expected to cost, in millionths of a dollar. The provider reports the real price with each answer. */
export const EXPECTED_MICROS = 4_000;
const TIMEOUT_MS = 130_000;
const STUCK_MS = 10 * 60_000;
const AT_ONCE = 4;

export interface AnswerConfig {
  brand: string;
  /** Other ways people write the brand. */
  aliases: string[];
  competitors: string[];
  services: Service[];
  repeats: number;
  /** Nothing is asked once this much was spent in a calendar month (UTC), in millionths of a dollar. */
  monthly_limit_micros: number;
  location_code: number;
  language_code: string;
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export const defaultConfig = (site: Site): AnswerConfig => ({
  brand: site.name || site.domain, aliases: [], competitors: [], services: ["chatgpt", "gemini", "google_ai_mode"], repeats: 3,
  monthly_limit_micros: 5_000_000, location_code: 2840, language_code: "en",
});

export async function answerSettings(db: Database, site: Site): Promise<{ config: AnswerConfig; connected: boolean }> {
  const row = await db.first<{ config: string; secret: string | null }>("SELECT config, secret FROM answer_settings WHERE site_id = ?", [site.id]);
  return { config: { ...defaultConfig(site), ...(row ? (JSON.parse(row.config) as Partial<AnswerConfig>) : {}) }, connected: !!row?.secret };
}

/** `login` and `password` are the provider's API login. Undefined keeps the saved one, null forgets it. */
export async function saveAnswerSettings(rt: Runtime, site: Site, config: AnswerConfig, key?: { login: string; password: string } | null) {
  const secret = key ? await encryptString(await getSecret(rt), JSON.stringify(key)) : null;
  await rt.db.run(
    `INSERT INTO answer_settings (site_id, config, secret) VALUES (?, ?, ?)
     ON CONFLICT (site_id) DO UPDATE SET config = excluded.config${key === undefined ? "" : ", secret = excluded.secret"}`,
    [site.id, JSON.stringify(config), secret],
  );
}

const monthStart = (now: number) => {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
};

/** Spent this month, counting what's still waiting at its expected price. */
export async function spent(db: Database, siteId: string, now = Date.now()): Promise<number> {
  const r = await db.first<{ s: number }>(
    `SELECT SUM(CASE WHEN status IN ('waiting', 'running') THEN ${EXPECTED_MICROS} ELSE cost_micros END) AS s FROM answers WHERE site_id = ? AND ts >= ?`,
    [siteId, monthStart(now)],
  );
  return Number(r?.s) || 0;
}

export class AnswerError extends Error {}

export async function startRun(rt: Runtime, site: Site, now = Date.now()) {
  const { config, connected } = await answerSettings(rt.db, site);
  if (!connected) throw new AnswerError("Connect a DataForSEO account first");
  const questions = await rt.db.all<{ id: string; text: string }>("SELECT id, text FROM answer_questions WHERE site_id = ? ORDER BY created_at, id LIMIT ?", [site.id, MAX_QUESTIONS]);
  if (!questions.length) throw new AnswerError("Add a question first");
  if (!config.services.length) throw new AnswerError("Choose at least one AI app");
  if (await rt.db.first("SELECT 1 AS x FROM answers WHERE site_id = ? AND status IN ('waiting', 'running') LIMIT 1", [site.id])) throw new AnswerError("A check is already running");
  const count = questions.length * config.services.length * config.repeats;
  const left = config.monthly_limit_micros - (await spent(rt.db, site.id, now));
  if (count * EXPECTED_MICROS > left) throw new AnswerError(`This check would cost about $${((count * EXPECTED_MICROS) / 1e6).toFixed(2)}, and $${(Math.max(0, left) / 1e6).toFixed(2)} of this month's limit is left`);
  const run = randomId();
  await rt.db.batch(
    questions.flatMap((q) =>
      config.services.flatMap((service) =>
        Array.from({ length: config.repeats }, () => ({
          sql: "INSERT INTO answers (id, site_id, run_id, question_id, question, service, status, ts) VALUES (?, ?, ?, ?, ?, ?, 'waiting', ?)",
          params: [randomId(), site.id, run, q.id, q.text, service, now],
        })),
      ),
    ),
  );
  return { run_id: run, count };
}

export interface Source {
  title: string;
  url: string;
  domain: string;
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** The answer and its sources from the provider's reply. Throws when the reply holds no answer. */
export function readReply(service: Service, json: unknown): { answer: string; sources: Source[]; cost: number } {
  const root = json as { status_code?: number; status_message?: string; cost?: number; tasks?: { status_code?: number; status_message?: string; cost?: number; result?: Record<string, unknown>[] | null }[] };
  const task = root?.tasks?.[0];
  if (root?.status_code !== 20000 || task?.status_code !== 20000) throw new AnswerError(text(task?.status_message ?? root?.status_message, 300) || "The provider sent no answer");
  const result = task.result?.[0];
  let answer = "";
  let raw: unknown[] = [];
  if (service === "google_ai_mode") {
    for (const item of (result?.items as { type?: string; markdown?: unknown; references?: unknown[]; items?: { references?: unknown[] | null }[] | null }[] | undefined) ?? []) {
      if (item?.type !== "ai_overview") continue;
      answer = [answer, text(item.markdown, 50_000)].filter(Boolean).join("\n\n");
      raw.push(...(item.references ?? []), ...(item.items ?? []).flatMap((i) => i?.references ?? []));
    }
  } else {
    answer = text(result?.markdown, 50_000);
    raw = (result?.sources as unknown[] | null) ?? [];
  }
  if (!answer.trim()) throw new AnswerError("The AI app gave no answer");
  const sources = new Map<string, Source>();
  for (const s of raw as { url?: unknown; title?: unknown; domain?: unknown }[]) {
    const url = text(s?.url, 1000);
    if (!/^https?:\/\//i.test(url) || sources.has(url) || sources.size >= 50) continue;
    sources.set(url, { url, title: text(s.title, 300), domain: text(s.domain, 200).toLowerCase().replace(/^www\./, "") });
  }
  return { answer, sources: [...sources.values()], cost: Math.round((Number(task.cost ?? root.cost) || 0) * 1e6) };
}

/** Where a name first appears as a word of its own, or -1. */
export function firstMention(answer: string, name: string): number {
  const needle = name.trim().toLowerCase();
  if (!needle) return -1;
  const hay = answer.toLowerCase();
  const letter = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
  for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + 1)) {
    if (!letter(hay[i - 1]) && !letter(hay[i + needle.length])) return i;
  }
  return -1;
}

export function analyse(answer: string, sources: Source[], config: Pick<AnswerConfig, "brand" | "aliases" | "competitors">, domain: string) {
  // Links aren't the AI naming someone: only what a reader sees counts.
  const shown = answer.replace(/!?\[([^\]\n]{0,300})\]\([^)\s]{0,2000}\)/g, "$1").replace(/https?:\/\/\S+/g, " ");
  const at = (names: string[]) => {
    const found = names.map((x) => firstMention(shown, x)).filter((i) => i >= 0);
    return found.length ? Math.min(...found) : -1;
  };
  const own = at([config.brand, ...config.aliases]);
  const others = config.competitors.map((name) => ({ name, at: at([name]) })).filter((c) => c.at >= 0).sort((a, b) => a.at - b.at);
  const bare = domain.toLowerCase().replace(/^www\./, "");
  return {
    mentioned: own >= 0,
    cited: sources.some((s) => s.domain === bare || s.domain.endsWith(`.${bare}`)),
    place: own >= 0 ? 1 + others.filter((c) => c.at < own).length : null,
    brands: others.map((c) => c.name),
  };
}

async function ask(service: Service, question: string, config: AnswerConfig, key: { login: string; password: string }, fetchFn: FetchFn) {
  const bytes = new TextEncoder().encode(`${key.login}:${key.password}`);
  const res = await fetchFn(API + SERVICES[service].path, {
    method: "POST",
    headers: { Authorization: `Basic ${btoa(String.fromCharCode(...bytes))}`, "Content-Type": "application/json" },
    // The provider decodes "%" and "+" in a question.
    body: JSON.stringify([{ keyword: question.replace(/%/g, "%25").replace(/\+/g, "%2B"), location_code: config.location_code, language_code: config.language_code, ...(service === "chatgpt" ? { force_web_search: true } : {}) }]),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 401) throw new AnswerError("DataForSEO didn't accept the login");
  if (res.status === 402) throw new AnswerError("The DataForSEO account has no money left");
  if (!res.ok) throw new AnswerError(`DataForSEO answered with error ${res.status}`);
  return readReply(service, await res.json());
}

/** Asks waiting questions until `until`. Each is claimed first, so two runs at once never pay twice for one. */
export async function workOnAnswers(rt: Runtime, opts: { now?: number; until?: number; fetchFn?: FetchFn; siteId?: string } = {}): Promise<number> {
  const now = opts.now ?? Date.now();
  const until = opts.until ?? Date.now() + 40_000;
  // A server that stopped in the middle: it may have been paid for, so it isn't asked again.
  await rt.db.run(`UPDATE answers SET status = 'failed', error = 'Essy was restarted during this check', cost_micros = ${EXPECTED_MICROS} WHERE status = 'running' AND ts < ?`, [now - STUCK_MS]);
  const cache = new Map<string, { site: Site; config: AnswerConfig; key: { login: string; password: string } } | null>();
  const forSite = async (id: string) => {
    if (!cache.has(id)) {
      const site = await getSite(rt.db, id);
      const row = await rt.db.first<{ secret: string | null }>("SELECT secret FROM answer_settings WHERE site_id = ?", [id]);
      let key: { login: string; password: string } | null = null;
      try {
        if (row?.secret) key = JSON.parse(await decryptString(await getSecret(rt), row.secret));
      } catch {
        /* the secret changed: treated as not connected */
      }
      cache.set(id, site && key ? { site, config: (await answerSettings(rt.db, site)).config, key } : null);
    }
    return cache.get(id)!;
  };
  let done = 0;
  while (Date.now() < until) {
    const rows = await rt.db.all<{ id: string; site_id: string; question: string; service: Service }>(
      `SELECT id, site_id, question, service FROM answers WHERE status = 'waiting'${opts.siteId ? " AND site_id = ?" : ""} ORDER BY ts, id LIMIT ${AT_ONCE}`,
      opts.siteId ? [opts.siteId] : [],
    );
    if (!rows.length) break;
    for (const r of rows) await forSite(r.site_id);
    await Promise.all(
      rows.map(async (r) => {
        const { changes } = await rt.db.run("UPDATE answers SET status = 'running', ts = ? WHERE id = ? AND status = 'waiting'", [Math.max(now, Date.now()), r.id]);
        if (!changes) return;
        const s = cache.get(r.site_id);
        try {
          if (!s) throw new AnswerError("Connect DataForSEO again");
          const reply = await ask(r.service, r.question, s.config, s.key, opts.fetchFn ?? fetch);
          const seen = analyse(reply.answer, reply.sources, s.config, s.site.domain);
          await rt.db.run("UPDATE answers SET status = 'done', answer = ?, sources = ?, mentioned = ?, cited = ?, place = ?, brands = ?, cost_micros = ? WHERE id = ?", [
            reply.answer, JSON.stringify(reply.sources), seen.mentioned ? 1 : 0, seen.cited ? 1 : 0, seen.place, JSON.stringify(seen.brands), reply.cost, r.id,
          ]);
          done++;
        } catch (err) {
          const message = err instanceof AnswerError ? err.message : "The AI app took too long or couldn't be reached";
          // It may have been charged: counted at the expected price, so the monthly limit holds.
          const charged = err instanceof AnswerError && /login|money left|Connect/.test(message) ? 0 : EXPECTED_MICROS;
          await rt.db.run("UPDATE answers SET status = 'failed', error = ?, cost_micros = ? WHERE id = ?", [message.slice(0, 300), charged, r.id]);
        }
      }),
    );
  }
  return done;
}

/** The range that likely holds the true share, 95 times out of 100 (Wilson score interval). */
export function likelyRange(yes: number, total: number): { share: number; low: number; high: number; total: number } | null {
  if (!total) return null;
  const z = 1.96;
  const p = yes / total;
  const d = 1 + (z * z) / total;
  const mid = (p + (z * z) / (2 * total)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total))) / d;
  return { share: p, low: Math.max(0, mid - half), high: Math.min(1, mid + half), total };
}

export async function answerReport(db: Database, site: Site, from: number, to: number) {
  const { config, connected } = await answerSettings(db, site);
  const [rows, questions] = await Promise.all([
    db.all<{ question_id: string; question: string; service: Service; status: string; mentioned: number | null; cited: number | null; place: number | null; brands: string | null; ts: number }>(
      "SELECT question_id, question, service, status, mentioned, cited, place, brands, ts FROM answers WHERE site_id = ? AND ts >= ? AND ts < ? ORDER BY ts DESC LIMIT 20000",
      [site.id, from, to],
    ),
    db.all<{ id: string; text: string; created_at: number }>("SELECT id, text, created_at FROM answer_questions WHERE site_id = ? ORDER BY created_at, id", [site.id]),
  ]);
  const good = rows.filter((r) => r.status === "done").map((r) => ({ ...r, brands: JSON.parse(r.brands || "[]") as string[] }));
  const share = (list: typeof good, yes: (r: (typeof good)[number]) => boolean) => likelyRange(list.filter(yes).length, list.length);
  return {
    connected,
    brand: config.brand,
    mentioned: share(good, (r) => !!r.mentioned),
    cited: share(good, (r) => !!r.cited),
    failed: rows.filter((r) => r.status === "failed").length,
    waiting: rows.filter((r) => r.status === "waiting" || r.status === "running").length,
    last: rows[0] ? Number(rows[0].ts) : null,
    brands: [{ name: config.brand, own: true, range: share(good, (r) => !!r.mentioned) }, ...config.competitors.map((name) => ({ name, own: false, range: share(good, (r) => r.brands.includes(name)) }))]
      .sort((a, b) => (b.range?.share ?? 0) - (a.range?.share ?? 0)),
    services: config.services.map((s) => ({ service: s, name: SERVICES[s].name, range: share(good.filter((r) => r.service === s), (r) => !!r.mentioned) })),
    questions: questions.map((q) => {
      const own = good.filter((r) => r.question_id === q.id);
      return { id: q.id, text: q.text, range: share(own, (r) => !!r.mentioned), cited: share(own, (r) => !!r.cited), services: Object.fromEntries(config.services.map((s) => [s, share(own.filter((r) => r.service === s), (r) => !!r.mentioned)])) };
    }),
  };
}
