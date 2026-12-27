import type { Runtime } from "../context";
import type { Database } from "../db/types";
import { randomId } from "../lib/ids";
import { FEW_WORDS, savedChecks, type PageCheck } from "./page-checks";
import { pageSignals, type PageSignals } from "./page-signals";
import type { StatsQuery } from "./stats";

/**
 * What to fix next. Every finding comes from a fixed rule and a number or fact Essy measured: no AI guesses here. A fix
 * that was made is compared with the 28 days before it, next to how the whole website changed, and Essy says "before and
 * after", never "because of".
 */

export const RESULT_DAYS = 28;
const DAY = 86_400_000;
/** Below these there's too little to tell a pattern from chance. */
const MIN_VIEWS = 300;
const MIN_AI_VISITS = 30;

export type Rule = "ai_visitors_error" | "blocked_bot" | "noindex" | "broken_page" | "needs_scripts" | "few_clicks" | "no_goal";

export interface Finding {
  id: string;
  rule: Rule;
  page: string;
  title: string;
  reason: string;
  steps: string[];
  /** How the owner can see that it worked. */
  check: string;
  /** An AI can write this change: it's text on the page, not a setting. */
  writable: boolean;
  weight: number;
}

const n = (v: number) => v.toLocaleString("en-US");
const times = (v: number, one: string, many = `${one}s`) => `${n(v)} ${v === 1 ? one : many}`;
const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? ""));

export function findProblems(pages: PageSignals[], checks: PageCheck[], opts: { hasGoals: boolean }): Finding[] {
  const out: Finding[] = [];
  const byPage = new Map(pages.map((p) => [p.page, p]));
  const add = (rule: Rule, page: string, weight: number, f: Pick<Finding, "title" | "reason" | "steps" | "check"> & { writable?: boolean }) =>
    out.push({ id: `${rule}:${page}`, rule, page, weight, writable: false, ...f });

  for (const c of checks) {
    const p = byPage.get(c.path);
    const worth = (p?.ai_visits ?? 0) * 5 + (p?.google_ai_views ?? 0) / 20 + (p?.visits ?? 0) / 5;
    if (c.status !== null && c.status >= 400 && c.status !== 401 && c.status !== 403 && c.status !== 429) {
      const ai = p?.ai_visits ?? 0;
      add(ai ? "ai_visitors_error" : "broken_page", c.path, (ai ? 10_000 : 6_000) + worth, {
        title: ai ? `Send visitors of ${c.path} to a page that works` : `Repair ${c.path}`,
        reason: `The page answers with error ${c.status}.${ai ? ` AI apps sent ${times(ai, "visit")} there.` : ""}`,
        steps: [`Open ${c.path} on your website to see the error.`, "If the page moved, add a permanent redirect (301) to the new address.", "If it was deleted by mistake, put it back at the same address."],
        check: "Check the page again: it should open without an error.",
      });
      continue;
    }
    if (c.blocked.length) {
      add("blocked_bot", c.path, 8_000 + worth, {
        title: `Let ${list(c.blocked.slice(0, 3))} read ${c.path}`,
        reason: `Your robots.txt file tells ${list(c.blocked)} to stay away, so this page can't be used in their answers.`,
        steps: ["Open the robots.txt file of your website.", `Find the "Disallow" line that covers ${c.path} for ${list(c.blocked)}.`, "Remove that line, or add an \"Allow\" line for this page.", "If you blocked it on purpose, skip this fix."],
        check: "Check again: these bots should no longer be listed as blocked.",
      });
    }
    if (c.noindex) {
      add("noindex", c.path, 7_000 + worth, {
        title: `Let search engines list ${c.path}`,
        reason: "The page carries a \"noindex\" mark, which asks Google and others to leave it out. Google's AI answers leave it out too.",
        steps: ["Open the page's search settings (SEO settings) in your website builder.", "Turn off \"noindex\" or \"hide from search engines\".", "If the page should stay private, skip this fix."],
        check: "Check again: the page should be open to search engines.",
      });
    }
    if (c.status !== null && c.words < FEW_WORDS && c.scripts && !c.partial) {
      add("needs_scripts", c.path, 5_000 + worth, {
        title: `Show the text of ${c.path} without JavaScript`,
        reason: `Only ${times(c.words, "word")} can be read before the page's scripts run. Many AI bots don't run scripts, so they see an almost empty page.`,
        steps: ["Ask whoever built the website to send this page's text in the HTML (\"server-side rendering\" or \"prerendering\").", "In a website builder, look for a setting with one of those names."],
        check: `Check again: at least ${FEW_WORDS} words should be readable.`,
      });
    }
  }

  const checked = new Map(checks.map((c) => [c.path, c]));
  const google = pages.filter((p) => (p.google_ai_views ?? 0) > 0);
  const [views, clicks] = google.reduce(([v, c], p) => [v + p.google_ai_views!, c + p.google_ai_clicks!], [0, 0]);
  for (const p of google) {
    const [v, c] = [p.google_ai_views!, p.google_ai_clicks!];
    const otherViews = views - v;
    if (v < MIN_VIEWS || otherViews < MIN_VIEWS) continue;
    const usual = (clicks - c) / otherViews;
    const expected = usual * v;
    // Half of what the other pages get, and too far below it for chance.
    if (expected < 8 || c > expected / 2) continue;
    const check = checked.get(p.page);
    add("few_clicks", p.page, 1_000 + (expected - c) * 10, {
      title: `Give people a reason to click ${p.page}`,
      reason: `Google showed it ${times(v, "time")} in AI answers and people clicked ${times(c, "time")}. Your other pages would get about ${n(Math.round(expected))} clicks from that many views.`,
      steps: [
        check && !check.answers_first ? "Answer the main question in the first sentences under the heading." : "Say in the first sentences what the reader gets here that the short AI answer can't give.",
        "Add something people must open the page for: a price, a comparison table, a calculator or your own test results.",
        "Make the page title say exactly that.",
      ],
      check: "Compare clicks per 1,000 views 28 days after the change.",
      writable: true,
    });
  }
  if (opts.hasGoals) {
    for (const p of pages) {
      if (p.ai_visits < MIN_AI_VISITS || p.ai_goals > 0 || p.ai_revenue > 0) continue;
      const broken = checked.get(p.page)?.status;
      if (broken && broken >= 400) continue;
      add("no_goal", p.page, 900 + p.ai_visits, {
        title: `Show AI visitors the next step on ${p.page}`,
        reason: `AI apps sent ${times(p.ai_visits, "visit")} here and none of them signed up or paid.`,
        steps: ["Open the page as a new visitor would, and look for the next step.", "Put one clear button near the top, with words that say what happens next.", "Repeat what brought them: AI visitors arrive in the middle of a question."],
        check: "See if visits from AI reach a goal in the 28 days after the change.",
        writable: true,
      });
    }
  }
  return out.sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id));
}

