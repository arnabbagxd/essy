import { Bot, ChevronDown, CreditCard, FileCode2, GitPullRequest, Megaphone, MessageSquareText, PenLine, Search, Share2, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSearch } from "wouter";
import { AdAccounts } from "../../components/AdAccounts";
import { SearchConsoleSettings } from "../../components/SearchConsole";
import { SocialSettings, type SocialConfig } from "../../components/Social";
import { Button, Card, cx, ErrorBox, Loading } from "../../components/ui";
import { useApi } from "../../lib/api";
import { useSite } from "../../lib/context";
import { timeAgo } from "../../lib/format";
import type { Site } from "../../lib/types";
import { CrawlerSetup } from "../Crawlers";
import { RevenueSettings, type Integration } from "./Payments";
import { AnswerConnection, PublisherSettings, type AnswerSettings, type PublisherInfo } from "./Publisher";
import { TrackingSettings } from "./Script";
import { PageHead, StatusPill, type Health } from "./shared";

type Id = "script" | "search" | "bots" | "answers" | "payments" | "wordpress" | "github" | "social" | "ads";
interface Row {
  id: Id;
  icon: LucideIcon;
  name: string;
  /** What it does, or how it is doing. */
  note: ReactNode;
  state: Health;
  detail: ReactNode;
}

const IDS: Id[] = ["script", "search", "bots", "answers", "payments", "wordpress", "github", "social", "ads"];

function Group({ title, rows, open, onOpen }: { title: string; rows: Row[]; open: Id | null; onOpen: (id: Id | null) => void }) {
  const shown = rows.find((r) => r.id === open);
  const box = useRef<HTMLDivElement>(null);
  // Opened by a link from another page: go to what it was about.
  useEffect(() => {
    if (shown) box.current?.scrollIntoView({ block: "start" });
  }, []);
  return (
    <div ref={box} className="space-y-4">
      <Card>
        <h3 className="border-b border-line px-4 py-3 text-sm font-medium">{title}</h3>
        <ul className="divide-y divide-line px-4">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-raised">
                <r.icon className="h-4 w-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1 basis-40">
                <div className="text-sm">{r.name}</div>
                <div className={cx("text-[13px] break-words", r.state === "help" ? "text-warn" : "text-muted")}>{r.note}</div>
              </div>
              <StatusPill state={r.state} />
              <Button aria-expanded={open === r.id} variant={r.state === "help" ? "money" : "secondary"} onClick={() => onOpen(open === r.id ? null : r.id)}>
                {open === r.id ? "Close" : r.state === "off" ? "Connect" : r.state === "help" ? "Fix" : "Edit"}
                <ChevronDown className={cx("h-3.5 w-3.5 transition-transform", open === r.id && "rotate-180")} aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      </Card>
      {shown && <div className="space-y-4">{shown.detail}</div>}
    </div>
  );
}

