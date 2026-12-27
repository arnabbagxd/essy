import { ChevronRight } from "lucide-react";
import { Link, useParams } from "wouter";
import { RangeNote } from "../components/RangeNote";
import { Empty } from "../components/ui";
import { useApi } from "../lib/api";
import { useSite } from "../lib/context";
import { UNATTRIBUTED } from "../lib/dims";
import { change, money, num, pct } from "../lib/format";
import { addFilter, toSearch, useDashQuery } from "../lib/query";
import type { BreakdownRow, Overview, RangeInfo, Timeseries } from "../lib/types";
import { sourceFromPath, visitsOf } from "../traffic/lib";
import { BarRow, Columns, Controls, dates, Head, Loaded, Panel, SourceName, StatStrip } from "../traffic/parts";

type Rows = { range: RangeInfo; currency: string; rows: BreakdownRow[] };

export default function SourceDetails() {
  const params = useParams<{ name: string }>();
  const source = sourceFromPath(params.name ?? "");
  const name = source || "Direct";
  const { statsBase, canSeeRevenue } = useSite();
  const [q] = useDashQuery();
  const only = { ...q, filters: addFilter(q.filters, { dim: "source", op: "is" as const, values: [source] }) };
  const overview = useApi<Overview>(`${statsBase}/overview?${toSearch(only)}`);
  const series = useApi<Timeseries>(`${statsBase}/timeseries?${toSearch(only)}`);
  const pages = useApi<Rows>(`${statsBase}/breakdown/entry_page?${toSearch(only, { limit: "10" })}`);
  const all = useApi<Rows>(canSeeRevenue ? `${statsBase}/breakdown/source?${toSearch(q, { limit: "100" })}` : null);
  const c = overview.data?.current;
  const p = overview.data?.previous;
  const cur = overview.data?.currency ?? "USD";
  const each = (m?: { revenue: number; sessions: number } | null) => (m?.sessions ? m.revenue / m.sessions : 0);
  const back = `/sources?${toSearch(q)}`;

  const known = (all.data?.rows ?? []).filter((r) => r.value !== UNATTRIBUTED && visitsOf(r) > 0);
  const mine = known.find((r) => r.value === source);
  const compared = [...known.filter((r) => r !== mine).slice(0, 5), ...(mine ? [mine] : [])].map((r) => ({ r, each: r.revenue / visitsOf(r) })).sort((a, b) => b.each - a.each);
  const most = Math.max(...compared.map((x) => x.each), 0);

  return (
    <div className="space-y-5">
      <Controls range={overview.data?.range} />
      <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-sm text-muted">
        <Link href={back} className="hover:text-ink">Sources</Link>
        <ChevronRight className="h-4 w-4" />
        <SourceName row={mine ?? { value: source }} />
      </nav>
      <Head
        title={c ? `${name} sent ${num(c.sessions, false)} ${c.sessions === 1 ? "visit" : "visits"}${canSeeRevenue && c.revenue > 0 ? ` and ${money(c.revenue, cur)}` : ""}` : name}
        sub={dates(overview.data?.range)}
        filters
      />
      <Loaded of={overview}>
        {() => (
          <StatStrip
            items={[
              { label: "Visits", value: num(c!.sessions, false), change: change(c!.sessions, p?.sessions) },
              { label: "Visitors", value: num(c!.visitors, false), change: change(c!.visitors, p?.visitors) },
              ...(c!.kpi ? [{ label: c!.kpi.goal, value: num(c!.kpi.visitors, false), change: change(c!.kpi.visitors, p?.kpi?.visitors) }] : []),
              ...(canSeeRevenue
                ? [
                    { label: "Money", value: money(c!.revenue, cur), change: change(c!.revenue, p?.revenue), green: true },
                    { label: "Money per visit", value: money(each(c), cur, { cents: true }), change: change(each(c), p ? each(p) : null) },
                  ]
                : [{ label: "Left after one page", value: pct(c!.bounce_rate, 0) }]),
            ]}
          />
        )}
      </Loaded>
      <Panel title={series.data?.interval === "hour" ? "Visits each hour" : `Visits each ${series.data?.interval ?? "day"}`}>
        <Loaded of={series}>{(d) => <Columns points={d.points.map((x) => ({ date: x.date, value: x.sessions }))} interval={d.interval} what="visits" />}</Loaded>
      </Panel>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title={`Pages ${name} sends people to`}>
          <Loaded of={pages}>
            {(d) =>
              d.rows.length ? (
                <div className="space-y-1">
                  {d.rows.map((r) => (
                    <BarRow key={r.value} label={r.value || "Unknown"} value={num(visitsOf(r), false)} part={visitsOf(r) / Math.max(1, visitsOf(d.rows[0]))} />
                  ))}
                </div>
              ) : (
                <Empty title="No visits in this period" />
              )
            }
          </Loaded>
        </Panel>
        {canSeeRevenue && (
          <Panel title="Money for each visit" sub="Next to your biggest sources">
            <Loaded of={all}>
              {() =>
                most > 0 ? (
                  <div className="space-y-1">
                    {compared.map(({ r, each: e }) => (
                      <BarRow key={r.value} label={r.value || "Direct"} value={money(e, cur, { cents: true })} part={Math.max(0, e) / most} green={r === mine} />
                    ))}
                  </div>
                ) : (
                  <Empty title="No money matched to a source in this period" />
                )
              }
            </Loaded>
          </Panel>
        )}
      </div>
      <RangeNote range={overview.data?.range} />
    </div>
  );
}
