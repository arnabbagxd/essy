import { Plus } from "lucide-react";
import { Link } from "wouter";
import { Sparkline } from "../components/Chart";
import { useGoogleReturn } from "../components/Google";
import { Card, Empty, ErrorBox, Favicon, Loading } from "../components/ui";
import { useApi } from "../lib/api";
import { money, num } from "../lib/format";
import type { SiteSummary } from "../lib/types";

export function SitesPage() {
  const { data, error, loading } = useApi<{ sites: SiteSummary[] }>("/api/sites", { poll: 30000 });
  // A Google sign-in that couldn't tell which website it was for comes back here.
  const google = useGoogleReturn(null);
  if (loading && !data) return <Loading />;
  // Without a visit in a week, the script is most likely not on the website yet.
  const quiet = (s: SiteSummary) => s.visitors === 0 && s.online === 0 && s.role !== "viewer";
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Your websites</h1>
          <p className="text-sm text-muted">The last 7 days</p>
        </div>
        <Link href="/sites/new" className="inline-flex items-center gap-1.5 h-9 shrink-0 rounded-lg bg-action px-3 text-sm font-medium text-black hover:bg-action-hover">
          <Plus className="h-4 w-4" /> Add website
        </Link>
      </div>
      <ErrorBox error={error} />
      {google?.error && (
        <div className="mb-4">
          <ErrorBox error={google.error} />
        </div>
      )}
      {data && data.sites.length === 0 && (
        <Card>
          <Empty title="No websites yet" icon={<Plus className="h-8 w-8" />}>
            <Link href="/sites/new" className="font-medium text-ink underline underline-offset-2">
              Add your first website
            </Link>{" "}
            to see who visits, and what they pay.
          </Empty>
        </Card>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data?.sites.map((s) => (
          <div key={s.id} className="card relative p-5 hover:border-ink">
            <div className="flex items-center gap-2.5">
              <Favicon domain={s.domain} size={20} />
              <div className="min-w-0 flex-1">
                <Link href={`/sites/${s.id}`} className="block truncate font-semibold after:absolute after:inset-0 after:rounded-xl">
                  {s.name}
                </Link>
                <div className="truncate text-xs text-muted">{s.domain}</div>
              </div>
              {s.online > 0 && (
                <span className="flex items-center gap-1.5 text-xs font-medium text-money-600">
                  <span className="live-dot relative h-2 w-2 rounded-full bg-money-500 text-money-500" />
                  {s.online} online
                </span>
              )}
            </div>
            <div className="mt-4 flex items-end justify-between gap-3">
              <div className="flex gap-6">
                <div>
                  <div className="text-xs text-muted">Visitors</div>
                  <div className="text-lg font-semibold tabular">{num(s.visitors)}</div>
                </div>
                {s.canSeeRevenue && (
                  <div>
                    <div className="text-xs text-muted">Money</div>
                    <div className="text-lg font-semibold text-money tabular">{money(s.revenue ?? 0, s.currency, { compact: true })}</div>
                  </div>
                )}
              </div>
              <Sparkline values={s.series.map((p) => p.visitors)} />
            </div>
            {quiet(s) && (
              <p className="mt-3 border-t border-line pt-3 text-[13px] text-muted">
                No visits in 7 days.{" "}
                <Link href={`/sites/new?site=${s.id}&step=2`} className="relative z-10 text-ink underline underline-offset-2">
                  Check the set-up
                </Link>
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
