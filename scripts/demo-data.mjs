#!/usr/bin/env node
// Fills an empty website with made-up visits, sales and AI data, to look around in Essy without a real website.
//   node scripts/demo-data.mjs data/essy.db <website id>
// Stop Essy first. It refuses a website that already has visits. Every name, email and number here is invented.
import { DatabaseSync } from "node:sqlite";

const [file, siteId] = process.argv.slice(2);
if (!file || !siteId) {
  console.error("Usage: node scripts/demo-data.mjs <path to essy.db> <website id>");
  process.exit(1);
}
const db = new DatabaseSync(file);
const site = db.prepare("SELECT id, domain, created_by FROM sites WHERE id = ?").get(siteId);
if (!site) throw new Error("There is no website with this id");
if (db.prepare("SELECT 1 FROM sessions WHERE site_id = ? LIMIT 1").get(siteId)) throw new Error("This website already has visits. Use a new one for demo data.");

let seed = 20261227;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const pick = (rows) => {
  let r = rnd() * rows.reduce((a, x) => a + x[0], 0);
  return rows.find((x) => (r -= x[0]) < 0) ?? rows[rows.length - 1];
};
let count = 0;
const id = (p) => `demo_${p}_${siteId.slice(0, 4)}_${(++count).toString(36)}`;
const DAY = 86_400_000;
const now = Date.now();
const today = Math.floor(now / DAY) * DAY;
const insert = (table, row) => {
  const k = Object.keys(row);
  (insert[table + k] ??= db.prepare(`INSERT INTO ${table} (${k.join(", ")}) VALUES (${k.map(() => "?").join(", ")})`)).run(...Object.values(row).map((v) => v ?? null));
};

// weight, source, channel, referrer domain, chance to sign up, chance to pay
const SOURCES = [
  [34, "Google", "Organic Search", "google.com", 0.05, 0.012], [21, null, "Direct", null, 0.06, 0.018], [6, "ChatGPT", "AI", "chatgpt.com", 0.13, 0.05],
  [2.4, "Perplexity", "AI", "perplexity.ai", 0.12, 0.045], [1.3, "Claude", "AI", "claude.ai", 0.14, 0.05], [1, "Gemini", "AI", "gemini.google.com", 0.08, 0.02],
  [7, "X", "Organic Social", "x.com", 0.03, 0.005], [5, "Reddit", "Organic Social", "reddit.com", 0.04, 0.008], [4, "Bing", "Organic Search", "bing.com", 0.05, 0.012], [6, "newsletter", "Email", null, 0.09, 0.03],
];
const PAGES = [[30, "/"], [14, "/pricing"], [11, "/features"], [9, "/blog/best-invoice-apps"], [8, "/compare"], [6, "/blog/how-to-invoice-a-client"], [5, "/templates"], [3, "/about"]];
const AI_PAGES = [[34, "/compare"], [27, "/blog/best-invoice-apps"], [16, "/pricing"], [13, "/blog/how-to-invoice-a-client"], [10, "/"]];
const PLACES = [
  [38, "US", "California", "San Francisco", 37.77, -122.42], [9, "US", "New York", "New York", 40.71, -74.01], [13, "GB", "England", "London", 51.51, -0.13], [11, "IN", "Karnataka", "Bengaluru", 12.97, 77.59],
  [8, "DE", "Berlin", "Berlin", 52.52, 13.4], [6, "CA", "Ontario", "Toronto", 43.65, -79.38], [5, "FR", "Île-de-France", "Paris", 48.86, 2.35], [4, "AU", "New South Wales", "Sydney", -33.87, 151.21], [3, "BR", "São Paulo", "São Paulo", -23.55, -46.63], [3, "JP", "Tokyo", "Tokyo", 35.68, 139.69],
];
const DEVICES = [[46, "Desktop", "Chrome", "Mac OS"], [22, "Desktop", "Chrome", "Windows"], [24, "Mobile", "Safari", "iOS"], [14, "Mobile", "Chrome", "Android"], [4, "Desktop", "Firefox", "Windows"]];
const FIRST = ["Maya", "Tom", "Lena", "Ravi", "Ines", "Noah", "Aiko", "Omar", "Sofia", "Jonas", "Priya", "Lucas"];
const LAST = ["Novak", "Hill", "Berg", "Shah", "Costa", "Reed", "Mori", "Haddad", "Rossi", "Lind", "Nair", "Silva"];
const PLANS = [[60, 2900], [30, 5800], [10, 19900]];

