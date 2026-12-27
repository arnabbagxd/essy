import { EyeOff } from "lucide-react";
import { lazy, Suspense, type ComponentType } from "react";
import { Redirect, Route, Switch, useSearch } from "wouter";
import { Empty, ErrorBox, Loading } from "../components/ui";
import { useApi } from "../lib/api";
import { SiteContext, useSite } from "../lib/context";
import type { Role, Site, SiteMeta } from "../lib/types";

// Each screen is its own file, loaded when it's opened. Some still export their screen by name.
type Module = Record<string, unknown>;
const screen = (load: () => Promise<Module>, name = "default") =>
  lazy(async () => {
    const m = await load();
    return { default: (m[name] ?? m.default) as ComponentType<Record<string, string>> };
  });

const Overview = screen(() => import("./Overview"));
const Live = screen(() => import("./Live"));
const Money = screen(() => import("./Money"));
const Payments = screen(() => import("./Payments"));
const Fixes = screen(() => import("./Fixes"));
const FixDetails = screen(() => import("./FixDetails"));
const Bots = screen(() => import("./Bots"));
const Answers = screen(() => import("./Answers"));
const AnswerQuestion = screen(() => import("./AnswerQuestion"));
const Sources = screen(() => import("./Sources"));
const SourceDetails = screen(() => import("./SourceDetails"));
const Pages = screen(() => import("./Pages"));
const PageDetails = screen(() => import("./PageDetails"));
const Heatmaps = screen(() => import("./Heatmaps"), "HeatmapsPage");
const Speed = screen(() => import("./Speed"), "SpeedPage");
const Visitors = screen(() => import("./Visitors"), "VisitorsPage");
const VisitorProfile = screen(() => import("./VisitorProfile"));
const Recordings = screen(() => import("./Recordings"), "RecordingsPage");
const Recording = screen(() => import("./Recordings"), "RecordingPage");
const Funnels = screen(() => import("./Funnels"), "FunnelsPage");
const Goals = screen(() => import("./Goals"));
const Journeys = screen(() => import("./Journeys"));
const Returning = screen(() => import("./Returning"));
const Social = screen(() => import("./Social"), "SocialPage");
const Settings = screen(() => import("./Settings"), "SettingsPage");
const Health = screen(() => import("./Health"), "HealthPage");
const SellerReport = screen(() => import("./SellerReports"), "SellerReportPage");

/** A screen about money, or a note for viewers who can't see money and opened its address. */
export function RevenueOnly({ page: Page }: { page: ComponentType<Record<string, string>> }) {
  const { canSeeRevenue, isPublic } = useSite();
  if (canSeeRevenue) return <Page />;
  return (
    <Empty title="Money is hidden" icon={<EyeOff className="h-6 w-6" />}>
      {isPublic ? "This link doesn't share money." : "An owner, or an admin who can see revenue, can turn on “Can see revenue” for you in Settings, Team."}
    </Empty>
  );
}

/** Where the screens of earlier versions went. */
const OLD_PATHS: Record<string, string> = { "/realtime": "/live", "/revenue": "/money", "/mrr": "/money", "/crawlers": "/bots", "/dashboard": "/" };

/** Keeps the dates and filters of the old address. */
export function Moved({ to }: { to: string }) {
  const search = useSearch();
  return <Redirect to={search ? `${to}?${search}` : to} replace />;
}

export function SiteLayout({ siteId }: { siteId: string }) {
  const site = useApi<{ site: Site; role: Role; canSeeRevenue: boolean }>(`/api/sites/${siteId}`);
  const meta = useApi<SiteMeta>(`/api/sites/${siteId}/stats/meta`);
  if (site.loading && !site.data) return <Loading />;
  if (site.error) return <ErrorBox error={site.error} />;
  const ctx = {
    statsBase: `/api/sites/${siteId}/stats`,
    site: site.data?.site ?? null,
    meta: meta.data ?? null,
    role: site.data?.role ?? null,
    isPublic: false,
    // The member's own "Can see revenue" (always on for owners); "Hide revenue on share links" doesn't apply here.
    canSeeRevenue: !!site.data?.canSeeRevenue,
    reloadSite: site.reload,
    reloadMeta: meta.reload,
  };
  return (
    <SiteContext.Provider value={ctx}>
      <Suspense fallback={<Loading />}>
        <Switch>
          <Route path="/">{() => <Overview />}</Route>
          <Route path="/live">{() => <Live />}</Route>
          <Route path="/money">{() => <RevenueOnly page={Money} />}</Route>
          <Route path="/money/payments">{() => <RevenueOnly page={Payments} />}</Route>
          <Route path="/fixes">{() => <Fixes />}</Route>
          <Route path="/fixes/:id">{() => <FixDetails />}</Route>
          <Route path="/bots">{() => <Bots />}</Route>
          <Route path="/answers">{() => <Answers />}</Route>
          <Route path="/answers/:id">{() => <AnswerQuestion />}</Route>
          <Route path="/sources">{() => <Sources />}</Route>
          <Route path="/sources/:name">{() => <SourceDetails />}</Route>
          <Route path="/pages">{() => <Pages />}</Route>
          <Route path="/pages/detail">{() => <PageDetails />}</Route>
          <Route path="/heatmaps">{() => <Heatmaps />}</Route>
          <Route path="/speed">{() => <Speed />}</Route>
          <Route path="/visitors">{() => <Visitors />}</Route>
          <Route path="/visitors/:id">{() => <VisitorProfile />}</Route>
          <Route path="/recordings">{() => <Recordings />}</Route>
          <Route path="/recordings/:id">{(p) => <Recording id={p.id} />}</Route>
          <Route path="/funnels">{() => <Funnels />}</Route>
          <Route path="/goals">{() => <Goals />}</Route>
          <Route path="/journeys">{() => <Journeys />}</Route>
          <Route path="/returning">{() => <Returning />}</Route>
          <Route path="/social">{() => <Social />}</Route>
          <Route path="/settings/:tab?">{(p) => <Settings {...(p.tab ? { tab: p.tab } : {})} />}</Route>
          <Route path="/health">{() => <Health />}</Route>
          <Route path="/reports/:reportId">{(p) => <SellerReport key={p.reportId} reportId={p.reportId} />}</Route>
          {Object.entries(OLD_PATHS).map(([from, to]) => (
            <Route key={from} path={from}>
              {() => <Moved to={to} />}
            </Route>
          ))}
          <Route>
            <Empty title="Page not found">This page isn't here. It may have moved.</Empty>
          </Route>
        </Switch>
      </Suspense>
    </SiteContext.Provider>
  );
}
