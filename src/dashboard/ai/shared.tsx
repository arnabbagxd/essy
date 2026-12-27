import { ChevronRight, CircleHelp } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";
import { Link, useLocation, useSearch } from "wouter";
import type { Finding, FixRow, fixResult } from "../../server/services/fixes";
import type { PageCheck } from "../../server/services/page-checks";
import type { PageSignals } from "../../server/services/page-signals";
import type { Plan } from "../../server/services/pro";
import { cx } from "../components/ui";
import { api } from "../lib/api";
import { useSite } from "../lib/context";
import { num } from "../lib/format";

export type { Finding, PageCheck, PageSignals, Plan };
export type FixResult = NonNullable<Awaited<ReturnType<typeof fixResult>>>;
export type SavedFix = FixRow & { result?: FixResult | null };
export type OpenFinding = Finding & { draft?: string | null };

export interface GoogleState {
  connected: boolean;
  ready: boolean;
  oldest: string | null;
  newest: string | null;
  last_error: string | null;
}
export interface FixesResponse {
  findings: OpenFinding[];
  checked: number;
  checked_at: number | null;
  has_goals: boolean;
  waiting: SavedFix[];
  past: SavedFix[];
  publisher: { type: "wordpress" | "github"; label: string } | null;
  plan: Plan | null;
  pro_open: boolean;
}

export const RESULT_DAYS = 28;
const DAY = 86_400_000;

export const useBase = () => `/api/sites/${useSite().site?.id ?? ""}`;
/** `api` has no PUT in its list of methods; the server uses it to replace a whole setting. */
export const put = <T,>(path: string, body: unknown) => api<T>(path, { method: "PUT" as "PATCH", body });

export const day = (ts: number) => new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
export const resultDay = (doneAt: number) => day(doneAt + RESULT_DAYS * DAY);
export const plural = (n: number, one: string, many = `${one}s`) => `${num(n, false)} ${n === 1 ? one : many}`;
export const findingHref = (f: OpenFinding) => (f.draft ? `/fixes/${f.draft}` : `/fixes/open?finding=${encodeURIComponent(f.id)}`);
export const pageHref = (path: string) => `/pages/detail?path=${encodeURIComponent(path)}`;

/** Runs one action at a time, and keeps what went wrong for the screen to show. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const run = async (name: string, fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(name);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  };
  return { busy, error, run, clear: () => setError(null) };
}

/** One value in the address, so a view can be linked to and the back button works. */
export function useParam(name: string, fallback: string): [string, (v: string) => void] {
  const search = useSearch();
  const [location, navigate] = useLocation();
  const set = (v: string) => {
    const p = new URLSearchParams(search);
    if (v === fallback) p.delete(name);
    else p.set(name, v);
    const s = p.toString();
    navigate(location + (s ? `?${s}` : ""));
  };
  return [new URLSearchParams(search).get(name) ?? fallback, set];
}