db.exec("BEGIN");
const people = [];
let paid = 0;
for (let d = 89; d >= 0; d--) {
  const start = today - d * DAY;
  const weekend = [0, 6].includes(new Date(start).getUTCDay()) ? 0.62 : 1;
  const visits = Math.round((120 + (89 - d) * 1.1) * weekend * (0.85 + rnd() * 0.3));
  for (let i = 0; i < visits; i++) {
    // The last visits of today happen right now, so Live has people on it.
    const at = d === 0 && i < 14 ? now - rnd() * 240_000 : start + (0.25 + ((rnd() + rnd()) / 2) * 0.7) * DAY;
    if (at > now) continue;
    const back = people.length > 50 && rnd() < 0.22;
    const p = back ? people[Math.floor(rnd() * people.length)] : { id: id("v"), first: at, sessions: 0, place: pick(PLACES), device: pick(DEVICES), src: pick(SOURCES) };
    if (!back) people.push(p);
    if (at < p.first) continue;
    // AI brings more visits as time goes on.
    if (!back && p.src[2] === "AI" && rnd() < d / 160) p.src = SOURCES[0];
    const src = back && rnd() < 0.5 ? SOURCES[1] : p.src;
    const [, source, channel, domain] = src;
    const entry = pick(channel === "AI" ? AI_PAGES : PAGES)[1];
    const path = [entry];
    while (path.length < 6 && rnd() < 0.46) path.push(pick([[4, "/pricing"], [3, "/features"], [2, "/compare"], [2, "/templates"], [1, "/"]])[1]);
    // The comparison page has no next step for visitors from AI: something to fix.
    const signs = !p.email && !(channel === "AI" && entry === "/compare") && rnd() < src[4];
    const pays = !p.paid && rnd() < src[5] * (signs ? 4 : 0.6) && !(channel === "AI" && entry === "/compare");
    if (signs || pays) {
      p.name ??= `${FIRST[Math.floor(rnd() * 12)]} ${LAST[Math.floor(rnd() * 12)]}`;
      p.email ??= `${p.name.toLowerCase().replace(" ", ".")}.${count % 997}@example.com`;
      path.push("/signup");
    }
    const s = id("s");
    const steps = path.map((page, n) => ({ page, ts: Math.min(now, Math.round(at + n * (15_000 + rnd() * 60_000))) }));
    const end = steps[steps.length - 1].ts;
    insert("sessions", {
      id: s, site_id: siteId, visitor_id: p.id, started_at: Math.round(at), last_seen_at: end, duration: Math.round(end - at), pageviews: path.length, goals: signs ? 1 : 0, is_new: back ? 0 : 1,
      entry_page: entry, exit_page: path[path.length - 1], hostname: site.domain, referrer: domain ? `https://${domain}/` : null, referrer_domain: domain, source, channel,
      utm_source: channel === "Email" ? "newsletter" : null, utm_medium: channel === "Email" ? "email" : null, utm_campaign: channel === "Email" ? "december-tips" : null,
      country: p.place[1], region: p.place[2], city: p.place[3], latitude: p.place[4], longitude: p.place[5], browser: p.device[2], os: p.device[3], device: p.device[1], language: "en",
    });
    for (const x of steps) insert("events", { id: id("e"), site_id: siteId, session_id: s, visitor_id: p.id, ts: x.ts, type: "pageview", path: x.page, hostname: site.domain });
    if (signs) insert("events", { id: id("e"), site_id: siteId, session_id: s, visitor_id: p.id, ts: end, type: "goal", name: "signup", path: "/signup", hostname: site.domain });
    p.sessions++;
    p.last = end;
    p.firstSession ??= s;
    if (pays) {
      p.paid = true;
      paid++;
      const amount = pick(PLANS)[1];
      const customer = id("c");
      insert("payments", {
        id: id("p"), site_id: siteId, provider: "stripe", transaction_id: id("tx"), type: "new", amount, currency: "USD", revenue: amount, revenue_currency: "USD", ts: end, visitor_id: p.id,
        first_session_id: p.firstSession, last_session_id: s, touch_session_id: channel === "Direct" ? p.firstSession : s, customer_id: customer, email: p.email, name: p.name, subscription_id: id("sub"),
        description: amount > 10_000 ? "Yearly plan" : "Monthly plan", created_at: end, billing_interval: amount > 10_000 ? "year" : "month", billing_interval_count: 1,
      });
      insert("customers", { site_id: siteId, provider: "stripe", customer_id: customer, visitor_id: p.id, email: p.email, name: p.name, created_at: end });
    }
  }
}
for (const p of people) insert("visitors", { site_id: siteId, id: p.id, first_seen: Math.round(p.first), last_seen: p.last ?? Math.round(p.first), sessions: p.sessions, name: p.name, email: p.email, user_id: p.email ? p.id : null });

