import { Repeat } from "lucide-react";
import { Link } from "wouter";
import { MrrChart, type MrrChartPoint } from "../components/Chart";
import { Empty } from "../components/ui";
import { useApi } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { money, num, pct } from "../lib/format";
import { toSearch, useDashQuery } from "../lib/query";
import type { RangeInfo } from "../lib/types";
import { BarRow, Note, Panel, StatStrip } from "./parts";

export interface MonthlyReport {
  range: RangeInfo;
  currency: string;
  interval: string;
  summary: {
    mrr: number;
    arr: number;
    subscribers: number;
    arpu: number;
    mrr_start: number;
    subscribers_start: number;
    net_change: number;
    churn_rate: number | null;
    revenue_churn_rate: number | null;
    net_revenue_retention: number | null;
    assumed_interval: number;
    new: number;
    expansion: number;
    reactivation: number;
    contraction: number;
    churn: number;
    new_subscribers: number;
    churned_subscribers: number;
  };
  timeseries: MrrChartPoint[];
}

/** Monthly recurring money. Nothing is asked for on a share link that doesn't share it. */
export function useMonthly() {
  const { statsBase, meta, isPublic, canSeeRevenue } = useSite();
  const [q] = useDashQuery();
  const shared = canSeeRevenue && (!isPublic || !!meta?.sections?.includes("mrr"));
  return { shared, ...useApi<MonthlyReport>(shared ? `${statsBase}/mrr?${toSearch(q)}` : null) };
}

const signed = (v: number, cur: string) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${money(Math.abs(v), cur)}`;
const rate = (v: number | null) => (v === null ? "–" : pct(v, 1));
export const hasMonthly = ({ summary: s }: MonthlyReport) => !!(s.mrr || s.mrr_start || s.new || s.churn || s.reactivation);

export function MonthlyChange({ d }: { d: MonthlyReport }) {
  const s = d.summary;
  const max = Math.max(s.mrr, s.mrr_start, 1);
  const moves = [
    { label: "New plans", v: s.new },
    { label: "Upgrades", v: s.expansion },
    { label: "Came back", v: s.reactivation },
    { label: "Downgrades", v: s.contraction },
    { label: "Cancelled", v: s.churn },
  ];
  return (
    <Panel title="What changed your monthly money">
      <div className="space-y-1">
        <BarRow label="Start" value={money(s.mrr_start, d.currency)} part={s.mrr_start / max} />
        {moves.map((m) => (
          <BarRow key={m.label} label={m.label} value={signed(m.v, d.currency)} part={Math.abs(m.v) / max} green={m.v > 0} warn={m.v < 0} />
        ))}
        <BarRow label="Now" value={money(s.mrr, d.currency)} part={s.mrr / max} />
      </div>
    </Panel>
  );
}

export function MonthlyDetails({ d }: { d: MonthlyReport }) {
  const s = d.summary;
  const cur = d.currency;
  return (
    <div className="space-y-5">
      <StatStrip
        items={[
          { label: "Monthly recurring", value: money(s.mrr, cur), sub: `${signed(s.net_change, cur)} in this period`, green: true },
          { label: "Yearly at this pace", value: money(s.arr, cur), sub: "Monthly recurring × 12" },
          { label: "Subscribers", value: num(s.subscribers, false), sub: `${num(s.new_subscribers, false)} new, ${num(s.churned_subscribers, false)} cancelled` },
          { label: "Each subscriber pays", value: money(s.arpu, cur), sub: "A month, on average" },
        ]}
      />
      <Panel title="Monthly money over time" sub="The line is what you earn each month. The bars are what changed it">
        <MrrChart points={d.timeseries} interval={d.interval} currency={cur} />
      </Panel>
      <StatStrip
        items={[
          { label: "Subscribers who cancelled", value: rate(s.churn_rate), sub: `Of ${num(s.subscribers_start, false)} at the start` },
          { label: "Monthly money lost", value: rate(s.revenue_churn_rate), sub: "Cancelled and downgraded" },
          { label: "Monthly money kept", value: rate(s.net_revenue_retention), sub: "From subscribers at the start, with upgrades" },
        ]}
      />
      <Note>
        A payment is spread over the time it pays for. A plan counts as cancelled when a renewal is more than 7 days late.
        {s.assumed_interval > 0 && ` ${s.assumed_interval} ${s.assumed_interval === 1 ? "plan has" : "plans have"} one payment and no billing time from the provider, so monthly is assumed until the next one.`}
      </Note>
    </div>
  );
}

export function NoMonthly() {
  const { isPublic, role } = useSite();
  return (
    <Empty title="No subscriptions yet" icon={<Repeat className="h-6 w-6" />}>
      Monthly money is counted from subscription payments.
      {!isPublic && canEdit(role) && (
        <>
          {" "}
          <Link href="/settings/connections?open=payments" className="text-ink underline">Connect your payment provider</Link>, or send subscription_id and interval with the Payments API.
        </>
      )}
    </Empty>
  );
}
