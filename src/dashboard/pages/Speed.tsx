import { Gauge, Info } from "lucide-react";
import { Link } from "wouter";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { RangeNote } from "../components/RangeNote";
import { SectionTabs } from "../components/SectionTabs";
import { Badge, Button, Card, cx, DeviceIcon, Empty, ErrorBox, Flag, Spinner, Tabs } from "../components/ui";
import { api, useApi } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { bucketLabel, countryName, money, num, pct, timeAgo } from "../lib/format";
import { toSearch, useDashQuery } from "../lib/query";
import type { RangeInfo, Site } from "../lib/types";
import { Controls, Head, Loaded, Panel, Table as Rows, Td, Th, Tr, WIDE } from "../traffic/parts";

type Metric = "lcp" | "inp" | "cls" | "fcp" | "ttfb";
type Rating = "good" | "needs_work" | "poor";

interface Stat {
  p75: number;
  rating: Rating;
  samples: number;
  few: boolean;
  good: number;
  needs_work: number;
  poor: number;
}
type Stats = Record<Metric, Stat | null>;

interface VisitGroup {
  visits: number;
  conversions: number;
  conversion_rate: number;
  revenue?: number;
}
interface FastSlow {
  fast: VisitGroup;
  slow: VisitGroup;
  verdict: "fast" | "slow" | "none" | "too_little";
}
type PageRow = Stats & { page: string; visitors: number; revenue?: number; visits: FastSlow | null };
type ValueRow = Stats & { value: string };

interface SpeedResponse {
  currency: string;
  range: { from: number; to: number; interval: string; estimated?: boolean };
  enabled: boolean;
  sample_rate: number;
  interval: string;
  summary: Stats;
  timeseries: (Stats & { date: string; start: number })[];
  fix_first: { page: string; metric: Metric; p75: number; rating: Rating; share: number; visitors: number; revenue?: number }[];
  converted_by: "purchase" | "goal" | null;
  goal: string | null;
  visits: FastSlow | null;
  /** The date from which `visits` counts, when older visits were deleted. */
  visits_from: string | null;
  pages: PageRow[];
  devices: ValueRow[];
  countries: ValueRow[];
  browsers: ValueRow[];
}

const METRICS: { key: Metric; label: string; short: string; help: string; good: number; poor: number }[] = [
  { key: "lcp", label: "Shows in", short: "LCP", help: "Largest contentful paint: when the biggest text or image is on screen", good: 2500, poor: 4000 },
  { key: "inp", label: "Reacts in", short: "INP", help: "Interaction to next paint: how long the page takes to react to a click, tap or key", good: 200, poor: 500 },
  { key: "cls", label: "Jumps", short: "CLS", help: "Cumulative layout shift: how much things move while the page loads and is used. 0 is best", good: 0.1, poor: 0.25 },
  { key: "fcp", label: "First thing shown", short: "FCP", help: "First contentful paint: when the first text or image is on screen", good: 1800, poor: 3000 },
  { key: "ttfb", label: "Server answers", short: "TTFB", help: "Time to first byte: how long until your server's answer starts to arrive", good: 800, poor: 1800 },
];
const info = (m: Metric) => METRICS.find((x) => x.key === m)!;

const RATINGS: Record<Rating, { label: string; text: string; bar: string; fill: string }> = {
  good: { label: "Good", text: "text-money", bar: "bg-action", fill: "fill-action" },
  needs_work: { label: "Fair", text: "text-ink", bar: "bg-zinc-400", fill: "fill-zinc-400" },
  poor: { label: "Slow", text: "text-warn", bar: "bg-warn-dot", fill: "fill-warn-dot" },
};

function show(metric: Metric, v: number) {
  if (metric === "cls") return v.toFixed(2);
  return v < 1000 ? `${Math.round(v)} ms` : `${(v / 1000).toFixed(v < 9950 ? 1 : 0)} s`;
}
const loads = (n: number) => `${num(n, false)} page ${n === 1 ? "load" : "loads"}`;

/** A value in the color of its rating; gray when it rests on few loads. */
function Value({ metric, stat }: { metric: Metric; stat: Stat | null }) {
  if (!stat) return <span className="text-muted">–</span>;
  return (
    <span className={stat.few ? "text-muted" : RATINGS[stat.rating].text} title={`${stat.few ? "Too few to rely on" : RATINGS[stat.rating].label}: ${loads(stat.samples)}`}>
      {show(metric, stat.p75)}
      <span className="sr-only"> {stat.few ? "too few to rely on" : RATINGS[stat.rating].label}</span>
    </span>
  );
}

