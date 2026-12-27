import { Hono, type Context } from "hono";
import type { AppEnv, Runtime } from "../context";
import { randomId } from "../lib/ids";
import { publicHttpsUrl } from "../lib/net";
import { withoutRevenue } from "../lib/revenue";
import { aiSearchState } from "../services/ai-search";
import {
  AnswerError, answerReport, answerSettings, EXPECTED_MICROS, isService, MAX_QUESTIONS, MAX_REPEATS, saveAnswerSettings, spent, startRun, workOnAnswers, type AnswerConfig, type Service,
} from "../services/answers";
import { fixResult, getFix, openFindings, saveFix, savedFixes, type Change, type FixRow, type Published } from "../services/fixes";
import { rangeNotes, rawWindow } from "../services/rollup-reports";
import { checkPull } from "../services/pull-requests";
import { journeys, returning } from "../services/journeys";
import { checkPages, MAX_PAGES_PER_CHECK, openOwnPage, readText, savedChecks, type PageCheck } from "../services/page-checks";
import { lastDays, pagesToCheck, pageSignals, type PageSignals } from "../services/page-signals";
import { billingLink, cleanProposal, forgetProKey, getPlan, hasPro, ProError, proUrl, saveProKey, writeFix } from "../services/pro";
import { getPublisher, publish, PublishError, savePublisher, testPublisher, undo, type PublisherConfig } from "../services/publish";
import { attributionColumn } from "../services/stats";
import type { Role, Site } from "../services/sites";
import { buildStatsQuery, fail, optionalText, rangeInfo, readJson, requireUser, siteForUser } from "./helpers";

/** A claim to publish that's older than this was left by a server that stopped. */
const CLAIM_MS = 10 * 60_000;

type C = Context<AppEnv>;
const idOf = (c: C) => c.req.param("siteId")!;

/** Errors with a message for the owner become a 400; anything else stays an error. */
async function told<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (err) {
    if (err instanceof AnswerError || err instanceof PublishError || err instanceof ProError) fail(400, err.message);
    throw err;
  }
}

/**
 * Findings and their numbers are worked out with revenue, so everyone gets the same list of what to fix. What a member
 * may not see is taken out of the answer (lib/revenue.ts).
 */
const send = (c: C, data: Record<string, unknown>, canSeeRevenue: boolean) => c.json(canSeeRevenue ? data : (withoutRevenue(data) as Record<string, unknown>));

const none = (page: string, google: boolean): PageSignals => ({
  page, visits: 0, ai_visits: 0, ai_goals: 0, revenue: 0, ai_revenue: 0, bot_reads: 0, bot_blocked: 0, bot_errors: 0, google_ai_views: google ? 0 : null, google_ai_clicks: google ? 0 : null,
});

export interface Status {
  connected: number;
  total: number;
  updated: number | null;
  problem: string | null;
  fixes: number;
}

/** The sidebar asks every minute; how many fixes are open takes a few big reads, so it's kept for a while. */
const counts = new Map<string, { at: number; fixes: number }>();
const COUNT_MS = 5 * 60_000;

async function status(rt: Runtime, site: Site, now = Date.now()): Promise<Status> {
  const id = site.id;
  const [row, google] = await Promise.all([
    rt.db.first<Record<string, number | null>>(
      `SELECT (SELECT MAX(last_seen) FROM visitors WHERE site_id = ?) AS seen,
         (SELECT 1 FROM payments WHERE site_id = ? LIMIT 1) AS paid, (SELECT 1 FROM integrations WHERE site_id = ? LIMIT 1) AS provider,
         (SELECT 1 FROM crawler_stats WHERE site_id = ? LIMIT 1) AS bots, (SELECT 1 FROM answer_settings WHERE site_id = ? AND secret IS NOT NULL) AS answers,
         (SELECT 1 FROM integrations WHERE site_id = ? AND enabled = 1 AND last_error IS NOT NULL LIMIT 1) AS payment_error`,
      [id, id, id, id, id, id],
    ),
    aiSearchState(rt.db, id),
  ]);
  const sources = [row?.seen, row?.paid || row?.provider, google.connected, row?.bots, row?.answers];
  let count = counts.get(id);
  if (!count || now - count.at > COUNT_MS) {
    count = { at: now, fixes: (await openFindings(rt.db, lastDays(site, now), now)).findings.length };
    if (counts.size > 1000) counts.clear();
    counts.set(id, count);
  }
  return {
    connected: sources.filter(Boolean).length,
    total: sources.length,
    updated: row?.seen ? Number(row.seen) : null,
    // Without the provider's own words: viewers see this, and those can name accounts.
    problem: google.last_error ? "Google Search Console stopped updating" : row?.payment_error ? "A payment connection has a problem" : null,
    fixes: count.fixes,
  };
}

