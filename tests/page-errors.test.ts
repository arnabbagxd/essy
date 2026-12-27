import { buildSync } from "esbuild";
import vm from "node:vm";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { Database } from "../src/server/db/types";
import { ingestEvent, type IncomingEvent } from "../src/server/services/ingest";
import { deleteOldPageErrors, KEEP_ERRORS_MS, MAX_ROWS_PER_DAY, recordPageErrors } from "../src/server/services/page-errors";
import { getSite, invalidateSite } from "../src/server/services/sites";
import { cleanMessage, cleanSource } from "../src/tracker/error-text";
import { testDb, testRuntime } from "./helpers";
import { pgliteDb } from "./pglite";

const build = (file: string, define = {}, minify = false) =>
  buildSync({ entryPoints: [`src/tracker/${file}.ts`], bundle: true, write: false, minify, format: "iife", target: ["es2017"], define }).outputFiles[0].text;

describe("what's kept of an error", () => {
  it("removes what could be about someone", () => {
    expect(cleanMessage("Failed to load https://shop.test/a?token=abc#x now")).toBe("Failed to load https://shop.test/a now");
    expect(cleanMessage("No route /cart?email=jo%40x.org&a=1")).toBe("No route /cart");
    expect(cleanMessage("No user jo.doe+x@mail.example.org here")).toBe("No user [email] here");
    expect(cleanMessage("Order 1234567 and card 4242 4242 4242 4242 failed")).toBe("Order [number] and card [number] failed");
    expect(cleanMessage("Bad key sk_" + "live_51Habcdefghijklmnopqrstu")).toBe("Bad key [id]");
    expect(cleanMessage('Unexpected token \'J\', "Jane Doe, 5 High St"... is not valid JSON')).toBe("Unexpected token 'J', [text]... is not valid JSON");
    expect(cleanMessage(`Can't find "${"private words ".repeat(5)}"`)).toBe("Can't find [text]");
    expect(cleanMessage("First\n    at secret (app.js:1)")).toBe("First");
    expect(cleanMessage("a\u0000b")).toBe("a b");
    expect(cleanMessage("x ".repeat(900)).length).toBeLessThanOrEqual(200);
    for (const v of [undefined, null, {}, 5]) expect(cleanMessage(v)).toBe("");
  });
  it("keeps useful messages as they are", () => {
    for (const m of ["Cannot read properties of undefined (reading 'price')", "x is not a function", "Request failed with status code 404"]) expect(cleanMessage(m)).toBe(m);
  });
  it("stays quick on hostile input", () => {
    const start = performance.now();
    for (const s of ["a@".repeat(5000), "'".repeat(9999), "1 ".repeat(5000), "a?b=".repeat(2500), "https://".repeat(1200)]) cleanMessage(s);
    expect(performance.now() - start).toBeLessThan(500);
  });
  it("shortens the script's address", () => {
    expect(cleanSource("https://shop.test/js/app.js?v=1#x", 12, "shop.test")).toBe("/js/app.js:12");
    expect(cleanSource("https://cdn.test/lib.js", undefined, "shop.test")).toBe("cdn.test/lib.js");
    for (const v of ["chrome-extension://abc/x.js", "blob:https://shop.test/1", "", 5]) expect(cleanSource(v, 1, "shop.test")).toBe("");
    expect(cleanSource(`https://shop.test/${"é".repeat(900)}`, 123, "shop.test").length).toBeLessThanOrEqual(200);
  });
});

