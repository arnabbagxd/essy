import { ArrowRight, StickyNote, Wrench } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "wouter";
import { findingHref, type FixesResponse, Heading, LinkButton, pageHref } from "../ai/shared";
import { BreakdownPanel } from "../components/Breakdown";
import { MainChart, type ChartMarker, type ChartMetric } from "../components/Chart";
import { FilterBar, filterValueLabel, PeriodPicker, rangeWords, useCompare } from "../components/Filters";
import { ImportedNote } from "../components/ImportedNote";
import { InstallsCard } from "../components/Installs";
import { AiBots, BlockedPages, GoogleAi, SearchTerms } from "../components/OverviewAi";
import { OverviewPeople } from "../components/OverviewPeople";
import { ProfitStrip } from "../components/Profit";
import { RangeNote } from "../components/RangeNote";
import { WatchLink } from "../components/RecordingsLink";
import { SetupChecklist } from "../components/SetupChecklist";
import { TracedLine } from "../components/Traced";
import { VisitorDrawer } from "../components/VisitorDrawer";
import { Button, cx, Delta, ErrorBox, Field, Loading, Modal } from "../components/ui";
import { api, useApi, useLocalStorage } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { change, duration, money, num } from "../lib/format";
import { addFilter, aiOnly, type DashQuery, toSearch, useDashQuery, yearEarlier } from "../lib/query";
import type { Metrics, Note, Overview as Report, Timeseries } from "../lib/types";
import type { PagesResponse } from "./Pages";

/** One answer in one sentence. It follows the filters. */
export function headline(q: DashQuery, visits: number, ai: number | null): string {
  const n = (v: number) => num(v, false);
  const word = visits === 1 ? "visit" : "visits";
  const only = q.filters.length === 1 && q.filters[0].op === "is" ? q.filters[0] : null;
  const where = !q.filters.length ? "" : only && ["country", "source"].includes(only.dim) ? ` from ${filterValueLabel(only)}` : only?.dim === "page" ? ` to ${filterValueLabel(only)}` : " that match your filters";
  if (!visits) return q.filters.length ? `No visits${where} in these dates` : "No visits in these dates yet";
  if (only?.dim === "channel" && only.values.length === 1 && only.values[0] === "AI") return `AI brought ${n(visits)} ${word}`;
  if (!ai || ai === visits) return `You had ${n(visits)} ${word}${where}`;
  return `AI brought ${n(ai)} of ${where ? "the" : "your"} ${n(visits)} ${word}${where}`;
}

