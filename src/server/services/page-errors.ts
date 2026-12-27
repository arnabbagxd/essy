import { cleanMessage, cleanSource } from "../../tracker/error-text";
import type { Runtime } from "../context";
import type { Database } from "../db/types";
import { isValidClientId } from "../lib/ids";
import { RateLimiter } from "../lib/rate-limit";
import { normalizePath, type IngestResult } from "./ingest";
import type { Site } from "./sites";

/**
 * Errors in the website's own scripts, as script.errors.js sends them: how often each happened per hour, page and
 * browser. No visitor is kept with them. Any script on a page can send events, so messages are cleaned again here, a
 * page counts only when the visit has a pageview of it, and a website gets a limited number of different rows a day.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MAX_ERRORS = 5;
/** Requests one visit may send in half an hour. */
const MAX_REQUESTS = 30;
const requests = new RateLimiter(30 * 60_000, 10_000);
/** Different rows a website gets per day (UTC). Errors that have a row already still count after that. */
export const MAX_ROWS_PER_DAY = 500;
/** Shorter than pages elsewhere: it's part of the table's key, which PostgreSQL limits to 2,700 bytes. */
const MAX_PATH = 300;
export const KEEP_ERRORS_MS = 90 * DAY;

/** Whether this website's visits report errors: the owner turned it on in the website's settings. */
export const errorsWanted = (site: Site): boolean => (site.settings as { errors?: boolean }).errors === true;

export async function recordPageErrors(rt: Pick<Runtime, "db">, site: Site, body: { sessionId?: string | null; errors?: unknown; hash?: boolean }, now = Date.now()): Promise<IngestResult> {
  if (!errorsWanted(site)) return { ok: false, reason: "errors_off" };
  const { sessionId } = body;
  const errors = (Array.isArray(body.errors) ? body.errors : []).filter((e): e is Record<string, unknown> => !!e && typeof e === "object").slice(0, MAX_ERRORS);
  if (!isValidClientId(sessionId) || !errors.length) return { ok: false, reason: "invalid_error" };
  const visit = `${site.id} ${sessionId}`;
  if (requests.limited(visit, MAX_REQUESTS)) return { ok: false, reason: "too_many" };
  requests.record(visit);

  // COALESCE keeps SQLite on the index of the visit's events: see SPEED_VIEWS.
  const views = await rt.db.all<{ path: string; browser: string | null }>(
    `SELECT DISTINCT e.path, s.browser FROM events e JOIN sessions s ON s.id = e.session_id
     WHERE e.session_id = ? AND s.site_id = ? AND COALESCE(e.type, '') = 'pageview' LIMIT 500`,
    [sessionId, site.id],
  );
  const viewed = new Set(views.map((v) => v.path));
  const browser = (views[0]?.browser ?? "").slice(0, 50);
  const rows = new Map<string, { message: string; path: string; source: string; hits: number }>();
  for (const e of errors) {
    let url: URL;
    try {
      url = new URL(String(e.href));
    } catch {
      continue;
    }
    const path = normalizePath(url, !!body.hash);
    const message = cleanMessage(e.message);
    if (!message || !viewed.has(path)) continue;
    // The tracker sends the source cleaned already: a path, or a host and path, with the line.
    const [, address, line] = /^(.*?)(?::(\d{1,7}))?$/s.exec(typeof e.source === "string" ? e.source.slice(0, 500) : "")!;
    const source = address ? cleanSource(address.startsWith("/") ? url.origin + address : `https://${address}`, Number(line), url.hostname) : "";
    const row = { message, path: path.slice(0, MAX_PATH), source, hits: 0 };
    const key = JSON.stringify(row);
    const kept = rows.get(key) ?? row;
    kept.hits++;
    rows.set(key, kept);
  }
  if (!rows.size) return { ok: false, reason: "unknown_page" };
  const ts = Math.floor(now / HOUR) * HOUR;
  const day = Math.floor(now / DAY) * DAY;
  // Always in the same order, so two requests can't each hold a row the other one waits for.
  await rt.db.batch(
    [...rows].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, r]) => ({
      sql: `INSERT INTO page_errors (site_id, ts, message, path, source, browser, hits, last_seen)
            SELECT CAST(? AS TEXT), CAST(? AS BIGINT), CAST(? AS TEXT), CAST(? AS TEXT), CAST(? AS TEXT), CAST(? AS TEXT), CAST(? AS BIGINT), CAST(? AS BIGINT)
            WHERE (SELECT COUNT(*) FROM page_errors WHERE site_id = ? AND ts >= ?) < ${MAX_ROWS_PER_DAY}
              OR EXISTS (SELECT 1 FROM page_errors WHERE site_id = ? AND ts = ? AND message = ? AND path = ? AND source = ? AND browser = ?)
            ON CONFLICT (site_id, ts, message, path, source, browser) DO UPDATE SET hits = page_errors.hits + excluded.hits, last_seen = excluded.last_seen`,
      params: [site.id, ts, r.message, r.path, r.source, browser, r.hits, now, site.id, day, site.id, ts, r.message, r.path, r.source, browser],
    })),
  );
  return { ok: true, visitorId: "", sessionId };
}

/** For the scheduler's daily clean-up. */
export async function deleteOldPageErrors(db: Database, now = Date.now()): Promise<void> {
  await db.run("DELETE FROM page_errors WHERE ts < ?", [now - KEEP_ERRORS_MS]);
}
