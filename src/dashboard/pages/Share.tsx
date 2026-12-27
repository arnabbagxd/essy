import { EyeOff, Moon, Sun } from "lucide-react";
import { lazy, Suspense, type ComponentType } from "react";
import { Link, Redirect, Route, Switch, useLocation } from "wouter";
import { Logo, SOURCE_URL, useTheme } from "../components/Shell";
import { cx, Empty, ErrorBox, Favicon, Loading } from "../components/ui";
import { useApi } from "../lib/api";
import { SiteContext } from "../lib/context";
import type { ShareSection, SiteMeta } from "../lib/types";
import { Moved, RevenueOnly } from "./SiteLayout";

const Overview = lazy(() => import("./Overview"));
const Live = lazy(() => import("./Live"));
const Money = lazy(() => import("./Money"));
const Bots = lazy(() => import("./Bots"));
const Mrr = lazy(() => import("./Mrr").then((m) => ({ default: m.MrrPage })));
const Funnels = lazy(() => import("./Funnels").then((m) => ({ default: m.FunnelsPage })));
const Social = lazy(() => import("./Social").then((m) => ({ default: m.SocialPage })));
const Visitors = lazy(() => import("./Visitors").then((m) => ({ default: m.VisitorsPage })));
const VisitorProfile = lazy(() => import("./VisitorProfile"));

const MoneyOnly = () => <RevenueOnly page={Money} />;
const MrrOnly = () => <RevenueOnly page={Mrr} />;

/** Every screen a share link can have, where it lives, and its earlier address. */
const SCREENS: { section: ShareSection; path: string; old?: string; label: string }[] = [
  { section: "dashboard", path: "/", label: "Overview" },
  { section: "realtime", path: "/live", old: "/realtime", label: "Live" },
  { section: "revenue", path: "/money", old: "/revenue", label: "Money" },
  { section: "mrr", path: "/mrr", label: "Monthly income" },
  { section: "crawlers", path: "/bots", old: "/crawlers", label: "AI bots" },
  { section: "visitors", path: "/visitors", label: "Visitors" },
  { section: "funnels", path: "/funnels", label: "Funnels" },
  { section: "social", path: "/social", label: "Social" },
];

function NotShared() {
  return (
    <Empty title="Not shared" icon={<EyeOff className="h-6 w-6" />}>
      This link doesn't show this page.
    </Empty>
  );
}

function ShareNav({ screens }: { screens: typeof SCREENS }) {
  const [location] = useLocation();
  if (screens.length < 2) return null;
  return (
    <nav aria-label="Screens" className="scrollbar-thin mb-5 flex gap-5 overflow-x-auto border-b border-line print:hidden">
      {screens.map((s) => {
        const open = s.path === "/" ? location === "/" || location === "" : location.startsWith(s.path);
        return (
          <Link key={s.path} href={s.path} aria-current={open ? "page" : undefined} className={cx("-mb-px flex h-10 shrink-0 items-center border-b-2 text-sm whitespace-nowrap", open ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink")}>
            {s.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Public, read-only dashboard: /share/:token */
export function SharePage({ token }: { token: string }) {
  const meta = useApi<SiteMeta>(`/api/share/${token}/stats/meta`);
  const [dark, toggle] = useTheme();
  if (meta.loading && !meta.data) return <Loading className="min-h-screen" />;
  if (meta.error) {
    return (
      <div className="mx-auto max-w-md px-4 py-24">
        <ErrorBox error={meta.error} />
      </div>
    );
  }
  const d = meta.data;
  const ctx = {
    statsBase: `/api/share/${token}/stats`,
    site: null,
    meta: d ?? null,
    role: null,
    isPublic: true,
    // Off when "Hide revenue on share links" is on: the server leaves revenue out of every response.
    canSeeRevenue: !!d?.canSeeRevenue,
    reloadSite: () => {},
    reloadMeta: meta.reload,
  };
  // What the website shares (Settings, Sharing). The server refuses the others' data too.
  const sections = d?.sections ?? [];
  const has = (section: ShareSection) => sections.includes(section) && (section !== "visitors" || !!d?.visitors);
  const show = (section: ShareSection, Page: ComponentType) => () => (has(section) ? <Page /> : <NotShared />);
  // Shared, and with something to show.
  const listed = SCREENS.filter((s) => has(s.section) && (!["revenue", "mrr"].includes(s.section) || ctx.canSeeRevenue) && (s.section !== "crawlers" || d?.crawlers) && (s.section !== "social" || d?.social));
  const first = SCREENS.find((s) => sections[0] === s.section);
  return (
    <SiteContext.Provider value={ctx}>
      <div className="flex min-h-screen flex-col">
        <header className="border-b border-line bg-card">
          <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 sm:px-6">
            <Favicon domain={d?.site.domain} size={20} />
            <span className="min-w-0 truncate font-medium">{d?.site.name}</span>
            <span className="hidden min-w-0 truncate text-sm text-muted sm:inline">{d?.site.domain}</span>
            <div className="flex-1" />
            <button type="button" onClick={toggle} className="shrink-0 rounded-lg p-2 text-muted hover:bg-raised hover:text-ink" aria-label={dark ? "Light mode" : "Dark mode"}>
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
          <ShareNav screens={listed} />
          {/* The screens put their dates here, as they do in the app's own bar. */}
          <div id="bar-slot" className="mb-4 flex flex-wrap items-center justify-end gap-2" />
          <Suspense fallback={<Loading />}>
            <Switch>
              {/* Without the Overview, the link opens on the first screen it shares. */}
              <Route path="/">{() => (has("dashboard") ? <Overview /> : first && first.path !== "/" ? <Redirect to={first.path} replace /> : <NotShared />)}</Route>
              <Route path="/live">{show("realtime", Live)}</Route>
              <Route path="/money">{show("revenue", MoneyOnly)}</Route>
              <Route path="/mrr">{show("mrr", MrrOnly)}</Route>
              <Route path="/bots">{show("crawlers", Bots)}</Route>
              {/* Only on a demo instance (DEMO_MODE) that shares it: share links never list visitors otherwise. */}
              <Route path="/visitors">{show("visitors", Visitors)}</Route>
              <Route path="/visitors/:visitorId">{show("visitors", VisitorProfile)}</Route>
              <Route path="/funnels">{show("funnels", Funnels)}</Route>
              <Route path="/social">{show("social", Social)}</Route>
              {SCREENS.filter((s) => s.old).map((s) => (
                <Route key={s.old} path={s.old!}>
                  {() => <Moved to={s.path} />}
                </Route>
              ))}
              <Route>{() => <NotShared />}</Route>
            </Switch>
          </Suspense>
        </main>
        <footer className="mx-auto flex w-full max-w-7xl items-center gap-4 px-4 py-6 text-[13px] text-muted sm:px-6">
          <span className="flex items-center gap-2">
            Made with <Logo className="h-4 w-auto text-ink" />
          </span>
          <a href={SOURCE_URL} target="_blank" rel="noreferrer" className="hover:text-ink">
            Source code
          </a>
        </footer>
      </div>
    </SiteContext.Provider>
  );
}
