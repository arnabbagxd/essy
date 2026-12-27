import type { Runtime } from "../context";
import { queriesLeft } from "../db/query-budget";
import type { Database, Statement } from "../db/types";
import { crawlerByName } from "../lib/crawlers";
import { aiSearchPages, aiSearchState } from "./ai-search";
import { leaveAlone } from "./health-check";
import { checkPages, MAX_PAGES_PER_CHECK } from "./page-checks";
import { getSite, type Site } from "./sites";
import { attributionColumn, includesRevenue, type StatsQuery } from "./stats";

/**
 * What AI did for each page, side by side: bots that read it, views in Google's AI answers, visits from AI apps, and
 * what those visitors did. These are four separate counts. They don't follow the same people, so nothing here divides
 * one by another except where both come from the same source.
 */
export interface PageSignals {
  page: string;
  visits: number;
  ai_visits: number;
  /** Visits from AI that reached a goal. */
  ai_goals: number;
  revenue: number;
  ai_revenue: number;
  bot_reads: number;
  bot_blocked: number;
  bot_errors: number;
  /** Null when Google isn't connected. */
  google_ai_views: number | null;
  google_ai_clicks: number | null;
}

const empty = (page: string, google: boolean): PageSignals => ({
  page, visits: 0, ai_visits: 0, ai_goals: 0, revenue: 0, ai_revenue: 0, bot_reads: 0, bot_blocked: 0, bot_errors: 0,
  google_ai_views: google ? 0 : null, google_ai_clicks: google ? 0 : null,
});

export async function pageSignals(db: Database, q: StatsQuery, range: { from: number; to: number } = q.range) {
  const { from, to } = range;
  const id = q.site.id;
  const attr = attributionColumn(q.site, q.attribution);
  const [visits, money, bots, google, state] = await Promise.all([
    db.all<{ page: string; visits: number; ai_visits: number; ai_goals: number }>(
      `SELECT COALESCE(entry_page, '/') AS page, COUNT(*) AS visits, SUM(CASE WHEN channel = 'AI' THEN 1 ELSE 0 END) AS ai_visits,
         SUM(CASE WHEN channel = 'AI' AND goals > 0 THEN 1 ELSE 0 END) AS ai_goals
       FROM sessions WHERE site_id = ? AND started_at >= ? AND started_at < ? GROUP BY COALESCE(entry_page, '/')
       ORDER BY ai_visits DESC, visits DESC LIMIT 2000`,
      [id, from, to],
    ),
    includesRevenue(q)
      ? db.all<{ page: string; revenue: number; ai_revenue: number }>(
          `SELECT COALESCE(s.entry_page, '/') AS page, SUM(p.revenue) AS revenue, SUM(CASE WHEN s.channel = 'AI' THEN p.revenue ELSE 0 END) AS ai_revenue
           FROM payments p JOIN sessions s ON s.id = p.${attr} AND s.site_id = p.site_id
           WHERE p.site_id = ? AND p.ts >= ? AND p.ts < ? GROUP BY COALESCE(s.entry_page, '/')`,
          [id, from, to],
        )
      : Promise.resolve([]),
    db.all<{ bot: string; path: string; hits: number; blocked: number; errors: number }>(
      `SELECT bot, path, SUM(hits - fake) AS hits, SUM(blocked) AS blocked, SUM(errors) AS errors FROM crawler_stats
       WHERE site_id = ? AND ts >= ? AND ts < ? GROUP BY bot, path LIMIT 20000`,
      [id, from, to],
    ),
    aiSearchPages(db, id, from, to, 2000),
    aiSearchState(db, id),
  ]);
  const pages = new Map<string, PageSignals>();
  const at = (page: string) => {
    let p = pages.get(page);
    if (!p) pages.set(page, (p = empty(page, state.ready)));
    return p;
  };
  for (const r of visits) Object.assign(at(r.page), { visits: Number(r.visits), ai_visits: Number(r.ai_visits), ai_goals: Number(r.ai_goals) });
  for (const r of money) Object.assign(at(r.page), { revenue: Number(r.revenue) || 0, ai_revenue: Number(r.ai_revenue) || 0 });
  let botsSeen = false;
  for (const r of bots) {
    botsSeen = true;
    if (!crawlerByName(r.bot)?.category.startsWith("ai_")) continue;
    const p = at(r.path);
    p.bot_reads += Number(r.hits) - Number(r.blocked) - Number(r.errors);
    p.bot_blocked += Number(r.blocked);
    p.bot_errors += Number(r.errors);
  }
  if (state.ready) for (const r of google) Object.assign(at(r.page), { google_ai_views: r.impressions, google_ai_clicks: r.clicks });
  const rows = [...pages.values()].sort(
    (a, b) => b.ai_visits - a.ai_visits || (b.google_ai_views ?? 0) - (a.google_ai_views ?? 0) || b.visits - a.visits || a.page.localeCompare(b.page),
  );
  return { rows, google: state, bots_seen: botsSeen };
}

const DAY = 86_400_000;

/** The home page and the pages that matter most for AI, without addresses that do something or belong to one person. */
export async function pagesToCheck(db: Database, q: StatsQuery): Promise<string[]> {
  const { rows } = await pageSignals(db, q);
  return ["/", ...rows.map((r) => r.page).filter((p) => p.startsWith("/") && p !== "/" && !leaveAlone(p))].slice(0, MAX_PAGES_PER_CHECK);
}

/** Websites that let Essy open their pages and weren't looked at for a day. */
const DUE = `FROM sites s WHERE s.settings LIKE '%"siteCheck":true%' AND NOT EXISTS (SELECT 1 FROM page_checks p WHERE p.site_id = s.id AND p.checked_at > ?)`;
export const pageChecksDue = (now: number): Statement => ({ sql: `SELECT 1 ${DUE}`, params: [now - DAY] });

/** The last 30 days, for work that nobody chose a period for. */
export const lastDays = (site: Site, now = Date.now(), days = 30): StatsQuery =>
  ({ site, filters: [], range: { period: "30d", from: now - days * DAY, to: now } as StatsQuery["range"] });

/** Called by the scheduler: a few websites per run. */
export async function runPageChecks(rt: Runtime, now = Date.now()): Promise<void> {
  const due = await rt.db.all<{ id: string }>(`SELECT s.id ${DUE} ORDER BY s.id LIMIT 3`, [now - DAY]);
  for (const { id } of due) {
    if (queriesLeft(rt) < 20) break;
    const site = await getSite(rt.db, id);
    if (!site?.settings.siteCheck) continue;
    try {
      await checkPages(rt, site, await pagesToCheck(rt.db, lastDays(site, now)), now, { obey: true });
    } catch (err) {
      console.error(`[essy] AI check-up of ${id} failed:`, err);
    }
  }
}
