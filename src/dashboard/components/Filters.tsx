import { Bookmark, ChevronDown, ChevronLeft, ChevronRight, Plus, Search, Trash2, X } from "lucide-react";
import { useState } from "react";
import { api, useApi } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { DIM_LABELS, displayValue, OP_LABELS } from "../lib/dims";
import { countryName } from "../lib/format";
import { addFilter, PERIODS, shiftRange, toSearch, useDashQuery, useParam, type Compare, type DashQuery } from "../lib/query";
import type { BreakdownRow, Filter, RangeInfo } from "../lib/types";
import { InBar } from "./Shell";
import { Button, cx, Dropdown, ErrorBox, Field, MenuItem, Modal, Spinner } from "./ui";

const shortDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
/** "26 Nov to 25 Dec", or one day. */
export const rangeWords = (r: { fromDate: string; toDate: string }) => (r.fromDate === r.toDate ? shortDay(r.fromDate) : `${shortDay(r.fromDate)} to ${shortDay(r.toDate)}`);

function periodLabel(q: DashQuery, range?: RangeInfo) {
  if (q.period === "custom" && q.from && q.to) return rangeWords({ fromDate: q.from, toDate: q.to });
  return PERIODS.find((p) => p.value === q.period)?.label ?? (range ? rangeWords(range) : "Last 30 days");
}

const control = "inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-card px-3 text-sm hover:bg-raised disabled:cursor-not-allowed disabled:opacity-40";

/** The dates of a report as they stand, also before its first answer. */
function daysOf(q: DashQuery, range?: RangeInfo): { fromDate: string; toDate: string } | null {
  if (range) return range;
  if (q.period === "custom" && q.from && q.to) return { fromDate: q.from, toDate: q.to };
  const days = { today: 1, yesterday: 1, "24h": 1, "7d": 7, "30d": 30, "90d": 90 }[q.period];
  if (!days) return null;
  const end = Date.now() - (q.period === "yesterday" ? 86_400_000 : 0);
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { fromDate: iso(end - (days - 1) * 86_400_000), toDate: iso(end) };
}

const COMPARE: { value: Compare; label: string }[] = [
  { value: "last", label: "The period before" },
  { value: "year", label: "Same time last year" },
  { value: "none", label: "Nothing" },
];

/** What numbers are compared with, kept in the address. */
export function useCompare(): Compare {
  const [v] = useParam("compare");
  return v === "year" || v === "none" ? v : "last";
}

const INTERVALS = [
  { value: "hour", label: "Hour" },
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];

/**
 * The dates of a report, in the top bar: one step back, the period, one step forward. With `interval` (what the chart
 * shows now) it also offers hours, days, weeks or months, and with `compare` what to compare with.
 */
export function PeriodPicker({ range, interval, compare }: { range?: RangeInfo; storageKey?: string; interval?: string; compare?: boolean }) {
  const [q, setQ] = useDashQuery();
  const [, setCompare] = useParam("compare");
  const compared = useCompare();
  const [custom, setCustom] = useState<{ from: string; to: string } | null>(null);
  const days = q.period === "all" ? null : daysOf(q, range);
  const back = days && shiftRange(days, -1);
  const next = days && shiftRange(days, 1);
  const dates = custom ?? { from: days?.fromDate ?? "", to: days?.toDate ?? "" };
  const go = (r: { from: string; to: string }) => setQ({ period: "custom", ...r });

  return (
    <InBar>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          <button type="button" className={cx(control, "w-9 justify-center !px-0")} disabled={!back} onClick={() => back && go(back)} aria-label="Earlier dates">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <Dropdown
            align="right"
            className="w-64"
            button={(open) => (
              <button type="button" className={control} aria-expanded={open} aria-haspopup="true">
                {periodLabel(q, range)}
                <ChevronDown className="h-4 w-4 text-muted" />
              </button>
            )}
          >
            {(close) => (
              <>
                {PERIODS.map((p) => (
                  <MenuItem
                    key={p.value}
                    active={q.period === p.value}
                    onClick={() => {
                      setCustom(null);
                      setQ({ period: p.value });
                      close();
                    }}
                  >
                    {p.label}
                  </MenuItem>
                ))}
                <div className="mt-1 border-t border-line p-2">
                  <div className="mb-1.5 text-[13px] text-muted">Choose dates</div>
                  <div className="grid gap-1.5">
                    <input type="date" aria-label="First day" className="input" value={dates.from} onChange={(e) => setCustom({ ...dates, from: e.target.value })} />
                    <input type="date" aria-label="Last day" className="input" value={dates.to} onChange={(e) => setCustom({ ...dates, to: e.target.value })} />
                  </div>
                  <Button
                    size="sm"
                    variant="primary"
                    className="mt-2 w-full"
                    disabled={!dates.from || !dates.to}
                    onClick={() => {
                      go(dates.from <= dates.to ? dates : { from: dates.to, to: dates.from });
                      setCustom(null);
                      close();
                    }}
                  >
                    Show these dates
                  </Button>
                </div>
                {compare && (
                  <div className="mt-1 border-t border-line pt-1">
                    <div className="px-2 py-1.5 text-[13px] text-muted">Compare with</div>
                    {COMPARE.map((c) => (
                      <MenuItem
                        key={c.value}
                        active={compared === c.value}
                        onClick={() => {
                          setCompare(c.value === "last" ? undefined : c.value);
                          close();
                        }}
                      >
                        {c.label}
                      </MenuItem>
                    ))}
                  </div>
                )}
              </>
            )}
          </Dropdown>
          <button type="button" className={cx(control, "w-9 justify-center !px-0")} disabled={!next} onClick={() => next && go(next)} aria-label="Later dates">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        {interval !== undefined && (
          <Dropdown
            align="right"
            button={(open) => (
              <button type="button" className={control} aria-expanded={open} aria-haspopup="true" aria-label="Show each">
                {INTERVALS.find((i) => i.value === (q.interval ?? interval))?.label ?? "Day"}
                <ChevronDown className="h-4 w-4 text-muted" />
              </button>
            )}
          >
            {(close) => (
              <>
                <div className="px-2 py-1.5 text-[13px] text-muted">Show each</div>
                {INTERVALS.map((i) => (
                  <MenuItem
                    key={i.value}
                    active={(q.interval ?? interval) === i.value}
                    onClick={() => {
                      setQ({ interval: i.value });
                      close();
                    }}
                  >
                    {i.label}
                  </MenuItem>
                ))}
              </>
            )}
          </Dropdown>
        )}
      </div>
    </InBar>
  );
}

