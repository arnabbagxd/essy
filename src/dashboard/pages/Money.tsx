import { ArrowRight, Wallet } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";
import { BreakdownPanel } from "../components/Breakdown";
import { RangeNote } from "../components/RangeNote";
import { SectionTabs } from "../components/SectionTabs";
import { Card, Empty, ErrorBox, Tabs } from "../components/ui";
import { useApi, type ApiState } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { change, money, num, pct } from "../lib/format";
import { toSearch, useDashQuery } from "../lib/query";
import type { BreakdownRow, Overview, RangeInfo } from "../lib/types";
import { byValue, share, sourceTotals } from "../traffic/lib";
import { hasMonthly, MonthlyChange, MonthlyDetails, useMonthly } from "../traffic/Monthly";
import { BarRow, Controls, dates, Head, Loaded, Panel, SourceName, StatStrip, type StatItem, Table, Td, Th, Tr, WIDE } from "../traffic/parts";

const GROUPS = [
  { value: "source", label: "Source" },
  { value: "channel", label: "Kind" },
  { value: "utm_campaign", label: "Campaign" },
  { value: "country", label: "Country" },
] as const;
type Group = (typeof GROUPS)[number]["value"];
interface LtvRow { value: string; meta: string | null; customers: number; revenue: number; avg_ltv: number; repeat_rate: number }
interface MonthlyRow { value: string; meta: string | null; mrr: number; subscribers: number; new_mrr: number; new_subscribers: number; churned_mrr: number }

export function MoneyPage() {
  const { statsBase, meta, isPublic, role } = useSite();
  const [q] = useDashQuery();
  const overview = useApi<Overview>(`${statsBase}/overview?${toSearch(q)}`);
  const channels = useApi<{ rows: BreakdownRow[] }>(`${statsBase}/breakdown/channel?${toSearch(q, { limit: "50" })}`);
  const ltv = useApi<{ rows: LtvRow[] }>(!isPublic || meta?.sections?.includes("revenue") ? `${statsBase}/ltv?${toSearch(q, { group: "channel" })}` : null);
  const monthly = useMonthly();
  const c = overview.data?.current;
  const p = overview.data?.previous;
  const cur = overview.data?.currency ?? meta?.site.currency ?? "USD";
  const totals = sourceTotals(channels.data?.rows ?? []);
  const newCustomers = ltv.data?.rows.reduce((n, r) => n + r.customers, 0);
  const value = ltv.data?.rows.reduce((n, r) => n + r.revenue, 0) ?? 0;
  const m = monthly.data && hasMonthly(monthly.data) ? monthly.data : undefined;
  const none = c && !c.payments && !c.refunds && !m;

  const stats: StatItem[] = c
    ? [
        ...(m ? [{ label: "Monthly recurring", value: money(m.summary.mrr, cur), green: true }] : [{ label: "Payments", value: num(c.payments, false), change: change(c.payments, p?.payments) }]),
        ...(newCustomers !== undefined
          ? [
              { label: "New customers", value: num(newCustomers, false), sub: `${num(c.customers, false)} people paid` },
              { label: "Customer value", value: newCustomers ? money(value / newCustomers, cur) : "–", sub: "What a new customer has paid so far" },
            ]
          : [{ label: "People who paid", value: num(c.customers, false), change: change(c.customers, p?.customers) }]),
        { label: "Money per visitor", value: money(c.revenue_per_visitor, cur, { cents: true }), change: change(c.revenue_per_visitor, p?.revenue_per_visitor) },
        ...(m
          ? [{ label: "Cancelled", value: num(m.summary.churned_subscribers, false), sub: m.summary.churn_rate === null ? undefined : `${pct(m.summary.churn_rate)} of subscribers` }]
          : [{ label: "Average payment", value: c.payments ? money((c.revenue + c.refunds) / c.payments, cur) : "–", change: change(c.payments ? (c.revenue + c.refunds) / c.payments : 0, p?.payments ? (p.revenue + p.refunds) / p.payments : null) }]),
      ]
    : [];
  const most = c ? Math.max(c.new_revenue, c.renewal_revenue, c.refunds, 1) : 1;

  return (
    <div className="space-y-5">
      <Controls range={overview.data?.range} />
      <Head
        title={!c ? "Money" : c.revenue > 0 ? `You earned ${money(c.revenue, cur)}${channels.data ? (totals.aiMoney > 0 ? `, and ${share(totals.aiMoney, c.revenue)} came from AI` : ", and none of it is matched to AI yet") : ""}` : "No money in this period"}
        sub={dates(overview.data?.range)}
        filters
      />
      <SectionTabs section="money" />
      <Loaded of={overview}>
        {() =>
          none ? (
            <Card>
              <Empty title="No payments in this period" icon={<Wallet className="h-6 w-6" />}>
                Try a longer time or remove the filters.
                {!isPublic && canEdit(role) && <> If you have made sales, <Link href="/settings/connections?open=payments" className="text-ink underline">connect your payment provider</Link>.</>}
              </Empty>
            </Card>
          ) : (
            <div className="space-y-5">
              <StatStrip items={stats} />
              <RangeNote range={overview.data?.range} what="With filters, money by source" />
              <div className="grid gap-5 lg:grid-cols-2">
                <Panel title={`What made up the ${money(c!.revenue, cur)}`} right={!isPublic && <Link href={`/money/payments?${toSearch(q)}`} className="flex items-center gap-1 text-sm underline">See payments <ArrowRight className="h-4 w-4" /></Link>}>
                  <div className="space-y-1">
                    <BarRow label="New and one-time payments" value={money(c!.new_revenue, cur)} part={c!.new_revenue / most} green />
                    <BarRow label="Renewals" value={money(c!.renewal_revenue, cur)} part={c!.renewal_revenue / most} green />
                    <BarRow label="Refunds" value={c!.refunds ? `−${money(c!.refunds, cur)}` : money(0, cur)} part={c!.refunds / most} warn />
                  </div>
                </Panel>
                {m && <MonthlyChange d={m} />}
              </div>
            </div>
          )
        }
      </Loaded>
      {monthly.error && <ErrorBox error={monthly.error} />}
      {!none && (
        <>
          <WhereFrom />
          <BreakdownPanel
            id="money-sources"
            title="Money in this period"
            tabs={[
              { key: "channel", label: "Kind", dim: "channel" },
              { key: "source", label: "Source", dim: "source" },
              { key: "campaign", label: "Campaign", dim: "utm_campaign" },
              { key: "country", label: "Country", dim: "country" },
              { key: "entry", label: "First page", dim: "entry_page" },
            ]}
          />
        </>
      )}
      {m && <MonthlyDetails d={m} />}
      {!isPublic && (
        <Link href={`/sources?${toSearch(q, { tab: "ads" })}`} className="inline-flex items-center gap-1 text-sm underline">
          Costs and profit are under Sources, Ads <ArrowRight className="h-4 w-4" />
        </Link>
      )}
    </div>
  );
}

