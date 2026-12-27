import { ChevronDown, ChevronRight, Link2, Search, Sparkles } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { Costs } from "../components/Costs";
import { InstallsCard } from "../components/Installs";
import { Profit } from "../components/Profit";
import { Button, Card, CopyButton, cx, Empty, Field, Modal, Tabs } from "../components/ui";
import { useApi } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { money, num } from "../lib/format";
import { addFilter, aiOnly, toSearch, useDashQuery, useParam } from "../lib/query";
import type { BreakdownRow, RangeInfo } from "../lib/types";
import { RangeNote } from "../components/RangeNote";
import { share, sourcePath, sourceTotals, taggedLink, visitsOf, withoutAi } from "../traffic/lib";
import { Controls, dates, Head, Loaded, Note, Panel, SourceName, StackBar, Table, Td, Th, Tr, useGoalVisits, WIDE } from "../traffic/parts";

type Rows = { range: RangeInfo; currency: string; rows: BreakdownRow[] };
const TABS = [
  { value: "sources", label: "Sources" },
  { value: "campaigns", label: "Campaigns" },
  { value: "search", label: "Search terms" },
  { value: "ads", label: "Ads" },
] as const;
type Tab = (typeof TABS)[number]["value"];

const perVisit = (r: BreakdownRow, cur: string) => (visitsOf(r) && r.revenue ? money(r.revenue / visitsOf(r), cur, { cents: true }) : "–");

export default function Sources() {
  const { canSeeRevenue } = useSite();
  const [asked, setTab] = useParam("tab");
  const tabs = TABS.filter((t) => t.value !== "ads" || canSeeRevenue);
  const tab: Tab = tabs.find((t) => t.value === asked)?.value ?? "sources";
  const [linking, setLinking] = useState(false);
  const nav = <Tabs size="md" tabs={[...tabs]} value={tab} onChange={(v) => setTab(v === "sources" ? undefined : v)} />;
  const button = (
    <Button onClick={() => setLinking(true)}>
      <Link2 className="h-4 w-4" /> Make a tagged link
    </Button>
  );
  return (
    <div className="space-y-5">
      {tab === "sources" && <AllSources nav={nav} button={button} />}
      {tab === "campaigns" && <Campaigns nav={nav} button={button} />}
      {tab === "search" && <SearchTerms nav={nav} />}
      {tab === "ads" && <Ads nav={nav} />}
      {linking && <LinkMaker onClose={() => setLinking(false)} />}
    </div>
  );
}