function Shares({ stat }: { stat: Stat }) {
  return (
    <div className="flex h-1.5 gap-px overflow-hidden rounded-full" title={(["good", "needs_work", "poor"] as const).map((r) => `${RATINGS[r].label} ${pct(stat[r], 0)}`).join(" · ")}>
      {(["good", "needs_work", "poor"] as const).map((r) => stat[r] > 0 && <span key={r} className={RATINGS[r].bar} style={{ width: `${stat[r] * 100}%` }} />)}
    </div>
  );
}

function MetricTile({ metric, stat, active, onClick }: { metric: (typeof METRICS)[number]; stat: Stat | null; active: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} title={metric.help} className={cx("card p-4 text-left transition", active ? "ring-2 ring-ink" : "hover:bg-raised")}>
      <div className="flex items-baseline justify-between gap-2 text-xs font-medium text-muted">
        <span className="truncate">{metric.label}</span>
        <span className="text-muted">{metric.short}</span>
      </div>
      <div className={cx("mt-1 text-xl font-bold tabular", !stat || stat.few ? "text-muted" : RATINGS[stat.rating].text)}>{stat ? show(metric.key, stat.p75) : "–"}</div>
      <div className="mt-1 mb-2 h-4 truncate text-xs text-muted">{!stat ? "Not measured yet" : stat.few ? `Too few: ${loads(stat.samples)}` : RATINGS[stat.rating].label}</div>
      {stat ? <Shares stat={stat} /> : <div className="h-1.5 rounded-full bg-bar" />}
    </button>
  );
}

