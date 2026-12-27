import { WatchLink } from "../components/RecordingsLink";
import { cx } from "../components/ui";
import { useSite } from "../lib/context";
import { money, num, pct } from "../lib/format";
import type { FunnelResult, FunnelStep } from "../lib/types";
import { biggestDrop } from "./lib";

export const stepName = (s: FunnelStep) => s.label || (s.type === "payment" ? "Paid" : `${s.type === "page" ? "Opened" : "Reached"} ${s.value ?? ""}`);

/** The steps of a funnel with how many people got to each, and where most of them left. */
export function FunnelSteps({ results, currency, funnelId }: { results: FunnelResult[]; currency: string; funnelId?: string }) {
  const { canSeeRevenue } = useSite();
  const max = Math.max(1, results[0]?.visitors ?? 1);
  const worst = biggestDrop(results);
  return (
    <ol className="space-y-1">
      {results.map((r, i) => (
        <li key={i}>
          {i > 0 && r.dropoff > 0 && (
            <p className={cx("flex flex-wrap items-center gap-x-3 py-1.5 pl-9 text-sm", i === worst ? "text-warn" : "text-muted")}>
              {num(r.dropoff, false)} left here, {pct(1 - r.step_conversion_rate, 0)}
              {funnelId && <WatchLink find={{ funnel: funnelId, step: String(i - 1), left: "1" }} label="Watch them" />}
            </p>
          )}
          <div className="flex items-center gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-raised text-xs tabular">{i + 1}</span>
            <div className="relative flex h-11 min-w-0 flex-1 items-center gap-3 overflow-hidden rounded-lg bg-raised px-3 text-sm">
              <span className={cx("absolute inset-y-0 left-0 rounded-lg", r.step.type === "payment" ? "bg-money-bar" : "bg-bar")} style={{ width: `${(r.visitors / max) * 100}%` }} />
              <span className="relative min-w-0 flex-1 truncate" title={stepName(r.step)}>{stepName(r.step)}</span>
              {funnelId && r.visitors > 0 && <WatchLink find={{ funnel: funnelId, step: String(i) }} className="relative hidden sm:inline-flex" />}
              {canSeeRevenue && r.revenue > 0 && <span className="relative shrink-0 text-money tabular">{money(r.revenue, currency, { compact: true })}</span>}
              <span className="relative shrink-0 tabular">{num(r.visitors, false)} <span className="text-muted">{pct(r.conversion_rate, 0)}</span></span>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Without money the server stops a funnel before its first payment step: say so under the bars. */
export function PaymentHidden({ steps }: { steps: { type: string }[] }) {
  const { canSeeRevenue } = useSite();
  if (canSeeRevenue || !steps.some((s) => s.type === "payment")) return null;
  return <p className="mt-3 text-sm text-muted">Steps from the payment on aren't shown, because money is hidden for you</p>;
}
