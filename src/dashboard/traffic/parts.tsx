import { ChevronLeft, ChevronRight, Info } from "lucide-react";
import type { ReactNode } from "react";
import { RowIcon, rowLabel } from "../components/Breakdown";
import { FilterBar, PeriodPicker } from "../components/Filters";
import { InBar } from "../components/Shell";
import { Button, Card, cx, Delta, ErrorBox, Loading } from "../components/ui";
import { useApi, type ApiState } from "../lib/api";
import { useSite } from "../lib/context";
import { UNATTRIBUTED } from "../lib/dims";
import { bucketLabel, num } from "../lib/format";
import { addFilter, toSearch, type DashQuery } from "../lib/query";
import type { BreakdownRow, RangeInfo } from "../lib/types";
import { visitsOf } from "./lib";

const day = (d: string) => bucketLabel(d, "day", true).replace(/^\w+, /, "");
export function dates(range?: Partial<Pick<RangeInfo, "fromDate" | "toDate">>) {
  if (!range?.fromDate || !range.toDate) return "";
  return range.fromDate === range.toDate ? day(range.fromDate) : `${day(range.fromDate)} to ${day(range.toDate)}`;
}

/** The dates and buttons of a screen, in the top bar. */
export function Controls({ range, children, period = true }: { range?: RangeInfo; children?: ReactNode; period?: boolean }) {
  const { meta } = useSite();
  return (
    <InBar>
      <div className="flex max-w-full flex-wrap items-center gap-2">
        {children}
        {period && <PeriodPicker range={range} storageKey={meta?.site.id ?? "site"} />}
      </div>
    </InBar>
  );
}

/** The answer of the screen in one sentence, and what it covers. */
export function Head({ title, sub, filters, right }: { title: ReactNode; sub?: ReactNode; filters?: boolean; right?: ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl leading-8 font-bold tracking-tight text-balance break-words sm:text-[28px] sm:leading-9">{title}</h1>
          {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
        </div>
        {right}
      </div>
      {filters && <FilterBar />}
    </div>
  );
}

/** What was asked for: a spinner, what went wrong with a way to try again, or the answer. Dimmed while a new one loads. */
export function Loaded<T>({ of, children }: { of: Pick<ApiState<T>, "data" | "error" | "loading" | "reload">; children: (data: T) => ReactNode }) {
  if (of.error) {
    return (
      <div className="space-y-3">
        <ErrorBox error={of.error} />
        <Button size="sm" loading={of.loading} onClick={of.reload}>
          Try again
        </Button>
      </div>
    );
  }
  if (!of.data) return of.loading ? <Loading /> : null;
  return (
    <div aria-busy={of.loading} className={cx("transition-opacity", of.loading && "opacity-60")}>
      {children(of.data)}
    </div>
  );
}

export function Panel({ title, sub, right, children, className }: { title?: ReactNode; sub?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={cx("min-w-0 p-4 sm:p-5", className)}>
      {(title || right) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base">{title}</h2>
            {sub && <p className="text-sm text-muted">{sub}</p>}
          </div>
          {right}
        </div>
      )}
      {children}
    </Card>
  );
}

