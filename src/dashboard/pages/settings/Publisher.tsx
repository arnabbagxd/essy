import { useState, type InputHTMLAttributes } from "react";
import { Button, ErrorBox, Field, Section, Tabs } from "../../components/ui";
import { api } from "../../lib/api";
import type { Site } from "../../lib/types";
import { put } from "./shared";

export interface PublisherInfo {
  type: "wordpress" | "github";
  label: string;
}

const LIMITS = {
  wordpress: {
    can: "Change the words of a page or post, after you approve them.",
    cannot: "Change your home page yet, delete pages, or touch themes, plugins, orders or customers. The login itself can do more, so use an Editor account and not an Administrator.",
  },
  github: {
    can: "Open a pull request, which is a suggested change to your website's files.",
    cannot: "Merge it: you do that on GitHub. It never writes to your main branch.",
  },
};

/** The login Essy publishes with, for settings and for Fixes. It is sent once and never comes back. */
export function PublisherForm({ site, type, current, onChange }: { site: Site; type: PublisherInfo["type"]; current: PublisherInfo | null; onChange: () => void }) {
  const [form, setForm] = useState({ url: `https://${site.domain}`, user: "", password: "", repo: "", branch: "main", token: "" });
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const mine = current?.type === type;
  const input = (key: keyof typeof form, label: string, help?: string, extra: InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Field label={label} help={help}>
      <input className="input" aria-label={label} autoComplete="off" autoCapitalize="none" spellCheck={false} required value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...extra} />
    </Field>
  );
  const send = async (remove = false) => {
    setBusy(remove ? "remove" : "save");
    setError(null);
    setSaved(false);
    const path = `/api/sites/${site.id}/publisher`;
    try {
      if (remove) await api(path, { method: "DELETE" });
      else await put(path, type === "wordpress" ? { type, url: form.url.trim(), user: form.user.trim(), password: form.password } : { type, repo: form.repo.trim(), branch: form.branch.trim(), token: form.token });
      setForm((f) => ({ ...f, password: "", token: "" }));
      setSaved(!remove);
      onChange();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <dl className="mb-5 space-y-2 text-sm">
        <div>
          <dt className="inline">Essy will: </dt>
          <dd className="inline text-muted">{LIMITS[type].can}</dd>
        </div>
        <div>
          <dt className="inline">Essy won't: </dt>
          <dd className="inline text-muted">{LIMITS[type].cannot}</dd>
        </div>
      </dl>
      {current && !mine && (
        <p className="mb-4 text-sm text-warn">
          You use {current.type === "github" ? "GitHub" : "WordPress"} now ({current.label}). Saving this replaces it: a website has one place for fixes.
        </p>
      )}
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {type === "wordpress" ? (
          <>
            {input("url", "Your WordPress address", "It must start with https://", { type: "url" })}
            {input("user", "User name", "Use a user with the role Editor.")}
            {input("password", "Application password", "In WordPress: Users, your user, Application Passwords. Give it the name Essy. This isn't your normal password, and you can end it there at any time.", { type: "password" })}
          </>
        ) : (
          <>
            {input("repo", "Repository", "Where the files of your website are, as owner/name.", { placeholder: "you/website", pattern: "[\\w.\\-]+/[\\w.\\-]+" })}
            {input("branch", "Branch", "The one your website is built from.")}
            {input("token", "Access token", "In GitHub: Settings, Developer settings, Fine-grained tokens. Choose only this repository, with write access to Contents and Pull requests.", { type: "password" })}
          </>
        )}
        <ErrorBox error={error} />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="money" loading={busy === "save"} disabled={!!busy}>
            {mine ? "Save new login" : "Check and connect"}
          </Button>
          {mine && (
            <Button
              type="button"
              loading={busy === "remove"}
              disabled={!!busy}
              onClick={() => confirm(`Disconnect ${current.label}? Changes that are already on your website stay, but Essy can't undo them any more.`) && void send(true)}
            >
              Disconnect
            </Button>
          )}
          {saved && (
            <span role="status" className="text-sm text-money">
              Connected
            </span>
          )}
        </div>
      </form>
    </>
  );
}

export function PublisherSettings(props: Parameters<typeof PublisherForm>[0]) {
  const { type, current } = props;
  return (
    <Section title={type === "wordpress" ? "WordPress" : "GitHub"} description={current?.type === type ? `Connected to ${current.label}. Fill this in again to use another login.` : undefined}>
      <PublisherForm {...props} />
    </Section>
  );
}

const SERVICES = [
  { value: "chatgpt", label: "ChatGPT" },
  { value: "gemini", label: "Gemini" },
  { value: "google_ai_mode", label: "Google AI Mode" },
];

