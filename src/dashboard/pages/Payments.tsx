import { CreditCard } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";
import { SetByHand, type Sale } from "../components/ByHand";
import { ErasePerson } from "../components/ErasePerson";
import { RangeNote } from "../components/RangeNote";
import { WatchLink } from "../components/RecordingsLink";
import { SectionTabs } from "../components/SectionTabs";
import { NoSource, TracedCard } from "../components/Traced";
import { Badge, cx, Empty, Favicon, Flag } from "../components/ui";
import { useApi } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { dateTime, money, num, visitorName } from "../lib/format";
import { toSearch, useDashQuery } from "../lib/query";
import type { Overview, RangeInfo, Row } from "../lib/types";
import { Controls, dates, Head, Loaded, Pager, Panel, Table, Td, Th, Tr } from "../traffic/parts";

const TYPES: Record<string, string> = { refund: "Refund", renewal: "Renewal", subscription: "New plan", new: "New", one_time: "One-time", payment: "Payment" };
const typeName = (t: string) => TYPES[t] ?? t.charAt(0).toUpperCase() + t.slice(1).replace(/_/g, " ");

export default function Payments() {
  const { statsBase, meta, isPublic, role } = useSite();
  const [q] = useDashQuery();
  // Raised when someone sets a sale's source by hand, so that the matched part loads again.
  const [version, setVersion] = useState(0);
  const overview = useApi<Overview>(`${statsBase}/overview?${toSearch(q, { compare: "0" })}`);
  const traced = useApi<{ rate: number | null }>(isPublic ? null : `${statsBase}/traced?${toSearch({ ...q, filters: [] }, { v: version ? String(version) : undefined })}`);
  const c = overview.data?.current;
  const cur = overview.data?.currency ?? meta?.site.currency ?? "USD";
  const rate = traced.data?.rate;
  return (
    <div className="space-y-5">
      <Controls range={overview.data?.range} />
      {/* Rounded down: 100% only when nothing is missing. */}
      <Head title={rate === null || rate === undefined ? "Payments" : `${Math.floor(rate * 100 + 1e-9)}% of your money is matched to a visit`} sub={dates(overview.data?.range)} filters />
      <SectionTabs section="money" />
      {!isPublic && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <TracedCard key={version} />
          <Panel title="In this period">
            <dl className="divide-y divide-line text-sm [&>div]:flex [&>div]:justify-between [&>div]:gap-3 [&>div]:py-2.5">
              <div><dt className="text-muted">Payments</dt><dd className="tabular">{c ? num(c.payments, false) : "–"}</dd></div>
              <div><dt className="text-muted">Refunds</dt><dd className="tabular">{c ? (c.refunds ? `−${money(c.refunds, cur)}` : money(0, cur)) : "–"}</dd></div>
              <div><dt className="text-muted">Shown in</dt><dd>{cur}</dd></div>
            </dl>
            <p className="mt-2 text-sm text-muted">Payments in other currencies are changed to {cur}. The first amount is under each one.</p>
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <Link href="/health" className="underline">Check the connection</Link>
              {canEdit(role) && <Link href="/settings/connections?open=payments" className="underline">Payment providers</Link>}
            </p>
          </Panel>
        </div>
      )}
      <PaymentsTable onChanged={() => setVersion((v) => v + 1)} />
    </div>
  );
}

