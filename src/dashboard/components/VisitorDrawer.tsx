import { CreditCard, Download, ExternalLink, Eye, LogIn, Play, Target, Undo2 } from "lucide-react";
import { Link } from "wouter";
import { AiLogo } from "../ai/logos";
import { useApi } from "../lib/api";
import { useSite } from "../lib/context";
import { countryName, money, num, visitorName } from "../lib/format";
import type { Row } from "../lib/types";
import { RangeNote } from "./RangeNote";
import { recordingLink, useReplay } from "./RecordingsLink";
import { Avatar, cx, Drawer, Empty, ErrorBox, Favicon, Loading } from "./ui";

interface Profile {
  currency: string;
  visitor: Row;
  sessions: Row[];
  events: Row[];
  payments?: Row[];
  revenue?: number;
  limitedFrom?: string;
}

export type VisitorStatus = "customer" | "likely" | "known" | null;

/** What a visitor is to the business, from what they did. */
export const statusOf = (v: Row, score = 0): VisitorStatus => (Number(v.payments) > 0 ? "customer" : score > 0.2 ? "likely" : v.user_id || v.email ? "known" : null);

export function StatusPill({ status }: { status: VisitorStatus }) {
  if (!status) return null;
  return (
    <span className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border border-line px-2 text-[13px] whitespace-nowrap">
      {status !== "known" && <span className={cx("h-1.5 w-1.5 rounded-full", status === "likely" ? "bg-action" : "bg-ink")} />}
      {{ customer: "Customer", likely: "Likely to buy", known: "Signed up" }[status]}
    </span>
  );
}

export function SourceName({ source, domain, className }: { source: unknown; domain?: unknown; className?: string }) {
  const name = String(source || "Direct");
  return (
    <span className={cx("flex min-w-0 items-center gap-2", className)}>
      {/chatgpt|openai|claude|perplexity|gemini|^google$/i.test(name) ? <AiLogo name={name} /> : name === "Direct" ? <LogIn className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} /> : <Favicon domain={domain as string | null} />}
      <span className="truncate">{name}</span>
    </span>
  );
}

type Kind = "page" | "goal" | "paid" | "refund" | "came" | "left" | "install";
interface Step {
  key: string;
  ts: number;
  kind: Kind;
  text: string;
}
const ICONS = { page: Eye, goal: Target, paid: CreditCard, refund: Undo2, came: LogIn, left: ExternalLink, install: Download };

function stepsOf(d: Profile): Step[] {
  const first = d.sessions.at(-1);
  const came = d.sessions.map((s): Step => {
    const source = s.source && s.source !== "Direct" ? String(s.source) : null;
    return { key: `s${s.id}`, ts: Number(s.started_at) - 1, kind: "came", text: s === first ? (source ? `Found you on ${source}` : "Came by typing the address") : source ? `Came back from ${source}` : "Came back by typing the address" };
  });
  const did = d.events.map((e): Step => {
    const base = { key: `e${e.id}`, ts: Number(e.ts) };
    if (e.type === "goal") return { ...base, kind: "goal", text: `Reached the goal ${e.name}` };
    if (e.type === "outbound") return { ...base, kind: "left", text: `Left to ${e.name}` };
    if (e.type === "install") return { ...base, kind: "install", text: "Installed the app" };
    return { ...base, kind: "page", text: `Opened ${e.path}` };
  });
  const paid = (d.payments ?? []).map((p): Step => {
    const amount = money(Math.abs(Number(p.revenue)), d.currency);
    const what = p.description ? `, ${p.description}` : p.type === "renewal" ? ", renewal" : "";
    return { key: `p${p.id}`, ts: Number(p.ts), kind: p.type === "refund" ? "refund" : "paid", text: p.type === "refund" ? `Got ${amount} back` : `Paid ${amount}${what}` };
  });
  return [...came, ...did, ...paid].sort((a, b) => b.ts - a.ts);
}

/** One person's story from the side, without leaving the page. */
export function VisitorDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  return (
    <Drawer open={!!id} onClose={onClose} label="Visitor">
      {id && <Story key={id} id={id} />}
    </Drawer>
  );
}