/** Customers won and lost, by what first brought them. */
export function WhereFrom({ monthlyOnly }: { monthlyOnly?: boolean }) {
  const { statsBase, meta, isPublic } = useSite();
  const [q] = useDashQuery();
  const [group, setGroup] = useState<Group>("source");
  const shares = (s: "revenue" | "mrr") => !isPublic || !!meta?.sections?.includes(s);
  const ltv = useApi<{ currency: string; rows: LtvRow[] }>(shares("revenue") && !monthlyOnly ? `${statsBase}/ltv?${toSearch(q, { group })}` : null);
  const monthly = useApi<{ currency: string; rows: MonthlyRow[] }>(shares("mrr") ? `${statsBase}/mrr/breakdown?${toSearch(q, { group })}` : null);
  const cur = ltv.data?.currency ?? monthly.data?.currency ?? "USD";
  const rows = byValue(ltv.data?.rows ?? [], monthly.data?.rows ?? []);
  const plans = !!monthly.data?.rows.length;
  const main: Pick<ApiState<unknown>, "data" | "error" | "loading" | "reload"> = monthlyOnly ? monthly : ltv;
  return (
    <Panel
      title="What first brought your customers"
      sub="Customers who first paid in this period, and everything they paid since"
      right={<Tabs tabs={[...GROUPS]} value={group} onChange={setGroup} />}
    >
      <Loaded of={main}>
        {() =>
          !rows.length ? (
            <Empty title="No new customers in this period" />
          ) : (
            <Table
              caption="Customers by what first brought them"
              head={
                <>
                  <Th>{GROUPS.find((g) => g.value === group)!.label}</Th>
                  {plans && <Th right>Monthly recurring</Th>}
                  {monthlyOnly ? <Th right>Subscribers</Th> : <><Th right>New customers</Th><Th right className={WIDE}>They paid</Th><Th right>Customer value</Th><Th right className={WIDE} title="New customers who paid more than once">Paid again</Th></>}
                  {plans && <Th right className={WIDE}>New monthly</Th>}
                  {plans && <Th right className={WIDE}>Cancelled</Th>}
                </>
              }
            >
              {rows.map(({ value, a, b }) => (
                <Tr key={value}>
                  <Td className="max-w-[10rem] sm:max-w-xs"><SourceName dim={group} row={{ value, meta: a?.meta ?? b?.meta }} /></Td>
                  {plans && <Td right className={b?.mrr ? "text-money" : undefined}>{b?.mrr ? money(b.mrr, cur) : "–"}</Td>}
                  {monthlyOnly ? (
                    <Td right>{num(b?.subscribers ?? 0, false)}</Td>
                  ) : (
                    <>
                      <Td right>{num(a?.customers ?? 0, false)}</Td>
                      <Td right className={WIDE}>{a ? money(a.revenue, cur) : "–"}</Td>
                      <Td right>{a ? money(a.avg_ltv, cur) : "–"}</Td>
                      <Td right className={WIDE}>{a ? pct(a.repeat_rate, 0) : "–"}</Td>
                    </>
                  )}
                  {plans && <Td right className={WIDE}>{b?.new_mrr ? `+${money(b.new_mrr, cur)}` : "–"}</Td>}
                  {plans && <Td right className={WIDE}>{b?.churned_mrr ? `−${money(b.churned_mrr, cur)}` : "–"}</Td>}
                </Tr>
              ))}
            </Table>
          )
        }
      </Loaded>
    </Panel>
  );
}

export default MoneyPage;
