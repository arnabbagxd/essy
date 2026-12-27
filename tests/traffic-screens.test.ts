// Every traffic screen, drawn from the server's real answers: for an owner, and for someone who may not see money.
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Route, Router } from "wouter";
import { createApp } from "../src/server/app";
import type { Runtime } from "../src/server/context";
import type { Database } from "../src/server/db/types";
import { createSession, SESSION_COOKIE } from "../src/server/services/auth";
import { testDb, testRuntime } from "./helpers";
import { fillSite, SITE } from "./rollup-data";

const answers = new Map<string, { data?: unknown; error?: Error }>();
const asked = new Set<string>();
vi.mock("../src/dashboard/lib/api", async (original) => ({
  ...(await original<object>()),
  useApi: (path: string | null) => {
    if (path) asked.add(path);
    const known = path ? answers.get(path) : undefined;
    return { data: known?.data, error: known?.error ?? null, loading: !!path && !known, reload: () => {}, setData: () => {} };
  },
}));
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });

const { SiteContext } = await import("../src/dashboard/lib/context");
const screens: Record<string, [string, () => Promise<{ default: ComponentType }>, string?]> = {
  money: ["/money", () => import("../src/dashboard/pages/Money")],
  payments: ["/money/payments", () => import("../src/dashboard/pages/Payments")],
  sources: ["/sources", () => import("../src/dashboard/pages/Sources")],
  campaigns: ["/sources", () => import("../src/dashboard/pages/Sources"), "tab=campaigns"],
  "search terms": ["/sources", () => import("../src/dashboard/pages/Sources"), "tab=search"],
  ads: ["/sources", () => import("../src/dashboard/pages/Sources"), "tab=ads"],
  "one source": ["/sources/ChatGPT", () => import("../src/dashboard/pages/SourceDetails")],
  heatmaps: ["/heatmaps", () => import("../src/dashboard/pages/Heatmaps")],
  speed: ["/speed", () => import("../src/dashboard/pages/Speed")],
  visitors: ["/visitors", () => import("../src/dashboard/pages/Visitors")],
  "one visitor": ["/visitors/VISITOR", () => import("../src/dashboard/pages/VisitorProfile")],
  recordings: ["/recordings", () => import("../src/dashboard/pages/Recordings")],
  funnels: ["/funnels", () => import("../src/dashboard/pages/Funnels")],
  goals: ["/goals", () => import("../src/dashboard/pages/Goals")],
  journeys: ["/journeys", () => import("../src/dashboard/pages/Journeys")],
  returning: ["/returning", () => import("../src/dashboard/pages/Returning")],
  social: ["/social", () => import("../src/dashboard/pages/Social")],
};
const routes: Record<string, string> = { "one source": "/sources/:name", "one visitor": "/visitors/:id" };

describe("traffic screens", () => {
  let db: Database;
  let rt: Runtime;
  let app: ReturnType<typeof createApp>;
  let payer = "";
  const cookies: Record<string, string> = {};
  const get = async (as: string, path: string) => {
    const res = await app.request(`http://essy.test${path}`, { headers: { Cookie: cookies[as] } });
    const body = await res.json().catch(() => null);
    return res.ok ? { data: body } : { error: new Error(`${res.status} ${JSON.stringify(body)}`) };
  };

  beforeAll(async () => {
    db = await testDb();
    rt = await testRuntime(db);
    app = createApp(() => rt);
    await fillSite(db, { end: Date.now(), days: 40 });
    for (const [user, revenue] of [["owner", 1], ["blind", 0]] as const) {
      await db.run("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, 'x', ?)", [user, `${user}@team.example`, Date.now()]);
      await db.run("INSERT INTO site_members (site_id, user_id, role, can_see_revenue, created_at) VALUES (?, ?, ?, ?, ?)", [SITE, user, user === "owner" ? "owner" : "viewer", revenue, Date.now()]);
      const session = (await createSession(db, user)) as string | { token: string };
      cookies[user] = `${SESSION_COOKIE}=${typeof session === "string" ? session : session.token}`;
    }
    const made = await app.request(`http://essy.test/api/sites/${SITE}/funnels`, {
      method: "POST",
      headers: { Cookie: cookies.owner, "Content-Type": "application/json", Origin: "http://essy.test" },
      body: JSON.stringify({ name: "Prices", steps: [{ type: "page", value: "/", match: "equals" }, { type: "page", value: "/pricing", match: "equals" }, { type: "payment" }] }),
    });
    expect(made.ok).toBe(true);
    payer = (await db.first<{ visitor_id: string }>("SELECT visitor_id FROM payments LIMIT 1"))!.visitor_id;
  });
  afterAll(() => db.close?.());

  async function draw(as: string, name: string) {
    const [at, load, search = ""] = screens[name];
    const path = at.replace("VISITOR", payer);
    const Page = (await load()).default;
    const site = (await get(as, `/api/sites/${SITE}`)).data;
    const meta = (await get(as, `/api/sites/${SITE}/stats/meta`)).data;
    const value = { statsBase: `/api/sites/${SITE}/stats`, site: site.site, meta, role: site.role, isPublic: false, canSeeRevenue: site.canSeeRevenue, reloadSite: () => {}, reloadMeta: () => {} };
    answers.clear();
    let html = "";
    // An answer can lead to the next question.
    for (let round = 0; round < 6; round++) {
      asked.clear();
      html = renderToStaticMarkup(createElement(SiteContext.Provider, { value }, createElement(Router, { ssrPath: path, ssrSearch: search, children: createElement(Route, { path: routes[name] ?? at }, createElement(Page)) })));
      const open = [...asked].filter((p) => !answers.has(p));
      if (!open.length) break;
      for (const p of open) answers.set(p, await get(as, p));
    }
    return { html, failed: [...answers].filter(([, a]) => a.error).map(([p, a]) => `${p}: ${a.error!.message}`) };
  }

  it.each(Object.keys(screens))("%s, for an owner", async (name) => {
    const { html, failed } = await draw("owner", name);
    expect(failed).toEqual([]);
    expect(html).toMatch(/<h1/);
    expect(html).not.toMatch(/NaN|undefined|Infinity|\[object/);
  });

  it.each(Object.keys(screens).filter((n) => !["money", "payments", "ads"].includes(n)))("%s, without money", async (name) => {
    const { html, failed } = await draw("blind", name);
    expect(failed).toEqual([]);
    expect(html).not.toMatch(/\$\d|NaN|undefined/);
    expect(html).not.toMatch(/>(Money|Paid|They paid)</);
  });
});
