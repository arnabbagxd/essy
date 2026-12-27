import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { LiveBadge } from "../../components/LiveBadge";
import { Button, CopyButton, cx, ErrorBox, Section, Toggle } from "../../components/ui";
import { api, useApi } from "../../lib/api";
import { publicBase, url } from "../../lib/base";
import { useSite } from "../../lib/context";
import { SHARE_SECTIONS, type Instance, type ShareSection, type Site } from "../../lib/types";
import { SellerReportSettings } from "../SellerReports";
import { SaveRow, useSave } from "./shared";

const SHARE_SECTION_LABELS: Record<ShareSection, { label: string; help: string }> = {
  dashboard: { label: "Overview", help: "Traffic: visitors, pageviews, sources, pages, locations, devices, goals and search keywords." },
  realtime: { label: "Live", help: "Who's on the site right now." },
  visitors: { label: "Visitors", help: "Each visitor's profile and journey (demo instances only)." },
  revenue: { label: "Money", help: "Sales, payments and what a customer is worth, by source." },
  mrr: { label: "Monthly money", help: "Money from subscriptions: new, upgraded and cancelled." },
  funnels: { label: "Funnels", help: "Your funnels, step by step." },
  social: { label: "Social", help: "Posts on X and Hacker News that sent visitors." },
  crawlers: { label: "AI bots", help: "AI bots that read the website." },
};

/** Which tabs the public share link shows. The server refuses the other tabs' data, not just the page. */
function ShareSectionsSettings({ site }: { site: Site }) {
  const { canSeeRevenue } = useSite();
  const instance = useApi<Instance>("/api/instance");
  const saved = site.settings.shareSections ?? SHARE_SECTIONS;
  const [picked, setPicked] = useState<ShareSection[]>([...saved]);
  const [costs, setCosts] = useState(!!site.settings.shareCosts);
  const { busy, error, saved: done, save } = useSave(site);
  const demo = !!instance.data?.demoMode;
  const options = SHARE_SECTIONS.filter((s) => s !== "visitors" || demo);
  const set = (s: ShareSection, on: boolean) => setPicked(SHARE_SECTIONS.filter((x) => (x === s ? on : picked.includes(x))));
  const badgeOff = !!site.share_token && !picked.includes("dashboard") && !picked.includes("realtime");
  return (
    <div className="mt-5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
      <div className="text-sm font-medium">What the link shows</div>
      <p className="mt-0.5 text-xs text-zinc-500">Tabs you leave out disappear from the link, and their data isn't sent to it.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {options.map((s) => {
          const revenueTab = s === "revenue" || s === "mrr";
          // Adding a revenue tab publishes revenue: only for members who can see it (removing is always allowed).
          const locked = revenueTab && !canSeeRevenue && !saved.includes(s);
          return (
            <label
              key={s}
              className={cx("flex items-start gap-2 text-sm", locked ? "cursor-not-allowed opacity-60" : "cursor-pointer")}
              title={locked ? "Only members who can see revenue can add this tab" : undefined}
            >
              <input type="checkbox" className="mt-1" checked={picked.includes(s)} disabled={locked} onChange={(e) => set(s, e.target.checked)} />
              <span>
                <span className="font-medium">{SHARE_SECTION_LABELS[s].label}</span>
                <span className="block text-xs text-zinc-500">
                  {revenueTab && site.settings.hideRevenue ? "Hidden while “Hide money on the public link” is on." : SHARE_SECTION_LABELS[s].help}
                </span>
              </span>
            </label>
          );
        })}
      </div>
      {badgeOff && <p className="mt-3 text-xs text-amber-600">The live badge only shows its numbers while the link shows Overview or Live.</p>}
      {!site.settings.hideRevenue && (!picked.includes("revenue") || !picked.includes("mrr")) && (
        <p className="mt-3 text-xs text-zinc-500">
          Revenue figures on the other tabs (the revenue cards and columns) still show. To leave out every revenue figure, turn on “Hide revenue on share
          links” above.
        </p>
      )}
      {!site.settings.hideRevenue && (
        <div className="mt-4">
          <Toggle
            checked={costs}
            onChange={setCosts}
            // Taking costs off the link is always allowed.
            disabled={!canSeeRevenue && !costs}
            label="Show costs and profit"
            help="What you spend, your profit and your return, on the Dashboard and Revenue tabs. Off unless you turn it on."
          />
        </div>
      )}
      <SaveRow
        busy={busy}
        saved={done}
        error={error}
        // Visitors only exists on demo instances: elsewhere it's left out rather than kept as an invisible pick.
        onSave={() => save({ settings: { shareSections: instance.data && !demo ? picked.filter((s) => s !== "visitors") : picked, shareCosts: costs } })}
      />
    </div>
  );
}

