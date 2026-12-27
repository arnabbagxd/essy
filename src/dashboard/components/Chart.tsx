import { StickyNote, Wrench } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { bucketLabel, duration, money, num, pct } from "../lib/format";
import type { Note, Point } from "../lib/types";

export type ChartMetric = "visitors" | "pageviews" | "sessions" | "bounce_rate" | "avg_session_duration" | "conversion_rate" | "revenue_per_visitor" | "conversions" | "revenue" | "revenue_per_visit" | "ai_sessions" | "ai_revenue";

export const METRIC_LABELS: Record<ChartMetric, string> = {
  visitors: "Visitors",
  pageviews: "Page views",
  sessions: "Visits",
  bounce_rate: "Bounce rate",
  avg_session_duration: "Time per visit",
  conversion_rate: "Conversion rate",
  revenue_per_visitor: "Money per visitor",
  conversions: "Sign-ups",
  revenue: "Money",
  revenue_per_visit: "Money per visit",
  ai_sessions: "Visits from AI",
  ai_revenue: "Money from AI",
};

function metricValue(p: Point, m: ChartMetric): number {
  switch (m) {
    case "conversion_rate":
      return p.visitors ? Math.min(1, p.customers / p.visitors) : 0;
    case "revenue_per_visitor":
      return p.visitors ? p.revenue / p.visitors : 0;
    case "revenue_per_visit":
      return p.sessions ? p.revenue / p.sessions : 0;
    case "ai_sessions":
    case "ai_revenue":
      return 0;
    default:
      return Number(p[m] ?? 0);
  }
}

export function formatMetric(m: ChartMetric, v: number, currency: string) {
  if (m === "bounce_rate" || m === "conversion_rate") return pct(v);
  if (m === "avg_session_duration") return duration(v);
  if (m === "revenue" || m === "ai_revenue") return money(v, currency);
  if (m === "revenue_per_visitor" || m === "revenue_per_visit") return money(v, currency, { cents: true });
  return num(v, false);
}

/** Rounds `v` up so that it splits into 4 "nice" ticks (integers when `integer` is set). */
function niceMax(v: number, integer = false) {
  if (v <= 0) return integer ? 4 : 1;
  const raw = v / 4;
  const exp = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / exp;
  let step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * exp;
  if (integer) step = Math.max(1, Math.ceil(step));
  return step * 4;
}

const COUNT_METRICS = new Set<ChartMetric>(["visitors", "pageviews", "sessions", "conversions", "ai_sessions"]);

/** Monotone cubic interpolation path (Fritsch–Carlson) for a smooth, non-overshooting line. */
function smoothPath(pts: [number, number][]) {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M${pts[0][0]},${pts[0][1]}`;
  const n = pts.length;
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1][0] - pts[i][0]);
    m.push((pts[i + 1][1] - pts[i][1]) / (dx[i] || 1));
  }
  const t: number[] = [m[0]];
  for (let i = 1; i < n - 1; i++) t.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
  t.push(m[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      t[i] = 0;
      t[i + 1] = 0;
      continue;
    }
    const a = t[i] / m[i];
    const b = t[i + 1] / m[i];
    const s = a * a + b * b;
    if (s > 9) {
      const k = 3 / Math.sqrt(s);
      t[i] = k * a * m[i];
      t[i + 1] = k * b * m[i];
    }
  }
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${pts[i][0] + h},${pts[i][1] + h * t[i]} ${pts[i + 1][0] - h},${pts[i + 1][1] - h * t[i + 1]} ${pts[i + 1][0]},${pts[i + 1][1]}`;
  }
  return d;
}

export interface ChartMarker {
  ts: number;
  text: string;
  /** "fix" for a change made with Essy, "note" for one a person wrote down. */
  kind: "fix" | "note";
  href?: string;
}

