import { Calendar, Check, ExternalLink, Pencil, RotateCcw, Wrench } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useParams, useSearch } from "wouter";
import { ConnectWebsite } from "../ai/ConnectWebsite";
import { FixChooser } from "../ai/FixChooser";
import { clickRates, day, type FixesResponse, Heading, LinkButton, Note, type OpenFinding, plural, put, RateBars, RESULT_DAYS, resultDay, type SavedFix, stepsText, Steps, useAction, useBase } from "../ai/shared";
import { Button, Card, CopyButton, cx, Empty, ErrorBox, Field, Loading } from "../components/ui";
import { api, useApi } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { num } from "../lib/format";
import type { PagesResponse } from "./Pages";

export default function FixDetails() {
  const { id = "" } = useParams<{ id: string }>();
  const finding = new URLSearchParams(useSearch()).get("finding");
  if (id === "connect") return <ConnectWebsite />;
  if (id === "open") return <OpenFix id={finding ?? ""} />;
  return <SavedFixScreen key={id} id={id} />;
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function OpenFix({ id }: { id: string }) {
  const base = useBase();
  const { role } = useSite();
  const editor = canEdit(role);
  const [, navigate] = useLocation();
  const params = new URLSearchParams(useSearch());
  const fixes = useApi<FixesResponse>(`${base}/fixes`);
  const [choosing, setChoosing] = useState(params.has("choose"));
  const write = useAction();
  const f = fixes.data?.findings.find((x) => x.id === id);
  if (fixes.error) return <ErrorBox error={fixes.error} />;
  if (!fixes.data) return <Loading />;
  if (!f) {
    return (
      <Card>
        <Empty title="This is no longer a problem">It may have been fixed, skipped, or the numbers changed.</Empty>
        <div className="flex justify-center pb-8"><LinkButton href="/fixes">See all fixes</LinkButton></div>
      </Card>
    );
  }
  const start = () =>
    write.run("write", async () => {
      const r = await api<{ fix: SavedFix }>(`${base}/fixes/write`, { body: { finding_id: f.id } });
      navigate(`/fixes/${r.fix.id}`);
    });
  return (
    <div className="space-y-4">
      <Heading
        crumbs={[{ label: "Fixes", to: "/fixes" }, { label: f.page }]}
        title={f.title}
        actions={
          <>
            <CopyButton text={stepsText(f)} label="Copy steps" className="!h-9" />
            {editor && <Button variant="money" onClick={() => setChoosing(true)}><Wrench className="h-4 w-4" strokeWidth={1.75} /> Fix this page</Button>}
          </>
        }
      />
      <div className="grid items-start gap-3 lg:grid-cols-[1.36fr_1fr]">
        <Card className="p-4">
          <h2 className="mb-4 text-sm">What to change</h2>
          <Steps steps={f.steps} />
          <p className="mt-5 border-t border-line pt-4 text-[13px] text-muted">How to see that it worked: {f.check}</p>
        </Card>
        <div className="space-y-3">
          <Why f={f} />
          <Card className="flex gap-3 p-4">
            <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} />
            <div className="text-[13px] leading-5"><div>We look again after 28 days</div><div className="text-muted">If you change it today, you see the result on {resultDay(Date.now())}</div></div>
          </Card>
        </div>
      </div>
      {editor && <AlreadyDone finding={f} />}
      <FixChooser open={choosing && editor} onClose={() => setChoosing(false)} finding={f} fixes={fixes.data} onWrite={start} busy={!!write.busy} error={write.error} />
    </div>
  );
}

function Why({ f }: { f: OpenFinding }) {
  const base = useBase();
  const pages = useApi<PagesResponse>(f.rule === "few_clicks" ? `${base}/pages?period=30d` : null);
  const rates = pages.data ? clickRates(pages.data.rows, f.page) : null;
  return (
    <Card className="p-4">
      <h2 className="mb-2 text-sm">Why this fix</h2>
      {rates && <RateBars rates={rates} />}
      <p className={cx("text-[13px] leading-5 text-muted", rates && "mt-4 border-t border-line pt-4")}>{f.reason}</p>
    </Card>
  );
}

