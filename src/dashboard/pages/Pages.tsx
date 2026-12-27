import { RangeNote } from "../components/RangeNote";
import { Calendar, CheckCircle2, Eye, FileText, Hourglass, Search, Wrench, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import {
  clickRates, day, findingHref, type FixesResponse, type GoogleState, Heading, LinkButton, NotConnected, type OpenFinding, pageHref, type PageSignals, plural, RateBars, resultDay,
  type SavedFix, stepsText, Steps, todo, useBase,
} from "../ai/shared";
import { PeriodPicker } from "../components/Filters";
import { SectionTabs } from "../components/SectionTabs";
import { InBar } from "../components/Shell";
import { Card, CopyButton, cx, Empty, ErrorBox, Loading, Tabs } from "../components/ui";
import { useApi } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { money, num } from "../lib/format";
import { toSearch, useDashQuery } from "../lib/query";
import type { RangeInfo } from "../lib/types";

export interface PagesResponse {
  range: RangeInfo;
  currency: string;
  rows: PageSignals[];
  google: GoogleState;
  bots_seen: boolean;
  findings: OpenFinding[];
}

type Show = "all" | "fix" | "early";
const SHOWN = 50;

export default function Pages() {
  const base = useBase();
  const { site, role, canSeeRevenue } = useSite();
  const [q] = useDashQuery();
  const report = useApi<PagesResponse>(`${base}/pages?${toSearch({ ...q, filters: [] })}`);
  const fixes = useApi<FixesResponse>(`${base}/fixes`);
  const [show, setShow] = useState<Show>("all");
  const [search, setSearch] = useState("");
  const [all, setAll] = useState(false);
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const d = report.data;
  const waiting = fixes.data?.waiting ?? [];
  const editor = canEdit(role);

  const rows = useMemo(() => {
    const list = (d?.rows ?? []).map((p) => ({ p, todo: todo(p, d?.findings ?? [], waiting) }));
    const text = search.trim().toLowerCase();
    return list.filter((r) => (show === "all" || r.todo.kind === show) && (!text || r.p.page.toLowerCase().includes(text)));
  }, [d, waiting, show, search]);

  const first = d?.findings[0];
  // The first problem is open to start with; closing it keeps it closed.
  const page = picked === undefined ? (first?.page ?? null) : picked;
  const finding = d?.findings.find((f) => f.page === page);
  const signals = d?.rows.find((r) => r.page === page);
  const past = [...(fixes.data?.past ?? []).filter((f) => f.status === "done"), ...waiting];

  return (
    <div className="space-y-4">
      <InBar>
        <PeriodPicker range={d?.range} storageKey={site?.id ?? "site"} />
      </InBar>
      <Heading title={first ? `Fix ${first.page} first` : "What AI brings to each page"} sub={d ? `${plural(d.rows.length, "page")}, ${day(d.range.from)} to ${day(d.range.to - 1)}` : "Reading your pages"} />
      <RangeNote range={d?.range} what="This page" />
      <SectionTabs section="pages" />
      {report.error ? <ErrorBox error={report.error} /> : null}
      {!d ? (
        !report.error && <Loading />
      ) : !d.rows.length ? (
        <Card>
          <Empty title="No pages yet" icon={<FileText className="h-5 w-5" />}>
            Pages appear here after their first visit in these dates.
          </Empty>
        </Card>
      ) : (
        <div className={cx("grid items-start gap-3", page && (finding || signals) && "xl:grid-cols-[minmax(0,1fr)_336px]")}>
          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Tabs<Show> value={show} onChange={setShow} tabs={[{ value: "all", label: "All pages" }, { value: "fix", label: "To fix" }, { value: "early", label: "Too early" }]} />
              <label className="relative w-full sm:w-60">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted" strokeWidth={1.75} />
                <input className="input pl-9" placeholder="Search pages" aria-label="Search pages" value={search} onChange={(e) => setSearch(e.target.value)} />
              </label>
            </div>
            <PageTable d={d} rows={all ? rows : rows.slice(0, SHOWN)} picked={page} onPick={setPicked} canSeeRevenue={canSeeRevenue} editor={editor} />
            {rows.length > SHOWN && !all && (
              <button className="text-[13px] text-muted hover:text-ink" onClick={() => setAll(true)}>
                Show {rows.length - SHOWN} more
              </button>
            )}
            {past.length > 0 && <PastFixes fixes={past.slice(0, 5)} />}
          </div>
          {finding ? (
            <FindingPanel finding={finding} rows={d.rows} onClose={() => setPicked(null)} editor={editor} />
          ) : (
            signals && <QuietPanel p={signals} text={todo(signals, d.findings, waiting).text} onClose={() => setPicked(null)} />
          )}
        </div>
      )}
    </div>
  );
}

function PageTable({ d, rows, picked, onPick, canSeeRevenue, editor }: { d: PagesResponse; rows: { p: PageSignals; todo: ReturnType<typeof todo> }[]; picked: string | null; onPick: (p: string) => void; canSeeRevenue: boolean; editor: boolean }) {
  const [, navigate] = useLocation();
  const open = (page: string) => {
    // On a phone the panel would open far below the list, so the page's own screen opens instead.
    if (window.matchMedia("(min-width: 1280px)").matches) onPick(page);
    else navigate(pageHref(page));
  };
  const right = "px-3 text-right font-medium whitespace-nowrap";
  return (
    <Card className="overflow-hidden">
      <div className="scrollbar-thin overflow-x-auto">
        <table className="w-full min-w-[640px] text-[13px]">
          <thead className="bg-raised text-xs text-muted">
            <tr className="h-10">
              <th className="px-4 text-left font-medium">Page</th>
              <th className={right}>Visits from AI</th>
              {canSeeRevenue && <th className={right}>Money from AI</th>}
              <th className={right}>Google AI views</th>
              <th className={right}>Bot reads</th>
              <th className="px-4 text-left font-medium">What to do</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, todo: t }) => (
              <tr key={p.page} onClick={() => open(p.page)} className={cx("h-12 cursor-pointer border-t border-line hover:bg-raised", picked === p.page && "bg-raised")}>
                <td className="max-w-[240px] px-4">
                  <button className="block max-w-full truncate text-left" title={p.page} onClick={(e) => (e.stopPropagation(), open(p.page))}>
                    {p.page}
                  </button>
                </td>
                <td className="px-3 text-right tabular">{num(p.ai_visits, false)}</td>
                {canSeeRevenue && <td className={cx("px-3 text-right tabular", p.ai_revenue > 0 && "text-money")}>{money(p.ai_revenue, d.currency)}</td>}
                <td className="px-3 text-right tabular">{p.google_ai_views === null ? <span className="text-muted">–</span> : num(p.google_ai_views, false)}</td>
                <td className="px-3 text-right tabular">{d.bots_seen ? num(p.bot_reads, false) : <span className="text-muted">–</span>}</td>
                <td className="max-w-[240px] px-4">
                  <span className={cx("flex items-center gap-2", t.kind !== "fix" && "text-muted")}>
                    {t.kind === "fix" && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warn-dot" />}
                    <span className="truncate" title={t.text}>{t.text}</span>
                  </span>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr className="h-24 border-t border-line">
                <td colSpan={6} className="text-center text-muted">No pages match</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-4 py-3 text-xs text-muted">
        <span>Four separate counts. They are not the same people.</span>
        {!d.google.ready && (
          <span>
            Google AI: {d.google.connected ? "waiting for the first numbers" : <NotConnected canConnect={editor} />}
          </span>
        )}
        {!d.bots_seen && <span>AI bots: <NotConnected to="/bots" canConnect={editor} /></span>}
      </div>
    </Card>
  );
}

function PanelTop({ page, title, onClose }: { page: string; title: string; onClose: () => void }) {
  return (
    <div className="border-b border-line p-4">
      <div className="flex items-center justify-between gap-2 text-[13px] text-muted">
        <span className="truncate">{page}</span>
        <button onClick={onClose} aria-label="Close" className="-m-1 rounded-md p-1 hover:bg-raised hover:text-ink">
          <X className="h-4 w-4" />
        </button>
      </div>
      <h2 className="mt-2 text-lg leading-6 font-medium [overflow-wrap:anywhere]">{title}</h2>
    </div>
  );
}

function FindingPanel({ finding, rows, onClose, editor }: { finding: OpenFinding; rows: PageSignals[]; onClose: () => void; editor: boolean }) {
  const rates = finding.rule === "few_clicks" ? clickRates(rows, finding.page) : null;
  return (
    <Card className="hidden xl:block">
      <PanelTop page={finding.page} title={finding.title} onClose={onClose} />
      <div className="border-b border-line p-4">
        {rates && <RateBars rates={rates} />}
        <p className={cx("text-[13px] leading-5 text-muted", rates && "mt-4")}>{finding.reason}</p>
      </div>
      <div className="border-b border-line p-4">
        <h3 className="mb-3 text-sm">What to change</h3>
        <Steps steps={finding.steps} />
      </div>
      <div className="p-4">
        <div className="flex flex-wrap gap-2">
          {editor && (
            <LinkButton href={findingHref(finding)} variant="money">
              <Wrench className="h-4 w-4" strokeWidth={1.75} /> Fix this page
            </LinkButton>
          )}
          <CopyButton text={stepsText(finding)} label="Copy steps" className="!h-9" />
        </div>
        <h3 className="mt-5 mb-3 text-xs text-muted">What happens next</h3>
        <ul className="space-y-3 text-[13px]">
          <li className="flex gap-3"><Eye className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} /> You see the old and new text side by side</li>
          <li className="flex gap-3"><CheckCircle2 className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} /> You approve it before it goes live</li>
          <li className="flex gap-3"><Calendar className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} /> Essy compares the numbers after 28 days</li>
        </ul>
        <Link href={pageHref(finding.page)} className="mt-5 inline-block text-[13px] text-muted hover:text-ink">See everything about this page</Link>
      </div>
    </Card>
  );
}

