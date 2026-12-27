import { useState } from "react";
import { useParams } from "wouter";
import { type AnswerSettings, type Service, SERVICE_LIST, SERVICE_NAMES, type Source } from "../ai/answers";
import { AiLogo } from "../ai/logos";
import { Heading, LinkButton, plural, useBase, useParam } from "../ai/shared";
import { Button, Card, Empty, ErrorBox, Loading, Tabs } from "../components/ui";
import { useApi } from "../lib/api";
import { dateTime } from "../lib/format";

interface Answer {
  id: string;
  run_id: string;
  service: Service;
  status: "waiting" | "running" | "done" | "failed";
  ts: number;
  answer: string | null;
  sources: Source[];
  mentioned: boolean | null;
  cited: boolean | null;
  place: number | null;
  brands: string[];
  error: string | null;
}

/** Markdown signs taken out for reading. It stays text: nothing an AI wrote is ever turned into HTML. */
const readable = (s: string) => s.replace(/!?\[([^\]\n]{0,300})\]\([^)\s]{0,2000}\)/g, "$1").replace(/^#{1,6}\s+/gm, "").replace(/\*\*|__/g, "");
const ORDER = ["First", "Second", "Third", "Fourth", "Fifth"];

export default function AnswerQuestion() {
  const { id = "" } = useParams<{ id: string }>();
  const base = useBase();
  const page = useApi<{ question: { id: string; text: string }; answers: Answer[] }>(`${base}/answers/questions/${encodeURIComponent(id)}`);
  const settings = useApi<AnswerSettings>(`${base}/answers/settings`);
  const [service, setService] = useParam("service", "all");
  const [at, setAt] = useState(0);
  if (page.error) return <ErrorBox error={page.error} />;
  if (!page.data) return <Loading />;
  const { question, answers } = page.data;
  const crumbs = [{ label: "AI answers", to: "/answers" }, { label: "Questions", to: "/answers?view=questions" }, { label: question.text }];
  const mine = answers.filter((a) => service === "all" || a.service === service);
  const list = mine.filter((a) => a.status === "done" && a.answer);
  const failed = mine.filter((a) => a.status === "failed");
  const waiting = mine.filter((a) => a.status === "waiting" || a.status === "running").length;
  const i = Math.min(at, Math.max(0, list.length - 1));
  const a = list[i];
  const brand = settings.data?.config.brand ?? "You";
  const used = SERVICE_LIST.filter((s) => answers.some((x) => x.service === s));
  const names = a ? a.brands.map((name) => ({ name, own: false })) : [];
  if (a?.mentioned && a.place) names.splice(a.place - 1, 0, { name: brand, own: true });
  const app = a ? SERVICE_NAMES[a.service] : "";

  return (
    <div className="space-y-4">
      <Heading
        crumbs={crumbs}
        title={!a ? question.text : a.mentioned ? `${app} mentions you${a.place && names.length > 1 ? `, ${(ORDER[a.place - 1] ?? `number ${a.place}`).toLowerCase()} in the answer` : ""}` : names.length ? `${app} names ${names[0].name}, not you` : `${app} doesn't mention you`}
        sub={a ? `“${question.text}”. Answer ${i + 1} of ${list.length}, ${dateTime(a.ts)}` : undefined}
        actions={list.length > 1 && <><Button disabled={i === 0} onClick={() => setAt(i - 1)}>Previous</Button><Button disabled={i >= list.length - 1} onClick={() => setAt(i + 1)}>Next answer</Button></>}
      />
      {used.length > 1 && <Tabs value={service} onChange={(v) => (setService(v), setAt(0))} tabs={[{ value: "all", label: "All AI apps" }, ...used.map((s) => ({ value: s as string, label: SERVICE_NAMES[s] }))]} />}
      {!a ? (
        <Card>
          <Empty title={waiting ? "The answers are on their way" : "No answers to read yet"}>{failed.length ? `${plural(failed.length, "check")} failed. ${failed[0].error ?? ""}` : "They show up here after a check."}</Empty>
          <div className="flex justify-center pb-8"><LinkButton href="/answers?view=questions">Back to the questions</LinkButton></div>
        </Card>
      ) : (
        <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.36fr)_minmax(0,1fr)]">
          <Card>
            <div className="flex items-center gap-2 border-b border-line px-4 py-3 text-sm"><AiLogo name={app} /><span className="flex-1">{app}</span><span className="text-xs text-muted">The full answer</span></div>
            <p className="p-4 text-sm leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]">{readable(a.answer!)}</p>
          </Card>
          <div className="space-y-3">
            <Card className="p-4">
              <h2 className="mb-2 text-sm">Who is mentioned</h2>
              <ul className="text-[13px]">
                {names.map((n, k) => <li key={`${n.own}${n.name}`} className="flex justify-between gap-3 border-t border-line py-2.5"><span className="flex min-w-0 items-center gap-2">{n.own && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-action" />}<span className="truncate">{n.name}</span></span><span className="text-muted">{ORDER[k] ?? `Number ${k + 1}`}</span></li>)}
                {!a.mentioned && <li className="flex justify-between gap-3 border-t border-line py-2.5"><span className="flex min-w-0 items-center gap-2"><span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warn-dot" /><span className="truncate">{brand}</span></span><span className="text-warn">Not mentioned</span></li>}
              </ul>
              <p className="mt-2 text-xs text-muted">Only you and the competitors in your settings are looked for.</p>
            </Card>
            <Card className="p-4">
              <h2 className="mb-2 text-sm">Pages {app} used</h2>
              {!a.sources.length ? <p className="text-[13px] text-muted">It didn't name any pages.</p> : (
                <ul className="text-[13px]">
                  {a.sources.map((s) => (
                    <li key={s.url} className="border-t border-line py-2.5">
                      {/^https?:\/\//i.test(s.url) ? <a href={s.url} target="_blank" rel="noreferrer nofollow" className="block truncate hover:underline" title={s.url}>{s.title || s.url}</a> : <span className="block truncate">{s.title || s.url}</span>}
                      <span className="text-xs text-muted">{s.domain}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs text-muted">{a.cited ? "Your website is one of them." : "Your website isn't one of them."}</p>
            </Card>
            {failed.length > 0 && <p className="text-xs text-muted">{plural(failed.length, "check")} failed and {failed.length === 1 ? "is" : "are"} left out.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
