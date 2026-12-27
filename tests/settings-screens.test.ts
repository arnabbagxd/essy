import { createElement as h, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Router } from "wouter";
import { AuthContext, SiteContext } from "../src/dashboard/lib/context";
import type { Instance, Site, User } from "../src/dashboard/lib/types";
import { AccountPage } from "../src/dashboard/pages/Account";
import { ForgotPasswordPage, LoginPage, SignupPage } from "../src/dashboard/pages/Auth";
import { NewSitePage } from "../src/dashboard/pages/NewSite";
import { movedSetting, SettingsPage } from "../src/dashboard/pages/Settings";
import { goalName } from "../src/dashboard/pages/settings/GoalCode";
import { isHttps } from "../src/dashboard/pages/settings/Plan";
import { PublisherForm } from "../src/dashboard/pages/settings/Publisher";

const site: Site = { id: "abc", domain: "example.com", name: "Example", timezone: "UTC", currency: "USD", settings: { cookieless: true }, share_token: null, created_at: 0 };
const instance = { version: "9.9.9", platform: "node", hasUsers: true, signupEnabled: false, emailEnabled: false, passwordReset: false, googleOAuth: false } as Instance;

// The screens read their own address while they render.
beforeAll(() => void vi.stubGlobal("window", { location: new URL("https://essy.example.com/") }));
afterAll(() => void vi.unstubAllGlobals());

function show(page: ReactNode, opts: { user?: Partial<User>; instance?: Partial<Instance>; search?: string } = {}) {
  const user = opts.user ? ({ id: "u", email: "me@example.com", name: "Me", is_admin: 0, ...opts.user } as User) : null;
  const siteValue = { statsBase: "/api/sites/abc/stats", site, meta: null, role: "owner", isPublic: false, canSeeRevenue: true, reloadSite: () => {}, reloadMeta: () => {} };
  const inSite = h(SiteContext.Provider, { value: siteValue as never }, page);
  const signedIn = h(AuthContext.Provider, { value: { user, instance: { ...instance, ...opts.instance }, refresh: async () => {} } as never }, inSite);
  return renderToString(h(Router, { ssrPath: "/", ssrSearch: opts.search ?? "", children: signedIn }));
}

describe("settings", () => {
  it.each([
    ["websites", "Which visit gets the money"],
    ["connections", "Google Search Console"],
    ["ai-tools", "API keys"],
    ["goals", "Main goal"],
    ["team", "Who can open this website"],
    ["sharing", "Show your numbers to people"],
    ["alerts", "Get a message when something happens"],
    ["privacy", "Remember visitors who come back"],
    ["account", "Same as device"],
    ["plan", "Tracking is free"],
    ["data", "Delete this website"],
    ["updates", "9.9.9"],
  ])("shows %s", (tab, text) => {
    const html = show(h(SettingsPage, { tab }), { user: {} });
    expect(html).toContain(text);
    expect(html).toContain('aria-current="page"');
  });

  it("opens the connection a link asks for", () => {
    const at = (open: string) => show(h(SettingsPage, { tab: "connections" }), { user: {}, search: `open=${open}` });
    expect(at("script")).toContain("Track errors people hit");
    expect(at("wordpress")).toContain("Application password");
    expect(at("nothing")).not.toContain("Track errors people hit");
  });

  it.each([
    ["wordpress", "Application password"],
    ["github", "Access token"],
  ] as const)("hides the %s secret", (type, label) => {
    const html = show(h(PublisherForm, { site, type, current: null, onChange: () => {} }));
    const field = html.match(new RegExp(`<input[^>]*aria-label="${label}"[^>]*>`))?.[0] ?? "";
    expect(field).toContain('type="password"');
    expect(field.toLowerCase()).toContain('autocomplete="off"');
  });

  it("keeps the earlier addresses working", () => {
    expect(movedSetting("general", "")).toBe("websites");
    expect(movedSetting("tracking", "")).toBe("connections?open=script");
    expect(movedSetting("revenue", "")).toBe("connections?open=payments");
    for (const tab of ["exclusions", "replay"]) expect(movedSetting(tab, "")).toBe("privacy");
    expect(movedSetting("api", "")).toBe("ai-tools");
    expect(movedSetting("report", "")).toBe("sharing");
    for (const tab of ["team", "alerts", "data", "connections"]) expect(movedSetting(tab, "")).toBeNull();
    expect(movedSetting("constructor", "")).toBe("websites");
  });

  it("takes people back from Google to what they were connecting", () => {
    expect(movedSetting("general", "google=search-console&google_error=denied")).toBe("connections?google=search-console&google_error=denied");
    expect(movedSetting("data", "google=google-ads")).toBe("connections?google=google-ads");
    expect(movedSetting("data", "google=ga4")).toBeNull();
  });

  it("opens only https addresses to pay", () => {
    expect(isHttps("https://pay.example.com/x")).toBe(true);
    for (const bad of ["http://pay.example.com", "javascript:alert(1)", "/pay", "", null, undefined]) expect(isHttps(bad)).toBe(false);
  });

  it("shows the server's people only to its admins", () => {
    expect(show(h(AccountPage), { user: { is_admin: 1 } })).toContain("People on this server");
    expect(show(h(AccountPage), { user: {} })).not.toContain("People on this server");
  });
});

describe("getting in", () => {
  it("shows the sign-in pages", () => {
    expect(show(h(LoginPage))).not.toContain("Forgot your password");
    expect(show(h(LoginPage), { instance: { passwordReset: true } })).toContain("Forgot your password");
    expect(show(h(ForgotPasswordPage))).toContain("No email is set up");
    expect(show(h(SignupPage), { instance: { hasUsers: false, signupEnabled: true } })).toContain("You are the first person here");
  });

  it("starts the set-up with the website", () => {
    const html = show(h(NewSitePage), { user: {} });
    expect(html).toContain("Which website do you want to track?");
    expect(html).toContain("without cookies");
  });

  it("makes goal names the script takes", () => {
    expect(goalName(" Book a call! ")).toBe("book_a_call");
    expect(goalName('"</script>')).toBe("script");
  });
});
