import { BookOpen, Bot, ChevronsUpDown, CircleHelp, Code, DollarSign, FileText, Filter, House, LogOut, Megaphone, Menu, MessageSquareText, Moon, Plug, Plus, Radio, Settings, Sun, UserCircle, Users, Wrench, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation } from "wouter";
import { api, useApi } from "../lib/api";
import { url } from "../lib/base";
import { useAuth } from "../lib/context";
import { timeAgo } from "../lib/format";
import type { SiteSummary } from "../lib/types";
import { onThemeChange } from "../lib/theme";
import { cx, Dropdown, MenuItem, useLayer } from "./ui";

/** Where Essy's code is. Its licence (AGPL) asks for a link to it wherever Essy runs. */
export const SOURCE_URL = "https://github.com/arnabbagxd/essy";
const HELP = [
  { href: `${SOURCE_URL}/tree/main/docs`, label: "Guides", icon: BookOpen },
  { href: SOURCE_URL, label: "Source code", icon: Code },
];

/** The Essy wordmark, in the text colour. */
export function Logo({ className = "h-7 w-auto" }: { className?: string; compact?: boolean }) {
  return (
    <svg viewBox="0 0 64 28.21" className={className} role="img" aria-label="Essy Data">
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M58.9645 0.422642C57.5276 4.84226 56.0181 10.9042 53.1925 10.9042C50.717 10.9042 52.9872 5.26491 54.883 0.422642H49.8234C49.3042 1.70264 48.8211 2.98264 48.3864 4.28679C47.6981 6.36377 46.8891 8.21132 45.6453 10.0226C44.7276 11.363 43.6528 12.6551 42.2883 13.5487C43.5079 12.3291 44.0151 10.6506 44.0151 8.83925C44.0151 6.19472 42.4453 3.06717 41.1774 0.422642H34.9464C33.8113 4.33509 32.5434 6.9917 30.6355 9.95019C29.4642 11.6891 28.3291 12.8362 27.2302 13.5608C28.4498 12.3411 28.957 10.6626 28.957 8.85132C28.957 6.20679 27.3872 3.07925 26.1192 0.434717H19.8762C19.2966 2.45132 18.6687 4.12981 17.9442 5.69962C14.8287 11.9668 12.5947 13.6453 8.65811 13.6453C6.50868 13.6453 5.37359 12.8483 5.03547 11.4596C8.96 12.3411 14.8045 10.2762 14.8045 5.18038C14.8045 2.48755 12.8725 0 9.49132 0C3.7434 0 0 5.34943 0 10.8196C0 15.4928 3.53811 17.6785 7.61962 17.6785C11.2423 17.6785 13.6936 16.6038 15.5411 14.9494C17.1834 16.8211 19.9608 17.7147 22.4725 17.7147C26.1434 17.7147 28.643 16.7245 30.6113 14.9494C32.2536 16.8211 35.0189 17.7147 37.5306 17.7147C42.397 17.7147 45.2106 15.9638 47.4204 12.9691C47.9759 14.2611 49.1351 15.0219 51.1638 15.0219C52.7577 15.0219 54.4483 14.0921 55.1608 13.0898L53.9411 16.5072C47.9638 17.1834 41.4792 18.7049 41.4792 23.7887C41.4792 26.1796 43.4596 28.2083 47.1668 28.2083C52.0936 28.2083 55.6679 24.7547 57.6845 18.874C59.9547 12.3049 61.7298 7.00377 64 0.434717H58.9525L58.9645 0.422642ZM9.12906 3.96076C9.88981 3.96076 10.3487 4.41962 10.3125 5.34943C10.2279 7.28151 7.45057 8.54944 5.13208 8.46491C5.67547 5.94113 7.28151 3.96076 9.12906 3.96076ZM21.4702 13.6815C20.0815 13.6815 19.2 12.9208 18.6928 12.16C20.166 10.2642 21.6392 7.78868 22.6053 4.54038C23.4506 6.18264 24.1268 8.04226 24.1268 10.0589C24.1268 11.8219 23.197 13.6815 21.4702 13.6815ZM36.5283 13.6815C35.1396 13.6815 34.246 12.9208 33.7509 12.16C35.2242 10.2642 36.6974 7.78868 37.6634 4.54038C38.5087 6.18264 39.1728 8.04226 39.1728 10.0589C39.1728 11.8219 38.243 13.6815 36.5283 13.6815ZM47.6377 24.3321C46.7079 24.3321 46.2008 23.8249 46.2008 23.1608C46.2008 21.434 49.4853 20.2143 52.806 19.9608C51.3328 23.1608 49.5698 24.3321 47.6377 24.3321Z"
      />
    </svg>
  );
}

