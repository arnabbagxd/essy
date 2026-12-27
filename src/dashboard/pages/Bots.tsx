import { Bot, Check, FileSearch } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { BotSetup } from "../ai/BotSetup";
import { AiLogo } from "../ai/logos";
import { day, findingHref, type FixesResponse, Heading, LineTabs, LinkButton, Note, type PageCheck, pageHref, Pill, plural, type SavedFix, useAction, useBase, useParam } from "../ai/shared";
import { PeriodPicker } from "../components/Filters";
import { InBar } from "../components/Shell";
import { Button, Card, CopyButton, cx, Empty, ErrorBox, Loading } from "../components/ui";
import { api, useApi } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { num, timeAgo } from "../lib/format";
import { toSearch, useDashQuery } from "../lib/query";
import type { RangeInfo } from "../lib/types";
import { checkFacts, Mark } from "./PageDetails";
import type { PagesResponse } from "./Pages";

type Category = "ai_training" | "ai_search" | "ai_user" | "search";
interface BotRow {
  name: string;
  operator: string | null;
  category: Category;
  hits: number;
  verified: number;
  fake: number;
  blocked: number;
  errors: number;
  can_verify: boolean;
  pages: number;
}
interface BotReport {
  range: RangeInfo;
  summary: Record<Category, number> & { hits: number; fake: number };
  crawlers: BotRow[];
  pages: { path: string; hits: number }[];
  pattern: string;
}
type Tab = "visits" | "blocked" | "checkup";

const KINDS = [
  { key: "ai_training", label: "Learning", note: "To train AI models", color: "bg-ink" },
  { key: "ai_search", label: "Searching", note: "To find pages for AI answers", color: "bg-zinc-400" },
  { key: "ai_user", label: "Asked by a person", note: "Opened live during a chat", color: "bg-action" },
] as const;
const kindOf = (c: Category) => KINDS.find((k) => k.key === c)?.label ?? "Search engine";