export interface AnswerSettings {
  config: { brand: string; aliases: string[]; competitors: string[]; services: string[]; repeats: number; monthly_limit_micros: number; location_code: number; language_code: string };
  connected: boolean;
  spent_micros: number;
  expected_micros: number;
  expected_count: number;
}
const dollars = (micros: number) => `$${(micros / 1e6).toFixed(2)}`;

export function AnswerConnection({ site, data, onChange }: { site: Site; data: AnswerSettings; onChange: () => void }) {
  const c = data.config;
  const [form, setForm] = useState({
    brand: c.brand,
    aliases: c.aliases.join("\n"),
    competitors: c.competitors.join("\n"),
    services: c.services,
    repeats: String(c.repeats),
    limit: String(c.monthly_limit_micros / 1e6),
    location: String(c.location_code),
    language: c.language_code,
  });
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const set = (p: Partial<typeof form>) => setForm((f) => ({ ...f, ...p }));
  const lines = (s: string) => s.split(/\n|,/).map((x) => x.trim()).filter(Boolean);
  const send = async (body: unknown) => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await put(`/api/sites/${site.id}/answers/settings`, body);
      setLogin("");
      setPassword("");
      setSaved(true);
      onChange();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="AI answers" description="Essy asks AI tools your questions and shows whether they name you. It uses your own account at DataForSEO, a paid service, and they bill you directly.">
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          const config = {
            brand: form.brand,
            aliases: lines(form.aliases),
            competitors: lines(form.competitors),
            services: form.services,
            repeats: Number(form.repeats),
            monthly_limit_micros: Math.round(Number(form.limit) * 1e6),
            location_code: Number(form.location),
            language_code: form.language.trim(),
          };
          void send({ config, key: login.trim() || password ? { login, password } : undefined });
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="API login" help={data.connected ? "Saved. Leave both empty to keep it." : "From the API Access page of your DataForSEO account."}>
            <input className="input" aria-label="API login" autoComplete="off" value={login} onChange={(e) => setLogin(e.target.value)} />
          </Field>
          <Field label="API password" help="Not the password you sign in with there.">
            <input className="input" aria-label="API password" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Field label="Your brand">
            <input className="input" aria-label="Your brand" required maxLength={100} value={form.brand} onChange={(e) => set({ brand: e.target.value })} />
          </Field>
          <Field label="Spend at most each month, in US dollars" help={`${dollars(data.spent_micros)} spent this month. Essy stops asking at this amount.`}>
            <input className="input" aria-label="Spend at most each month" type="number" min={0} max={1000} step="0.01" required value={form.limit} onChange={(e) => set({ limit: e.target.value })} />
          </Field>
          <Field label="Other ways people write it" help="One on each line, up to 10.">
            <textarea className="input min-h-20" aria-label="Other ways people write it" value={form.aliases} onChange={(e) => set({ aliases: e.target.value })} />
          </Field>
          <Field label="Competitors" help="One on each line, up to 10.">
            <textarea className="input min-h-20" aria-label="Competitors" value={form.competitors} onChange={(e) => set({ competitors: e.target.value })} />
          </Field>
        </div>
        <fieldset>
          <legend className="label">Ask these</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {SERVICES.map((s) => (
              <label key={s.value} className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.services.includes(s.value)}
                  onChange={(e) => set({ services: SERVICES.map((x) => x.value).filter((v) => (v === s.value ? e.target.checked : form.services.includes(v))) })}
                />
                {s.label}
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <div className="label">Ask each question</div>
          <Tabs tabs={["1", "2", "3", "4", "5"].map((v) => ({ value: v, label: v === "1" ? "Once" : `${v} times` }))} value={form.repeats} onChange={(v) => set({ repeats: v })} />
          <p className="help">
            AI answers differ each time, so asking more often is more reliable and costs more.
            {data.expected_count > 0 && ` As saved now, one round is ${data.expected_count} checks, about ${dollars(data.expected_micros)}.`}
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Country code" help="DataForSEO's number for the country. 2840 is the United States, 2826 the United Kingdom, 2356 India.">
            <input className="input" aria-label="Country code" inputMode="numeric" pattern="[0-9]+" required value={form.location} onChange={(e) => set({ location: e.target.value })} />
          </Field>
          <Field label="Language" help="Two letters, such as en, de or es.">
            <input className="input" aria-label="Language" required value={form.language} onChange={(e) => set({ language: e.target.value })} />
          </Field>
        </div>
        <ErrorBox error={error} />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="money" loading={busy}>
            Save
          </Button>
          {data.connected && (
            <Button type="button" disabled={busy} onClick={() => confirm("Forget the DataForSEO login? Answers you already have stay.") && void send({ key: null })}>
              Forget login
            </Button>
          )}
          {saved && (
            <span role="status" className="text-sm text-money">
              Saved
            </span>
          )}
        </div>
      </form>
    </Section>
  );
}