function Story({ id }: { id: string }) {
  const { statsBase, site, meta } = useSite();
  const { on, watch } = useReplay();
  const { data, error } = useApi<Profile>(`${statsBase}/visitors/${encodeURIComponent(id)}`);
  const recorded = useApi<{ recordings: Row[] }>(site && on && watch ? `/api/sites/${site.id}/replay/recordings?limit=1&visitor=${encodeURIComponent(id)}` : null);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const tz = meta?.site.timezone;
  const v = data.visitor;
  const first = data.sessions.at(-1);
  const last = data.sessions[0];
  const bought = (data.payments ?? []).filter((p) => p.type !== "refund");
  const firstPaid = bought.length ? Math.min(...bought.map((p) => Number(p.ts))) : null;
  const days = firstPaid && first ? Math.max(0, Math.round((firstPaid - Number(first.started_at)) / 86_400_000)) : null;
  const place = last ? [last.city, countryName(last.country as string)].filter(Boolean).join(", ") : "";
  const format = (ts: number, how: Intl.DateTimeFormatOptions) => new Date(ts).toLocaleString("en-GB", { ...how, timeZone: tz });
  const byDay = new Map<string, Step[]>();
  for (const s of stepsOf(data)) {
    const day = format(s.ts, { weekday: "long", day: "numeric", month: "long" });
    byDay.set(day, [...(byDay.get(day) ?? []), s]);
  }
  const recording = recorded.data?.recordings[0];
  const facts: [string, React.ReactNode][] = [
    ...(data.payments ? [["Paid", <span className={data.revenue ? "text-money" : ""}>{money(data.revenue ?? 0, data.currency)}</span>] as [string, React.ReactNode]] : []),
    ["Visits", num(data.sessions.length, false)],
    ...(data.payments ? [["Days to first payment", days === null ? "Hasn't paid" : days === 0 ? "Same day" : days] as [string, React.ReactNode]] : []),
    ["First came from", <SourceName source={first?.source} domain={first?.referrer_domain} />],
  ];
  return (
    <>
      <div className="flex items-start gap-3 pr-10">
        <Avatar name={visitorName(String(v.id), v.name as string | null)} size={44} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-xl">{visitorName(String(v.id), v.name as string | null)}</h2>
            <StatusPill status={statusOf({ ...v, payments: bought.length })} />
          </div>
          <p className="truncate text-sm text-muted">{[v.email, place].filter(Boolean).join(", ")}</p>
        </div>
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-4 border-y border-line py-4 sm:grid-cols-4">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[13px] text-muted">{label}</dt>
            <dd className="mt-1 truncate text-base">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="my-4 flex flex-wrap items-center gap-2">
        {site && recording && (
          <a href={recordingLink(site.id, String(recording.id))} className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm font-medium hover:bg-raised">
            <Play className="h-4 w-4" /> Watch last recording
          </a>
        )}
        <Link href={`/visitors/${encodeURIComponent(id)}`} className="inline-flex h-9 items-center rounded-lg border border-line px-3 text-sm font-medium hover:bg-raised">
          Open full profile
        </Link>
        <span className="ml-auto text-[13px] text-muted">Newest first</span>
      </div>
      <RangeNote range={data} what="This story" />
      {!byDay.size && <Empty title="Nothing left of this person's visits" />}
      {[...byDay].map(([day, steps]) => (
        <section key={day} className="mb-3">
          <h3 className="rounded-md bg-raised px-3 py-1.5 text-[13px] font-normal text-muted">{day}</h3>
          <ol>
            {steps.map((s) => {
              const Icon = ICONS[s.kind];
              return (
                <li key={s.key} className={cx("flex items-start gap-3 px-3 py-2 text-sm", s.kind === "paid" && "text-money")}>
                  <Icon className={cx("mt-0.5 h-4 w-4 shrink-0", s.kind !== "paid" && "text-muted")} strokeWidth={1.75} />
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{s.text}</span>
                  <time className="shrink-0 text-[13px] text-muted tabular" dateTime={new Date(s.ts).toISOString()}>
                    {format(s.ts, { hour: "2-digit", minute: "2-digit" })}
                  </time>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </>
  );
}
