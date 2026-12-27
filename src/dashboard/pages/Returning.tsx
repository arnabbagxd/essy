import { Cookie, Repeat } from "lucide-react";
import { Link } from "wouter";
import { SectionTabs } from "../components/SectionTabs";
import { Card, cx, Empty } from "../components/ui";
import { useApi } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { num } from "../lib/format";
import { cameBack, share, type Cohort } from "../traffic/lib";
import { Head, Loaded, Note, Panel } from "../traffic/parts";

const WEEKS = 8;
const week = (ts: number) => new Date(ts).toLocaleDateString([], { month: "short", day: "numeric", timeZone: "UTC" });

function shade(part: number) {
  if (part <= 0) return "bg-raised text-muted";
  if (part < 0.05) return "bg-money-bar/40";
  if (part < 0.15) return "bg-money-bar/70";
  if (part < 0.35) return "bg-money-bar";
  return "bg-action text-black";
}

export default function Returning() {
  const { site, role } = useSite();
  const report = useApi<{ available: boolean; cohorts: Cohort[] }>(site ? `/api/sites/${site.id}/returning` : null);
  const back = report.data?.available ? cameBack(report.data.cohorts) : null;
  const people = report.data?.cohorts.reduce((n, c) => n + c.people, 0) ?? 0;
  return (
    <div className="space-y-5">
      <Head title={back ? `${share(back.rate, 1)} of new people came back the week after` : "Do people come back?"} sub="People who first came in the last 8 weeks. The dates of other screens don't change this" />
      <SectionTabs section="funnels" />
      <Loaded of={report}>
        {(d) =>
          !d.available ? (
            <Card>
              <Empty title="Your website counts without cookies" icon={<Cookie className="h-6 w-6" />}>
                That is better for privacy, but the same person looks new every day. So Essy can't tell who came back.
                {canEdit(role) && <span className="mt-3 block"><Link href="/settings/privacy" className="text-ink underline">See how visits are counted</Link></span>}
              </Empty>
            </Card>
          ) : !people ? (
            <Card><Empty title="No new people in the last 8 weeks" icon={<Repeat className="h-6 w-6" />}>This fills up as people visit.</Empty></Card>
          ) : (
            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
              <Panel title="Who came back, week by week">
                <div className="scrollbar-thin overflow-x-auto">
                  <table className="w-full min-w-[680px] table-fixed border-separate border-spacing-1 text-sm">
                    <caption className="sr-only">Part of the people of each week who came back in the weeks after</caption>
                    <thead className="text-muted">
                      <tr>
                        <th scope="col" className="w-24 text-left font-medium">First came</th>
                        <th scope="col" className="w-16 text-right font-medium">People</th>
                        {Array.from({ length: WEEKS - 1 }, (_, i) => <th key={i} scope="col" className="font-medium">Week {i + 1}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {d.cohorts.map((c) => (
                        <tr key={c.from}>
                          <th scope="row" className="text-left font-medium whitespace-nowrap">{week(c.from)}</th>
                          <td className="pr-2 text-right tabular">{num(c.people, false)}</td>
                          {Array.from({ length: WEEKS - 1 }, (_, i) => {
                            const n = c.weeks[i + 1];
                            // Not there yet, or nobody who could come back.
                            if (n === undefined || !c.people) return <td key={i} className="h-10 rounded-lg border border-dashed border-line" aria-label={n === undefined ? "Not yet" : "Nobody was new"} />;
                            const running = i + 1 === c.weeks.length - 1;
                            return (
                              <td key={i} title={`${num(n, false)} of ${num(c.people, false)}${running ? ", this week so far" : ""}`} className={cx("h-10 rounded-lg text-center tabular", shade(n / c.people))}>
                                {share(n, c.people).replace("less than ", "<").replace("more than ", ">")}{running && "*"}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 text-xs text-muted">* This week isn't over yet</p>
              </Panel>
              <Panel title="What this means">
                <div className="space-y-3 text-sm">
                  {back ? <p>Of {num(back.people, false)} new people, {share(back.rate, 1)} came back in the week after their first visit.</p> : <p>It is too early to tell. This needs at least one full week after people's first visit.</p>}
                  <p className="text-muted">Each row is the people who first came in that week. Read it from left to right to see how many were back 1, 2 or more weeks later.</p>
                </div>
              </Panel>
            </div>
          )
        }
      </Loaded>
      {report.data?.available && <Note>Someone who clears their cookies or uses another device looks like a new person, so the real numbers are a little higher.</Note>}
    </div>
  );
}
