import { describe, expect, it } from "vitest";
import { canVerify, inRange, parseIp, readPrefixes } from "../src/server/lib/bot-ips";
import { parseRobots } from "../src/server/lib/page-check";
import { analyse, firstMention, likelyRange, readReply } from "../src/server/services/answers";
import { findProblems } from "../src/server/services/fixes";
import { countWords, judgePage, readText, type PageCheck } from "../src/server/services/page-checks";
import type { PageSignals } from "../src/server/services/page-signals";
import { cleanProposal } from "../src/server/services/pro";
import { changeHtml, likelyFiles, replaceOnce } from "../src/server/services/publish";
import type { Site } from "../src/server/services/sites";

const site = { id: "s1", domain: "example.com", settings: {} } as Site;
const NOW = Date.UTC(2026, 10, 1);
const open = (body: string, status = 200, headers: Record<string, string> = {}) => ({ res: { status, headers, body, truncated: false, certificateEnds: null }, url: new URL("https://example.com/p") });
const signals = (page: string, p: Partial<PageSignals> = {}): PageSignals => ({ page, visits: 0, ai_visits: 0, ai_goals: 0, revenue: 0, ai_revenue: 0, bot_reads: 0, bot_blocked: 0, bot_errors: 0, google_ai_views: null, google_ai_clicks: null, ...p });
const rules = (pages: PageSignals[], checks: PageCheck[] = [], hasGoals = true) => findProblems(pages, checks, { hasGoals }).map((f) => f.id);
const long = "word ".repeat(80);

describe("bot addresses", () => {
  it("tells which addresses are in a published range, IPv6 too", () => {
    expect(inRange("20.15.240.70", "20.15.240.64/28")).toBe(true);
    expect(inRange("20.15.240.80", "20.15.240.64/28")).toBe(false);
    expect(inRange("::ffff:20.15.240.70", "20.15.240.64/28")).toBe(true);
    expect(inRange("2001:4860:4801:10::1", "2001:4860:4801:10::/64")).toBe(true);
    expect(inRange("2001:4860:4801:11::1", "2001:4860:4801:10::/64")).toBe(false);
    expect(inRange("20.15.240.70", "::/0")).toBe(false);
    for (const bad of ["", "1.2.3", "1.2.3.999", "::1::2", "1:2:3", "x", "1.2.3.4; DROP"]) expect(parseIp(bad), bad).toBeNull();
    for (const bad of ["1.2.3.4/33", "1.2.3.4", "1.2.3.4/x", "1.2.3.4/-1"]) expect(inRange("1.2.3.4", bad), bad).toBe(false);
  });
  it("reads the lists as they're published, and nothing else", () => {
    expect(readPrefixes({ prefixes: [{ ipv4Prefix: "1.2.3.0/24" }, { ipv6Prefix: "2001:db8::/32" }, { x: 1 }] })).toEqual(["1.2.3.0/24", "2001:db8::/32"]);
    for (const bad of [null, {}, [], { prefixes: [] }, { prefixes: "1.2.3.0/24" }]) expect(readPrefixes(bad)).toBeNull();
    expect([canVerify("GPTBot"), canVerify("Bytespider")]).toEqual([true, false]);
  });
});