/** in_review: a pull request on GitHub is open, and the website changes when someone merges it (services/pull-requests.ts). */
export type FixStatus = "proposed" | "in_review" | "done" | "skipped";
export interface FixRow {
  id: string;
  rule: string;
  page: string;
  status: FixStatus;
  title: string;
  note: string | null;
  before: Snapshot | null;
  proposal: Proposal | null;
  source: string | null;
  published: Published | null;
  done_at: number | null;
  created_at: number;
}
export interface Change {
  from: string;
  to: string;
}
export interface Proposal {
  summary: string;
  changes: Change[];
}
export interface Published {
  type: "wordpress" | "github";
  url: string;
  at: number;
  /** What undoing needs (a post id, a pull request number). */
  ref: Record<string, string | number>;
  undone_at?: number;
  /** When the pull request was merged, or closed without merging (then `undone_at` is set too). */
  merged_at?: number;
  closed_at?: number;
  /** Why Essy couldn't see whether it was merged, the last time it looked. */
  problem?: string;
}
export interface Snapshot {
  page: PageSignals;
  site: Totals;
}
export interface Totals {
  visits: number;
  ai_visits: number;
  ai_goals: number;
  google_ai_views: number | null;
  google_ai_clicks: number | null;
}

const parse = <T>(v: unknown): T | null => (typeof v === "string" && v ? (JSON.parse(v) as T) : null);
/** While a change is being published its row holds a claim, which isn't a publication. */
const published = (v: unknown) => {
  const p = parse<Published & { claimed?: number }>(v);
  return p?.url ? p : null;
};
export function readFix(r: Record<string, unknown>): FixRow {
  return {
    id: String(r.id), rule: String(r.rule), page: String(r.page), status: r.status as FixStatus, title: String(r.title),
    note: (r.note as string) ?? null, before: parse(r.before), proposal: parse(r.proposal), source: (r.source as string) ?? null,
    published: published(r.published), done_at: r.done_at == null ? null : Number(r.done_at), created_at: Number(r.created_at),
  };
}

export async function savedFixes(db: Database, siteId: string): Promise<FixRow[]> {
  return (await db.all<Record<string, unknown>>("SELECT * FROM fixes WHERE site_id = ? ORDER BY created_at DESC LIMIT 500", [siteId])).map(readFix);
}
export async function getFix(db: Database, siteId: string, id: string): Promise<FixRow | null> {
  const r = await db.first<Record<string, unknown>>("SELECT * FROM fixes WHERE site_id = ? AND id = ?", [siteId, id]);
  return r ? readFix(r) : null;
}

function totals(rows: PageSignals[]): Totals {
  const sum = (k: "visits" | "ai_visits" | "ai_goals") => rows.reduce((a, r) => a + r[k], 0);
  const google = rows.some((r) => r.google_ai_views !== null);
  const g = (k: "google_ai_views" | "google_ai_clicks") => (google ? rows.reduce((a, r) => a + (r[k] ?? 0), 0) : null);
  return { visits: sum("visits"), ai_visits: sum("ai_visits"), ai_goals: sum("ai_goals"), google_ai_views: g("google_ai_views"), google_ai_clicks: g("google_ai_clicks") };
}

