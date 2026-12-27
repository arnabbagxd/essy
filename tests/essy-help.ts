import type { Runtime } from "../src/server/context";
import { encryptString } from "../src/server/lib/crypto";
import { getSecret, setInstanceValue } from "../src/server/services/instance";

/** Connects an active Essy Pro plan without asking anyone. It's remembered for an hour. */
export async function givePro(rt: Runtime, plan: Record<string, unknown> = {}) {
  rt.config.proUrl = "https://pro.test";
  await setInstanceValue(rt.db, "pro_key", await encryptString(await getSecret(rt), "test-pro-key"));
  await setInstanceValue(rt.db, "pro_plan", JSON.stringify({ at: Date.now(), plan: { active: true, trial: false, fixes_left: 20, fixes_total: 20, renews_at: null, ...plan } }));
}

/** 40 visits from an AI app that all left `page` without a goal, and one goal elsewhere: Essy finds "no_goal" there. */
export async function aiVisitsWithoutGoal(rt: Runtime, siteId: string, page = "/compare", now = Date.now()) {
  const ts = now - 3 * 86_400_000;
  await rt.db.batch([
    ...Array.from({ length: 40 }, (_, i) => ({
      sql: "INSERT INTO sessions (id, site_id, visitor_id, started_at, last_seen_at, entry_page, source, channel) VALUES (?, ?, ?, ?, ?, ?, 'ChatGPT', 'AI')",
      params: [`${siteId}-${page}-${i}`, siteId, `v${i}`, ts + i, ts + i, page],
    })),
    { sql: "INSERT INTO events (id, site_id, session_id, visitor_id, ts, type, name) VALUES (?, ?, 'x', 'x', ?, 'goal', 'signup')", params: [`${siteId}-${page}-goal`, siteId, ts] },
  ]);
}

/** A page opened by `rt.openPage`, by path. */
export const pagesAt = (pages: Record<string, { status?: number; body?: string; headers?: Record<string, string> }>): NonNullable<Runtime["openPage"]> =>
  async (url) => {
    const p = pages[url.pathname];
    return { status: p ? (p.status ?? 200) : 404, headers: p?.headers ?? {}, body: p?.body ?? "", truncated: false, certificateEnds: null };
  };