export default function Overview() {
  const { statsBase, meta, site, role, isPublic, canSeeRevenue: paid } = useSite();
  const [q, setQ] = useDashQuery();
  const compare = useCompare();
  const [metric, setMetric] = useLocalStorage<ChartMetric>("essy_overview_metric", "sessions");
  const [noting, setNoting] = useState(false);
  const [visitor, setVisitor] = useState<string | null>(null);
  const search = toSearch(q);
  const ai = aiOnly(q);
  const off = compare === "last" ? {} : { compare: "0" };
  const report = useApi<Report>(`${statsBase}/overview?${toSearch(q, off)}`);
  const aiReport = useApi<Report>(ai ? `${statsBase}/overview?${toSearch(ai, off)}` : null);
  const range = report.data?.range;
  const lastYear = compare === "year" && range ? range : null;
  const yearAgo = useApi<Report>(lastYear ? `${statsBase}/overview?${toSearch(yearEarlier(q, lastYear), { compare: "0" })}` : null);
  const aiYearAgo = useApi<Report>(lastYear && ai ? `${statsBase}/overview?${toSearch(yearEarlier(ai, lastYear), { compare: "0" })}` : null);
  const series = useApi<Timeseries>(`${statsBase}/timeseries?${search}`);
  const aiSeries = useApi<Timeseries>(ai ? `${statsBase}/timeseries?${toSearch(ai)}` : null);
  const notes = useApi<{ notes: Note[] }>(`${statsBase}/notes?${search}`);
  const live = useApi<{ visitors: number }>(`${statsBase}/live`, { poll: 15_000 });
  const fixes = useApi<FixesResponse>(site ? `/api/sites/${site.id}/fixes` : null);
  const pages = useApi<PagesResponse>(site ? `/api/sites/${site.id}/pages?${toSearch({ ...q, filters: [] })}` : null);

  const now = report.data?.current;
  const before = compare === "none" ? null : compare === "year" ? yearAgo.data?.current : report.data?.previous;
  const aiNow = ai ? aiReport.data?.current : undefined;
  const aiBefore = compare === "none" ? null : compare === "year" ? aiYearAgo.data?.current : aiReport.data?.previous;
  const currency = report.data?.currency ?? meta?.site.currency ?? "USD";
  const usable: ChartMetric[] = ["sessions", "ai_sessions", now?.kpi ? "conversions" : "visitors", ...(paid ? (["revenue", "revenue_per_visit", "ai_revenue"] as const) : (["pageviews", "avg_session_duration"] as const))];
  const shown = usable.includes(metric) ? metric : "sessions";

  const hasAi = !!ai;
  const aiPoints = useMemo(() => {
    if (!series.data || !hasAi || !aiSeries.data) return undefined;
    const by = new Map(aiSeries.data.points.map((p) => [p.date, p]));
    return series.data.points.map((p) => ({ sessions: by.get(p.date)?.sessions ?? 0, revenue: by.get(p.date)?.revenue ?? 0 }));
  }, [series.data, aiSeries.data, hasAi]);
  const markers = useMemo<ChartMarker[]>(
    () => [...(fixes.data?.waiting ?? []), ...(fixes.data?.past ?? [])].filter((f) => f.done_at && f.status === "done").map((f) => ({ ts: f.done_at!, text: `Fixed ${f.page}`, kind: "fix", href: `/fixes/${f.id}` })),
    [fixes.data],
  );

  const country = q.filters.some((f) => f.dim === "country");
  const page = q.filters.find((f) => f.dim === "page" && f.op === "is");
  const findings = fixes.data?.findings ?? [];
  const days = range ? Math.round((Date.parse(range.toDate) - Date.parse(range.fromDate)) / 86_400_000) + 1 : 0;
  const against = compare === "year" ? "the same days last year" : days === 1 ? "the day before" : `the ${days} days before`;

  return (
    <div className="space-y-3">
      <PeriodPicker range={range} interval={series.data?.interval ?? "day"} compare />
      <Heading title={now ? headline(q, now.sessions, aiNow?.sessions ?? null) : "Overview"} sub={range ? `${rangeWords(range)}${before ? `, compared with ${against}` : ""}` : "Counting your visits"} />
      <SetupChecklist />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <FilterBar />
        {q.filters.length > 0 && <WatchLink find={{}} label="Watch these visits" />}
      </div>
      {findings[0] && !q.filters.length && <FixFirst finding={findings[0]} fix={canEdit(role)} />}

      <section className="card" aria-label="Your numbers">
        {report.error ? (
          <div className="p-4">
            <ErrorBox error={report.error} />
          </div>
        ) : !now ? (
          <Loading />
        ) : (
          <Tiles
            now={now}
            before={before}
            aiNow={aiNow}
            aiBefore={aiBefore}
            noAi={!ai}
            currency={currency}
            paid={paid}
            metric={shown}
            setMetric={setMetric}
            online={live.data?.visitors}
            liveHref={!isPublic || meta?.sections?.includes("realtime") ? "/live" : undefined}
            about={!!range?.estimated}
          />
        )}
        <div className="border-t border-line px-2 pt-3 pb-3 sm:px-4">
          <div className="mb-1 flex min-h-7 flex-wrap items-center justify-end gap-x-3 px-1 text-[13px] text-muted">
            {paid && ai && <span>Gray bars are all money. The green part came from AI.</span>}
            {site && canEdit(role) && (
              <button type="button" onClick={() => setNoting(true)} className="inline-flex h-7 items-center gap-1.5 rounded-md px-1.5 hover:bg-raised hover:text-ink">
                <StickyNote className="h-3.5 w-3.5" /> Add a note
              </button>
            )}
          </div>
          {series.error ? (
            <ErrorBox error={series.error} />
          ) : series.data ? (
            <MainChart points={series.data.points} interval={series.data.interval} currency={currency} metric={shown} showRevenue={paid} notes={notes.data?.notes} markers={markers} ai={aiPoints} height={280} />
          ) : (
            <Loading className="h-[280px]" />
          )}
          <ImportedNote range={range} filtered={q.filters.length > 0} />
          <RangeNote range={range} what="With filters, this" />
          {paid && <TracedLine />}
          {paid && <ProfitStrip />}
        </div>
      </section>

      <div className="grid gap-3 lg:grid-cols-2">
        <BreakdownPanel
          id="from"
          tabs={[
            { key: "channel", label: "Channels", dim: "channel", donut: true },
            { key: "source", label: "Sources", dim: "source" },
            { key: "campaign", label: "Campaigns", dim: "utm_campaign", empty: "No visits with a campaign in their link" },
            ...(isPublic ? [] : [{ key: "terms", label: "Search terms", render: () => <SearchTerms /> }]),
          ]}
        />
        <BreakdownPanel
          id="where"
          tabs={[
            { key: "map", label: "Map", dim: "country", map: true },
            { key: "country", label: "Countries", dim: "country" },
            ...(country ? [{ key: "region", label: "Regions", dim: "region" }] : []),
            { key: "city", label: "Cities", dim: "city" },
            { key: "device", label: "Devices", dim: "device", also: [{ dim: "browser", label: "Browsers" }, { dim: "os", label: "Systems" }] },
          ]}
        />
        <BreakdownPanel
          id="which"
          tabs={[
            { key: "page", label: "Pages", dim: "page" },
            { key: "entry", label: "First page", dim: "entry_page" },
            { key: "exit", label: "Last page", dim: "exit_page" },
            { key: "outbound", label: "Links out", dim: "outbound", empty: "Nobody left through a link in these dates" },
          ]}
          mark={(dim, row) => {
            const f = dim === "outbound" ? undefined : findings.find((x) => x.page === row.value);
            return f ? (
              <Link href={findingHref(f)} className="inline-flex shrink-0 items-center gap-1.5 text-[13px] text-warn hover:underline">
                <span className="h-1.5 w-1.5 rounded-full bg-warn-dot" /> Fix this
              </Link>
            ) : null;
          }}
        />
        <BreakdownPanel
          id="ai"
          tabs={[
            { key: "apps", label: "AI apps", dim: "source", ai: true, empty: "No visits from AI apps in these dates", note: isPublic ? undefined : "Google AI and AI bots show who saw your pages without visiting" },
            ...(isPublic
              ? []
              : [
                  { key: "google", label: "Google AI", render: () => <GoogleAi report={pages.data} error={pages.error} /> },
                  { key: "bots", label: "AI bots", render: () => <AiBots seen={pages.data?.bots_seen} /> },
                  { key: "blocked", label: "Blocked pages", render: () => <BlockedPages report={pages.data} error={pages.error} /> },
                ]),
          ]}
        />
      </div>
      <OverviewPeople paid={paid} onOpen={setVisitor} onGoal={(goal) => setQ({ filters: addFilter(q.filters, { dim: "goal", op: "is", values: [goal] }) })} kpi={now?.kpi?.goal} />
      <InstallsCard />
      {page && !isPublic && (
        <Link href={pageHref(page.values[0])} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
          Everything about {page.values[0]} <ArrowRight className="h-4 w-4" />
        </Link>
      )}
      <VisitorDrawer id={visitor} onClose={() => setVisitor(null)} />
      {site && <NoteDialog open={noting} onClose={() => setNoting(false)} siteId={site.id} onSaved={notes.reload} />}
    </div>
  );
}