function AlreadyDone({ finding }: { finding: OpenFinding }) {
  const base = useBase();
  const [, navigate] = useLocation();
  const [when, setWhen] = useState(today());
  const [note, setNote] = useState("");
  const { busy, error, run } = useAction();
  const save = (status: "done" | "skipped") =>
    run(status, async () => {
      // Noon of the chosen day in this browser, but never later than now.
      const at = Math.min(new Date(`${when}T12:00:00`).getTime(), Date.now());
      await api(`${base}/fixes`, { body: { finding_id: finding.id, status, note: note.trim() || null, ...(status === "done" ? { done_at: at } : {}) } });
      navigate(status === "done" ? "/fixes?tab=waiting" : "/fixes");
    });
  return (
    <Card className="p-4">
      <h2 className="text-sm">Already changed it?</h2>
      <p className="mt-1 mb-4 text-[13px] text-muted">Essy adds a mark to your charts and shows before and after</p>
      <form className="grid items-end gap-3 sm:grid-cols-[150px_1fr_auto_auto]" onSubmit={(e) => (e.preventDefault(), save("done"))}>
        <Field label="When"><input type="date" className="input" required max={today()} value={when} onChange={(e) => setWhen(e.target.value)} aria-label="When" /></Field>
        <Field label="What did you change?"><input className="input" maxLength={300} placeholder="Moved the answer to the top" value={note} onChange={(e) => setNote(e.target.value)} aria-label="What did you change?" /></Field>
        <Button type="submit" loading={busy === "done"} disabled={!when}>Mark as done</Button>
        <Button type="button" variant="ghost" loading={busy === "skipped"} onClick={() => save("skipped")}>Skip this fix</Button>
      </form>
      <div className="mt-3 empty:hidden"><ErrorBox error={error} /></div>
    </Card>
  );
}

function SavedFixScreen({ id }: { id: string }) {
  const base = useBase();
  const saved = useApi<{ fix: SavedFix; result?: SavedFix["result"] }>(`${base}/fixes/${encodeURIComponent(id)}`);
  const fixes = useApi<FixesResponse>(`${base}/fixes`);
  if (saved.error) return <ErrorBox error={saved.error} />;
  if (!saved.data || (!fixes.data && !fixes.error)) return <Loading />;
  const fix = { ...saved.data.fix, result: saved.data.result ?? saved.data.fix.result };
  if (fix.status === "proposed" && fix.proposal) return <Review fix={fix} fixes={fixes.data} onChange={saved.reload} />;
  return <Finished fix={fix} fixes={fixes.data} onChange={saved.reload} />;
}

interface Draft {
  from: string;
  to: string;
  approved: boolean;
  editing: boolean;
}