function QuietPanel({ p, text, onClose }: { p: PageSignals; text: string; onClose: () => void }) {
  return (
    <Card className="hidden xl:block">
      <PanelTop page={p.page} title={text} onClose={onClose} />
      <div className="p-4">
        <p className="mb-4 text-[13px] leading-5 text-muted">AI apps sent {plural(p.ai_visits, "visit")} to this page in these dates.</p>
        <LinkButton href={pageHref(p.page)}>Open this page</LinkButton>
      </div>
    </Card>
  );
}

function PastFixes({ fixes }: { fixes: SavedFix[] }) {
  return (
    <Card>
      <h2 className="border-b border-line px-4 py-3 text-sm">What happened after your past fixes</h2>
      <ul className="px-4">
        {fixes.map((f) => {
          const r = f.result;
          return (
            <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-3 text-[13px] last:border-0">
              {r?.ready ? <CheckCircle2 className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} /> : <Hourglass className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} />}
              <Link href={`/fixes/${f.id}`} className="max-w-[40%] truncate hover:underline">{f.page}</Link>
              <span className="min-w-0 flex-1 truncate text-muted">{f.note || f.title}{f.done_at ? `, ${day(f.done_at)}` : ""}</span>
              <span className="tabular">
                {r?.ready && r.before ? `${num(r.before.page.ai_visits, false)} to ${plural(r.after.page.ai_visits, "AI visit")}` : f.done_at ? <span className="text-muted">Result on {resultDay(f.done_at)}</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="px-4 pb-3 text-xs text-muted">These are the 28 days before and after. Other things can change visits too.</p>
    </Card>
  );
}
