import { UNATTRIBUTED } from "../lib/dims";
import type { BreakdownRow } from "../lib/types";

export const visitsOf = (r: Pick<BreakdownRow, "sessions" | "visitors">) => r.sessions ?? r.visitors;

/** A part of a whole in words: never "0%" when there is something, or "100%" when something is missing. */
export function share(part: number, whole: number): string {
  if (whole <= 0 || part <= 0) return "0%";
  const p = (part / whole) * 100;
  if (p < 1) return "less than 1%";
  if (p > 99 && part < whole) return "more than 99%";
  return `${Math.round(p)}%`;
}

export interface SourceTotals {
  visits: number;
  money: number;
  aiVisits: number;
  aiMoney: number;
}

export function sourceTotals(channels: BreakdownRow[]): SourceTotals {
  const t = { visits: 0, money: 0, aiVisits: 0, aiMoney: 0 };
  for (const r of channels) {
    t.visits += visitsOf(r);
    t.money += r.revenue ?? 0;
    if (r.value === "AI") {
      t.aiVisits += visitsOf(r);
      t.aiMoney += r.revenue ?? 0;
    }
  }
  return t;
}

/** All sources without the part that came through AI apps, which has a group of its own. Keeps "no source" apart. */
export function withoutAi(all: BreakdownRow[], ai: BreakdownRow[]): { rows: BreakdownRow[]; unknown?: BreakdownRow } {
  const key = (r: BreakdownRow) => r.value;
  const inAi = new Map(ai.filter((r) => r.value !== UNATTRIBUTED).map((r) => [key(r), r]));
  const rows: BreakdownRow[] = [];
  let unknown: BreakdownRow | undefined;
  for (const r of all) {
    if (r.value === UNATTRIBUTED) {
      unknown = r;
      continue;
    }
    const a = inAi.get(key(r));
    if (!a) {
      rows.push(r);
      continue;
    }
    const left = {
      ...r,
      visitors: Math.max(0, r.visitors - a.visitors),
      sessions: Math.max(0, visitsOf(r) - visitsOf(a)),
      revenue: (r.revenue ?? 0) - (a.revenue ?? 0),
      payments: Math.max(0, (r.payments ?? 0) - (a.payments ?? 0)),
      customers: Math.max(0, (r.customers ?? 0) - (a.customers ?? 0)),
    };
    if (left.sessions || left.revenue) rows.push(left);
  }
  return { rows, unknown };
}

/** The address of one source's screen. Visits without a source are "direct". */
export const sourcePath = (value: string) => `/sources/${value ? encodeURIComponent(value) : "direct"}`;

/** What a name in the address stands for. The router has already decoded most of it. */
export function sourceFromPath(name: string): string {
  if (name === "direct") return "";
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

/** A link with words that say where it was shared, so its visits are counted under that name. Null when it isn't a web address. */
export function taggedLink(address: string, tags: { source: string; medium?: string; campaign?: string }): string | null {
  const raw = address.trim();
  if (!raw || !tags.source.trim()) return null;
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(raw) && !/^[^/]+:\d/.test(raw) ? raw : `https://${raw}`);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const set = (k: string, v?: string) => (v?.trim() ? u.searchParams.set(k, v.trim()) : u.searchParams.delete(k));
    set("utm_source", tags.source);
    set("utm_medium", tags.medium);
    set("utm_campaign", tags.campaign);
    return u.href;
  } catch {
    return null;
  }
}

export interface JourneyRow {
  visits: number;
  pages: string[];
}
export interface FlowNode {
  id: string;
  step: number;
  /** null: they left. */
  page: string | null;
  /** Several smaller pages together. */
  other?: number;
  visits: number;
}
export interface FlowLink {
  from: string;
  to: string;
  visits: number;
}

/**
 * Visits as a flow: at each step the most seen pages, the rest together, and how many left. Every visit is in exactly
 * one box at each step until it leaves, so the boxes of a step add up to the visits that got there.
 */