export function filterValueLabel(f: Filter) {
  return f.values.map((v) => (f.dim === "country" ? countryName(v) : displayValue(f.dim, v))).join(" or ");
}

const QUICK = ["source", "country", "page", "device", "goal"];

/** Choose what to filter by, then one of the values the website really has. */
export function AddFilter({ align }: { align?: "left" | "right" }) {
  const { statsBase } = useSite();
  const [q, setQ] = useDashQuery();
  const [dim, setDim] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const [more, setMore] = useState(false);
  const { data, loading } = useApi<{ rows: BreakdownRow[] }>(dim ? `${statsBase}/breakdown/${dim}?${toSearch({ ...q, filters: q.filters.filter((f) => f.dim !== dim) }, { limit: "100" })}` : null);
  const label = (r: BreakdownRow) => (dim === "country" ? countryName(r.value) : displayValue(dim ?? "", r.value));
  const rows = dim ? (data?.rows ?? []).filter((r) => r.value !== "__unattributed__" && label(r).toLowerCase().includes(find.toLowerCase())).slice(0, 50) : [];
  const add = (f: Filter) => {
    setQ({ filters: addFilter(q.filters, f) });
    setDim(null);
    setFind("");
  };
  return (
    <>
      <Dropdown
        align={align}
        className="w-64"
        button={(open) => (
          <button type="button" onClick={() => !open && setDim(null)} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[13px] text-muted hover:bg-raised hover:text-ink" aria-expanded={open} aria-haspopup="true">
            <Plus className="h-3.5 w-3.5" /> Add filter
          </button>
        )}
      >
        {(close) =>
          dim ? (
            <>
              <button type="button" onClick={() => setDim(null)} className="flex items-center gap-1 px-1.5 py-1.5 text-[13px] text-muted hover:text-ink">
                <ChevronLeft className="h-3.5 w-3.5" /> {DIM_LABELS[dim]}
              </button>
              <div className="relative mb-1">
                <Search className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-muted" />
                <input className="input pl-8" aria-label={`Find a ${DIM_LABELS[dim].toLowerCase()}`} placeholder="Search" value={find} onChange={(e) => setFind(e.target.value)} autoFocus />
              </div>
              {loading && <Spinner className="mx-auto my-3" />}
              {!loading && !rows.length && <div className="px-2 py-3 text-[13px] text-muted">Nothing in these dates</div>}
              {!loading &&
                rows.map((r) => (
                  <MenuItem
                    key={`${r.meta ?? ""}|${r.value}`}
                    onClick={() => {
                      add({ dim, op: "is", values: [r.value] });
                      close();
                    }}
                  >
                    <span className="truncate">{label(r)}</span>
                  </MenuItem>
                ))}
            </>
          ) : (
            <>
              {QUICK.map((d) => (
                <MenuItem key={d} onClick={() => setDim(d)}>
                  <span className="flex-1">{DIM_LABELS[d]}</span>
                  <ChevronRight className="h-4 w-4 text-muted" />
                </MenuItem>
              ))}
              <div className="my-1 border-t border-line" />
              <MenuItem
                onClick={() => {
                  add({ dim: "channel", op: "is", values: ["AI"] });
                  close();
                }}
              >
                AI visitors only
              </MenuItem>
              <MenuItem
                onClick={() => {
                  setMore(true);
                  close();
                }}
              >
                Something else
              </MenuItem>
            </>
          )
        }
      </Dropdown>
      <AddFilterModal open={more} onClose={() => setMore(false)} onAdd={add} />
    </>
  );
}

