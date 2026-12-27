import { Star, Target } from "lucide-react";
import { useState } from "react";
import { useLocation } from "wouter";
import { RangeNote } from "../components/RangeNote";
import { WatchLink } from "../components/RecordingsLink";
import { SectionTabs } from "../components/SectionTabs";
import { Badge, Button, Card, cx, Empty, ErrorBox, Field, Modal } from "../components/ui";
import { api, useApi } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { money, num, pct } from "../lib/format";
import { addFilter, toSearch, useDashQuery } from "../lib/query";
import type { BreakdownRow, RangeInfo } from "../lib/types";
import { visitsOf } from "../traffic/lib";
import { BarRow, Controls, dates, Head, Loaded, Note, Panel, SourceName, StatStrip, Table, Td, Th, Tr, WIDE } from "../traffic/parts";
import { GoalCode } from "./settings/GoalCode";

type Rows = { range: RangeInfo; currency: string; rows: BreakdownRow[] };

export default function Goals() {
  const { statsBase, meta, isPublic, role, canSeeRevenue } = useSite();
  const [q] = useDashQuery();
  const [opened, setOpened] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const report = useApi<Rows>(`${statsBase}/breakdown/goal?${toSearch(q, { limit: "200" })}`);
  const rows = report.data?.rows ?? [];
  const cur = report.data?.currency ?? "USD";
  const main = meta?.site.kpiGoal ?? null;
  const lead = rows.find((r) => r.value === main) ?? rows[0];
  const row = rows.find((r) => r.value === opened);
  return (
    <div className="space-y-5">
      <Controls range={report.data?.range}>{!isPublic && canEdit(role) && <Button onClick={() => setAdding(true)}>Add a goal</Button>}</Controls>
      <Head title={lead ? `${num(lead.visitors, false)} ${lead.visitors === 1 ? "person" : "people"} reached “${lead.value}”` : "Goals"} sub={lead ? `${pct(lead.conversion_rate)} of visitors, ${dates(report.data?.range)}` : dates(report.data?.range)} filters />
      <SectionTabs section="funnels" />
      <Loaded of={report}>
        {(d) =>
          !d.rows.length ? (
            <Card>
              <Empty title={meta?.goals.length ? "No goal was reached in this period" : "No goals yet"} icon={<Target className="h-6 w-6" />}>
                {meta?.goals.length ? "Try a longer time or remove the filters." : "A goal is something you want visitors to do, such as signing up."}
                {!meta?.goals.length && !isPublic && canEdit(role) && <span className="mt-3 block"><Button variant="primary" onClick={() => setAdding(true)}>Add a goal</Button></span>}
              </Empty>
            </Card>
          ) : (
            <Panel>
              <Table
                caption="Goals"
                head={
                  <>
                    <Th>Goal</Th>
                    <Th right>People</Th>
                    <Th right className={WIDE}>Times</Th>
                    <Th right>Of visitors</Th>
                    {canSeeRevenue && <Th right title="Everything people who reached the goal paid in this period">They paid</Th>}
                    <Th className={WIDE}><span className="sr-only">Recordings</span></Th>
                  </>
                }
              >
                {d.rows.map((r) => (
                  <Tr key={r.value}>
                    <Td className="max-w-[11rem] sm:max-w-sm">
                      <button type="button" onClick={() => setOpened(r.value)} className="flex max-w-full items-center gap-2 text-left hover:underline">
                        <span className="truncate">{r.value}</span>
                        {r.value === main && <Badge color="green">Main goal</Badge>}
                      </button>
                    </Td>
                    <Td right>{num(r.visitors, false)}</Td>
                    <Td right className={WIDE}>{num(r.completions ?? 0, false)}</Td>
                    <Td right>{pct(r.conversion_rate)}</Td>
                    {canSeeRevenue && <Td right className={cx(r.revenue > 0 && "text-money")}>{r.revenue ? money(r.revenue, cur) : "–"}</Td>}
                    <Td right className={WIDE}><WatchLink find={{ goal: r.value }} /></Td>
                  </Tr>
                ))}
              </Table>
              <RangeNote range={d.range} what="This list" />
            </Panel>
          )
        }
      </Loaded>
      {canSeeRevenue && rows.length > 0 && <Note>“They paid” is everything those people paid in this period. It does not mean the goal made them pay.</Note>}
      {row && <GoalDetails goal={row} currency={cur} main={row.value === main} onClose={() => setOpened(null)} />}
      {adding && <AddGoal onClose={() => setAdding(false)} />}
    </div>
  );
}