function FixFirst({ finding, fix }: { finding: FixesResponse["findings"][number]; fix: boolean }) {
  const href = findingHref(finding);
  return (
    <section className="card flex flex-wrap items-center gap-3 px-4 py-3" aria-label="Fix this first">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warn-dot" />
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="text-sm font-medium [overflow-wrap:anywhere]">Fix this first: {finding.title}</h2>
        <p className="text-[13px] text-muted">{finding.reason}</p>
      </div>
      <div className="flex gap-2">
        <LinkButton href={href}>See why</LinkButton>
        {fix && (
          <LinkButton href={finding.draft ? href : `${href}&choose=1`} variant="money">
            <Wrench className="h-4 w-4" strokeWidth={1.75} /> {finding.draft ? "Review the fix" : "Fix this page"}
          </LinkButton>
        )}
      </div>
    </section>
  );
}

function Tiles({ now, before, aiNow, aiBefore, noAi, currency, paid, metric, setMetric, online, liveHref, about }: {
  now: Metrics;
  before?: Metrics | null;
  aiNow?: Metrics;
  aiBefore?: Metrics | null;
  /** The filters leave AI out, so its numbers are 0 for sure. */
  noAi: boolean;
  currency: string;
  paid: boolean;
  metric: ChartMetric;
  setMetric: (m: ChartMetric) => void;
  online?: number;
  liveHref?: string;
  about: boolean;
}) {
  const by = (get: (m: Metrics) => number, a?: Metrics | null, b?: Metrics | null) => (a && b ? change(get(a), get(b)) : null);
  const each = (m: Metrics) => (m.sessions ? m.revenue / m.sessions : 0);
  const count = (v: number) => num(v, v >= 100_000);
  const sum = (v: number) => money(v, currency, { compact: v >= 10_000_000 });
  const fromAi = (get: (m: Metrics) => string, none: string) => (aiNow ? get(aiNow) : noAi ? none : "…");
  const tiles: { key: ChartMetric; label: string; value: string; delta: number | null; dot?: string }[] = [
    { key: "sessions", label: "Visits", value: count(now.sessions), delta: by((m) => m.sessions, now, before), dot: "h-0.5 w-2 bg-ink" },
    ...(paid ? [{ key: "revenue" as const, label: "Money", value: sum(now.revenue), delta: by((m) => m.revenue, now, before), dot: "h-2 w-2 rounded-sm bg-action" }] : []),
    now.kpi
      ? { key: "conversions", label: now.kpi.goal, value: count(now.kpi.conversions), delta: by((m) => m.kpi?.conversions ?? 0, now, before) }
      : { key: "visitors", label: about ? "Visitors (about)" : "Visitors", value: count(now.visitors), delta: by((m) => m.visitors, now, before) },
    paid
      ? { key: "revenue_per_visit", label: "Money per visit", value: money(each(now), currency, { cents: true }), delta: by(each, now, before) }
      : { key: "pageviews", label: "Page views", value: count(now.pageviews), delta: by((m) => m.pageviews, now, before) },
    { key: "ai_sessions", label: "Visits from AI", value: fromAi((m) => count(m.sessions), "0"), delta: by((m) => m.sessions, aiNow, aiBefore) },
    paid
      ? { key: "ai_revenue", label: "Money from AI", value: fromAi((m) => sum(m.revenue), money(0, currency)), delta: by((m) => m.revenue, aiNow, aiBefore) }
      : { key: "avg_session_duration", label: "Time per visit", value: duration(now.avg_session_duration), delta: by((m) => m.avg_session_duration, now, before) },
  ];
  const look = "flex min-w-0 flex-col items-start rounded-lg px-3 py-3 text-left";
  const onlineNow = (
    <>
      <span className="flex items-center gap-1.5 text-[13px] text-muted">
        <span className="h-1.5 w-1.5 rounded-full bg-action" /> Online now
      </span>
      <span className="mt-1 text-xl font-bold tabular">{online === undefined ? "…" : num(online, false)}</span>
    </>
  );
  return (
    <div className={cx("grid grid-cols-2 gap-1 p-1 sm:grid-cols-4", paid ? "xl:grid-cols-7" : "xl:grid-cols-6")}>
      {tiles.map((t) => (
        <button key={t.key} type="button" aria-pressed={metric === t.key} onClick={() => setMetric(t.key)} className={cx(look, metric === t.key ? "bg-raised" : "hover:bg-raised")}>
          <span className="flex w-full items-center gap-1.5 text-[13px] text-muted">
            {t.dot && <span className={cx("shrink-0", t.dot)} />}
            <span className="truncate">{t.label}</span>
          </span>
          <span className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <span className="text-xl font-bold tabular">{t.value}</span>
            <Delta value={t.delta} />
          </span>
        </button>
      ))}
      {liveHref ? (
        <Link href={liveHref} className={cx(look, "hover:bg-raised")}>
          {onlineNow}
        </Link>
      ) : (
        <div className={look}>{onlineNow}</div>
      )}
    </div>
  );
}

function NoteDialog({ open, onClose, siteId, onSaved }: { open: boolean; onClose: () => void; siteId: string; onSaved: () => void }) {
  const [date, setDate] = useState(() => new Date().toLocaleDateString("en-CA"));
  const [text, setText] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/sites/${siteId}/notes`, { method: "POST", body: { date, text } });
      setText("");
      onSaved();
      onClose();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="Add a note">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="Day">
          <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Field label="What happened" help="It shows on the chart, so you can see what it changed.">
          <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Launched on Product Hunt" required autoFocus />
        </Field>
        <ErrorBox error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" loading={busy}>
            Save note
          </Button>
        </div>
      </form>
    </Modal>
  );
}
