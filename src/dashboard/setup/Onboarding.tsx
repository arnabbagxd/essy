import { CheckCircle2, ExternalLink, Loader2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, Router, useLocation, useSearch } from "wouter";
import { ConnectGoogleButton, useGoogleOAuth } from "../components/Google";
import { InstallGuide, snippet, useTrackerBase } from "../components/InstallGuide";
import { Button, cx, ErrorBox, Field, Loading, Toggle } from "../components/ui";
import { api, useApi } from "../lib/api";
import { useAuth } from "../lib/context";
import type { Site } from "../lib/types";
import { CrawlerSetup } from "../pages/Crawlers";
import { CURRENCIES, timezones } from "../pages/NewSite";
import { GoalCode, goalName } from "../pages/settings/GoalCode";
import { KeysList } from "../pages/settings/Keys";
import { ConnectModal, SetupInstructions, type Integration, type ProviderInfo } from "../pages/settings/Payments";
import { ExampleCard, SplitPage, type Part } from "./SplitPage";

const STEPS = ["Your website", "Add the script", "Check it", "Your goal", "Payments", "Google", "AI bots"];
const EXAMPLE: { on: Part[]; now: Part; text: string }[] = [
  { on: [], now: "visits", text: "One website, and one line for each of its pages." },
  { on: [], now: "visits", text: "The script counts visits, and tells you which came from AI." },
  { on: ["visits"], now: "visits", text: "Visits from ChatGPT, Perplexity and others get their own number." },
  { on: ["visits", "goals"], now: "goals", text: "See which visits from AI turn into sign-ups, not just clicks." },
  { on: ["visits", "goals", "money"], now: "money", text: "See which pages bring in money, and where the buyer came from." },
  { on: ["visits", "goals", "money", "google"], now: "google", text: "See how often Google shows each page." },
  { on: ["visits", "goals", "money", "google", "bots"], now: "bots", text: "See which AI bots read your pages before anyone visits." },
];

interface StepProps {
  site: Site;
  next: () => void;
  reload: () => void;
}

function Title({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children && <p className="mt-2 text-sm text-muted">{children}</p>}
    </div>
  );
}

function Buttons({ children }: { children: ReactNode }) {
  return <div className="mt-7 flex flex-wrap items-center gap-3">{children}</div>;
}

const Skip = ({ onClick, children = "Skip for now" }: { onClick: () => void; children?: ReactNode }) => (
  <Button type="button" variant="ghost" onClick={onClick}>
    {children}
  </Button>
);

/** Adds a website in seven steps. The address holds the website and the step, so a reload or the back button stays right. */
export function Onboarding() {
  const [, navigate] = useLocation();
  const q = new URLSearchParams(useSearch());
  const id = q.get("site");
  const loaded = useApi<{ site: Site }>(id ? `/api/sites/${encodeURIComponent(id)}` : null);
  const site = loaded.data?.site ?? null;
  const step = id ? Math.min(STEPS.length, Math.max(2, Number(q.get("step")) || 2)) : 1;
  const go = (n: number, siteId = id) => navigate(n > STEPS.length ? `/sites/${siteId}` : `/sites/new?site=${siteId}&step=${n}`);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    if (step > 1) body.current?.focus({ preventScroll: true });
  }, [step]);

  const props = site && { site, next: () => go(step + 1), reload: loaded.reload };
  return (
    <SplitPage
      aside={<ExampleCard {...EXAMPLE[step - 1]} />}
      top={
        <div className="mt-6">
          <div className="flex items-center justify-between gap-3 text-[13px] text-muted">
            <span>
              Step {step} of {STEPS.length}: {STEPS[step - 1]}
            </span>
            <Link href={id ? `/sites/${id}` : "/"} className="hover:text-ink">
              {id ? "Finish later" : "Cancel"}
            </Link>
          </div>
          <div className="mt-3 flex gap-1.5" aria-hidden>
            {STEPS.map((s, i) => (
              <span key={s} className={cx("h-1 flex-1 rounded-full", i < step ? "bg-ink" : "bg-line")} />
            ))}
          </div>
        </div>
      }
    >
      <div ref={body} key={step} tabIndex={-1} className="outline-none">
        {step === 1 ? (
          <WebsiteStep onDone={(siteId) => go(2, siteId)} />
        ) : loaded.error ? (
          <>
            <ErrorBox error={loaded.error} />
            <Buttons>
              <Button onClick={() => navigate("/")}>Your websites</Button>
            </Buttons>
          </>
        ) : !props ? (
          <Loading />
        ) : step === 2 ? (
          <ScriptStep {...props} />
        ) : step === 3 ? (
          <CheckStep {...props} back={() => go(2)} />
        ) : step === 4 ? (
          <GoalStep {...props} />
        ) : step === 5 ? (
          <PaymentStep {...props} />
        ) : step === 6 ? (
          <GoogleStep {...props} />
        ) : (
          <BotStep {...props} />
        )}
      </div>
    </SplitPage>
  );
}

