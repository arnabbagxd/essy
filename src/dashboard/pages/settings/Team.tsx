import { AlertTriangle, RotateCcw, Trash2, Users, XCircle } from "lucide-react";
import { useState } from "react";
import { Badge, Button, CopyButton, cx, ErrorBox, Field, Section, Toggle } from "../../components/ui";
import { api, useApi } from "../../lib/api";
import { useAuth, useSite } from "../../lib/context";
import { dateTime } from "../../lib/format";
import type { Row, Site } from "../../lib/types";

export function TeamSettings({ site }: { site: Site }) {
  const { user, instance } = useAuth();
  // With proxy sign-in, people join and leave in the proxy: no invitations, and everyone it signed in is listed.
  const proxy = instance?.proxyAuth;
  const { role, canSeeRevenue, reloadSite, reloadMeta } = useSite();
  const { data, reload } = useApi<{ members: Row[]; invites: Row[]; revenue_notice: boolean }>(`/api/sites/${site.id}/members`);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("viewer");
  const [inviteRevenue, setInviteRevenue] = useState(false);
  const [created, setCreated] = useState<{ url: string; email: string; emailed: boolean; emailError?: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const update = async (m: Row, body: { role?: string; can_see_revenue?: boolean }) => {
    try {
      await api(`/api/sites/${site.id}/members/${m.id}`, { method: "PATCH", body });
    } catch (err) {
      alert((err as Error).message);
    }
    reload();
    // Turning your own "Can see revenue" on or off changes what this dashboard shows.
    if (m.id === user?.id) {
      reloadSite();
      reloadMeta();
    }
  };
  // A plain "#members" link would resolve against the page's <base href> and leave this page.
  const toMembers = (e: { preventDefault(): void }) => {
    e.preventDefault();
    document.getElementById("members")?.scrollIntoView({ behavior: "smooth" });
  };
  return (
    <>
      {data?.revenue_notice && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm dark:border-amber-900 dark:bg-amber-500/10">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div className="flex-1">
            <div className="font-medium text-amber-900 dark:text-amber-200">Revenue is now hidden from team members until you allow it</div>
            <p className="mt-0.5 text-amber-800/90 dark:text-amber-300/90">
              Since this update, only owners see revenue by default. Turn on <a href="#members" onClick={toMembers} className="font-medium underline">“Can see revenue”</a> for the members who
              should keep seeing it. Payment alerts and digests keep sending where they point, so check them under Alerts. “Hide revenue” now
              only applies to public share links.
            </p>
          </div>
          <button
            className="text-xs font-medium text-amber-800 hover:underline dark:text-amber-300"
            onClick={async () => {
              await api(`/api/sites/${site.id}/revenue-notice`, { method: "DELETE" });
              reload();
            }}
          >
            Dismiss
          </button>
        </div>
      )}
      <Section
        title="Members"
        description="Owners can do everything. People who can edit change settings. People who can view only look. Money, payments and customers stay hidden unless you turn on “Can see revenue”; owners always see them."
      >
        <div id="members" className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {data?.members.map((m) => (
            <div key={String(m.id)} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{m.name || m.email}</div>
                <div className="text-xs text-zinc-500">{m.email}</div>
              </div>
              {m.locked && <Badge color="brand">Admin in sign-in</Badge>}
              <Toggle
                checked={!!m.can_see_revenue}
                disabled={m.role === "owner" || !canSeeRevenue || m.locked}
                title={m.role === "owner" ? "Owners always see revenue" : !canSeeRevenue ? "Only members who can see revenue can change who sees it" : undefined}
                onChange={(v) => update(m, { can_see_revenue: v })}
                label={<span className="text-xs font-normal text-zinc-600 dark:text-zinc-400">Can see revenue</span>}
              />
              <select
                className="input !w-auto !py-1 text-xs"
                value={m.role}
                disabled={m.id === user?.id || m.locked}
                title={m.locked ? "An owner or admin in your organization's sign-in owns every website. Change their role there." : undefined}
                onChange={(e) => update(m, { role: e.target.value })}
              >
                <option value="owner" disabled={role !== "owner"}>
                  Owner
                </option>
                <option value="admin">Can edit</option>
                <option value="viewer">Can view</option>
              </select>
              {proxy ? (
                // Everyone the proxy signed in sees every website as a viewer. "Reset" removes what was set here.
                m.override && !m.locked ? (
                  <button
                    className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                    title="Reset to the default: viewer"
                    onClick={async () => {
                      if (!confirm(`Reset ${m.email} to the default role on this website?`)) return;
                      try {
                        await api(`/api/sites/${site.id}/members/${m.id}`, { method: "DELETE" });
                        reload();
                        if (m.id === user?.id) {
                          reloadSite();
                          reloadMeta();
                        }
                      } catch (err) {
                        alert((err as Error).message);
                      }
                    }}
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                ) : (
                  <span className="w-4" />
                )
              ) : (
                <button
                  className="text-zinc-400 hover:text-red-500"
                  title={m.id === user?.id ? "Leave website" : "Remove member"}
                  onClick={async () => {
                    if (!confirm(m.id === user?.id ? "Leave this website?" : `Remove ${m.email}?`)) return;
                    try {
                      await api(`/api/sites/${site.id}/members/${m.id}`, { method: "DELETE" });
                      reload();
                    } catch (err) {
                      alert((err as Error).message);
                    }
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      </Section>
      {proxy ? (
        <Section title="Add or remove people">
          <p className="text-sm text-zinc-500">
            People join and leave through your organization's sign-in page. Everyone who signs in sees every website as a viewer, unless you change their
            role or revenue here.
          </p>
          {proxy.accountUrl && (
            <a href={proxy.accountUrl} className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-ink underline">
              <Users className="h-4 w-4" /> Account and workspaces
            </a>
          )}
        </Section>
      ) : (
        <Section
          title="Invite someone"
          description={
            instance?.emailEnabled
              ? "We'll email them a link. It only works for the address you enter, and you can also copy it and send it yourself."
              : "Email isn't configured on this instance: copy the link and send it to them. It only works for the address you enter."
          }
        >
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              setCreated(null);
              try {
                const r = await api<{ url: string; email: string; emailed: boolean; emailError?: string }>(`/api/sites/${site.id}/invites`, {
                  body: { email, role: inviteRole, can_see_revenue: inviteRevenue },
                });
                setCreated(r);
                setEmail("");
                setInviteRevenue(false);
                reload();
              } catch (err) {
                setError(err);
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="min-w-[220px] flex-1">
              <Field label="Email">
                <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teammate@example.com" />
              </Field>
            </div>
            <Field label="Role">
              <select className="input" value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
                <option value="viewer">Can view</option>
                <option value="admin">Can edit</option>
              </select>
            </Field>
            {canSeeRevenue && (
              <label className="flex h-[38px] cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" checked={inviteRevenue} onChange={(e) => setInviteRevenue(e.target.checked)} />
                Can see revenue
              </label>
            )}
            <Button variant="primary" type="submit" loading={busy}>
              Create invite
            </Button>
          </form>
          <ErrorBox error={error} />
          {created && (
            <div className="mt-3 space-y-2">
              <p className={cx("text-sm", created.emailError ? "text-amber-700 dark:text-amber-400" : "text-zinc-600 dark:text-zinc-400")}>
                {created.emailed
                  ? `Invitation emailed to ${created.email}. You can also copy the link and send it yourself:`
                  : created.emailError
                    ? `The email to ${created.email} couldn't be sent (${created.emailError}). Copy the link and send it to them yourself:`
                    : `Copy the link and send it to ${created.email}. It only works for that address:`}
              </p>
              <div className="flex items-center gap-2 rounded-lg bg-zinc-50 p-2 dark:bg-zinc-800/50">
                <code className="code flex-1 truncate">{created.url}</code>
                <CopyButton text={created.url} />
              </div>
            </div>
          )}
          {!!data?.invites.length && (
            <div className="mt-4">
              <div className="mb-1 text-xs font-medium text-zinc-500">Pending invitations</div>
              {data.invites.map((i) => (
                <div key={String(i.id)} className="flex items-center gap-2 py-1 text-sm">
                  <span className="flex-1">
                    {i.email || "Invite link"} · {i.role === "admin" ? "can edit" : i.role === "viewer" ? "can view" : i.role}
                    {i.can_see_revenue ? " · can see revenue" : ""}
                  </span>
                  <span className="text-xs text-zinc-400">expires {dateTime(Number(i.expires_at))}</span>
                  <button
                    className="text-zinc-400 hover:text-red-500"
                    onClick={async () => {
                      await api(`/api/sites/${site.id}/invites/${i.id}`, { method: "DELETE" });
                      reload();
                    }}
                  >
                    <XCircle className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Section>
      )}
    </>
  );
}