export function ConnectionSettings({ site }: { site: Site }) {
  const { statsBase, canSeeRevenue } = useSite();
  const base = `/api/sites/${site.id}`;
  const search = useSearch();
  // Read once: coming back from Google, the section itself takes the answer out of the address.
  const [open, setOpen] = useState<Id | null>(() => {
    const q = new URLSearchParams(search);
    if (q.get("google") === "search-console") return "search";
    if (q.get("google") === "google-ads") return "ads";
    return IDS.find((x) => x === q.get("open")) ?? null;
  });
  const verify = useApi<{ installed: boolean; lastEvent: { ts: number } | null }>(`${base}/verify`);
  const google = useApi<{ connection: { property: string; last_error: string | null } | null }>(`${base}/search-console`);
  const bots = useApi<{ summary: { hits: number }; crawlers: { last_seen: number }[]; pattern: string }>(`${statsBase}/crawlers?period=30d`);
  const answers = useApi<AnswerSettings>(`${base}/answers/settings`);
  const pay = useApi<{ integrations: Integration[] }>(`${base}/integrations`);
  const publisher = useApi<{ publisher: PublisherInfo | null }>(`${base}/publisher`);
  const social = useApi<{ config: SocialConfig }>(`${base}/social`);
  const ads = useApi<{ accounts: { last_error?: string | null }[] }>(canSeeRevenue ? `${base}/ads` : null);

  // Paused ones don't count as broken: someone chose that.
  const active = (pay.data?.integrations ?? []).filter((i) => i.enabled);
  const broken = active.find((i) => i.last_error || i.missing.length);
  const lastPay = Math.max(0, ...active.map((i) => i.last_event_at ?? 0));
  const lastBot = Math.max(0, ...(bots.data?.crawlers ?? []).map((x) => x.last_seen));
  const conn = google.data?.connection;
  const adError = ads.data?.accounts.find((a) => a.last_error)?.last_error;
  const place = publisher.data?.publisher ?? null;
  const reloadAll = () => {
    publisher.reload();
    answers.reload();
  };
  const publisherRow = (type: "wordpress" | "github"): Row => ({
    id: type,
    icon: type === "wordpress" ? PenLine : GitPullRequest,
    name: type === "wordpress" ? "WordPress" : "GitHub",
    note: place?.type === type ? place.label : type === "wordpress" ? "Publishes only what you approve" : "Opens a pull request for you to merge",
    state: place?.type === type ? "ok" : "off",
    detail: <PublisherSettings key={type} site={site} type={type} current={place} onChange={reloadAll} />,
  });

  const traffic: Row[] = [
    {
      id: "script",
      icon: FileCode2,
      name: "Website script",
      note: verify.data?.installed ? (verify.data.lastEvent ? `Last visit ${timeAgo(verify.data.lastEvent.ts)}` : "It has worked before") : "One line on your website that counts visits",
      state: verify.data?.installed ? "ok" : "off",
      detail: <TrackingSettings site={site} />,
    },
    {
      id: "search",
      icon: Search,
      name: "Google Search Console",
      note: conn ? (conn.last_error ?? conn.property) : "How often Google shows your pages, and what people searched",
      state: conn ? (conn.last_error ? "help" : "ok") : "off",
      detail: <SearchConsoleSettings />,
    },
    {
      id: "bots",
      icon: Bot,
      name: "AI bots",
      note: lastBot ? `Last bot visit ${timeAgo(lastBot)}` : "Bots don't run the script, so your server has to report them",
      state: lastBot ? "ok" : "off",
      detail: bots.data ? <CrawlerSetup pattern={bots.data.pattern} open /> : bots.error ? <ErrorBox error={bots.error} /> : <Loading />,
    },
    {
      id: "answers",
      icon: MessageSquareText,
      name: "AI answers",
      note: answers.data?.connected ? "Uses your DataForSEO login" : "See whether ChatGPT, Gemini and Google name you",
      state: answers.data?.connected ? "ok" : "off",
      detail: answers.data ? <AnswerConnection site={site} data={answers.data} onChange={answers.reload} /> : answers.error ? <ErrorBox error={answers.error} /> : <Loading />,
    },
  ];
  const payments: Row[] = [
    {
      id: "payments",
      icon: CreditCard,
      name: active.length ? active.map((i) => i.name).join(", ") : "Payment service",
      note: broken ? (broken.last_error ?? `${broken.name} still needs: ${broken.missing.join(", ").toLowerCase()}`) : lastPay ? `Last message ${timeAgo(lastPay)}` : active.length ? "Nothing received yet" : "Stripe, Paddle, Shopify, WooCommerce and more",
      state: broken ? "help" : lastPay ? "ok" : active.length ? "wait" : "off",
      detail: <RevenueSettings site={site} />,
    },
  ];
  const others: Row[] = [
    {
      id: "social",
      icon: Share2,
      name: "X and Hacker News",
      note: social.data?.config.last_error ?? "Finds posts that send you visitors. X needs your own X key.",
      state: social.data?.config.last_error ? "help" : social.data?.config.set_up ? "ok" : "off",
      detail: <SocialSettings />,
    },
    {
      id: "ads",
      icon: Megaphone,
      name: "Google Ads and Meta Ads",
      note: !canSeeRevenue ? "Only people who can see money can use this" : (adError ?? "Compares what you spent with what you earned"),
      state: adError ? "help" : ads.data?.accounts.length ? "ok" : "off",
      detail: canSeeRevenue ? <AdAccounts /> : <p className="text-sm text-muted">Ask an owner to turn on “Can see revenue” for you in Team.</p>,
    },
  ];
  const help = [...traffic, ...payments, ...others].filter((r) => r.state === "help");
  const failed = [verify, google, bots, answers, pay, publisher, social].find((x) => x.error)?.error;

  return (
    <>
      <PageHead title={help.length === 1 ? `${help[0].name} needs your help` : help.length ? `${help.length} connections need your help` : "Connections"}>
        {help.length ? "The rest keeps working, and older numbers are safe." : "Where Essy gets its numbers, and where it may publish."}
      </PageHead>
      {failed ? <ErrorBox error={failed} /> : null}
      <Group title="Traffic and AI" rows={traffic} open={open} onOpen={setOpen} />
      <Group title="Payments" rows={payments} open={open} onOpen={setOpen} />
      <Group title="Where Essy publishes fixes" rows={[publisherRow("wordpress"), publisherRow("github")]} open={open} onOpen={setOpen} />
      <Group title="Social and ads" rows={others} open={open} onOpen={setOpen} />
      <p className="text-[13px] text-muted">Passwords and keys are stored encrypted on your own server and never shown again.</p>
    </>
  );
}