/** Whether all visits since `from` are still there: with RAW_MAX_GB, those of old days are deleted (services/raw-rows.ts). */
export const visitsKept = (q: StatsQuery, from: number) => !q.site.raw_from || from >= Number(q.site.raw_from);

export async function snapshot(db: Database, q: StatsQuery, page: string, from: number, to: number): Promise<Snapshot> {
  const { rows, google } = await pageSignals(db, q, { from, to });
  const none: PageSignals = { page, visits: 0, ai_visits: 0, ai_goals: 0, revenue: 0, ai_revenue: 0, bot_reads: 0, bot_blocked: 0, bot_errors: 0, google_ai_views: google.ready ? 0 : null, google_ai_clicks: google.ready ? 0 : null };
  return { page: rows.find((r) => r.page === page) ?? none, site: totals(rows) };
}

export async function hasGoals(db: Database, siteId: string): Promise<boolean> {
  return !!(await db.first("SELECT 1 AS x FROM events WHERE site_id = ? AND type = 'goal' LIMIT 1", [siteId]));
}

/** What to fix now: findings that weren't skipped, and weren't made in the last 28 days and aren't waiting to be merged. */
export async function openFindings(db: Database, q: StatsQuery, now = Date.now()) {
  const [signals, checks, saved, goals] = await Promise.all([pageSignals(db, q), savedChecks(db, q.site.id), savedFixes(db, q.site.id), hasGoals(db, q.site.id)]);
  const quiet = new Set(
    saved.filter((f) => f.status === "skipped" || f.status === "in_review" || (f.status === "done" && (f.done_at ?? 0) > now - RESULT_DAYS * DAY)).map((f) => `${f.rule}:${f.page}`),
  );
  const drafts = new Map(saved.filter((f) => f.status === "proposed").map((f) => [`${f.rule}:${f.page}`, f.id]));
  const open = findProblems(signals.rows, checks, { hasGoals: goals }).filter((f) => !quiet.has(f.id));
  return { findings: open.map((f) => ({ ...f, draft: drafts.get(f.id) ?? null })), signals, checked: checks.length, checked_at: checks[0]?.checked_at ?? null, has_goals: goals };
}

/** Saves what the owner did with a finding. A draft for the same finding becomes that fix. */
export async function saveFix(
  rt: Pick<Runtime, "db">,
  q: StatsQuery,
  input: { rule: string; page: string; title: string; status: FixStatus; note?: string | null; done_at?: number; proposal?: Proposal | null; source?: string | null; user?: string | null },
  now = Date.now(),
): Promise<FixRow> {
  const doneAt = input.status === "done" ? Math.min(input.done_at ?? now, now) : null;
  const before = doneAt && visitsKept(q, doneAt - RESULT_DAYS * DAY) ? await snapshot(rt.db, q, input.page, doneAt - RESULT_DAYS * DAY, doneAt) : null;
  const draft = await rt.db.first<Record<string, unknown>>("SELECT * FROM fixes WHERE site_id = ? AND rule = ? AND page = ? AND status = 'proposed' ORDER BY created_at DESC LIMIT 1", [q.site.id, input.rule, input.page]);
  const old = draft ? readFix(draft) : null;
  const id = old?.id ?? randomId();
  const json = (v: unknown) => (v ? JSON.stringify(v) : null);
  await rt.db.run(
    `INSERT INTO fixes (id, site_id, rule, page, status, title, note, before, proposal, source, published, done_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET status = excluded.status, title = excluded.title, note = excluded.note, before = excluded.before, proposal = excluded.proposal, source = excluded.source, done_at = excluded.done_at`,
    [id, q.site.id, input.rule, input.page, input.status, input.title, input.note ?? old?.note ?? null, json(before), json(input.proposal ?? old?.proposal), input.source ?? old?.source ?? null, json(old?.published), doneAt, input.user ?? null, old?.created_at ?? now],
  );
  return (await getFix(rt.db, q.site.id, id))!;
}

/** Before and after for a fix that was made. The after side runs until day 28, or today. */
export async function fixResult(db: Database, q: StatsQuery, fix: FixRow, now = Date.now()) {
  // Counting what is left of deleted visits would show a drop that never was.
  if (fix.status !== "done" || !fix.done_at || !visitsKept(q, fix.done_at)) return null;
  const end = Math.min(fix.done_at + RESULT_DAYS * DAY, now);
  const day = Math.min(RESULT_DAYS, Math.floor((now - fix.done_at) / DAY));
  return { day, days: RESULT_DAYS, ready: day >= RESULT_DAYS, before: fix.before, after: await snapshot(db, q, fix.page, fix.done_at, end) };
}
