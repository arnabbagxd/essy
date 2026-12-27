import { useSite } from "../lib/context";
import { money, num, pct } from "../lib/format";
import type { FunnelResult } from "../lib/types";
import { WatchLink } from "./RecordingsLink";

export function FunnelBars({ results, currency, showRevenue, funnelId }: { results: FunnelResult[]; currency: string; showRevenue: boolean; funnelId?: string }) {
  const max = Math.max(1, results[0]?.visitors ?? 1);
  return (
    <div className="space-y-2.5">
      {results.map((r, i) => (
        <div key={i}>
          <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
            <span className="truncate">
              <span className="mr-1.5 text-xs text-muted">{i + 1}.</span>
              {r.step.label || (r.step.type === "payment" ? "Payment" : `${r.step.type === "page" ? "Visited" : "Goal"} ${r.step.value}`)}
            </span>
            <span className="shrink-0 text-xs text-muted tabular">
              {num(r.visitors, false)} · {pct(r.conversion_rate)}
              {showRevenue && r.revenue > 0 && <span className="ml-1 text-money"> · {money(r.revenue, currency, { compact: true })}</span>}
              {funnelId && r.visitors > 0 && <WatchLink find={{ funnel: funnelId, step: String(i) }} className="ml-2" />}
            </span>
          </div>
          <div className="h-6 overflow-hidden rounded-md bg-bar">
            <div className="h-full rounded-md bg-ink" style={{ width: `${(r.visitors / max) * 100}%` }} />
          </div>
          {i > 0 && r.dropoff > 0 && <div className="mt-0.5 text-xs text-red-600 dark:text-red-400">−{num(r.dropoff, false)} dropped ({pct(1 - r.step_conversion_rate)}){funnelId && <WatchLink find={{ funnel: funnelId, step: String(i - 1), left: "1" }} label="Watch them" className="ml-2" />}</div>}
        </div>
      ))}
    </div>
  );
}

/** Without revenue the server stops a funnel before its first payment step: say so under the bars. */
export function PaymentStepsHidden({ steps }: { steps: { type: string }[] }) {
  const { canSeeRevenue } = useSite();
  if (canSeeRevenue || !steps.some((s) => s.type === "payment")) return null;
  return <p className="mt-2 text-xs text-muted">Steps from the payment on aren't shown: money is hidden.</p>;
}
