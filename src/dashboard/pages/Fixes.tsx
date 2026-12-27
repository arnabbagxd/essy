import { CheckCircle2, Hourglass, Wrench } from "lucide-react";
import { Link } from "wouter";
import {
  clickRates, day, findingHref, type FixesResponse, Heading, LineTabs, LinkButton, Note, type OpenFinding, Pill, plural, RateBars, RESULT_DAYS, resultDay, type SavedFix, stepsText, useAction, useBase, useParam,
} from "../ai/shared";
import { Button, Card, CopyButton, cx, Empty, ErrorBox, Loading } from "../components/ui";
import { api, useApi } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { num, timeAgo } from "../lib/format";
import type { PagesResponse } from "./Pages";

type Tab = "open" | "waiting" | "past";

export default function Fixes() {
  const base = useBase();
  const { role } = useSite();
  const editor = canEdit(role);
  const fixes = useApi<FixesResponse>(`${base}/fixes`);
  const [tab, setTab] = useParam("tab", "open");
  const { busy, error, run } = useAction();
  const d = fixes.data;
  const done = d?.past.filter((f) => f.status === "done") ?? [];

  const check = () => run("check", async () => (await api(`${base}/checks`, { body: {} }), fixes.reload()));
  const skip = (f: OpenFinding) => run(f.id, async () => (await api(`${base}/fixes`, { body: { finding_id: f.id, status: "skipped" } }), fixes.reload()));

  const title = !d
    ? "Fixes"
    : tab === "past"
      ? pastTitle(done)
      : tab === "waiting"
        ? d.waiting.length ? `${plural(d.waiting.length, "fix", "fixes")} waiting for a result` : "No fixes are waiting for a result"
        : d.findings.length ? `${plural(d.findings.length, "thing")} to fix, start with ${d.findings[0].page}` : d.checked ? "Nothing to fix right now" : "Let Essy look at your pages";

  return (
    <div className="space-y-4">
      <Heading
        title={title}
        sub={tab === "past" ? "Visits from AI in the 28 days before and the 28 days after each fix" : tab === "waiting" ? "Essy compares the numbers 28 days after each change" : "The biggest chance comes first. The same numbers always give the same fix."}
        actions={editor && tab === "open" && d ? <Button loading={busy === "check"} onClick={check}>{d.checked ? "Check my pages again" : "Check my pages"}</Button> : undefined}
      />
      <LineTabs<Tab> value={tab as Tab} onChange={setTab} tabs={[{ value: "open", label: "To fix", count: d?.findings.length }, { value: "waiting", label: "Waiting for a result", count: d?.waiting.length }, { value: "past", label: "Past fixes" }]} />
      <ErrorBox error={fixes.error ?? error} />
      {!d ? !fixes.error && <Loading /> : tab === "past" ? <Past fixes={d.past} editor={editor} onChange={fixes.reload} /> : tab === "waiting" ? <Waiting fixes={d.waiting} /> : <Open d={d} editor={editor} busy={busy} onSkip={skip} />}
    </div>
  );
}

