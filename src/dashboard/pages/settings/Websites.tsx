import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "wouter";
import { InstallSettings } from "../../components/Installs";
import { MobileAppsSettings } from "../../components/MobileApps";
import { Button, ErrorBox, Favicon, Field, Section, Toggle } from "../../components/ui";
import { useApi } from "../../lib/api";
import { num } from "../../lib/format";
import type { Site, SiteSummary } from "../../lib/types";
import { CURRENCIES, timezones } from "../NewSite";
import { NotesSection } from "./Notes";
import { PageHead, SaveRow, useSave } from "./shared";

export function WebsiteSettings({ site }: { site: Site }) {
  const { data, error: listError } = useApi<{ sites: SiteSummary[] }>("/api/sites");
  return (
    <>
      <PageHead title="Websites">These settings are for {site.domain}. Choose another website to change that one.</PageHead>
      <Section
        title="Your websites"
        actions={
          <Link href="~/sites/new" className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-line px-3 text-sm hover:bg-raised">
            <Plus className="h-4 w-4" /> Add website
          </Link>
        }
      >
        <ErrorBox error={listError} />
        <ul className="divide-y divide-line">
          {data?.sites.map((s) => (
            <li key={s.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              <Favicon domain={s.domain} size={20} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm">{s.name}</div>
                <div className="truncate text-[13px] text-muted">
                  {s.domain}, {num(s.visitors)} visitors in 7 days
                </div>
              </div>
              {s.id === site.id ? (
                <span className="text-[13px] text-muted">Open now</span>
              ) : s.role === "viewer" ? null : (
                <Link href={`~/sites/${s.id}/settings/websites`} className="text-sm underline underline-offset-2">
                  Edit
                </Link>
              )}
            </li>
          ))}
        </ul>
      </Section>
      <Details site={site} />
      <MobileAppsSettings site={site} />
      <InstallSettings site={site} />
      <NotesSection site={site} />
      <p className="text-[13px] text-muted">
        To remove this website, go to{" "}
        <Link href="/settings/data" className="text-ink underline underline-offset-2">
          Your data
        </Link>
        .
      </p>
    </>
  );
}

function Details({ site }: { site: Site }) {
  const zones = useMemo(timezones, []);
  const [form, setForm] = useState({
    name: site.name,
    domain: site.domain,
    timezone: site.timezone,
    currency: site.currency,
    allowedHostnames: (site.settings.allowedHostnames ?? []).join("\n"),
    attribution: site.settings.attribution ?? "last_non_direct",
    strictHostnames: site.settings.strictHostnames !== false,
    allowLocalhost: !!site.settings.allowLocalhost,
    countTestPayments: !!site.settings.countTestPayments,
    hideSetup: !!site.settings.hideSetup,
  });
  const { busy, error, saved, save } = useSave(site);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  return (
    <Section title={`Details of ${site.domain}`}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name">
          <input className="input" aria-label="Name" value={form.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label="Address" help="Without https://. Parts such as shop.example.com count too.">
          <input className="input" aria-label="Address" value={form.domain} onChange={(e) => set({ domain: e.target.value })} />
        </Field>
        <Field label="Time zone" help="Decides when a day starts in your reports.">
          <select className="input" aria-label="Time zone" value={form.timezone} onChange={(e) => set({ timezone: e.target.value })}>
            {[...new Set([form.timezone, ...zones])].map((tz) => (
              <option key={tz}>{tz}</option>
            ))}
          </select>
        </Field>
        <Field label="Currency" help="Money in other currencies is converted to this one.">
          <select className="input" aria-label="Currency" value={form.currency} onChange={(e) => set({ currency: e.target.value })}>
            {[...new Set([form.currency, ...CURRENCIES])].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Other domains" help="Other addresses you own that share visitors with this one. One on each line.">
          <textarea className="input min-h-20 font-mono text-xs" aria-label="Other domains" value={form.allowedHostnames} onChange={(e) => set({ allowedHostnames: e.target.value })} placeholder="app.example.io" />
        </Field>
        <Field label="Which visit gets the money" help="When someone visits more than once before they pay.">
          <select className="input" aria-label="Which visit gets the money" value={form.attribution} onChange={(e) => set({ attribution: e.target.value as typeof form.attribution })}>
            <option value="last_non_direct">The last source we know (recommended)</option>
            <option value="last_touch">The last visit</option>
            <option value="first_touch">The first visit</option>
          </select>
        </Field>
      </div>
      <div className="mt-6 space-y-4">
        <Toggle checked={form.strictHostnames} onChange={(v) => set({ strictHostnames: v })} label="Only count visits on my own addresses" help="Leaves out copies of your website on other addresses." />
        <Toggle checked={form.allowLocalhost} onChange={(v) => set({ allowLocalhost: v })} label="Count visits on my own computer" help="For building your website. The script also needs data-allow-localhost=&quot;true&quot;." />
        <Toggle checked={form.countTestPayments} onChange={(v) => set({ countTestPayments: v })} label="Count test payments as money" help="Only for a test website. Test payments normally stay out of your reports." />
        <Toggle checked={!form.hideSetup} onChange={(v) => set({ hideSetup: !v })} label="Show the set-up list on Overview" help="For people who can edit, until everything on it works." />
      </div>
      <SaveRow
        busy={busy}
        saved={saved}
        error={error}
        onSave={() =>
          save({
            name: form.name,
            domain: form.domain,
            timezone: form.timezone,
            currency: form.currency,
            settings: {
              allowedHostnames: form.allowedHostnames.split(/\s+/).filter(Boolean),
              attribution: form.attribution,
              strictHostnames: form.strictHostnames,
              allowLocalhost: form.allowLocalhost,
              countTestPayments: form.countTestPayments,
              // Only when changed: until someone chooses, Essy tells whether the list is of use.
              ...(form.hideSetup !== !!site.settings.hideSetup ? { hideSetup: form.hideSetup } : {}),
            },
          } as Partial<Site>)
        }
      />
    </Section>
  );
}
