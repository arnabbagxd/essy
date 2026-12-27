import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Runtime } from "../src/server/context";
import type { Database } from "../src/server/db/types";
import { encryptString } from "../src/server/lib/crypto";
import { clearGoogleTokens, parseServiceAccountKey } from "../src/server/lib/google";
import { getAiSearchSync, syncAiSearch } from "../src/server/services/ai-search";
import { recordCrawls } from "../src/server/services/crawlers";
import { getSecret } from "../src/server/services/instance";
import { runScheduled } from "../src/server/services/scheduler";
import { getSite } from "../src/server/services/sites";
import { pagesAt } from "./essy-help";
import { testDb, testRuntime } from "./helpers";
import { pgliteDb } from "./pglite";

const DAY = 86_400_000;
const NOW = Date.now();

describe.each([
  ["sqlite", testDb],
  ["pglite", pgliteDb],
] as [string, () => Promise<Database>][])("Essy's scheduled work (%s)", (_name, makeDb) => {
  let rt: Runtime;
  const asked: string[] = [];

  beforeEach(async () => {
    rt = await testRuntime(await makeDb());
    await rt.db.run("INSERT INTO sites (id, domain, name, timezone, currency, settings, created_at) VALUES ('s1', 'example.com', 'x', 'UTC', 'USD', '{\"siteCheck\":true}', 0)");
    asked.length = 0;
    // Nothing in here may reach the internet.
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(String(url));
      if (String(url).endsWith(".json")) return Response.json({ prefixes: [{ ipv4Prefix: "20.15.240.0/24" }] });
      throw new Error("no network in tests");
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("looks at pages once a day, and stays out of what robots.txt keeps Essy from", async () => {
    const opened: string[] = [];
    const pages = pagesAt({ "/robots.txt": { body: "User-agent: *\nDisallow: /private" }, "/": { body: "<h1>Hi</h1>" }, "/private": { body: "x" }, "/open": { body: "x" } });
    rt.openPage = async (...args) => (opened.push(args[0].pathname), pages(...args));
    await rt.db.batch(["/private", "/open"].map((page, i) => ({ sql: "INSERT INTO sessions (id, site_id, visitor_id, started_at, last_seen_at, entry_page, source, channel) VALUES (?, 's1', 'v', ?, ?, ?, 'ChatGPT', 'AI')", params: [`x${i}`, NOW - DAY, NOW - DAY, page] })));
    expect(await runScheduled(rt, NOW)).toContain("page-checks");
    const checked = (await rt.db.all<{ path: string }>("SELECT path FROM page_checks ORDER BY path")).map((r) => r.path);
    expect(checked).toContain("/");
    expect(checked).toContain("/open");
    expect(opened).not.toContain("/private");
    expect(await runScheduled(rt, NOW + 3_600_000)).not.toContain("page-checks");
  });

  it("looks at each open pull request once a day", async () => {
    expect(await runScheduled(rt, NOW)).not.toContain("pull-requests");
    await rt.db.run("INSERT INTO fixes (id, site_id, rule, page, status, title, published, created_at) VALUES ('f', 's1', 'x', '/', 'in_review', 't', ?, 1)", [JSON.stringify({ type: "github", url: "https://github.com/a/b/pull/1", at: 1, ref: { number: 1, repo: "a/b" } })]);
    expect(await runScheduled(rt, NOW + 3_600_000)).toContain("pull-requests");
    expect(await runScheduled(rt, NOW + 7_200_000)).not.toContain("pull-requests");
    expect(await runScheduled(rt, NOW + 26 * 3_600_000)).toContain("pull-requests");
  });

  it("reads the bot addresses only once bots came, and then once a week", async () => {
    await runScheduled(rt, NOW);
    expect(asked.filter((u) => u.endsWith(".json"))).toEqual([]);
    await recordCrawls(rt.db, (await getSite(rt.db, "s1"))!, [{ path: "/", userAgent: "Mozilla/5.0 (compatible; GPTBot/1.1)", ip: "20.15.240.9", status: 200 }]);
    expect(await runScheduled(rt, NOW + 2 * 3_600_000)).toContain("bot-addresses");
    const lists = asked.filter((u) => u.endsWith(".json")).length;
    expect(lists).toBeGreaterThan(0);
    expect(await runScheduled(rt, NOW + 4 * 3_600_000)).not.toContain("bot-addresses");
    expect(asked.filter((u) => u.endsWith(".json"))).toHaveLength(lists);
  });

  it("adds up Google's AI numbers per page, and reading a day again doesn't count it twice", async () => {
    const pair = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
    const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
    const key = { type: "service_account", client_email: "a@p.iam.gserviceaccount.com", private_key: `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...der))}\n-----END PRIVATE KEY-----\n` };
    const row = { site_id: "s1", property: "sc-domain:example.com", config: await encryptString(await getSecret(rt), JSON.stringify(parseServiceAccountKey(key))), oldest: null, newest: null, recent_synced_at: null, last_error: null, created_at: 0 };
    const site = (await getSite(rt.db, "s1"))!;
    const fetchFn = async (url: string, init?: RequestInit) => {
      if (url === "https://oauth2.googleapis.com/token") return Response.json({ access_token: "t", expires_in: 3600 });
      expect(JSON.parse(String(init!.body))).toMatchObject({ dimensions: ["page"], scope: "generativeAi" });
      return Response.json({ rows: [{ keys: ["https://example.com/p/"], clicks: 2, impressions: 10 }, { keys: ["http://example.com/p?ref=x"], clicks: 1, impressions: 5 }] });
    };
    const total = async () => {
      const r = (await rt.db.first<{ c: number; i: number; d: number }>("SELECT SUM(clicks) AS c, SUM(impressions) AS i, COUNT(*) AS d FROM ai_search_stats WHERE page = '/p'"))!;
      return [Number(r.c), Number(r.i), Number(r.d)];
    };
    expect(await syncAiSearch(rt, site, row, { now: NOW, fetchFn })).toEqual({ days: 3, stopped: false });
    expect(await total()).toEqual([9, 45, 3]);
    // Half a day later the last three days are read again.
    await syncAiSearch(rt, site, row, { now: NOW + 0.9 * DAY, fetchFn });
    const [c, i, d] = await total();
    expect([c, i]).toEqual([d * 3, d * 15]);
    expect((await getAiSearchSync(rt.db, "s1"))!.last_error).toBeNull();
  });
});
