import { ArrowDownUp, Download, ExternalLink, Link2, Maximize, Search, Target } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { AiLogo } from "../ai/logos";
import { useApi, useLocalStorage } from "../lib/api";
import { useSite } from "../lib/context";
import { saveCsv } from "../lib/csv";
import { CHANNEL_COLORS, DIM_LABELS, displayValue, UNATTRIBUTED } from "../lib/dims";
import { countryName, currencyDigits, duration, money, num, pct } from "../lib/format";
import { addFilter, aiOnly, toSearch, useDashQuery } from "../lib/query";
import type { BreakdownRow } from "../lib/types";
import { DotMap } from "./DotMap";
import { Button, cx, DeviceIcon, Empty, ErrorBox, Favicon, Flag, Loading, Modal, Spinner, Tabs } from "./ui";

export interface PanelTab {
  key: string;
  label: string;
  /** What to list. Leave it out for a tab that draws itself with `render`. */
  dim?: string;
  map?: boolean;
  donut?: boolean;
  /** Close relatives of this list, one click away inside the tab. */
  also?: { dim: string; label: string }[];
  /** Only visits from AI. */
  ai?: boolean;
  /** Said when there's nothing to list. */
  empty?: string;
  /** Under the list. */
  note?: ReactNode;
  render?: () => ReactNode;
}

type Sort = "visitors" | "revenue";
type Rows = { rows: BreakdownRow[] };

/** Visits where they're counted. Pages, links and goals are counted per visitor. */
export const rowVisits = (r: BreakdownRow) => r.sessions ?? r.visitors;
const countsVisitors = (dim: string) => ["page", "goal", "outbound"].includes(dim);
const KNOWN = /chatgpt|openai|claude|perplexity|gemini|^google$/i;

export function RowIcon({ dim, row }: { dim: string; row: BreakdownRow }) {
  if (row.value === UNATTRIBUTED) return <span className="h-4 w-4 shrink-0 rounded-full border border-dashed border-muted" />;
  switch (dim) {
    case "source":
      if (row.value === "" || row.value === "Direct") return <Link2 className="h-4 w-4 shrink-0 text-muted" />;
      return KNOWN.test(row.value) ? <AiLogo name={row.value} /> : <Favicon domain={row.meta} />;
    case "referrer":
      return <Favicon domain={row.value || null} />;
    case "channel":
      return <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: CHANNEL_COLORS[row.value] ?? "var(--chart-4)" }} />;
    case "country":
      return <Flag country={row.value} />;
    case "region":
    case "city":
      return <Flag country={row.meta} />;
    case "device":
      return <DeviceIcon device={row.value} />;
    case "outbound":
      try {
        return <Favicon domain={new URL(row.value).hostname} />;
      } catch {
        return null;
      }
    case "goal":
      return <Target className="h-4 w-4 shrink-0 text-muted" />;
    default:
      return null;
  }
}