function GoalDetails({ goal, currency, main, onClose }: { goal: BreakdownRow; currency: string; main: boolean; onClose: () => void }) {
  const { statsBase, site, role, isPublic, canSeeRevenue, reloadMeta, reloadSite } = useSite();
  const [q] = useDashQuery();
  const [, navigate] = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const props = useApi<{ properties: { key: string; values: { value: string; visitors: number }[] }[] }>(`${statsBase}/goals/${encodeURIComponent(goal.value)}/properties?${toSearch(q)}`);
  const reached = { ...q, filters: addFilter(q.filters, { dim: "goal", op: "is" as const, values: [goal.value] }) };
  const sources = useApi<Rows>(`${statsBase}/breakdown/source?${toSearch(reached, { limit: "8" })}`);
  const from = (sources.data?.rows ?? []).filter((r) => visitsOf(r) > 0);
  const setMain = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/sites/${site!.id}`, { method: "PATCH", body: { settings: { kpiGoal: main ? null : goal.value } } });
      reloadSite();
      reloadMeta();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={goal.value} wide>
      <div className="space-y-5">
        <StatStrip
          items={[
            { label: "People", value: num(goal.visitors, false) },
            { label: "Times", value: num(goal.completions ?? 0, false) },
            { label: "Of visitors", value: pct(goal.conversion_rate, 2) },
            ...(canSeeRevenue ? [{ label: "They paid", value: money(goal.revenue, currency), sub: `${num(goal.customers, false)} ${goal.customers === 1 ? "customer" : "customers"}`, green: goal.revenue > 0 }] : []),
          ]}
        />
        <div className="grid gap-5 md:grid-cols-2">
          <section>
            <h3 className="mb-2 text-sm">Where those visits came from</h3>
            <Loaded of={sources}>
              {() => (from.length ? <div className="space-y-1">{from.map((r) => <BarRow key={r.value} label={<SourceName row={r} />} value={num(visitsOf(r), false)} part={visitsOf(r) / visitsOf(from[0])} />)}</div> : <p className="text-sm text-muted">Not known for this period</p>)}
            </Loaded>
          </section>
          <section>
            <h3 className="mb-2 text-sm">Details sent with it</h3>
            <Loaded of={props}>
              {(d) =>
                !d.properties.length ? (
                  <p className="text-sm text-muted">Nothing was sent with this goal</p>
                ) : (
                  <div className="space-y-4">
                    {d.properties.map((p) => (
                      <div key={p.key}>
                        <p className="mb-1 text-xs text-muted">{p.key}</p>
                        {p.values.slice(0, 10).map((v) => <BarRow key={v.value} label={v.value} value={num(v.visitors, false)} part={v.visitors / Math.max(1, ...p.values.map((x) => x.visitors))} />)}
                      </div>
                    ))}
                  </div>
                )
              }
            </Loaded>
          </section>
        </div>
        <ErrorBox error={error} />
        <div className="flex flex-wrap items-center justify-end gap-2">
          <WatchLink find={{ goal: goal.value }} label="Watch these visits" className="mr-auto text-sm" />
          {!isPublic && canEdit(role) && <Button loading={busy} onClick={setMain}><Star className="h-4 w-4" /> {main ? "Stop using as main goal" : "Make this the main goal"}</Button>}
          <Button variant="primary" onClick={() => navigate(`/?${toSearch(reached)}`)}>See only these visits</Button>
        </div>
      </div>
    </Modal>
  );
}

function AddGoal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  return (
    <Modal open onClose={onClose} title="Add a goal" wide>
      <div className="space-y-4">
        <Field label="What should people do?">
          <input className="input" aria-label="Goal name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Sign up" autoFocus />
        </Field>
        <GoalCode name={name} />
        <p className="text-sm text-muted">The goal shows up here the first time someone reaches it. Payments count on their own.</p>
      </div>
    </Modal>
  );
}