export interface StatItem {
  label: string;
  value: ReactNode;
  change?: number | null;
  /** Less is better. */
  invert?: boolean;
  sub?: ReactNode;
  green?: boolean;
}
const COLS: Record<number, string> = { 1: "", 2: "", 3: "sm:grid-cols-3", 4: "md:grid-cols-4", 5: "md:grid-cols-3 xl:grid-cols-5", 6: "md:grid-cols-3 xl:grid-cols-6" };
export function StatStrip({ items }: { items: StatItem[] }) {
  return (
    // The lines between are the gaps, so they're right in any number of columns.
    <dl className={cx("grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line", COLS[items.length])}>
      {items.map((s) => (
        <div key={s.label} className="min-w-0 bg-card p-4 last:odd:col-span-2 md:last:odd:col-span-1">
          <dt className="truncate text-sm text-muted">{s.label}</dt>
          <dd className="mt-1">
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className={cx("text-xl font-bold tabular", s.green && "text-money")}>{s.value}</span>
              {s.change !== undefined && <Delta value={s.change} invert={s.invert} />}
            </span>
            {s.sub && <span className="mt-0.5 block text-xs text-muted">{s.sub}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A name, a bar as long as its part, and the number. */
export function BarRow({ label, value, part, green, warn, onClick, pressed }: { label: ReactNode; value: ReactNode; part: number; green?: boolean; warn?: boolean; onClick?: () => void; pressed?: boolean }) {
  const inside = (
    <>
      <span className={cx("absolute inset-y-0 left-0 rounded-lg", green ? "bg-money-bar" : warn ? "bg-warn-dot/25" : "bg-bar")} style={{ width: `${Math.min(100, Math.max(part * 100, 0.5))}%` }} />
      <span className="relative min-w-0 flex-1 truncate">{label}</span>
      <span className="relative shrink-0 tabular">{value}</span>
    </>
  );
  const look = cx("relative flex h-9 w-full items-center gap-3 rounded-lg px-3 text-left text-sm", pressed && "ring-1 ring-ink");
  return onClick ? (
    <button type="button" onClick={onClick} aria-pressed={pressed} className={cx(look, "hover:ring-1 hover:ring-line")}>
      {inside}
    </button>
  ) : (
    <div className={look}>{inside}</div>
  );
}

/** One bar cut into parts, with green for AI and money. */
export function StackBar({ label, parts, format }: { label: string; parts: { name: string; value: number; color: string }[]; format: (v: number) => string }) {
  const total = parts.reduce((n, p) => n + Math.max(0, p.value), 0);
  return (
    <div className="grid grid-cols-[4rem_1fr] items-center gap-3 text-sm">
      <span className="text-muted">{label}</span>
      <div className="flex h-8 gap-0.5 overflow-hidden rounded-lg bg-bar" role="img" aria-label={`${label}: ${parts.filter((p) => p.value > 0).map((p) => `${p.name} ${format(p.value)}`).join(", ") || "none"}`}>
        {total > 0 && parts.map((p) => p.value > 0 && <span key={p.name} title={`${p.name}: ${format(p.value)}`} className={p.color} style={{ width: `${(p.value / total) * 100}%` }} />)}
      </div>
    </div>
  );
}

// relative: words only for screen readers would otherwise stick out of the box and widen the page.
export function Table({ head, children, caption }: { head: ReactNode; children: ReactNode; caption: string }) {
  return (
    <div className="scrollbar-thin relative -mx-1 overflow-x-auto px-1">
      <table className="w-full text-sm [&_td+td]:pl-4 [&_th+th]:pl-4">
        <caption className="sr-only">{caption}</caption>
        <thead className="text-left whitespace-nowrap text-muted">
          <tr>{head}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export const Th = ({ children, right, className, title }: { children?: ReactNode; right?: boolean; className?: string; title?: string }) => (
  <th scope="col" title={title} className={cx("pb-2 font-medium", right && "text-right", className)}>
    {children}
  </th>
);
export const Td = ({ children, right, className, title }: { children?: ReactNode; right?: boolean; className?: string; title?: string }) => (
  <td title={title} className={cx("py-2.5", right && "text-right whitespace-nowrap tabular", className)}>
    {children}
  </td>
);
export const Tr = ({ children, className }: { children: ReactNode; className?: string }) => <tr className={cx("border-t border-line", className)}>{children}</tr>;
/** Columns that only fit on wider screens. */
export const WIDE = "hidden md:table-cell";

export function Pager({ page, more, onPage }: { page: number; more: boolean; onPage: (page: number) => void }) {
  if (!page && !more) return null;
  return (
    <div className="mt-4 flex justify-between">
      <Button size="sm" disabled={!page} onClick={() => onPage(page - 1)}>
        <ChevronLeft className="h-4 w-4" /> Newer
      </Button>
      <Button size="sm" disabled={!more} onClick={() => onPage(page + 1)}>
        Older <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-sm text-muted">
      <Info className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

export function SourceName({ row, dim = "source" }: { row: Pick<BreakdownRow, "value" | "meta">; dim?: string }) {
  const r = row as BreakdownRow;
  const direct = dim === "source" && r.value === "";
  return (
    <span className="flex min-w-0 items-center gap-2">
      {dim !== "channel" && <RowIcon dim={dim} row={r} />}
      <span className="truncate">{r.value === UNATTRIBUTED ? "Unknown" : direct ? "Direct" : rowLabel(dim, r)}</span>
    </span>
  );
}

/** Visits that reached the website's main goal, by the values of a dimension. Null when no main goal is chosen. */
export function useGoalVisits(dim: string, q: DashQuery): { goal: string; of: (value: string) => number } | null {
  const { statsBase, meta } = useSite();
  const goal = meta?.site.kpiGoal ?? null;
  // Another goal is already filtered on: these visits would then be a mix of both.
  const usable = goal && !q.filters.some((f) => f.dim === "goal");
  const { data } = useApi<{ rows: BreakdownRow[] }>(usable ? `${statsBase}/breakdown/${dim}?${toSearch({ ...q, filters: addFilter(q.filters, { dim: "goal", op: "is", values: [goal] }) }, { limit: "200" })}` : null);
  if (!usable || !data) return null;
  const visits = new Map(data.rows.map((r) => [r.value, visitsOf(r)]));
  return { goal, of: (value) => visits.get(value) ?? 0 };
}

/** A column for each day (or hour, week, month). */
export function Columns({ points, interval, what }: { points: { date: string; value: number }[]; interval: string; what: string }) {
  const max = Math.max(1, ...points.map((p) => p.value));
  const middle = points[Math.floor(points.length / 2)];
  return (
    <div>
      <div className="flex h-40 items-end gap-px sm:gap-0.5" aria-hidden>
        {points.map((p) => (
          <span key={p.date} title={`${bucketLabel(p.date, interval, true)}: ${num(p.value, false)} ${what}`} className="flex h-full min-w-0 flex-1 items-end hover:bg-raised">
            <span className="w-full rounded-t-sm bg-ink" style={{ height: `${(p.value / max) * 100}%`, minHeight: p.value ? 2 : 0 }} />
          </span>
        ))}
      </div>
      {points.length > 0 && (
        <div className="mt-2 flex justify-between border-t border-line pt-2 text-xs text-muted" aria-hidden>
          <span>{bucketLabel(points[0].date, interval)}</span>
          {points.length > 4 && <span>{bucketLabel(middle.date, interval)}</span>}
          {points.length > 1 && <span>{bucketLabel(points[points.length - 1].date, interval)}</span>}
        </div>
      )}
      <table className="sr-only">
        <caption>{what}</caption>
        <tbody>
          {points.map((p) => (
            <tr key={p.date}>
              <th scope="row">{bucketLabel(p.date, interval, true)}</th>
              <td>{p.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
