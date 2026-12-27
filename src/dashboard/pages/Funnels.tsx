import { Filter, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { RangeNote } from "../components/RangeNote";
import { SectionTabs } from "../components/SectionTabs";
import { Button, Card, Empty, ErrorBox, Field, Modal } from "../components/ui";
import { api, useApi, useLocalStorage } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { num, pct } from "../lib/format";
import { toSearch, useDashQuery } from "../lib/query";
import type { BreakdownRow, Funnel, FunnelResult, FunnelStep, RangeInfo } from "../lib/types";
import { FunnelSteps, PaymentHidden, stepName } from "../traffic/FunnelSteps";
import { biggestDrop, visitsOf } from "../traffic/lib";
import { BarRow, Controls, dates, Head, Loaded, Note, Panel, SourceName, useGoalVisits } from "../traffic/parts";

/** How often each source's visits reach the main goal. Sources with few visits say little, so they're left out. */
function GoalBySource() {
  const { statsBase } = useSite();
  const [q] = useDashQuery();
  const goal = useGoalVisits("source", q);
  const all = useApi<{ rows: BreakdownRow[] }>(goal ? `${statsBase}/breakdown/source?${toSearch(q, { limit: "50" })}` : null);
  if (!goal) return null;
  const rows = (all.data?.rows ?? [])
    .filter((r) => r.value !== "__unattributed__" && visitsOf(r) >= 20)
    .map((r) => ({ r, rate: Math.min(1, goal.of(r.value) / visitsOf(r)) }))
    .sort((a, b) => b.rate - a.rate)
    .slice(0, 8);
  return (
    <Panel title={`Visits that reached “${goal.goal}”`} sub="By source, with at least 20 visits">
      <Loaded of={all}>
        {() =>
          rows.length ? (
            <div className="space-y-1">
              {rows.map(({ r, rate }) => <BarRow key={r.value} label={<SourceName row={r} />} value={pct(rate)} part={rate / Math.max(rows[0].rate, 0.0001)} />)}
            </div>
          ) : (
            <p className="text-sm text-muted">Too few visits to compare</p>
          )
        }
      </Loaded>
    </Panel>
  );
}

function FunnelEditor({ funnel, onClose, onSaved }: { funnel: Funnel | null; onClose: () => void; onSaved: () => void }) {
  const { site, statsBase, meta } = useSite();
  const [q] = useDashQuery();
  const [name, setName] = useState(funnel?.name ?? "");
  const [steps, setSteps] = useState<FunnelStep[]>(funnel?.steps ?? [{ type: "page", value: "/", match: "equals" }, { type: "payment" }]);
  const [preview, setPreview] = useState<FunnelResult[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      const valid = steps.every((s) => s.type === "payment" || (s.value ?? "").trim());
      if (!valid) return;
      api<{ results: FunnelResult[] }>(`${statsBase}/funnels/preview?${toSearch(q)}`, { body: { steps } })
        .then((r) => setPreview(r.results))
        .catch(() => setPreview(null));
    }, 400);
    return () => clearTimeout(t);
  }, [steps, statsBase, q]);

  const update = (i: number, patch: Partial<FunnelStep>) => setSteps(steps.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      if (funnel) await api(`/api/sites/${site!.id}/funnels/${funnel.id}`, { method: "PATCH", body: { name, steps } });
      else await api(`/api/sites/${site!.id}/funnels`, { body: { name, steps } });
      onSaved();
      onClose();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={funnel ? "Edit funnel" : "New funnel"} wide>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="space-y-4">
          <Field label="Name">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="From the home page to a sale" />
          </Field>
          <div className="space-y-2">
            <div className="label">Steps</div>
            {steps.map((s, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                <span className="w-5 text-xs text-muted">{i + 1}.</span>
                <select className="input !w-28" value={s.type} onChange={(e) => update(i, { type: e.target.value as FunnelStep["type"] })}>
                  <option value="page">Page</option>
                  <option value="goal">Goal</option>
                  <option value="payment">Payment</option>
                </select>
                {s.type === "page" && (
                  <select className="input !w-32" value={s.match ?? "equals"} onChange={(e) => update(i, { match: e.target.value as FunnelStep["match"] })}>
                    <option value="equals">is</option>
                    <option value="starts_with">starts with</option>
                    <option value="contains">contains</option>
                  </select>
                )}
                {s.type === "page" && <input className="input min-w-0 flex-1" aria-label={`Step ${i + 1}`} value={s.value ?? ""} placeholder="/pricing" onChange={(e) => update(i, { value: e.target.value })} />}
                {s.type === "goal" && (
                  <>
                    <input className="input min-w-0 flex-1" aria-label={`Step ${i + 1}`} list="goal-names" value={s.value ?? ""} placeholder="signup" onChange={(e) => update(i, { value: e.target.value })} />
                  </>
                )}
                {s.type === "payment" && <span className="flex-1 text-sm text-muted">They paid</span>}
                <button className="rounded p-1.5 text-muted hover:bg-raised hover:text-warn" onClick={() => setSteps(steps.filter((_, j) => j !== i))} disabled={steps.length <= 1} aria-label={`Remove step ${i + 1}`}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            <datalist id="goal-names">
              {meta?.goals.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
            {steps.length < 10 && (
              <Button size="sm" variant="ghost" onClick={() => setSteps([...steps, { type: "page", value: "", match: "equals" }])}>
                <Plus className="h-3.5 w-3.5" /> Add step
              </Button>
            )}
          </div>
          <ErrorBox error={error} />
        </div>
        <div>
          <div className="label">With your real numbers</div>
          <div className="rounded-xl border border-line p-4">
            {preview ? (
              <>
                <FunnelSteps results={preview} currency={meta?.site.currency ?? "USD"} />
                <PaymentHidden steps={steps} />
              </>
            ) : (
              <p className="text-sm text-muted">Fill in the steps to see how many people got through</p>
            )}
          </div>
        </div>
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="money" loading={busy} onClick={save} disabled={!name.trim()}>
          Save funnel
        </Button>
      </div>
    </Modal>
  );
}

export function FunnelsPage() {
  const { statsBase, meta, role, isPublic, site, reloadMeta, canSeeRevenue } = useSite();
  const [q] = useDashQuery();
  const [editing, setEditing] = useState<Funnel | null | "new">(null);
  const [chosen, setChosen] = useLocalStorage<string | null>(`essy_funnel_${meta?.site.id}`, null);
  const [failed, setFailed] = useState<unknown>(null);
  const funnels = meta?.funnels ?? [];
  const funnel = funnels.find((f) => f.id === chosen) ?? funnels[0];
  const editable = !isPublic && canEdit(role);
  const report = useApi<{ range?: RangeInfo; results: FunnelResult[] }>(funnel ? `${statsBase}/funnels/${funnel.id}?${toSearch(q)}` : null);
  const results = report.data?.results ?? [];
  const first = results[0];
  const last = results.at(-1);
  const worst = biggestDrop(results);
  // Without money the results stop before the first payment step, so the last one isn't the end of the funnel.
  const cut = !canSeeRevenue && !!funnel?.steps.some((s) => s.type === "payment");
  const title = !funnel ? "Where people stop before they buy" : !first?.visitors ? funnel.name : worst !== null && worst > 0 ? `Most people leave before “${stepName(results[worst].step)}”` : `Nobody left on the way in “${funnel.name}”`;
  const remove = async () => {
    if (!funnel || !confirm(`Delete the funnel “${funnel.name}”?`)) return;
    setFailed(null);
    try {
      await api(`/api/sites/${site!.id}/funnels/${funnel.id}`, { method: "DELETE" });
      reloadMeta();
    } catch (e) {
      setFailed(e);
    }
  };
  return (
    <div className="space-y-5">
      <Controls range={report.data?.range}>
        {funnels.length > 1 && (
          <select className="input !w-auto max-w-56" aria-label="Funnel" value={funnel?.id} onChange={(e) => setChosen(e.target.value)}>
            {funnels.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        )}
        {editable && <Button onClick={() => setEditing("new")}><Plus className="h-4 w-4" /> New funnel</Button>}
      </Controls>
      <Head title={title} sub={first && last && !cut ? `${num(last.visitors, false)} of ${num(first.visitors, false)} people got to the end, ${dates(report.data?.range)}` : dates(report.data?.range)} filters />
      <SectionTabs section="funnels" />
      <ErrorBox error={failed} />
      {!funnel ? (
        <Card>
          <Empty title="No funnels yet" icon={<Filter className="h-6 w-6" />}>
            A funnel shows how many people go from one step to the next, such as your home page, your prices and then a payment.
            {editable && <span className="mt-3 block"><Button variant="primary" onClick={() => setEditing("new")}>Make a funnel</Button></span>}
          </Empty>
        </Card>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Panel
            title={funnel.name}
            right={
              editable && (
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(funnel)}>Edit</Button>
                  <Button size="sm" variant="ghost" onClick={remove} aria-label="Delete funnel"><Trash2 className="h-4 w-4" /></Button>
                </div>
              )
            }
          >
            <Loaded of={report}>
              {(d) => (first?.visitors ? <FunnelSteps results={d.results} currency={meta?.site.currency ?? "USD"} funnelId={funnel.id} /> : <Empty title="Nobody started this funnel in this period" />)}
            </Loaded>
            <PaymentHidden steps={funnel.steps} />
            <RangeNote range={report.data?.range} what="The funnel" />
          </Panel>
          <GoalBySource />
        </div>
      )}
      {funnel && <Note>A person counts once for each step, even if they come back</Note>}
      {editing && <FunnelEditor funnel={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={reloadMeta} />}
    </div>
  );
}

export default FunnelsPage;