function run(opts: { dnt?: boolean; gpc?: boolean; early?: unknown[] } = {}) {
  const sent: { type: string; data: { errors: Record<string, string>[] }; beacon: boolean }[] = [];
  const on: Record<string, (e: unknown) => void> = {};
  const timers: (() => void)[] = [];
  const errors = [...(opts.early ?? [])] as unknown[];
  const g: Record<string, unknown> = {
    navigator: { doNotTrack: opts.dnt ? "1" : null, globalPrivacyControl: !!opts.gpc },
    essy: { errors, send: (type: string, data: never, beacon: boolean) => sent.push({ type, data, beacon }) },
    addEventListener: (t: string, f: (e: unknown) => void) => void (on[t] = f),
    setTimeout: (f: () => void) => timers.push(f),
    URL,
  };
  g.window = g;
  vm.runInNewContext(build("errors"), g);
  const HREF = "https://shop.test/pricing?email=a#top";
  return { sent, errors, fail: (e: object, href = HREF) => errors.push([e, href]), flush: () => timers.splice(0).forEach((f) => f()), tell: (type: string, value?: unknown) => on.essy({ detail: { type, value } }), hide: () => on.pagehide({}) };
}
const err = (message: unknown, filename = "https://shop.test/app.js?v=2", lineno = 3) => ({ type: "error", message, filename, lineno });

describe("script.errors.js", () => {
  it("sends what failed before it loaded, and after, without private parts", () => {
    const t = run({ early: [[err("Boom"), "https://shop.test/pricing"]] });
    t.fail({ type: "unhandledrejection", reason: new Error("No user a@b.co") });
    expect(t.sent).toEqual([]);
    t.flush();
    expect(JSON.parse(JSON.stringify(t.sent))).toEqual([{ type: "error", beacon: true, data: { errors: [
      { href: "https://shop.test/pricing", message: "Boom", source: "/app.js:3" },
      { href: "https://shop.test/pricing#top", message: "No user [email]", source: "" },
    ] } }]);
  });
  it("sends each error once per page view, and at most five", () => {
    const t = run();
    for (let i = 0; i < 9; i++) t.fail(err("Same")), t.fail(err(`Different ${"abcdefghi"[i]}`));
    t.hide();
    expect(t.sent[0].data.errors).toHaveLength(5);
    t.tell("pageview");
    t.fail(err("Same"));
    t.hide();
    expect(t.sent).toHaveLength(2);
    t.hide();
    expect(t.sent).toHaveLength(2);
  });
  it("skips extensions, other websites' hidden errors and what it can't describe", () => {
    const t = run();
    for (const e of [err("Script error.", ""), err("x", "chrome-extension://a/b.js"), { type: "unhandledrejection", reason: undefined }, { type: "unhandledrejection", reason: { a: 1 } }, { type: "unhandledrejection", get reason() { throw new Error("trap"); } }]) t.fail(e);
    t.hide();
    expect(t.sent).toEqual([]);
  });
  it("sends nothing after a no", () => {
    for (const o of [{ dnt: true }, { gpc: true }]) {
      const t = run(o);
      t.fail(err("Boom"));
      t.flush();
      expect(t.sent).toEqual([]);
    }
    const t = run();
    t.fail(err("Boom"));
    t.tell("consent", false);
    t.hide();
    expect(t.sent).toEqual([]);
  });
  it("stays small", () => {
    const main = build("script", { __HASH_MODE__: "false", __COOKIELESS__: "false", __CONSENT__: "false" }, true);
    expect(gzipSync(main).length).toBeLessThan(4700);
    expect(gzipSync(build("errors", {}, true)).length).toBeLessThan(1300);
  });
});

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const meta = { ip: "203.0.113.7", userAgent: UA, geo: null };
let made = 0;