export default function Bots() {
  const { statsBase, site, role, isPublic } = useSite();
  const base = useBase();
  const [q] = useDashQuery();
  const [tab, setTab] = useParam("tab", "visits");
  const period = toSearch({ ...q, filters: [] });
  const own = (path: string) => (isPublic || !site ? null : `${base}${path}`);
  const report = useApi<BotReport>(`${statsBase}/crawlers?${period}`);
  const pages = useApi<PagesResponse>(own(`/pages?${period}`));
  const fixes = useApi<FixesResponse>(own("/fixes"));
  const checks = useApi<{ checks: PageCheck[] }>(own("/checks"));
  const { busy, error, run } = useAction();
  const editor = !isPublic && canEdit(role);
  const d = report.data;
  const ai = d ? KINDS.reduce((a, k) => a + d.summary[k.key], 0) : 0;
  const list = checks.data?.checks ?? [];
  const easy = list.filter((c) => { const f = checkFacts(c); return f.open && f.read; }).length;
  const blocked = list.filter((c) => c.blocked.length);
  const reloadAll = () => (checks.reload(), fixes.reload(), pages.reload());
  const check = () => run("check", async () => (await api(`${base}/checks`, { body: {} }), reloadAll()));

  const title = tab === "blocked"
    ? !list.length ? "Are AI bots kept out?" : blocked.length ? `${plural(blocked.length, "page")} ${blocked.length === 1 ? "is" : "are"} closed to search bots` : "Search bots can open your checked pages"
    : tab === "checkup" ? (list.length ? `${easy} of your ${plural(list.length, "checked page")} can be opened and read by AI` : "Can AI read your pages?")
    : !d ? "AI bots" : d.summary.hits ? `AI bots came to your website ${plural(ai, "time")}` : "See which AI bots read your pages";
  const checkedAt = list.length ? Math.max(...list.map((c) => c.checked_at)) : null;

  return (
    <div className="space-y-4">
      {tab === "visits" && <InBar><PeriodPicker range={d?.range} storageKey={site?.id ?? "site"} /></InBar>}
      <Heading
        title={title}
        sub={tab === "visits" ? d && `${day(d.range.from)} to ${day(d.range.to - 1)}` : checkedAt ? `Checked ${timeAgo(checkedAt)}. This is free` : "Essy opens your pages the way an AI bot does. This is free"}
        actions={tab !== "visits" && editor ? <Button loading={busy === "check"} onClick={check}>{list.length ? "Check again" : "Check my pages"}</Button> : undefined}
      />
      {!isPublic && <LineTabs<Tab> value={tab as Tab} onChange={setTab} tabs={[{ value: "visits", label: "Visits" }, { value: "blocked", label: "Blocked pages", count: blocked.length }, { value: "checkup", label: "Check-up" }]} />}
      <ErrorBox error={error} />
      {isPublic || tab === "visits" ? (
        <>
          <ErrorBox error={report.error} />
          {!d ? !report.error && <Loading /> : !d.summary.hits && !d.summary.fake ? (
            <>
              <Card><Empty title="No bot visits yet" icon={<Bot className="h-5 w-5" />}>{editor ? "If you haven't connected AI bots, follow the steps below. If you have, choose more days." : "No visits in these dates, or AI bots aren't connected yet."}</Empty></Card>
              {editor && <BotSetup pattern={d.pattern} />}
            </>
          ) : <Visits d={d} ai={ai} pages={pages.data} blocked={blocked} onBlocked={() => setTab("blocked")} editor={editor} />}
        </>
      ) : checks.error ? <ErrorBox error={checks.error} /> : !checks.data ? <Loading /> : tab === "blocked" ? (
        <Blocked blocked={blocked} fixes={fixes.data} pages={pages.data} checked={list.length} editor={editor} onChange={reloadAll} />
      ) : <CheckUp list={list} fixes={fixes.data} editor={editor} />}
    </div>
  );
}

function Confirmed({ b }: { b: BotRow }) {
  if (!b.can_verify) return <span className="text-muted" title={`${b.operator ?? "Its owner"} doesn't publish which addresses it uses`}>Can't check</span>;
  if (!b.verified) return <span className="text-muted" title="Your server didn't send the address these visits came from">No address sent</span>;
  if (b.verified >= b.hits) return <Check className="ml-auto h-4 w-4 text-money" aria-label="Confirmed" />;
  return <span className="tabular">{num(b.verified, false)} of {num(b.hits, false)}</span>;
}