/** Follows the width of its box. */
function useWidth(initial = 800): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((entries) => setWidth(Math.max(200, entries[0].contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/** A bar with a round top that stands flat on what's below it. */
const topRounded = (x: number, y: number, w: number, h: number, r: number) => {
  const c = Math.max(0, Math.min(r, w / 2, h));
  return `M${x},${y + h} V${y + c} Q${x},${y} ${x + c},${y} H${x + w - c} Q${x + w},${y} ${x + w},${y + c} V${y + h} Z`;
};

/**
 * Visits as a line and money as bars. `ai` has the part that came from AI for each point: the green part of the bars.
 * With the metric "revenue" or "ai_revenue" there's no line, as the bars already show it.
 */
export function MainChart({
  points,
  interval,
  currency,
  metric = "visitors",
  showRevenue = true,
  notes = [],
  markers = [],
  ai,
  height = 300,
}: {
  points: Point[];
  interval: string;
  currency: string;
  metric?: ChartMetric;
  showRevenue?: boolean;
  notes?: Note[];
  markers?: ChartMarker[];
  ai?: { sessions: number; revenue: number }[];
  height?: number;
}) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);

  const small = width < 560;
  const padL = small ? 34 : 48;
  const padR = showRevenue ? (small ? 44 : 60) : 12;
  const all = useMemo(() => [...markers, ...notes.map((n) => ({ ts: n.ts, text: n.text, kind: "note" as const }))], [markers, notes]);
  const padT = all.length ? 34 : 12;
  const padB = 30;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const step = innerW / Math.max(points.length, 1);
  const x = (i: number) => padL + step * (i + 0.5);

  const line = metric !== "revenue" && metric !== "ai_revenue";
  const values = points.map((p, i) => (metric === "ai_sessions" ? (ai?.[i]?.sessions ?? 0) : line ? metricValue(p, metric) : p.sessions));
  const shown: ChartMetric = line ? metric : "sessions";
  const maxV = niceMax(Math.max(...values, 0) * 1.05, COUNT_METRICS.has(shown));
  const bars = points.map((p, i) => ({ all: Math.max(metric === "ai_revenue" ? (ai?.[i]?.revenue ?? 0) : p.revenue, 0), ai: Math.max(0, Math.min(ai?.[i]?.revenue ?? 0, Math.max(p.revenue, 0))) }));
  const maxR = niceMax(Math.max(...bars.map((b) => b.all), 0) * 1.05);
  const base = padT + innerH;
  const yV = (v: number) => base - (v / maxV) * innerH;
  const hR = (v: number) => (v / maxR) * innerH;
  const barW = Math.max(2, Math.min(step * 0.62, 28));
  const path = line ? smoothPath(values.map((v, i) => [x(i), yV(v)] as [number, number])) : "";
  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(innerW / 80))));

  const at = useMemo(() => {
    const map = new Map<number, ChartMarker[]>();
    for (const m of all) {
      const i = points.findIndex((p, k) => m.ts >= p.start && m.ts < (points[k + 1]?.start ?? Infinity));
      if (i >= 0) map.set(i, [...(map.get(i) ?? []), m]);
    }
    return map;
  }, [all, points]);

  const hp = hover !== null ? points[hover] : null;
  const side = hover !== null && x(hover) + 220 > width ? x(hover) - 212 : hover !== null ? x(hover) + 12 : 0;
  const move = (by: number) => setHover((h) => Math.max(0, Math.min(points.length - 1, (h ?? (by > 0 ? -1 : points.length)) + by)));
  const total = points.reduce((a, p) => a + p.sessions, 0);

  return (
    <div
      ref={ref}
      className="relative w-full rounded-lg select-none"
      style={{ height }}
      onMouseLeave={() => setHover(null)}
      onBlur={() => setHover(null)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          move(e.key === "ArrowRight" ? 1 : -1);
        }
      }}
      tabIndex={0}
      role="group"
      aria-label={`Chart with ${num(total, false)} visits. Use the arrow keys to read each point.`}
    >
      <svg width={width} height={height} className="overflow-visible" aria-hidden>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line x1={padL} x2={width - padR} y1={base - innerH * t} y2={base - innerH * t} className="stroke-line" />
            <text x={padL - 8} y={base - innerH * t + 4} textAnchor="end" className="fill-muted text-xs tabular">
              {small ? num(maxV * t) : formatMetric(shown, maxV * t, currency).replace(/\.0+%$/, "%")}
            </text>
            {showRevenue && (
              <text x={width - padR + 8} y={base - innerH * t + 4} className="fill-muted text-xs tabular">
                {money(maxR * t, currency, { compact: true })}
              </text>
            )}
          </g>
        ))}
        {showRevenue &&
          bars.map((b, i) => {
            const [h, g] = [hR(b.all), hR(metric === "ai_revenue" ? b.all : b.ai)];
            return (
              <g key={i} opacity={hover === null || hover === i || line ? 1 : 0.6}>
                {h > 0 && <path d={topRounded(x(i) - barW / 2, base - h, barW, h, 4)} className="fill-bar" />}
                {g > 0 && <path d={topRounded(x(i) - barW / 2, base - Math.max(g, 2), barW, Math.max(g, 2), h - g < 4 ? 4 : 0)} className="fill-action" />}
              </g>
            );
          })}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={padT} y2={base} className="stroke-ink" strokeOpacity={0.35} />}
        {path && <path d={path} fill="none" className="stroke-ink" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
        {line && hover !== null && <circle cx={x(hover)} cy={yV(values[hover])} r={4} className="fill-ink stroke-card" strokeWidth={2} />}
        {points.map((p, i) =>
          i % labelEvery === 0 ? (
            <text key={i} x={x(i)} y={height - 8} textAnchor="middle" className="fill-muted text-xs">
              {bucketLabel(p.date, interval)}
            </text>
          ) : null,
        )}
        {points.map((_, i) => (
          <rect key={i} x={padL + step * i} y={0} width={step} height={height} fill="transparent" onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)} />
        ))}
        {[...at.keys()].map((i) => (
          <line key={i} x1={x(i)} x2={x(i)} y1={26} y2={line ? Math.max(26, yV(values[i]) - 6) : padT + 8} className="stroke-muted" />
        ))}
      </svg>
      {[...at].map(([i, list]) => {
        const Icon = list.some((m) => m.kind === "fix") ? Wrench : StickyNote;
        const href = list.find((m) => m.href)?.href;
        const look = "absolute flex h-6 w-6 -translate-x-1/2 items-center justify-center rounded-full border border-line bg-card text-ink";
        const words = list.map((m) => m.text).join(", ");
        const shared = { className: look, style: { left: x(i), top: 2 }, title: words, "aria-label": words, onMouseEnter: () => setHover(i) };
        return href ? (
          <Link key={i} href={href} {...shared}>
            <Icon className="h-3 w-3" />
          </Link>
        ) : (
          <span key={i} role="img" {...shared}>
            <Icon className="h-3 w-3" />
          </span>
        );
      })}
      {hp && hover !== null && (
        <div role="status" className="pointer-events-none absolute z-10 w-[200px] rounded-lg bg-[#111112] p-3 text-[13px] text-white shadow-lg dark:border dark:border-line dark:bg-[#1f1f20]" style={{ left: Math.max(0, side), top: padT }}>
          <div className="mb-1.5">{bucketLabel(hp.date, interval, true)}</div>
          <Row label={METRIC_LABELS[shown]} value={formatMetric(shown, values[hover], currency)} />
          {shown !== "sessions" && <Row label="Visits" value={num(hp.sessions, false)} />}
          {showRevenue && <Row label="Money" value={money(hp.revenue, currency)} />}
          {ai?.[hover] && <Row label="From AI" value={`${num(ai[hover].sessions, false)} visits${showRevenue ? `, ${money(ai[hover].revenue, currency)}` : ""}`} />}
          {at.get(hover)?.map((m, k) => (
            <div key={k} className="mt-1.5 border-t border-white/15 pt-1.5">
              {m.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Row({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-0.5">
      <span className="flex items-center gap-1.5 opacity-70">
        {color && <span className={`h-2 w-2 rounded-full ${color}`} />}
        {label}
      </span>
      <span className="tabular">{value}</span>
    </div>
  );
}

export function Sparkline({ values, width = 120, height = 32, color = "var(--color-brand-500)" }: { values: number[]; width?: number; height?: number; color?: string }) {
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => [values.length > 1 ? (i / (values.length - 1)) * width : width / 2, height - 2 - (v / max) * (height - 4)] as [number, number]);
  const d = smoothPath(pts);
  return (
    <svg width={width} height={height} className="overflow-visible">
      <path d={`${d} L${width},${height} L0,${height} Z`} fill={color} opacity={0.12} />
      <path d={d} fill="none" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
    </svg>
  );
}

export function MiniBars({ values, height = 40, className = "fill-brand-500" }: { values: number[]; height?: number; className?: string }) {
  const max = Math.max(...values, 1);
  const w = 100 / Math.max(values.length, 1);
  return (
    <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="h-10 w-full">
      {values.map((v, i) => (
        <rect key={i} x={i * w + w * 0.15} width={w * 0.7} y={height - (v / max) * height} height={(v / max) * height} rx={0.6} className={className} />
      ))}
    </svg>
  );
}

export interface MrrChartPoint {
  date: string;
  start: number;
  mrr: number;
  subscribers: number;
  new: number;
  expansion: number;
  reactivation: number;
  contraction: number;
  churn: number;
}

const MOVEMENTS = [
  { key: "new", label: "New", className: "fill-money-500", dot: "bg-money-500" },
  { key: "expansion", label: "Expansion", className: "fill-money-300 dark:fill-money-400/70", dot: "bg-money-300" },
  { key: "reactivation", label: "Reactivation", className: "fill-zinc-400", dot: "bg-zinc-400" },
  { key: "contraction", label: "Contraction", className: "fill-zinc-300 dark:fill-zinc-600", dot: "bg-zinc-300" },
  { key: "churn", label: "Churn", className: "fill-red-400 dark:fill-red-500/80", dot: "bg-red-400" },
] as const;

/** MRR over time (line) above each period's MRR movements (bars: gains up, losses down). */
export function MrrChart({ points, interval, currency, height = 320 }: { points: MrrChartPoint[]; interval: string; currency: string; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((entries) => setWidth(Math.max(200, entries[0].contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);

  const padL = 56;
  const padR = 12;
  const padT = 12;
  const padB = 30;
  const gap = 18;
  const innerW = width - padL - padR;
  const lineH = Math.round((height - padT - padB - gap) * 0.62);
  const barsTop = padT + lineH + gap;
  const barsH = height - padB - barsTop;
  const n = Math.max(points.length, 1);
  const step = innerW / n;
  const x = (i: number) => padL + step * (i + 0.5);

  const maxM = niceMax(Math.max(...points.map((p) => p.mrr), 0) * 1.08);
  const yM = (v: number) => padT + lineH - (v / maxM) * lineH;
  const gains = points.map((p) => p.new + p.expansion + p.reactivation);
  const losses = points.map((p) => p.contraction + p.churn); // <= 0
  const maxMove = niceMax(Math.max(...gains, ...losses.map((v) => -v), 0) * 1.1);
  const zeroY = barsTop + barsH / 2;
  const scaleMove = (v: number) => (v / maxMove) * (barsH / 2);
  const barW = Math.max(2, Math.min(step * 0.55, 22));

  const linePts = points.map((p, i) => [x(i), yM(p.mrr)] as [number, number]);
  const line = smoothPath(linePts);
  const area = points.length ? `${line} L${x(points.length - 1)},${padT + lineH} L${x(0)},${padT + lineH} Z` : "";
  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(innerW / 80))));
  const hp = hover !== null ? points[hover] : null;
  const tooltipLeft = hover !== null ? Math.min(Math.max(x(hover) - 115, 0), width - 240) : 0;

  return (
    <div ref={ref} className="relative w-full select-none" style={{ height }} onMouseLeave={() => setHover(null)}>
      <svg width={width} height={height} className="overflow-visible">
        <defs>
          <linearGradient id="mrrFill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--color-money-500)" stopOpacity="0.25" />
            <stop offset="100%" stopColor="var(--color-money-500)" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={padL} x2={width - padR} y1={padT + lineH * (1 - t)} y2={padT + lineH * (1 - t)} className="stroke-line" strokeDasharray={t === 0 ? undefined : "3 4"} />
            <text x={padL - 8} y={padT + lineH * (1 - t) + 4} textAnchor="end" className="fill-muted text-xs tabular">
              {money(maxM * t, currency, { compact: true })}
            </text>
          </g>
        ))}
        <line x1={padL} x2={width - padR} y1={zeroY} y2={zeroY} className="stroke-zinc-300 dark:stroke-zinc-700" />
        <text x={padL - 8} y={barsTop + 8} textAnchor="end" className="fill-muted text-xs tabular">
          +{money(maxMove, currency, { compact: true })}
        </text>
        <text x={padL - 8} y={barsTop + barsH} textAnchor="end" className="fill-muted text-xs tabular">
          −{money(maxMove, currency, { compact: true })}
        </text>

        {points.map((p, i) => {
          let up = zeroY;
          let down = zeroY;
          return (
            <g key={`m${i}`} opacity={hover === null || hover === i ? 1 : 0.55}>
              {MOVEMENTS.map((m) => {
                const v = p[m.key];
                if (!v) return null;
                const h = Math.abs(scaleMove(v));
                const y = v > 0 ? (up -= h) : down;
                if (v < 0) down += h;
                return <rect key={m.key} x={x(i) - barW / 2} y={y} width={barW} height={Math.max(h, 1)} className={m.className} />;
              })}
            </g>
          );
        })}

        {points.length > 0 && (
          <>
            <path d={area} fill="url(#mrrFill)" />
            <path d={line} fill="none" stroke="var(--color-money-500)" strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />
          </>
        )}

        {points.map((p, i) =>
          i % labelEvery === 0 ? (
            <text key={`l${i}`} x={x(i)} y={height - 8} textAnchor="middle" className="fill-muted text-xs">
              {bucketLabel(p.date, interval)}
            </text>
          ) : null,
        )}

        {hover !== null && hp && (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={padT} y2={barsTop + barsH} className="stroke-zinc-300 dark:stroke-zinc-600" />
            <circle cx={x(hover)} cy={yM(hp.mrr)} r={4.5} fill="var(--color-money-500)" className="stroke-white dark:stroke-zinc-900" strokeWidth={2} />
          </g>
        )}

        {points.map((_, i) => (
          <rect key={`h${i}`} x={padL + step * i} y={padT} width={step} height={height - padT} fill="transparent" onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)} />
        ))}
      </svg>

      {hp && hover !== null && (
        <div className="card pointer-events-none absolute top-2 z-10 w-[240px] p-3 text-[13px] shadow-lg" style={{ left: tooltipLeft }}>
          <div className="mb-2 font-medium text-muted">{bucketLabel(hp.date, interval, true)}</div>
          <div className="space-y-1.5">
            <Row color="bg-money-500" label="MRR" value={money(hp.mrr, currency)} />
            <Row label="Subscribers" value={num(hp.subscribers, false)} />
            {MOVEMENTS.filter((m) => hp[m.key]).map((m) => (
              <Row key={m.key} color={m.dot} label={m.label} value={`${hp[m.key] > 0 ? "+" : "−"}${money(Math.abs(hp[m.key]), currency)}`} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export interface StackedSeries {
  key: string;
  label: string;
  /** Fill class for the bar segment, e.g. "fill-brand-500". */
  fill: string;
  /** Background class for the legend and tooltip dot, e.g. "bg-brand-500". */
  dot: string;
}

/** Bars stacked by series per time bucket (crawler hits by category). */
export function StackedBars({
  points,
  series,
  interval,
  height = 260,
}: {
  points: ({ date: string } & Record<string, number | string>)[];
  series: StackedSeries[];
  interval: string;
  height?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((entries) => setWidth(Math.max(200, entries[0].contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);

  const padL = 44;
  const padR = 12;
  const padT = 12;
  const padB = 30;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const n = Math.max(points.length, 1);
  const step = innerW / n;
  const x = (i: number) => padL + step * (i + 0.5);
  const total = (p: (typeof points)[number]) => series.reduce((sum, s) => sum + (Number(p[s.key]) || 0), 0);
  const max = niceMax(Math.max(...points.map(total), 0) * 1.08, true) || 1;
  const barW = Math.max(2, Math.min(step * 0.6, 24));
  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(innerW / 80))));
  const hp = hover !== null ? points[hover] : null;
  const tooltipLeft = hover !== null ? Math.min(Math.max(x(hover) - 100, 0), width - 200) : 0;

  return (
    <div ref={ref} className="relative w-full select-none" style={{ height }} onMouseLeave={() => setHover(null)}>
      <svg width={width} height={height} className="overflow-visible">
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={padL} x2={width - padR} y1={padT + innerH * (1 - t)} y2={padT + innerH * (1 - t)} className="stroke-line" strokeDasharray={t === 0 ? undefined : "3 4"} />
            <text x={padL - 8} y={padT + innerH * (1 - t) + 4} textAnchor="end" className="fill-muted text-xs tabular">
              {num(max * t)}
            </text>
          </g>
        ))}
        {points.map((p, i) => {
          let y = padT + innerH;
          return (
            <g key={i} opacity={hover === null || hover === i ? 1 : 0.55}>
              {series.map((s) => {
                const v = Number(p[s.key]) || 0;
                if (!v) return null;
                const h = (v / max) * innerH;
                y -= h;
                return <rect key={s.key} x={x(i) - barW / 2} y={y} width={barW} height={Math.max(h, 1)} className={s.fill} />;
              })}
            </g>
          );
        })}
        {points.map((p, i) =>
          i % labelEvery === 0 ? (
            <text key={`l${i}`} x={x(i)} y={height - 8} textAnchor="middle" className="fill-muted text-xs">
              {bucketLabel(p.date, interval)}
            </text>
          ) : null,
        )}
        {points.map((_, i) => (
          <rect key={`h${i}`} x={padL + step * i} y={padT} width={step} height={innerH} fill="transparent" onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)} />
        ))}
      </svg>
      {hp && hover !== null && (
        <div className="card pointer-events-none absolute top-2 z-10 w-[200px] p-3 text-[13px] shadow-lg" style={{ left: tooltipLeft }}>
          <div className="mb-2 font-medium text-muted">{bucketLabel(hp.date, interval, true)}</div>
          <div className="space-y-1.5">
            {series.map((s) => (
              <Row key={s.key} color={s.dot} label={s.label} value={num(Number(hp[s.key]) || 0, false)} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
