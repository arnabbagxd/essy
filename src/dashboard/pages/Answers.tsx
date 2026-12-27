import { MessageSquareText, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { type AnswerSettings, type AnswersResponse, count, dollars, type Range, RangeBar, SERVICE_NAMES, whole } from "../ai/answers";
import { AnswerSettingsForm, ProviderKey } from "../ai/AnswerSetup";
import { AiLogo } from "../ai/logos";
import { day, Heading, LineTabs, Note, plural, useAction, useBase, useParam } from "../ai/shared";
import { PeriodPicker } from "../components/Filters";
import { InBar } from "../components/Shell";
import { Button, Card, cx, Empty, ErrorBox, Loading } from "../components/ui";
import { api, useApi } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { toSearch, useDashQuery } from "../lib/query";

type View = "results" | "questions" | "run" | "settings";
const MAX_QUESTIONS = 20;

export default function Answers() {
  const base = useBase();
  const { site, role } = useSite();
  const editor = canEdit(role);
  const [q] = useDashQuery();
  const [picked, setView] = useParam("view", "results");
  const view = (editor || picked === "questions" ? picked : "results") as View;
  const [busyRun, setBusyRun] = useState(false);
  const report = useApi<AnswersResponse>(`${base}/answers?${toSearch({ ...q, filters: [] })}`, { poll: busyRun ? 5000 : undefined });
  const d = report.data;
  useEffect(() => setBusyRun(!!d?.waiting), [d?.waiting]);
  const left = d?.questions.filter((x) => x.range && x.range.share === 0) ?? [];
  const asked = d?.questions.filter((x) => x.range).length ?? 0;

  const title = view === "run" ? (d?.expected_count ? `This check costs about ${dollars(d.expected_micros)}` : "Get ready for your first check")
    : view === "settings" ? "What to ask, and where"
    : view === "questions" ? (asked ? `AI leaves you out of ${left.length} of ${plural(asked, "question")}` : "What do your buyers ask AI?")
    : d?.mentioned ? `AI mentions you in ${whole(d.mentioned.share)} of answers` : "See what AI says about you";
  const sub = view === "run" ? "You pay your data provider directly. Essy adds nothing"
    : view === "settings" ? "Only owners and admins can change this"
    : view === "questions" ? "The weakest come first. Press a question to read the answers"
    : d?.mentioned ? `Likely between ${whole(d.mentioned.low)} and ${whole(d.mentioned.high)}. Based on ${plural(d.mentioned.total, "answer")}, ${day(d.range.from)} to ${day(d.range.to - 1)}` : "Essy asks AI apps the questions your buyers ask, and counts how often you come up";

  return (
    <div className="space-y-4">
      {(view === "results" || view === "questions") && <InBar><PeriodPicker range={d?.range} storageKey={site?.id ?? "site"} /></InBar>}
      <Heading title={title} sub={sub} actions={editor && d && view !== "run" && <Button variant="money" disabled={!!d.waiting} onClick={() => setView("run")}>{d.last ? "Run a new check" : "Run a check"}</Button>} />
      <LineTabs<View> value={view} onChange={setView} tabs={[{ value: "results", label: "Results" }, { value: "questions", label: "Questions", count: d?.questions.length }, ...(editor ? [{ value: "run" as const, label: "Run a check" }, { value: "settings" as const, label: "Settings" }] : [])]} />
      <ErrorBox error={report.error} />
      {!d ? !report.error && <Loading /> : (
        <>
          {d.waiting > 0 && <Note title={`Asking AI apps now, ${plural(d.waiting, "answer")} to go`}>This can take a few minutes. You can close this page.</Note>}
          {view === "results" ? <Results d={d} left={left} editor={editor} onView={setView} />
            : view === "questions" ? <Questions d={d} editor={editor} onChange={report.reload} />
            : view === "run" ? <Run d={d} onView={setView} onStarted={() => (report.reload(), setView("results"))} />
            : <Setup onChange={report.reload} />}
        </>
      )}
    </div>
  );
}

function Results({ d, left, editor, onView }: { d: AnswersResponse; left: AnswersResponse["questions"]; editor: boolean; onView: (v: View) => void }) {
  if (!d.mentioned) {
    return (
      <Card>
        <Empty title={d.failed ? "The checks in these dates failed" : d.waiting ? "The first answers are on their way" : "No answers in these dates"} icon={<MessageSquareText className="h-5 w-5" />}>
          {d.failed ? `${plural(d.failed, "check")} got no answer. That says nothing about your brand. Open a question to see why.` : editor ? "Add the questions your buyers ask, connect a provider, then run a check." : "An admin of this website can run a check."}
        </Empty>
        {editor && !d.waiting && <div className="flex justify-center gap-2 pb-8"><Button onClick={() => onView("questions")}>{d.questions.length ? "See the questions" : "Add questions"}</Button>{!d.connected && <Button onClick={() => onView("settings")}>Connect a provider</Button>}</div>}
      </Card>
    );
  }
  return (
    <>
      <Card className="p-4">
        <h2 className="text-sm">You and your competitors</h2>
        <p className="mt-1 text-[13px] text-muted">The dot is the result. The wide band is where the real number probably is.</p>
        <div className="mt-4 hidden grid-cols-[minmax(120px,1fr)_3fr_48px_120px] gap-4 px-2 text-xs text-muted sm:grid"><span /><span className="flex justify-between"><span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></span></div>
        <ul className="mt-1">
          {d.brands.map((b) => <RangeRow key={`${b.own}${b.name}`} label={b.name} range={b.range} own={b.own} />)}
        </ul>
        {d.brands.length === 1 && editor && <button className="mt-3 text-[13px] text-muted underline underline-offset-4 hover:text-ink" onClick={() => onView("settings")}>Add competitors to compare</button>}
      </Card>
      <div className="grid items-start gap-3 lg:grid-cols-[1.36fr_1fr]">
        <Card className="p-4">
          <h2 className="mb-2 text-sm">You in each AI app</h2>
          <ul>{d.services.map((s) => <RangeRow key={s.service} label={s.name} logo range={s.range} own />)}</ul>
        </Card>
        <Card className="p-4">
          <h2 className="mb-2 text-sm">{left.length ? `AI leaves you out of ${plural(left.length, "question")}` : "AI mentions you in every question asked"}</h2>
          <ul>
            {left.slice(0, 4).map((x) => <li key={x.id} className="flex items-center gap-3 border-b border-line py-2.5 text-[13px] last:border-0"><Link href={`/answers/${x.id}`} className="min-w-0 flex-1 truncate hover:underline">{x.text}</Link><span className="text-muted tabular">{count(x.range)}</span></li>)}
          </ul>
          <Button className="mt-3" onClick={() => onView("questions")}>See all questions</Button>
        </Card>
      </div>
      <p className="text-xs text-muted">
        {d.cited && `Your website was used as a source in ${count(d.cited)} answers. `}
        {d.failed ? `${plural(d.failed, "check")} failed and ${d.failed === 1 ? "is" : "are"} left out.` : "All checks worked."} A failed check is never counted as “not mentioned”.
      </p>
    </>
  );
}

function RangeRow({ label, range, own, logo }: { label: string; range: Range; own?: boolean; logo?: boolean }) {
  return (
    <li className={cx("grid grid-cols-[1fr_auto] items-center gap-x-4 rounded-lg px-2 py-2 text-[13px] sm:grid-cols-[minmax(120px,1fr)_3fr_48px_120px]", own && !logo && "bg-raised")}>
      <span className="flex min-w-0 items-center gap-2">{logo && <AiLogo name={label} />}<span className="truncate">{label}</span></span>
      <span className="order-last col-span-2 sm:order-none sm:col-span-1" title={range ? `Likely between ${whole(range.low)} and ${whole(range.high)}` : undefined}><RangeBar range={range} own={own} /></span>
      <span className="text-right tabular">{range ? whole(range.share) : "–"}</span>
      <span className="col-span-2 text-right text-xs text-muted tabular sm:col-span-1 sm:text-[13px]">{count(range)}{range && " answers"}</span>
    </li>
  );
}

const shade = (r: Range) => (!r ? "" : r.share === 0 ? "bg-raised text-muted" : r.share < 0.34 ? "bg-action/20" : r.share < 0.67 ? "bg-action/40" : "bg-action/60");

function Questions({ d, editor, onChange }: { d: AnswersResponse; editor: boolean; onChange: () => void }) {
  const base = useBase();
  const [text, setText] = useState("");
  const [sure, setSure] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  const full = d.questions.length >= MAX_QUESTIONS;
  const rows = [...d.questions].sort((a, b) => (a.range?.share ?? 2) - (b.range?.share ?? 2));
  return (
    <>
      {editor && (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => (e.preventDefault(), run("add", async () => (await api(`${base}/answers/questions`, { body: { text: text.trim() } }), setText(""), onChange())))}>
          <input className="input min-w-0 flex-1 basis-60" maxLength={300} disabled={full} placeholder={full ? "You have 20 questions. Remove one to add another" : "Best invoicing app for freelancers"} aria-label="New question" value={text} onChange={(e) => setText(e.target.value)} />
          <Button type="submit" loading={busy === "add"} disabled={full || !text.trim()}>Add question</Button>
          <span className="text-xs text-muted tabular">{d.questions.length} of {MAX_QUESTIONS} used</span>
        </form>
      )}
      <ErrorBox error={error} />
      {!rows.length ? <Card><Empty title="No questions yet" icon={<MessageSquareText className="h-5 w-5" />}>{editor ? "Write a question the way a buyer would ask it." : "An admin of this website can add questions."}</Empty></Card> : (
        <Card className="overflow-hidden">
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full min-w-[640px] text-[13px]">
              <thead className="bg-raised text-xs text-muted">
                <tr className="h-10 [&>th]:px-3 [&>th]:font-medium"><th className="!pl-4 text-left">Question</th>{d.services.map((s) => <th key={s.service}><span className="inline-flex items-center gap-1.5"><AiLogo name={s.name} className="h-3.5 w-3.5" />{s.name}</span></th>)}<th className="text-right">Mentioned</th>{editor && <th className="w-12"><span className="sr-only">Remove</span></th>}</tr>
              </thead>
              <tbody>
                {rows.map((x) => (
                  <tr key={x.id} className="h-12 border-t border-line [&>td]:px-3">
                    <td className="max-w-[320px] !pl-4"><Link href={`/answers/${x.id}`} className="block truncate hover:underline" title={x.text}>{x.text}</Link></td>
                    {d.services.map((s) => { const r = x.services[s.service] as Range; return <td key={s.service} className="text-center">{r ? <Link href={`/answers/${x.id}?service=${s.service}`} className={cx("inline-flex h-8 min-w-16 items-center justify-center rounded-md px-2 tabular hover:opacity-80", shade(r))}>{count(r)}</Link> : <span className="text-muted">Not asked</span>}</td>; })}
                    <td className="text-right whitespace-nowrap tabular">{x.range ? count(x.range) : "–"}</td>
                    {editor && <td>{sure === x.id ? <Button size="sm" loading={busy === x.id} onClick={() => run(x.id, async () => (await api(`${base}/answers/questions/${x.id}`, { method: "DELETE" }), setSure(null), onChange()))}>Remove</Button> : <button className="rounded-md p-2 text-muted hover:bg-raised hover:text-ink" aria-label={`Remove “${x.text}”`} onClick={() => setSure(x.id)}><Trash2 className="h-4 w-4" strokeWidth={1.75} /></button>}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <Note title="Ask what your buyers ask">Good questions don't contain your name. “Best invoicing app for freelancers” tells you more than “Is {d.brand} good?”</Note>
    </>
  );
}

/** Every number that decides the price is on this screen, before the button that spends it. */
function Run({ d, onView, onStarted }: { d: AnswersResponse; onView: (v: View) => void; onStarted: () => void }) {
  const base = useBase();
  const { busy, error, run } = useAction();
  const services = d.services.length;
  const questions = d.questions.length;
  const repeats = questions && services ? d.expected_count / questions / services : 0;
  const after = d.spent_micros + d.expected_micros;
  const over = after > d.limit_micros;
  const each = services ? d.expected_micros / services : 0;
  const missing: [string, View] | null = !d.connected ? ["Connect a provider first", "settings"] : !questions ? ["Add a question first", "questions"] : !services ? ["Choose at least one AI app first", "settings"] : null;
  if (missing) return <Card><Empty title={missing[0]}>Then you see here what a check costs, before anything is spent.</Empty><div className="flex justify-center pb-8"><Button variant="money" onClick={() => onView(missing[1])}>{missing[1] === "settings" ? "Open settings" : "Add questions"}</Button></div></Card>;
  return (
    <>
      <Card className="grid grid-cols-2 sm:grid-cols-4">
        {([[questions, "questions"], [services, "AI apps"], [repeats, "times each"], [d.expected_count, "answers"]] as const).map(([n, label], i) => <div key={label} className="flex items-center gap-4 p-4"><div><div className="text-xl tabular">{n}</div><div className="text-xs text-muted">{label}</div></div>{i < 3 && <span className="ml-auto hidden text-muted sm:block" aria-hidden>{i === 2 ? "=" : "×"}</span>}</div>)}
      </Card>
      <div className="grid items-start gap-3 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-2 text-sm">Where Essy asks</h2>
          <ul>{d.services.map((s) => <li key={s.service} className="flex items-center gap-2 border-b border-line py-3 text-[13px] last:border-0"><AiLogo name={s.name} /><span className="flex-1">{SERVICE_NAMES[s.service]}</span><span className="text-muted tabular">{plural(questions * repeats, "answer")}, about {dollars(each)}</span></li>)}</ul>
          <button className="mt-2 text-[13px] text-muted underline underline-offset-4 hover:text-ink" onClick={() => onView("settings")}>Change this</button>
        </Card>
        <Card className="p-4 text-[13px]">
          <h2 className="mb-2 text-sm">Your monthly limit</h2>
          {([["Limit", d.limit_micros], ["Used this month", d.spent_micros], ["After this check, about", after]] as const).map(([l, v]) => <div key={l} className="flex justify-between border-b border-line py-3 last:border-0"><span>{l}</span><span className={cx("tabular", over && v === after && "text-warn")}>{dollars(v)}</span></div>)}
          <p className="mt-2 text-xs text-muted">The price is an estimate. Essy won't start a check that would go over your limit.</p>
        </Card>
      </div>
      <ErrorBox error={error} />
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="money" disabled={over || !!d.waiting} loading={busy === "run"} onClick={() => run("run", async () => (await api(`${base}/answers/run`, { body: {} }), onStarted()))}>Run for about {dollars(d.expected_micros)}</Button>
        <Button onClick={() => onView("results")}>Cancel</Button>
        <span className="text-[13px] text-muted">{d.waiting ? "A check is already running" : over ? "This would go over your monthly limit" : "Takes a few minutes. You can close this page"}</span>
      </div>
    </>
  );
}

function Setup({ onChange }: { onChange: () => void }) {
  const base = useBase();
  const saved = useApi<AnswerSettings>(`${base}/answers/settings`);
  const reload = () => (saved.reload(), onChange());
  if (saved.error) return <ErrorBox error={saved.error} />;
  if (!saved.data) return <Loading />;
  return <><ProviderKey connected={saved.data.connected} onSaved={reload} /><AnswerSettingsForm saved={saved.data} onSaved={reload} /></>;
}
