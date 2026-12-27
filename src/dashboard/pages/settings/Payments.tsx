import { AlertTriangle, Download, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";
import { LastTest, TestAccount, type LastTestPayment } from "../../components/TestPayments";
import { Badge, Button, CodeBlock, CopyButton, Empty, ErrorBox, Field, Loading, Modal, Section } from "../../components/ui";
import { api, useApi } from "../../lib/api";
import { publicBase, url } from "../../lib/base";
import { timeAgo } from "../../lib/format";
import type { Site } from "../../lib/types";

export interface ProviderInfo {
  id: string;
  name: string;
  website: string;
  description: string;
  fields: { key: string; label: string; type: string; required?: boolean; placeholder?: string; help?: string; options?: { value: string; label: string }[]; secret?: boolean }[];
  events: string[];
  metadataHint: string | null;
  supportsImport: boolean;
  marksTests: boolean;
}

export interface Integration {
  id: string;
  provider: string;
  name: string;
  enabled: boolean;
  last_event_at: number | null;
  last_error: string | null;
  missing: string[];
  config: Record<string, string | null>;
  webhook_url: string;
  created_at: number;
  test_mode: boolean;
  last_test: LastTestPayment | null;
}

export function RevenueSettings({ site }: { site: Site }) {
  const { data, reload, loading } = useApi<{ integrations: Integration[]; providers: ProviderInfo[] }>(`/api/sites/${site.id}/integrations`);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Integration | null>(null);
  const [created, setCreated] = useState<Integration | null>(null);
  const providers = data?.providers ?? [];
  const byId = (id: string) => providers.find((p) => p.id === id);

  return (
    <>
      <Section
        title="Payment providers"
        description="Connect where you get paid. Essy attributes every payment, renewal and refund to the visitor's traffic source."
        actions={
          <Button variant="money" onClick={() => setAdding(true)}>
            <Plus className="h-4 w-4" /> Connect
          </Button>
        }
      >
        {loading && !data ? (
          <Loading />
        ) : !data?.integrations.length ? (
          <Empty title="No payment provider connected">Stripe, Lemon Squeezy, Polar, Paddle, Shopify, Gumroad, Dodo, Creem, Paystack, Razorpay, WooCommerce or any custom webhook.</Empty>
        ) : (
          <div className="space-y-3">
            {data.integrations.map((i) => (
              <IntegrationRow key={i.id} site={site} integration={i} provider={byId(i.provider)} onChange={reload} onEdit={() => setEditing(i)} />
            ))}
          </div>
        )}
      </Section>
      <Section title="Any other payment system: Payments API" description="Send payments from your backend after a successful charge.">
        <CodeBlock
          code={`curl -X POST ${publicBase()}/api/v1/payments \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "amount": 29.99,
    "currency": "USD",
    "transaction_id": "txn_123",
    "essy_visitor_id": "<value of the essy_visitor_id cookie>",
    "email": "jane@example.com"
  }'`}
        />
        <p className="mt-3 text-sm text-zinc-500">
          Create an API key in{" "}
          <Link href="/settings/ai-tools" className="text-ink underline">
            AI tools and API
          </Link>
          . Set <code className="code">"renewal": true</code> for recurring charges and <code className="code">"refunded": true</code> for refunds.
        </p>
      </Section>
      {adding && (
        <ConnectModal
          site={site}
          providers={providers}
          onClose={() => setAdding(false)}
          onCreated={(i) => {
            setAdding(false);
            setCreated(i);
            reload();
          }}
        />
      )}
      {editing && (
        <ConnectModal
          site={site}
          providers={providers}
          integration={editing}
          onClose={() => setEditing(null)}
          onCreated={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
      {created && <SetupInstructions integration={created} provider={byId(created.provider)} onClose={() => setCreated(null)} />}
    </>
  );
}

function IntegrationRow({ site, integration: i, provider, onChange, onEdit }: { site: Site; integration: Integration; provider?: ProviderInfo; onChange: () => void; onEdit: () => void }) {
  const [importing, setImporting] = useState<string | null>(null);
  const [importError, setImportError] = useState<unknown>(null);
  const [showSetup, setShowSetup] = useState(false);

  const runImport = async () => {
    setImportError(null);
    let cursor: string | null = null;
    let total: number | null = 0;
    let tests = 0;
    try {
      do {
        setImporting(total === null ? "Importing…" : `Importing… ${total} payments`);
        // Without "Can see revenue" the count is left out, and so is it here.
        const r: { imported?: number; tests?: number; nextCursor: string | null } = await api(`/api/sites/${site.id}/integrations/${i.id}/import`, { body: { cursor } });
        total = r.imported === undefined || total === null ? null : total + r.imported;
        tests += r.tests ?? 0;
        cursor = r.nextCursor;
      } while (cursor);
      const left = tests ? ` ${tests} test ${tests === 1 ? "payment" : "payments"} left out.` : "";
      setImporting(total === null ? "Imported" : `Imported ${total} payments${left}`);
      onChange();
    } catch (err) {
      setImportError(err);
      setImporting(null);
    }
  };

  return (
    <div className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 font-medium">
            {i.name}
            {i.test_mode && <Badge>Test account</Badge>}
            {!i.enabled ? <Badge>Paused</Badge> : i.missing.length ? <Badge color="amber">Add {i.missing.join(", ").toLowerCase()}</Badge> : i.last_error ? <Badge color="red">Error</Badge> : i.last_event_at ? <Badge color="green">Receiving events</Badge> : <Badge color="amber">Waiting for first event</Badge>}
          </div>
          <div className="mt-0.5 text-xs text-zinc-500">
            {provider?.name ?? i.provider} · {i.last_event_at ? `last event ${timeAgo(i.last_event_at)}` : "no events yet"}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" onClick={() => setShowSetup(true)}>
            Setup
          </Button>
          {provider?.supportsImport && (
            <Button size="sm" onClick={runImport} loading={!!importing && importing.startsWith("Importing")}>
              <Download className="h-3.5 w-3.5" /> Import history
            </Button>
          )}
          <Button size="sm" onClick={onEdit}>
            Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              await api(`/api/sites/${site.id}/integrations/${i.id}`, { method: "PATCH", body: { enabled: !i.enabled } });
              onChange();
            }}
          >
            {i.enabled ? "Pause" : "Resume"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              if (!confirm(`Disconnect ${i.name}? Recorded payments are kept.`)) return;
              await api(`/api/sites/${site.id}/integrations/${i.id}`, { method: "DELETE" });
              onChange();
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <code className="code flex-1 truncate">{i.webhook_url}</code>
        <CopyButton text={i.webhook_url} label="Copy webhook URL" />
      </div>
      {i.last_error && (
        <div className="mt-2 flex items-start gap-1.5 text-xs text-red-600">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {i.last_error}
        </div>
      )}
      <LastTest test={i.last_test} provider={i.provider} counted={!!site.settings.countTestPayments} />
      {importing && <div className="mt-2 text-xs text-zinc-500">{importing}</div>}
      <ErrorBox error={importError} />
      {showSetup && <SetupInstructions integration={i} provider={provider} onClose={() => setShowSetup(false)} />}
    </div>
  );
}

export function ConnectModal({ site, providers, integration, initial = "", onClose, onCreated }: { site: Site; providers: ProviderInfo[]; integration?: Integration; initial?: string; onClose: () => void; onCreated: (i: Integration) => void }) {
  const [providerId, setProviderId] = useState(integration?.provider ?? initial);
  const provider = providers.find((p) => p.id === providerId);
  const [config, setConfig] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(integration?.config ?? {}).map(([k, v]) => [k, v ?? ""])));
  const [testMode, setTestMode] = useState(!!integration?.test_mode);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = integration
        ? await api<{ integration: Integration }>(`/api/sites/${site.id}/integrations/${integration.id}`, { method: "PATCH", body: { config, test_mode: testMode } })
        : await api<{ integration: Integration }>(`/api/sites/${site.id}/integrations`, { body: { provider: providerId, config, test_mode: testMode } });
      onCreated(r.integration);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={integration ? `Edit ${integration.name}` : "Connect a payment provider"} wide={!provider}>
      {!provider ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {providers.map((p) => (
            <button key={p.id} onClick={() => setProviderId(p.id)} className="rounded-xl border border-zinc-200 p-4 text-left transition hover:border-ink dark:border-zinc-800">
              <div className="flex items-center gap-2 font-medium">
                <img src={url(`/api/favicon/${new URL(p.website).hostname}`)} alt="" className="h-4 w-4 rounded-sm" />
                {p.name}
              </div>
              <p className="mt-1 line-clamp-3 text-xs text-zinc-500">{p.description}</p>
            </button>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{provider.description}</p>
          {provider.fields.map((f) => (
            <Field
              key={f.key}
              label={f.label + (f.required ? "" : /optional/i.test(f.label) ? "" : " (optional)")}
              help={
                <>
                  {f.help}
                  {f.secret && f.required && !integration && f.key !== "token" && <span className="block text-amber-600">You can leave this empty for now and add it after registering the webhook URL.</span>}
                  {f.key === "token" && !integration && <span className="block">Leave empty to generate one automatically. It is part of in the webhook URL.</span>}
                </>
              }
            >
              {f.type === "select" ? (
                <select
                  className="input"
                  value={config[f.key] ?? ""}
                  onChange={(e) => {
                    setConfig({ ...config, [f.key]: e.target.value });
                    if (f.key === "environment") setTestMode(e.target.value === "test" || e.target.value === "sandbox");
                  }}
                >
                  <option value="">Choose</option>
                  {f.options?.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : f.type === "textarea" ? (
                <textarea autoComplete="off" spellCheck={false} className="input min-h-[80px] font-mono text-xs" value={config[f.key] ?? ""} placeholder={f.placeholder} onChange={(e) => setConfig({ ...config, [f.key]: e.target.value })} />
              ) : (
                <input className="input font-mono text-xs" type={f.type === "password" ? "password" : "text"} autoComplete="off" value={config[f.key] ?? ""} placeholder={f.placeholder} onChange={(e) => setConfig({ ...config, [f.key]: e.target.value })} />
              )}
            </Field>
          ))}
          {(!provider.marksTests || testMode) && <TestAccount provider={provider.name} checked={testMode} onChange={setTestMode} />}
          <ErrorBox error={error} />
          <div className="flex justify-between gap-2">
            {!integration ? (
              <Button
                variant="ghost"
                onClick={() => {
                  setProviderId("");
                  setTestMode(false);
                }}
              >
                ← All providers
              </Button>
            ) : (
              <span />
            )}
            <Button variant="money" loading={busy} onClick={submit}>
              {integration ? "Save" : `Connect ${provider.name}`}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function SetupInstructions({ integration, provider, onClose }: { integration: Integration; provider?: ProviderInfo; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title={`Finish setting up ${integration.name}`} wide>
      <ol className="space-y-5 text-sm">
        <li>
          <div className="mb-1.5 font-medium">1. Add this webhook endpoint in your {provider?.name ?? "provider"} dashboard</div>
          <div className="flex items-center gap-2">
            <code className="code flex-1 truncate">{integration.webhook_url}</code>
            <CopyButton text={integration.webhook_url} />
          </div>
        </li>
        {provider && provider.events.length > 0 && (
          <li>
            <div className="mb-1.5 font-medium">2. Subscribe to these events</div>
            <div className="flex flex-wrap gap-1.5">
              {provider.events.map((e) => (
                <code key={e} className="code">
                  {e}
                </code>
              ))}
            </div>
          </li>
        )}
        <li>
          <div className="mb-1.5 font-medium">3. Pass the visitor id at checkout</div>
          <p className="mb-2 text-zinc-600 dark:text-zinc-400">
            Read the <code className="code">essy_visitor_id</code> cookie on your server (or <code className="code">window.essy.visitorId()</code> in the browser) and attach it to the checkout
            {provider?.metadataHint ? (
              <>
                {" "}
                as <code className="code">{provider.metadataHint}</code>
              </>
            ) : null}
            . Payment links and checkout success pages are detected automatically by the tracker for Stripe, Lemon Squeezy, Polar, Dodo, Creem and Gumroad.
          </p>
          <a className="text-ink underline" href={`https://github.com/arnabbagxd/essy/blob/main/docs/revenue/${integration.provider}.md`} target="_blank" rel="noreferrer">
            Read the {provider?.name ?? integration.provider} guide →
          </a>
        </li>
      </ol>
      <div className="mt-6 flex justify-end">
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      </div>
    </Modal>
  );
}
