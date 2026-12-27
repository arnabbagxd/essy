import type { ReactNode } from "react";
import { Link } from "wouter";
import { AiLogo } from "../ai/logos";
import { NotConnected, pageHref, type PageSignals } from "../ai/shared";
import { useApi } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { num } from "../lib/format";
import { toSearch, useDashQuery } from "../lib/query";
import type { PagesResponse } from "../pages/Pages";
import { cx, Empty, ErrorBox, Loading } from "./ui";

/** Name on the left, numbers on the right. For lists that don't filter the page. */
function Lines({ head, rows }: { head: string[]; rows: { key: string; name: ReactNode; cells: number[] }[] }) {
  return (
    <table className="w-full text-sm">
      <thead className="text-[13px] text-muted">
        <tr>
          {head.map((h, i) => (
            <th key={h} scope="col" className={cx("px-2 pb-2 font-normal", i ? "text-right whitespace-nowrap" : "text-left")}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            <td className="w-full max-w-0 truncate px-2 py-1.5">{r.name}</td>
            {r.cells.map((c, i) => (
              <td key={i} className="px-2 text-right tabular whitespace-nowrap">
                {num(c, false)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Said when a source isn't connected: never a 0. */
function Connect({ title, children, to = "/settings/connections" }: { title: string; children: ReactNode; to?: string }) {
  const { role } = useSite();
  return (
    <Empty title={title}>
      {children}
      <span className="mt-3 block">
        <NotConnected to={to} canConnect={canEdit(role)} />
      </span>
    </Empty>
  );
}

const pageName = (p: PageSignals) => (
  <Link href={pageHref(p.page)} className="hover:underline">
    {p.page}
  </Link>
);

export function SearchTerms() {
  const { statsBase, meta } = useSite();
  const [q] = useDashQuery();
  const on = !!meta?.searchConsole;
  const { data, error } = useApi<{ rows: { query: string; clicks: number; impressions: number }[] }>(on && !q.filters.length ? `${statsBase}/search-keywords?${toSearch(q, { limit: "7" })}` : null);
  if (!on) return <Connect title="See what people search for">Connect Google Search Console to see the words that lead to your pages.</Connect>;
  if (q.filters.length) return <Empty title="Google can't filter search terms">Remove the filters to see them.</Empty>;
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  if (!data.rows.length) return <Empty title="No search terms in these dates">Google's numbers arrive two or three days late.</Empty>;
  return <Lines head={["Search term", "Shown", "Clicks"]} rows={data.rows.map((r) => ({ key: r.query, name: r.query, cells: [r.impressions, r.clicks] }))} />;
}

interface Pages {
  report?: PagesResponse;
  error?: unknown;
}

export function GoogleAi({ report, error }: Pages) {
  if (error) return <ErrorBox error={error} />;
  if (!report) return <Loading />;
  if (!report.google.connected) return <Connect title="See your pages in Google's AI answers">Connect Google Search Console to see how often Google AI shows each page.</Connect>;
  if (!report.google.ready) return <Empty title="Google's AI numbers aren't here yet">{report.google.last_error ?? "They appear after the next update from Google."}</Empty>;
  const rows = report.rows.filter((r) => r.google_ai_views).sort((a, b) => (b.google_ai_views ?? 0) - (a.google_ai_views ?? 0));
  if (!rows.length) return <Empty title="Google AI didn't show your pages in these dates" />;
  return <Lines head={["Page", "Shown", "Clicks"]} rows={rows.slice(0, 7).map((r) => ({ key: r.page, name: pageName(r), cells: [r.google_ai_views ?? 0, r.google_ai_clicks ?? 0] }))} />;
}

export function AiBots({ seen }: { seen?: boolean }) {
  const { statsBase } = useSite();
  const [q] = useDashQuery();
  const { data, error } = useApi<{ crawlers: { name: string; category: string; hits: number; pages: number }[] }>(seen ? `${statsBase}/crawlers?${toSearch({ ...q, filters: [] })}` : null);
  if (seen === false)
    return (
      <Connect to="/bots" title="See which AI bots read your pages">
        Your website's server has to tell Essy about them first.
      </Connect>
    );
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const rows = data.crawlers.filter((c) => c.category !== "search");
  if (!rows.length) return <Empty title="No AI bots in these dates" />;
  return (
    <>
      <Lines
        head={["Bot", "Pages", "Reads"]}
        rows={rows.slice(0, 6).map((c) => ({
          key: c.name,
          name: (
            <span className="flex items-center gap-2">
              <AiLogo name={c.name} /> <span className="truncate">{c.name}</span>
            </span>
          ),
          cells: [c.pages, c.hits],
        }))}
      />
      <Link href="/bots" className="mt-2 inline-block px-2 text-[13px] text-muted hover:text-ink">
        See all AI bots
      </Link>
    </>
  );
}

export function BlockedPages({ report, error }: Pages) {
  if (error) return <ErrorBox error={error} />;
  if (!report) return <Loading />;
  if (!report.bots_seen)
    return (
      <Connect to="/bots" title="See which pages AI can't read">
        Your website's server has to tell Essy about AI bots first.
      </Connect>
    );
  const rows = report.rows.filter((r) => r.bot_blocked || r.bot_errors).sort((a, b) => b.bot_blocked + b.bot_errors - a.bot_blocked - a.bot_errors);
  if (!rows.length) return <Empty title="No blocked pages in these dates" />;
  return <Lines head={["Page", "Blocked", "Errors"]} rows={rows.slice(0, 7).map((r) => ({ key: r.page, name: pageName(r), cells: [r.bot_blocked, r.bot_errors] }))} />;
}