const BOTS = [["GPTBot", 9], ["OAI-SearchBot", 6], ["ChatGPT-User", 8], ["ClaudeBot", 5], ["PerplexityBot", 4], ["Perplexity-User", 2], ["Googlebot", 12], ["bingbot", 5], ["Bytespider", 3]];
const GOOGLE = [["/compare", 410, 0.0022], ["/blog/best-invoice-apps", 330, 0.013], ["/blog/how-to-invoice-a-client", 240, 0.017], ["/pricing", 60, 0.03], ["/", 90, 0.022]];
for (let d = 89; d >= 0; d--) {
  const ts = today - d * DAY;
  for (const [bot, rate] of BOTS) {
    for (const [w, path] of PAGES) {
      const hits = Math.round(rate * (w / 30) * (0.4 + rnd() * 1.4));
      if (!hits) continue;
      const fake = rnd() < 0.05 ? Math.min(hits, 1) : 0;
      const blocked = bot === "PerplexityBot" && path === "/templates" ? hits - fake : 0;
      const known = !["Bytespider"].includes(bot);
      insert("crawler_stats", { site_id: siteId, ts, bot, path, hits, verified: known ? hits - fake : 0, fake: known ? fake : 0, errors: 0, blocked });
    }
  }
  if (d < 1) continue;
  for (const [page, views, ctr] of GOOGLE) {
    const impressions = Math.round(views * (1.25 - d / 180) * (0.8 + rnd() * 0.4));
    insert("ai_search_stats", { site_id: siteId, ts, page, impressions, clicks: Math.round(impressions * ctr * (0.7 + rnd() * 0.6)) });
  }
  for (const [query, page, clicks, position] of [["best invoice app", "/blog/best-invoice-apps", 9, 4.2], ["how to invoice a client", "/blog/how-to-invoice-a-client", 7, 3.1], ["invoice app pricing", "/pricing", 3, 6.5], ["invoice templates", "/templates", 4, 8.8]]) {
    const c = Math.round(clicks * (0.6 + rnd() * 0.8));
    const impressions = c * 22 + Math.round(rnd() * 40);
    insert("search_stats", { site_id: siteId, ts, query, page, clicks: c, impressions, position: position * impressions });
  }
}
const day = (n) => new Date(today - n * DAY).toISOString().slice(0, 10);
insert("search_console", { site_id: siteId, property: `sc-domain:${site.domain}`, config: "demo", oldest: day(89), newest: day(1), recent_synced_at: now, created_at: now });
insert("ai_search_sync", { site_id: siteId, property: `sc-domain:${site.domain}`, oldest: day(89), newest: day(1), synced_at: now });

const check = (path, more = {}) =>
  insert("page_checks", {
    site_id: siteId, path, checked_at: now - 3_600_000,
    result: JSON.stringify({ path, checked_at: now - 3_600_000, status: 200, error: null, noindex: false, words: 840, scripts: true, title: "Invoices made simple", heading: "Send invoices in a minute", answers_first: true, updated_at: now - 40 * DAY, old: false, blocked: [], partial: false, ...more }),
  });