function Visits({ d, ai, pages, blocked, onBlocked, editor }: { d: BotReport; ai: number; pages?: PagesResponse; blocked: PageCheck[]; onBlocked: () => void; editor: boolean }) {
  const [setup, setSetup] = useState(false);
  const bots = d.crawlers.filter((b) => b.category !== "search" && b.hits > 0);
  const engines = d.crawlers.filter((b) => b.category === "search" && b.hits > 0);
  // Share links have no numbers per page for AI bots alone.
  const top = pages ? pages.rows.filter((p) => p.bot_reads > 0).map((p) => ({ path: p.page, hits: p.bot_reads })).sort((a, b) => b.hits - a.hits).slice(0, 10) : d.pages.slice(0, 10);
  const max = Math.max(1, ...top.map((p) => p.hits));
  return (
    <>
      <Card>
        <div className="grid sm:grid-cols-3">
          {KINDS.map((k) => (
            <div key={k.key} className="border-line p-4 not-first:border-t sm:not-first:border-t-0 sm:not-first:border-l">
              <div className="flex items-center gap-2 text-[13px]"><span className={cx("h-2 w-2 rounded-sm", k.color)} />{k.label}</div>
              <div className="mt-1 text-xl tabular">{num(d.summary[k.key], false)}</div>
              <div className="mt-1 text-xs text-muted">{k.note}</div>
            </div>
          ))}
        </div>
        {ai > 0 && (
          <div className="flex gap-0.5 border-t border-line p-4" aria-hidden>
            {KINDS.filter((k) => d.summary[k.key]).map((k) => <span key={k.key} className={cx("h-2.5 rounded-sm", k.color)} style={{ flexGrow: d.summary[k.key], flexBasis: 2 }} />)}
          </div>
        )}
      </Card>
      <div className="grid items-start gap-3 lg:grid-cols-[1.36fr_1fr]">
        <div className="min-w-0 space-y-3">
          <BotTable title="Bot" rows={bots} />
          {d.summary.fake > 0 && <Note>{plural(d.summary.fake, "visit")} only claimed to be a known bot. They are left out.</Note>}
          {engines.length > 0 && <BotTable title="Normal search engines" rows={engines} />}
        </div>
        <Card className="overflow-hidden">
          <div className="flex h-10 items-center justify-between bg-raised px-4 text-xs text-muted"><span>Page</span><span>{pages ? "AI bot reads" : "Visits by all bots"}</span></div>
          <ul className="space-y-1 p-2">
            {top.map((p) => (
              <li key={p.path} className="flex h-8 items-center gap-3 text-[13px]">
                <span className="relative flex h-full min-w-0 flex-1 items-center px-2">
                  <span className="absolute inset-y-0 left-0 rounded-md bg-bar" style={{ width: `${(p.hits / max) * 100}%` }} />
                  {pages ? <Link href={pageHref(p.path)} className="relative truncate hover:underline" title={p.path}>{p.path}</Link> : <span className="relative truncate">{p.path}</span>}
                </span>
                <span className="w-14 pr-2 text-right tabular">{num(p.hits, false)}</span>
              </li>
            ))}
            {!top.length && <li className="py-6 text-center text-[13px] text-muted">No pages in these dates</li>}
          </ul>
        </Card>
      </div>
      {blocked.length > 0 && (
        <Card className="flex flex-wrap items-center gap-3 p-4">
          <span className="h-1.5 w-1.5 rounded-full bg-warn-dot" />
          <div className="min-w-0 flex-1 text-[13px]"><div className="truncate">Search bots can't open {blocked[0].path}{blocked.length > 1 ? ` and ${blocked.length - 1} more` : ""}</div><div className="text-muted">Your robots.txt file keeps {blocked[0].blocked.join(", ")} away</div></div>
          <Button onClick={onBlocked}>See blocked pages</Button>
        </Card>
      )}
      <p className="text-xs text-muted">“Confirmed” means the visit came from an address the bot's owner publishes, not only a name.</p>
      {editor && (setup ? <BotSetup pattern={d.pattern} /> : <Button variant="ghost" className="-ml-3" onClick={() => setSetup(true)}>Show the setup steps</Button>)}
    </>
  );
}

