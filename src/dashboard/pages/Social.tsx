import { ExternalLink, Megaphone } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";
import { RangeNote } from "../components/RangeNote";
import { HnLogo, XLogo, type SocialConfig } from "../components/Social";
import { Avatar, Badge, cx, Empty, Tabs } from "../components/ui";
import { useApi } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { money, num, timeAgo } from "../lib/format";
import { toSearch, useDashQuery } from "../lib/query";
import { Controls, Head, Loaded, Note, Panel, StatStrip, Table, Td, Th, Tr, WIDE } from "../traffic/parts";

type Platform = "x" | "hn";

interface SocialPostRow {
  platform: Platform;
  id: string;
  url: string;
  author: string | null;
  author_name: string | null;
  author_image: string | null;
  text: string | null;
  created_at: number;
  likes: number;
  reposts: number;
  replies: number;
  views: number | null;
  links: string[];
  sessions: number;
  visitors: number;
  revenue: number;
  customers: number;
}

interface PlatformSummary {
  mentions: number;
  visits: number;
  credited_visits: number;
  revenue: number;
  credited_revenue: number;
}

interface SocialResponse {
  currency: string;
  range: { from: number; to: number; limitedFrom?: string };
  summary: { mentions: number; x?: PlatformSummary; hn?: PlatformSummary };
  posts: SocialPostRow[];
  profiles: SocialPostRow[];
}

const count = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

function Post({ p, cur }: { p: SocialPostRow; cur: string }) {
  const { canSeeRevenue } = useSite();
  const x = p.platform === "x";
  return (
    <Tr>
      <Td className="max-w-[13rem] sm:max-w-md">
        <div className="flex items-start gap-3">
          {x ? <Avatar name={p.author_name ?? p.author ?? "X"} image={p.author_image} size={32} /> : <HnLogo className="h-8 w-8 shrink-0" />}
          <div className="min-w-0">
            <p className="line-clamp-2 break-words">{p.text || (x ? "Post on X" : "Post on Hacker News")}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted">
              <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-ink">
                {x ? <XLogo className="h-3 w-3" /> : <HnLogo className="h-3 w-3" />} {x ? (p.author ? `@${p.author}` : "Open post") : (p.author ?? "Open post")} <ExternalLink className="h-3 w-3" />
              </a>
              <span>{x ? count(p.likes, "like") : count(p.likes, "point")}</span>
              {x && <span>{count(p.reposts, "repost")}</span>}
              <span>{x ? count(p.replies, "reply", "replies") : count(p.replies, "comment")}</span>
              {p.links.map((l) => <span key={l} className="max-w-40 truncate" title={l}>{l}</span>)}
            </p>
          </div>
        </div>
      </Td>
      <Td className={cx(WIDE, "whitespace-nowrap text-muted")}>{timeAgo(p.created_at)}</Td>
      <Td right className={WIDE}>{p.views === null ? <span className="text-muted">Not shared</span> : num(p.views)}</Td>
      <Td right>{num(p.sessions, false)}</Td>
      {canSeeRevenue && <Td right className={cx(p.revenue > 0 && "text-money")}>{p.revenue ? money(p.revenue, cur) : "–"}</Td>}
    </Tr>
  );
}

