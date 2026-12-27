import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/server/app";
import type { Runtime } from "../src/server/context";
import type { Database } from "../src/server/db/types";
import { botVerifier, refreshBotRanges } from "../src/server/lib/bot-ips";
import { syncAiSearch } from "../src/server/services/ai-search";
import { spent, startRun, workOnAnswers } from "../src/server/services/answers";
import { recordCrawls } from "../src/server/services/crawlers";
import { checkPulls } from "../src/server/services/pull-requests";
import { optionalFiles } from "../src/server/services/optional-files";
import { getSite, invalidateSite } from "../src/server/services/sites";
import { aiVisitsWithoutGoal, givePro, pagesAt } from "./essy-help";
import { testDb, testRuntime } from "./helpers";
import { pgliteDb } from "./pglite";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any;
const DAY = 86_400_000;
const FINDING = "no_goal:/compare";
const GPT = "Mozilla/5.0 (compatible; GPTBot/1.1; +https://openai.com/gptbot)";

// Nothing in here may reach the internet.
const net = vi.fn(async (_url: string, _init?: RequestInit): Promise<Response> => {
  throw new Error("no network in tests");
});

describe.each([
  ["sqlite", testDb],
  ["pglite", pgliteDb],
] as [string, () => Promise<Database>][])("Essy's own routes (%s)", (_name, makeDb) => {
  let rt: Runtime;
  let app: ReturnType<typeof createApp>;
  let site = "";
  let other = "";
  let outsider: ReturnType<typeof person>;
  let owner: ReturnType<typeof person>;
  let viewer: ReturnType<typeof person>;

  function person() {
    let cookie = "";
    return async (path: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<{ status: number; json: Json; text: string }> => {
      const res = await app.request(`http://essy.test${path}`, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = res.headers.get("set-cookie");
      if (set?.startsWith("essy_auth=")) cookie = set.split(";")[0];
      const text = await res.text();
      return { status: res.status, text, json: JSON.parse(text) };
    };
  }
  const at = (path: string, id = site) => `/api/sites/${id}${path}`;
  const finding = async () => (await owner(at("/fixes"))).json.findings.find((f: Json) => f.id === FINDING);

  beforeAll(async () => {
    vi.stubGlobal("fetch", net);
    rt = await testRuntime(await makeDb());
    app = createApp(() => rt);
    [owner, viewer, outsider] = [person(), person(), person()];
    await owner("/api/auth/signup", { email: "owner@example.com", password: "supersecret" });
    await owner("/api/admin/settings", { signupEnabled: true }, "PATCH");
    const id = (await viewer("/api/auth/signup", { email: "viewer@example.com", password: "supersecret" })).json.user.id;
    await outsider("/api/auth/signup", { email: "out@example.com", password: "supersecret" });
    site = (await owner("/api/sites", { domain: "example.com", timezone: "UTC", currency: "USD" })).json.site.id;
    other = (await outsider("/api/sites", { domain: "other.example", timezone: "UTC", currency: "USD" })).json.site.id;
    await rt.db.run("INSERT INTO site_members (site_id, user_id, role, can_see_revenue, created_at) VALUES (?, ?, 'viewer', 0, 0)", [site, id]);
    for (const s of [site, other]) await aiVisitsWithoutGoal(rt, s);
    const ts = Date.now() - 2 * DAY;
    await rt.db.run("INSERT INTO sessions (id, site_id, visitor_id, started_at, last_seen_at, entry_page, source, channel, goals) VALUES ('paid', ?, 'p', ?, ?, '/pricing', 'Perplexity', 'AI', 1)", [site, ts, ts]);
    await rt.db.run(
      `INSERT INTO payments (id, site_id, provider, transaction_id, type, amount, currency, revenue, revenue_currency, ts, first_session_id, last_session_id, touch_session_id, created_at)
       VALUES ('pay', ?, 'stripe', 't', 'new', 5800, 'USD', 5800, 'USD', ?, 'paid', 'paid', 'paid', ?)`,
      [site, ts, ts],
    );
  });
  beforeEach(() => {
    net.mockReset();
    net.mockRejectedValue(new Error("no network in tests"));
  });

  it("answers the contract, and leaves revenue out for members who can't see it", async () => {
    const pages = (await owner(at("/pages?period=30d"))).json;
    expect(Object.keys(pages).sort()).toEqual(["bots_seen", "currency", "findings", "google", "range", "rows"]);
    expect(pages.rows.find((r: Json) => r.page === "/pricing")).toMatchObject({ ai_visits: 1, ai_goals: 1, revenue: 5800, ai_revenue: 5800, google_ai_views: null });
    const detail = (await owner(at("/pages/detail?path=/pricing&period=30d"))).json;
    expect(detail).toMatchObject({ page: { page: "/pricing" }, check: null, findings: [], sources: [{ source: "Perplexity", visits: 1, revenue: 5800 }], google_days: [] });
    expect((await owner(at("/pages/detail"))).status).toBe(400);
    const status = (await owner(at("/status"))).json;
    expect(status).toEqual({ connected: 1, total: 5, updated: null, problem: null, fixes: 1 });
    const fixes = (await owner(at("/fixes"))).json;
    expect(Object.keys(fixes).sort()).toEqual(["checked", "checked_at", "findings", "has_goals", "past", "plan", "pro_open", "publisher", "waiting"]);
    expect(fixes).toMatchObject({ plan: null, pro_open: false, publisher: null, has_goals: true, findings: [{ id: FINDING, draft: null }] });
    for (const path of ["/pages?period=30d", "/pages/detail?path=/pricing&period=30d", "/fixes", "/answers", "/journeys", "/returning", "/errors", "/views", "/checks", "/status", "/answers/settings", "/publisher"]) {
      const r = await viewer(at(path));
      expect(r.status, path).toBe(200);
      expect(r.text, path).not.toMatch(/"(ai_)?revenue"|5800/);
      expect((await outsider(at(path))).status, path).toBe(404);
    }
  });

  it("lets viewers read and nothing more", async () => {
    for (const [method, path, body] of [
      ["POST", "/checks", {}], ["POST", "/fixes", { finding_id: FINDING, status: "done" }], ["DELETE", "/fixes/x"], ["POST", "/fixes/write", { finding_id: FINDING }],
      ["PUT", "/fixes/x/proposal", {}], ["POST", "/fixes/x/publish", {}], ["POST", "/fixes/x/undo", {}], ["PUT", "/publisher", {}], ["DELETE", "/publisher"], ["PUT", "/answers/settings", {}],
      ["POST", "/answers/questions", { text: "x" }], ["DELETE", "/answers/questions/x"], ["POST", "/answers/run", {}], ["POST", "/views", { name: "x", filters: [] }], ["DELETE", "/views/x"],
    ] as [string, string, unknown?][]) {
      expect((await viewer(at(path), body, method)).status, `${method} ${path}`).toBe(403);
    }
    for (const [method, body] of [["GET"], ["PUT", { key: "12345678" }], ["DELETE"]] as [string, unknown?][]) expect((await viewer("/api/plan", body, method)).status).toBe(403);
  });

  it("opens the website's own pages only, and remembers what it found", async () => {
    rt.openPage = pagesAt({
      "/robots.txt": { body: "User-agent: PerplexityBot\nDisallow: /compare" },
      "/compare": { body: `<title>Compare</title><h1>Compare</h1><p>${"word ".repeat(80)}</p>` },
      "/away": { status: 301, headers: { location: "https://evil.example/" } },
      "/inside": { status: 302, headers: { location: "http://169.254.169.254/latest" } },
    });
    const { json } = await owner(at("/checks"), { paths: ["/compare", "/away", "/inside", "/gone"] });
    expect(json.checks.map((c: Json) => [c.path, c.status, c.error && "error", c.blocked])).toEqual([
      ["/compare", 200, null, ["PerplexityBot"]], ["/away", null, "error", []], ["/inside", null, "error", []], ["/gone", 404, null, []],
    ]);
    expect((await owner(at("/checks"))).json.checks).toHaveLength(4);
    expect((await owner(at("/fixes"))).json.findings.map((f: Json) => f.id)).toEqual(["blocked_bot:/compare", "broken_page:/gone", FINDING]);
    for (const paths of [["https://evil.example"], ["//evil.example"], [5], "x", Array(21).fill("/a")]) expect((await owner(at("/checks"), { paths })).status).toBe(400);
    await rt.db.run("DELETE FROM page_checks");
  });

  it("marks a fix as done, compares before with after, and puts it back", async () => {
    const done = await owner(at("/fixes"), { finding_id: FINDING, status: "done", note: "New button", done_at: Date.now() - 29 * DAY });
    expect(done.json.fix).toMatchObject({ status: "done", note: "New button", page: "/compare" });
    // 29 days ago: the result is ready, and the page may be found again.
    let list = (await owner(at("/fixes"))).json;
    expect(list.past[0].result).toMatchObject({ ready: true, day: 28, before: { page: { ai_visits: 0 } }, after: { page: { ai_visits: 40 } } });
    expect(list.findings).toHaveLength(1);
    expect((await owner(at(`/fixes/${done.json.fix.id}`), undefined, "DELETE")).status).toBe(200);
    await owner(at("/fixes"), { finding_id: FINDING, status: "done" });
    list = (await owner(at("/fixes"))).json;
    expect([list.findings.length, list.waiting.length, list.past.length]).toEqual([0, 1, 0]);
    expect((await viewer(at("/fixes"))).text).not.toMatch(/"(ai_)?revenue"/);
    expect((await owner(at("/fixes"), { finding_id: FINDING, status: "skipped" })).status).toBe(404);
    const id = list.waiting[0].id;
    // Another website's owner can't reach it, by either address.
    for (const s of [site, other]) for (const m of ["GET", "DELETE"]) expect((await outsider(at(`/fixes/${id}`, s), undefined, m)).status).toBe(404);
    expect((await owner(at(`/fixes/${id}`), undefined, "DELETE")).status).toBe(200);
  });

  it("writes a fix with Pro, sends no visitor or money data, and publishes exactly what was approved, once", async () => {
    expect((await owner(at("/fixes/write"), { finding_id: FINDING })).status).toBe(403);
    await givePro(rt);
    rt.openPage = pagesAt({ "/compare": { body: "<h1>Compare</h1><p>Old words here</p>" } });
    let sent = "";
    net.mockImplementation(async (url, init) => {
      if (url === "https://pro.test/v1/plan") return Response.json({ active: true, trial: false, fixes_left: 5, fixes_total: 20, renews_at: null });
      expect(url).toBe("https://pro.test/v1/fixes");
      sent = String(init?.body);
      return Response.json({ summary: "Clearer", changes: [{ from: "Old words here", to: "New words" }] });
    });
    const { json } = await owner(at("/fixes/write"), { finding_id: FINDING });
    expect(json.fix).toMatchObject({ status: "proposed", source: "essy", proposal: { changes: [{ from: "Old words here", to: "New words" }] } });
    expect(Object.keys(JSON.parse(sent)).sort()).toEqual(["blocks", "finding", "page_title"]);
    expect(sent).not.toMatch(/5800|visitor_id|@example/);
    const id = json.fix.id;
    expect((await finding()).draft).toBe(id);

    // A WordPress website with one page.
    const post = { id: 7, link: "https://example.com/compare/", title: { raw: "Compare" }, content: { raw: "<p>Old words here</p>" } };
    let writes = 0;
    rt.getPublic = async (url) => {
      if (url.pathname.endsWith("/users/me")) return { status: 200, body: JSON.stringify({ capabilities: { edit_pages: true } }) };
      return { status: 200, body: JSON.stringify(url.searchParams.has("slug") ? (url.pathname.endsWith("/pages") ? [post] : []) : post) };
    };
    rt.postPublic = async (_url, body) => {
      writes++;
      await new Promise((r) => setTimeout(r, 20));
      const b = JSON.parse(body);
      if (b.content) post.content.raw = b.content;
      return { status: 200, body: "{}" };
    };
    const saved = await owner(at("/publisher"), { type: "wordpress", url: "https://example.com", user: "ed", password: "app-pass-word" }, "PUT");
    expect(saved.json).toEqual({ publisher: { type: "wordpress", label: "example.com" } });
    expect((await owner(at("/publisher"))).text).not.toContain("app-pass");
    expect(JSON.stringify(await rt.db.all("SELECT * FROM publishers"))).not.toContain("app-pass");
    expect((await owner(at("/publisher"), { type: "wordpress", url: "https://127.0.0.1", user: "ed", password: "x" }, "PUT")).status).toBe(400);

    const publish = (changes: unknown) => owner(at(`/fixes/${id}/publish`), { changes });
    expect((await publish([{ from: "Old words here", to: "Something else" }])).status).toBe(409);
    expect((await publish(undefined)).status).toBe(409);
    const changes = [{ from: "Old words here", to: "New words" }];
    expect((await Promise.all([publish(changes), publish(changes)])).map((r) => r.status).sort()).toEqual([200, 409]);
    expect([writes, post.content.raw]).toEqual([1, "<p>New words</p>"]);
    expect((await owner(at(`/fixes/${id}`))).json.fix).toMatchObject({ status: "done", published: { type: "wordpress", url: post.link } });
    expect((await owner(at(`/fixes/${id}`), undefined, "DELETE")).status).toBe(409);

    // Someone changed the page since: undoing stops, and their words stay.
    post.content.raw = "<p>New words by Ann</p><p>New words</p>";
    expect((await owner(at(`/fixes/${id}/undo`), {})).status).toBe(400);
    expect(post.content.raw).toContain("by Ann");
    post.content.raw = "<h2>By Ann</h2><p>New words</p>";
    expect((await owner(at(`/fixes/${id}/undo`), {})).json.fix).toMatchObject({ status: "proposed", done_at: null });
    expect(post.content.raw).toBe("<h2>By Ann</h2><p>Old words here</p>");
    expect((await owner(at(`/fixes/${id}/undo`), {})).status).toBe(409);

    // A failed try gives the claim back, so it can be tried again.
    rt.postPublic = async () => ({ status: 500, body: "" });
    expect((await publish(changes)).status).toBe(400);
    expect((await owner(at(`/fixes/${id}/proposal`), { summary: "", changes: [{ from: "a", to: "b" }] }, "PUT")).status).toBe(200);
    // After Pro ended, or the free fix was used: what Essy wrote can still be published and undone, but nobody else's text.
    await owner(at(`/fixes/${id}/proposal`), { summary: "", changes }, "PUT");
    rt.postPublic = async (_url, body) => ((post.content.raw = JSON.parse(body).content), { status: 200, body: "{}" });
    await givePro(rt, { active: false, trial: true, fixes_left: 0 });
    net.mockImplementation(async () => Response.json({ active: false, trial: true, fixes_left: 0, fixes_total: 1, renews_at: null }));
    expect((await owner(at("/fixes/write"), { finding_id: FINDING })).status).toBe(403);
    await rt.db.run("UPDATE fixes SET source = 'assistant' WHERE id = ?", [id]);
    expect((await publish(changes)).json.error).toMatch(/part of Essy Pro/);
    await rt.db.run("UPDATE fixes SET source = 'essy' WHERE id = ?", [id]);
    expect((await publish(changes)).status).toBe(200);
    expect(post.content.raw).toContain("New words");
    rt.config.proUrl = undefined;
    expect((await owner(at(`/fixes/${id}/undo`), {})).status).toBe(200);
    expect(post.content.raw).toContain("Old words here");
    expect((await owner(at(`/fixes/${id}`), undefined, "DELETE")).status).toBe(200);
    await owner(at("/publisher"), undefined, "DELETE");
  });

  it("opens a pull request on GitHub, never merges it, and closes it to undo", async () => {
    await givePro(rt);
    const calls: string[] = [];
    let file = "";
    net.mockImplementation(async (url, init) => {
      const path = url.replace("https://api.github.com/repos/jo/site", "");
      expect(path).not.toBe(url);
      calls.push(`${init?.method} ${path}`);
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      if (path === "") return Response.json({ full_name: "jo/site", permissions: { push: true } });
      if (path.startsWith("/git/ref/")) return Response.json({ object: { sha: "head" } });
      if (path.includes("recursive=1")) return Response.json({ tree: [{ path: "src/compare.md", type: "blob", sha: "b1", size: 10 }] });
      if (path === "/git/blobs/b1") return Response.json({ content: Buffer.from("# Compare\nOld wörds\n").toString("base64") });
      if (path === "/git/trees") file = body.tree[0].content;
      if (path === "/pulls") return Response.json({ number: 3, html_url: "https://github.com/jo/site/pull/3" });
      if (path === "/pulls/3") return Response.json({ merged: false, state: "open" });
      return Response.json({ sha: "x" });
    });
    expect((await owner(at("/publisher"), { type: "github", repo: "../x", branch: "main", token: "t" }, "PUT")).status).toBe(400);
    expect((await owner(at("/publisher"), { type: "github", repo: "https://github.com/jo/site", token: "gh-token" }, "PUT")).json.publisher).toEqual({ type: "github", label: "jo/site" });
    const { json } = await owner(at("/fixes"), { finding_id: FINDING, status: "skipped" });
    const id = json.fix.id;
    const changes = [{ from: "Old wörds", to: "New words" }];
    await rt.db.run("UPDATE fixes SET status = 'proposed', proposal = ? WHERE id = ?", [JSON.stringify({ summary: "", changes }), id]);
    expect((await owner(at(`/fixes/${id}/publish`), { changes })).json.fix).toMatchObject({ status: "in_review", done_at: null, before: null, published: { type: "github", url: "https://github.com/jo/site/pull/3" } });
    expect(file).toBe("# Compare\nNew words\n");
    expect((await owner(at(`/fixes/${id}/undo`), {})).status).toBe(200);
    expect(calls).toContain("PATCH /pulls/3");
    expect(calls.join()).not.toMatch(/merge|DELETE/);
    await rt.db.run("DELETE FROM fixes");
  });

  it("waits for the merge: the 28 days start then, and a closed pull request is a draft again", async () => {
    let pull: Json = { merged: false, merged_at: null, state: "open", closed_at: null };
    let looks = 0;
    net.mockImplementation(async (url) => {
      expect(url).toBe("https://api.github.com/repos/jo/site/pulls/3");
      looks++;
      return pull ? Response.json(pull) : new Response("", { status: 500 });
    });
    const add = async (id: string) =>
      rt.db.run("INSERT INTO fixes (id, site_id, rule, page, status, title, proposal, source, published, created_at) VALUES (?, ?, 'no_goal', '/compare', 'in_review', 't', ?, 'essy', ?, 1)", [
        id, site, JSON.stringify({ summary: "", changes: [{ from: "a", to: "b" }] }), JSON.stringify({ type: "github", url: "https://github.com/jo/site/pull/3", at: 1, ref: { number: 3, repo: "jo/site" } }),
      ]);
    const later = () => rt.db.run("UPDATE fixes SET pull_checked_at = 1");
    await add("pr-1");
    let list = (await viewer(at("/fixes"))).json;
    expect(list.waiting).toMatchObject([{ id: "pr-1", status: "in_review", result: null, done_at: null }]);
    expect(list.findings).toEqual([]);
    expect((await viewer(at("/fixes/pr-1"))).json).toMatchObject({ fix: { status: "in_review" }, result: null });
    await viewer(at("/fixes/pr-1"));
    expect(looks).toBe(1); // not on every look
    expect((await owner(at("/fixes/pr-1"), undefined, "DELETE")).status).toBe(409);
    expect((await outsider(at("/fixes/pr-1", other))).status).toBe(404);

    // GitHub fails: it says so, stays as it is, and may leave the list.
    pull = null;
    await later();
    expect((await owner(at("/fixes/pr-1"))).json.fix).toMatchObject({ status: "in_review", published: { problem: expect.stringMatching(/error 500/) } });

    // Merged three days ago.
    const merged = Date.now() - 3 * DAY;
    pull = { merged: true, merged_at: new Date(merged).toISOString(), state: "closed", closed_at: new Date(merged).toISOString() };
    await later();
    const done = (await owner(at("/fixes/pr-1"))).json;
    expect(done.fix).toMatchObject({ status: "done", done_at: merged, published: { merged_at: merged }, before: { page: { page: "/compare" } } });
    expect(done.fix.published.problem).toBeUndefined();
    expect(done.result).toMatchObject({ day: 3, ready: false });
    expect((await owner(at("/fixes"))).json.waiting).toMatchObject([{ status: "done" }]);
    expect((await owner(at("/fixes/pr-1/undo"), {})).json.error).toMatch(/already merged/);
    await rt.db.run("DELETE FROM fixes");

    // Closed without merging, seen by the daily job.
    pull = { merged: false, merged_at: null, state: "closed", closed_at: new Date(merged).toISOString() };
    await add("pr-2");
    looks = 0;
    await checkPulls(rt);
    expect((await finding()).draft).toBe("pr-2");
    expect((await owner(at("/fixes/pr-2"))).json.fix).toMatchObject({ status: "proposed", done_at: null, published: { closed_at: merged, undone_at: expect.any(Number) } });
    await checkPulls(rt);
    expect(looks).toBe(1);
    await rt.db.run("DELETE FROM fixes");

    // Another repository is connected: nothing is asked there.
    await add("pr-3");
    await rt.db.run("UPDATE fixes SET published = ?", [JSON.stringify({ type: "github", url: "https://github.com/jo/old/pull/3", at: 1, ref: { number: 3, repo: "jo/old" } })]);
    expect((await owner(at("/fixes/pr-3"))).json.fix.published.problem).toMatch(/Connect jo\/old again/);
    expect(looks).toBe(1);
    expect((await owner(at("/fixes/pr-3"), undefined, "DELETE")).status).toBe(200);
  });

  it("says from when on visits are there, and gives no result that deleted visits would bend", async () => {
    const now = Date.now();
    await rt.db.run("INSERT INTO fixes (id, site_id, rule, page, status, title, done_at, created_at) VALUES ('old', ?, 'x', '/compare', 'done', 't', ?, 1)", [site, now - 60 * DAY]);
    expect((await owner(at("/fixes/old"))).json.result).toMatchObject({ ready: true });
    expect((await owner(at("/pages?period=90d"))).json.range.limitedFrom).toBeUndefined();
    await rt.db.run("UPDATE sites SET raw_from = ? WHERE id = ?", [now - 40 * DAY, site]);
    for (const path of ["/pages?period=90d", "/pages/detail?path=/compare&period=90d", "/journeys?period=90d"]) expect((await owner(at(path))).json.range.limitedFrom, path).toMatch(/^\d{4}-/);
    expect((await owner(at("/pages?period=30d"))).json.range.limitedFrom).toBeUndefined();
    expect((await owner(at("/fixes/old"))).json.result).toBeNull();
    const { cohorts } = (await owner(at("/returning"))).json;
    expect(cohorts.length).toBeGreaterThan(3);
    expect(cohorts.length).toBeLessThan(8);
    expect(cohorts.every((c: Json) => c.from >= now - 40 * DAY)).toBe(true);
    await rt.db.run("UPDATE sites SET raw_from = NULL WHERE id = ?", [site]);
    await rt.db.run("DELETE FROM fixes");
  });

  it("asks AI apps within the monthly limit, each question once, and never counts a failure as an answer", async () => {
    expect((await owner(at("/answers/run"), {})).json.error).toMatch(/Connect a DataForSEO account/);
    const config = { brand: "Essy", competitors: ["Umami"], services: ["chatgpt"], repeats: 2, monthly_limit_micros: 8000 };
    const saved = await owner(at("/answers/settings"), { config, key: { login: "me", password: "api-pass" } }, "PUT");
    expect(saved.json).toMatchObject({ connected: true, config, spent_micros: 0, expected_micros: 0 });
    expect(saved.text).not.toContain("api-pass");
    expect(JSON.stringify(await rt.db.all("SELECT * FROM answer_settings"))).not.toContain("api-pass");
    for (const bad of [{ repeats: 9 }, { repeats: "2" }, { brand: "" }, { language_code: "e;" }, { competitors: "x" }]) expect((await owner(at("/answers/settings"), { config: bad }, "PUT")).status, JSON.stringify(bad)).toBe(400);
    const question = (await owner(at("/answers/questions"), { text: "Best 100% simple analytics?" })).json.question;
    expect((await owner(at("/answers"))).json).toMatchObject({ expected_count: 2, expected_micros: 8000, mentioned: null });

    const s = (await getSite(rt.db, site))!;
    expect((await startRun(rt, s)).count).toBe(2);
    await expect(startRun(rt, s)).rejects.toThrow(/already running/);
    let n = 0;
    const ask = async (_url: string, init?: RequestInit) => {
      expect(JSON.parse(String(init?.body))[0]).toMatchObject({ keyword: "Best 100%25 simple analytics?", force_web_search: true });
      const first = ++n === 1;
      await new Promise((r) => setTimeout(r, 10));
      return first ? Response.json({ status_code: 20000, tasks: [{ status_code: 20000, cost: 0.004, result: [{ markdown: "Umami and Essy", sources: [] }] }] }) : new Response("", { status: 500 });
    };
    await Promise.all([workOnAnswers(rt, { fetchFn: ask }), workOnAnswers(rt, { fetchFn: ask })]);
    expect(n).toBe(2);
    const report = (await owner(at("/answers"))).json;
    expect(report).toMatchObject({ mentioned: { share: 1, total: 1 }, failed: 1, waiting: 0, spent_micros: 8000 });
    // The month's money is used.
    expect(await spent(rt.db, site)).toBe(8000);
    expect((await owner(at("/answers/run"), {})).json.error).toMatch(/\$0\.00 of this month's limit is left/);
    const full = (await viewer(at(`/answers/questions/${question.id}`))).json;
    expect(full.answers.map((a: Json) => a.status).sort()).toEqual(["done", "failed"]);
    expect(full.answers.find((a: Json) => a.status === "done")).toMatchObject({ mentioned: true, place: 2, answer: "Umami and Essy" });
    expect((await outsider(at(`/answers/questions/${question.id}`, other))).status).toBe(404);
    for (let i = 0; i < 19; i++) await owner(at("/answers/questions"), { text: `q${i}` });
    expect((await owner(at("/answers/questions"), { text: "one more" })).status).toBe(400);
  });

  it("knows real bots from pretenders by their address, and doesn't store it", async () => {
    await refreshBotRanges(rt.db, Date.now(), async () => Response.json({ prefixes: [{ ipv4Prefix: "20.15.240.0/24" }, { ipv6Prefix: "2001:db8::/32" }] }));
    const verify = await botVerifier(rt.db);
    expect([verify("GPTBot", "20.15.240.9"), verify("GPTBot", "2001:db8::9"), verify("GPTBot", "9.9.9.9"), verify("GPTBot", null), verify("Bytespider", "9.9.9.9")]).toEqual(["verified", "verified", "fake", "unknown", "unknown"]);
    const s = (await getSite(rt.db, site))!;
    await recordCrawls(rt.db, s, [
      { path: "/compare", userAgent: GPT, ip: "20.15.240.9", status: 200 },
      { path: "/compare", userAgent: GPT, ip: "20.15.240.9", status: 403 },
      { path: "/compare", userAgent: GPT, ip: "9.9.9.9", status: 200 },
    ]);
    const report = (await owner(at("/stats/crawlers?period=7d"))).json;
    expect(report.crawlers[0]).toMatchObject({ name: "GPTBot", hits: 2, verified: 2, fake: 1, blocked: 1 });
    expect((await owner(at("/pages"))).json.rows.find((r: Json) => r.page === "/compare")).toMatchObject({ bot_reads: 1, bot_blocked: 1 });
    expect(JSON.stringify(await rt.db.all("SELECT * FROM crawler_stats"))).not.toContain("9.9.9.9");
  });

  it("says when Google's AI numbers can't be read, and never shows them as 0", async () => {
    const s = (await getSite(rt.db, site))!;
    const row = { site_id: site, property: "sc-domain:example.com", config: "broken", oldest: null, newest: null, recent_synced_at: null, last_error: null, created_at: 0 };
    await rt.db.run("INSERT INTO search_console (site_id, property, config, created_at) VALUES (?, ?, ?, 0)", [site, row.property, row.config]);
    await expect(syncAiSearch(rt, s, row)).rejects.toThrow(/Connect Search Console again/);
    expect((await owner(at("/status"))).json.problem).toBe("Google Search Console stopped updating");
    // Connected but nothing came yet: unknown, not 0.
    expect((await owner(at("/pages"))).json).toMatchObject({ google: { connected: true, ready: false }, rows: expect.arrayContaining([expect.objectContaining({ google_ai_views: null })]) });
  });

  it("shows journeys and saved views, and only this website's", async () => {
    const ts = Date.now() - DAY;
    await rt.db.batch(["/", "/", "/pricing", "/signup"].map((path, i) => ({ sql: "INSERT INTO events (id, site_id, session_id, visitor_id, ts, type, path) VALUES (?, ?, 'paid', 'p', ?, 'pageview', ?)", params: [`${site}-j${i}`, site, ts + i, path] })));
    expect((await owner(at("/journeys?ai=1&period=30d"))).json.rows).toEqual([{ visits: 1, pages: ["/", "/pricing", "/signup"] }]);
    expect((await outsider(at("/journeys?period=30d", other))).json.rows).toEqual([]);
    await rt.db.run("INSERT INTO visitors (site_id, id, first_seen, last_seen) VALUES (?, 'p', ?, ?)", [site, ts - DAY, ts]);
    const back = (await owner(at("/returning"))).json;
    expect([back.available, back.cohorts.length, back.cohorts.reduce((n: number, c: Json) => n + c.people, 0)]).toEqual([true, 8, expect.any(Number)]);
    const view = (await owner(at("/views"), { name: "US", filters: [{ dim: "country", op: "is", values: ["US"] }] })).json.view;
    expect((await viewer(at("/views"))).json.views).toEqual([view]);
    await outsider(at(`/views/${view.id}`, other), undefined, "DELETE");
    expect((await owner(at("/views"))).json.views).toHaveLength(1);
  });

  it("lets assistants propose, never publish", async () => {
    await givePro(rt);
    rt.openPage = pagesAt({ "/compare": { body: "<h1>Compare</h1><p>Old words here</p>" } });
    const { key } = (await owner("/api/account/tokens", { name: "ai" })).json;
    const rpc = async (name: string, args: object) => {
      const res = await app.request("http://essy.test/mcp", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { websiteId: site, ...args } } }) });
      return ((await res.json()) as Json).result;
    };
    expect(JSON.parse((await rpc("get_page", { path: "/compare" })).content[0].text)).toMatchObject({ main_fix: { id: FINDING }, page: { status: 200, text: [{ tag: "h1", text: "Compare" }, { tag: "p", text: "Old words here" }] } });
    expect((await rpc("propose_change", { finding_id: FINDING, summary: "s", changes: [{ from: "Not there", to: "x" }] })).content[0].text).toMatch(/aren't on the page/);
    expect((await rpc("propose_change", { finding_id: FINDING, summary: "s", changes: [{ from: "Old words here", to: "x" }] })).isError).toBeUndefined();
    expect((await owner(at(`/fixes/${(await finding()).draft}`))).json.fix).toMatchObject({ status: "proposed", source: "assistant", published: null });
    expect((await rpc("list_fixes", { websiteId: other })).content[0].text).toBe("Website not found");
    // A trial is active until its fix is used, and still doesn't open this.
    await givePro(rt, { active: true, trial: true, fixes_left: 1 });
    expect((await rpc("list_fixes", {})).content[0].text).toMatch(/part of Essy Pro/);
    const id = (await finding()).draft;
    expect((await owner(at(`/fixes/${id}/publish`), { changes: [{ from: "Old words here", to: "x" }] })).status).toBe(403);
  });

  it("connects and forgets a Pro key without ever showing it", async () => {
    net.mockImplementation(async () => Response.json({ error: "Unknown key" }, { status: 401 }));
    expect((await owner("/api/plan", { key: "wrong-key-1" }, "PUT")).json.error).toBe("Unknown key");
    net.mockImplementation(async () => Response.json({ active: true, trial: false, fixes_left: 3, fixes_total: 20, renews_at: null }));
    const saved = await owner("/api/plan", { key: "right-key-1" }, "PUT");
    expect(saved.json).toMatchObject({ plan: { active: true, fixes_left: 3 }, pro_open: true });
    expect(saved.text + JSON.stringify(await rt.db.all("SELECT * FROM instance"))).not.toContain("right-key-1");
    let auth: unknown;
    net.mockImplementation(async (url, init) => ((auth = (init?.headers as Json).Authorization), Response.json({ url: url.endsWith("/v1/portal") ? "javascript:alert(1)" : "https://checkout.stripe.com/c/1" })));
    expect((await owner("/api/plan/checkout", {})).json).toEqual({ url: "https://checkout.stripe.com/c/1" });
    expect(auth).toBe("Bearer right-key-1");
    expect((await owner("/api/plan/portal", {})).status).toBe(400);
    expect((await viewer("/api/plan/checkout", {})).status).toBe(403);
    expect((await owner("/api/plan", undefined, "DELETE")).json).toEqual({ plan: null, pro_open: true });
    // Without a key a new customer can still pay.
    await owner("/api/plan/checkout", {});
    expect(auth).toBeUndefined();
    rt.config.proUrl = undefined;
    expect((await owner("/api/plan/checkout", {})).json.error).toBe("Essy Pro isn't open yet");
  });

  it("offers the error file only when it's turned on and the visitor didn't opt out", async () => {
    const load = async (optedOut: boolean, type = "pageview") => {
      invalidateSite(site);
      return (await optionalFiles(rt, { type, websiteId: site, href: "https://example.com/", sessionId: "session-err-0001" }, optedOut)).load ?? [];
    };
    expect(await load(false)).not.toContain("errors");
    expect((await owner(at(""), { settings: { errors: true } }, "PATCH")).status).toBe(200);
    expect(await load(false)).toContain("errors");
    expect(await load(true)).not.toContain("errors");
    expect(await load(false, "goal")).not.toContain("errors");
    await owner(at(""), { settings: { errors: false } }, "PATCH");
    expect(await load(false)).not.toContain("errors");
  });

  it("deletes everything of a website with the website", async () => {
    const tables = ["ai_search_stats", "ai_search_sync", "page_checks", "fixes", "publishers", "answer_settings", "answer_questions", "answers", "page_errors", "saved_views"];
    await rt.db.batch([site, other].flatMap((s) => [
      { sql: "INSERT INTO ai_search_stats (site_id, ts, page, clicks, impressions) VALUES (?, 1, '/', 1, 1)", params: [s] },
      { sql: "INSERT INTO ai_search_sync (site_id, property) VALUES (?, 'x') ON CONFLICT (site_id) DO NOTHING", params: [s] },
      { sql: "INSERT INTO page_checks (site_id, path, checked_at, result) VALUES (?, '/z', 1, '{}')", params: [s] },
      { sql: "INSERT INTO fixes (id, site_id, rule, page, status, title, created_at) VALUES (?, ?, 'x', '/', 'skipped', 'x', 1)", params: [`del-${s}`, s] },
      { sql: "INSERT INTO publishers (site_id, type, config, label, created_at) VALUES (?, 'github', 'x', 'x', 1) ON CONFLICT (site_id) DO NOTHING", params: [s] },
      { sql: "INSERT INTO answer_settings (site_id, config) VALUES (?, '{}') ON CONFLICT (site_id) DO NOTHING", params: [s] },
      { sql: "INSERT INTO answer_questions (id, site_id, text, created_at) VALUES (?, ?, 'x', 1)", params: [`del-${s}`, s] },
      { sql: "INSERT INTO answers (id, site_id, run_id, question_id, question, service, status, ts) VALUES (?, ?, 'r', 'q', 'x', 'chatgpt', 'done', 1)", params: [`del-${s}`, s] },
      { sql: "INSERT INTO page_errors (site_id, ts, message, path, source, browser, hits, last_seen) VALUES (?, 1, 'm', '/', 's', 'b', 1, 1)", params: [s] },
      { sql: "INSERT INTO saved_views (id, site_id, name, filters, created_at) VALUES (?, ?, 'x', '[]', 1)", params: [`del-${s}`, s] },
    ]));
    expect((await owner(at(""), undefined, "DELETE")).status).toBe(200);
    for (const t of tables) {
      const n = async (s: string) => Number((await rt.db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t} WHERE site_id = ?`, [s]))!.n);
      expect([t, await n(site), (await n(other)) > 0]).toEqual([t, 0, true]);
    }
  });
});
