import { useEffect, type ReactNode } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { cx, Loading } from "../components/ui";
import { useSite } from "../lib/context";
import type { Site } from "../lib/types";
import { AccountSections } from "./Account";
import { AiToolSettings } from "./settings/AiTools";
import { AlertSettings } from "./settings/Alerts";
import { ConnectionSettings } from "./settings/Connections";
import { DataSettings } from "./settings/Data";
import { GoalSettings } from "./settings/Goals";
import { PlanSettings } from "./settings/Plan";
import { PrivacySettings } from "./settings/Privacy";
import { PageHead } from "./settings/shared";
import { SharingSettings } from "./settings/Sharing";
import { TeamSettings } from "./settings/Team";
import { UpdateSettings } from "./settings/Updates";
import { WebsiteSettings } from "./settings/Websites";

export { KeysList } from "./settings/Keys";

const headed = (title: string, text: string, page: ReactNode) => (
  <>
    <PageHead title={title}>{text}</PageHead>
    {page}
  </>
);

const TABS: { value: string; label: string; page: (site: Site) => ReactNode }[] = [
  { value: "websites", label: "Websites", page: (s) => <WebsiteSettings site={s} /> },
  { value: "connections", label: "Connections", page: (s) => <ConnectionSettings site={s} /> },
  { value: "ai-tools", label: "AI tools and API", page: (s) => <AiToolSettings site={s} /> },
  { value: "goals", label: "Goals", page: (s) => <GoalSettings site={s} /> },
  { value: "team", label: "Team", page: (s) => headed("Team", "Who can open this website in Essy, and what they see.", <TeamSettings site={s} />) },
  { value: "sharing", label: "Sharing", page: (s) => headed("Sharing", "Show your numbers to people without an account.", <SharingSettings site={s} />) },
  { value: "alerts", label: "Alerts", page: (s) => headed("Alerts", "Get a message when something happens.", <AlertSettings site={s} />) },
  { value: "privacy", label: "Privacy", page: (s) => <PrivacySettings site={s} /> },
  { value: "account", label: "Account", page: () => headed("Account", "Only for you, on every website.", <AccountSections />) },
  { value: "plan", label: "Plan", page: () => <PlanSettings /> },
  { value: "data", label: "Your data", page: (s) => <DataSettings site={s} /> },
  { value: "updates", label: "Updates", page: () => <UpdateSettings /> },
];

/** Where the settings of the earlier menu are now. Links in the app, the docs and old messages still use these. */
const MOVED: Record<string, string> = {
  general: "websites",
  tracking: "connections?open=script",
  revenue: "connections?open=payments",
  exclusions: "privacy",
  replay: "privacy",
  api: "ai-tools",
  report: "sharing",
};

/** The page an address stands for, when that's another one. Google sends people back to the page's earlier name. */
export function movedSetting(tab: string, search: string): string | null {
  const google = new URLSearchParams(search).get("google");
  if ((tab === "general" && google === "search-console") || (tab === "data" && google === "google-ads")) return `connections?${search.replace(/^\?/, "")}`;
  return Object.hasOwn(MOVED, tab) ? MOVED[tab] : TABS.some((t) => t.value === tab) ? null : "websites";
}

export function SettingsPage({ tab = "websites" }: { tab?: string }) {
  const { site } = useSite();
  const search = useSearch();
  const [, navigate] = useLocation();
  const moved = movedSetting(tab, search);
  useEffect(() => {
    if (moved) navigate(`/settings/${moved}`, { replace: true });
  }, [moved, navigate]);
  if (!site || moved) return <Loading />;
  const current = TABS.find((t) => t.value === tab)!;
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[180px_minmax(0,760px)] lg:gap-8">
      <nav aria-label="Settings" className="scrollbar-thin -mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:sticky lg:top-4 lg:flex-col lg:self-start lg:overflow-visible">
        {TABS.map((t) => (
          <Link
            key={t.value}
            href={`/settings/${t.value}`}
            aria-current={tab === t.value ? "page" : undefined}
            className={cx("shrink-0 rounded-lg px-2.5 py-1.5 text-sm whitespace-nowrap", tab === t.value ? "bg-raised text-ink" : "text-muted hover:text-ink")}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {/* Forms start with a website's values: with another website they start anew, or they'd save the first one's there. */}
      <div key={`${site.id}/${tab}`} className="min-w-0 space-y-4">
        {current.page(site)}
      </div>
    </div>
  );
}
