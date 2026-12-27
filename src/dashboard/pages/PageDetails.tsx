import { RangeNote } from "../components/RangeNote";
import { Check, X } from "lucide-react";
import { useSearch } from "wouter";
import { AiLogo } from "../ai/logos";
import {
  clickRates, day, findingHref, type GoogleState, Heading, LinkButton, NotConnected, type OpenFinding, type PageCheck, type PageSignals, plural, RateBars, useAction, useBase,
} from "../ai/shared";
import { PeriodPicker } from "../components/Filters";
import { InBar } from "../components/Shell";
import { Button, Card, cx, Empty, ErrorBox, Loading } from "../components/ui";
import { api, useApi } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { money, num } from "../lib/format";
import { toSearch, useDashQuery } from "../lib/query";
import type { RangeInfo } from "../lib/types";
import type { PagesResponse } from "./Pages";

interface DetailResponse {
  range: RangeInfo;
  currency: string;
  page: PageSignals | null;
  check: PageCheck | null;
  findings: OpenFinding[];
  sources: { source: string | null; visits: number; revenue?: number }[];
  google_days: { ts: number; views: number; clicks: number }[];
  google?: GoogleState;
  bots_seen?: boolean;
}

export default function PageDetails() {
  const path = new URLSearchParams(useSearch()).get("path") ?? "/";
  const base = useBase();
  const { site, role, canSeeRevenue } = useSite();
  const [q] = useDashQuery();
  const period = toSearch({ ...q, filters: [] });
  const detail = useApi<DetailResponse>(`${base}/pages/detail?${period}&path=${encodeURIComponent(path)}`);
  // Every page of the website, to compare this one with the others.
  const list = useApi<PagesResponse>(`${base}/pages?${period}`);
  const { busy, error, run } = useAction();
  const d = detail.data;
  const p = d?.page;
  const editor = canEdit(role);
  const finding = d?.findings[0];
  const rates = list.data ? clickRates(list.data.rows, path) : null;
  const botsSeen = d?.bots_seen ?? list.data?.bots_seen;

  return (
    <div className="space-y-4">
      <InBar>
        <PeriodPicker range={d?.range} storageKey={site?.id ?? "site"} />
      </InBar>
      <Heading
        crumbs={[{ label: "Pages", to: "/pages" }, { label: path }]}
        title={finding?.title ?? path}
        sub={d ? `${day(d.range.from)} to ${day(d.range.to - 1)}` : undefined}
        actions={finding && editor ? <LinkButton href={findingHref(finding)} variant="money">Fix this page</LinkButton> : undefined}
      />
      <RangeNote range={d?.range} what="This page" />
      <ErrorBox error={detail.error ?? error} />
      {!d ? (
        !detail.error && <Loading />
      ) : (
        <>
          <Card className="grid overflow-hidden sm:grid-cols-2 xl:grid-cols-4">
            <Signal over="AI finds you" label="AI bot reads" value={botsSeen ? num(p?.bot_reads ?? 0, false) : null} to="/bots" editor={editor} warn={!!p?.bot_blocked} note={p?.bot_blocked ? `Blocked ${plural(p.bot_blocked, "time")}` : "AI bots that opened this page"} />
            <Signal over="Google shows you" label="Google AI views" value={p && p.google_ai_views !== null ? num(p.google_ai_views, false) : list.data?.google.connected ? "Waiting" : null} editor={editor} warn={finding?.rule === "few_clicks"} note={p?.google_ai_clicks != null ? `Clicked ${plural(p.google_ai_clicks, "time")}` : "From Google Search Console"} />
            <Signal over="People come" label="Visits from AI" value={num(p?.ai_visits ?? 0, false)} editor={editor} note={`${plural(p?.ai_goals ?? 0, "visit")} reached a goal`} />
            {canSeeRevenue && <Signal over="You earn" label="Money from AI" value={money(p?.ai_revenue ?? 0, d.currency)} editor={editor} note={`${money(p?.revenue ?? 0, d.currency)} from all visits`} />}
          </Card>
          <p className="text-xs text-muted">Four separate counts. They are not the same people.</p>

          <div className="grid gap-3 xl:grid-cols-[minmax(0,1.36fr)_minmax(0,1fr)]">
            <Card className="p-4">
              <h2 className="mb-4 text-sm">Google AI views</h2>
              {p?.google_ai_views == null ? (
                list.data?.google.connected ? <Empty title="Waiting for the first numbers from Google" /> : <Empty title="Not connected">{editor ? <NotConnected /> : "An admin can connect Google Search Console."}</Empty>
              ) : (
                <ViewBars days={d.google_days} />
              )}
            </Card>
            <Card className="p-4">
              <h2 className="mb-1 text-sm">{rates ? "Compared with your other pages" : "What Essy found"}</h2>
              {rates && <RateBars rates={rates} />}
              <p className={cx("text-[13px] leading-5 text-muted", rates && "mt-4 border-t border-line pt-4")}>
                {finding ? finding.reason : "Nothing to fix here right now. Essy only shows a problem when there are enough visits or views to be sure."}
              </p>
            </Card>
            <Card className="p-4">
              <h2 className="mb-3 text-sm">Where its AI visits come from</h2>
              <Sources rows={d.sources} currency={d.currency} showMoney={canSeeRevenue} />
            </Card>
            <Card className="p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm">Can AI use this page?</h2>
                {editor && (
                  <Button size="sm" loading={busy === "check"} onClick={() => run("check", async () => (await api(`${base}/checks`, { body: { paths: [path] } }), detail.reload()))}>
                    {d.check ? "Check again" : "Check this page"}
                  </Button>
                )}
              </div>
              {d.check ? <CheckFacts c={d.check} /> : <p className="text-[13px] text-muted">Essy hasn't opened this page yet.</p>}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function Signal({ over, label, value, note, to, editor, warn }: { over: string; label: string; value: string | null; note: string; to?: string; editor: boolean; warn?: boolean }) {
  return (
    <div className={cx("border-line p-4 not-first:border-t sm:not-first:border-t-0 sm:not-first:border-l", warn && "bg-raised")}>
      <div className="text-xs text-muted">{over}</div>
      <div className="mt-1 text-[13px]">{label}</div>
      {value === null ? <div className="mt-2 text-sm"><NotConnected to={to} canConnect={editor} /></div> : <div className="mt-0.5 text-xl tabular">{value}</div>}
      {value !== null && (
        <div className="mt-2 flex items-center gap-2 text-xs text-muted">
          {warn && <span className="h-1.5 w-1.5 rounded-full bg-warn-dot" />}
          {note}
        </div>
      )}
    </div>
  );
}

/** Days put together into at most eight bars, with the clicks of the same days under each. */
function ViewBars({ days }: { days: DetailResponse["google_days"] }) {
  if (!days.length) return <Empty title="Google didn't show this page in AI answers in these dates" />;
  const size = Math.ceil(days.length / 8);
  const bars = Array.from({ length: Math.ceil(days.length / size) }, (_, i) => {
    const part = days.slice(i * size, (i + 1) * size);
    return { ts: Number(part[0].ts), views: part.reduce((a, x) => a + Number(x.views), 0), clicks: part.reduce((a, x) => a + Number(x.clicks), 0) };
  });
  const max = Math.max(...bars.map((b) => b.views), 1);
  return (
    <div className="scrollbar-thin overflow-x-auto">
      <div className="flex min-w-[320px] items-end gap-3">
        {bars.map((b) => (
          <div key={b.ts} className="min-w-0 flex-1 text-center text-xs">
            <div className="tabular">{num(b.views)}</div>
            <div className="mx-auto mt-1.5 w-full max-w-14 rounded-t-md bg-zinc-300 dark:bg-zinc-700" style={{ height: `${Math.max(2, (b.views / max) * 128)}px` }} />
            <div className="mt-2 truncate text-muted">{day(b.ts)}</div>
            <div className="mt-2 border-t border-line pt-2 tabular">{plural(b.clicks, "click")}</div>
          </div>
        ))}
      </div>
      {size > 1 && <p className="mt-3 text-xs text-muted">Each bar is {size} days</p>}
    </div>
  );
}

function Sources({ rows, currency, showMoney }: { rows: DetailResponse["sources"]; currency: string; showMoney: boolean }) {
  if (!rows.length) return <Empty title="No visits from AI in these dates" />;
  const max = Math.max(...rows.map((r) => r.visits), 1);
  return (
    <ul className="space-y-1">
      {rows.map((r) => (
        <li key={r.source ?? ""} className="flex h-8 items-center gap-3 text-[13px]">
          <div className="relative flex h-full min-w-0 flex-1 items-center gap-2 px-2">
            <span className="absolute inset-y-0 left-0 rounded-md bg-bar" style={{ width: `${Math.max(2, (r.visits / max) * 100)}%` }} />
            <span className="relative"><AiLogo name={r.source ?? ""} /></span>
            <span className="relative truncate">{r.source || "Other AI apps"}</span>
          </div>
          <span className="w-14 text-right tabular">{num(r.visits, false)}</span>
          {showMoney && <span className={cx("w-20 text-right tabular", r.revenue ? "text-money" : "text-muted")}>{money(r.revenue ?? 0, currency)}</span>}
        </li>
      ))}
    </ul>
  );
}

export function checkFacts(c: PageCheck) {
  const opened = c.status !== null && c.status < 400;
  return {
    open: opened && !c.blocked.length && !c.noindex,
    read: opened ? c.words >= 50 || c.partial : false,
    first: opened ? c.answers_first : false,
    /** Null: the page doesn't say when it changed. */
    fresh: opened && c.updated_at !== null ? !c.old : null,
  };
}

function CheckFacts({ c }: { c: PageCheck }) {
  const f = checkFacts(c);
  const why = c.error ?? (c.status !== null && c.status >= 400 ? `It answers with error ${c.status}` : c.blocked.length ? `robots.txt keeps ${c.blocked.join(", ")} away` : c.noindex ? "It asks search engines to leave it out" : "Bots can open it");
  const items: [string, boolean | null, string][] = [
    ["Can open", f.open, why],
    ["Can read", f.read, `${plural(c.words, "word")} without running scripts`],
    ["Answers first", f.first, f.first ? "Text comes right after the heading" : "No text right after the main heading"],
    ["Up to date", f.fresh, c.updated_at ? `Changed ${new Date(c.updated_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : "The page doesn't say when it changed"],
  ];
  return (
    <ul>
      {items.map(([label, ok, note]) => (
        <li key={label} className="flex items-start gap-3 border-t border-line py-2.5 text-[13px] first:border-0">
          <Mark ok={ok} />
          <span className="w-28 shrink-0">{label}</span>
          <span className="text-muted [overflow-wrap:anywhere]">{note}</span>
        </li>
      ))}
    </ul>
  );
}

export function Mark({ ok }: { ok: boolean | null }) {
  if (ok === null) return <span className="inline-block w-4 text-center text-muted" title="Unknown">?</span>;
  return ok ? <Check className="inline h-4 w-4 shrink-0 text-money" aria-label="Yes" /> : <X className="inline h-4 w-4 shrink-0 text-warn" aria-label="No" />;
}