export function SocialPage() {
  const { statsBase, meta, site, role, isPublic, canSeeRevenue } = useSite();
  const [q] = useDashQuery();
  const [platform, setPlatform] = useState<"all" | Platform>("all");
  const report = useApi<SocialResponse>(`${statsBase}/social?${toSearch(q, { platform: platform === "all" ? undefined : platform })}`);
  const editor = !isPublic && canEdit(role);
  const setup = useApi<{ config: SocialConfig }>(editor && site ? `/api/sites/${site.id}/social` : null);
  const cur = report.data?.currency ?? meta?.site.currency ?? "USD";
  const s = report.data?.summary;
  const both = [s?.x, s?.hn].filter((x) => !!x);
  const visits = both.reduce((n, x) => n + x.credited_visits, 0);
  const earned = both.reduce((n, x) => n + x.credited_revenue, 0);
  const config = setup.data?.config;
  const watched = [...(config?.keywords ?? []), ...(config?.handles ?? []).map((h) => `@${h.replace(/^@/, "")}`)];
  return (
    <div className="space-y-5">
      <Controls range={report.data?.range as never} />
      <Head title={!s ? "Social posts" : visits ? `Posts brought you ${count(visits, "visit")}${canSeeRevenue && earned > 0 ? ` and ${money(earned, cur)}` : ""}` : s.mentions ? `${count(s.mentions, "post")} mentioned you` : "No posts in this period"} sub="Posts on X and Hacker News that mention or link to your website" />
      <Tabs size="md" tabs={[{ value: "all", label: "All posts" }, { value: "x", label: "X" }, { value: "hn", label: "Hacker News" }]} value={platform} onChange={(v) => setPlatform(v as "all" | Platform)} />
      <Loaded of={report}>
        {(d) => (
          <div className="space-y-5">
            <StatStrip
              items={[
                { label: "Posts", value: num(d.summary.mentions, false), sub: "In this period" },
                ...(d.summary.x ? [{ label: "Visits from X", value: num(d.summary.x.visits, false), sub: `${num(d.summary.x.credited_visits, false)} matched to a post or profile` }] : []),
                ...(d.summary.hn ? [{ label: "Visits from Hacker News", value: num(d.summary.hn.visits, false), sub: `${num(d.summary.hn.credited_visits, false)} matched to a post` }] : []),
                ...(canSeeRevenue ? [{ label: "Money from posts", value: money(earned, cur), sub: `From ${count(visits, "matched visit")}`, green: earned > 0 }] : []),
              ]}
            />
            <RangeNote range={d.range} what="The count of visits and money" />
            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
              <Panel title="Posts">
                {!d.posts.length ? (
                  <Empty title="No posts in this period" icon={<Megaphone className="h-6 w-6" />}>
                    {editor && <Link href="/settings/connections?open=social" className="text-ink underline">Choose the words to watch</Link>}
                  </Empty>
                ) : (
                  <Table caption="Posts" head={<><Th>Post</Th><Th className={WIDE}>Posted</Th><Th right className={WIDE}>Views</Th><Th right>Visits</Th>{canSeeRevenue && <Th right>Money</Th>}</>}>
                    {d.posts.map((p) => <Post key={`${p.platform}:${p.id}`} p={p} cur={cur} />)}
                  </Table>
                )}
              </Panel>
              <div className="space-y-5">
                {editor && (
                  <Panel title="What you watch" right={<Link href="/settings/connections?open=social" className="text-sm underline">Edit</Link>}>
                    {watched.length ? <div className="flex flex-wrap gap-2">{watched.map((w) => <Badge key={w}>{w}</Badge>)}</div> : <p className="text-sm text-muted">Links to your website. Add names and words to find more posts</p>}
                    {config && (
                      <p className="mt-3 text-sm text-muted">
                        {config.x_connected ? `X: ${num(config.x_reads, false)} of ${num(config.x_monthly_cap, false)} posts read this month` : "X isn't connected. It needs your own X key"}
                      </p>
                    )}
                    {config?.last_error && <p className="mt-2 text-sm break-words text-warn">{config.last_error}</p>}
                  </Panel>
                )}
                <Panel title="Link in bio" sub="Visits from X profiles that link to you">
                  {!d.profiles.length ? (
                    <p className="text-sm text-muted">{editor ? "Add your X names under Edit" : "No profiles"}</p>
                  ) : (
                    <ul className="space-y-3 text-sm">
                      {d.profiles.map((p) => (
                        <li key={p.id} className="flex items-center gap-3">
                          <Avatar name={p.author_name ?? p.author ?? "X"} image={p.author_image} size={32} />
                          <div className="min-w-0 flex-1">
                            <a href={p.url} target="_blank" rel="noreferrer" className="block truncate hover:underline">@{p.author}</a>
                            <span className="block truncate text-xs text-muted">{p.links.join(" ") || "No link to this website"}</span>
                          </div>
                          <div className="shrink-0 text-right tabular">
                            {count(p.sessions, "visit")}
                            {canSeeRevenue && p.revenue !== 0 && <span className="block text-money">{money(p.revenue, cur)}</span>}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              </div>
            </div>
          </div>
        )}
      </Loaded>
      <Note>X and Hacker News don't say which post someone clicked. A visit is matched to the latest post from the 7 days before it that links to the same page, or to a profile that does, so these are best matches. Likes and views of X posts are from when Essy found them.</Note>
    </div>
  );
}

export default SocialPage;
