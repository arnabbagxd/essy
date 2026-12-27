import { ArrowRight, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useApi, useLocalStorage } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { countryName, money, num, timeAgo, visitorName } from "../lib/format";
import { toSearch, useDashQuery } from "../lib/query";
import type { BreakdownRow, FunnelResult, RangeInfo, Row } from "../lib/types";
import { BreakdownList } from "./Breakdown";
import { FunnelBars, PaymentStepsHidden } from "./FunnelBars";
import { RangeNote } from "./RangeNote";
import { Avatar, cx, Empty, ErrorBox, Loading, Tabs } from "./ui";
import { SourceName, StatusPill, statusOf } from "./VisitorDrawer";

type Tab = "visitors" | "goals" | "funnels" | "journeys";

/** The people behind the numbers: who came, and how far they got. */
export function OverviewPeople({ paid, onOpen, onGoal, kpi }: { paid: boolean; onOpen: (id: string) => void; onGoal: (goal: string) => void; kpi?: string }) {
  const { meta, isPublic } = useSite();
  const [saved, setTab] = useLocalStorage<Tab>("essy_people", "visitors");
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setSearch(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const tabs: { value: Tab; label: string }[] = [
    ...(!isPublic || meta?.visitors ? [{ value: "visitors" as const, label: "Visitors" }] : []),
    { value: "goals", label: "Goals" },
    { value: "funnels", label: "Funnels" },
    ...(isPublic ? [] : [{ value: "journeys" as const, label: "Journeys" }]),
  ];
  const tab = tabs.some((t) => t.value === saved) ? saved : tabs[0].value;
  return (
    <section className="card p-2" aria-label="People">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <Tabs tabs={tabs} value={tab} onChange={setTab} />
        {tab === "visitors" ? (
          <div className="relative w-full sm:w-60">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-muted" />
            <input className="input pl-8" aria-label="Find a visitor by name or email" placeholder="Name or email" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
        ) : (
          !isPublic && (
            <Link href={`/${tab}`} className="px-2 text-[13px] text-muted hover:text-ink">
              See all
            </Link>
          )
        )}
      </div>
      {tab === "visitors" ? (
        <Visitors search={search} paid={paid} onOpen={onOpen} />
      ) : tab === "goals" ? (
        <Goals paid={paid} onGoal={onGoal} kpi={kpi} />
      ) : tab === "funnels" ? (
        <Funnels paid={paid} />
      ) : (
        <Journeys />
      )}
    </section>
  );
}

const cell = "px-3 py-2";

function Visitors({ search, paid, onOpen }: { search: string; paid: boolean; onOpen: (id: string) => void }) {
  const { statsBase, isPublic } = useSite();
  const [q] = useDashQuery();
  const { data, error } = useApi<{ currency: string; visitors: Row[] }>(`${statsBase}/visitors?${toSearch(q, { limit: "8", search: search || undefined })}`);
  const online = useApi<{ sessions: Row[] }>(isPublic ? null : `${statsBase}/realtime`, { poll: 30_000 });
  const here = new Map((online.data?.sessions ?? []).map((s) => [String(s.visitor_id), Number(s.buyer_score)]));
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  if (!data.visitors.length) return <Empty title={search ? "Nobody with that name or email" : "No visitors in these dates"} />;
  return (
    <>
      <table className="w-full text-sm">
        <thead className="text-[13px] text-muted">
          <tr className="border-b border-line text-left">
            <th scope="col" className={cx(cell, "font-normal")}>Visitor</th>
            <th scope="col" className={cx(cell, "hidden font-normal sm:table-cell")}>First came from</th>
            <th scope="col" className={cx(cell, "hidden font-normal md:table-cell")}>Status</th>
            <th scope="col" className={cx(cell, "hidden font-normal lg:table-cell")}>Visits</th>
            <th scope="col" className={cx(cell, "font-normal", paid && "hidden lg:table-cell")}>Last seen</th>
            {paid && <th scope="col" className={cx(cell, "text-right font-normal")}>Paid</th>}
          </tr>
        </thead>
        <tbody>
          {data.visitors.map((v) => {
            const id = String(v.id);
            const name = visitorName(id, v.name as string | null);
            const place = [v.city, v.country ? (v.city ? v.country : countryName(String(v.country))) : null].filter(Boolean).join(", ");
            return (
              <tr key={id} onClick={() => onOpen(id)} className="cursor-pointer border-b border-line last:border-0 hover:bg-raised">
                <td className={cx(cell, "w-full max-w-0 sm:w-auto sm:max-w-[240px]")}>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpen(id);
                    }}
                    className="flex w-full min-w-0 items-center gap-3 text-left"
                  >
                    <Avatar name={name} size={28} />
                    <span className="min-w-0">
                      <span className="block truncate">{name}</span>
                      <span className="block truncate text-[13px] text-muted">{place || "Place not known"}</span>
                    </span>
                  </button>
                </td>
                <td className={cx(cell, "hidden sm:table-cell")}>
                  <SourceName source={v.source} domain={v.referrer_domain} className="max-w-[180px]" />
                </td>
                <td className={cx(cell, "hidden md:table-cell")}>
                  <StatusPill status={statusOf(v, here.get(id))} />
                </td>
                <td className={cx(cell, "hidden tabular lg:table-cell")}>{num(Number(v.sessions), false)}</td>
                <td className={cx(cell, "whitespace-nowrap", paid && "hidden lg:table-cell")}>{here.has(id) ? "Now" : timeAgo(Number(v.last_seen))}</td>
                {paid && <td className={cx(cell, "text-right whitespace-nowrap tabular", Number(v.revenue) > 0 ? "text-money" : "text-muted")}>{money(Number(v.revenue ?? 0), data.currency)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      <Link href="/visitors" className="flex h-9 items-center justify-center text-[13px] text-muted hover:text-ink">
        See all visitors
      </Link>
    </>
  );
}

function Goals({ paid, onGoal, kpi }: { paid: boolean; onGoal: (goal: string) => void; kpi?: string }) {
  const { statsBase, meta } = useSite();
  const [q] = useDashQuery();
  const { data, error } = useApi<{ rows: BreakdownRow[] }>(`${statsBase}/breakdown/goal?${toSearch(q, { limit: "8", sort: "visitors" })}`);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  if (!data.rows.length)
    return (
      <Empty title="No goals reached in these dates">
        A goal is something you want people to do, such as signing up. Track one with <code className="code">essy("signup")</code>
      </Empty>
    );
  return (
    <BreakdownList
      dim="goal"
      rows={data.rows}
      currency={meta?.site.currency ?? "USD"}
      showRevenue={paid}
      onSelect={(r) => onGoal(r.value)}
      mark={(r) => (r.value === kpi ? <span className="shrink-0 text-[13px] text-muted">Main goal</span> : null)}
    />
  );
}

function Funnels({ paid }: { paid: boolean }) {
  const { statsBase, meta, role } = useSite();
  const [q] = useDashQuery();
  const funnels = meta?.funnels ?? [];
  const [picked, pick] = useLocalStorage<string | null>(`essy_funnel_${meta?.site.id}`, null);
  const open = funnels.find((f) => f.id === picked) ?? funnels[0];
  const { data, error } = useApi<{ range?: RangeInfo; results: FunnelResult[] }>(open ? `${statsBase}/funnels/${open.id}?${toSearch(q)}` : null);
  if (!open)
    return (
      <Empty title="No funnels yet">
        A funnel shows where people stop on the way to paying.{" "}
        {canEdit(role) && (
          <Link href="/funnels" className="text-ink underline underline-offset-4">
            Make one
          </Link>
        )}
      </Empty>
    );
  if (error) return <ErrorBox error={error} />;
  return (
    <div className="px-2 pb-2">
      {funnels.length > 1 && (
        <select className="input mb-3 !w-auto" aria-label="Funnel" value={open.id} onChange={(e) => pick(e.target.value)}>
          {funnels.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      )}
      {data ? <FunnelBars results={data.results} currency={meta?.site.currency ?? "USD"} showRevenue={paid} /> : <Loading />}
      <PaymentStepsHidden steps={open.steps} />
      <RangeNote range={data?.range} what="The funnel" />
    </div>
  );
}

function Journeys() {
  const { site } = useSite();
  const [q] = useDashQuery();
  const { data, error } = useApi<{ rows: { visits: number; pages: string[] }[] }>(site ? `/api/sites/${site.id}/journeys?${toSearch({ ...q, filters: [] })}` : null);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  if (!data.rows.length) return <Empty title="No journeys in these dates" />;
  return (
    <>
      <ul>
        {data.rows.slice(0, 7).map((r) => (
          <li key={r.pages.join(" ")} className="flex items-center gap-3 border-b border-line px-3 py-2.5 text-sm last:border-0">
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
              {r.pages.map((p, i) => (
                <span key={i} className="flex max-w-full min-w-0 items-center gap-2">
                  {i > 0 && <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted" />}
                  <span className="truncate">{p}</span>
                </span>
              ))}
            </span>
            <span className="shrink-0 tabular">
              {num(r.visits, false)} {r.visits === 1 ? "visit" : "visits"}
            </span>
          </li>
        ))}
      </ul>
      {q.filters.length > 0 && <p className="px-3 pt-1 pb-1 text-[13px] text-muted">Journeys show every visit. The filters don't change them.</p>}
    </>
  );
}
