import type { Runtime } from "../context";
import type { Database, Statement } from "../db/types";
import { getFix, readFix, RESULT_DAYS, snapshot, visitsKept, type FixRow, type Published } from "./fixes";
import { queriesLeft } from "../db/query-budget";
import { lastDays } from "./page-signals";
import { getPublisher, PublishError, pullState } from "./publish";
import { getSite, type Site } from "./sites";

/**
 * A fix published to GitHub is a pull request first: the website only changes when someone merges it. Until then the fix
 * is "in_review". Merged, it's done since the merge, and its 28 days start there. Closed without merging, it's a draft
 * again. Essy looks when someone opens the fix, and once a day.
 */

const DAY = 86_400_000;
/** Opening a fix again within this time doesn't ask GitHub again. */
const RECENT = 60_000;
const PER_RUN = 10;

const DUE = "FROM fixes WHERE status = 'in_review' AND (pull_checked_at IS NULL OR pull_checked_at <= ?)";
export const pullsDue = (now: number): Statement => ({ sql: `SELECT 1 ${DUE}`, params: [now - DAY] });

/** Looks at the pull request behind a fix, and returns the fix as it stands now. A failed look changes nothing but the note. */
export async function checkPull(rt: Runtime, site: Site, id: string, opts: { now?: number; force?: boolean } = {}): Promise<FixRow | null> {
  const now = opts.now ?? Date.now();
  const row = await rt.db.first<Record<string, unknown>>("SELECT * FROM fixes WHERE site_id = ? AND id = ?", [site.id, id]);
  if (!row) return null;
  const fix = readFix(row);
  if (fix.status !== "in_review" || !fix.published || (!opts.force && now - Number(row.pull_checked_at ?? 0) < RECENT)) return fix;

  const { problem: _old, ...pull } = fix.published;
  // Only as it was read: the fix may be undone, or published again, while GitHub answers.
  const save = (db: Database, set: string, params: (string | number | null)[], published: Published) =>
    db.run(`UPDATE fixes SET pull_checked_at = ?, published = ?${set} WHERE id = ? AND site_id = ? AND status = 'in_review' AND published = ?`, [now, JSON.stringify(published), ...params, id, site.id, String(row.published)]);
  try {
    const config = await getPublisher(rt, site.id);
    if (config?.type !== "github" || config.repo !== pull.ref.repo) throw new PublishError(`Connect ${pull.ref.repo} again, so Essy can see whether this was merged`);
    const state = await pullState(config, Number(pull.ref.number));
    if (state.merged) {
      const at = Math.min(state.at ?? now, now);
      const q = lastDays(site, now);
      const before = visitsKept(q, at - RESULT_DAYS * DAY) ? await snapshot(rt.db, q, fix.page, at - RESULT_DAYS * DAY, at) : null;
      await save(rt.db, ", status = 'done', done_at = ?, before = ?", [at, before && JSON.stringify(before)], { ...pull, merged_at: at });
    } else if (state.closed) {
      await save(rt.db, ", status = 'proposed', done_at = NULL, before = NULL", [], { ...pull, closed_at: state.at ?? now, undone_at: now });
    } else await save(rt.db, "", [], pull);
  } catch (err) {
    if (!(err instanceof PublishError)) throw err;
    await save(rt.db, "", [], { ...pull, problem: err.message });
  }
  return getFix(rt.db, site.id, id);
}

/** Called by the scheduler: each open pull request once a day, the ones not looked at for longest first. */
export async function checkPulls(rt: Runtime, now = Date.now()): Promise<void> {
  const due = await rt.db.all<{ id: string; site_id: string }>(`SELECT id, site_id ${DUE} ORDER BY COALESCE(pull_checked_at, 0), id LIMIT ${PER_RUN}`, [now - DAY]);
  for (const { id, site_id } of due) {
    if (queriesLeft(rt) < 20) break;
    const site = await getSite(rt.db, site_id);
    if (!site) continue;
    try {
      await checkPull(rt, site, id, { now, force: true });
    } catch (err) {
      console.error(`[essy] looking at the pull request of fix ${id} failed:`, err);
    }
  }
}