function AllSources({ nav, button }: { nav: ReactNode; button: ReactNode }) {
  const { statsBase, canSeeRevenue, isPublic } = useSite();
  const [q] = useDashQuery();
  const [open, setOpen] = useState(true);
  const channels = useApi<Rows>(`${statsBase}/breakdown/channel?${toSearch(q, { limit: "50" })}`);
  const all = useApi<Rows>(`${statsBase}/breakdown/source?${toSearch(q, { limit: "100" })}`);
  const aiQuery = aiOnly(q);
  const ai = useApi<Rows>(aiQuery ? `${statsBase}/breakdown/source?${toSearch(aiQuery, { limit: "50" })}` : null);
  const goal = useGoalVisits("source", q);
  const cur = channels.data?.currency ?? "USD";
  const t = sourceTotals(channels.data?.rows ?? []);
  const title = !channels.data
    ? "Where your visits come from"
    : !t.visits
      ? "No visits in this period"
      : !t.aiVisits
        ? "No visits from AI apps in this period"
        : `AI sends ${share(t.aiVisits, t.visits)} of your visits${canSeeRevenue && t.money > 0 ? ` and ${share(t.aiMoney, t.money)} of your money` : ""}`;
  const parts = (value: (r: BreakdownRow) => number) => {
    const shades = ["bg-ink", "bg-zinc-500", "bg-zinc-400", "bg-zinc-300 dark:bg-zinc-600"];
    // The same color for a kind of source in both bars, by its visits.
    const others = (channels.data?.rows ?? []).filter((r) => r.value !== "AI").sort((a, b) => visitsOf(b) - visitsOf(a));
    const rest = others.slice(3);
    return [
      { name: "AI apps", value: (channels.data?.rows ?? []).filter((r) => r.value === "AI").reduce((n, r) => n + value(r), 0), color: "bg-action" },
      ...others.slice(0, 3).map((r, i) => ({ name: r.value === "__unattributed__" ? "Unknown" : r.value || "Direct", value: value(r), color: shades[i] })),
      ...(rest.length ? [{ name: "Everything else", value: rest.reduce((n, r) => n + value(r), 0), color: shades[3] }] : []),
    ];
  };

  const cells = (r: BreakdownRow, goals?: number) => (
    <>
      <Td right>{num(visitsOf(r), false)}</Td>
      {goal && <Td right className={WIDE}>{num(goals ?? goal.of(r.value), false)}</Td>}
      {canSeeRevenue && (
        <>
          <Td right className={r.revenue > 0 ? "text-money" : undefined}>{r.revenue ? money(r.revenue, cur) : "–"}</Td>
          <Td right className={WIDE}>{perVisit(r, cur)}</Td>
        </>
      )}
    </>
  );
  const line = (r: BreakdownRow, inside?: boolean) => (
    <Tr key={`${inside}${r.value}`} className={inside ? "bg-raised" : undefined}>
      <Td className={cx("max-w-[11rem] sm:max-w-xs", inside && "pl-7")}>
        <Link href={`${sourcePath(r.value)}?${toSearch(q)}`} className="block hover:underline">
          <SourceName row={r} />
        </Link>
      </Td>
      {cells(r)}
      <Td right className="w-6">
        <Link href={`${sourcePath(r.value)}?${toSearch(q)}`} aria-label={`Open ${r.value || "Direct"}`}>
          <ChevronRight className="ml-auto h-4 w-4 text-muted" />
        </Link>
      </Td>
    </Tr>
  );

  return (
    <>
      <Controls range={channels.data?.range}>{button}</Controls>
      <Head title={title} sub={dates(channels.data?.range)} filters />
      {nav}
      <Loaded of={channels}>
        {() =>
          t.visits || t.money ? (
            <Card className="space-y-3 p-4 sm:p-5">
              <StackBar label="Visits" parts={parts(visitsOf)} format={(v) => num(v, false)} />
              {canSeeRevenue && t.money > 0 && <StackBar label="Money" parts={parts((r) => r.revenue)} format={(v) => money(v, cur)} />}
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                {parts(visitsOf).map((p) => (
                  <li key={p.name} className="flex items-center gap-2">
                    <span className={cx("h-2.5 w-2.5 rounded-sm", p.color)} /> {p.name}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null
        }
      </Loaded>
      <Loaded of={all}>
        {(d) => {
          const aiRows = (ai.data?.rows ?? []).filter((r) => r.value !== "__unattributed__");
          const { rows, unknown } = withoutAi(d.rows, aiRows);
          const group = aiRows.reduce((sum, r) => ({ ...sum, visitors: sum.visitors + r.visitors, sessions: (sum.sessions ?? 0) + visitsOf(r), revenue: sum.revenue + (r.revenue ?? 0) }), { value: "AI", visitors: 0, sessions: 0, revenue: 0 } as BreakdownRow);
          if (!d.rows.length) return <Card><Empty title="No visits in this period">Try a longer time, or remove the filters.</Empty></Card>;
          return (
            <Panel>
              <Table
                caption="Visits by source"
                head={
                  <>
                    <Th>Source</Th>
                    <Th right>Visits</Th>
                    {goal && <Th right className={cx(WIDE, "max-w-32 truncate")} title={`Visits that reached your main goal: ${goal.goal}`}>{goal.goal}</Th>}
                    {canSeeRevenue && <Th right>Money</Th>}
                    {canSeeRevenue && <Th right className={WIDE}>Money per visit</Th>}
                    <Th><span className="sr-only">Open</span></Th>
                  </>
                }
              >
                {aiRows.length > 0 && (
                  <>
                    <Tr>
                      <Td>
                        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex items-center gap-2">
                          <Sparkles className="h-4 w-4 text-money" /> AI apps
                          <ChevronDown className={cx("h-4 w-4 text-muted transition-transform", !open && "-rotate-90")} />
                        </button>
                      </Td>
                      {cells(group, goal ? aiRows.reduce((n, r) => n + goal.of(r.value), 0) : undefined)}
                      <Td />
                    </Tr>
                    {open && aiRows.map((r) => line(r, true))}
                  </>
                )}
                {rows.map((r) => line(r))}
                {canSeeRevenue && !!unknown?.revenue && (
                  <Tr>
                    <Td>
                      Unknown
                      <span className="block text-xs text-muted">
                        Payments we could not match to a visit
                        {!isPublic && (
                          <>
                            {" · "}
                            <Link href={`/money/payments?${toSearch({ ...q, filters: [] })}`} className="text-ink underline">
                              See why
                            </Link>
                          </>
                        )}
                      </span>
                    </Td>
                    <Td right>–</Td>
                    {goal && <Td right className={WIDE}>–</Td>}
                    <Td right>{money(unknown.revenue, cur)}</Td>
                    <Td right className={WIDE}>–</Td>
                    <Td />
                  </Tr>
                )}
              </Table>
              <RangeNote range={d.range} what="This list" />
            </Panel>
          );
        }}
      </Loaded>
      <Note>Clicks from Google's AI answers are counted under Google, because Google does not separate them. Some AI apps hide where a visitor came from, and those visits are counted under Direct.</Note>
    </>
  );
}

function Campaigns({ nav, button }: { nav: ReactNode; button: ReactNode }) {
  const { statsBase, canSeeRevenue } = useSite();
  const [q, setQ] = useDashQuery();
  const [by, setBy] = useState<"utm_campaign" | "utm_source" | "utm_medium" | "utm_term" | "utm_content" | "ref">("utm_campaign");
  const report = useApi<Rows>(`${statsBase}/breakdown/${by}?${toSearch(q, { limit: "100" })}`);
  const goal = useGoalVisits(by, q);
  const cur = report.data?.currency ?? "USD";
  // Visits without a tag aren't a campaign.
  const rows = (report.data?.rows ?? []).filter((r) => r.value && r.value !== "__unattributed__");
  const best = canSeeRevenue ? [...rows].sort((a, b) => b.revenue - a.revenue)[0] : undefined;
  const label = by === "utm_campaign" ? "Campaign" : "Tag";
  return (
    <>
      <Controls range={report.data?.range}>{button}</Controls>
      <Head title={by === "utm_campaign" && best && best.revenue > 0 ? `${best.value} brought the most money: ${money(best.revenue, cur)}` : rows.length ? "What your tagged links brought" : "Campaigns"} sub={dates(report.data?.range)} filters />
      {nav}
      <Loaded of={report}>
        {() => (
          <Panel
            title="Tagged links"
            right={
              <select className="input !w-auto" aria-label="Group by" value={by} onChange={(e) => setBy(e.target.value as typeof by)}>
                <option value="utm_campaign">By campaign</option>
                <option value="utm_source">By source tag</option>
                <option value="utm_medium">By medium tag</option>
                <option value="utm_term">By term tag</option>
                <option value="utm_content">By content tag</option>
                <option value="ref">By ref tag</option>
              </select>
            }
          >
            {!rows.length ? (
              <Empty title="No visits from tagged links" icon={<Link2 className="h-6 w-6" />}>
                Add a tag to the links you share in emails, ads and posts. Then you see what each one brought.
              </Empty>
            ) : (
              <Table
                caption="Visits by tag"
                head={
                  <>
                    <Th>{label}</Th>
                    <Th right>Visits</Th>
                    {goal && <Th right className={WIDE} title={`Visits that reached your main goal: ${goal.goal}`}>{goal.goal}</Th>}
                    {canSeeRevenue && <Th right>Money</Th>}
                    {canSeeRevenue && <Th right className={WIDE}>Per visit</Th>}
                  </>
                }
              >
                {rows.map((r) => (
                  <Tr key={r.value}>
                    <Td className="max-w-[12rem] sm:max-w-sm">
                      <button type="button" className="block max-w-full truncate text-left hover:underline" title={`Show only ${r.value}`} onClick={() => setQ({ filters: addFilter(q.filters, { dim: by, op: "is", values: [r.value] }) })}>
                        {r.value}
                      </button>
                    </Td>
                    <Td right>{num(visitsOf(r), false)}</Td>
                    {goal && <Td right className={WIDE}>{num(goal.of(r.value), false)}</Td>}
                    {canSeeRevenue && <Td right className={r.revenue > 0 ? "text-money" : undefined}>{r.revenue ? money(r.revenue, cur) : "–"}</Td>}
                    {canSeeRevenue && <Td right className={WIDE}>{perVisit(r, cur)}</Td>}
                  </Tr>
                ))}
              </Table>
            )}
            <RangeNote range={report.data?.range} what="This list" />
          </Panel>
        )}
      </Loaded>
    </>
  );
}

function SearchTerms({ nav }: { nav: ReactNode }) {
  const { statsBase, meta, role, isPublic, canSeeRevenue } = useSite();
  const [q, setQ] = useDashQuery();
  const [sort, setSort] = useState<"clicks" | "impressions" | "revenue">("clicks");
  const on = !!meta?.searchConsole;
  const report = useApi<{ range: RangeInfo; currency: string; rows: { query: string; page: string; clicks: number; impressions: number; position: number; revenue?: number }[] }>(
    on && !q.filters.length ? `${statsBase}/search-keywords?${toSearch(q, { limit: "100", sort })}` : null,
  );
  const cur = report.data?.currency ?? "USD";
  // Seen often, and on the first page or just behind it: a better place would bring clicks soonest.
  const room = [...(report.data?.rows ?? [])].filter((r) => r.position > 3 && r.position <= 20).sort((a, b) => b.impressions - a.impressions)[0];
  const top = report.data?.rows[0];
  return (
    <>
      <Controls range={report.data?.range} />
      <Head title={top && sort === "clicks" ? `Most people found you by searching “${top.query}”` : "What people searched for on Google"} sub={dates(report.data?.range)} />
      {nav}
      {!on ? (
        <Card>
          <Empty title="Google Search Console isn't connected" icon={<Search className="h-6 w-6" />}>
            It tells you what people typed into Google before they came to you.
            {!isPublic && canEdit(role) && (
              <span className="mt-3 block">
                <Link href="/settings/connections?open=search" className="text-ink underline">Connect it in Settings</Link>
              </span>
            )}
          </Empty>
        </Card>
      ) : q.filters.length ? (
        <Card>
          <Empty title="Search terms can't be filtered">
            Google doesn't say who searched.
            <span className="mt-3 block">
              <Button size="sm" onClick={() => setQ({ filters: [] })}>Remove the filters</Button>
            </span>
          </Empty>
        </Card>
      ) : (
        <Loaded of={report}>
          {(d) =>
            !d.rows.length ? (
              <Card><Empty title="No search data for this period" icon={<Search className="h-6 w-6" />}>Google's numbers arrive 2 to 3 days late.</Empty></Card>
            ) : (
              <div className="space-y-5">
                {room && (
                  <Card className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4 text-sm">
                    <span className="h-2 w-2 rounded-full bg-warn-dot" />
                    <span className="min-w-0 flex-1 basis-64 break-words">
                      “{room.query}” has room to grow: seen {num(room.impressions, false)} times at place {room.position.toFixed(0)}, with {num(room.clicks, false)} {room.clicks === 1 ? "click" : "clicks"}
                    </span>
                    {!isPublic && <Link href="/fixes" className="underline">See your fixes</Link>}
                  </Card>
                )}
                <Panel
                  right={
                    <select className="input !w-auto" aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
                      <option value="clicks">Most clicks</option>
                      <option value="impressions">Most views</option>
                      {canSeeRevenue && <option value="revenue">Most money</option>}
                    </select>
                  }
                >
                  <Table
                    caption="Search terms"
                    head={
                      <>
                        <Th>Search term</Th>
                        <Th className={WIDE}>Top page</Th>
                        <Th right>Clicks</Th>
                        <Th right className={WIDE}>Views</Th>
                        <Th right title="1 is the first result">Position</Th>
                        {canSeeRevenue && <Th right>Estimated money</Th>}
                      </>
                    }
                  >
                    {d.rows.map((r) => (
                      <Tr key={r.query}>
                        <Td className="max-w-[10rem] break-words sm:max-w-xs">{r.query}</Td>
                        <Td className={cx(WIDE, "max-w-48 truncate text-muted")} title={r.page}>{r.page}</Td>
                        <Td right>{num(r.clicks, false)}</Td>
                        <Td right className={WIDE}>{num(r.impressions, false)}</Td>
                        <Td right>{r.position.toFixed(1)}</Td>
                        {canSeeRevenue && <Td right className={r.revenue ? "text-money" : undefined}>{r.revenue ? money(r.revenue, cur) : "–"}</Td>}
                      </Tr>
                    ))}
                  </Table>
                </Panel>
                <Note>
                  {canSeeRevenue && "Google doesn't say who paid, so money is estimated from the pages each search led to. "}
                  Google's numbers arrive 2 to 3 days late.
                </Note>
              </div>
            )
          }
        </Loaded>
      )}
    </>
  );
}

function Ads({ nav }: { nav: ReactNode }) {
  const { meta, site, role, isPublic, reloadMeta } = useSite();
  const [version, setVersion] = useState(0);
  return (
    <>
      <Controls />
      <Head title="Did your ads pay for themselves?" sub="What you spent, next to the money it brought" filters />
      {nav}
      {!meta?.showCosts && (
        <Card>
          <Empty title="No costs yet">
            Connect Google Ads or Meta Ads{canEdit(role) && !isPublic ? <> in <Link href="/settings/connections?open=ads" className="text-ink underline">Settings</Link></> : ""}, or add what you spent below.
          </Empty>
        </Card>
      )}
      <Profit version={version} />
      <Costs
        key={site?.id}
        onChange={() => {
          setVersion((v) => v + 1);
          reloadMeta();
        }}
      />
      {meta?.installs && <InstallsCard />}
      <Note>Profit here is money earned less these costs. It does not include your other costs.</Note>
    </>
  );
}

function LinkMaker({ onClose }: { onClose: () => void }) {
  const { meta } = useSite();
  const [address, setAddress] = useState(meta ? `https://${meta.site.domain}/` : "");
  const [source, setSource] = useState("");
  const [medium, setMedium] = useState("");
  const [campaign, setCampaign] = useState("");
  const link = taggedLink(address, { source, medium, campaign });
  return (
    <Modal open onClose={onClose} title="Make a tagged link">
      <div className="space-y-4">
        <p className="text-sm text-muted">Share this link instead of your normal one, and see how many visits it brought.</p>
        <Field label="Page"><input className="input" aria-label="Page" value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
        <Field label="Where you share it"><input className="input" aria-label="Where you share it" placeholder="newsletter" value={source} onChange={(e) => setSource(e.target.value)} autoFocus /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Campaign (optional)"><input className="input" aria-label="Campaign" placeholder="january-sale" value={campaign} onChange={(e) => setCampaign(e.target.value)} /></Field>
          <Field label="Kind of link (optional)"><input className="input" aria-label="Kind of link" placeholder="email" value={medium} onChange={(e) => setMedium(e.target.value)} /></Field>
        </div>
        {link ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg bg-raised p-3">
            <code className="min-w-0 flex-1 basis-48 text-sm break-all">{link}</code>
            <CopyButton text={link} />
          </div>
        ) : (
          <p className="text-sm text-muted">{source.trim() ? "That page isn't a web address" : "Say where you share it to get the link"}</p>
        )}
      </div>
    </Modal>
  );
}
