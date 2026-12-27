import { useCallback, useMemo } from "react";
import { useLocation, useSearch } from "wouter";
import type { Filter } from "./types";

export interface DashQuery {
  period: string;
  from?: string;
  to?: string;
  interval?: string;
  filters: Filter[];
}

export function parseQuery(search: string): DashQuery {
  const p = new URLSearchParams(search);
  let filters: Filter[] = [];
  try {
    const raw = p.get("filters");
    if (raw) filters = JSON.parse(raw);
  } catch {
    filters = [];
  }
  return {
    period: p.get("period") || (p.get("from") && p.get("to") ? "custom" : "30d"),
    from: p.get("from") || undefined,
    to: p.get("to") || undefined,
    interval: p.get("interval") || undefined,
    filters: Array.isArray(filters) ? filters.filter(isFilter) : [],
  };
}

// Filters come from shareable URLs: keep only well-formed entries so a bad link can't crash the page.
function isFilter(f: unknown): f is Filter {
  const x = f as Filter;
  return (
    !!x &&
    typeof x.dim === "string" &&
    ["is", "is_not", "contains", "not_contains"].includes(x.op) &&
    Array.isArray(x.values) &&
    x.values.every((v) => typeof v === "string")
  );
}

export function toSearch(q: DashQuery, extra: Record<string, string | undefined> = {}): string {
  const p = new URLSearchParams();
  if (q.period === "custom" && q.from && q.to) {
    p.set("from", q.from);
    p.set("to", q.to);
  } else {
    p.set("period", q.period);
  }
  if (q.interval) p.set("interval", q.interval);
  if (q.filters.length) p.set("filters", JSON.stringify(q.filters));
  for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== "") p.set(k, v);
  return p.toString();
}

const OWN = ["period", "from", "to", "interval", "filters"];

/** Dashboard date range + filters, stored in the URL so views are shareable. */
export function useDashQuery(): [DashQuery, (patch: Partial<DashQuery>) => void] {
  const search = useSearch();
  const [location, navigate] = useLocation();
  const q = useMemo(() => parseQuery(search), [search]);
  const update = useCallback(
    (patch: Partial<DashQuery>) => {
      const next = { ...q, ...patch };
      if (patch.period && patch.period !== "custom") {
        next.from = undefined;
        next.to = undefined;
      }
      if (patch.period || patch.from) next.interval = patch.interval;
      // What a page asks for besides the period and filters stays, such as one visitor's recordings.
      const own = Object.fromEntries([...new URLSearchParams(search)].filter(([k]) => !OWN.includes(k)));
      navigate(`${location}?${toSearch(next, own)}`, { replace: true });
    },
    [q, search, location, navigate],
  );
  return [q, update];
}

export function addFilter(filters: Filter[], f: Filter): Filter[] {
  const others = filters.filter((x) => x.dim !== f.dim);
  return [...others, f];
}

export const PERIODS: { value: string; label: string; short: string }[] = [
  { value: "today", label: "Today", short: "Today" },
  { value: "yesterday", label: "Yesterday", short: "Yesterday" },
  { value: "24h", label: "Last 24 hours", short: "24h" },
  { value: "7d", label: "Last 7 days", short: "7D" },
  { value: "30d", label: "Last 30 days", short: "30D" },
  { value: "90d", label: "Last 90 days", short: "90D" },
  { value: "wtd", label: "Week to date", short: "WTD" },
  { value: "mtd", label: "Month to date", short: "MTD" },
  { value: "ytd", label: "Year to date", short: "YTD" },
  { value: "12m", label: "Last 12 months", short: "12M" },
  { value: "all", label: "All time", short: "All" },
];

/** Another setting kept in the address, next to the dates and filters. */
export function useParam(name: string): [string | undefined, (v: string | undefined) => void] {
  const search = useSearch();
  const [location, navigate] = useLocation();
  const set = useCallback(
    (v: string | undefined) => {
      const p = new URLSearchParams(search);
      if (v) p.set(name, v);
      else p.delete(name);
      const next = p.toString();
      navigate(next ? `${location}?${next}` : location, { replace: true });
    },
    [name, search, location, navigate],
  );
  return [new URLSearchParams(search).get(name) || undefined, set];
}

const DAY = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The same number of days, one step back or forward. Null when that's still to come. */
export function shiftRange(range: { fromDate: string; toDate: string }, by: 1 | -1, today = isoDay(Date.now())): { from: string; to: string } | null {
  const [a, b] = [Date.parse(range.fromDate), Date.parse(range.toDate)];
  const days = Math.max(1, Math.round((b - a) / DAY) + 1);
  const from = isoDay(a + by * days * DAY);
  const to = isoDay(b + by * days * DAY);
  if (from > today) return null;
  return { from, to: to > today ? today : to };
}

export type Compare = "last" | "year" | "none";
/** The query for the same days a year earlier. */
export function yearEarlier(q: DashQuery, range: { fromDate: string; toDate: string }): DashQuery {
  const back = (d: string) => isoDay(Date.parse(d) - 364 * DAY);
  return { ...q, period: "custom", from: back(range.fromDate), to: back(range.toDate) };
}

/** The same report for visits from AI only, or null when the filters already leave them out. */
export function aiOnly(q: DashQuery): DashQuery | null {
  const channel = q.filters.find((f) => f.dim === "channel");
  if (!channel) return { ...q, filters: [...q.filters, { dim: "channel", op: "is", values: ["AI"] }] };
  const has = channel.values.some((v) => (channel.op.endsWith("contains") ? "ai".includes(v.toLowerCase()) : v === "AI"));
  const keeps = channel.op.startsWith("not") || channel.op === "is_not" ? !has : has;
  return keeps ? { ...q, filters: addFilter(q.filters, { dim: "channel", op: "is", values: ["AI"] }) } : null;
}