/** Whether it's dark, and a switch. Read from the page itself, so every place that shows or changes it agrees. */
export function useTheme(): [boolean, () => void] {
  const dark = useSyncExternalStore(onThemeChange, () => document.documentElement.classList.contains("dark"));
  return [
    dark,
    () => {
      document.documentElement.classList.toggle("dark", !dark);
      try {
        localStorage.setItem("essy_theme", dark ? "light" : "dark");
      } catch {
        /* ignore */
      }
    },
  ];
}

/** The website whose pages are open. */
export function useOpenSite(): string | null {
  const [location] = useLocation();
  const match = location.match(/^\/sites\/([a-z0-9]+)/);
  return match && match[1] !== "new" ? match[1] : null;
}

function Tile({ name }: { name: string }) {
  return <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-ink text-xs text-on-ink">{(name[0] ?? "?").toLowerCase()}</span>;
}

function SiteSwitcher({ onGo }: { onGo: () => void }) {
  const [, navigate] = useLocation();
  const siteId = useOpenSite();
  const { data } = useApi<{ sites: SiteSummary[] }>("/api/sites");
  const current = data?.sites.find((s) => s.id === siteId);
  const go = (to: string, close: () => void) => {
    close();
    onGo();
    navigate(to);
  };
  return (
    <Dropdown
      className="w-full"
      button={() => (
        <button className="flex h-10 w-full items-center gap-2 rounded-lg border border-line bg-card px-2 text-sm hover:bg-raised">
          {current && <Tile name={current.domain} />}
          <span className="min-w-0 flex-1 truncate text-left">{current?.domain ?? "Your websites"}</span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted" />
        </button>
      )}
    >
      {(close) => (
        <>
          {data?.sites.map((s) => (
            <MenuItem key={s.id} active={s.id === siteId} onClick={() => go(`/sites/${s.id}`, close)}>
              <Tile name={s.domain} />
              <span className="truncate">{s.domain}</span>
            </MenuItem>
          ))}
          <div className="my-1 border-t border-line" />
          <MenuItem onClick={() => go("/", close)}>
            <House className="h-4 w-4 text-muted" /> All websites
          </MenuItem>
          <MenuItem onClick={() => go("/sites/new", close)}>
            <Plus className="h-4 w-4 text-muted" /> Add website
          </MenuItem>
        </>
      )}
    </Dropdown>
  );
}

type Item = { to: string; label: string; icon: typeof House; also?: string[]; count?: number };

/** The menu of one website, in the order people use it: what happened, what AI did, where the rest came from. */
function menu(fixes?: number): { title?: string; items: Item[] }[] {
  return [
    {
      items: [
        { to: "", label: "Overview", icon: House },
        { to: "/live", label: "Live", icon: Radio },
        { to: "/money", label: "Money", icon: DollarSign },
      ],
    },
    {
      title: "AI",
      items: [
        { to: "/fixes", label: "Fixes", icon: Wrench, count: fixes },
        { to: "/bots", label: "AI bots", icon: Bot },
        { to: "/answers", label: "AI answers", icon: MessageSquareText },
      ],
    },
    {
      title: "Traffic",
      items: [
        { to: "/sources", label: "Sources", icon: Plug },
        { to: "/pages", label: "Pages", icon: FileText, also: ["/heatmaps", "/speed", "/errors"] },
        { to: "/visitors", label: "Visitors", icon: Users, also: ["/recordings"] },
        { to: "/funnels", label: "Funnels", icon: Filter, also: ["/goals", "/journeys", "/returning"] },
        { to: "/social", label: "Social", icon: Megaphone },
      ],
    },
  ];
}

const row = "flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors";

