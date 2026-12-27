import type { AnswerConfig, answerReport, likelyRange, Service, Source } from "../../server/services/answers";
import { cx } from "../components/ui";
import type { RangeInfo } from "../lib/types";

export type { AnswerConfig, Service, Source };
export type Range = ReturnType<typeof likelyRange>;
export interface Cost {
  spent_micros: number;
  limit_micros: number;
  expected_micros: number;
  expected_count: number;
}
export type AnswersResponse = Awaited<ReturnType<typeof answerReport>> & Cost & { range: RangeInfo };
export type AnswerSettings = { config: AnswerConfig; connected: boolean } & Cost;

export const SERVICE_NAMES: Record<Service, string> = { chatgpt: "ChatGPT", gemini: "Gemini", google_ai_mode: "Google AI Mode" };
export const SERVICE_LIST = Object.keys(SERVICE_NAMES) as Service[];

export const dollars = (micros: number) => `$${(micros / 1e6).toFixed(2)}`;
export const whole = (share: number) => `${Math.round(share * 100)}%`;
export const count = (r: Range) => (r ? `${Math.round(r.share * r.total)} of ${r.total}` : "No answers");

/** The dot is what was counted, the band is where the true share likely is. */
export function RangeBar({ range, own }: { range: Range; own?: boolean }) {
  return (
    <span className="relative block h-5" aria-hidden>
      <span className="absolute inset-x-0 top-1/2 h-px bg-line" />
      {range && (
        <>
          <span className={cx("absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full", own ? "bg-money-bar" : "bg-zinc-300 dark:bg-zinc-700")} style={{ left: `${range.low * 100}%`, width: `${(range.high - range.low) * 100}%` }} />
          <span className={cx("absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full", own ? "bg-action" : "bg-ink")} style={{ left: `${range.share * 100}%` }} />
        </>
      )}
    </span>
  );
}
