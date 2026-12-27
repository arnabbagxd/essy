import { useState } from "react";
import { QUEUE_SNIPPET } from "../../components/InstallGuide";
import { CodeBlock, Tabs } from "../../components/ui";

/** A goal's name as the script takes it: "Book a call" becomes "book_a_call". */
export const goalName = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);

const WAYS = [
  { value: "page", label: "They reach a page" },
  { value: "button", label: "They press a button" },
  { value: "code", label: "In your own code" },
] as const;

/** How to count a goal. The website says when it happened: Essy doesn't guess it from the address of a page. */
export function GoalCode({ name, page }: { name: string; page?: string }) {
  const [way, setWay] = useState<(typeof WAYS)[number]["value"]>("page");
  const goal = goalName(name) || "signup";
  return (
    <div className="space-y-3">
      <Tabs tabs={[...WAYS]} value={way} onChange={setWay} />
      {way === "page" && (
        <>
          <p className="text-sm text-muted">
            Paste this only on {page ? <b className="text-ink">{page}</b> : "the page people reach afterwards, such as a thank-you page"}. It counts once each time that page opens.
          </p>
          <CodeBlock code={`${QUEUE_SNIPPET}\n<script>\n  essy("${goal}");\n</script>`} />
        </>
      )}
      {way === "button" && (
        <>
          <p className="text-sm text-muted">Add the part that starts with data-essy-goal to your button or link. A press counts, even when a form then fails.</p>
          <CodeBlock code={`<button data-essy-goal="${goal}">Your button</button>`} />
        </>
      )}
      {way === "code" && (
        <>
          <p className="text-sm text-muted">Put the first part in your &lt;head&gt;, so nothing is lost while the script loads. Run the second part when it happens. The details in brackets are optional.</p>
          <CodeBlock code={`${QUEUE_SNIPPET}\n\n<script>\n  essy("${goal}", { plan: "pro" });\n</script>`} />
        </>
      )}
    </div>
  );
}