describe("the check-up", () => {
  it("notes blocked search bots, not blocked training bots", () => {
    const robots = parseRobots("User-agent: OAI-SearchBot\nDisallow: /p\n\nUser-agent: GPTBot\nDisallow: /\n");
    const check = judgePage(site, "/p", open(`<title>P</title><h1>Hi</h1><p>${long}</p>`), robots, NOW);
    expect(check.blocked).toEqual(["OAI-SearchBot"]);
    expect(rules([], [check])).toEqual(["blocked_bot:/p"]);
    expect(judgePage(site, "/other", open("x"), robots, NOW).blocked).toEqual([]);
    // No robots.txt could be read: nothing is claimed.
    expect(judgePage(site, "/p", open("x"), null, NOW).blocked).toEqual([]);
  });
  it("finds noindex in the page and in its headers", () => {
    const body = `<head><meta name="robots" content="noindex"></head><h1>Hi</h1><p>${long}</p>`;
    expect(rules([], [judgePage(site, "/p", open(body), null, NOW)])).toEqual(["noindex:/p"]);
    expect(judgePage(site, "/p", open(`<p>${long}</p>`, 200, { "x-robots-tag": "noindex" }), null, NOW).noindex).toBe(true);
  });
  it("finds pages that are empty until scripts run, and leaves short pages without scripts alone", () => {
    const app = judgePage(site, "/p", open('<div id="root"></div><script src="/a.js"></script><noscript>Turn on JavaScript please</noscript>'), null, NOW);
    expect([app.words, app.scripts]).toEqual([0, true]);
    expect(rules([], [app])).toEqual(["needs_scripts:/p"]);
    expect(rules([], [judgePage(site, "/p", open("<p>Short page</p>"), null, NOW)])).toEqual([]);
  });
  it("puts error pages that AI visitors land on first, and says nothing about pages that refuse Essy", () => {
    const gone = (path: string, status = 404) => judgePage(site, path, open("", status), null, NOW);
    expect(rules([signals("/b", { ai_visits: 3 })], [gone("/a"), gone("/b")])).toEqual(["ai_visitors_error:/b", "broken_page:/a"]);
    for (const s of [401, 403, 429]) expect(rules([], [gone("/a", s)])).toEqual([]);
    expect(rules([], [judgePage(site, "/a", { error: "The website didn't answer" }, null, NOW)])).toEqual([]);
  });
  it("reads text, dates and an early answer", () => {
    const check = judgePage(site, "/p", open(`<title>A &amp; B</title><h1>What is it?</h1><p>It is a small tool that shows what AI brings to every page you have.</p><h2>More</h2><script type="application/ld+json">{"dateModified":"2024-01-02"}</script>`), null, NOW);
    expect(check).toMatchObject({ title: "A & B", heading: "What is it?", answers_first: true, old: true, updated_at: Date.parse("2024-01-02") });
    expect(countWords("これはペンです")).toBeGreaterThan(2);
  });
  it("isn't slowed down by a page made to be slow", () => {
    const t = Date.now();
    readText("<script>".repeat(100_000));
    readText("<!--".repeat(200_000));
    readText("<nav".repeat(200_000));
    expect(Date.now() - t).toBeLessThan(3000);
  });
});

describe("findings from numbers", () => {
  const others = signals("/rest", { google_ai_views: 10_000, google_ai_clicks: 400 });
  it("asks for more clicks only where the gap is too big for chance", () => {
    const page = (views: number, clicks: number) => rules([others, signals("/p", { google_ai_views: views, google_ai_clicks: clicks })]);
    expect(page(1000, 5)).toEqual(["few_clicks:/p"]);
    expect(page(1000, 21)).toEqual([]); // more than half of the usual 40
    expect(page(299, 0)).toEqual([]); // too few views
    expect(rules([signals("/p", { google_ai_views: 5000, google_ai_clicks: 0 })])).toEqual([]); // nothing to compare with
  });
  it("asks for a next step only with enough AI visits, and only when goals are measured", () => {
    expect(rules([signals("/p", { ai_visits: 30 })])).toEqual(["no_goal:/p"]);
    expect(rules([signals("/p", { ai_visits: 29 })])).toEqual([]);
    expect(rules([signals("/p", { ai_visits: 99, ai_goals: 1 })])).toEqual([]);
    expect(rules([signals("/p", { ai_visits: 99, ai_revenue: 5 })])).toEqual([]);
    expect(rules([signals("/p", { ai_visits: 99 })], [], false)).toEqual([]);
  });
});

