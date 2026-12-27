import { Flame } from "lucide-react";
import { lazy, Suspense, useCallback, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useReplay, WatchLink } from "../components/RecordingsLink";
import { SectionTabs } from "../components/SectionTabs";
import { Button, Card, cx, DeviceIcon, Empty, ErrorBox, Loading, Spinner, Tabs } from "../components/ui";
import { api, useApi } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { dateTime, num, pct } from "../lib/format";
import { amount, byElement, heatColor, reached, type Place, type Spot, type Who } from "../lib/heat";
import { toSearch, useDashQuery } from "../lib/query";
import { Controls, Head, Note } from "../traffic/parts";

const Picture = lazy(() => import("../components/HeatPicture"));

const MAPS = [
  { value: "click", label: "Clicks", none: "Nobody clicked on this page in this time." },
  { value: "scroll", label: "Scrolling", none: "" },
  { value: "rage", label: "Rage clicks", none: "Nobody clicked in anger: three quick clicks in one place." },
  { value: "dead", label: "Dead clicks", none: "Every click on a button or link did something." },
] as const;
const DEVICES = ["desktop", "mobile", "tablet"] as const;
const DEVICE_NAMES = { desktop: "Computer", mobile: "Phone", tablet: "Tablet" };
type Device = (typeof DEVICES)[number];

interface Answer {
  path: string;
  device: Device;
  on: boolean;
  views: { all: number; buyers?: number };
  depth: Place[];
  places: Place[];
  picture: { id: string; taken_at: number } | null;
  devices: Record<Device, number>;
}