describe.each([["sqlite", testDb], ["pglite", pgliteDb]] as [string, () => Promise<Database>][])("stored errors (%s)", (_n, makeDb) => {
  const start = async (settings: object = { errors: true }) => {
    const db = await makeDb();
    const rt = await testRuntime(db);
    const id = `error-site-${++made}`;
    await db.run("INSERT INTO sites (id, domain, name, timezone, currency, settings, created_at) VALUES (?, 'shop.test', 'Shop', 'UTC', 'USD', ?, 0)", [id, JSON.stringify(settings)]);
    invalidateSite(id);
    const visit = `visit-${made}-abcdefgh`;
    const send = (e: Partial<IncomingEvent>) => ingestEvent(rt, { websiteId: id, href: "https://shop.test/pricing", visitorId: `visitor-${made}-abcd`, sessionId: visit, ...e }, meta);
    const rows = () => db.all<Record<string, unknown>>("SELECT * FROM page_errors WHERE site_id = ? ORDER BY message", [id]);
    return { db, rt, id, visit, send, rows };
  };
  const one = (message = "Boom", href = "https://shop.test/pricing") => ({ type: "error", errors: [{ href, message, source: "/app.js:3" }] });

  it("adds the same error up per hour, and cleans it again", async () => {
    const t = await start();
    await t.send({ type: "pageview" });
    expect((await t.send(one("Boom a@b.co"))).ok).toBe(true);
    await t.send(one("Boom a@b.co"));
    const rows = await t.rows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ message: "Boom [email]", path: "/pricing", source: "/app.js:3", browser: "Chrome" });
    expect([Number(rows[0].hits), Number(rows[0].ts) % 3_600_000]).toEqual([2, 0]);
    // It isn't a visit or an event of its own.
    expect(Number((await t.db.first<{ n: number }>("SELECT COUNT(*) AS n FROM events WHERE site_id = ?", [t.id]))!.n)).toBe(1);
  });

  it("refuses pages the visit didn't view, excluded pages, nonsense, and websites that didn't ask", async () => {
    const t = await start({ errors: true, excludedPaths: ["/secret"] });
    await t.send({ type: "pageview" });
    await t.send({ type: "pageview", href: "https://shop.test/secret" });
    for (const href of ["https://shop.test/other", "https://shop.test/secret", "nonsense"]) expect(await t.send(one("Boom", href))).toEqual({ ok: false, reason: "unknown_page" });
    for (const errors of [undefined, [], "x", [null]]) expect(await t.send({ type: "error", errors })).toEqual({ ok: false, reason: "invalid_error" });
    expect(await t.rows()).toEqual([]);
    const off = await start({});
    await off.send({ type: "pageview" });
    expect(await off.send(one())).toEqual({ ok: false, reason: "errors_off" });
  });

  it("stops one visit, and one website, from filling the table", async () => {
    const t = await start();
    await t.send({ type: "pageview" });
    const now = Date.now();
    const hour = Math.floor(now / 3_600_000) * 3_600_000;
    await t.db.batch(Array.from({ length: MAX_ROWS_PER_DAY - 1 }, (_, i) => ({ sql: "INSERT INTO page_errors VALUES (?, ?, ?, '/pricing', '', 'Chrome', 1, ?)", params: [t.id, hour, `made ${i}`, now] })));
    const site = (await getSite(t.db, t.id))!;
    const save = (message: string) => recordPageErrors(t.rt, site, { sessionId: t.visit, errors: [{ href: "https://shop.test/pricing", message }] }, now);
    await save("last one");
    await save("too many");
    await save("last one");
    const rows = await t.rows();
    expect(rows).toHaveLength(MAX_ROWS_PER_DAY);
    expect(Number(rows.find((r) => r.message === "last one")!.hits)).toBe(2);
    let last = await save("last one");
    for (let i = 0; i < 40; i++) last = await save("last one");
    expect(last).toEqual({ ok: false, reason: "too_many" });
  });

  it("holds the longest texts, and forgets old errors", async () => {
    const t = await start();
    const long = "語 界".repeat(400);
    const href = `https://shop.test/${"語".repeat(480)}`;
    await t.send({ type: "pageview", href });
    expect((await t.send({ type: "error", errors: [{ href, message: long, source: `/${long}.js:9` }] })).ok).toBe(true);
    await deleteOldPageErrors(t.db);
    expect(await t.rows()).toHaveLength(1);
    await deleteOldPageErrors(t.db, Date.now() + KEEP_ERRORS_MS + 3_600_001);
    expect(await t.rows()).toEqual([]);
  });
});
