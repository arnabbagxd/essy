import { Search, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { RangeNote } from "../components/RangeNote";
import { WatchLink } from "../components/RecordingsLink";
import { SectionTabs } from "../components/SectionTabs";
import { Avatar, Badge, Card, cx, DeviceIcon, Empty, Favicon, Flag, Tabs } from "../components/ui";
import { useApi } from "../lib/api";
import { useSite } from "../lib/context";
import { countryName, money, num, timeAgo, visitorName } from "../lib/format";
import { toSearch, useDashQuery } from "../lib/query";
import type { Overview, RangeInfo, Row } from "../lib/types";
import { Controls, dates, Head, Loaded, Pager, Table, Td, Th, Tr, WIDE } from "../traffic/parts";

// The profile has a file of its own; share links ask for it here.
export { VisitorProfilePage } from "./VisitorProfile";

export function VisitorsPage() {
  const { statsBase, meta, canSeeRevenue, isPublic } = useSite();
  const [q] = useDashQuery();
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"all" | "customers" | "goal">("all");
  const [chosen, setChosen] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setSearch(typed.trim()), 250);
    return () => clearTimeout(t);
  }, [typed]);
  const goals = meta?.goals ?? [];
  const goal = tab === "goal" ? chosen || (meta?.site.kpiGoal && goals.includes(meta.site.kpiGoal) ? meta.site.kpiGoal : (goals[0] ?? "")) : "";
  // Listing customers is revenue data: it's only offered (and sent) to people who can see money.
  const customers = canSeeRevenue && tab === "customers";
  const list = toSearch(q, { search: search || undefined, customers: customers ? "1" : undefined, goal: goal || undefined });
  // Another search or other dates start with their first page.
  const [turned, setTurned] = useState({ list, page: 0 });
  const page = turned.list === list ? turned.page : 0;
  const report = useApi<{ range?: RangeInfo; visitors: Row[]; currency: string }>(`${statsBase}/visitors?${list}${page ? `&offset=${page * 50}` : ""}`);
  const overview = useApi<Overview>(isPublic ? null : `${statsBase}/overview?${toSearch(q, { compare: "0" })}`);
  const c = overview.data?.current;
  const cur = report.data?.currency ?? meta?.site.currency ?? "USD";
  const tabs = [
    { value: "all" as const, label: "All" },
    ...(canSeeRevenue ? [{ value: "customers" as const, label: "Customers" }] : []),
    ...(goals.length ? [{ value: "goal" as const, label: "Reached a goal" }] : []),
  ];

  return (
    <div className="space-y-5">
      <Controls range={report.data?.range} />
      <Head title={c ? `${num(c.visitors, false)} ${c.visitors === 1 ? "person" : "people"} visited${canSeeRevenue && c.customers ? `, and ${num(c.customers, false)} paid` : ""}` : "Visitors"} sub={dates(overview.data?.range ?? report.data?.range)} filters />
      <SectionTabs section="visitors" />
      <Card className="p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Tabs size="md" tabs={tabs} value={tab} onChange={setTab} />
          {tab === "goal" && (
            <select className="input !w-auto max-w-48" aria-label="Goal" value={goal} onChange={(e) => setChosen(e.target.value)}>
              {goals.map((g) => <option key={g}>{g}</option>)}
            </select>
          )}
          <div className="relative min-w-[200px] flex-1 sm:ml-auto sm:max-w-xs">
            <Search className="absolute top-2.5 left-3 h-4 w-4 text-muted" />
            <input className="input pl-9" aria-label="Search visitors" placeholder="Name, email or id" value={typed} onChange={(e) => setTyped(e.target.value)} />
          </div>
        </div>
        <RangeNote range={report.data?.range} what="The list" />
        <Loaded of={report}>
          {(d) =>
            !d.visitors.length ? (
              <Empty title={page ? "No older visitors" : "No visitors match"} icon={<Users className="h-6 w-6" />}>{!page && "Try a longer time, or remove the search and filters."}</Empty>
            ) : (
              <Table
                caption="Visitors"
                head={
                  <>
                    <Th>Visitor</Th>
                    <Th className={WIDE}>First came from</Th>
                    {canSeeRevenue && <Th className={WIDE}>Status</Th>}
                    <Th right className={WIDE}>Visits</Th>
                    <Th right>Last seen</Th>
                    <Th className={WIDE}><span className="sr-only">Recordings</span></Th>
                    {canSeeRevenue && <Th right>Paid</Th>}
                  </>
                }
              >
                {d.visitors.map((v) => {
                  const name = visitorName(String(v.id), v.name);
                  const paid = Number(v.revenue) || 0;
                  return (
                    <Tr key={String(v.id)}>
                      <Td className="max-w-[11rem] sm:max-w-xs">
                        <Link href={`/visitors/${encodeURIComponent(String(v.id))}`} className="flex items-center gap-3 hover:underline">
                          <Avatar name={name} image={v.image} size={32} />
                          <span className="min-w-0">
                            <span className="block truncate">{name}</span>
                            <span className="flex items-center gap-1.5 truncate text-xs text-muted">
                              <Flag country={v.country} /> {v.email ? String(v.email) : String(v.city || countryName(v.country))} <DeviceIcon device={v.device} className="h-3 w-3 shrink-0" />
                            </span>
                          </span>
                        </Link>
                      </Td>
                      <Td className={WIDE}><span className="flex items-center gap-2"><Favicon domain={v.referrer_domain} /> {String(v.source || "Direct")}</span></Td>
                      {canSeeRevenue && <Td className={WIDE}>{Number(v.payments) || paid ? <Badge color="green">Customer</Badge> : <Badge>Visitor</Badge>}</Td>}
                      <Td right className={WIDE}>{num(Number(v.sessions), false)}</Td>
                      <Td right className="text-muted">{timeAgo(Number(v.last_seen))}</Td>
                      <Td right className={WIDE}><WatchLink find={{ visitor: String(v.id) }} /></Td>
                      {canSeeRevenue && <Td right className={cx(paid > 0 && "text-money")}>{paid ? money(paid, cur) : "–"}</Td>}
                    </Tr>
                  );
                })}
              </Table>
            )
          }
        </Loaded>
        <Pager page={page} more={(report.data?.visitors.length ?? 0) >= 50} onPage={(to) => setTurned({ list, page: to })} />
      </Card>
    </div>
  );
}

export default VisitorsPage;
