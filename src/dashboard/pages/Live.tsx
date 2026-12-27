import { CreditCard, Download, ExternalLink, Eye, Pause, Play, RotateCcw, Target, Undo2 } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Heading } from "../ai/shared";
import { PeriodPicker, rangeWords } from "../components/Filters";
import { type GlobePoint, LiveGlobe } from "../components/LiveGlobe";
import { InBar } from "../components/Shell";
import { SourceName, VisitorDrawer } from "../components/VisitorDrawer";
import { Button, cx, Empty, ErrorBox, Loading, Modal, Tabs } from "../components/ui";
import { useApi, useLocalStorage } from "../lib/api";
import { useSite } from "../lib/context";
import { countryName, initials, money, num, timeAgo, visitorName } from "../lib/format";
import { aiOnly, toSearch, useDashQuery } from "../lib/query";
import type { BreakdownRow, Overview, RangeInfo, Row } from "../lib/types";
import { countryCenter } from "../lib/world";

interface Realtime {
  visitors: number;
  currency: string;
  sessions: Row[];
  events: Row[];
  /** Left out for viewers who can't see money. */
  payments?: Row[];
}
type View = "globe" | "map";

const SLOT = 10 * 60_000;
const SLOTS = 48;
const fromAi = (r: Row) => r.channel === "AI";
const people = (n: number) => `${num(n, false)} ${n === 1 ? "person" : "people"}`;
const clock = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** Where someone is: their city, or else the middle of their country. */
function placeOf(r: Row): [number, number] | null {
  if (r.latitude != null && r.longitude != null) return [Number(r.latitude), Number(r.longitude)];
  return countryCenter(r.country);
}

/** People as circles. Those in the same place stand next to each other, so none is hidden under another. */
export function peoplePoints(rows: { id: string; name: string; row: Row }[]): GlobePoint[] {
  const taken = new Map<string, number>();
  return rows.flatMap(({ id, name, row }) => {
    const at = placeOf(row);
    if (!at) return [];
    const key = at.map((v) => v.toFixed(1)).join();
    const nth = taken.get(key) ?? 0;
    taken.set(key, nth + 1);
    const far = 2.6 * Math.sqrt(nth);
    return [{ id, la: Math.max(-85, Math.min(85, at[0] + far * Math.sin(nth * 2.4))), lo: at[1] + far * Math.cos(nth * 2.4), text: initials(name), r: 12, green: fromAi(row) }];
  });
}

export default function Live() {
  const { isPublic, meta, canSeeRevenue } = useSite();
  const [view, setView] = useLocalStorage<View>("essy_live_view", "globe");
  const [tab, setTab] = useState<"online" | "customers">("online");
  // A share link only has the numbers by country when it shares a screen that shows them.
  const customers = canSeeRevenue && (!isPublic || !!meta?.sections?.some((s) => s === "dashboard"));
  const tabs = customers ? (
    <Tabs
      tabs={[
        { value: "online", label: "Online now" },
        { value: "customers", label: "Customers" },
      ]}
      value={tab}
      onChange={setTab}
    />
  ) : null;
  const views = (
    <Tabs
      tabs={[
        { value: "globe", label: "Globe" },
        { value: "map", label: "Map" },
      ]}
      value={view}
      onChange={setView}
    />
  );
  return customers && tab === "customers" ? <Customers view={view} tabs={tabs} views={views} /> : <Online view={view} tabs={tabs} views={views} />;
}

interface Part {
  view: View;
  tabs: ReactNode;
  views: ReactNode;
}

