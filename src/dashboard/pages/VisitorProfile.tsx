import { ChevronRight, CreditCard, Download, ExternalLink, Eye, Play, Target } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useLocation, useParams } from "wouter";
import { ErasePerson } from "../components/ErasePerson";
import { RangeNote } from "../components/RangeNote";
import { recordingLink, useReplay } from "../components/RecordingsLink";
import { InBar } from "../components/Shell";
import { Avatar, Card, cx, DeviceIcon, Empty, Favicon, Flag } from "../components/ui";
import { useApi } from "../lib/api";
import { useSite } from "../lib/context";
import { bucketLabel, countryName, dateTime, duration, money, num, timeAgo, visitorName } from "../lib/format";
import type { Row } from "../lib/types";
import { daysVisited } from "../traffic/lib";
import { Loaded, Panel } from "../traffic/parts";

interface Profile {
  currency: string;
  visitor: Row;
  sessions: Row[];
  events: Row[];
  /** Left out for viewers who can't see revenue. */
  payments?: Row[];
  revenue?: number;
  /** Some of the visits before this date are gone. */
  limitedFrom?: string;
}
const DAYS = 84;

export default function VisitorProfile() {
  const p = useParams<{ id?: string; visitorId?: string }>();
  return <VisitorProfilePage visitorId={p.id ?? p.visitorId ?? ""} />;
}

export function VisitorProfilePage({ visitorId }: { visitorId: string }) {
  const { statsBase } = useSite();
  const report = useApi<Profile>(`${statsBase}/visitors/${encodeURIComponent(visitorId)}`);
  return (
    <div className="space-y-5">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-sm text-muted">
        <Link href="/visitors" className="hover:text-ink">Visitors</Link>
        <ChevronRight className="h-4 w-4 shrink-0" />
        <span className="truncate text-ink">{report.data ? visitorName(String(report.data.visitor.id), report.data.visitor.name) : "Visitor"}</span>
      </nav>
      <Loaded of={report}>{(d) => <Details d={d} visitorId={visitorId} />}</Loaded>
    </div>
  );
}

