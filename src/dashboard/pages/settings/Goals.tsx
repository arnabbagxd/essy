import { useState } from "react";
import { Target } from "lucide-react";
import { Button, CodeBlock, Empty, ErrorBox, Field, Loading, Section } from "../../components/ui";
import { useApi } from "../../lib/api";
import { useSite } from "../../lib/context";
import { num } from "../../lib/format";
import type { BreakdownRow, Site } from "../../lib/types";
import { GoalCode } from "./GoalCode";
import { PageHead, SaveRow, useSave } from "./shared";

export function GoalSettings({ site }: { site: Site }) {
  const { meta, statsBase } = useSite();
  const list = useApi<{ rows: BreakdownRow[] }>(`${statsBase}/breakdown/goal?period=30d&limit=100&sort=visitors`);
  const [main, setMain] = useState(site.settings.kpiGoal ?? "");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const { busy, saved, error, save } = useSave(site);
  const recent = new Map((list.data?.rows ?? []).map((r) => [r.value, r]));
  const names = [...new Set([...recent.keys(), ...(meta?.goals ?? [])])];
  return (
    <>
      <PageHead title="Goals">What you want visitors to do. Payments count on their own, so they don't need a goal.</PageHead>
      <Section title="Your goals" description="A goal shows up here the first time your website reports it." actions={!adding && <Button onClick={() => setAdding(true)}>Add goal</Button>}>
        <ErrorBox error={list.error} />
        {list.loading && !list.data ? (
          <Loading />
        ) : !names.length ? (
          <Empty title="No goals yet" icon={<Target className="h-6 w-6" />}>
            Add one to see which pages and AI tools bring sign-ups or enquiries.
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-[13px] text-muted">
                <tr>
                  <th className="pb-2 font-medium">Goal</th>
                  <th className="pb-2 text-right font-medium">Times, last 30 days</th>
                  <th className="pb-2 pl-4 text-right font-medium">People</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {names.map((g) => (
                  <tr key={g}>
                    <td className="py-2.5 break-all">
                      {g}
                      {g === site.settings.kpiGoal && <span className="ml-2 text-[13px] text-muted">Main goal</span>}
                    </td>
                    <td className="py-2.5 text-right tabular">{num(recent.get(g)?.completions ?? 0, false)}</td>
                    <td className="py-2.5 pl-4 text-right tabular">{num(recent.get(g)?.visitors ?? 0, false)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {adding && (
          <div className="mt-5 space-y-4 border-t border-line pt-5">
            <Field label="What do you want to count?" help="A short name, for example signup or book a call.">
              <input className="input max-w-sm" aria-label="Goal name" value={name} onChange={(e) => setName(e.target.value)} placeholder="signup" autoFocus />
            </Field>
            <GoalCode name={name} />
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={() => setAdding(false)}>Close</Button>
              <span className="text-[13px] text-muted">Nothing is saved in Essy: the goal appears after it first happens.</span>
            </div>
          </div>
        )}
      </Section>
      <Section title="Main goal" description="Shown next to visits and money on Overview.">
        <input className="input max-w-sm" aria-label="Main goal" list="main-goals" value={main} onChange={(e) => setMain(e.target.value)} placeholder="signup" />
        <datalist id="main-goals">
          {names.map((g) => (
            <option key={g} value={g} />
          ))}
        </datalist>
        <SaveRow busy={busy} saved={saved} error={error} onSave={() => save({ settings: { kpiGoal: main.trim() || null } })} />
      </Section>
      <Section title="More ways to count" description="For whoever builds your website.">
        <p className="mb-2 text-sm text-muted">Count when a part of the page scrolls into view:</p>
        <CodeBlock code={`<section data-essy-scroll="pricing_seen">...</section>`} />
        <p className="mt-4 mb-2 text-sm text-muted">Tell Essy who is signed in, so you see a name in Visitors. Only do this if your privacy policy allows it:</p>
        <CodeBlock code={`essy("identify", { user_id: "usr_123", name: "Jane Doe", email: "jane@example.com", plan: "pro" });`} />
      </Section>
    </>
  );
}