check("/");
check("/pricing");
check("/compare", { answers_first: false, updated_at: now - 420 * DAY, old: true });
check("/blog/best-invoice-apps");
check("/blog/how-to-invoice-a-client");
check("/templates", { blocked: ["PerplexityBot"] });
check("/features", { words: 21 });

const signal = (page, k) => ({ page, visits: 220 * k, ai_visits: Math.round(38 * k), ai_goals: Math.round(4 * k), revenue: 0, ai_revenue: 0, bot_reads: 160, bot_blocked: 0, bot_errors: 0, google_ai_views: 6000, google_ai_clicks: Math.round(70 * k) });
const total = { visits: 4100, ai_visits: 380, ai_goals: 41, google_ai_views: 29000, google_ai_clicks: 310 };
for (const [rule, page, title, ago] of [["few_clicks", "/blog/best-invoice-apps", "Give people a reason to click /blog/best-invoice-apps", 46], ["no_goal", "/pricing", "Show AI visitors the next step on /pricing", 17]]) {
  insert("fixes", { id: id("f"), site_id: siteId, rule, page, status: "done", title, before: JSON.stringify({ page: signal(page, 1), site: total }), source: "owner", done_at: now - ago * DAY, created_by: site.created_by, created_at: now - ago * DAY });
}

insert("answer_settings", { site_id: siteId, config: JSON.stringify({ brand: "Billow", aliases: [], competitors: ["Invoicely Pro", "PaperTrail", "QuickBill"], services: ["chatgpt", "gemini", "google_ai_mode"], repeats: 3, monthly_limit_micros: 5_000_000, location_code: 2840, language_code: "en" }) });
["What is the best invoice app for freelancers?", "How do I send an invoice to a client?", "Which invoice apps have a free plan?", "What are good alternatives to spreadsheets for invoices?"].forEach((text, q) => {
  const question = id("q");
  insert("answer_questions", { id: question, site_id: siteId, text, created_at: now - 20 * DAY + q });
  for (const service of ["chatgpt", "gemini", "google_ai_mode"]) {
    for (let r = 0; r < 6; r++) {
      const own = rnd() < [0.6, 0.35, 0.15, 0.4][q];
      const others = ["Invoicely Pro", "PaperTrail", "QuickBill"].filter(() => rnd() < 0.55);
      const names = own ? [...others.slice(0, 1), "Billow", ...others.slice(1)] : others;
      const cited = own && rnd() < 0.5;
      insert("answers", {
        id: id("a"), site_id: siteId, run_id: `demo_run_${r < 3 ? 1 : 2}`, question_id: question, question: text, service, status: "done", ts: now - (r < 3 ? 9 : 2) * DAY,
        answer: names.length ? `Popular choices are:\n\n${names.map((n, i) => `${i + 1}. ${n}: a simple way to make and send invoices.`).join("\n")}\n\nCompare the prices before you choose.` : "It depends on how many invoices you send. A template can be enough to start with.",
        sources: JSON.stringify([...(cited ? [{ title: "Compare invoice apps", url: `https://${site.domain}/compare`, domain: site.domain }] : []), { title: "Invoice apps, tested", url: "https://reviews.example/invoice-apps", domain: "reviews.example" }]),
        mentioned: own ? 1 : 0, cited: cited ? 1 : 0, place: own ? names.indexOf("Billow") + 1 : null, brands: JSON.stringify(others), cost_micros: 4000,
      });
    }
  }
});
for (const [message, path, hits] of [["Cannot read properties of null (reading 'value')", "/pricing", 34], ["Failed to load the payment form", "/signup", 11]]) insert("page_errors", { site_id: siteId, ts: today, message, path, source: "/assets/app.js", browser: "Safari", hits, last_seen: now - 900_000 });
insert("funnels", { id: id("fn"), site_id: siteId, name: "Pricing to sign-up", steps: JSON.stringify([{ type: "page", value: "/pricing" }, { type: "page", value: "/signup" }, { type: "goal", value: "signup" }]), created_at: now });
db.exec("COMMIT");
console.log(`Added ${people.length} made-up visitors and ${paid} made-up customers to ${site.domain}.`);