function Details({ d, visitorId }: { d: Profile; visitorId: string }) {
  const { site, meta, isPublic } = useSite();
  const [, navigate] = useLocation();
  const { on, watch } = useReplay();
  const recorded = useApi<{ recordings: Row[] }>(site && on && watch ? `/api/sites/${site.id}/replay/recordings?limit=200&visitor=${encodeURIComponent(visitorId)}` : null);
  const recordings = recorded.data?.recordings ?? [];
  const v = d.visitor;
  const tz = meta?.site.timezone;
  const name = visitorName(String(v.id), v.name);
  const first = d.sessions.at(-1);
  const last = d.sessions[0];
  const payments = d.payments ?? [];
  const firstPaid = [...payments].reverse().find((p) => p.type !== "refund");
  const days = firstPaid && first ? Math.max(0, Math.round((Number(firstPaid.ts) - Number(first.started_at)) / 86_400_000)) : null;
  const bySession = new Map<string, Row[]>();
  for (const e of d.events) bySession.set(String(e.session_id), [...(bySession.get(String(e.session_id)) ?? []), e]);
  const visited = daysVisited(d.sessions.map((s) => Number(s.started_at)), tz, DAYS);
  const inVisit = (p: Row, s: Row) => p.last_session_id === s.id || p.touch_session_id === s.id;
  // A payment belongs to one visit: the one it was made in, or else the one it's credited to.
  const visitOf = new Map(payments.map((p) => [p, d.sessions.find((s) => p.last_session_id === s.id) ?? d.sessions.find((s) => inVisit(p, s))]));
  const loose = payments.filter((p) => !visitOf.get(p));

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
      {site && recordings[0] && (
        <InBar>
          <a href={recordingLink(site.id, String(recordings[0].id))} className="inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-card px-3 text-sm hover:bg-raised">
            <Play className="h-4 w-4" /> Watch recording
          </a>
        </InBar>
      )}
      <div className="space-y-5">
        <Card className="p-5">
          <div className="flex items-center gap-3">
            <Avatar name={name} image={v.image} size={48} />
            <div className="min-w-0">
              <h1 className="truncate text-xl font-bold">{name}</h1>
              {v.email && <p className="truncate text-sm text-muted">{String(v.email)}</p>}
              {v.user_id && v.user_id !== v.email && <p className="truncate text-xs text-muted">Your id: {String(v.user_id)}</p>}
            </div>
          </div>
          <dl className="mt-4 divide-y divide-line text-sm">
            {d.payments && (
              <Fact label="Paid so far">
                <span className={cx(!!d.revenue && d.revenue > 0 && "font-bold text-money")}>{money(d.revenue ?? 0, d.currency)}</span>
                {days !== null && <span className="block text-xs text-muted">{days ? `First paid ${days} ${days === 1 ? "day" : "days"} after the first visit` : "First paid on the first day"}</span>}
              </Fact>
            )}
            <Fact label="Visits">{num(d.sessions.length, false)}{d.sessions.length >= 200 && " or more"}</Fact>
            <Fact label="Pages opened">{num(d.sessions.reduce((n, s) => n + Number(s.pageviews), 0), false)}</Fact>
            {last && <Fact label="Place"><Flag country={last.country} /> {[last.city, countryName(last.country)].filter(Boolean).join(", ")}</Fact>}
            {last && <Fact label="Device"><span className="inline-flex items-center gap-1.5"><DeviceIcon device={last.device} /> {[last.browser, last.os].filter(Boolean).join(", ")}</span></Fact>}
            <Fact label="First seen">{dateTime(Number(v.first_seen), tz)}</Fact>
            <Fact label="Last seen">{timeAgo(Number(v.last_seen))}</Fact>
          </dl>
        </Card>
        {first && (
          <Panel title="How they found you">
            <div className="space-y-2 text-sm">
              <p className="flex items-center gap-2"><Favicon domain={first.referrer_domain} /> {String(first.source || "Direct")}</p>
              {first.utm_campaign && <p className="break-words text-muted">Campaign: {String(first.utm_campaign)}</p>}
              <p className="break-words text-muted">First page: <span className="text-ink">{String(first.entry_page ?? "Unknown")}</span></p>
            </div>
          </Panel>
        )}
        <Panel title="Days they visited" sub="The last 12 weeks">
          <div className="grid grid-flow-col grid-rows-7 gap-1" role="img" aria-label={`Visited on ${visited.filter((x) => x.visits).length} of the last ${DAYS} days`}>
            {visited.map((x) => (
              <span key={x.date} title={`${bucketLabel(x.date, "day", true)}: ${x.visits ? `${x.visits} ${x.visits === 1 ? "visit" : "visits"}` : "no visit"}`} className={cx("aspect-square rounded-[3px]", !x.visits ? "bg-bar" : x.visits === 1 ? "bg-money-bar" : "bg-action")} />
            ))}
          </div>
        </Panel>
        {v.props && Object.keys(v.props).length > 0 && (
          <Panel title="What you know about them">
            <dl className="divide-y divide-line text-sm">
              {Object.entries(v.props as Record<string, unknown>).map(([k, x]) => <Fact key={k} label={k}>{String(x)}</Fact>)}
            </dl>
          </Panel>
        )}
        {!isPublic && <ErasePerson who={{ visitor_id: String(v.id) }} name={name} onDone={() => navigate("/visitors")} />}
      </div>

      <Panel title="Journey" sub="Newest visit first">
        <RangeNote range={d} what="The journey" />
        {!d.sessions.length && !loose.length && <Empty title="No visits are kept for this person" />}
        <ol className="space-y-6">
          {d.sessions.map((s) => {
            const recording = recordings.find((r) => r.session_id === s.id);
            const steps = [
              ...(bySession.get(String(s.id)) ?? []).map((e) => ({ ts: Number(e.ts), node: <Event key={String(e.id)} e={e} tz={tz} /> })),
              ...payments.filter((p) => visitOf.get(p) === s).map((p) => ({ ts: Number(p.ts), node: <Payment key={String(p.id)} p={p} currency={d.currency} tz={tz} /> })),
            ].sort((a, b) => a.ts - b.ts);
            return (
              <li key={String(s.id)}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line pb-2 text-sm">
                  <h3>{dateTime(Number(s.started_at), tz)}</h3>
                  <span className="flex items-center gap-1.5 text-muted"><Favicon domain={s.referrer_domain} size={14} /> {String(s.source || "Direct")}</span>
                  <span className="text-muted">{duration(Number(s.duration) / 1000)}</span>
                  {s.utm_campaign && <span className="truncate text-muted">{String(s.utm_campaign)}</span>}
                  <span className="text-muted"><Flag country={s.country} /> {String(s.city || countryName(s.country))}</span>
                  {site && recording && (
                    <a href={recordingLink(site.id, String(recording.id))} className="ml-auto inline-flex items-center gap-1 underline"><Play className="h-3.5 w-3.5" /> Watch</a>
                  )}
                </div>
                <ol className="mt-2 space-y-1">{steps.map((x) => x.node)}</ol>
              </li>
            );
          })}
          {loose.length > 0 && (
            <li>
              <h3 className="border-b border-line pb-2 text-sm">Payments outside a visit</h3>
              <ol className="mt-2 space-y-1">{loose.map((p) => <Payment key={String(p.id)} p={p} currency={d.currency} tz={tz} full />)}</ol>
            </li>
          )}
        </ol>
      </Panel>
    </div>
  );
}

