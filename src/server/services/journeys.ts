import type { Database } from "../db/types";
import type { StatsQuery } from "./stats";

export const JOURNEY_STEPS = 4;

/** The first pages of each visit, in order. A page reloaded in a row counts once. */
export async function journeys(db: Database, q: StatsQuery, opts: { ai?: boolean; start?: string } = {}) {
  const cols = Array.from({ length: JOURNEY_STEPS }, (_, i) => `MAX(CASE WHEN n = ${i + 1} THEN path END) AS p${i + 1}`).join(", ");
  const names = Array.from({ length: JOURNEY_STEPS }, (_, i) => `p${i + 1}`).join(", ");
  const rows = await db.all<Record<string, string | number | null>>(
    `WITH v AS (
       SELECT e.session_id, e.path, e.ts, e.id, LAG(e.path) OVER (PARTITION BY e.session_id ORDER BY e.ts, e.id) AS before_path
       FROM events e JOIN sessions s ON s.id = e.session_id AND s.site_id = e.site_id
       WHERE e.site_id = ? AND e.type = 'pageview' AND e.path IS NOT NULL AND s.started_at >= ? AND s.started_at < ?${opts.ai ? " AND s.channel = 'AI'" : ""}${opts.start ? " AND s.entry_page = ?" : ""}
     ), k AS (
       SELECT session_id, path, ROW_NUMBER() OVER (PARTITION BY session_id ORDER BY ts, id) AS n FROM v WHERE before_path IS NULL OR before_path <> path
     ), j AS (SELECT session_id, ${cols} FROM k WHERE n <= ${JOURNEY_STEPS} GROUP BY session_id)
     SELECT ${names}, COUNT(*) AS visits FROM j GROUP BY ${names} ORDER BY visits DESC LIMIT 1000`,
    [q.site.id, q.range.from, q.range.to, ...(opts.start ? [opts.start] : [])],
  );
  return rows.map((r) => ({ visits: Number(r.visits), pages: Array.from({ length: JOURNEY_STEPS }, (_, i) => r[`p${i + 1}`] as string | null).filter((p): p is string => p !== null) }));
}

const WEEK = 7 * 86_400_000;

/** Of the people who first came in a week, how many came back in each week after it. */
export async function returning(db: Database, q: StatsQuery, weeks = 8, now = Date.now()) {
  // Without cookies a person gets a new id every day, so coming back can't be seen.
  if (q.site.settings.cookieless) return { available: false as const, cohorts: [] };
  const day = Math.floor(now / 86_400_000) * 86_400_000;
  const start = day - ((new Date(day).getUTCDay() + 6) % 7) * 86_400_000 - (weeks - 1) * WEEK;
  // Whole numbers written into the query, so both databases divide them as whole numbers.
  const rows = await db.all<{ cohort: number; age: number; people: number }>(
    `SELECT (v.first_seen - ${start}) / ${WEEK} AS cohort, (s.started_at - ${start}) / ${WEEK} - (v.first_seen - ${start}) / ${WEEK} AS age, COUNT(DISTINCT s.visitor_id) AS people
     FROM sessions s JOIN visitors v ON v.site_id = s.site_id AND v.id = s.visitor_id
     WHERE s.site_id = ? AND s.started_at >= ${start} AND v.first_seen >= ${start} AND s.started_at >= v.first_seen GROUP BY 1, 2`,
    [q.site.id],
  );
  // A week whose visits were partly deleted (RAW_MAX_GB) is left out: it would look like people who never came back.
  return {
    available: true as const,
    cohorts: Array.from({ length: weeks }, (_, i) => {
      const at = (age: number) => Number(rows.find((r) => Number(r.cohort) === i && Number(r.age) === age)?.people ?? 0);
      return { from: start + i * WEEK, people: at(0), weeks: Array.from({ length: weeks - i }, (_, age) => at(age)) };
    }).filter((c) => !q.site.raw_from || c.from >= Number(q.site.raw_from)),
  };
}