function BotTable({ title, rows }: { title: string; rows: BotRow[] }) {
  return (
    <Card className="overflow-hidden">
      <div className="scrollbar-thin overflow-x-auto">
        <table className="w-full min-w-[520px] text-[13px]">
          <thead className="bg-raised text-xs text-muted">
            <tr className="h-10 [&>th]:px-4 [&>th]:font-medium"><th className="text-left">{title}</th><th className="text-left">Why it comes</th><th className="text-right">Visits</th><th className="text-right">Turned away</th><th className="text-right">Confirmed</th></tr>
          </thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.name} className="h-12 border-t border-line [&>td]:px-4">
                <td><span className="flex items-center gap-2"><AiLogo name={b.name} />{b.name}</span></td>
                <td className="text-muted">{kindOf(b.category)}</td>
                <td className="text-right tabular">{num(b.hits, false)}</td>
                <td className={cx("text-right tabular", !(b.blocked + b.errors) && "text-muted")} title={`${b.blocked} blocked, ${b.errors} errors`}>{num(b.blocked + b.errors, false)}</td>
                <td className="text-right">{<Confirmed b={b} />}</td>
              </tr>
            ))}
            {!rows.length && <tr className="h-20 border-t border-line"><td colSpan={5} className="text-center text-muted">No AI bots in these dates</td></tr>}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Blocked({ blocked, fixes, pages, checked, editor, onChange }: { blocked: PageCheck[]; fixes?: FixesResponse; pages?: PagesResponse; checked: number; editor: boolean; onChange: () => void }) {
  const base = useBase();
  const { busy, error, run } = useAction();
  const meant = (fixes?.past ?? []).filter((f) => f.rule === "blocked_bot" && f.status === "skipped");
  const open = blocked.filter((c) => !meant.some((f) => f.page === c.path));
  const turned = (pages?.rows ?? []).filter((p) => p.bot_blocked + p.bot_errors > 0 && !open.some((c) => c.path === p.page)).sort((a, b) => b.bot_blocked + b.bot_errors - a.bot_blocked - a.bot_errors).slice(0, 20);
  if (!checked && !turned.length) return <Card><Empty title="Your pages haven't been checked" icon={<FileSearch className="h-5 w-5" />}>{editor ? "Press “Check my pages” to see if your robots.txt file keeps AI search bots out." : "An admin of this website can start the check."}</Empty></Card>;
  return (
    <>
      <ErrorBox error={error} />
      {open.map((c) => {
        const finding = fixes?.findings.find((f) => f.rule === "blocked_bot" && f.page === c.path);
        return (
          <Card key={c.path} className="grid lg:grid-cols-[1.4fr_1fr]">
            <div className="p-4">
              <Pill dot="warn">Needs fixing</Pill>
              <h2 className="mt-2 text-lg leading-6 [overflow-wrap:anywhere]">{c.path} is closed to {c.blocked.length > 2 ? plural(c.blocked.length, "bot") : c.blocked.join(" and ")}</h2>
              <p className="mt-2 text-[13px] leading-5 text-muted">Your robots.txt file tells {c.blocked.join(", ")} to stay away, so this page can't be used in their answers. If you did that on purpose, tell Essy and it stops asking.</p>
              {editor && (
                <div className="mt-5 flex flex-wrap gap-2">
                  {finding && <LinkButton href={findingHref(finding)} variant="money">See the steps</LinkButton>}
                  {finding && <Button loading={busy === c.path} onClick={() => run(c.path, async () => (await api(`${base}/fixes`, { body: { finding_id: finding.id, status: "skipped", note: "Blocked on purpose" } }), onChange()))}>I blocked it on purpose</Button>}
                </div>
              )}
            </div>
            <div className="border-t border-line p-4 text-[13px] lg:border-t-0 lg:border-l">
              <div className="mb-2 text-xs text-muted">Add this line to robots.txt</div>
              <pre className="overflow-x-auto rounded-lg bg-raised p-3 font-mono text-xs">{`Allow: ${c.path}`}</pre>
              <p className="mt-2 mb-3 text-xs leading-5 text-muted">Put it in the same group as the “Disallow” line that blocks the page. Don't start a new group for the bot: it would then ignore your other rules.</p>
              <CopyButton text={`Allow: ${c.path}`} label="Copy the line" />
            </div>
          </Card>
        );
      })}
      {!open.length && checked > 0 && <Card><Empty title="Nothing to fix">Your robots.txt file lets search bots open the {plural(checked, "page")} Essy checked.</Empty></Card>}
      {turned.length > 0 && (
        <SimpleList title="Pages where AI bots were turned away">
          {turned.map((p) => <li key={p.page} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line py-3 text-[13px] last:border-0"><Link href={pageHref(p.page)} className="min-w-0 flex-1 basis-40 truncate hover:underline">{p.page}</Link><span className="text-muted tabular">{[p.bot_blocked && `blocked ${plural(p.bot_blocked, "time")}`, p.bot_errors && plural(p.bot_errors, "error")].filter(Boolean).join(", ")}</span></li>)}
        </SimpleList>
      )}
      {meant.length > 0 && (
        <SimpleList title="Blocked by you, on purpose">
          {meant.map((f: SavedFix) => <li key={f.id} className="flex items-center gap-3 border-b border-line py-2.5 text-[13px] last:border-0"><span className="min-w-0 flex-1 truncate">{f.page}</span>{editor && <Button size="sm" loading={busy === f.id} onClick={() => run(f.id, async () => (await api(`${base}/fixes/${f.id}`, { method: "DELETE" }), onChange()))}>Undo</Button>}</li>)}
        </SimpleList>
      )}
      <p className="text-xs text-muted">Bots that only learn from pages, like GPTBot, aren't counted as a problem. Blocking those is your choice and doesn't remove you from AI search.</p>
    </>
  );
}

function SimpleList({ title, children }: { title: string; children: ReactNode }) {
  return <Card><h2 className="border-b border-line px-4 py-3 text-sm">{title}</h2><ul className="px-4">{children}</ul></Card>;
}

const CHECK_RULES = ["ai_visitors_error", "blocked_bot", "noindex", "broken_page", "needs_scripts"];

function CheckUp({ list, fixes, editor }: { list: PageCheck[]; fixes?: FixesResponse; editor: boolean }) {
  if (!list.length) return <Card><Empty title="Your pages haven't been checked" icon={<FileSearch className="h-5 w-5" />}>{editor ? "Press “Check my pages”. Essy opens your most important pages, up to 20." : "An admin of this website can start the check."}</Empty></Card>;
  const todo = (fixes?.findings ?? []).filter((f) => CHECK_RULES.includes(f.rule));
  return (
    <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Card className="overflow-hidden">
        <div className="scrollbar-thin overflow-x-auto">
          <table className="w-full min-w-[520px] text-[13px]">
            <thead className="bg-raised text-xs text-muted"><tr className="h-10 [&>th]:px-4 [&>th]:font-medium"><th className="text-left">Page</th><th>Can open</th><th>Can read</th><th>Answers first</th><th>Up to date</th></tr></thead>
            <tbody>
              {list.map((c) => {
                const f = checkFacts(c);
                return (
                  <tr key={c.path} className="h-11 border-t border-line [&>td]:px-4">
                    <td className="max-w-[220px]"><Link href={pageHref(c.path)} className="block truncate hover:underline" title={c.path}>{c.path}</Link></td>
                    {[f.open, f.read, f.first, f.fresh].map((ok, i) => <td key={i} className="text-center"><Mark ok={ok} /></td>)}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="border-t border-line px-4 py-3 text-xs leading-5 text-muted">Can read: the text is there without running scripts. Up to date: changed in the last 12 months. A question mark means the page doesn't say.</p>
      </Card>
      <div className="space-y-3">
        <Card>
          <h2 className="border-b border-line px-4 py-3 text-sm">{todo.length ? `${plural(todo.length, "thing")} to fix` : "Nothing urgent to fix"}</h2>
          <ul className="px-4">
            {todo.slice(0, 6).map((f) => <li key={f.id} className="border-b border-line py-3 text-[13px] last:border-0"><Link href={findingHref(f)} className="[overflow-wrap:anywhere] hover:underline">{f.title}</Link></li>)}
          </ul>
          {todo.length > 0 && <div className="border-t border-line p-4"><LinkButton href="/fixes" variant="money">See all fixes</LinkButton></div>}
        </Card>
        <Card className="p-4 text-[13px] leading-5"><h2 className="mb-1 text-sm">This doesn't promise a place in AI answers</h2><p className="text-muted">It removes the common reasons AI can't use a page. AI companies decide what they show.</p></Card>
      </div>
    </div>
  );
}