const time = (ts: number, tz?: string) => new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", timeZone: tz });

function Step({ at, icon, children, green }: { at: string; icon: ReactNode; children: ReactNode; green?: boolean }) {
  return (
    <li className={cx("flex items-start gap-3 rounded-lg px-2 py-1.5 text-sm", green && "bg-money-bar")}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span className="min-w-0 flex-1 break-words">{children}</span>
      <time className={cx("shrink-0 text-xs leading-5 tabular", !green && "text-muted")}>{at}</time>
    </li>
  );
}

function Event({ e, tz }: { e: Row; tz?: string }) {
  const at = time(Number(e.ts), tz);
  const look = "h-4 w-4 text-muted";
  if (e.type === "goal") {
    return (
      <Step at={at} icon={<Target className="h-4 w-4 text-money" />}>
        Reached {String(e.name)}
        {e.props && <span className="block text-xs text-muted">{Object.entries(e.props as Record<string, unknown>).map(([k, x]) => `${k}: ${String(x)}`).join(", ")}</span>}
      </Step>
    );
  }
  if (e.type === "outbound") return <Step at={at} icon={<ExternalLink className={look} />}>Left to {String(e.name)}</Step>;
  if (e.type === "install") return <Step at={at} icon={<Download className={look} />}>Installed the app</Step>;
  return <Step at={at} icon={<Eye className={look} />}>{String(e.path ?? e.name ?? "Opened a page")}</Step>;
}

function Payment({ p, currency, tz, full }: { p: Row; currency: string; tz?: string; full?: boolean }) {
  return (
    <Step green={p.type !== "refund"} at={full ? dateTime(Number(p.ts), tz) : time(Number(p.ts), tz)} icon={<CreditCard className="h-4 w-4" />}>
      <b>{money(Math.abs(Number(p.revenue)), currency)}</b> {p.type === "refund" ? "given back" : p.type === "renewal" ? "renewal" : "paid"} with {String(p.provider)}
      {p.description && <span className="block text-xs">{String(p.description)}</span>}
    </Step>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2.5">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 text-right break-words">{children}</dd>
    </div>
  );
}