function NavLink({ item, base, onGo }: { item: Item; base: string; onGo: () => void }) {
  const [location] = useLocation();
  const path = location.slice(base.length);
  const active = item.to === "" ? path === "" || path === "/" : [item.to, ...(item.also ?? [])].some((p) => path === p || path.startsWith(`${p}/`));
  const Icon = item.icon;
  return (
    <Link href={`${base}${item.to}`} onClick={onGo} aria-current={active ? "page" : undefined} className={cx(row, active ? "bg-raised text-ink" : "text-muted hover:bg-raised hover:text-ink")}>
      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
      <span className="flex-1">{item.label}</span>
      {!!item.count && <span className="text-[13px] tabular text-muted">{item.count}</span>}
    </Link>
  );
}

export interface SourceStatus {
  connected: number;
  total: number;
  updated: number | null;
  problem: string | null;
  fixes: number;
}

function Sidebar({ onGo }: { onGo: () => void }) {
  const siteId = useOpenSite();
  const { user, refresh, instance } = useAuth();
  const proxy = instance?.proxyAuth;
  const [dark, toggleTheme] = useTheme();
  const [, navigate] = useLocation();
  const status = useApi<SourceStatus>(siteId ? `/api/sites/${siteId}/status` : null, { poll: 60_000 });
  const base = `/sites/${siteId}`;
  const s = siteId ? status.data : undefined;
  return (
    <div className="flex h-full flex-col gap-1 overflow-y-auto p-3">
      <Link href="/" onClick={onGo} className="mb-3 ml-2 inline-flex self-start rounded pt-1" aria-label="Essy Data, all websites">
        <Logo />
      </Link>
      <SiteSwitcher onGo={onGo} />
      <nav className="mt-3 flex flex-col gap-0.5" aria-label="Website">
        {siteId &&
          menu(s?.fixes).map((g, i) => (
            <div key={i} className="flex flex-col gap-0.5">
              {g.title && <div className="mt-4 mb-1 px-2.5 text-[13px] text-muted">{g.title}</div>}
              {g.items.map((it) => (
                <NavLink key={it.to} item={it} base={base} onGo={onGo} />
              ))}
            </div>
          ))}
      </nav>
      <div className="flex-1" />
      {s && (
        <Link href={`${base}/settings/connections`} onClick={onGo} className="mt-6 mb-2 block rounded-xl border border-line bg-card px-3 py-2.5 hover:bg-raised">
          <span className="flex items-center gap-2 text-[13px]">
            <span className={cx("h-2 w-2 shrink-0 rounded-full", s.problem ? "bg-warn-dot" : s.connected ? "bg-action" : "bg-zinc-300")} />
            {s.problem ?? `${s.connected} of ${s.total} connected`}
          </span>
          <span className="mt-0.5 block pl-4 text-[13px] text-muted">{s.updated ? `Updated ${timeAgo(s.updated)}` : "Waiting for the first visit"}</span>
        </Link>
      )}
      {siteId && <NavLink item={{ to: "/settings", label: "Settings", icon: Settings }} base={base} onGo={onGo} />}
      <Dropdown
        up
        className="w-full"
        button={(open) => (
          <button type="button" aria-expanded={open} aria-haspopup="true" className={cx(row, "w-full text-muted hover:bg-raised hover:text-ink")}>
            <CircleHelp className="h-4 w-4 shrink-0" strokeWidth={1.75} /> Help
          </button>
        )}
      >
        {(close) => (
          <>
            {HELP.map((h) => (
              <a key={h.href} href={h.href} target="_blank" rel="noreferrer" onClick={close} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-raised">
                <h.icon className="h-4 w-4 text-muted" /> {h.label}
              </a>
            ))}
          </>
        )}
      </Dropdown>
      <Dropdown
        up
        className="w-full"
        button={() => (
          <button className={cx(row, "w-full text-muted hover:bg-raised hover:text-ink")}>
            <UserCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span className="min-w-0 flex-1 truncate text-left">{user?.name || user?.email}</span>
          </button>
        )}
      >
        {(close) => (
          <>
            <MenuItem
              onClick={() => {
                close();
                onGo();
                navigate("/account");
              }}
            >
              <UserCircle className="h-4 w-4 text-muted" /> Account
            </MenuItem>
            <MenuItem onClick={toggleTheme}>
              {dark ? <Sun className="h-4 w-4 text-muted" /> : <Moon className="h-4 w-4 text-muted" />} {dark ? "Light mode" : "Dark mode"}
            </MenuItem>
            {proxy?.accountUrl && (
              <MenuItem onClick={() => window.location.assign(proxy.accountUrl!)}>
                <Users className="h-4 w-4 text-muted" /> Account and workspaces
              </MenuItem>
            )}
            {/* With proxy sign-in, signing out is the proxy's: its logout page ends the session there. */}
            {(!proxy || proxy.logoutUrl) && (
              <MenuItem
                onClick={async () => {
                  close();
                  if (proxy) return window.location.assign(proxy.logoutUrl!);
                  await api("/api/auth/logout", { method: "POST", body: {} });
                  try {
                    await refresh();
                  } catch {
                    // The session is gone either way; a full page load re-reads it.
                    window.location.assign(url("/login"));
                    return;
                  }
                  navigate("/login");
                }}
              >
                <LogOut className="h-4 w-4 text-muted" /> Sign out
              </MenuItem>
            )}
          </>
        )}
      </Dropdown>
    </div>
  );
}

