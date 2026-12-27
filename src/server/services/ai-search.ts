import type { Runtime } from "../context";
import { queriesLeft, SYNC_QUERIES } from "../db/query-budget";
import type { Database, SqlValue, Statement } from "../db/types";
import { accessToken, GoogleError, googleJson, type GoogleCredentials } from "../lib/google";
import { dayStart } from "./imports";
import { getSearchConsole, GSC_SCOPE, pagePath, searchConsoleCredentials, SearchConsoleError, type SearchConsoleRow, type SyncBudget } from "./search-console";
import { getSite, type Site } from "./sites";

/**
 * How often each page was shown inside Google's AI answers, and clicked there. It uses the website's Search Console
 * connection and the same report with `scope: "generativeAi"`. Google gives no position for these, and its normal
 * numbers already include them, so the two are never added together.
 */

const API = "https://searchconsole.googleapis.com/webmasters/v3";
/** Google has no AI numbers from before this day. */
export const AI_SEARCH_START = "2026-05-18";
const DAY = 86_400_000;
const RECENT_EVERY_MS = 6 * 3_600_000;
const ROWS_PER_DAY = 10_000;
const ROWS_PER_INSERT = 18; // 5 parameters each
/** What visiting a website costs a scheduled run besides the days it writes. */
const VISIT_COST = 3;

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export interface AiSearchSync {
  site_id: string;
  property: string;
  oldest: string | null;
  newest: string | null;
  synced_at: number | null;
  last_error: string | null;
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDays = (date: string, n: number) => isoDay(Date.parse(date) + n * DAY);

export function getAiSearchSync(db: Database, siteId: string) {
  return db.first<AiSearchSync>("SELECT * FROM ai_search_sync WHERE site_id = ?", [siteId]);
}

interface Row {
  keys?: string[];
  clicks?: number;
  impressions?: number;
}

async function fetchDay(creds: GoogleCredentials, property: string, date: string, fetchFn: FetchFn): Promise<Row[]> {
  const token = await accessToken(creds, GSC_SCOPE, fetchFn);
  const res = await googleJson<{ rows?: Row[] }>(
    `${API}/sites/${encodeURIComponent(property)}/searchAnalytics/query`,
    token,
    { startDate: date, endDate: date, dimensions: ["page"], type: "web", scope: "generativeAi", dataState: "all", rowLimit: ROWS_PER_DAY },
    fetchFn,
    { oauth: creds.type === "oauth" },
  );
  return res.rows ?? [];
}

function dayStatements(site: Site, date: string, rows: Row[]): Statement[] {
  const ts = dayStart(site, date);
  const pages = new Map<string, { clicks: number; impressions: number }>();
  for (const r of rows) {
    const url = r.keys?.[0];
    if (!url) continue;
    const page = pagePath(url);
    const p = pages.get(page) ?? { clicks: 0, impressions: 0 };
    p.clicks += Math.max(0, Math.round(r.clicks ?? 0));
    p.impressions += Math.max(0, Math.round(r.impressions ?? 0));
    pages.set(page, p);
  }
  const cells = [...pages];
  const out: Statement[] = [{ sql: "DELETE FROM ai_search_stats WHERE site_id = ? AND ts = ?", params: [site.id, ts] }];
  for (let i = 0; i < cells.length; i += ROWS_PER_INSERT) {
    const part = cells.slice(i, i + ROWS_PER_INSERT);
    const params: SqlValue[] = [];
    for (const [page, p] of part) params.push(site.id, ts, page, p.clicks, p.impressions);
    out.push({ sql: `INSERT INTO ai_search_stats (site_id, ts, page, clicks, impressions) VALUES ${part.map(() => "(?, ?, ?, ?, ?)").join(", ")}`, params });
  }
  return out;
}

/** One round for a website: the last days every 6 hours, since Google revises them, then older days. */
export async function syncAiSearch(
  rt: Runtime,
  site: Site,
  connection: SearchConsoleRow,
  opts: { now?: number; fetchFn?: FetchFn; maxDays?: number; budget?: SyncBudget } = {},
): Promise<{ days: number; stopped: boolean }> {
  const now = opts.now ?? Date.now();
  const fetchFn = opts.fetchFn ?? fetch;
  const maxDays = opts.maxDays ?? 4;
  const budget = opts.budget ?? { left: Infinity, wrote: false };
  const saved = await getAiSearchSync(rt.db, site.id);
  // Another property means other numbers: start again.
  const same = saved?.property === connection.property;
  let oldest = same ? saved.oldest : null;
  let newest = same ? saved.newest : null;
  let syncedAt = same && saved.synced_at ? Number(saved.synced_at) : null;
  if (saved && !same) await rt.db.run("DELETE FROM ai_search_stats WHERE site_id = ?", [site.id]);

  const yesterday = isoDay(now - DAY);
  const days: { date: string; recent: boolean }[] = [];
  if (!newest || !syncedAt || now - syncedAt > RECENT_EVERY_MS) {
    const from = newest ? addDays(newest, -2) : addDays(yesterday, -2);
    for (let d = from < AI_SEARCH_START ? AI_SEARCH_START : from; d <= yesterday && days.length < maxDays; d = addDays(d, 1)) days.push({ date: d, recent: true });
  } else {
    for (let d = addDays(oldest ?? newest, -1); d >= AI_SEARCH_START && days.length < maxDays; d = addDays(d, -1)) days.push({ date: d, recent: false });
  }

  let error: string | null = null;
  let failure: unknown;
  let done = 0;
  let stopped = false;
  try {
    const creds = days.length ? await searchConsoleCredentials(rt, connection) : null;
    for (const { date, recent } of days) {
      if (budget.wrote && budget.left <= 0) {
        stopped = true;
        break;
      }
      const statements = dayStatements(site, date, await fetchDay(creds!, connection.property, date, fetchFn));
      // The first day of a run is written even when it's larger, so one big day can't hold this up for ever.
      if (budget.wrote && statements.length > budget.left) {
        stopped = true;
        break;
      }
      await rt.db.batch(statements);
      budget.left -= statements.length;
      budget.wrote = true;
      done++;
      if (!oldest || date < oldest) oldest = date;
      if (!newest || date > newest) newest = date;
      if (recent && date === yesterday) syncedAt = now;
    }
  } catch (err) {
    failure = err;
    error = (err instanceof Error ? err.message : String(err)).slice(0, 500);
  }
  await rt.db.run(
    `INSERT INTO ai_search_sync (site_id, property, oldest, newest, synced_at, last_error) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (site_id) DO UPDATE SET property = excluded.property, oldest = excluded.oldest, newest = excluded.newest,
       synced_at = excluded.synced_at, last_error = excluded.last_error`,
    [site.id, connection.property, oldest, newest, syncedAt, error],
  );
  if (failure) throw failure;
  return { days: done, stopped };
}

/** Called by the scheduler, with the budget all syncs of a run share. Each run starts from a different website, so none waits behind the others. */
export async function syncAllAiSearch(rt: Runtime, now = Date.now(), budget: SyncBudget = { left: 600, wrote: false }) {
  const rows = await rt.db.all<SearchConsoleRow>("SELECT * FROM search_console ORDER BY site_id");
  const start = rows.length ? Math.floor(now / 600_000) % rows.length : 0;
  for (let i = 0; i < rows.length && budget.left > 0 && queriesLeft(rt) >= SYNC_QUERIES; i++) {
    const row = rows[(start + i) % rows.length];
    budget.left -= VISIT_COST;
    const site = await getSite(rt.db, row.site_id);
    if (!site) continue;
    try {
      if ((await syncAiSearch(rt, site, row, { now, budget })).stopped) break;
    } catch (err) {
      if (!(err instanceof GoogleError || err instanceof SearchConsoleError)) console.error(`[essy] Google AI sync for ${site.id} failed:`, err);
    }
  }
}

/** Whether Google's AI numbers can be shown, so a missing connection is never shown as 0. */
export async function aiSearchState(db: Database, siteId: string) {
  const [connection, sync] = await Promise.all([getSearchConsole(db, siteId), getAiSearchSync(db, siteId)]);
  return {
    connected: !!connection,
    ready: !!connection && !!sync?.newest,
    oldest: sync?.oldest ?? null,
    newest: sync?.newest ?? null,
    last_error: sync?.last_error ?? connection?.last_error ?? null,
  };
}

/** Views and clicks in Google's AI answers per page, most seen first. */
export async function aiSearchPages(db: Database, siteId: string, from: number, to: number, limit = 1000) {
  const rows = await db.all<{ page: string; clicks: number; impressions: number }>(
    `SELECT page, SUM(clicks) AS clicks, SUM(impressions) AS impressions FROM ai_search_stats
     WHERE site_id = ? AND ts >= ? AND ts < ? GROUP BY page ORDER BY impressions DESC, page LIMIT ?`,
    [siteId, from, to, limit],
  );
  return rows.map((r) => ({ page: r.page, clicks: Number(r.clicks), impressions: Number(r.impressions) }));
}