const sameChanges = (a: Change[], b: unknown) =>
  Array.isArray(b) && a.length === b.length && a.every((c, i) => (b[i] as Change)?.from === c.from && (b[i] as Change)?.to === c.to);

function readPublisher(body: Record<string, unknown>): PublisherConfig {
  const text = (k: string, max = 500) => {
    const v = body[k];
    if (typeof v !== "string" || !v.trim() || v.length > max) fail(400, `Fill in the ${k}`);
    return (v as string).trim();
  };
  if (body.type === "wordpress") {
    const url = publicHttpsUrl(text("url"));
    if (!url) fail(400, "The WordPress address must start with https:// and be public");
    return { type: "wordpress", url: `${url!.origin}${url!.pathname.replace(/\/+$/, "")}`, user: text("user", 200), password: text("password") };
  }
  if (body.type === "github") {
    const repo = text("repo", 200).replace(/^https:\/\/github\.com\//, "").replace(/(\.git)?\/?$/, "");
    const branch = typeof body.branch === "string" && body.branch.trim() ? body.branch.trim() : "main";
    if (!/^[A-Za-z0-9-]+\/[\w.-]+$/.test(repo) || /\/\.{1,2}$/.test(repo)) fail(400, "Write the repository as owner/name");
    if (!/^[\w./-]{1,200}$/.test(branch) || branch.includes("..")) fail(400, "This isn't a branch name");
    return { type: "github", repo, branch, token: text("token") };
  }
  return fail(400, "Choose WordPress or GitHub");
}

function readAnswerConfig(raw: unknown, now: AnswerConfig): AnswerConfig {
  if (typeof raw !== "object" || raw === null) return fail(400, "Send the settings as config");
  const b = raw as Record<string, unknown>;
  const names = (k: string, was: string[]) => {
    if (b[k] === undefined) return was;
    if (!Array.isArray(b[k]) || (b[k] as unknown[]).some((v) => typeof v !== "string" || v.length > 100)) return fail(400, `The ${k} must be a list of names`);
    return [...new Set((b[k] as string[]).map((v) => v.trim()).filter(Boolean))].slice(0, 10);
  };
  const whole = (k: string, was: number, min: number, max: number) => {
    if (b[k] === undefined) return was;
    const v = Number(b[k]);
    if (typeof b[k] !== "number" || !Number.isInteger(v) || v < min || v > max) return fail(400, `The ${k.replace(/_/g, " ")} must be between ${min} and ${max}`);
    return v;
  };
  const brand = b.brand === undefined ? now.brand : (optionalText(b.brand, "brand") ?? "").slice(0, 100);
  if (!brand) fail(400, "Write your brand's name");
  const services = b.services === undefined ? now.services : Array.isArray(b.services) ? [...new Set(b.services.filter(isService))] : fail(400, "The services must be a list");
  const language_code = b.language_code === undefined ? now.language_code : String(b.language_code);
  if (!/^[a-z]{2}(-[A-Za-z]{2,4})?$/.test(language_code)) fail(400, "This isn't a language code");
  return {
    brand, language_code, services: services as Service[], aliases: names("aliases", now.aliases), competitors: names("competitors", now.competitors),
    repeats: whole("repeats", now.repeats, 1, MAX_REPEATS), monthly_limit_micros: whole("monthly_limit_micros", now.monthly_limit_micros, 0, 1_000_000_000), location_code: whole("location_code", now.location_code, 1, 100_000_000),
  };
}

/** What Essy adds to the engine: AI per page, fixes, AI answers, journeys. Mounted at /api/sites/:siteId. */
export function essyRoutes() {
  const app = new Hono<AppEnv>();
  const open = (c: C, min: Role = "viewer") => siteForUser(c, idOf(c), min);
  const period = (c: C, site: Site) => buildStatsQuery(c.get("rt").db, site, { ...c.req.query(), period: c.req.query("period") ?? "30d" }, { revenue: true });
  const queryFor = async (c: C, site: Site) => (c.req.query("period") || c.req.query("from") ? period(c, site) : lastDays(site));

  app.get("/status", async (c) => c.json(await status(c.get("rt"), (await open(c)).site)));

  // ---- pages -------------------------------------------------------------------

  app.get("/pages", async (c) => {
    const { site, canSeeRevenue } = await open(c);
    const db = c.get("rt").db;
    const q = await period(c, site);
    const [signals, fixes] = await Promise.all([pageSignals(db, rawWindow(q)), openFindings(db, lastDays(site))]);
    return send(c, { range: { ...rangeInfo(q), ...rangeNotes(q, "visits") }, currency: site.currency, ...signals, findings: fixes.findings }, canSeeRevenue);
  });

  app.get("/pages/detail", async (c) => {
    const { site, canSeeRevenue } = await open(c);
    const db = c.get("rt").db;
    const path = c.req.query("path");
    if (!path) return fail(400, "Which page? Send its path");
    const q = await period(c, site);
    // All of it covers the days whose visits are there: buyers' visits outlive the others', so older days would mislead.
    const kept = rawWindow(q);
    const { from, to } = kept.range;
    const [signals, fixes, checks, sources, google] = await Promise.all([
      pageSignals(db, kept),
      openFindings(db, lastDays(site)),
      savedChecks(db, site.id),
      db.all<{ source: string | null; visits: number; revenue: number }>(
        `SELECT source, SUM(visits) AS visits, SUM(revenue) AS revenue FROM (
           SELECT source, COUNT(*) AS visits, 0 AS revenue FROM sessions
           WHERE site_id = ? AND started_at >= ? AND started_at < ? AND channel = 'AI' AND COALESCE(entry_page, '/') = ? GROUP BY source
           UNION ALL
           SELECT s.source, 0 AS visits, SUM(p.revenue) AS revenue FROM payments p JOIN sessions s ON s.id = p.${attributionColumn(site)} AND s.site_id = p.site_id
           WHERE p.site_id = ? AND p.ts >= ? AND p.ts < ? AND s.channel = 'AI' AND COALESCE(s.entry_page, '/') = ? GROUP BY s.source
         ) t GROUP BY source ORDER BY visits DESC LIMIT 20`,
        [site.id, from, to, path, site.id, from, to, path],
      ),
      db.all<{ ts: number; views: number; clicks: number }>(
        "SELECT ts, impressions AS views, clicks FROM ai_search_stats WHERE site_id = ? AND page = ? AND ts >= ? AND ts < ? ORDER BY ts",
        [site.id, path, from, to],
      ),
    ]);
    return send(
      c,
      {
        range: { ...rangeInfo(q), ...rangeNotes(q, "visits") }, currency: site.currency,
        page: signals.rows.find((r) => r.page === path) ?? none(path, signals.google.ready),
        check: checks.find((k) => k.path === path) ?? null,
        findings: fixes.findings.filter((f) => f.page === path),
        sources: sources.map((s) => ({ source: s.source ?? "Unknown", visits: Number(s.visits), revenue: Number(s.revenue) || 0 })),
        google_days: google.map((g) => ({ ts: Number(g.ts), views: Number(g.views), clicks: Number(g.clicks) })),
      },
      canSeeRevenue,
    );
  });

  app.get("/checks", async (c) => c.json({ checks: await savedChecks(c.get("rt").db, (await open(c)).site.id) }));

  const checking = new Set<string>();
  app.post("/checks", async (c) => {
    const { site } = await open(c, "admin");
    const rt = c.get("rt");
    if (rt.config.siteChecksOff) fail(400, "Whoever runs this server has turned this off (SITE_CHECKS).");
    const { paths } = await readJson<{ paths?: unknown }>(c);
    if (paths !== undefined && (!Array.isArray(paths) || paths.length > MAX_PAGES_PER_CHECK || paths.some((p) => typeof p !== "string" || !/^\/(?!\/)/.test(p) || p.length > 500))) {
      fail(400, `Send up to ${MAX_PAGES_PER_CHECK} pages, each starting with /`);
    }
    if (checking.has(site.id)) fail(409, "A check is already running");
    checking.add(site.id);
    try {
      const list = (paths as string[] | undefined)?.length ? (paths as string[]) : await pagesToCheck(rt.db, lastDays(site));
      const checks: PageCheck[] = await checkPages(rt, site, list);
      counts.delete(site.id);
      return c.json({ checks });
    } finally {
      checking.delete(site.id);
    }
  });

  // ---- fixes -------------------------------------------------------------------

  const fixOf = async (c: C, site: Site): Promise<FixRow> => (await getFix(c.get("rt").db, site.id, c.req.param("fixId")!)) ?? fail(404, "This fix doesn't exist");

  app.get("/fixes", async (c) => {
    const { site, canSeeRevenue } = await open(c);
    const rt = c.get("rt");
    const q = lastDays(site);
    const [now, saved, publisher, plan] = await Promise.all([
      openFindings(rt.db, q),
      savedFixes(rt.db, site.id),
      rt.db.first<{ type: string; label: string }>("SELECT type, label FROM publishers WHERE site_id = ?", [site.id]),
      getPlan(rt),
    ]);
    const waiting: unknown[] = [];
    const past: unknown[] = [];
    // One after another: each result reads the whole website twice as long ago.
    for (const f of saved) {
      if (f.status === "proposed") continue;
      const result = f.status === "done" && waiting.length + past.length < 50 ? await fixResult(rt.db, q, f) : null;
      (f.status === "in_review" || (f.status === "done" && result && !result.ready) ? waiting : past).push({ ...f, result });
    }
    return send(
      c,
      { findings: now.findings, checked: now.checked, checked_at: now.checked_at, has_goals: now.has_goals, waiting, past, publisher: publisher ?? null, plan, pro_open: !!proUrl(rt) },
      canSeeRevenue,
    );
  });

  const finding = async (rt: Runtime, site: Site, id: unknown) =>
    (typeof id === "string" ? (await openFindings(rt.db, lastDays(site))).findings.find((f) => f.id === id) : undefined) ?? fail(404, "This isn't on the list of fixes any more");

  app.post("/fixes", async (c) => {
    const { site, canSeeRevenue } = await open(c, "admin");
    const rt = c.get("rt");
    const body = await readJson<{ finding_id?: unknown; status?: unknown; note?: unknown; done_at?: unknown }>(c);
    if (body.status !== "done" && body.status !== "skipped") return fail(400, "The status must be done or skipped");
    const at = body.done_at;
    if (at !== undefined && (typeof at !== "number" || !Number.isInteger(at) || at < Date.now() - 366 * 86_400_000)) fail(400, "Choose a date in the last year");
    const f = await finding(rt, site, body.finding_id);
    const fix = await saveFix(rt, lastDays(site), {
      rule: f.rule, page: f.page, title: f.title, status: body.status, note: optionalText(body.note, "note")?.slice(0, 1000) || null, done_at: at as number | undefined, user: c.get("user")?.id ?? c.get("apiKey")?.userId,
    });
    counts.delete(site.id);
    return send(c, { fix }, canSeeRevenue);
  });

  const writing = new Set<string>();
  app.post("/fixes/write", async (c) => {
    const { site, canSeeRevenue } = await open(c, "admin");
    const rt = c.get("rt");
    const f = await finding(rt, site, (await readJson<{ finding_id?: unknown }>(c)).finding_id);
    if (!f.writable) fail(400, "This is a setting on your website, not text. Follow the steps instead.");
    const plan = await getPlan(rt, { fresh: true });
    if (!plan || (!plan.active && !plan.trial)) return fail(403, proUrl(rt) ? "Essy Pro writes fixes. Connect it under Plan." : "Essy Pro isn't open yet");
    if (plan.fixes_left < 1) return fail(403, "All fixes of this plan are used");
    const key = `${site.id}:${f.id}`;
    if (writing.has(key)) fail(409, "Essy is already writing this fix");
    writing.add(key);
    try {
      const page = await openOwnPage(rt, site, f.page);
      if ("error" in page) return fail(400, page.error);
      if (page.res.status >= 400) return fail(400, `The page answers with error ${page.res.status}`);
      const check = (await savedChecks(rt.db, site.id)).find((k) => k.path === f.page);
      const proposal = await told(writeFix(rt, { finding: f, title: check?.title ?? null, blocks: readText(page.res.body).blocks }));
      const fix = await saveFix(rt, lastDays(site), { rule: f.rule, page: f.page, title: f.title, status: "proposed", proposal, source: "essy", user: c.get("user")?.id });
      return send(c, { fix }, canSeeRevenue);
    } finally {
      writing.delete(key);
    }
  });

  app.get("/fixes/:fixId", async (c) => {
    const { site, canSeeRevenue } = await open(c);
    // Merged or closed meanwhile?
    const fix = (await checkPull(c.get("rt"), site, c.req.param("fixId")!)) ?? fail(404, "This fix doesn't exist");
    if (fix.status !== "in_review") counts.delete(site.id);
    return send(c, { fix, result: await fixResult(c.get("rt").db, lastDays(site), fix) }, canSeeRevenue);
  });

  app.delete("/fixes/:fixId", async (c) => {
    const { site } = await open(c, "admin");
    const fix = await fixOf(c, site);
    // Without GitHub's answer nobody can undo it here, so it may leave the list. The pull request stays as it is.
    const stuck = fix.status === "in_review" && !!fix.published?.problem;
    if (fix.published && !fix.published.undone_at && !stuck) fail(409, fix.status === "in_review" ? "Its pull request is still open. Undo it first." : "This change is on your website. Undo it first.");
    // Only as it was read: not while it's being published.
    const { changes } = await c.get("rt").db.run("DELETE FROM fixes WHERE id = ? AND site_id = ? AND (published IS NULL OR published LIKE '%\"undone_at\"%' OR (status = 'in_review' AND published = ?))", [fix.id, site.id, stuck ? JSON.stringify(fix.published) : ""]);
    if (!changes) fail(409, "This change is being published");
    counts.delete(site.id);
    return c.json({ ok: true });
  });

  app.put("/fixes/:fixId/proposal", async (c) => {
    const { site, canSeeRevenue } = await open(c, "admin");
    const rt = c.get("rt");
    const fix = await fixOf(c, site);
    const body = await readJson(c);
    let proposal;
    try {
      proposal = cleanProposal(body, null);
    } catch (err) {
      return fail(400, (err as Error).message);
    }
    const { changes } = await rt.db.run("UPDATE fixes SET proposal = ? WHERE id = ? AND site_id = ? AND status = 'proposed' AND (published IS NULL OR published LIKE '%\"undone_at\"%')", [JSON.stringify(proposal), fix.id, site.id]);
    if (!changes) fail(409, "Only a change that isn't published yet can be edited");
    return send(c, { fix: await getFix(rt.db, site.id, fix.id) }, canSeeRevenue);
  });

  app.post("/fixes/:fixId/publish", async (c) => {
    const { site, canSeeRevenue } = await open(c, "admin");
    const rt = c.get("rt");
    const { changes } = await readJson<{ changes?: unknown }>(c);
    // The proposal and the claim are read together, so what's published is what was compared.
    const row = await rt.db.first<{ published: string | null; proposal: string | null; status: string; source: string | null }>("SELECT published, proposal, status, source FROM fixes WHERE id = ? AND site_id = ?", [c.req.param("fixId")!, site.id]);
    if (!row) return fail(404, "This fix doesn't exist");
    // What Essy Pro wrote was paid for, or was the free fix, so it can be published after the plan ended too.
    if (row.source !== "essy" && !(await hasPro(rt))) return fail(403, proUrl(rt) ? "Publishing is part of Essy Pro" : "Essy Pro isn't open yet");
    if (row.status !== "proposed" || !row.proposal) return fail(409, "There's no change waiting to be published");
    const config = (await told(getPublisher(rt, site.id))) ?? fail(400, "Connect your website first");
    const proposal = JSON.parse(row.proposal) as NonNullable<FixRow["proposal"]>;
    if (!sameChanges(proposal.changes, changes)) return fail(409, "The change was edited since you looked at it. Read it again before you publish it.");
    const before = row.published ? (JSON.parse(row.published) as Partial<Published> & { claimed?: number }) : null;
    if (before && !before.undone_at && !(before.claimed && before.claimed < Date.now() - CLAIM_MS)) return fail(409, "This change is being published");
    const claim = JSON.stringify({ claimed: Date.now(), by: randomId() });
    const claimed = await rt.db.run(
      `UPDATE fixes SET published = ? WHERE id = ? AND site_id = ? AND status = 'proposed' AND proposal = ? AND ${row.published ? "published = ?" : "published IS NULL"}`,
      [claim, c.req.param("fixId")!, site.id, row.proposal, ...(row.published ? [row.published] : [])],
    );
    if (!claimed.changes) return fail(409, "This change is being published");
    const fix = await fixOf(c, site);
    let done: Published;
    try {
      done = await told(publish(rt, config, { id: fix.id, page: fix.page, proposal, published: before?.undone_at ? (before as Published) : null }));
    } catch (err) {
      await rt.db.run("UPDATE fixes SET published = ? WHERE id = ? AND site_id = ? AND published = ?", [before?.undone_at ? row.published : null, fix.id, site.id, claim]);
      throw err;
    }
    if (done.type === "github") {
      // Nothing changed on the website yet: that's when it's merged.
      await rt.db.run("UPDATE fixes SET published = ?, status = 'in_review', done_at = NULL, before = NULL, pull_checked_at = ? WHERE id = ? AND site_id = ?", [JSON.stringify(done), Date.now(), fix.id, site.id]);
      counts.delete(site.id);
      return send(c, { fix: await getFix(rt.db, site.id, fix.id) }, canSeeRevenue);
    }
    // First that it's out there, so it can be undone whatever happens next.
    await rt.db.run("UPDATE fixes SET published = ? WHERE id = ? AND site_id = ?", [JSON.stringify(done), fix.id, site.id]);
    const saved = await saveFix(rt, lastDays(site), { rule: fix.rule, page: fix.page, title: fix.title, status: "done", source: fix.source, user: c.get("user")?.id });
    counts.delete(site.id);
    return send(c, { fix: saved }, canSeeRevenue);
  });

  app.post("/fixes/:fixId/undo", async (c) => {
    const { site, canSeeRevenue } = await open(c, "admin");
    const rt = c.get("rt");
    let fix = await fixOf(c, site);
    if (fix.status === "in_review") {
      // Merged or closed on GitHub since? Then it isn't a pull request to close any more.
      fix = (await checkPull(rt, site, fix.id, { force: true })) ?? fix;
      if (fix.status === "proposed") return send(c, { fix }, canSeeRevenue);
    }
    if (!fix.published || fix.published.undone_at || !fix.proposal) return fail(409, "There's nothing to undo");
    const config = (await told(getPublisher(rt, site.id))) ?? fail(400, "Connect your website first");
    await told(undo(rt, config, { proposal: fix.proposal, published: fix.published }));
    await rt.db.run("UPDATE fixes SET published = ?, status = 'proposed', done_at = NULL, before = NULL WHERE id = ? AND site_id = ?", [JSON.stringify({ ...fix.published, undone_at: Date.now() }), fix.id, site.id]);
    counts.delete(site.id);
    return send(c, { fix: await getFix(rt.db, site.id, fix.id) }, canSeeRevenue);
  });

  // ---- the website's connection --------------------------------------------------

  const publisherOf = async (rt: Runtime, id: string) => (await rt.db.first("SELECT type, label FROM publishers WHERE site_id = ?", [id])) ?? null;
  app.get("/publisher", async (c) => c.json({ publisher: await publisherOf(c.get("rt"), (await open(c)).site.id) }));
  app.put("/publisher", async (c) => {
    const { site } = await open(c, "admin");
    const rt = c.get("rt");
    const config = readPublisher(await readJson(c));
    await savePublisher(rt, site, config, await told(testPublisher(rt, config)));
    return c.json({ publisher: await publisherOf(rt, site.id) });
  });
  app.delete("/publisher", async (c) => {
    const { site } = await open(c, "admin");
    await c.get("rt").db.run("DELETE FROM publishers WHERE site_id = ?", [site.id]);
    return c.json({ ok: true });
  });

  // ---- AI answers ----------------------------------------------------------------

  const money = async (rt: Runtime, site: Site, config: AnswerConfig) => {
    const n = await rt.db.first<{ n: number }>("SELECT COUNT(*) AS n FROM answer_questions WHERE site_id = ?", [site.id]);
    const count = Math.min(Number(n?.n) || 0, MAX_QUESTIONS) * config.services.length * config.repeats;
    return { spent_micros: await spent(rt.db, site.id), limit_micros: config.monthly_limit_micros, expected_micros: count * EXPECTED_MICROS, expected_count: count };
  };

  app.get("/answers", async (c) => {
    const { site } = await open(c);
    const rt = c.get("rt");
    const q = await period(c, site);
    const [report, { config }] = await Promise.all([answerReport(rt.db, site, q.range.from, q.range.to), answerSettings(rt.db, site)]);
    return c.json({ range: rangeInfo(q), ...report, ...(await money(rt, site, config)) });
  });
  app.get("/answers/settings", async (c) => {
    const { site } = await open(c);
    const rt = c.get("rt");
    const saved = await answerSettings(rt.db, site);
    return c.json({ ...saved, ...(await money(rt, site, saved.config)) });
  });
  app.put("/answers/settings", async (c) => {
    const { site } = await open(c, "admin");
    const rt = c.get("rt");
    const body = await readJson<{ config?: unknown; key?: unknown }>(c);
    const now = await answerSettings(rt.db, site);
    const config = body.config === undefined ? now.config : readAnswerConfig(body.config, now.config);
    let key: { login: string; password: string } | null | undefined;
    if (body.key === null) key = null;
    else if (body.key !== undefined) {
      const k = body.key as { login?: unknown; password?: unknown };
      if (typeof k?.login !== "string" || typeof k.password !== "string" || !k.login.trim() || !k.password.trim() || k.login.length > 300 || k.password.length > 300) return fail(400, "Fill in the API login and the API password");
      key = { login: k.login.trim(), password: k.password.trim() };
    }
    await saveAnswerSettings(rt, site, config, key);
    const saved = await answerSettings(rt.db, site);
    return c.json({ ...saved, ...(await money(rt, site, saved.config)) });
  });
  app.post("/answers/questions", async (c) => {
    const { site } = await open(c, "admin");
    const db = c.get("rt").db;
    const text = optionalText((await readJson<{ text?: unknown }>(c)).text, "question");
    if (!text || text.length > 300) return fail(400, "Write a question of up to 300 characters");
    const id = randomId();
    // Counted in the same statement, so two at once can't pass the limit.
    const { changes } = await db.run(
      `INSERT INTO answer_questions (id, site_id, text, created_at) SELECT ?, ?, ?, CAST(? AS BIGINT) WHERE (SELECT COUNT(*) FROM answer_questions WHERE site_id = ?) < ${MAX_QUESTIONS}`,
      [id, site.id, text, Date.now(), site.id],
    );
    if (!changes) return fail(400, `You can track up to ${MAX_QUESTIONS} questions`);
    return c.json({ question: { id, text } });
  });
  app.get("/answers/questions/:questionId", async (c) => {
    const { site } = await open(c);
    const db = c.get("rt").db;
    const id = c.req.param("questionId")!;
    const question = await db.first<{ id: string; text: string }>("SELECT id, text FROM answer_questions WHERE id = ? AND site_id = ?", [id, site.id]);
    if (!question) return fail(404, "This question doesn't exist");
    const rows = await db.all<Record<string, string | number | null>>(
      "SELECT id, run_id, service, status, ts, answer, sources, mentioned, cited, place, brands, error FROM answers WHERE site_id = ? AND question_id = ? ORDER BY ts DESC, id LIMIT 200",
      [site.id, id],
    );
    return c.json({
      question,
      answers: rows.map((r) => ({ ...r, ts: Number(r.ts), mentioned: r.mentioned === null ? null : !!Number(r.mentioned), cited: r.cited === null ? null : !!Number(r.cited), sources: JSON.parse(String(r.sources || "[]")), brands: JSON.parse(String(r.brands || "[]")) })),
    });
  });
  app.delete("/answers/questions/:questionId", async (c) => {
    const { site } = await open(c, "admin");
    const db = c.get("rt").db;
    const id = c.req.param("questionId")!;
    // What was asked and paid stays, for the month's spending. What wasn't asked yet never is.
    await db.batch([
      { sql: "DELETE FROM answers WHERE site_id = ? AND question_id = ? AND status = 'waiting'", params: [site.id, id] },
      { sql: "DELETE FROM answer_questions WHERE site_id = ? AND id = ?", params: [site.id, id] },
    ]);
    return c.json({ ok: true });
  });
  app.post("/answers/run", async (c) => {
    const { site } = await open(c, "admin");
    const rt = c.get("rt");
    const run = await told(startRun(rt, site));
    // Starts now; the scheduler finishes what's left if the server stops.
    rt.waitUntil(workOnAnswers(rt, { siteId: site.id, until: Date.now() + 10 * 60_000 }).catch((err) => console.error(`[essy] AI answers of ${site.id} failed:`, err)));
    return c.json(run);
  });

  // ---- how people move -----------------------------------------------------------

  app.get("/journeys", async (c) => {
    const { site } = await open(c);
    const q = await period(c, site);
    return c.json({ range: { ...rangeInfo(q), ...rangeNotes(q, "visits") }, rows: await journeys(c.get("rt").db, rawWindow(q), { ai: c.req.query("ai") === "1", start: c.req.query("start") || undefined }) });
  });
  app.get("/returning", async (c) => {
    const { site } = await open(c);
    return c.json(await returning(c.get("rt").db, await queryFor(c, site)));
  });
  app.get("/errors", async (c) => {
    const { site } = await open(c);
    const q = await period(c, site);
    const rows = await c.get("rt").db.all<{ message: string; path: string; source: string; browser: string; hits: number; last_seen: number }>(
      `SELECT message, path, source, browser, SUM(hits) AS hits, MAX(last_seen) AS last_seen FROM page_errors WHERE site_id = ? AND ts >= ? AND ts < ?
       GROUP BY message, path, source, browser ORDER BY hits DESC, last_seen DESC LIMIT 200`,
      [site.id, q.range.from, q.range.to],
    );
    return c.json({ range: rangeInfo(q), rows: rows.map((r) => ({ ...r, hits: Number(r.hits), last_seen: Number(r.last_seen) })) });
  });

  // ---- saved views ---------------------------------------------------------------

  app.get("/views", async (c) => {
    const { site } = await open(c);
    const rows = await c.get("rt").db.all<{ id: string; name: string; filters: string }>("SELECT id, name, filters FROM saved_views WHERE site_id = ? ORDER BY name, id", [site.id]);
    return c.json({ views: rows.map((r) => ({ ...r, filters: JSON.parse(r.filters) })) });
  });
  app.post("/views", async (c) => {
    const { site } = await open(c, "admin");
    const db = c.get("rt").db;
    const body = await readJson<{ name?: unknown; filters?: unknown }>(c);
    const name = optionalText(body.name);
    if (!name || name.length > 60) return fail(400, "Give the view a name of up to 60 characters");
    const filters = JSON.stringify(body.filters);
    if (typeof body.filters !== "object" || body.filters === null || filters.length > 10_000) return fail(400, "The filters can't be saved");
    if (Number((await db.first<{ n: number }>("SELECT COUNT(*) AS n FROM saved_views WHERE site_id = ?", [site.id]))?.n) >= 50) return fail(400, "You can save up to 50 views");
    const id = randomId();
    await db.run("INSERT INTO saved_views (id, site_id, name, filters, created_at) VALUES (?, ?, ?, ?, ?)", [id, site.id, name, filters, Date.now()]);
    return c.json({ view: { id, name, filters: body.filters } });
  });
  app.delete("/views/:viewId", async (c) => {
    const { site } = await open(c, "admin");
    await c.get("rt").db.run("DELETE FROM saved_views WHERE id = ? AND site_id = ?", [c.req.param("viewId")!, site.id]);
    return c.json({ ok: true });
  });

  return app;
}

/** The instance's Essy Pro key. Only for whoever runs the instance. */
export function planRoutes() {
  const app = new Hono<AppEnv>();
  const admin = (c: C) => {
    if (!requireUser(c).is_admin) fail(403, "Admins only");
    return c.get("rt");
  };
  const answer = async (rt: Runtime, fresh = false) => ({ plan: await getPlan(rt, { fresh }), pro_open: !!proUrl(rt) });
  app.get("/", async (c) => c.json(await answer(admin(c), true)));
  app.put("/", async (c) => {
    const rt = admin(c);
    const { key } = await readJson<{ key?: unknown }>(c);
    if (typeof key !== "string" || !/^[\x21-\x7e]{8,300}$/.test(key.trim())) return fail(400, "Paste the key from your Essy Pro email");
    return c.json({ plan: await told(saveProKey(rt, key.trim())), pro_open: true });
  });
  for (const what of ["checkout", "portal"] as const) app.post(`/${what}`, async (c) => c.json({ url: await told(billingLink(admin(c), what)) }));
  app.delete("/", async (c) => {
    const rt = admin(c);
    await forgetProKey(rt);
    return c.json(await answer(rt));
  });
  return app;
}