const TITLES: [RegExp, string][] = [
  [/^\/live/, "Live"],
  [/^\/money/, "Money"],
  [/^\/fixes/, "Fixes"],
  [/^\/bots/, "AI bots"],
  [/^\/answers/, "AI answers"],
  [/^\/sources/, "Sources"],
  [/^\/(pages|heatmaps|speed|errors)/, "Pages"],
  [/^\/(visitors|recordings)/, "Visitors"],
  [/^\/(funnels|goals|journeys|returning)/, "Funnels"],
  [/^\/social/, "Social"],
  [/^\/settings/, "Settings"],
  [/^\/health/, "Payment and tracking check"],
  [/^\/reports/, "Report"],
];

function useTitle(): string {
  const [location] = useLocation();
  const siteId = useOpenSite();
  if (!siteId) return location.startsWith("/account") ? "Account" : location.startsWith("/sites/new") ? "Add a website" : "Your websites";
  const path = location.slice(`/sites/${siteId}`.length);
  return TITLES.find(([re]) => re.test(path))?.[1] ?? "Overview";
}

/** Puts a page's controls (dates, buttons) in the top bar. Where there's no top bar, like a share link, they stay in place. */
export function InBar({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<Element | null | undefined>(undefined);
  useEffect(() => setSlot(document.getElementById("bar-slot")), []);
  if (slot === undefined) return null;
  return slot ? createPortal(children, slot) : <>{children}</>;
}

export function Shell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const title = useTitle();
  useEffect(() => {
    document.title = `${title} · Essy Data`;
  }, [title]);
  const menu = useLayer(open, () => setOpen(false));
  return (
    <div className="min-h-screen lg:pl-60">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 lg:block print:!hidden">
        <Sidebar onGo={() => {}} />
      </aside>
      {open && (
        <div className="fixed inset-0 z-50 bg-black/40 lg:hidden" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div ref={menu} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Menu" className="relative h-full w-72 max-w-[85vw] bg-app outline-none">
            <button className="absolute top-3 right-3 z-10 rounded-lg p-2 text-muted hover:bg-raised" onClick={() => setOpen(false)} aria-label="Close menu">
              <X className="h-4 w-4" />
            </button>
            <Sidebar onGo={() => setOpen(false)} />
          </div>
        </div>
      )}
      <div className="min-h-screen lg:py-2 lg:pr-2">
        <div className="min-h-screen bg-page lg:min-h-[calc(100vh-16px)] lg:rounded-xl lg:border lg:border-line">
          <header className="sticky top-0 z-20 flex min-h-14 flex-wrap items-center gap-2 border-b border-line bg-page px-4 py-2 sm:px-6 lg:rounded-t-xl print:hidden">
            <button className="-ml-2 rounded-lg p-2 hover:bg-raised lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
              <Menu className="h-4 w-4" />
            </button>
            <span className="flex-1 text-sm">{title}</span>
            <div id="bar-slot" className="flex max-w-full flex-wrap items-center gap-2" />
          </header>
          <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">{children}</main>
        </div>
      </div>
    </div>
  );
}