interface View {
  id: string;
  name: string;
  filters: Filter[];
}

/** Filters under a name, shared by everyone on the website. */
function SavedViews() {
  const { site, role, isPublic } = useSite();
  const [q, setQ] = useDashQuery();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const base = site && !isPublic ? `/api/sites/${site.id}/views` : null;
  const { data, reload } = useApi<{ views: View[] }>(base);
  if (!base) return null;
  const editable = canEdit(role);
  const views = data?.views ?? [];
  if (!views.length && (!editable || !q.filters.length)) return null;
  return (
    <>
      <Dropdown
        className="w-64"
        button={(open) => (
          <button type="button" className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[13px] text-muted hover:bg-raised hover:text-ink" aria-expanded={open} aria-haspopup="true">
            <Bookmark className="h-3.5 w-3.5" /> {views.length ? "Views" : "Save this view"}
          </button>
        )}
      >
        {(close) => (
          <>
            {views.map((v) => (
              <div key={v.id} className="flex items-center">
                <MenuItem
                  onClick={() => {
                    setQ({ filters: v.filters });
                    close();
                  }}
                >
                  <span className="truncate">{v.name}</span>
                </MenuItem>
                {editable && (
                  <button type="button" aria-label={`Delete the view ${v.name}`} className="rounded-md p-2 text-muted hover:bg-raised hover:text-ink" onClick={() => api(`${base}/${v.id}`, { method: "DELETE" }).then(reload, setError)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
            {editable && q.filters.length > 0 && (
              <MenuItem
                onClick={() => {
                  setNaming(true);
                  close();
                }}
              >
                <Plus className="h-4 w-4 text-muted" /> Save this view
              </MenuItem>
            )}
            <ErrorBox error={error} />
          </>
        )}
      </Dropdown>
      <Modal open={naming} onClose={() => setNaming(false)} title="Save this view">
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            setError(null);
            try {
              await api(base, { method: "POST", body: { name: name.trim(), filters: q.filters } });
              setName("");
              setNaming(false);
              reload();
            } catch (err) {
              setError(err);
            } finally {
              setSaving(false);
            }
          }}
        >
          <Field label="Name" help="Everyone who can open this website sees it.">
            <input className="input" aria-label="Name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Customers from ChatGPT" autoFocus />
          </Field>
          <ErrorBox error={error} />
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={() => setNaming(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" loading={saving} disabled={!name.trim()}>
              Save view
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}

/** The filters that are on, as chips. */
export function FilterBar() {
  const [q, setQ] = useDashQuery();
  return (
    <div className="flex flex-wrap items-center gap-1.5 print:hidden">
      {q.filters.map((f, i) => (
        <span key={i} className="inline-flex h-8 max-w-full items-center gap-1 rounded-lg bg-raised pr-1 pl-2.5 text-[13px]">
          <span className="text-muted">
            {DIM_LABELS[f.dim] ?? f.dim} {OP_LABELS[f.op]}
          </span>
          <span className="max-w-[200px] truncate">{filterValueLabel(f)}</span>
          <button type="button" className="rounded-md p-1 text-muted hover:bg-selected hover:text-ink" onClick={() => setQ({ filters: q.filters.filter((_, j) => j !== i) })} aria-label={`Remove the filter ${DIM_LABELS[f.dim] ?? f.dim}`}>
            <X className="h-3.5 w-3.5" />
          </button>
        </span>
      ))}
      <AddFilter />
      <SavedViews />
      {q.filters.length > 1 && (
        <button type="button" onClick={() => setQ({ filters: [] })} className="h-8 rounded-lg px-2 text-[13px] text-muted hover:bg-raised hover:text-ink">
          Clear all
        </button>
      )}
    </div>
  );
}

function AddFilterModal({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (f: Filter) => void }) {
  const [dim, setDim] = useState("source");
  const [op, setOp] = useState<Filter["op"]>("is");
  const [value, setValue] = useState("");
  return (
    <Modal open={open} onClose={onClose} title="Add a filter">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!value.trim()) return;
          onAdd({ dim, op, values: value.split("|").map((v) => v.trim()) });
          setValue("");
          onClose();
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="What">
            <select className="input" value={dim} onChange={(e) => setDim(e.target.value)}>
              {Object.entries(DIM_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
          <Field label="How">
            <select className="input" value={op} onChange={(e) => setOp(e.target.value as Filter["op"])}>
              {Object.entries(OP_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Value" help={dim === "country" ? "Two-letter country code, e.g. US. Separate several values with |" : "Separate several values with |"}>
          <input className="input" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit">
            Add filter
          </Button>
        </div>
      </form>
    </Modal>
  );
}