export function Heading({ title, sub, crumbs, actions }: { title: ReactNode; sub?: ReactNode; crumbs?: { label: string; to?: string }[]; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        {crumbs && (
          <nav className="mb-2 flex min-w-0 items-center gap-1 text-[13px] text-muted" aria-label="Where you are">
            {crumbs.map((c, i) => (
              <Fragment key={i}>
                {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
                {c.to ? (
                  <Link href={c.to} className="shrink-0 hover:text-ink">
                    {c.label}
                  </Link>
                ) : (
                  <span className="truncate text-ink">{c.label}</span>
                )}
              </Fragment>
            ))}
          </nav>
        )}
        <h1 className="text-2xl leading-8 font-bold text-balance [overflow-wrap:anywhere]">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function LineTabs<T extends string>({ tabs, value, onChange }: { tabs: { value: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="scrollbar-thin flex gap-5 overflow-x-auto border-b border-line" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={cx("-mb-px h-9 shrink-0 border-b-2 text-sm whitespace-nowrap transition-colors", value === t.value ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink")}
        >
          {t.label}
          {!!t.count && <span className="ml-1.5 text-muted tabular">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function LinkButton({ href, variant = "secondary", children, className }: { href: string; variant?: "secondary" | "money" | "primary"; children: ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      className={cx(
        "inline-flex h-9 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors",
        variant === "money" ? "bg-action text-black hover:bg-action-hover" : variant === "primary" ? "bg-ink text-on-ink hover:opacity-85" : "border border-line bg-card text-ink hover:bg-raised",
        className,
      )}
    >
      {children}
    </Link>
  );
}

export function Pill({ children, dot }: { children: ReactNode; dot?: "warn" | "good" }) {
  return (
    <span className={cx("inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border border-line px-2 text-xs", dot === "warn" && "text-warn")}>
      {dot && <span className={cx("h-1.5 w-1.5 rounded-full", dot === "warn" ? "bg-warn-dot" : "bg-action")} />}
      {children}
    </span>
  );
}

export function Note({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 rounded-xl bg-raised px-4 py-3">
      <CircleHelp className="mt-0.5 h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} />
      <div className="text-[13px] leading-5">
        {title && <div className="text-ink">{title}</div>}
        <div className="text-muted">{children}</div>
      </div>
    </div>
  );
}

/** Said instead of a 0 when Essy has no way to know. */
export function NotConnected({ to = "/settings/connections", canConnect = true }: { to?: string; canConnect?: boolean }) {
  return canConnect ? (
    <Link href={to} className="text-muted underline decoration-line underline-offset-4 hover:text-ink">
      Not connected
    </Link>
  ) : (
    <span className="text-muted">Not connected</span>
  );
}

/** Clicks for every 1,000 views in Google's AI answers: both numbers come from Google, so they can be divided. */
export function clickRates(rows: PageSignals[], page: string) {
  const own = rows.find((r) => r.page === page);
  if (!own?.google_ai_views) return null;
  const others = rows.filter((r) => r.page !== page);
  const views = others.reduce((a, r) => a + (r.google_ai_views ?? 0), 0);
  if (!views) return null;
  const clicks = others.reduce((a, r) => a + (r.google_ai_clicks ?? 0), 0);
  return {
    views: own.google_ai_views,
    clicks: own.google_ai_clicks ?? 0,
    own: ((own.google_ai_clicks ?? 0) / own.google_ai_views) * 1000,
    others: (clicks / views) * 1000,
    expected: Math.round((clicks / views) * own.google_ai_views),
  };
}

const rate = (v: number) => (v > 0 && v < 10 ? v.toFixed(1).replace(/\.0$/, "") : num(v, false));

export function RateBars({ rates }: { rates: NonNullable<ReturnType<typeof clickRates>> }) {
  const max = Math.max(rates.own, rates.others) || 1;
  const behind = rates.own < rates.others / 2;
  return (
    <div>
      <div className="text-xs text-muted">Clicks for every 1,000 Google AI views</div>
      {[
        { label: "This page", value: rates.own, bar: behind ? "bg-warn-dot" : "bg-action" },
        { label: "Your other pages", value: rates.others, bar: "bg-ink" },
      ].map((r) => (
        <div key={r.label} className="mt-3">
          <div className="flex justify-between text-[13px]">
            <span>{r.label}</span>
            <span className="tabular">{rate(r.value)}</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-bar">
            <div className={cx("h-full rounded-full", r.bar)} style={{ width: `${Math.max(1, (r.value / max) * 80)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function Steps({ steps }: { steps: string[] }) {
  return (
    <ol className="space-y-3">
      {steps.map((s, i) => (
        <li key={i} className="flex gap-3 text-sm leading-6">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-raised text-xs tabular">{i + 1}</span>
          <span className="[overflow-wrap:anywhere]">{s}</span>
        </li>
      ))}
    </ol>
  );
}

export const stepsText = (f: Pick<Finding, "title" | "reason" | "steps" | "check">) =>
  [f.title, f.reason, "", ...f.steps.map((s, i) => `${i + 1}. ${s}`), "", f.check].join("\n");

/** The status line of a page in lists: the first fix, a result on its way, or nothing. */
export function todo(p: PageSignals, findings: OpenFinding[], waiting: SavedFix[]) {
  const finding = findings.find((f) => f.page === p.page);
  if (finding) return { kind: "fix" as const, finding, text: finding.title };
  const wait = waiting.find((w) => w.page === p.page && w.done_at);
  if (wait?.status === "in_review") return { kind: "wait" as const, text: "Waiting to be merged" };
  if (wait) return { kind: "wait" as const, text: `Result on ${resultDay(wait.done_at!)}` };
  if (p.ai_visits < 30 && (p.google_ai_views ?? 0) < 300) return { kind: "early" as const, text: "Too early to tell" };
  return { kind: "none" as const, text: "Nothing to fix" };
}
