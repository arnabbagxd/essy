import { Card } from "../components/ui";
import { money } from "../lib/format";
import { hasMonthly, MonthlyChange, MonthlyDetails, NoMonthly, useMonthly } from "../traffic/Monthly";
import { Controls, dates, Head, Loaded } from "../traffic/parts";
import { WhereFrom } from "./Money";

/** The monthly money tab of a share link. For members it's a part of Money. */
export function MrrPage() {
  const report = useMonthly();
  return (
    <div className="space-y-5">
      <Controls range={report.data?.range} />
      <Head title={report.data && hasMonthly(report.data) ? `You earn ${money(report.data.summary.mrr, report.data.currency)} a month` : "Monthly money"} sub={dates(report.data?.range)} filters />
      <Loaded of={report}>
        {(d) =>
          hasMonthly(d) ? (
            <div className="space-y-5">
              <MonthlyDetails d={d} />
              <MonthlyChange d={d} />
              <WhereFrom monthlyOnly />
            </div>
          ) : (
            <Card><NoMonthly /></Card>
          )
        }
      </Loaded>
    </div>
  );
}
