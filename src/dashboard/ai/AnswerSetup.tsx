import { useState } from "react";
import { Button, Card, ErrorBox, Field, Toggle } from "../components/ui";
import { type AnswerConfig, type AnswerSettings, dollars, SERVICE_LIST, SERVICE_NAMES } from "./answers";
import { AiLogo } from "./logos";
import { put, useAction, useBase } from "./shared";

const PLACES = [
  [2840, "United States"], [2826, "United Kingdom"], [2356, "India"], [2124, "Canada"], [2036, "Australia"], [2276, "Germany"], [2250, "France"], [2724, "Spain"], [2380, "Italy"], [2528, "Netherlands"], [2076, "Brazil"], [2392, "Japan"],
] as const;
const LANGUAGES = [["en", "English"], ["de", "German"], ["fr", "French"], ["es", "Spanish"], ["it", "Italian"], ["nl", "Dutch"], ["pt", "Portuguese"], ["ja", "Japanese"], ["hi", "Hindi"]] as const;
const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

/** The provider's login. It goes to this Essy server once and is kept encrypted; it's never shown again. */
export function ProviderKey({ connected, onSaved }: { connected: boolean; onSaved: () => void }) {
  const base = useBase();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [open, setOpen] = useState(!connected);
  const { busy, error, run } = useAction();
  const save = (key: { login: string; password: string } | null) =>
    run(key ? "save" : "remove", async () => {
      await put(`${base}/answers/settings`, { key });
      setPassword("");
      setOpen(!key);
      onSaved();
    });
  return (
    <Card className="p-4">
      <h2 className="text-sm">{connected ? "DataForSEO is connected" : "Connect a DataForSEO account"}</h2>
      <p className="mt-1 max-w-2xl text-[13px] leading-5 text-muted">Essy asks AI apps through DataForSEO, a paid service. You pay them directly and Essy adds nothing. They may ask for a first payment before it works, so look at their prices first.</p>
      {connected && !open && (
        <div className="mt-4 flex gap-2"><Button onClick={() => setOpen(true)}>Change the login</Button><Button variant="ghost" loading={busy === "remove"} onClick={() => save(null)}>Disconnect</Button></div>
      )}
      {open && (
        <form className="mt-4 grid max-w-2xl items-end gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(e) => (e.preventDefault(), save({ login: login.trim(), password }))}>
          <Field label="API login"><input className="input" required autoComplete="off" value={login} onChange={(e) => setLogin(e.target.value)} aria-label="API login" /></Field>
          <Field label="API password"><input className="input" type="password" required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-label="API password" /></Field>
          <Button type="submit" variant="money" loading={busy === "save"}>Save</Button>
        </form>
      )}
      <div className="mt-3 empty:hidden"><ErrorBox error={error} /></div>
      {open && <p className="mt-3 text-xs text-muted">You find both in your DataForSEO account under API access. The login is tested with your first check.</p>}
    </Card>
  );
}

export function AnswerSettingsForm({ saved, onSaved }: { saved: AnswerSettings; onSaved: () => void }) {
  const base = useBase();
  const [c, setC] = useState<AnswerConfig>(saved.config);
  const [aliases, setAliases] = useState(saved.config.aliases.join(", "));
  const [competitors, setCompetitors] = useState(saved.config.competitors.join(", "));
  const [limit, setLimit] = useState(String(saved.config.monthly_limit_micros / 1e6));
  const [done, setDone] = useState(false);
  const { busy, error, run } = useAction();
  const edit = (patch: Partial<AnswerConfig>) => (setC({ ...c, ...patch }), setDone(false));
  const save = () => run("save", async () => {
    await put(`${base}/answers/settings`, { config: { ...c, aliases: list(aliases), competitors: list(competitors), monthly_limit_micros: Math.round(Number(limit) * 1e6) } });
    setDone(true);
    onSaved();
  });
  const places = PLACES.some(([v]) => v === c.location_code) ? PLACES : [[c.location_code, `Place ${c.location_code}`] as const, ...PLACES];
  const languages = LANGUAGES.some(([v]) => v === c.language_code) ? LANGUAGES : [[c.language_code, c.language_code] as const, ...LANGUAGES];
  return (
    <Card className="p-4">
      <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), save())}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your brand" help="The name Essy looks for in the answers"><input className="input" required maxLength={100} value={c.brand} onChange={(e) => edit({ brand: e.target.value })} aria-label="Your brand" /></Field>
          <Field label="Other ways people write it" help="With commas between them"><input className="input" value={aliases} onChange={(e) => (setAliases(e.target.value), setDone(false))} aria-label="Other ways people write it" /></Field>
        </div>
        <Field label="Competitors" help="Up to 10, with commas between them"><input className="input" value={competitors} onChange={(e) => (setCompetitors(e.target.value), setDone(false))} aria-label="Competitors" /></Field>
        <fieldset>
          <legend className="label">Where to ask</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {SERVICE_LIST.map((s) => (
              <div key={s} className="rounded-lg border border-line p-3">
                <Toggle checked={c.services.includes(s)} onChange={(on) => edit({ services: SERVICE_LIST.filter((x) => (x === s ? on : c.services.includes(x))) })} label={<span className="flex items-center gap-2"><AiLogo name={SERVICE_NAMES[s]} />{SERVICE_NAMES[s]}</span>} />
              </div>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Times each"><select className="input" value={c.repeats} onChange={(e) => edit({ repeats: Number(e.target.value) })} aria-label="Times each">{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select></Field>
          <Field label="Monthly limit, in dollars"><input className="input" type="number" min={0} max={1000} step="0.01" required value={limit} onChange={(e) => (setLimit(e.target.value), setDone(false))} aria-label="Monthly limit, in dollars" /></Field>
          <Field label="Ask from"><select className="input" value={c.location_code} onChange={(e) => edit({ location_code: Number(e.target.value) })} aria-label="Ask from">{places.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          <Field label="Language"><select className="input" value={c.language_code} onChange={(e) => edit({ language_code: e.target.value })} aria-label="Language">{languages.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        </div>
        <p className="text-xs text-muted">AI changes its answer each time, so asking more often shows how sure you can be. Used this month: {dollars(saved.spent_micros)}.</p>
        <ErrorBox error={error} />
        <Button type="submit" variant="primary" loading={busy === "save"}>{done ? "Saved" : "Save"}</Button>
      </form>
    </Card>
  );
}
