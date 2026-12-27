import type { ReactNode } from "react";
import { Logo } from "../components/Shell";
import { cx } from "../components/ui";

/** The form on the left, what it leads to on the right. On a phone only the form shows. */
export function SplitPage({ top, aside, children }: { top?: ReactNode; aside: ReactNode; children: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-page lg:grid-cols-2">
      <main className="min-w-0 px-5 py-6 sm:px-10 sm:py-10">
        <div className="mx-auto flex max-w-[560px] flex-col lg:mx-0">
          <Logo className="h-7 w-auto self-start" />
          {top}
          <div className="mt-10 max-w-[480px] sm:mt-14">{children}</div>
        </div>
      </main>
      <aside className="hidden bg-raised px-10 py-10 lg:block">
        <div className="sticky top-32 mx-auto max-w-[420px]">{aside}</div>
      </aside>
    </div>
  );
}

export type Part = "bots" | "google" | "visits" | "goals" | "money";
const ROWS: { part: Part; group?: string; label: string; value: string }[] = [
  { part: "bots", group: "AI finds you", label: "AI bot reads", value: "612" },
  { part: "google", label: "Views in Google", value: "5,210" },
  { part: "visits", group: "People come", label: "Visits from AI", value: "402" },
  { part: "goals", label: "Sign-ups", value: "41" },
  { part: "money", group: "You earn", label: "Money", value: "$1,972" },
];

/** Example numbers of one page. `on`: the parts that are connected so far. */
export function ExampleCard({ on, now, text = "Essy joins what AI reads, who visits and what they pay, for every page." }: { on?: Part[]; now?: Part; text?: string }) {
  return (
    <figure>
      <div className="mb-3 flex items-baseline justify-between gap-3 text-sm">
        <span>What you will see</span>
        <span className="text-[13px] text-muted">Example numbers</span>
      </div>
      <div className="card p-2">
        <div className="border-b border-line px-3 pt-2 pb-3 text-base">/pricing</div>
        <dl className="pt-2 text-sm">
          {ROWS.map((r) => {
            const shown = !on || on.includes(r.part);
            return (
              <div key={r.part} className={cx("grid grid-cols-[96px_1fr_auto] items-center gap-3 rounded-lg px-3 py-3", now === r.part && "bg-raised")}>
                <span className="text-[13px] text-muted">{r.group}</span>
                <dt className={shown ? undefined : "text-muted"}>{r.label}</dt>
                <dd className={cx("tabular", !shown ? "text-muted" : r.part === "money" ? "text-money" : undefined)}>{shown ? r.value : "Not connected"}</dd>
              </div>
            );
          })}
        </dl>
      </div>
      <figcaption className="mt-4 text-base">{text}</figcaption>
    </figure>
  );
}