/** One metric over time: a dot per day (or week, or month) in the color of its rating, with Google's two limits. */
function SpeedChart({ points, metric, interval }: { points: SpeedResponse["timeseries"]; metric: Metric; interval: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((entries) => setWidth(Math.max(200, entries[0].contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  const { good, poor } = info(metric);
  const height = 240;
  const [padL, padR, padT, padB] = [52, 12, 12, 30];
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const step = innerW / Math.max(points.length, 1);
  const values = points.map((p) => p[metric]);
  const max = Math.max(poor * 1.1, ...values.map((v) => (v ? v.p75 * 1.08 : 0)));
  const x = (i: number) => padL + step * (i + 0.5);
  const y = (v: number) => padT + innerH * (1 - v / max);
  const every = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(innerW / 80))));
  // A gap where nothing was measured.
  const lines = values.map((v, i) => (v ? `${i && values[i - 1] ? "L" : "M"}${x(i)},${y(v.p75)}` : "")).join("");
  const at = hover === null ? null : { p: points[hover], v: values[hover] };
  return (
    <div ref={ref} className="relative w-full select-none" style={{ height }} onMouseLeave={() => setHover(null)}>
      <svg width={width} height={height} role="img" aria-label={`${info(metric).label} over time`}>
        {[0, good, poor].map((v) => (
          <g key={v}>
            <line x1={padL} x2={width - padR} y1={y(v)} y2={y(v)} className="stroke-zinc-200 dark:stroke-zinc-700" strokeDasharray={v ? "3 4" : undefined} />
            <text x={padL - 8} y={y(v) + 4} textAnchor="end" className="fill-zinc-500 text-xs tabular">
              {v ? show(metric, v) : "0"}
            </text>
          </g>
        ))}
        <text x={width - padR} y={y(good) + 13} textAnchor="end" className="fill-zinc-500 text-xs">
          good below
        </text>
        <text x={width - padR} y={y(poor) - 5} textAnchor="end" className="fill-zinc-500 text-xs">
          poor above
        </text>
        <path d={lines} fill="none" strokeWidth={2} className="stroke-zinc-300 dark:stroke-zinc-600" />
        {values.map((v, i) => v && <circle key={i} cx={x(i)} cy={y(v.p75)} r={hover === i ? 5 : 3.5} className={v.few ? "fill-zinc-300 dark:fill-zinc-600" : RATINGS[v.rating].fill} />)}
        {points.map((p, i) =>
          i % every === 0 ? (
            <text key={i} x={x(i)} y={height - 8} textAnchor="middle" className="fill-zinc-400 text-xs">
              {bucketLabel(p.date, interval)}
            </text>
          ) : null,
        )}
        {points.map((_, i) => (
          <rect key={i} x={padL + step * i} y={padT} width={step} height={innerH} fill="transparent" onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)} />
        ))}
      </svg>
      <table className="sr-only">
        <caption>{info(metric).label} over time</caption>
        <tbody>
          {points.map((p, i) => (
            <tr key={i}>
              <th scope="row">{bucketLabel(p.date, interval, true)}</th>
              <td>{values[i] ? `${show(metric, values[i]!.p75)}, ${values[i]!.few ? "too few to rely on" : RATINGS[values[i]!.rating].label}` : "Nothing measured"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {at && hover !== null && (
        <div className="card pointer-events-none absolute top-2 z-10 w-[180px] p-3 text-xs shadow-lg" style={{ left: Math.min(Math.max(x(hover) - 90, 0), width - 180) }}>
          <div className="mb-1 font-medium text-muted">{bucketLabel(at.p.date, interval, true)}</div>
          {at.v ? (
            <>
              <div className="font-medium">
                <Value metric={metric} stat={at.v} /> <span className="font-normal text-muted">{at.v.few ? "too few to rely on" : RATINGS[at.v.rating].label.toLowerCase()}</span>
              </div>
              <div className="text-muted">{loads(at.v.samples)}</div>
            </>
          ) : (
            <div className="text-muted">Nothing measured</div>
          )}
        </div>
      )}
    </div>
  );
}

/** Does slowness cost sales? Conversions of fast and slow visits, without claiming a cause. */
function FastSlowCard({ d }: { d: SpeedResponse }) {
  const v = d.visits;
  const { canSeeRevenue, role } = useSite();
  const what = d.converted_by === "goal" ? `completed “${d.goal}”` : "bought";
  let body: ReactNode;
  if (!d.converted_by) {
    body = (
      <p className="text-sm text-muted">
        {!canSeeRevenue
          ? "You can't see money on this website, so purchases aren't compared here. "
          : "There's no purchase or goal to compare yet. "}
        {canEdit(role) ? `${canSeeRevenue ? "Connect a payment provider, or choose" : "Choose"} a main goal under Goals.` : "An admin can choose a main goal to compare instead."}
      </p>
    );
  } else if (!v || v.verdict === "too_little") {
    body = (
      <p className="text-sm text-muted">
        Too early to tell. This needs at least 100 visits of each kind, and enough sales or goals to compare. So far: {num(v?.fast.visits ?? 0, false)} fast, {num(v?.slow.visits ?? 0, false)} slow,{" "}
        {num((v?.fast.conversions ?? 0) + (v?.slow.conversions ?? 0), false)} bought or reached the goal.
      </p>
    );
  } else {
    const max = Math.max(v.fast.conversion_rate, v.slow.conversion_rate) || 1;
    body = (
      <>
        <p className="text-sm">
          {v.verdict === "fast" ? "Visits with fast pages bought or reached the goal more often." : v.verdict === "slow" ? "Visits with slow pages bought or reached the goal more often." : "No clear difference yet: this much can still be chance."}
        </p>
        <div className="mt-3 space-y-3">
          {(["fast", "slow"] as const).map((k) => (
            <div key={k}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-medium">{k === "fast" ? "Fast visits" : "Slow visits"}</span>
                <span className="tabular">
                  <span className="font-medium">{pct(v[k].conversion_rate, 2)}</span> <span className="text-xs text-muted">{what}</span>
                </span>
              </div>
              <div className="my-1 h-2 rounded-full bg-bar">
                <div className={cx("h-2 rounded-full", k === "fast" ? "bg-action" : "bg-zinc-400")} style={{ width: `${(v[k].conversion_rate / max) * 100}%` }} />
              </div>
              <div className="text-xs text-muted tabular">
                {num(v[k].conversions, false)} of {num(v[k].visits, false)} visits
                {v[k].revenue !== undefined && ` · ${money(v[k].revenue!, d.currency)}`}
              </div>
            </div>
          ))}
        </div>
        {v.verdict !== "none" && (
          <p className="mt-3 text-xs text-muted">
            This is a link, not proof. {v.verdict === "fast" ? "People with a slow phone or connection may buy less for other reasons too." : "The pages people see just before they buy may simply be slower ones."}
          </p>
        )}
      </>
    );
  }
  return (
    <Card className="p-4">
      <h3 className="mb-2 text-sm font-medium">Do fast visits buy more?</h3>
      {body}
      <p className="mt-3 text-xs text-muted">A visit is fast when its main content showed within 2.5 seconds, on average over its measured pages.</p>
      {d.visits_from && <RangeNote range={{ limitedFrom: d.visits_from }} what="This comparison" />}
    </Card>
  );
}

function FixFirst({ d }: { d: SpeedResponse }) {
  return (
    <Card className="p-4">
      <h3 className="mb-2 text-sm font-medium">Fix these pages first</h3>
      {!d.fix_first.length ? (
        <p className="text-sm text-muted">
          {d.pages.some((p) => (["lcp", "inp", "cls"] as const).some((m) => p[m] && !p[m]!.few)) ? "Nothing to fix: every page with enough measurements is good." : "No page has enough measurements yet (50 loads)."}
        </p>
      ) : (
        <ol className="divide-y divide-line">
          {d.fix_first.map((f) => (
            <li key={f.page} className="flex items-start justify-between gap-4 py-2 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium" title={f.page}>
                  {f.page}
                </div>
                <div className="text-xs text-muted">
                  {info(f.metric).label}: <span className={RATINGS[f.rating].text}>{show(f.metric, f.p75)}</span>, not good in {pct(f.share, 0)} of loads
                </div>
              </div>
              <div className="shrink-0 text-right text-sm tabular">
                {f.revenue !== undefined && <div className="font-medium">{money(f.revenue, d.currency)}</div>}
                <div className="text-xs text-muted">{num(f.visitors, false)} visitors</div>
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-3 text-xs text-muted">
        {d.fix_first.some((f) => f.revenue !== undefined) ? "Ordered by the money of visitors who saw the page, times the share of loads that aren't good." : "Ordered by visitors, times the share of loads that aren't good."}
      </p>
    </Card>
  );
}

/** The worst of the three things Google judges a page by. Null when none has enough page loads. */
function result(r: Stats): Rating | null {
  const known = (["lcp", "inp", "cls"] as const).flatMap((m) => (r[m] && !r[m]!.few ? [r[m]!.rating] : []));
  return (["poor", "needs_work", "good"] as const).find((x) => known.includes(x)) ?? null;
}

const TABLES = [
  { value: "pages", label: "Pages" },
  { value: "devices", label: "Devices" },
  { value: "countries", label: "Countries" },
  { value: "browsers", label: "Browsers" },
] as const;
type Table = (typeof TABLES)[number]["value"];

function name(table: Table, value: string): ReactNode {
  if (!value) return "Unknown";
  if (table === "countries") return <><Flag country={value} /> {countryName(value)}</>;
  if (table === "devices") return <span className="inline-flex items-center gap-1.5 capitalize"><DeviceIcon device={value} /> {value}</span>;
  return value;
}

function SpeedTable({ d }: { d: SpeedResponse }) {
  const [table, setTable] = useState<Table>("pages");
  const rows: (Stats & { key: string; page?: PageRow })[] = table === "pages" ? d.pages.map((p) => ({ ...p, key: p.page, page: p })) : d[table].map((r) => ({ ...r, key: r.value }));
  const revenue = table === "pages" && d.pages.some((p) => p.revenue !== undefined);
  const samples = (r: Stats) => Math.max(...METRICS.map((m) => r[m.key]?.samples ?? 0));
  const converted = (p?: PageRow) =>
    p?.visits && p.visits.verdict !== "too_little" ? (
      <span
        className={p.visits.verdict === "none" ? "text-muted" : undefined}
        title={p.visits.verdict === "none" ? "No clear difference: this can still be chance" : `${p.visits.verdict === "fast" ? "Fast" : "Slow"} visits bought or reached the goal more often`}
      >
        {pct(p.visits.fast.conversion_rate)} / {pct(p.visits.slow.conversion_rate)}
      </span>
    ) : <span className="text-muted" title="Too few visits to compare">–</span>;
  return (
    <Card className="p-4">
      <div className="mb-3">
        <Tabs tabs={[...TABLES]} value={table} onChange={setTable} />
      </div>
      {!rows.length ? (
        <Empty title="Nothing measured in this period" />
      ) : (
        // relative: or the hidden words of the ratings stick out of the box, and widen the page.
        <div className="relative overflow-x-auto">
          <table className="w-full text-sm [&_td+td]:pl-4 [&_th+th]:pl-4">
            <thead className="text-xs whitespace-nowrap text-muted">
              <tr>
                <th className="pb-2 text-left font-medium">{table === "pages" ? "Page" : TABLES.find((t) => t.value === table)!.label}</th>
                {METRICS.map((m) => (
                  <th key={m.key} className={cx("pb-2 text-right font-medium", (m.key === "fcp" || m.key === "ttfb") && "hidden lg:table-cell")} title={m.help}>
                    {m.label}
                  </th>
                ))}
                <th className="pb-2 text-left font-medium">Result</th>
                {table === "pages" ? <th className="pb-2 text-right font-medium">{d.range.estimated ? "Visitors (about)" : "Visitors"}</th> : <th className="pb-2 text-right font-medium">Measured</th>}
                {revenue && <th className="pb-2 text-right font-medium">Money</th>}
                {table === "pages" && d.converted_by && (
                  <th className="hidden pb-2 text-right font-medium md:table-cell" title="Part of visits that bought or reached the goal where the page was fast, and where it was slow">
                    Fast / slow
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-t border-line">
                  <td className="py-2">
                    <div className="max-w-[9rem] truncate sm:max-w-xs lg:max-w-md" title={r.key}>
                      {table === "pages" ? r.key : name(table, r.key)}
                    </div>
                  </td>
                  {METRICS.map((m) => (
                    <td key={m.key} className={cx("py-2 text-right whitespace-nowrap tabular", (m.key === "fcp" || m.key === "ttfb") && "hidden lg:table-cell")}>
                      <Value metric={m.key} stat={r[m.key]} />
                    </td>
                  ))}
                  <td className="py-2 whitespace-nowrap">{result(r) ? <Badge color={result(r) === "poor" ? "amber" : result(r) === "good" ? "green" : "zinc"}>{RATINGS[result(r)!].label}</Badge> : <span className="text-muted">Too few</span>}</td>
                  <td className="py-2 text-right tabular">{num(r.page ? r.page.visitors : samples(r), false)}</td>
                  {revenue && <td className="py-2 text-right font-medium tabular">{money(r.page?.revenue ?? 0, d.currency)}</td>}
                  {table === "pages" && d.converted_by && <td className="hidden py-2 text-right whitespace-nowrap tabular md:table-cell">{converted(r.page)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

interface PageError {
  message: string;
  path: string;
  source: string | null;
  browser: string | null;
  hits: number;
  last_seen: number;
}

/** What broke on the website while people used it. A message comes from the page itself, so it's only ever shown as text. */
function Errors() {
  const { site } = useSite();
  const [q] = useDashQuery();
  const [all, setAll] = useState(false);
  const report = useApi<{ range: RangeInfo; rows: PageError[] }>(site ? `/api/sites/${site.id}/errors?${toSearch({ ...q, filters: [] })}` : null);
  return (
    <Panel title="Errors people hit" sub="Something on the page broke while a visitor used it" right={<Link href="/settings/alerts" className="text-sm underline">Alerts</Link>}>
      <Loaded of={report}>
        {(d) =>
          !d.rows.length ? (
            <Empty title="No errors were reported in this period" />
          ) : (
            <>
              <Rows caption="Errors" head={<><Th>What went wrong</Th><Th className={WIDE}>Browser</Th><Th right>Times</Th><Th right className={WIDE}>Last seen</Th></>}>
                {(all ? d.rows : d.rows.slice(0, 8)).map((e, i) => (
                  <Tr key={i}>
                    <Td className="max-w-[14rem] sm:max-w-md">
                      <span className="line-clamp-2 break-words" title={e.message}>{e.message}</span>
                      <span className="block truncate text-xs text-muted" title={e.source ?? undefined}>{e.path}{e.source && ` · ${e.source}`}</span>
                    </Td>
                    <Td className={cx(WIDE, "text-muted")}>{e.browser || "Unknown"}</Td>
                    <Td right>{num(e.hits, false)}</Td>
                    <Td right className={cx(WIDE, "text-muted")}>{timeAgo(e.last_seen)}</Td>
                  </Tr>
                ))}
              </Rows>
              {d.rows.length > 8 && <Button size="sm" className="mt-3" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${d.rows.length}`}</Button>}
            </>
          )
        }
      </Loaded>
    </Panel>
  );
}

export const SPEED_HELP = "Measures how fast your pages load for visitors, with a second small file that loads after the page is done. Your snippet stays the same.";

export function SpeedPage() {
  const { statsBase, site, role, reloadSite } = useSite();
  const [q] = useDashQuery();
  const [device, setDevice] = useState<"all" | "desktop" | "mobile" | "tablet">("all");
  const [metric, setMetric] = useState<Metric>("lcp");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const report = useApi<SpeedResponse>(`${statsBase}/speed?${toSearch({ ...q, filters: [] }, { device: device === "all" ? undefined : device })}`);
  const d = report.data;
  const editor = canEdit(role);
  const measured = !!d && METRICS.some((m) => d.summary[m.key]);

  async function turnOn() {
    setBusy(true);
    setError(undefined);
    try {
      await api<{ site: Site }>(`/api/sites/${site!.id}`, { method: "PATCH", body: { settings: { speed: true } } });
      reloadSite();
      report.reload();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const slowest = d?.fix_first[0];
  const title = !measured ? "How fast your pages are" : slowest ? `${slowest.page} is your page to speed up first` : d!.pages.some((p) => result(p)) ? "Your pages are fast enough" : "Too early to say how fast your pages are";
  return (
    <div className="space-y-5">
      <Controls range={d?.range as never}>
        <Tabs
          size="md"
          tabs={[
            { value: "all", label: "All" },
            { value: "desktop", label: "Computer" },
            { value: "mobile", label: "Phone" },
            { value: "tablet", label: "Tablet" },
          ]}
          value={device}
          onChange={setDevice}
        />
      </Controls>
      <Head title={title} sub="Measured in your visitors' browsers. Three out of four page loads were this fast or faster" />
      <SectionTabs section="pages" />

      {report.loading && !d ? (
        <Spinner />
      ) : report.error ? (
        <ErrorBox error={report.error} />
      ) : d ? (
        <>
          {!d.enabled && (
            <Card className="p-6">
              <Empty title={measured ? "Page speed is off" : "See how fast your pages are for visitors"} icon={<Gauge className="h-6 w-6" />}>
                {measured ? "New visits aren't measured. What was measured before is below." : SPEED_HELP}
                {!editor && " Ask an admin of this website to turn it on."}
                {editor && (
                  <div className="mt-4 flex justify-center">
                    <Button variant="primary" onClick={turnOn} loading={busy}>
                      Turn on page speed
                    </Button>
                  </div>
                )}
              </Empty>
              <ErrorBox error={error} />
            </Card>
          )}
          {d.enabled && !measured && (
            <Card className="p-6">
              <Empty title="Nothing measured in this period" icon={<Gauge className="h-6 w-6" />}>
                Page speed is on. A visit is counted when the visitor leaves the page, so the first numbers come with your next visitors.
              </Empty>
            </Card>
          )}
          {measured && (
            <>
              <SpeedTable d={d} />
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
                {METRICS.map((m) => (
                  <MetricTile key={m.key} metric={m} stat={d.summary[m.key]} active={metric === m.key} onClick={() => setMetric(m.key)} />
                ))}
              </div>
              <Card className="p-4">
                <h3 className="text-sm font-medium">
                  {info(metric).label} <span className="font-normal text-muted">({info(metric).short})</span>
                </h3>
                <p className="mb-3 text-xs text-muted">{info(metric).help}</p>
                <SpeedChart points={d.timeseries} metric={metric} interval={d.interval} />
              </Card>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <FixFirst d={d} />
                <FastSlowCard d={d} />
              </div>
              <p className="flex items-start gap-1.5 text-xs text-muted">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  {d.sample_rate < 1 && d.enabled && `This website is busy, so about ${pct(d.sample_rate, d.sample_rate < 0.1 ? 1 : 0)} of visits are measured. `}
                  Gray numbers rest on fewer than 50 page loads, or show no clear difference. Not every browser measures everything, and visitors who leave before the page has loaded aren't measured. Days are your website's, and dashboard filters don't apply.
                </span>
              </p>
            </>
          )}
        </>
      ) : null}
      <Errors />
    </div>
  );
}

export default SpeedPage;