/** Old and new text next to each other. Only changes that were approved here, as they stand here, are sent. */
function Review({ fix, fixes, onChange }: { fix: SavedFix; fixes?: FixesResponse; onChange: () => void }) {
  const base = useBase();
  const { role } = useSite();
  const editor = canEdit(role);
  const [, navigate] = useLocation();
  const [list, setList] = useState<Draft[]>(() => fix.proposal!.changes.map((c) => ({ ...c, approved: false, editing: false })));
  const { busy, error, run } = useAction();
  const publisher = fixes?.publisher ?? null;
  const active = !!fixes?.plan?.active;
  const canWrite = active || !!fixes?.plan?.trial;
  const approved = list.filter((c) => c.approved);
  const edit = (i: number, patch: Partial<Draft>) => setList(list.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const clean = (c: Draft) => ({ from: c.from, to: c.to.trim() });

  const publish = () =>
    run("publish", async () => {
      // The server publishes the saved draft as a whole, and only if it's the same as what is sent. So the draft becomes
      // exactly the approved changes first; if publishing fails, the others are put back.
      const wanted = approved.map(clean);
      const summary = fix.proposal!.summary;
      const saved = await put<{ fix: SavedFix }>(`${base}/fixes/${fix.id}/proposal`, { summary, changes: wanted });
      const ready = saved.fix.proposal?.changes ?? [];
      const same = ready.length === wanted.length && ready.every((c, i) => c.from === wanted[i].from && c.to === wanted[i].to);
      try {
        if (!same) throw new Error("One of the approved changes is the same as the text now. Edit it, or don't approve it.");
        await api(`${base}/fixes/${fix.id}/publish`, { body: { changes: wanted } });
      } catch (err) {
        await put(`${base}/fixes/${fix.id}/proposal`, { summary, changes: list.map(clean) }).catch(() => {});
        throw err;
      }
      onChange();
    });
  const again = () => run("again", async () => {
    const r = await api<{ fix: SavedFix }>(`${base}/fixes/write`, { body: { finding_id: `${fix.rule}:${fix.page}` } });
    if (r.fix.proposal) setList(r.fix.proposal.changes.map((c) => ({ ...c, approved: false, editing: false })));
    if (r.fix.id === fix.id) onChange();
    else navigate(`/fixes/${r.fix.id}`);
  });
  const discard = () => run("discard", async () => (await api(`${base}/fixes/${fix.id}`, { method: "DELETE" }), navigate("/fixes")));
  const byHand = () => run("done", async () => (await api(`${base}/fixes`, { body: { finding_id: `${fix.rule}:${fix.page}`, status: "done", note: fix.proposal!.summary.slice(0, 300) || null, done_at: Date.now() } }), navigate("/fixes?tab=waiting")));

  return (
    <div className="space-y-4">
      <Heading
        crumbs={[{ label: "Fixes", to: "/fixes" }, { label: fix.page }]}
        title={`Review ${plural(list.length, "change")} to ${fix.page}`}
        sub={`${fix.source === "assistant" ? "Your AI tool wrote these" : "Essy wrote these"}. Nothing goes live until you approve it`}
        actions={editor && (
          <>
            <Button variant="ghost" loading={busy === "discard"} onClick={discard}>Throw away</Button>
            {canWrite && <Button loading={busy === "again"} onClick={again}><RotateCcw className="h-4 w-4" strokeWidth={1.75} /> Write again</Button>}
          </>
        )}
      />
      {fix.proposal!.summary && <p className="max-w-3xl text-sm whitespace-pre-wrap text-muted">{fix.proposal!.summary}</p>}
      {fix.published?.undone_at && <p className="text-[13px] text-muted">{fix.published.closed_at ? "The pull request was closed without merging" : "This change was undone"} on {day(fix.published.closed_at ?? fix.published.undone_at)}. You can edit it and publish it again.</p>}
      <Note title="Read the new text before you approve">An AI wrote it. Check names, numbers and prices, because it can be wrong.</Note>
      {list.map((c, i) => (
        <Card key={i} className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2.5">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-raised text-xs tabular">{i + 1}</span>
            <h2 className="flex-1 text-sm">Change {i + 1}</h2>
            {editor && (
              <>
                {!c.approved && <Button size="sm" onClick={() => edit(i, { editing: !c.editing })}><Pencil className="h-3.5 w-3.5" strokeWidth={1.75} /> {c.editing ? "Done editing" : "Edit"}</Button>}
                <Button size="sm" aria-pressed={c.approved} disabled={!c.to.trim()} className={cx(c.approved && "!bg-raised")} onClick={() => edit(i, { approved: !c.approved, editing: false })}>
                  {c.approved && <Check className="h-3.5 w-3.5 text-money" />} {c.approved ? "Approved" : "Approve"}
                </Button>
              </>
            )}
          </div>
          <div className="grid text-[13px] leading-5 md:grid-cols-2">
            <div className="p-4"><div className="mb-2 text-xs text-muted">Now</div><p className="whitespace-pre-wrap text-muted [overflow-wrap:anywhere]">{c.from}</p></div>
            <div className="border-t border-line p-4 md:border-t-0 md:border-l">
              <div className="mb-2 text-xs text-muted">New text</div>
              {c.editing ? <textarea className="input min-h-28 !text-[13px]" aria-label={`New text of change ${i + 1}`} maxLength={5000} value={c.to} onChange={(e) => edit(i, { to: e.target.value })} /> : <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{c.to}</p>}
            </div>
          </div>
        </Card>
      ))}
      <ErrorBox error={error} />
      {editor ? (
        <Card className="flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1 basis-60 text-[13px]">
            <div>{approved.length} of {list.length} approved{approved.length > 0 && approved.length < list.length ? ". The others are left out" : ""}</div>
            <div className="text-muted">
              {!publisher ? "Connect your website to publish from here, or copy the text and paste it in." : !active ? "Publishing from Essy is part of Pro. You can copy the text for free." : publisher.type === "wordpress" ? `Essy will change ${fix.page} in WordPress (${publisher.label}). You can undo it.` : `Essy will open a pull request on ${publisher.label}. It goes live when you merge it.`}
            </div>
          </div>
          {approved.length > 0 && <CopyButton text={approved.map((c) => c.to.trim()).join("\n\n")} label="Copy text" className="!h-9" />}
          {publisher && active ? (
            <Button variant="money" disabled={!approved.length || !!busy} loading={busy === "publish"} onClick={publish}>
              {publisher.type === "github" ? `Open a pull request with ${plural(approved.length, "change")}` : `Publish ${plural(approved.length, "change")}`}
            </Button>
          ) : (
            <>
              <Button loading={busy === "done"} disabled={!approved.length} onClick={byHand}>I pasted it in</Button>
              {!publisher && <LinkButton href="/fixes/connect" variant="money">Connect your website</LinkButton>}
            </>
          )}
        </Card>
      ) : (
        <p className="text-[13px] text-muted">An admin of this website can approve and publish these changes.</p>
      )}
    </div>
  );
}

function Finished({ fix, fixes, onChange }: { fix: SavedFix; fixes?: FixesResponse; onChange: () => void }) {
  const base = useBase();
  const { role } = useSite();
  const editor = canEdit(role);
  const [, navigate] = useLocation();
  const { busy, error, run } = useAction();
  const [sure, setSure] = useState(false);
  // While it is being published there is only a claim, without a type.
  const p = fix.published?.type ? fix.published : null;
  const r = fix.result;
  const remove = () => run("remove", async () => (await api(`${base}/fixes/${fix.id}`, { method: "DELETE" }), navigate("/fixes")));
  const rows = r?.before
    ? ([
        ["Visits from AI", r.before.page.ai_visits, r.after.page.ai_visits, r.before.site.ai_visits, r.after.site.ai_visits],
        ["AI visits that reached a goal", r.before.page.ai_goals, r.after.page.ai_goals, r.before.site.ai_goals, r.after.site.ai_goals],
        ["Google AI views", r.before.page.google_ai_views, r.after.page.google_ai_views, r.before.site.google_ai_views, r.after.site.google_ai_views],
        ["Clicks from Google AI", r.before.page.google_ai_clicks, r.after.page.google_ai_clicks, r.before.site.google_ai_clicks, r.after.site.google_ai_clicks],
      ] as const)
    : [];
  const show = (v: number | null) => (v === null ? "–" : num(v, false));
  return (
    <div className="space-y-4">
      <Heading
        crumbs={[{ label: "Fixes", to: "/fixes" }, { label: fix.page }]}
        title={fix.status === "skipped" ? `You skipped this: ${fix.title}` : fix.status === "in_review" ? `Merge the pull request to change ${fix.page}` : r?.ready ? `Before and after your change to ${fix.page}` : `Waiting for the result of ${fix.page}`}
        sub={fix.done_at ? `${fix.note || fix.title}, ${day(fix.done_at)}${r && !r.ready ? `. Day ${r.day} of ${RESULT_DAYS}, result on ${resultDay(fix.done_at)}` : ""}` : fix.title}
        actions={editor && (!p || p.undone_at || (fix.status === "in_review" && p.problem)) && <Button loading={busy === "remove"} onClick={remove}>{fix.status === "skipped" ? "Show it again" : "Remove from the list"}</Button>}
      />
      <ErrorBox error={error} />
      {p && (
        <Card className="flex flex-wrap items-center gap-3 p-4 text-[13px]">
          <div className="min-w-0 flex-1 basis-60">
            <div>{p.undone_at ? `Undone on ${day(p.undone_at)}` : p.type === "github" ? (p.merged_at ? "Merged on GitHub" : "Pull request opened") : "Published to WordPress"}</div>
            <div className="text-muted">{day(p.merged_at ?? p.at)}{fix.status === "in_review" ? ". The 28 days start when you merge it" : ""}</div>
            {fix.status === "in_review" && p.problem && <div className="mt-1 text-warn">{p.problem}</div>}
          </div>
          {/^https?:\/\//.test(p.url) && (
            <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 hover:bg-raised">
              {p.type === "github" ? "Open on GitHub" : "Open the page"} <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          {editor && !p.undone_at && !p.merged_at && fixes?.publisher && (sure ? (
            <>
              <Button variant="primary" loading={busy === "undo"} onClick={() => run("undo", async () => (await api(`${base}/fixes/${fix.id}/undo`, { body: {} }), setSure(false), onChange()))}>{p.type === "github" ? "Yes, close the pull request" : "Yes, put the old text back"}</Button>
              <Button variant="ghost" onClick={() => setSure(false)}>Cancel</Button>
            </>
          ) : <Button onClick={() => setSure(true)}>Undo</Button>)}
        </Card>
      )}
      {rows.length > 0 && (
        <Card className="overflow-hidden">
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full min-w-[560px] text-[13px]">
              <thead className="bg-raised text-xs text-muted">
                <tr className="h-10 [&>th]:px-4 [&>th]:text-right [&>th]:font-medium"><th className="!text-left">{r!.ready ? "28 days before and after" : `28 days before, ${plural(r!.day, "day")} after so far`}</th><th>Page before</th><th>Page after</th><th>Site before</th><th>Site after</th></tr>
              </thead>
              <tbody>
                {rows.map(([label, ...v]) => (
                  <tr key={label} className="h-11 border-t border-line [&>td]:px-4"><td>{label}</td>{v.map((x, i) => <td key={i} className={cx("text-right tabular", i > 1 && "text-muted")}>{show(x)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {fix.proposal && (
        <Card>
          <h2 className="border-b border-line px-4 py-3 text-sm">What was changed</h2>
          {fix.proposal.changes.map((c, i) => (
            <div key={i} className="grid gap-4 border-b border-line p-4 text-[13px] leading-5 last:border-0 md:grid-cols-2">
              <p className="whitespace-pre-wrap text-muted [overflow-wrap:anywhere]">{c.from}</p><p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{c.to}</p>
            </div>
          ))}
        </Card>
      )}
      {fix.status === "done" && <Note title="Essy shows what happened, not why">Other things change visits too, so the whole site is next to the page.</Note>}
      <Link href="/fixes" className="inline-block text-[13px] text-muted hover:text-ink">Back to all fixes</Link>
    </div>
  );
}
