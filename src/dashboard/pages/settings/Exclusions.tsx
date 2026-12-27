import { useState } from "react";
import { CodeBlock, Field, Section } from "../../components/ui";
import type { Site } from "../../lib/types";
import { SaveRow, useSave } from "./shared";

export function ExclusionSettings({ site }: { site: Site }) {
  const [form, setForm] = useState({
    excludedIps: (site.settings.excludedIps ?? []).join("\n"),
    excludedPaths: (site.settings.excludedPaths ?? []).join("\n"),
    excludedCountries: (site.settings.excludedCountries ?? []).join("\n"),
    excludedHostnames: (site.settings.excludedHostnames ?? []).join("\n"),
  });
  const { busy, error, saved, save } = useSave(site);
  const lines = (s: string) => s.split(/\n|,/).map((x) => x.trim()).filter(Boolean);
  const areas: { key: keyof typeof form; label: string; help: string; placeholder: string }[] = [
    { key: "excludedIps", label: "IP addresses", help: "One per line. Supports wildcards (192.168.*) and CIDR (10.0.0.0/8).", placeholder: "203.0.113.4" },
    { key: "excludedPaths", label: "Paths", help: "One per line. /admin/* excludes every page under /admin.", placeholder: "/admin/*" },
    { key: "excludedCountries", label: "Countries", help: "Two-letter country codes, one per line.", placeholder: "RU" },
    { key: "excludedHostnames", label: "Hostnames", help: "Exact hostnames, e.g. staging.example.com.", placeholder: "staging.example.com" },
  ];
  return (
    <>
      <Section title="Exclude visits" description="Excluded visits are dropped before they're stored.">
        <div className="grid gap-4 sm:grid-cols-2">
          {areas.map((a) => (
            <Field key={a.key} label={a.label} help={a.help}>
              <textarea className="input min-h-[100px] font-mono text-xs" value={form[a.key]} placeholder={a.placeholder} onChange={(e) => setForm({ ...form, [a.key]: e.target.value })} />
            </Field>
          ))}
        </div>
        <SaveRow
          busy={busy}
          saved={saved}
          error={error}
          onSave={() =>
            save({
              settings: {
                excludedIps: lines(form.excludedIps),
                excludedPaths: lines(form.excludedPaths),
                excludedCountries: lines(form.excludedCountries),
                excludedHostnames: lines(form.excludedHostnames),
              },
            })
          }
        />
      </Section>
      <Section title="Exclude your own visits" description="Run this once in the browser console on your website (each browser and domain).">
        <CodeBlock code={`localStorage.setItem("essy_ignore", "true")`} />
        <p className="mt-2 text-xs text-zinc-500">
          To track yourself again: <code className="code">localStorage.removeItem("essy_ignore")</code>
        </p>
      </Section>
    </>
  );
}