export function rowLabel(dim: string, row: BreakdownRow): string {
  if (dim === "country" && row.value && row.value !== UNATTRIBUTED) return countryName(row.value);
  if (dim === "outbound") return row.value.replace(/^https?:\/\//, "");
  return displayValue(dim, row.value);
}

const rowKey = (r: BreakdownRow) => `${r.meta ?? ""}|${r.value}`;

/** A list with two bars in one line: gray for visits, then green for money. */
export function BreakdownList({ dim, rows, currency, showRevenue, onSelect, domain, mark }: {
  dim: string;
  rows: BreakdownRow[];
  currency: string;
  showRevenue: boolean;
  sort?: Sort;
  onSelect?: (row: BreakdownRow) => void;
  domain?: string;
  /** Something to say behind a name, such as "Fix this". */
  mark?: (row: BreakdownRow) => ReactNode;
}) {
  const maxV = Math.max(1, ...rows.map(rowVisits));
  const maxR = Math.max(1, ...rows.map((r) => r.revenue));
  return (
    <ul className="space-y-1">
      {rows.map((row) => {
        const visits = (rowVisits(row) / maxV) * (showRevenue ? 61 : 100);
        const paid = showRevenue ? (Math.max(0, row.revenue) / maxR) * 38 : 0;
        const label = rowLabel(dim, row);
        const inside = (
          <>
            <span className="relative flex h-7 min-w-0 flex-1 items-center gap-2 px-2">
              <span className="absolute inset-y-0 left-0 rounded bg-bar" style={{ width: `${Math.max(visits, 0.6)}%` }} />
              {paid > 0 && <span className="absolute inset-y-0 rounded bg-money-bar" style={{ left: `calc(${Math.max(visits, 0.6)}% + 2px)`, width: `${Math.max(paid, 0.6)}%` }} />}
              <span className="relative flex min-w-0 items-center gap-2">
                <RowIcon dim={dim} row={row} />
                <span className="truncate">{label}</span>
              </span>
            </span>
            <span className="w-14 shrink-0 text-right tabular">{num(rowVisits(row), rowVisits(row) >= 100_000)}</span>
            {showRevenue && <span className={cx("w-[72px] shrink-0 text-right tabular", row.revenue > 0 ? "text-money" : "text-muted")}>{money(row.revenue, currency, { compact: true })}</span>}
          </>
        );
        const look = "flex w-full min-w-0 items-center gap-2 rounded text-left text-sm";
        return (
          <li key={rowKey(row)} className="group flex items-center gap-1">
            {onSelect && row.value !== UNATTRIBUTED ? (
              <button type="button" onClick={() => onSelect(row)} className={cx(look, "hover:bg-raised")} title={`Show only ${label}`}>
                {inside}
              </button>
            ) : (
              <div className={look}>{inside}</div>
            )}
            {mark?.(row)}
            {domain && ["page", "entry_page", "exit_page"].includes(dim) && row.value.startsWith("/") && (
              <a href={`https://${domain}${row.value}`} target="_blank" rel="noreferrer" aria-label={`Open ${row.value}`} className="hidden shrink-0 p-1 text-muted hover:text-ink sm:block sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100">
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Parts of a whole: one ring, with the total in the middle. */
export function Donut({ parts, total, label }: { parts: { key: string; value: number; color: string }[]; total: string; label: string }) {
  const sum = parts.reduce((a, p) => a + p.value, 0) || 1;
  const around = 2 * Math.PI * 60;
  const gap = parts.length > 1 ? 2 : 0;
  let at = 0;
  return (
    <div className="relative h-40 w-40 shrink-0">
      <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90" aria-hidden>
        {parts.map((p) => {
          const size = (p.value / sum) * around;
          const from = at;
          at += size;
          return size > 0 ? <circle key={p.key} cx="80" cy="80" r="60" fill="none" strokeWidth="28" stroke={p.color} strokeDasharray={`${Math.max(size - gap, 1)} ${around}`} strokeDashoffset={-from} /> : null;
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl leading-6 font-bold tabular">{total}</span>
        <span className="text-[13px] text-muted">{label}</span>
      </div>
    </div>
  );
}

function ChannelDonut({ rows, currency, showRevenue, onSelect }: { rows: BreakdownRow[]; currency: string; showRevenue: boolean; onSelect: (r: BreakdownRow) => void }) {
  const list = rows.filter((r) => rowVisits(r) > 0);
  const total = list.reduce((a, r) => a + rowVisits(r), 0);
  // Always five shades from dark to light, whichever channels there are. AI is the green one.
  let shade = 0;
  const colored = list.map((r) => ({ r, color: r.value === "AI" ? "var(--color-action)" : `var(--chart-${Math.min(++shade, 5)})` }));
  return (
    <div className="flex flex-col items-center gap-6 py-2 sm:flex-row">
      <Donut parts={colored.map((c) => ({ key: c.r.value, value: rowVisits(c.r), color: c.color }))} total={num(total, total >= 100_000)} label="visits" />
      <ul className="w-full min-w-0 flex-1 space-y-0.5">
        {colored.slice(0, 7).map(({ r, color }) => (
          <li key={r.value}>
            <button type="button" onClick={() => onSelect(r)} className="flex w-full items-start gap-2 rounded-md px-1.5 py-1 text-left text-sm hover:bg-raised">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-sm" style={{ background: color }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{rowLabel("channel", r)}</span>
                <span className="block text-xs text-muted">{pct(rowVisits(r) / (total || 1), 0)} of visits</span>
              </span>
              <span className="tabular">{num(rowVisits(r), false)}</span>
              {showRevenue && <span className={cx("w-[72px] text-right tabular", r.revenue > 0 ? "text-money" : "text-muted")}>{money(r.revenue, currency, { compact: true })}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CountryMap({ rows, currency, showRevenue, onSelect }: { rows: BreakdownRow[]; currency: string; showRevenue: boolean; onSelect: (country: string) => void }) {
  const { statsBase } = useSite();
  const [q] = useDashQuery();
  const ai = aiOnly(q);
  const fromAi = useApi<Rows>(ai ? `${statsBase}/breakdown/country?${toSearch(ai, { limit: "250" })}` : null);
  const by = useMemo(() => new Map(rows.map((r) => [r.value, r])), [rows]);
  const values = useMemo(() => new Map(rows.filter((r) => r.value && r.value !== UNATTRIBUTED).map((r) => [r.value, rowVisits(r)])), [rows]);
  const top = [...values].sort((a, b) => b[1] - a[1])[0];
  return (
    <DotMap
      values={values}
      onSelect={onSelect}
      label={top ? `Map of visits. Most came from ${countryName(top[0])}: ${num(top[1], false)}. The Countries tab lists them all.` : "Map of visits, with none in these dates"}
      card={(code) => {
        const r = by.get(code);
        if (!r) return <span className="text-muted">No visits in these dates</span>;
        const aiRow = ai ? fromAi.data?.rows.find((x) => x.value === code) : undefined;
        return (
          <>
            <Line label="Visits" value={num(rowVisits(r), false)} />
            {showRevenue && <Line label="Money" value={money(r.revenue, currency, { compact: true })} green />}
            {showRevenue && <Line label="Customers" value={num(r.customers, false)} />}
            {(!ai || fromAi.data) && <Line label="From AI" value={`${num(aiRow ? rowVisits(aiRow) : 0, false)} visits`} />}
            <div className="mt-2 text-xs text-muted">Click to see only this country</div>
          </>
        );
      }}
    />
  );
}

const Line = ({ label, value, green }: { label: string; value: string; green?: boolean }) => (
  <div className="flex justify-between gap-3 py-0.5">
    <span className="text-muted">{label}</span>
    <span className={cx("tabular", green && "text-money")}>{value}</span>
  </div>
);

/** One card with related lists in tabs. Clicking a line filters the whole page. */
export function BreakdownPanel({ id, title, tabs, extra, mark }: { id: string; title?: ReactNode; tabs: PanelTab[]; extra?: ReactNode; mark?: (dim: string, row: BreakdownRow) => ReactNode }) {
  const { statsBase, site, meta, canSeeRevenue: showRevenue } = useSite();
  const [q, setQ] = useDashQuery();
  const [tabKey, setTabKey] = useLocalStorage(`essy_tab_${id}`, tabs[0].key);
  const [savedSort, setSort] = useLocalStorage<Sort>(`essy_sort_${id}`, "visitors");
  // A sort by money saved earlier doesn't apply once money is hidden.
  const sort = showRevenue ? savedSort : "visitors";
  const [details, setDetails] = useState(false);
  const [relative, setRelative] = useState<string | null>(null);
  const opened = tabs.find((t) => t.key === tabKey) ?? tabs[0];
  const other = opened.also?.find((a) => a.dim === relative);
  const tab = other ? { ...opened, dim: other.dim, label: other.label } : opened;
  const currency = meta?.site.currency ?? site?.currency ?? "USD";
  const scope = tab.ai ? aiOnly(q) : q;
  const { data, loading, error } = useApi<Rows>(tab.dim && scope ? `${statsBase}/breakdown/${tab.dim}?${toSearch(scope, { limit: tab.map ? "250" : tab.donut ? "20" : "8", sort: tab.map ? "visitors" : sort })}` : null);
  const rows = tab.dim && scope ? (data?.rows ?? []) : [];
  const select = (row: BreakdownRow) => {
    if (!tab.dim) return;
    setQ({ filters: addFilter(q.filters, { dim: tab.dim, op: "is", values: [row.value] }) });
    // Inside one country, its regions say more than the map does.
    if (tab.dim === "country") setTabKey("region");
  };

  return (
    <section className="card flex min-w-0 flex-col p-2" aria-label={typeof title === "string" ? title : tabs.map((t) => t.label).join(", ")}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {title && <h2 className="pl-2 text-sm font-medium">{title}</h2>}
        <Tabs tabs={tabs.map((t) => ({ value: t.key, label: t.label }))} value={tab.key} onChange={setTabKey} />
        <span className="flex items-center gap-2 pr-2 text-[13px] text-muted">
          {loading && data && <Spinner className="h-3.5 w-3.5" />}
          {tab.dim &&
            (showRevenue ? (
              <button type="button" onClick={() => setSort(sort === "visitors" ? "revenue" : "visitors")} className="inline-flex items-center gap-1.5 hover:text-ink" title="Change what comes first">
                {sort === "revenue" ? "Money" : countsVisitors(tab.dim) ? "Visitors" : "Visits"}
                <ArrowDownUp className="h-3.5 w-3.5" />
              </button>
            ) : (
              <span>{countsVisitors(tab.dim) ? "Visitors" : "Visits"}</span>
            ))}
        </span>
      </div>
      {opened.also && (
        <div className="-mt-1 mb-2 flex gap-3 px-3 text-[13px]">
          {[{ dim: opened.dim!, label: opened.label }, ...opened.also].map((a) => (
            <button key={a.dim} type="button" aria-pressed={tab.dim === a.dim} onClick={() => setRelative(a.dim)} className={cx("hover:text-ink", tab.dim === a.dim ? "text-ink underline decoration-line underline-offset-4" : "text-muted")}>
              {a.label}
            </button>
          ))}
        </div>
      )}
      <div className="min-h-[248px] flex-1 px-1">
        {!tab.dim ? (
          tab.render?.()
        ) : error ? (
          <ErrorBox error={error} />
        ) : !data && scope ? (
          <Loading />
        ) : tab.map ? (
          <CountryMap rows={rows} currency={currency} showRevenue={showRevenue} onSelect={(value) => select({ value } as BreakdownRow)} />
        ) : !rows.length ? (
          <Empty title={tab.empty ?? "Nothing in these dates"} />
        ) : tab.donut ? (
          <ChannelDonut rows={rows} currency={currency} showRevenue={showRevenue} onSelect={select} />
        ) : (
          <BreakdownList dim={tab.dim} rows={rows} currency={currency} showRevenue={showRevenue} onSelect={select} domain={meta?.site.domain} mark={mark && ((r) => mark(tab.dim!, r))} />
        )}
        {tab.note && <p className="mt-3 px-2 text-[13px] text-muted">{tab.note}</p>}
      </div>
      {tab.dim && rows.length > 0 && (
        <div className="relative flex items-center justify-center pt-1">
          <button type="button" onClick={() => setDetails(true)} className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-[13px] text-muted hover:bg-raised hover:text-ink">
            <Maximize className="h-3.5 w-3.5" /> Details
          </button>
          {tab.map && <span className="absolute right-2 hidden text-xs text-muted sm:block">Stronger dots mean more visits</span>}
        </div>
      )}
      {extra}
      {details && tab.dim && <DetailsModal tab={tab} dim={tab.dim} onClose={() => setDetails(false)} onSelect={select} />}
    </section>
  );
}

interface Column {
  key: keyof BreakdownRow;
  label: string;
  show: (r: BreakdownRow) => string;
  /** For the CSV file: a plain number. */
  raw: (r: BreakdownRow) => number;
  green?: boolean;
}

function DetailsModal({ tab, dim, onClose, onSelect }: { tab: PanelTab; dim: string; onClose: () => void; onSelect: (r: BreakdownRow) => void }) {
  const { statsBase, meta, site, canSeeRevenue: showRevenue } = useSite();
  const [q] = useDashQuery();
  const scope = tab.ai ? (aiOnly(q) ?? q) : q;
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<keyof BreakdownRow>("visitors");
  const { data, error } = useApi<Rows>(`${statsBase}/breakdown/${dim}?${toSearch(scope, { limit: "500", sort: "visitors" })}`);
  const currency = meta?.site.currency ?? site?.currency ?? "USD";
  const what = DIM_LABELS[dim] ?? tab.label;
  const perVisitor = countsVisitors(dim);
  const rows = useMemo(() => {
    const list = (data?.rows ?? []).filter((r) => rowLabel(dim, r).toLowerCase().includes(search.trim().toLowerCase()));
    const value = (r: BreakdownRow) => (sort === "visitors" ? rowVisits(r) : Number(r[sort] ?? 0));
    return [...list].sort((a, b) => value(b) - value(a));
  }, [data, search, sort, dim]);
  const amount = (minor: number) => minor / 10 ** currencyDigits(currency);
  const cols: Column[] = [
    { key: "visitors", label: perVisitor ? "Visitors" : "Visits", show: (r) => num(rowVisits(r), false), raw: rowVisits },
    ...(dim === "goal" ? [{ key: "completions" as const, label: "Times reached", show: (r: BreakdownRow) => num(r.completions ?? 0, false), raw: (r: BreakdownRow) => r.completions ?? 0 }] : []),
    ...(dim === "page" ? [{ key: "pageviews" as const, label: "Page views", show: (r: BreakdownRow) => num(r.pageviews ?? 0, false), raw: (r: BreakdownRow) => r.pageviews ?? 0 }] : []),
    ...(!perVisitor ? [{ key: "avg_session_duration" as const, label: "Time per visit", show: (r: BreakdownRow) => duration(r.avg_session_duration ?? 0), raw: (r: BreakdownRow) => Math.round(r.avg_session_duration ?? 0) }] : []),
    ...(showRevenue
      ? [
          { key: "customers" as const, label: "Customers", show: (r: BreakdownRow) => num(r.customers, false), raw: (r: BreakdownRow) => r.customers },
          { key: "revenue" as const, label: "Money", show: (r: BreakdownRow) => money(r.revenue, currency), raw: (r: BreakdownRow) => amount(r.revenue), green: true },
          { key: "revenue_per_visitor" as const, label: "Per visitor", show: (r: BreakdownRow) => money(r.revenue_per_visitor, currency, { cents: true }), raw: (r: BreakdownRow) => amount(r.revenue_per_visitor) },
        ]
      : []),
  ];
  const pick = (r: BreakdownRow) => {
    if (r.value === UNATTRIBUTED) return;
    onSelect(r);
    onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={tab.label}
      wide
      flush
      head={
        <Button
          disabled={!rows.length}
          onClick={() => saveCsv(`${meta?.site.domain ?? "essy"} ${tab.label}`, [[what, ...cols.map((c) => (c.key === "avg_session_duration" ? "Seconds per visit" : c.green || c.key === "revenue_per_visitor" ? `${c.label} (${currency})` : c.label))], ...rows.map((r) => [rowLabel(dim, r), ...cols.map((c) => c.raw(r))])])}
        >
          <Download className="h-4 w-4" /> Save as CSV
        </Button>
      }
    >
      <div className="relative mx-5 mb-3 sm:mx-6">
        <Search className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-muted" />
        <input className="input pl-8" aria-label={`Find a ${what.toLowerCase()}`} placeholder={`Find a ${what.toLowerCase()}`} value={search} onChange={(e) => setSearch(e.target.value)} autoFocus />
      </div>
      {error ? (
        <div className="px-6 pb-4">
          <ErrorBox error={error} />
        </div>
      ) : !data ? (
        <Loading />
      ) : !rows.length ? (
        <Empty title={search ? "Nothing with that name" : "Nothing in these dates"} />
      ) : (
        <div className="scrollbar-thin max-h-[56vh] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-raised text-[13px] text-muted">
              <tr>
                <th scope="col" className="py-2.5 pr-3 pl-5 text-left font-normal sm:pl-6">
                  {what}
                </th>
                {cols.map((c, i) => (
                  <th key={c.key} scope="col" aria-sort={sort === c.key ? "descending" : undefined} className={cx("px-3 py-2.5 text-right font-normal whitespace-nowrap last:pr-5 sm:last:pr-6", i > 0 && !c.green && "hidden sm:table-cell")}>
                    <button type="button" className={cx("hover:text-ink", sort === c.key && "text-ink")} onClick={() => setSort(c.key)}>
                      {c.label}
                      {sort === c.key ? " ↓" : ""}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={rowKey(r)} className="border-t border-line first:border-0 hover:bg-raised">
                  <td className="w-full max-w-0 py-1 pr-3 pl-5 sm:pl-6">
                    <button type="button" disabled={r.value === UNATTRIBUTED} onClick={() => pick(r)} className="flex h-8 w-full items-center gap-2 text-left">
                      <RowIcon dim={dim} row={r} />
                      <span className="truncate">{rowLabel(dim, r)}</span>
                    </button>
                  </td>
                  {cols.map((c, i) => (
                    <td key={c.key} className={cx("px-3 text-right tabular whitespace-nowrap last:pr-5 sm:last:pr-6", c.green && "text-money", i > 0 && !c.green && "hidden sm:table-cell")}>
                      {c.show(r)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="border-t border-line px-5 pt-3 text-[13px] text-muted sm:px-6">Click a {what.toLowerCase()} to filter the whole page</p>
    </Modal>
  );
}