describe("AI answers", () => {
  it("gives the likely range", () => {
    const r = likelyRange(9, 30)!;
    expect([r.low, r.high].map((v) => Math.round(v * 100))).toEqual([17, 48]);
    const many = likelyRange(90, 300)!;
    expect([many.low, many.high].map((v) => Math.round(v * 100))).toEqual([25, 35]);
    expect(likelyRange(0, 0)).toBeNull();
    expect([likelyRange(0, 5)!.low, likelyRange(5, 5)!.high]).toEqual([0, 1]);
  });
  it("matches names as whole words, and not inside links", () => {
    expect(firstMention("Try Essy.", "essy")).toBe(4);
    expect(firstMention("Messy or Essyx", "Essy")).toBe(-1);
    expect(firstMention("a+b (C++) works", "C++")).toBe(5);
    const config = { brand: "Essy", aliases: ["Essy Data"], competitors: ["Plausible", "Umami"] };
    const src = [{ title: "", url: "https://blog.example.com/a", domain: "blog.example.com" }];
    expect(analyse("Plausible, then Essy Data and Umami", src, config, "www.example.com")).toEqual({ mentioned: true, cited: true, place: 2, brands: ["Plausible", "Umami"] });
    expect(analyse("See [this](https://essy.test/essy) https://essy.test", [{ title: "", url: "https://notexample.com", domain: "notexample.com" }], config, "example.com")).toMatchObject({ mentioned: false, cited: false, place: null });
  });
  it("reads each app's reply, and calls an empty one a failure", () => {
    const wrap = (result: unknown) => ({ status_code: 20000, tasks: [{ status_code: 20000, cost: 0.004, result: [result] }] });
    expect(readReply("chatgpt", wrap({ markdown: "Hi", sources: [{ url: "https://www.a.com/x", domain: "www.a.com", title: "A" }, { url: "javascript:alert(1)" }] }))).toEqual({ answer: "Hi", cost: 4000, sources: [{ url: "https://www.a.com/x", domain: "a.com", title: "A" }] });
    expect(readReply("google_ai_mode", wrap({ items: [{ type: "ai_overview", markdown: "G", references: null, items: [{ references: [{ url: "https://b.com", domain: "b.com" }] }] }] })).sources).toHaveLength(1);
    expect(() => readReply("gemini", wrap({ markdown: "" }))).toThrow(/no answer/);
    expect(() => readReply("gemini", { status_code: 40100, status_message: "nope" })).toThrow("nope");
  });
});

describe("changing text", () => {
  it("replaces words only where they stand exactly once", () => {
    expect(replaceOnce("a b c", "b", "x")).toBe("a x c");
    expect(replaceOnce("price", "price", "$& $1")).toBe("$& $1");
    expect(() => replaceOnce("a b", "z", "x")).toThrow(/aren't on the page any more/);
    expect(() => replaceOnce("b b", "b", "x")).toThrow(/more than once/);
    expect(changeHtml("<p>Tom &amp; Jo</p>", { from: "Tom & Jo", to: "<script>x</script>" })).toBe("<p>&lt;script&gt;x&lt;/script&gt;</p>");
  });
  it("accepts a proposal only when its words are on the page", () => {
    const ok = { summary: "s", changes: [{ from: "old  text", to: "new" }] };
    expect(cleanProposal(ok, "the old text here").changes).toHaveLength(1);
    expect(() => cleanProposal(ok, "something else")).toThrow(/aren't on the page/);
    for (const bad of [null, {}, { changes: [] }, { changes: [{ from: "a", to: "a" }] }, { changes: Array(11).fill({ from: "a", to: "b" }) }]) expect(() => cleanProposal(bad, null)).toThrow();
  });
  it("looks in files that belong to the page first, and never in packages", () => {
    expect(likelyFiles(["node_modules/pricing.md", "a.png", "content/about.md", "content/pricing.md"], "/pricing")).toEqual(["content/pricing.md", "content/about.md"]);
  });
});