export function HeatmapsPage() {
  const { site, meta, role, canSeeRevenue } = useSite();
  const { heatmaps, watch } = useReplay();
  const [q] = useDashQuery();
  const [, navigate] = useLocation();
  const asked = new URLSearchParams(useSearch());
  const [map, setMap] = useState<(typeof MAPS)[number]["value"]>("click");
  const [who, setWho] = useState<Who>("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [failed, setFailed] = useState<Error | null>(null);
  const [found, setFound] = useState<{ spots: Spot[]; elsewhere: number } | null>(null);
  const onSpots = useCallback((f: { spots: Spot[]; elsewhere: number } | null) => setFound(f), []);
  const base = site && watch ? `/api/sites/${site.id}/heatmaps` : null;
  const pages = useApi<{ pages: { path: string; views: number }[] }>(base && `${base}?${toSearch({ ...q, filters: [] })}`);
  const path = asked.get("path") || pages.data?.pages[0]?.path || "";
  const wanted = asked.get("device") as Device | null;
  const device: Device = wanted && DEVICES.includes(wanted) ? wanted : "desktop";
  const { data: last, loading, error, reload } = useApi<Answer>(base && path ? `${base}?${toSearch({ ...q, filters: [] }, { path, device })}` : null);
  // Until the answer for another page or device is there, the last one is still here.
  const data = last?.path === path.slice(0, 2048) && last.device === device ? last : undefined;

  if (!site) return <Loading />;
  if (!watch) return <Empty title="Only owners and admins can see heatmaps" icon={<Flame className="h-6 w-6" />}>An owner or admin can let you in under Settings, Privacy.</Empty>;
  const removePicture = async (id: string) => {
    if (!confirm("Delete this picture? The next visitor who opens this page makes a new one. The numbers stay.")) return;
    setFailed(null);
    await api(`${base}/pictures/${id}`, { method: "DELETE" }).catch(setFailed);
    reload();
  };
  const go = (change: Record<string, string>) => {
    setSelected(null);
    navigate(`/heatmaps?${toSearch(q, { path, device, ...change })}`, { replace: true });
  };
  if (pages.error) return <ErrorBox error={pages.error} />;
  if (!pages.data) return <Loading />;
  if (!pages.data.pages.length && !asked.get("path")) {
    return (
      <div className="space-y-5">
        <Controls />
        <Head title="Where people click and how far they scroll" />
        <SectionTabs section="pages" />
        <Card>
          <Empty title={heatmaps ? "No heatmaps yet" : "Heatmaps are off"} icon={<Flame className="h-6 w-6" />}>
            {heatmaps ? "They fill up as people visit your pages, from now on." : "Text that people type is never saved. The picture of a page can still show names that are written on it, so look at what is hidden before you turn this on."}
            {!heatmaps && (canEdit(role) ? <span className="mt-3 block"><Link href="/settings/privacy" className="text-ink underline">Choose what to hide and turn them on</Link></span> : " An owner or admin can turn them on.")}
          </Empty>
        </Card>
      </div>
    );
  }
  const list = pages.data.pages.some((p) => p.path === path) ? pages.data.pages : [{ path, views: 0 }, ...pages.data.pages];
  const chosen = MAPS.find((m) => m.value === map)!;
  const views = data ? amount(data.views, who) : 0;
  const labels = new Map((data?.picture ? (found?.spots ?? []) : []).map((s) => [s.target, s.label]));
  const places = (data?.places ?? []).filter((p) => p.kind === map && amount(p, who) > 0).sort((a, b) => amount(b, who) - amount(a, who));
  const total = places.reduce((sum, p) => sum + amount(p, who), 0);
  // Without a picture, or with one that can't be drawn, the list has every place.
  const shown = data?.picture && found ? places.filter((p) => labels.has(p.target)) : places.filter((p) => p.target);
  const elsewhere = total - shown.reduce((sum, p) => sum + amount(p, who), 0);
  const rows = byElement(shown, who);
  const saw = data ? reached(data.depth, who) : [];

  const top = map === "click" ? rows[0] : undefined;
  const topName = top && labels.get(top.target);
  return (
    <div className="space-y-5">
      <Controls>
        <select className="input !w-auto max-w-[16rem]" aria-label="Page" value={path} onChange={(e) => go({ path: e.target.value })}>
          {list.map((p) => (
            <option key={p.path} value={p.path}>
              {p.path} ({num(p.views, false)})
            </option>
          ))}
        </select>
      </Controls>
      <Head title={top && topName ? `“${topName}” gets ${pct(top.n / total, 0)} of the clicks` : `Where people click on ${path}`} sub={`${num(views, false)} page ${views === 1 ? "view" : "views"}`} />
      <SectionTabs section="pages" />
      <Card className="p-3 sm:p-4">
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Tabs
            tabs={MAPS.map(({ value, label }) => ({ value, label }))}
            value={map}
            onChange={(v) => {
              setMap(v);
              setSelected(null);
            }}
          />
          <div className="flex gap-1" role="group" aria-label="Device">
            {DEVICES.map((d) => (
              <button
                key={d}
                aria-pressed={device === d}
                onClick={() => go({ device: d })}
                className={cx("flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm tabular", device === d ? "bg-ink text-on-ink" : "text-muted hover:bg-raised")}
              >
                <DeviceIcon device={d} className="h-3.5 w-3.5" /> {DEVICE_NAMES[d]} {num((last?.path === path.slice(0, 2048) && last.devices[d]) || 0, false)}
              </button>
            ))}
          </div>
          {canSeeRevenue && (
            <select className="input !w-auto !py-1 text-sm" aria-label="Whose" value={who} onChange={(e) => setWho(e.target.value as Who)}>
              <option value="all">Everyone</option>
              <option value="buyers">Visitors who bought</option>
              <option value="others">Visitors who didn't buy</option>
            </select>
          )}
          {loading && <Spinner />}
          <WatchLink find={{ page: path }} label="Watch visits to this page" className="ml-auto" />
        </div>
        <ErrorBox error={error ?? failed} />
        {data && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_300px]">
            <div className="min-w-0">
              {data.picture && base ? (
                <>
                  <Suspense fallback={<Loading />}>
                    <Picture src={`${base}/pictures/${data.picture.id}`} places={data.places} depth={data.depth} map={map} who={who} selected={selected} onSpots={onSpots} />
                  </Suspense>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                    <span>
                      The page as it was on {dateTime(data.picture.taken_at, meta?.site.timezone)}
                      {canEdit(role) && (
                        <Button size="sm" variant="ghost" className="ml-2" onClick={() => removePicture(data.picture!.id)}>
                          Delete picture
                        </Button>
                      )}
                    </span>
                    <span className="flex items-center gap-1.5">
                      Few <span className="h-2 w-24 rounded-full" style={{ background: `linear-gradient(to right, rgb(${heatColor(0).join(",")}), rgb(${heatColor(1).join(",")}))` }} /> Many
                    </span>
                  </div>
                </>
              ) : (
                <Empty title={views ? "No picture of this page yet" : "Nothing measured here"} icon={<Flame className="h-6 w-6" />}>
                  {views ? "The next visit to this page makes one. The numbers are in the list." : "Try another device or a longer time."}
                </Empty>
              )}
            </div>
            <div className="scrollbar-thin max-h-[72vh] overflow-y-auto text-sm">
              {map === "scroll" ? (
                <table className="w-full">
                  <caption className="mb-2 text-left font-medium">How far down people got</caption>
                  <tbody>
                    {saw.map((s, i) => (
                      <tr key={i}>
                        <td className="py-1 text-muted tabular">{i ? `${i * 10}% down` : "Top"}</td>
                        <td className="py-1 text-right tabular">{pct(s)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <>
                  <h3 className="mb-2 font-medium">{map === "click" ? "Most clicked" : `${chosen.label} by place`}</h3>
                  {!total && <p className="text-muted">{views ? chosen.none : ""}</p>}
                  <ol className="space-y-0.5">
                    {rows.slice(0, 50).map((p) => (
                      <li key={p.target}>
                        <button
                          aria-pressed={selected === p.target}
                          title={p.target.split("@")[0]}
                          onClick={() => setSelected(selected === p.target ? null : p.target)}
                          className={cx("relative flex h-9 w-full items-center justify-between gap-3 rounded-lg px-3 text-left hover:ring-1 hover:ring-line", selected === p.target && "ring-1 ring-ink")}
                        >
                          <span className="absolute inset-y-0 left-0 rounded-lg bg-bar" style={{ width: `${(p.n / rows[0].n) * 100}%` }} />
                          <span className={cx("relative min-w-0 truncate", !labels.has(p.target) && "font-mono text-xs")}>{labels.get(p.target) ?? p.target.split("@")[0]}</span>
                          <span className="relative shrink-0 tabular">
                            {num(p.n, false)} <span className="text-xs text-muted">{pct(p.n / total)}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ol>
                  {elsewhere > 0 && (
                    <p className="mt-2 px-2 text-xs text-muted">
                      {num(elsewhere, false)} elsewhere: in a menu that's closed on the picture, or on a part of the page that changed.
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </Card>
      <Note>Text that people type is never saved. {heatmaps ? "Filters don't change this screen." : "Heatmaps are off now, so you see what was counted before."}</Note>
    </div>
  );
}

export default HeatmapsPage;