function Open({ d, editor, busy, onSkip }: { d: FixesResponse; editor: boolean; busy: string | null; onSkip: (f: OpenFinding) => void }) {
  const [first, ...rest] = d.findings;
  const looked = d.checked_at ? `Essy last opened your pages ${timeAgo(d.checked_at)}.` : "Essy hasn't opened your pages yet, so blocked or broken pages can't show here.";
  if (!first) {
    return (
      <>
        <Card>
          <Empty title={d.checked ? "No problems found" : "Your pages haven't been checked"} icon={<CheckCircle2 className="h-5 w-5" />}>
            {d.checked ? "A new fix shows up only when there are enough visits or views to be sure." : editor ? "Press “Check my pages”. Essy opens them the way an AI bot does. It's free." : "An admin of this website can start the check."}
          </Empty>
        </Card>
        {d.waiting.length > 0 && <Waiting fixes={d.waiting} />}
        <p className="text-xs text-muted">{looked}</p>
      </>
    );
  }
  return (
    <>
      <MainFix f={first} editor={editor} busy={busy === first.id} onSkip={() => onSkip(first)} />
      {rest.length > 0 && (
        <Card>
          <h2 className="border-b border-line px-4 py-3 text-sm">Then these</h2>
          <ul className="px-4">
            {rest.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-3 border-b border-line py-3 last:border-0 sm:flex-nowrap">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-raised"><Wrench className="h-4 w-4 text-muted" strokeWidth={1.75} /></span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm [overflow-wrap:anywhere]">{f.title}</div>
                  <div className="text-[13px] text-muted">{f.reason}</div>
                </div>
                <LinkButton href={findingHref(f)}>{f.draft ? "Review draft" : "See details"}</LinkButton>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {d.waiting.length > 0 && <Waiting fixes={d.waiting} />}
      <p className="text-xs text-muted">{looked}{!d.has_goals && " Add a goal, such as a sign-up, and Essy can also find pages where AI visitors stop."}</p>
    </>
  );
}

function MainFix({ f, editor, busy, onSkip }: { f: OpenFinding; editor: boolean; busy: boolean; onSkip: () => void }) {
  const base = useBase();
  const pages = useApi<PagesResponse>(f.rule === "few_clicks" ? `${base}/pages?period=30d` : null);
  const rates = pages.data ? clickRates(pages.data.rows, f.page) : null;
  return (
    <Card className={cx(rates && "grid lg:grid-cols-[1.4fr_1fr]")}>
      <div className="p-4">
        <Pill dot="warn">Fix this first</Pill>
        <h2 className="mt-2 text-lg leading-6 [overflow-wrap:anywhere]">{f.title}</h2>
        <p className="mt-2 max-w-xl text-[13px] leading-5 text-muted">{f.reason}</p>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          {editor ? (
            <>
              <LinkButton href={f.draft ? findingHref(f) : `${findingHref(f)}&choose=1`} variant="money"><Wrench className="h-4 w-4" strokeWidth={1.75} /> {f.draft ? "Review the draft" : "Fix this page"}</LinkButton>
              <LinkButton href={findingHref(f)}>See details</LinkButton>
              <Button variant="ghost" loading={busy} onClick={onSkip}>Skip</Button>
            </>
          ) : (
            <>
              <LinkButton href={findingHref(f)}>See details</LinkButton>
              <CopyButton text={stepsText(f)} label="Copy steps" className="!h-9" />
            </>
          )}
        </div>
      </div>
      {rates && <div className="border-t border-line p-4 lg:border-t-0 lg:border-l"><RateBars rates={rates} /></div>}
    </Card>
  );
}

const dayOf = (f: SavedFix) => f.result?.day ?? Math.max(0, Math.min(RESULT_DAYS, Math.floor((Date.now() - (f.done_at ?? Date.now())) / 86_400_000)));

function Waiting({ fixes }: { fixes: SavedFix[] }) {
  if (!fixes.length) return <Card><Empty title="Nothing is waiting" icon={<Hourglass className="h-5 w-5" />}>After you mark a fix as done, its result shows up here 28 days later.</Empty></Card>;
  return (
    <Card>
      <h2 className="border-b border-line px-4 py-3 text-sm">Waiting for a result</h2>
      <ul className="px-4">
        {fixes.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line py-3 text-[13px] last:border-0">
            <Hourglass className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} />
            <Link href={`/fixes/${f.id}`} className="max-w-[60%] truncate hover:underline">{f.page}</Link>
            <span className="min-w-0 flex-1 basis-40 truncate text-muted">{f.note || f.title}{f.done_at ? `, ${day(f.done_at)}` : ""}</span>
            {f.status === "in_review" ? <span>{f.published?.problem ? "Essy can't see the pull request" : "Merge it on GitHub to start the 28 days"}</span> : <>
            <span className="h-1.5 w-40 overflow-hidden rounded-full bg-bar"><span className="block h-full rounded-full bg-ink" style={{ width: `${(dayOf(f) / RESULT_DAYS) * 100}%` }} /></span>
            <span className="tabular">Day {dayOf(f)} of {RESULT_DAYS}{f.done_at ? `. Result on ${resultDay(f.done_at)}` : ""}</span>
            </>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

const growth = (before: number, after: number) => (before > 0 ? (after - before) / before : null);

/**
 * How the page did next to the whole website. A difference is only named when it's larger than chance would often make
 * it (about two standard errors of the counts); otherwise there's nothing clear to say.
 */
function meaning(f: SavedFix) {
  const r = f.result;
  if (!r?.ready || !r.before) return null;
  const [b, a, sb, sa] = [r.before.page.ai_visits, r.after.page.ai_visits, r.before.site.ai_visits - r.before.page.ai_visits, r.after.site.ai_visits - r.after.page.ai_visits];
  const own = growth(b, a);
  if (own === null || b + a < 30 || sb < 1 || sa < 1 || a < 1) return { own, text: "Too few visits to tell", good: false };
  const gap = Math.log(a / b) - Math.log(sa / sb);
  const noise = 2 * Math.sqrt(1 / a + 1 / b + 1 / sa + 1 / sb);
  if (Math.abs(gap) < noise) return { own, text: "No clear difference from your site", good: false };
  return { own, text: gap > 0 ? "Grew faster than your site" : "Grew slower than your site", good: gap > 0 };
}

function pastTitle(done: SavedFix[]) {
  if (!done.length) return "Past fixes";
  const good = done.filter((f) => meaning(f)?.good).length;
  return `After ${plural(done.length, "fix", "fixes")}, ${plural(good, "page")} clearly beat the rest of your site`;
}

function Past({ fixes, editor, onChange }: { fixes: SavedFix[]; editor: boolean; onChange: () => void }) {
  const base = useBase();
  const { busy, error, run } = useAction();
  const done = fixes.filter((f) => f.status === "done");
  const skipped = fixes.filter((f) => f.status === "skipped");
  const max = Math.max(1, ...done.flatMap((f) => [f.result?.before?.page.ai_visits ?? 0, f.result?.after.page.ai_visits ?? 0]));
  return (
    <>
      <ErrorBox error={error} />
      {!done.length ? (
        <Card><Empty title="No results yet" icon={<CheckCircle2 className="h-5 w-5" />}>A fix moves here 28 days after you made it.</Empty></Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden h-10 grid-cols-[1.5fr_1.3fr_80px_1.1fr] items-center gap-4 bg-raised px-4 text-xs text-muted md:grid">
            <span>Page</span><span>Before and after</span><span className="text-right">Change</span><span>Next to your whole site</span>
          </div>
          {done.map((f) => {
            const m = meaning(f);
            const [b, a] = [f.result?.before?.page.ai_visits ?? 0, f.result?.after.page.ai_visits ?? 0];
            return (
              <Link key={f.id} href={`/fixes/${f.id}`} className="grid gap-x-4 gap-y-2 border-t border-line px-4 py-3 text-[13px] hover:bg-raised md:grid-cols-[1.5fr_1.3fr_80px_1.1fr] md:items-center">
                <span className="min-w-0"><span className="block truncate">{f.page}</span><span className="block truncate text-xs text-muted">{f.note || f.title}{f.done_at ? `, ${day(f.done_at)}` : ""}</span></span>
                {!f.result?.before ? <span className="text-muted md:col-span-3">No result: visits from those days were deleted to save space</span> : <><span className="space-y-1.5">
                  {([[b, "bg-zinc-300 dark:bg-zinc-700", "Before"], [a, m?.good ? "bg-action" : "bg-ink", "After"]] as const).map(([v, bar, label]) => (
                    <span key={label} className="flex items-center gap-2 text-xs tabular" title={label}><span className={cx("h-2 rounded-sm", bar)} style={{ width: `${Math.max(1, (v / max) * 75)}%` }} />{num(v, false)}</span>
                  ))}
                </span>
                <span className={cx("tabular md:text-right", m?.good && "text-money")}>{m?.own == null ? "–" : `${m.own > 0 ? "+" : ""}${Math.round(m.own * 100)}%`}</span>
                <span className={cx(m?.good ? "text-money" : "text-muted")}>{m?.text}</span></>}
              </Link>
            );
          })}
        </Card>
      )}
      {skipped.length > 0 && (
        <Card>
          <h2 className="border-b border-line px-4 py-3 text-sm">Skipped</h2>
          <ul className="px-4">
            {skipped.map((f) => (
              <li key={f.id} className="flex items-center gap-3 border-b border-line py-2.5 text-[13px] last:border-0">
                <span className="min-w-0 flex-1 truncate">{f.title}</span>
                {editor && <Button size="sm" loading={busy === f.id} onClick={() => run(f.id, async () => (await api(`${base}/fixes/${f.id}`, { method: "DELETE" }), onChange()))}>Show it again</Button>}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Note title="Essy shows what happened, not why">Holidays, news and changes inside AI apps move visits too. That is why each page is compared with your whole site.</Note>
    </>
  );
}
