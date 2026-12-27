import { RangeNote } from "../components/RangeNote";
import { Route as RouteIcon, X } from "lucide-react";
import { useMemo, useState } from "react";
import { SectionTabs } from "../components/SectionTabs";
import { Card, cx, Empty, Tabs } from "../components/ui";
import { useApi } from "../lib/api";
import { useSite } from "../lib/context";
import { num } from "../lib/format";
import { toSearch, useDashQuery, useParam } from "../lib/query";
import type { RangeInfo } from "../lib/types";
import { flow, share, type FlowNode, type JourneyRow } from "../traffic/lib";
import { Controls, dates, Head, Loaded, Note, Panel } from "../traffic/parts";

const STEPS = ["First page", "Then", "After that"];
const nameOf = (n: FlowNode) => (n.page === null ? "Left" : n.other ? `${num(n.other, false)} other ${n.other === 1 ? "page" : "pages"}` : n.page);

export default function Journeys() {
  const { site } = useSite();
  const [q] = useDashQuery();
  const [ai, setAi] = useParam("ai");
  const [start, setStart] = useParam("start");
  const report = useApi<{ range: RangeInfo; rows: JourneyRow[] }>(site ? `/api/sites/${site.id}/journeys?${toSearch({ ...q, filters: [] }, { ai, start })}` : null);
  const f = useMemo(() => flow(report.data?.rows ?? []), [report.data]);
  const left = f.nodes.find((n) => n.step === 1 && n.page === null)?.visits ?? 0;
  const next = f.nodes.find((n) => n.step === 1 && n.page !== null && !n.other);
  const who = ai ? "Visits from AI" : "Visits";
  const title = !report.data || !f.total ? "Where people go on your website" : left * 2 >= f.total || !next ? `${share(left, f.total)} of ${ai ? "AI visits" : "visits"} left after the first page` : `${who} most often go to ${next.page} next`;
  return (
    <div className="space-y-5">
      <Controls range={report.data?.range}>
        <Tabs size="md" tabs={[{ value: "all", label: "All visits" }, { value: "ai", label: "From AI" }]} value={ai ? "ai" : "all"} onChange={(v) => setAi(v === "ai" ? "1" : undefined)} />
      </Controls>
      <Head title={title} sub={dates(report.data?.range)} />
      <RangeNote range={report.data?.range} what="This page" />
      <SectionTabs section="funnels" />
      {start && (
        <button type="button" onClick={() => setStart(undefined)} className="inline-flex h-9 max-w-full items-center gap-2 rounded-lg bg-raised px-3 text-sm">
          <span className="truncate">Visits that started on {start}</span> <X className="h-4 w-4 shrink-0" aria-label="Show all visits" />
        </button>
      )}
      <Loaded of={report}>
        {() =>
          !f.total ? (
            <Card><Empty title={ai ? "No visits from AI apps in this period" : "No visits in this period"} icon={<RouteIcon className="h-6 w-6" />}>Try a longer time.</Empty></Card>
          ) : (
            <Panel title={`${num(f.total, false)} ${f.total === 1 ? "visit" : "visits"}`} sub="Point at a page to follow it. Click a first page to start from it">
              <Flow f={f} onStart={start ? undefined : setStart} />
            </Panel>
          )
        }
      </Loaded>
      <Note>The first 3 pages of each visit are shown. A page that was reloaded counts once. Filters don't change this screen.</Note>
    </div>
  );
}

const [W, GAP, BOX, MIN] = [960, 10, 200, 34];

function Flow({ f, onStart }: { f: ReturnType<typeof flow>; onStart?: (page: string) => void }) {
  const [on, setOn] = useState<string | null>(null);
  const columns = STEPS.map((_, i) => f.nodes.filter((n) => n.step === i));
  const scale = 380 / f.total;
  const at = new Map<string, { x: number; y: number; h: number; out: number; in: number }>();
  let height = 0;
  columns.forEach((nodes, i) => {
    let y = 0;
    for (const n of nodes) {
      const h = Math.max(MIN, n.visits * scale);
      at.set(n.id, { x: i * ((W - BOX) / (STEPS.length - 1)), y, h, out: 0, in: 0 });
      y += h + GAP;
    }
    height = Math.max(height, y - GAP);
  });
  const order = new Map(f.nodes.map((n, i) => [n.id, i]));
  const ribbons = [...f.links]
    .sort((a, b) => order.get(a.from)! - order.get(b.from)! || order.get(a.to)! - order.get(b.to)!)
    .map((l) => {
      const [a, b] = [at.get(l.from)!, at.get(l.to)!];
      const [ha, hb] = [(l.visits / f.nodes[order.get(l.from)!].visits) * a.h, (l.visits / f.nodes[order.get(l.to)!].visits) * b.h];
      const [y1, y2] = [a.y + a.out, b.y + b.in];
      a.out += ha;
      b.in += hb;
      const [x1, x2] = [a.x + BOX, b.x];
      const m = (x1 + x2) / 2;
      return { l, d: `M${x1},${y1}C${m},${y1} ${m},${y2} ${x2},${y2}V${y2 + hb}C${m},${y2 + hb} ${m},${y1 + ha} ${x1},${y1 + ha}Z` };
    });
  const lit = (l: { from: string; to: string }) => !on || l.from === on || l.to === on;
  return (
    <>
      <div className="scrollbar-thin overflow-x-auto">
        <div className="relative min-w-[720px]" style={{ aspectRatio: `${W} / ${height}` }}>
          <svg viewBox={`0 0 ${W} ${height}`} className="absolute inset-0 h-full w-full" aria-hidden>
            {ribbons.map(({ l, d }) => <path key={`${l.from}>${l.to}`} d={d} className={cx("transition-opacity", l.to.endsWith(":left") ? "fill-warn-dot" : "fill-ink")} opacity={lit(l) ? (on ? 0.28 : 0.12) : 0.03} />)}
          </svg>
          {f.nodes.map((n) => {
            const p = at.get(n.id)!;
            const page = n.step === 0 && n.page && onStart ? n.page : null;
            const Tag = page ? "button" : "div";
            return (
              <Tag
                key={n.id}
                {...(page ? { type: "button" as const, onClick: () => onStart!(page) } : {})}
                onMouseEnter={() => setOn(n.id)}
                onMouseLeave={() => setOn(null)}
                onFocus={() => setOn(n.id)}
                onBlur={() => setOn(null)}
                title={`${STEPS[n.step]}: ${nameOf(n)}, ${num(n.visits, false)} visits`}
                className={cx("absolute flex items-center justify-between gap-2 overflow-hidden rounded-lg border border-line px-3 text-left text-sm", n.page === null ? "bg-raised text-warn" : "bg-card")}
                style={{ left: `${(p.x / W) * 100}%`, top: `${(p.y / height) * 100}%`, width: `${(BOX / W) * 100}%`, height: `${(p.h / height) * 100}%` }}
              >
                <span className="truncate">{nameOf(n)}</span>
                <span className="shrink-0 tabular">{num(n.visits)}</span>
              </Tag>
            );
          })}
        </div>
        <div className="mt-3 flex min-w-[720px] justify-between text-sm text-muted">{STEPS.map((s) => <span key={s} className="w-1/5">{s}</span>)}</div>
      </div>
      <ul className="sr-only">
        {f.links.map((l) => <li key={`${l.from}>${l.to}`}>{`${nameOf(f.nodes[order.get(l.from)!])} to ${nameOf(f.nodes[order.get(l.to)!])}: ${l.visits} visits`}</li>)}
      </ul>
    </>
  );
}
