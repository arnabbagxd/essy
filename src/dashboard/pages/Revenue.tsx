import { Profit } from "../components/Profit";
import { MoneyPage } from "./Money";
import { PaymentsTable } from "./Payments";

/** The Revenue tab of a share link: money, profit when it's shared, and the payments without names. */
export function RevenuePage() {
  return (
    <div className="space-y-5">
      <MoneyPage />
      <Profit />
      <PaymentsTable />
    </div>
  );
}