function WebsiteStep({ onDone }: { onDone: (siteId: string) => void }) {
  const zones = useMemo(timezones, []);
  const [form, setForm] = useState(() => ({ domain: "", name: "", timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", currency: "USD" }));
  // Kept, so that trying again after a failed second request doesn't add the website twice.
  const [added, setAdded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const set = (p: Partial<typeof form>) => setForm((f) => ({ ...f, ...p }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      let id = added;
      if (!id) {
        id = (await api<{ site: Site }>("/api/sites", { body: { ...form, name: form.name || undefined } })).site.id;
        setAdded(id);
      }
      // A new website starts without cookies: nobody has to be asked first.
      await api(`/api/sites/${id}`, { method: "PATCH", body: { settings: { cookieless: true } } });
      onDone(id);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit}>
      <Title title="Which website do you want to track?">You can change all of this later.</Title>
      <div className="space-y-4">
        <Field label="Address" help="Without https://. Parts such as shop.example.com count too.">
          <input className="input" aria-label="Address" placeholder="example.com" required disabled={!!added} autoCapitalize="none" spellCheck={false} value={form.domain} onChange={(e) => set({ domain: e.target.value })} autoFocus />
        </Field>
        <Field label="Name (optional)">
          <input className="input" aria-label="Name" disabled={!!added} value={form.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Time zone">
            <select className="input" aria-label="Time zone" disabled={!!added} value={form.timezone} onChange={(e) => set({ timezone: e.target.value })}>
              {[...new Set([form.timezone, ...zones])].map((z) => (
                <option key={z}>{z}</option>
              ))}
            </select>
          </Field>
          <Field label="Currency">
            <select className="input" aria-label="Currency" disabled={!!added} value={form.currency} onChange={(e) => set({ currency: e.target.value })}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
        </div>
        <p className="text-[13px] text-muted">Essy starts without cookies. That is better for privacy, but it can't tell when someone comes back on another day. You can change this in step 5 or in Privacy.</p>
        <ErrorBox error={error} />
      </div>
      <Buttons>
        <Button type="submit" variant="money" loading={busy}>
          Continue
        </Button>
      </Buttons>
    </form>
  );
}

function ScriptStep({ site, next }: StepProps) {
  const base = useTrackerBase();
  const cookieless = !!site.settings.cookieless;
  const mail = `mailto:?subject=${encodeURIComponent(`Please add this line to ${site.domain}`)}&body=${encodeURIComponent(
    `Hi,\n\nPlease add this to the <head> of every page of ${site.domain}. It counts visits${cookieless ? " without cookies" : ""}.\n\n${snippet(site, base, cookieless ? "cookieless" : "default")}\n\nThank you`,
  )}`;
  return (
    <>
      <Title title="Add one line to your website">What did you build your website with?</Title>
      <InstallGuide site={site} cookieless={cookieless} />
      <Buttons>
        <Button variant="money" onClick={next}>
          I have added it
        </Button>
        <a href={mail} className="text-sm underline underline-offset-2">
          Email this to a developer
        </a>
      </Buttons>
    </>
  );
}

function CheckStep({ site, next, back }: StepProps & { back: () => void }) {
  const { data, error } = useApi<{ installed: boolean; lastEvent: { hostname: string; path: string } | null }>(`/api/sites/${site.id}/verify`, { poll: 3000 });
  if (data?.installed)
    return (
      <>
        <Title title="It works">Essy got the first visit of {site.domain}.</Title>
        <div role="status" className="flex items-center gap-3 rounded-xl border border-line p-4 text-sm">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-money" aria-hidden />
          <span className="min-w-0 break-all">{data.lastEvent ? `${data.lastEvent.hostname}${data.lastEvent.path}` : "First visit received"}</span>
        </div>
        <Buttons>
          <Button variant="money" onClick={next}>
            Continue
          </Button>
          <Link href={`/sites/${site.id}`} className="text-sm underline underline-offset-2">
            Go to Overview
          </Link>
        </Buttons>
      </>
    );
  return (
    <>
      <Title title="Now open your website">Your own visit is the test. It shows up here within a few seconds.</Title>
      <div role="status" className="flex items-center gap-3 rounded-xl border border-line p-4 text-sm">
        <Loader2 className="h-5 w-5 shrink-0 animate-spin text-muted" aria-hidden /> Waiting for the first visit
      </div>
      <div className="mt-3">
        <ErrorBox error={error} />
      </div>
      <details className="mt-5 text-sm">
        <summary className="cursor-pointer">Nothing after 5 minutes?</summary>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-muted">
          <li>Did you publish your website after you added the line?</li>
          <li>An ad blocker can stop it. Try a private window or your phone.</li>
          <li>The address you open must be {site.domain}, not a preview on another address.</li>
          <li>If your website keeps saved copies of pages (a cache), empty it.</li>
        </ul>
      </details>
      <Buttons>
        <a href={`https://${site.domain}`} target="_blank" rel="noreferrer" className="inline-flex h-9 max-w-full items-center gap-2 rounded-lg bg-action px-3 text-sm text-black hover:bg-action-hover">
          <span className="truncate">Open {site.domain}</span> <ExternalLink className="h-4 w-4 shrink-0" aria-hidden />
        </a>
        <Button onClick={back}>See the line again</Button>
        <Skip onClick={next} />
      </Buttons>
    </>
  );
}

const GOALS = [
  { id: "signup", label: "Sign up", help: "Someone creates an account", page: "/welcome" },
  { id: "buy", label: "Buy something", help: "Someone pays you", page: "" },
  { id: "enquiry", label: "Send an enquiry", help: "Someone fills in a form or books a call", page: "/thank-you" },
  { id: "other", label: "Something else", help: "A page or a button you choose", page: "" },
];

function GoalStep({ site, next, reload }: StepProps) {
  const [pick, setPick] = useState(GOALS[0]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const goal = pick.id === "other" ? goalName(name) : pick.id;
  const buys = pick.id === "buy";
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/sites/${site.id}`, { method: "PATCH", body: { settings: { kpiGoal: goal } } });
      reload();
      next();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };
  return (
    <>
      <Title title="What do you want visitors to do?">Pick the one that matters most. You can add more later.</Title>
      <div role="radiogroup" aria-label="Your main goal" className="space-y-2">
        {GOALS.map((g) => (
          <label key={g.id} className={cx("flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3", pick.id === g.id ? "border-ink" : "border-line hover:bg-raised")}>
            <input type="radio" name="goal" className="accent-ink" checked={pick.id === g.id} onChange={() => setPick(g)} />
            <span className="text-sm">
              {g.label}
              <span className="block text-[13px] text-muted">{g.help}</span>
            </span>
          </label>
        ))}
      </div>
      <div className="mt-6 space-y-4">
        {pick.id === "other" && (
          <Field label="Give it a short name" help={goal ? `Essy shows it as ${goal}.` : undefined}>
            <input className="input" aria-label="Goal name" value={name} onChange={(e) => setName(e.target.value)} placeholder="book a call" />
          </Field>
        )}
        {buys ? (
          <p className="text-sm text-muted">Payments count on their own. You connect the service you get paid with in the next step, so there is nothing to add here.</p>
        ) : (
          goal && (
            <div>
              <div className="label">Tell Essy when it happens</div>
              <GoalCode name={goal} page={pick.page ? `the page people see afterwards, such as ${pick.page}` : undefined} />
            </div>
          )
        )}
        <ErrorBox error={error} />
      </div>
      <Buttons>
        <Button variant="money" loading={busy} disabled={!goal} onClick={buys ? next : save}>
          {buys ? "Continue" : "Save goal"}
        </Button>
        {!buys && <Skip onClick={next} />}
      </Buttons>
    </>
  );
}

function PaymentStep({ site, next, reload }: StepProps) {
  const { data, error, reload: reloadList } = useApi<{ integrations: Integration[]; providers: ProviderInfo[] }>(`/api/sites/${site.id}/integrations`);
  const base = useTrackerBase();
  const [connecting, setConnecting] = useState<string | null>(null);
  const [created, setCreated] = useState<Integration | null>(null);
  const [remember, setRemember] = useState(!site.settings.cookieless);
  const [changed, setChanged] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  const has = data?.integrations ?? [];
  return (
    <>
      <Title title="See which pages bring in money">Connect the service you get paid with. Essy only reads payments: it can't charge, refund or move money.</Title>
      <ErrorBox error={error} />
      {has.length > 0 && (
        <ul className="mb-4 space-y-2 text-sm">
          {has.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-4 py-3">
              <span className="flex-1">{i.name}</span>
              <span className="text-[13px] text-muted">{i.last_event_at ? "Connected" : "Added, waiting for the first payment"}</span>
              <Button size="sm" onClick={() => setCreated(i)}>
                Steps
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Toggle
        checked={remember}
        onChange={async (v) => {
          setRemember(v);
          setProblem(null);
          try {
            await api(`/api/sites/${site.id}`, { method: "PATCH", body: { settings: { cookieless: !v } } });
            setChanged(true);
            reload();
          } catch (err) {
            setRemember(!v);
            setProblem(err);
          }
        }}
        label="Remember visitors who come back"
        help="Matches more payments to visits, also when someone buys days later. It uses a cookie, so in many countries you must ask visitors first."
      />
      {changed && (
        <div className="mt-4 space-y-2 text-sm">
          <p>Your line changes with this. Replace the one on your website with:</p>
          <pre className="scrollbar-thin overflow-x-auto rounded-xl bg-raised p-3 font-mono text-xs select-all">{snippet(site, base, remember ? "default" : "cookieless")}</pre>
        </div>
      )}
      <div className="mt-3">
        <ErrorBox error={problem} />
      </div>
      <Buttons>
        {has.length ? (
          <Button variant="money" onClick={next}>
            Continue
          </Button>
        ) : (
          <Button variant="money" disabled={!data} onClick={() => setConnecting("stripe")}>
            Connect Stripe
          </Button>
        )}
        <Button disabled={!data} onClick={() => setConnecting("")}>
          {has.length ? "Add another" : "I use another service"}
        </Button>
        {!has.length && <Skip onClick={next} />}
      </Buttons>
      {connecting !== null && data && (
        <ConnectModal
          site={site}
          providers={data.providers}
          initial={connecting}
          onClose={() => setConnecting(null)}
          onCreated={(i) => {
            setConnecting(null);
            setCreated(i);
            reloadList();
          }}
        />
      )}
      {created && <SetupInstructions integration={created} provider={data?.providers.find((p) => p.id === created.provider)} onClose={() => setCreated(null)} />}
    </>
  );
}

function GoogleStep({ site, next }: StepProps) {
  const oauth = useGoogleOAuth();
  const { data } = useApi<{ connection: { property: string } | null }>(`/api/sites/${site.id}/search-console`);
  const [error, setError] = useState<unknown>(null);
  return (
    <>
      <Title title="See your pages in Google">Search Console is Google's free tool for website owners.</Title>
      <ul className="space-y-2 text-sm">
        <li>Essy can read how often Google shows each page, the clicks and what people searched.</li>
        <li>Essy can't change anything in your Google account.</li>
        <li className="text-muted">Google leaves out some searches to protect people, so the numbers never add up fully.</li>
      </ul>
      <div className="mt-4">
        <ErrorBox error={error} />
      </div>
      {data?.connection ? (
        <>
          <p className="mt-4 text-sm text-money">Connected to {data.connection.property}</p>
          <Buttons>
            <Button variant="money" onClick={next}>
              Continue
            </Button>
          </Buttons>
        </>
      ) : (
        <>
          <p className="mt-4 text-[13px] text-muted">
            {oauth
              ? "After you sign in, Google brings you to Settings to choose your website. One step is left then: AI bots, also in Settings under Connections."
              : "Signing in with Google isn't set up on this server. You can use a Google key file instead, in Settings under Connections."}
          </p>
          <Buttons>
            {oauth ? (
              <ConnectGoogleButton siteId={site.id} purpose="search-console" onError={setError}>
                Connect Search Console
              </ConnectGoogleButton>
            ) : (
              <Link href={`/sites/${site.id}/settings/connections?open=search`} className="inline-flex h-9 items-center rounded-lg border border-line px-3 text-sm hover:bg-raised">
                Open Connections
              </Link>
            )}
            <Skip onClick={next} />
          </Buttons>
        </>
      )}
    </>
  );
}

function BotStep({ site, next }: StepProps) {
  const { user } = useAuth();
  const report = useApi<{ pattern: string; summary: { hits: number } }>(`/api/sites/${site.id}/stats/crawlers?period=30d`, { poll: 10_000 });
  const keys = `/api/sites/${site.id}/keys`;
  const works = !!report.data?.summary.hits;
  return (
    <>
      <Title title="See which AI bots read your pages">Bots don't run the script, so your website's server or Cloudflare has to tell Essy. This one is for a developer. You can do it later.</Title>
      {works && (
        <p role="status" className="mb-4 text-sm text-money">
          It works: Essy got the first bot visit.
        </p>
      )}
      <div className="mb-5">
        <div className="label">First, make a key for your server</div>
        <KeysList label="Key" listPath={keys} createPath={keys} deletePath={(id) => `${keys}/${id}`} />
      </div>
      <ErrorBox error={report.error} />
      {/* Its links are those of the website's own pages. */}
      {report.data ? (
        <Router base={`/sites/${site.id}`}>
          <CrawlerSetup pattern={report.data.pattern} open />
        </Router>
      ) : (
        !report.error && <Loading />
      )}
      <Buttons>
        <Button variant="money" onClick={next}>
          {works ? "Go to Overview" : "Finish"}
        </Button>
        {!works && <span className="text-[13px] text-muted">{user ? "You find this again in Settings under Connections." : null}</span>}
      </Buttons>
    </>
  );
}