export function PaymentsTable({ onChanged }: { onChanged?: () => void }) {
  const { statsBase, meta, isPublic, role } = useSite();
  const [q] = useDashQuery();
  const list = toSearch(q);
  // Other dates or filters start with their first page.
  const [turned, setTurned] = useState({ list, page: 0 });
  const page = turned.list === list ? turned.page : 0;
  const report = useApi<{ range: RangeInfo; currency: string; payments: Row[] }>(`${statsBase}/payments?${toSearch(q, { offset: page ? String(page * 50) : undefined })}`);
  const cur = report.data?.currency ?? "USD";
  const changed = () => {
    report.reload();
    onChanged?.();
  };
  return (
    <Panel title="Latest payments">
      <Loaded of={report}>
        {(d) =>
          !d.payments.length ? (
            <Empty title={page ? "No older payments" : "No payments in this period"} icon={<CreditCard className="h-6 w-6" />}>
              {!page && !isPublic && canEdit(role) && <Link href="/settings/connections?open=payments" className="text-ink underline">Connect a payment provider</Link>}
            </Empty>
          ) : (
            <Table
              caption="Payments"
              head={
                <>
                  <Th>Customer</Th>
                  <Th>Came from</Th>
                  <Th>Kind</Th>
                  <Th className="hidden lg:table-cell">When</Th>
                  <Th right>Amount</Th>
                </>
              }
            >
              {d.payments.map((pay) => {
                const who = pay.visitor_id ? visitorName(String(pay.visitor_id), pay.visitor_name ?? pay.name) : String(pay.name || pay.email || (pay.match_reason === "erased" ? "Erased person" : "Unknown"));
                const sale: Sale = { id: String(pay.id), match_set_by: (pay.match_set_by as string | null) ?? null };
                const when = dateTime(Number(pay.ts), meta?.site.timezone);
                return (
                  <Tr key={String(pay.id)}>
                    <Td className="max-w-[12rem]">
                      <span className="flex items-center gap-2">
                        {pay.visitor_id && !isPublic ? <Link href={`/visitors/${encodeURIComponent(String(pay.visitor_id))}`} className="truncate hover:underline">{who}</Link> : <span className="truncate">{who}</span>}
                        {pay.visitor_id && <WatchLink find={{ payment: String(pay.id) }} className="shrink-0" />}
                      </span>
                      {pay.email && !isPublic && (
                        <span className="flex items-center gap-1 text-xs text-muted">
                          <span className="truncate">{String(pay.email)}</span>
                          {/* A visitor is erased on their own page. */}
                          {!pay.visitor_id && <ErasePerson compact who={{ email: String(pay.email) }} name={who} onDone={changed} />}
                        </span>
                      )}
                      <span className="block text-xs text-muted lg:hidden">{when}</span>
                    </Td>
                    <Td>
                      {pay.source ? (
                        <>
                          <span className="flex items-center gap-1.5" title={String(pay.channel ?? "")}>
                            <Favicon domain={pay.referrer_domain} /> {String(pay.source)} {pay.country && <Flag country={pay.country} />}
                          </span>
                          <SetByHand sale={sale} onChanged={changed} />
                        </>
                      ) : isPublic ? (
                        <span className="text-muted">Unknown</span>
                      ) : (
                        <NoSource reason={(pay.match_reason as string | null) ?? null} provider={String(pay.provider)} sale={sale} onChanged={changed} />
                      )}
                    </Td>
                    <Td>
                      <Badge color={pay.type === "refund" ? "amber" : "zinc"}>{typeName(String(pay.type))}</Badge>
                      <span className="mt-0.5 block text-xs text-muted capitalize">{String(pay.provider)}</span>
                    </Td>
                    <Td className="hidden whitespace-nowrap text-muted lg:table-cell">{when}</Td>
                    <Td right className={cx(Number(pay.revenue) < 0 ? "text-warn" : "text-money")}>
                      {money(Number(pay.revenue), cur)}
                      {pay.currency !== cur && <span className="block text-xs text-muted">{money(Number(pay.amount), String(pay.currency))}</span>}
                    </Td>
                  </Tr>
                );
              })}
            </Table>
          )
        }
      </Loaded>
      <RangeNote range={report.data?.range} what="With filters, this list" />
      <Pager page={page} more={(report.data?.payments.length ?? 0) >= 50} onPage={(to) => setTurned({ list, page: to })} />
    </Panel>
  );
}