export function flow(rows: JourneyRow[], opts: { steps?: number; top?: number } = {}): { nodes: FlowNode[]; links: FlowLink[]; total: number } {
  const { steps = 3, top = 5 } = opts;
  const counts = Array.from({ length: steps }, () => new Map<string, number>());
  for (const r of rows) r.pages.slice(0, steps).forEach((p, i) => counts[i].set(p, (counts[i].get(p) ?? 0) + r.visits));
  const kept = counts.map((m) => {
    const sorted = [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    // One more is no longer than "1 other page".
    return new Set(sorted.slice(0, sorted.length === top + 1 ? top + 1 : top).map(([p]) => p));
  });
  const nodes = new Map<string, FlowNode>();
  const links = new Map<string, FlowLink>();
  const others = counts.map((m, i) => m.size - kept[i].size);
  const visit = (step: number, page: string | null, visits: number): string => {
    const other = page !== null && !kept[step].has(page);
    const id = page === null ? `${step}:left` : other ? `${step}:other` : `${step}:page:${page}`;
    const node = nodes.get(id) ?? { id, step, page: other ? "" : page, ...(other ? { other: others[step] } : {}), visits: 0 };
    node.visits += visits;
    nodes.set(id, node);
    return id;
  };
  let total = 0;
  for (const r of rows) {
    if (!r.pages.length) continue;
    total += r.visits;
    let before: string | null = null;
    for (let i = 0; i < steps; i++) {
      const page = r.pages[i] ?? null;
      const id = visit(i, page, r.visits);
      if (before) {
        const k = `${before}>${id}`;
        const link = links.get(k) ?? { from: before, to: id, visits: 0 };
        link.visits += r.visits;
        links.set(k, link);
      }
      if (page === null) break;
      before = id;
    }
  }
  const rank = (n: FlowNode) => (n.page === null ? 2 : n.other ? 1 : 0);
  return { nodes: [...nodes.values()].sort((a, b) => a.step - b.step || rank(a) - rank(b) || b.visits - a.visits), links: [...links.values()], total };
}

export interface Cohort {
  from: number;
  people: number;
  weeks: number[];
}

/** Of everyone who could already have come back in the week after their first, the part that did. Null when nobody could. */
export function cameBack(cohorts: Cohort[]): { rate: number; people: number } | null {
  // The week after is over only when there's a week after that one.
  const done = cohorts.filter((c) => c.people > 0 && c.weeks.length > 2);
  const people = done.reduce((n, c) => n + c.people, 0);
  return people ? { people, rate: done.reduce((n, c) => n + c.weeks[1], 0) / people } : null;
}

/** The step where most people were lost, by number. -1 when nobody was. */
export function biggestDrop(results: { dropoff: number }[]): number {
  let at = -1;
  results.forEach((r, i) => {
    if (i > 0 && r.dropoff > 0 && (at < 0 || r.dropoff > results[at].dropoff)) at = i;
  });
  return at;
}

/** Days (in the website's time zone) with at least one visit. */
export function daysVisited(starts: number[], timezone: string | undefined, days: number, now = Date.now()): { date: string; visits: number }[] {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" });
  const counts = new Map<string, number>();
  for (const s of starts) counts.set(fmt.format(s), (counts.get(fmt.format(s)) ?? 0) + 1);
  const today = Date.parse(fmt.format(now));
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(today - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10);
    return { date, visits: counts.get(date) ?? 0 };
  });
}

/** Two reports about the same names, side by side: the first one's order, then what only the second has. */
export function byValue<A extends { value: string }, B extends { value: string }>(a: A[], b: B[]): { value: string; a?: A; b?: B }[] {
  const second = new Map(b.map((r) => [r.value, r]));
  const first = new Set(a.map((r) => r.value));
  return [...a.map((r) => ({ value: r.value, a: r, b: second.get(r.value) })), ...b.filter((r) => !first.has(r.value)).map((r) => ({ value: r.value, b: r }))];
}