export function SharingSettings({ site }: { site: Site }) {
  const { reloadSite } = useSite();
  const [shareBusy, setShareBusy] = useState(false);
  const [shareError, setShareError] = useState<unknown>(null);
  const [hideRevenue, setHideRevenue] = useState(!!site.settings.hideRevenue);
  const privacy = useSave(site);

  return (
    <>
      <Section
        title="Public dashboard"
        description={`Share a read-only dashboard with anyone (investors, “open startup” pages…). Visitor names and emails are never shown${site.settings.hideRevenue ? ", and neither is revenue" : ""}.`}
      >
        {site.share_token ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <code className="code flex-1 truncate">{`${publicBase()}/share/${site.share_token}`}</code>
              <CopyButton text={`${publicBase()}/share/${site.share_token}`} />
              <a href={url(`/share/${site.share_token}`)} target="_blank" rel="noreferrer">
                <Button size="sm">
                  <ExternalLink className="h-3.5 w-3.5" /> Open
                </Button>
              </a>
            </div>
            <Button
              size="sm"
              variant="ghost"
              loading={shareBusy}
              onClick={async () => {
                setShareBusy(true);
                setShareError(null);
                try {
                  await api(`/api/sites/${site.id}/share`, { body: { enabled: false } });
                  reloadSite();
                } catch (err) {
                  setShareError(err);
                } finally {
                  setShareBusy(false);
                }
              }}
            >
              Disable public link
            </Button>
            <LiveBadge token={site.share_token} />
          </div>
        ) : site.share_link_hidden ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            This website has a public link that shows revenue, so only members who can see revenue can see or change it.
          </p>
        ) : (
          <Button
            loading={shareBusy}
            onClick={async () => {
              setShareBusy(true);
              try {
                await api(`/api/sites/${site.id}/share`, { body: { enabled: true } });
                reloadSite();
              } catch (err) {
                setShareError(err);
              } finally {
                setShareBusy(false);
              }
            }}
          >
            Create public link
          </Button>
        )}
        {!site.share_token && (
          <p className="mt-2 text-xs text-zinc-500">
            The <b>live badge</b> (visitors online and today, for your site's header or footer) links to this dashboard, so its snippet appears here once the
            link exists.
          </p>
        )}
        {/* Members who can't see a link that shows revenue don't manage it, its tabs included. */}
        <ErrorBox error={shareError} />
        {!site.share_link_hidden && (
          <div className="mt-5 border-t border-line pt-4">
            <Toggle
              checked={hideRevenue}
              disabled={privacy.busy}
              onChange={async (v) => {
                setHideRevenue(v);
                if (!(await privacy.save({ settings: { hideRevenue: v } }))) setHideRevenue(!v);
              }}
              label="Hide money on the public link"
              help="Leaves out revenue, payments and customer counts. Names and emails of visitors are always left out. Your team follows its own “Can see revenue” in Team."
            />
            <ErrorBox error={privacy.error} />
          </div>
        )}
        {!site.share_link_hidden && <ShareSectionsSettings site={site} />}
      </Section>
      <SellerReportSettings site={site} />
    </>
  );
}
