import type { Runtime } from "../context";
import { decryptString, encryptString } from "../lib/crypto";
import { publicHttpsUrl } from "../lib/net";
import type { Finding, Proposal } from "./fixes";
import { getInstanceValue, getSecret, setInstanceValue } from "./instance";

/**
 * Essy Pro runs on Essy's own servers: it writes the changes. This app only holds the key and asks. It sends one page's
 * public text and that page's numbers, and never anything about visitors, customers or payments.
 */

const KEY = "pro_key";
const PLAN = "pro_plan";
const FRESH_MS = 3_600_000;
/** When the Pro server can't be reached, a plan that was active stays so for this long. */
const GRACE_MS = 3 * 86_400_000;

export interface Plan {
  active: boolean;
  fixes_left: number;
  fixes_total: number;
  renews_at: number | null;
  /** The trial: a few fixes before paying. */
  trial: boolean;
}
type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;
export class ProError extends Error {}

export const proUrl = (rt: Runtime): string | null => rt.config.proUrl || null;

async function call<T>(rt: Runtime, path: string, key: string | null, body: unknown, fetchFn: FetchFn, timeoutMs = 20_000): Promise<T> {
  const base = proUrl(rt);
  if (!base) throw new ProError("Essy Pro isn't open yet");
  let res: Response;
  try {
    res = await fetchFn(base.replace(/\/$/, "") + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ProError("Essy Pro can't be reached right now. Try again in a few minutes.");
  }
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !json) throw new ProError(json?.error?.slice(0, 300) || `Essy Pro answered with error ${res.status}`);
  return json;
}

async function savedKey(rt: Runtime): Promise<string | null> {
  const raw = await getInstanceValue(rt.db, KEY);
  if (!raw) return null;
  try {
    return await decryptString(await getSecret(rt), raw);
  } catch {
    return null;
  }
}

export async function saveProKey(rt: Runtime, key: string, fetchFn: FetchFn = fetch): Promise<Plan> {
  const plan = await call<Plan>(rt, "/v1/plan", key, undefined, fetchFn);
  await setInstanceValue(rt.db, KEY, await encryptString(await getSecret(rt), key));
  await setInstanceValue(rt.db, PLAN, JSON.stringify({ at: Date.now(), plan }));
  return plan;
}
export async function forgetProKey(rt: Runtime) {
  await rt.db.run("DELETE FROM instance WHERE key IN (?, ?)", [KEY, PLAN]);
}

export async function getPlan(rt: Runtime, opts: { fresh?: boolean; fetchFn?: FetchFn; now?: number } = {}): Promise<Plan | null> {
  const key = await savedKey(rt);
  if (!key || !proUrl(rt)) return null;
  const now = opts.now ?? Date.now();
  const saved = JSON.parse((await getInstanceValue(rt.db, PLAN)) || "null") as { at: number; plan: Plan } | null;
  if (saved && !opts.fresh && now - saved.at < FRESH_MS) return saved.plan;
  try {
    const plan = await call<Plan>(rt, "/v1/plan", key, undefined, opts.fetchFn ?? fetch, 8_000);
    await setInstanceValue(rt.db, PLAN, JSON.stringify({ at: now, plan }));
    return plan;
  } catch {
    return saved && now - saved.at < GRACE_MS ? saved.plan : null;
  }
}

/** Paying: a trial key is active too until its fix is used, and doesn't open what's for paying customers. */
export async function hasPro(rt: Runtime): Promise<boolean> {
  const plan = await getPlan(rt);
  return !!plan?.active && !plan.trial;
}

/** Where to pay, or to change or end the subscription. With a saved key, that key becomes the paid one. */
export async function billingLink(rt: Runtime, what: "checkout" | "portal", fetchFn: FetchFn = fetch): Promise<string> {
  const key = await savedKey(rt);
  if (!key && what === "portal" && proUrl(rt)) throw new ProError("Connect Essy Pro first");
  const { url } = await call<{ url?: unknown }>(rt, `/v1/${what}`, key, {}, fetchFn);
  // A person is sent there: only to a real https address.
  const to = publicHttpsUrl(url);
  if (!to) throw new ProError("Essy Pro sent an address Essy doesn't trust");
  // The plan is asked for again once they're back.
  await rt.db.run("DELETE FROM instance WHERE key = ?", [PLAN]);
  return to.href;
}

/** Only what an exact, safe change needs passes: a few changes of plain text that's on the page. */
export function cleanProposal(raw: unknown, pageText: string | null): Proposal {
  const p = raw as { summary?: unknown; changes?: unknown };
  const changes = (Array.isArray(p?.changes) ? p.changes : [])
    .map((c: { from?: unknown; to?: unknown }) => ({ from: typeof c?.from === "string" ? c.from.trim() : "", to: typeof c?.to === "string" ? c.to.trim() : "" }))
    .filter((c) => c.from && c.to && c.from !== c.to);
  if (!changes.length || changes.length > 10) throw new ProError("A fix needs between 1 and 10 changes, each with the text now and the new text");
  if (changes.some((c) => c.from.length > 5000 || c.to.length > 5000)) throw new ProError("One of the changes is too long");
  const flat = (s: string) => s.replace(/\s+/g, " ");
  if (pageText !== null) {
    const missing = changes.find((c) => !flat(pageText).includes(flat(c.from)));
    if (missing) throw new ProError(`These words aren't on the page: "${missing.from.slice(0, 80)}"`);
  }
  return { summary: typeof p?.summary === "string" ? p.summary.trim().slice(0, 1000) : "", changes };
}

export async function writeFix(rt: Runtime, input: { finding: Finding; title: string | null; blocks: { tag: string; text: string }[] }, fetchFn: FetchFn = fetch): Promise<Proposal> {
  const key = await savedKey(rt);
  if (!key) throw new ProError("Connect Essy Pro first");
  const { rule, page, title, reason, steps } = input.finding;
  const blocks = input.blocks.slice(0, 400).map((b) => ({ tag: b.tag, text: b.text.slice(0, 3000) }));
  const raw = await call<unknown>(rt, "/v1/fixes", key, { finding: { rule, page, title, reason, steps }, page_title: input.title, blocks }, fetchFn, 180_000);
  await rt.db.run("DELETE FROM instance WHERE key = ?", [PLAN]);
  return cleanProposal(raw, [input.title ?? "", ...blocks.map((b) => b.text)].join(" "));
}
