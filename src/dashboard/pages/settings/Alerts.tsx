import { Bell, CheckCircle2, Clock, Plus, Trash2, XCircle } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button, cx, Empty, ErrorBox, Field, Modal, Section, Toggle } from "../../components/ui";
import { api, useApi } from "../../lib/api";
import { useSite } from "../../lib/context";
import { timeAgo } from "../../lib/format";
import type { Row, Site } from "../../lib/types";

const ALERT_TYPE_LABELS: Record<string, string> = {
  payment: "New sale / refund",
  goal: "Goal completed",
  traffic_spike: "Traffic spike",
  digest: "Daily / weekly digest",
  health: "New problem (Site Health)",
};
const CHANNEL_LABELS: Record<string, string> = { slack: "Slack", discord: "Discord", telegram: "Telegram", email: "Email", webhook: "Webhook" };
/** Alerts that send revenue, which only members with "Can see revenue" can set up or change. */
const REVENUE_ALERT_TYPES = ["payment", "digest"];

export function AlertSettings({ site }: { site: Site }) {
  const { canSeeRevenue } = useSite();
  const { data, reload } = useApi<{ alerts: Row[]; history: Row[]; emailEnabled: boolean }>(`/api/sites/${site.id}/alerts`);
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ id: string; ok: boolean; message?: string } | null>(null);
  return (
    <>
      <Section
        title="Alerts"
        description="Get notified about sales (with source, country and journey), goals, traffic spikes, new problems and daily digests."
        actions={
          <Button variant="primary" onClick={() => setEditing("new")}>
            <Plus className="h-4 w-4" /> New alert
          </Button>
        }
      >
        {!data?.alerts.length ? (
          <Empty title="No alerts yet" icon={<Bell className="h-6 w-6" />}>
            Get a ping on Slack, Discord, Telegram or email every time you make a sale.
          </Empty>
        ) : (
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {data.alerts.map((a) => (
              <div key={String(a.id)} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">
                    {ALERT_TYPE_LABELS[a.type]} {a.type === "goal" && <code className="code">{a.config.goal}</code>} → {CHANNEL_LABELS[a.channel]}
                  </div>
                  <div className="text-xs text-zinc-500">
                    {a.enabled ? "Active" : "Paused"} · {a.last_triggered_at ? `last sent ${timeAgo(Number(a.last_triggered_at))}` : "never sent"}
                  </div>
                  {!canSeeRevenue && REVENUE_ALERT_TYPES.includes(String(a.type)) && (
                    <div className="mt-0.5 text-xs text-zinc-500">Only members who can see revenue can change this alert.</div>
                  )}
                  {testResult && testResult.id === a.id && (
                    <div className={cx("mt-1 flex items-center gap-1 text-xs", testResult.ok ? "text-money-600" : "text-red-600")}>
                      {testResult.ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />} {testResult.ok ? "Test sent" : testResult.message}
                    </div>
                  )}
                </div>
                {(canSeeRevenue || !REVENUE_ALERT_TYPES.includes(String(a.type))) && (
                  <>
                    <Button
                      size="sm"
                      loading={testing === a.id}
                      onClick={async () => {
                        setTesting(String(a.id));
                        try {
                          await api(`/api/sites/${site.id}/alerts/${a.id}/test`, { body: {} });
                          setTestResult({ id: String(a.id), ok: true });
                        } catch (err) {
                          setTestResult({ id: String(a.id), ok: false, message: (err as Error).message });
                        } finally {
                          setTesting(null);
                          reload();
                        }
                      }}
                    >
                      Send test
                    </Button>
                    <Button size="sm" onClick={() => setEditing(a)}>
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        await api(`/api/sites/${site.id}/alerts/${a.id}`, { method: "PATCH", body: { enabled: !a.enabled } });
                        reload();
                      }}
                    >
                      {a.enabled ? "Pause" : "Resume"}
                    </Button>
                  </>
                )}
                <button
                  aria-label="Delete this alert"
                  className="text-zinc-400 hover:text-red-500"
                  onClick={async () => {
                    if (!confirm("Delete this alert?")) return;
                    await api(`/api/sites/${site.id}/alerts/${a.id}`, { method: "DELETE" });
                    reload();
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </Section>
      {!!data?.history.length && (
        <Section title="Recent deliveries">
          <div className="space-y-1 text-sm">
            {data.history.map((h) => (
              <div key={String(h.id)} className="flex items-center gap-2">
                {h.status === "sent" ? (
                  <CheckCircle2 className="h-4 w-4 text-money-500" />
                ) : String(h.status).startsWith("pending") ? (
                  <Clock className="h-4 w-4 text-zinc-400" />
                ) : (
                  <XCircle className="h-4 w-4 text-red-500" />
                )}
                <span className="flex-1 truncate">{h.message}</span>
                <span className="text-xs text-zinc-400">{timeAgo(Number(h.ts))}</span>
              </div>
            ))}
          </div>
        </Section>
      )}
      {editing && <AlertEditor site={site} alert={editing === "new" ? null : editing} emailEnabled={!!data?.emailEnabled} onClose={() => setEditing(null)} onSaved={reload} />}
    </>
  );
}

function AlertEditor({ site, alert, emailEnabled, onClose, onSaved }: { site: Site; alert: Row | null; emailEnabled: boolean; onClose: () => void; onSaved: () => void }) {
  const { meta, canSeeRevenue } = useSite();
  const types = Object.entries(ALERT_TYPE_LABELS).filter(([k]) => canSeeRevenue || !REVENUE_ALERT_TYPES.includes(k));
  const [type, setType] = useState<string>(alert?.type ?? types[0][0]);
  const [channel, setChannel] = useState<string>(alert?.channel ?? "slack");
  const [config, setConfig] = useState<Record<string, unknown>>(alert?.config ?? { includeRefunds: true, frequency: "daily", hour: 8, multiplier: 4, minVisitors: 20 });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: unknown) => setConfig({ ...config, [k]: v });
  useEffect(() => setError(null), [type, channel]);

  const channelFields: Record<string, ReactNode> = {
    slack: (
      <Field label="Slack incoming webhook URL" help="Slack → Apps → Incoming Webhooks → Add to channel.">
        <input className="input font-mono text-xs" type="password" autoComplete="off" value={String(config.url ?? "")} onChange={(e) => set("url", e.target.value)} placeholder="https://hooks.slack.com/services/..." />
      </Field>
    ),
    discord: (
      <Field label="Discord webhook URL" help="Channel settings → Integrations → Webhooks → New webhook → Copy URL.">
        <input className="input font-mono text-xs" type="password" autoComplete="off" value={String(config.url ?? "")} onChange={(e) => set("url", e.target.value)} placeholder="https://discord.com/api/webhooks/..." />
      </Field>
    ),
    telegram: (
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Bot token" help="Create a bot with @BotFather.">
          <input className="input font-mono text-xs" type="password" autoComplete="off" value={String(config.botToken ?? "")} onChange={(e) => set("botToken", e.target.value)} placeholder="123456:ABC..." />
        </Field>
        <Field label="Chat id" help="Message your bot, then open api.telegram.org/bot<token>/getUpdates to find it.">
          <input className="input font-mono text-xs" value={String(config.chatId ?? "")} onChange={(e) => set("chatId", e.target.value)} placeholder="123456789" />
        </Field>
      </div>
    ),
    email: (
      <Field
        label="Recipients"
        help={
          emailEnabled
            ? "Comma-separated. Members without “Can see revenue” get no payment alerts, and digests without revenue."
            : "Email isn't configured on this instance (set RESEND_API_KEY, or SMTP_HOST and ESSY_EMAIL_FROM)."
        }
      >
        <input className="input" value={String(config.email ?? "")} onChange={(e) => set("email", e.target.value)} placeholder="you@example.com" />
      </Field>
    ),
    webhook: (
      <Field label="Webhook URL" help="We'll POST a JSON payload with the event and its data.">
        <input className="input font-mono text-xs" type="password" autoComplete="off" value={String(config.url ?? "")} onChange={(e) => set("url", e.target.value)} placeholder="https://example.com/hooks/essy" />
      </Field>
    ),
  };

  return (
    <Modal open onClose={onClose} title={alert ? "Edit alert" : "New alert"}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="When">
            <select className="input" value={type} onChange={(e) => setType(e.target.value)} disabled={!!alert}>
              {types.map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Send to">
            <select className="input" value={channel} onChange={(e) => setChannel(e.target.value)}>
              {Object.entries(CHANNEL_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {type === "payment" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={`Minimum amount (${site.currency})`}>
              <input className="input" type="number" min={0} value={Number(config.minAmount ?? 0)} onChange={(e) => set("minAmount", Number(e.target.value))} />
            </Field>
            <div className="pt-6">
              <Toggle checked={config.includeRefunds !== false} onChange={(v) => set("includeRefunds", v)} label="Include refunds" />
            </div>
          </div>
        )}
        {type === "goal" && (
          <Field label="Goal">
            <input className="input" list="alert-goals" value={String(config.goal ?? "")} onChange={(e) => set("goal", e.target.value)} placeholder="signup" />
            <datalist id="alert-goals">
              {meta?.goals.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
          </Field>
        )}
        {type === "traffic_spike" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Multiplier" help="Alert when a source sends this many times its usual hourly traffic.">
              <input className="input" type="number" min={2} value={Number(config.multiplier ?? 4)} onChange={(e) => set("multiplier", Number(e.target.value))} />
            </Field>
            <Field label="Minimum visitors / hour">
              <input className="input" type="number" min={1} value={Number(config.minVisitors ?? 20)} onChange={(e) => set("minVisitors", Number(e.target.value))} />
            </Field>
          </div>
        )}
        {type === "digest" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Frequency">
              <select className="input" value={String(config.frequency ?? "daily")} onChange={(e) => set("frequency", e.target.value)}>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly (Mondays)</option>
              </select>
            </Field>
            <Field label={`Hour (${site.timezone})`}>
              <select className="input" value={Number(config.hour ?? 8)} onChange={(e) => set("hour", Number(e.target.value))}>
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, "0")}:00
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
        {channelFields[channel]}
        <ErrorBox error={error} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                if (alert) await api(`/api/sites/${site.id}/alerts/${alert.id}`, { method: "PATCH", body: { type, channel, config } });
                else await api(`/api/sites/${site.id}/alerts`, { body: { type, channel, config } });
                onSaved();
                onClose();
              } catch (err) {
                setError(err);
              } finally {
                setBusy(false);
              }
            }}
          >
            Save alert
          </Button>
        </div>
      </div>
    </Modal>
  );
}