function Online({ view, tabs, views }: Part) {
  const { statsBase, isPublic, meta } = useSite();
  const { data, error } = useApi<Realtime>(`${statsBase}/realtime`, { poll: 5000 });
  // The last 8 hours need the list of visitors, which share links don't have.
  const canReplay = !isPublic || (!!meta?.visitors && !!meta.sections?.includes("visitors"));
  const past = useApi<{ visitors: Row[] }>(canReplay ? `${statsBase}/visitors?period=24h&limit=200` : null, { poll: 60_000 });
  const [slot, setSlot] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [visitor, setVisitor] = useState<string | null>(null);
  const [hidden, setHidden] = useState(0);

  const { slots, start, cut } = useMemo(() => {
    const start = Math.floor(Date.now() / SLOT) * SLOT - (SLOTS - 1) * SLOT;
    const slots: Row[][] = Array.from({ length: SLOTS }, () => []);
    const rows = past.data?.visitors ?? [];
    for (const v of rows) {
      const i = Math.floor((Number(v.last_seen) - start) / SLOT);
      if (i >= 0) slots[Math.min(i, SLOTS - 1)].push(v);
    }
    // The list stops at 200 people, so on a busy website the earliest part is missing.
    const oldest = rows.length ? Number(rows[rows.length - 1].last_seen) : 0;
    return { slots, start, cut: rows.length >= 200 && oldest > start };
  }, [past.data]);

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setSlot((s) => (s === null ? 0 : s + 1)), 500);
    return () => clearInterval(t);
  }, [playing]);
  useEffect(() => {
    if (slot === null || slot < SLOTS) return;
    setSlot(null);
    setPlaying(false);
  }, [slot]);

  const shown = useMemo(() => {
    const rows = slot === null ? (data?.sessions ?? []) : (slots[slot] ?? []);
    const seen = new Set<string>();
    return rows.flatMap((row, i) => {
      const visitorId = slot === null ? row.visitor_id : row.id;
      const id = visitorId ? String(visitorId) : `n${i}`;
      if (seen.has(id)) return [];
      seen.add(id);
      return [{ id, visitorId: visitorId ? String(visitorId) : null, name: visitorId ? visitorName(id, row.name as string | null) : `Visitor ${i + 1}`, row }];
    });
  }, [data, slot, slots]);
  const points = useMemo(() => peoplePoints(shown), [shown]);

  if (error && !data) return <ErrorBox error={error} />;
  if (!data) return <Loading />;

  const count = slot === null ? data.visitors : shown.length;
  const ai = shown.filter((p) => fromAi(p.row)).length;
  const sources = new Map<string, { n: number; domain: unknown }>();
  for (const { row } of shown) {
    const name = String(row.source || "Direct");
    sources.set(name, { n: (sources.get(name)?.n ?? 0) + 1, domain: row.referrer_domain });
  }
  const came = [...sources].sort((a, b) => b[1].n - a[1].n).slice(0, 6);
  const nowhere = shown.length - points.length;
  const title = slot !== null ? `${people(count)} at about ${clock(start + slot * SLOT)}` : !count ? "Nobody is on your site right now" : `${people(count)} ${count === 1 ? "is" : "are"} on your site now`;
  const sub = slot !== null ? "Each person shows once, at the time they were last here" : `${ai ? `${num(ai, false)} of them came from AI. ` : ""}Updates by itself`;
  const play = () => {
    if (!playing && slot === null) setSlot(0);
    setSelected(null);
    setPlaying(!playing);
  };

  return (
    <div className="space-y-4">
      <InBar>
        <div className="flex flex-wrap items-center gap-2">
          {views}
          {canReplay && (
            <Button onClick={() => (setSelected(null), setSlot(0), setPlaying(true))} disabled={!past.data}>
              <RotateCcw className="h-4 w-4" strokeWidth={1.75} /> Replay last 8 hours
            </Button>
          )}
        </div>
      </InBar>
      <Heading title={title} sub={sub} />
      <section className="card p-2" aria-label="Who is here">
        {tabs}
        <div className="mt-2 grid gap-3 lg:grid-cols-[180px_minmax(0,1fr)_210px] lg:items-start">
          <div className="order-1 lg:order-2">
            <LiveGlobe
              points={points}
              view={view}
              selected={selected}
              onSelect={setSelected}
              onHidden={setHidden}
              label={title}
              className="h-[340px] sm:h-[480px]"
              popup={(id) => {
                const p = shown.find((x) => x.id === id);
                return p ? <Person name={p.name} row={p.row} past={slot !== null} onStory={p.visitorId && canReplay ? () => setVisitor(p.visitorId) : undefined} /> : null;
              }}
            />
            <p className="mt-2 text-center text-[13px] text-muted">Drag to turn, scroll to zoom, click a person</p>
          </div>
          <div className="order-2 rounded-lg border border-line p-3 text-sm lg:order-1">
            <div className="text-[13px] text-muted">{slot === null ? "Online now" : "Here then"}</div>
            <div className="text-xl font-bold tabular">{num(count, false)}</div>
            <dl className="mt-2 space-y-1.5">
              <Count dot="bg-action" label="From AI" n={ai} />
              <Count dot="bg-ink" label="From elsewhere" n={shown.length - ai} />
            </dl>
            {came.length > 0 && (
              <div className="mt-3 border-t border-line pt-3">
                <div className="mb-2 text-[13px] text-muted">They came from</div>
                <ul className="space-y-2">
                  {came.map(([name, s]) => (
                    <li key={name} className="flex items-center justify-between gap-2">
                      <SourceName source={name} domain={s.domain} />
                      <span className="tabular">{s.n}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {(hidden > 0 || nowhere > 0) && (
              <div className="mt-3 space-y-1 border-t border-line pt-3 text-[13px] text-muted">
                {view === "globe" && hidden > 0 && <p>{`${people(hidden)} ${hidden === 1 ? "is" : "are"} on the other side of the globe. Drag to see them.`}</p>}
                {nowhere > 0 && <p>{`We don't know where ${people(nowhere)} ${nowhere === 1 ? "is" : "are"}.`}</p>}
              </div>
            )}
          </div>
          <Activity data={data} />
        </div>
        {canReplay && past.data && (
          <div className="mt-3 border-t border-line px-1 pt-3 pb-1">
            <div className="flex items-start gap-3">
              <button type="button" onClick={play} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line hover:bg-raised" aria-label={playing ? "Pause" : "Play the last 8 hours"}>
                {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </button>
              <Slots
                slots={slots.map((s) => s.length)}
                start={start}
                at={slot}
                onPick={(i) => {
                  setPlaying(false);
                  setSelected(null);
                  setSlot(i);
                }}
              />
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setSelected(null);
                  setSlot(null);
                }}
                aria-pressed={slot === null}
                className={cx("h-9 shrink-0 rounded-lg px-2 text-sm hover:bg-raised", slot === null ? "text-ink" : "text-muted")}
              >
                Now
              </button>
            </div>
            {cut && <p className="mt-1 text-[13px] text-muted">Only the last 200 people are here, so the earliest hours are missing.</p>}
          </div>
        )}
      </section>
      <VisitorDrawer id={visitor} onClose={() => setVisitor(null)} />
    </div>
  );
}

const Count = ({ dot, label, n }: { dot: string; label: string; n: number }) => (
  <div className="flex items-center gap-2">
    <span className={cx("h-1.5 w-1.5 rounded-full", dot)} />
    <dt className="flex-1">{label}</dt>
    <dd className="tabular">{num(n, false)}</dd>
  </div>
);

function Person({ name, row, past, onStory }: { name: string; row: Row; past: boolean; onStory?: () => void }) {
  const place = [row.city, row.country ? countryName(String(row.country)) : null].filter(Boolean).join(", ");
  return (
    <div className="space-y-1">
      <div className="truncate text-sm font-medium">{name}</div>
      {place && <div className="text-muted">{place}</div>}
      <div>{row.source && row.source !== "Direct" ? `Came from ${row.source}` : "Came by typing the address"}</div>
      {row.page ? <div className="truncate">On {String(row.page)}</div> : null}
      {past && <div className="text-muted">Last here {timeAgo(Number(row.last_seen))}</div>}
      {onStory && (
        <button type="button" onClick={onStory} className="pt-1 underline underline-offset-4">
          See their story
        </button>
      )}
    </div>
  );
}

/** One bar for every ten minutes. */
function Slots({ slots, start, at, onPick }: { slots: number[]; start: number; at: number | null; onPick: (i: number) => void }) {
  const top = Math.max(1, ...slots);
  return (
    <div className="min-w-0 flex-1">
      <div className="flex h-9 items-end gap-px sm:gap-1">
        {slots.map((n, i) => (
          <button key={i} type="button" onClick={() => onPick(i)} aria-pressed={at === i} aria-label={`${clock(start + i * SLOT)}, ${people(n)}`} title={`${clock(start + i * SLOT)}, ${people(n)}`} className="group flex h-full min-w-0 flex-1 items-end">
            <span className={cx("w-full rounded-sm", (at ?? SLOTS - 1) === i ? "bg-ink" : "bg-bar group-hover:bg-muted")} style={{ height: `${Math.max(8, (n / top) * 100)}%` }} />
          </button>
        ))}
      </div>
      <div className="mt-1 flex text-xs text-muted" aria-hidden>
        {[0, 12, 24, 36].map((i) => (
          <span key={i} className="flex-1 tabular">
            {clock(start + i * SLOT)}
          </span>
        ))}
      </div>
    </div>
  );
}

function Activity({ data }: { data: Realtime }) {
  const items = [
    ...(data.payments ?? []).map((p) => {
      const back = p.type === "refund";
      return { key: `p${p.id}`, ts: Number(p.ts), Icon: back ? Undo2 : CreditCard, text: `${money(Math.abs(Number(p.revenue)), data.currency)} ${back ? "refund" : "payment"}`, green: !back, source: p.source };
    }),
    ...data.events.map((e) => ({
      key: `e${e.id}`,
      ts: Number(e.ts),
      Icon: e.type === "goal" ? Target : e.type === "outbound" ? ExternalLink : e.type === "install" ? Download : Eye,
      text: e.type === "goal" ? `Reached ${e.name}` : e.type === "outbound" ? `Left to ${e.name}` : e.type === "install" ? "Installed the app" : `Opened ${e.path}`,
      green: false,
      source: e.source,
    })),
  ]
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 20);
  return (
    <div className="order-3 rounded-lg border border-line p-3">
      <h2 className="text-sm font-medium">What just happened</h2>
      {items.length ? (
        <ul className="scrollbar-thin mt-1 max-h-[420px] overflow-y-auto">
          {items.map((i) => (
            <li key={i.key} className="flex gap-2.5 border-b border-line py-2 last:border-0">
              <i.Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} />
              <span className="min-w-0">
                <span className={cx("block truncate text-sm", i.green && "text-money")}>{i.text}</span>
                <span className="block truncate text-xs text-muted">
                  {i.source && i.source !== "Direct" ? `From ${i.source}` : "Direct"}, {timeAgo(i.ts)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[13px] text-muted">Nothing in the last 30 minutes</p>
      )}
    </div>
  );
}

function Customers({ view, tabs, views }: Part) {
  const { statsBase } = useSite();
  const [q, setQ] = useDashQuery();
  const [all, setAll] = useState(false);
  // The other countries stay on the globe when one is picked.
  const wide = { ...q, filters: q.filters.filter((f) => f.dim !== "country") };
  const ai = aiOnly(wide);
  const list = useApi<{ range: RangeInfo; currency: string; rows: BreakdownRow[] }>(`${statsBase}/breakdown/country?${toSearch(wide, { limit: "300", sort: "revenue" })}`);
  const total = useApi<Overview>(`${statsBase}/overview?${toSearch(wide, { compare: "0" })}`);
  const aiTotal = useApi<Overview>(ai ? `${statsBase}/overview?${toSearch(ai, { compare: "0" })}` : null);
  const picked = q.filters.find((f) => f.dim === "country" && f.op === "is")?.values[0] ?? null;
  const pick = (code: string | null) => setQ({ filters: [...wide.filters, ...(code && code !== picked ? [{ dim: "country" as const, op: "is" as const, values: [code] }] : [])] });

  const rows = useMemo(() => (list.data?.rows ?? []).filter((r) => r.customers > 0).sort((a, b) => b.customers - a.customers || b.revenue - a.revenue), [list.data]);
  const top = rows[0]?.customers ?? 1;
  const points = useMemo<GlobePoint[]>(
    () =>
      rows.flatMap((r, i) => {
        const at = countryCenter(r.value);
        const size = 8 + 20 * Math.sqrt(r.customers / top);
        return at ? [{ id: r.value, la: at[0], lo: at[1], text: size > 13 ? num(r.customers) : "", r: size, full: true, green: i === 0 }] : [];
      }),
    [rows, top],
  );
  const range = list.data?.range;
  const known = rows.find((r) => r.value && countryCenter(r.value));
  const customers = total.data?.current.customers;
  const half = known && customers ? known.customers / customers > 0.5 : false;
  const title = !list.data ? "Customers" : known ? `${half ? "Most of your customers are" : "Your biggest group of customers is"} in ${/^(United|Netherlands|Philippines)/.test(countryName(known.value)) ? "the " : ""}${countryName(known.value)}` : "No customers in these dates";
  const currency = list.data?.currency ?? "USD";
  const table = (shown: BreakdownRow[]) => (
    <table className="w-full text-sm">
      <thead className="text-[13px] text-muted">
        <tr>
          <th scope="col" className="px-2 pb-1 text-left font-normal">Country</th>
          <th scope="col" className="px-2 pb-1 text-right font-normal">Customers</th>
          <th scope="col" className="px-2 pb-1 text-right font-normal">Money</th>
        </tr>
      </thead>
      <tbody>
        {shown.map((r) => (
          <tr key={r.value || "none"} onClick={() => r.value && pick(r.value)} className={cx("relative", r.value && "cursor-pointer hover:bg-raised", r.value === picked && "bg-raised")}>
            <td className="relative w-full max-w-0 px-2 pt-2 pb-4">
              <button type="button" disabled={!r.value} aria-pressed={r.value === picked} onClick={(e) => (e.stopPropagation(), pick(r.value))} className="block w-full truncate text-left">
                {r.value ? countryName(r.value) : "Not known"}
              </button>
            </td>
            <td className="px-2 pt-2 pb-4 text-right tabular">{num(r.customers, false)}</td>
            <td className="px-2 pt-2 pb-4 text-right text-money tabular whitespace-nowrap">
              {money(r.revenue, currency)}
              <span className="absolute right-2 bottom-1.5 left-2 h-1 rounded-full bg-raised">
                <span className={cx("block h-full rounded-full", r === rows[0] ? "bg-action" : "bg-ink")} style={{ width: `${(r.customers / top) * 100}%` }} />
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <div className="space-y-4">
      <InBar>{views}</InBar>
      <PeriodPicker range={range} />
      <Heading title={title} sub={range ? `${customers === undefined ? "" : `${num(customers, false)} ${customers === 1 ? "customer" : "customers"}, `}${rangeWords(range)}` : "Counting your customers"} />
      <section className="card grid lg:grid-cols-[minmax(0,1fr)_280px]" aria-label="Where your customers are">
        <div className="p-2">
          {tabs}
          <LiveGlobe
            points={points}
            view={view}
            selected={picked}
            onSelect={pick}
            label={title}
            className="mt-2 h-[340px] sm:h-[520px]"
            popup={(code) => {
              const r = rows.find((x) => x.value === code);
              return r ? (
                <div>
                  <div className="text-sm font-medium">{countryName(code)}</div>
                  <div>
                    {num(r.customers, false)} {r.customers === 1 ? "customer" : "customers"}
                  </div>
                  <div className="text-money">{money(r.revenue, currency)}</div>
                </div>
              ) : null;
            }}
          />
          <p className="mt-2 text-center text-[13px] text-muted">Bigger circles mean more customers</p>
        </div>
        <div className="border-t border-line p-2 pt-3 lg:border-t-0 lg:border-l">
          {list.error ? (
            <ErrorBox error={list.error} />
          ) : !list.data ? (
            <Loading />
          ) : !rows.length ? (
            <Empty title="No customers in these dates">Try a longer time.</Empty>
          ) : (
            <>
              {table(rows.slice(0, 8))}
              <div className="mt-4 space-y-1 px-2 pb-2">
                {customers !== undefined && aiTotal.data && (
                  <p className="text-sm font-medium">
                    {num(aiTotal.data.current.customers, false)} of the {num(customers, false)} came from AI
                  </p>
                )}
                <p className="text-[13px] text-muted">Click a country to filter every page. The globe turns to it by itself.</p>
                {rows.length > 8 && (
                  <Button className="!mt-3" onClick={() => setAll(true)}>
                    See all {rows.length} countries
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </section>
      <Modal open={all} onClose={() => setAll(false)} title="Customers by country">
        {table(rows)}
      </Modal>
    </div>
  );
}
