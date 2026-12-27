import { Check } from "lucide-react";
import { useState } from "react";
import { Button, Card, ErrorBox, Field, Loading, Section } from "../../components/ui";
import { api, useApi } from "../../lib/api";
import { useAuth } from "../../lib/context";
import { dateTime, num } from "../../lib/format";
import { PageHead, put } from "./shared";

interface Answer {
  plan: { active: boolean; fixes_left: number; fixes_total: number; renews_at: number | null; trial: boolean } | null;
  pro_open: boolean;
}

/** Pages where people pay open only at an https address. */
export const isHttps = (address: unknown): address is string => {
  try {
    return typeof address === "string" && new URL(address).protocol === "https:";
  } catch {
    return false;
  }
};

const FREE = ["Every report, with nothing hidden", "Visitors, recordings and heatmaps", "AI bots and Google's search numbers", "AI answers, with your own DataForSEO login", "A list of what to fix, with steps to do it yourself"];
const PRO = ["Essy writes the fix for you", "Published after you approve it, with undo"];

function List({ title, items, current }: { title: string; items: string[]; current: boolean }) {
  return (
    <Card className={current ? "border-ink p-5" : "p-5"}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-base font-semibold">{title}</h3>
        {current && <span className="text-[13px] text-muted">Your plan</span>}
      </div>
      <ul className="mt-4 space-y-2.5 text-sm">
        {items.map((x) => (
          <li key={x} className="flex gap-2.5">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-money" aria-hidden /> {x}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function PlanSettings() {
  const { user } = useAuth();
  const { data, error, loading, setData } = useApi<Answer>(user?.is_admin ? "/api/plan" : null);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  const plan = data?.plan ?? null;
  const active = !!plan?.active;
  const change = async (method: "PUT" | "DELETE") => {
    setBusy(true);
    setProblem(null);
    try {
      setData(method === "PUT" ? await put<Answer>("/api/plan", { key: key.trim() }) : await api<Answer>("/api/plan", { method }));
      setKey("");
    } catch (err) {
      setProblem(err);
    } finally {
      setBusy(false);
    }
  };
  const billing = async (what: "checkout" | "portal") => {
    setBusy(true);
    setProblem(null);
    try {
      const { url } = await api<{ url: string }>(`/api/plan/${what}`, { body: {} });
      if (!isHttps(url)) throw new Error("Essy got an address it doesn't trust, so it wasn't opened.");
      window.location.assign(url);
    } catch (err) {
      setProblem(err);
      setBusy(false);
    }
  };
  return (
    <>
      <PageHead title={active ? "Essy Pro is on" : "Plan"}>Tracking is free. Pro is for when you want things fixed for you.</PageHead>
      <div className="grid gap-4 sm:grid-cols-2">
        <List title="Free" items={FREE} current={!!data && !active} />
        <List title="Pro" items={PRO} current={active} />
      </div>
      {!user?.is_admin ? (
        <p className="text-sm text-muted">Only the person who runs this copy of Essy can see or change its plan.</p>
      ) : loading && !data ? (
        <Loading />
      ) : error ? (
        <ErrorBox error={error} />
      ) : (
        <>
          {active && plan && (
            <Section title="Fixes written by Essy">
              <div className="flex justify-between gap-3 text-sm">
                <span>
                  {num(plan.fixes_total - plan.fixes_left, false)} of {num(plan.fixes_total, false)} used{plan.trial ? ", in your trial" : ""}
                </span>
                {plan.renews_at && <span className="text-muted">Starts again {dateTime(plan.renews_at)}</span>}
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-bar">
                <div className="h-full bg-ink" style={{ width: `${plan.fixes_total > 0 ? Math.min(100, ((plan.fixes_total - plan.fixes_left) / plan.fixes_total) * 100) : 0}%` }} />
              </div>
              <p className="mt-3 text-[13px] text-muted">Fixes you make yourself never count.</p>
            </Section>
          )}
          {data?.pro_open && (
            <Section title={active && !plan?.trial ? "Your subscription" : "Get Pro"} description={active && !plan?.trial ? "Change how you pay, see bills or cancel." : "You see the price before you pay."}>
              <Button variant={active && !plan?.trial ? "secondary" : "money"} disabled={busy} onClick={() => void billing(active && !plan?.trial ? "portal" : "checkout")}>
                {active && !plan?.trial ? "Manage subscription" : "Continue to payment"}
              </Button>
            </Section>
          )}
          <Section
            title="Pro key"
            description={
              data?.pro_open
                ? "Paste the key you got for Essy Pro. It is stored on your own server and never shown again. When you ask for a fix, Essy Pro gets that page's public text and numbers, and nothing about your visitors or customers."
                : "Essy Pro isn't open yet, so there is nothing to buy. Everything in Free works without it."
            }
          >
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void change("PUT");
              }}
            >
              <div className="min-w-0 flex-1 basis-60">
                <Field label="Key">
                  <input className="input" type="password" autoComplete="off" aria-label="Pro key" value={key} disabled={!data?.pro_open} onChange={(e) => setKey(e.target.value)} />
                </Field>
              </div>
              <Button type="submit" variant="primary" loading={busy} disabled={!data?.pro_open || !key.trim()}>
                Save key
              </Button>
            </form>
            <div className="mt-3">
              <ErrorBox error={problem} />
            </div>
            {plan && (
              <Button size="sm" className="mt-3" disabled={busy} onClick={() => confirm("Remove the Pro key from this copy of Essy? Fixes you already made stay.") && void change("DELETE")}>
                Remove key
              </Button>
            )}
          </Section>
        </>
      )}
    </>
  );
}
