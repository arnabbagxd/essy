import { useState } from "react";
import { api, useApi } from "../lib/api";
import { dateTime, timeAgo } from "../lib/format";
import { Button, CopyButton, ErrorBox, Section } from "./ui";

/** Assistants (ChatGPT, Claude...) the person connected by signing in: src/server/routes/assistants.ts. */
interface ConnectedAssistant {
  id: string;
  name: string;
  /** The site it answers to. Empty for an app on someone's computer. */
  host: string;
  connected_at: number;
  last_used_at: number | null;
  ended_at: number | null;
  /** The app itself, or Essy because the connection's sign-in was used twice. */
  ended_by: "app" | "essy" | null;
  sites: { id: string; name: string; revenue: boolean; /** It may save drafts of fixes there. */ suggest: boolean }[];
}

interface Access {
  /** The address of the MCP server, to paste into an assistant. */
  address: string;
  /** Whether that address can sign assistants in: it needs https. */
  secure: boolean;
  assistants: ConnectedAssistant[];
  /** How many API keys and account tokens the person has. */
  keys: number;
}

const useAccess = () => useApi<Access>("/api/assistants");

function AssistantRow({ assistant, onChange }: { assistant: ConnectedAssistant; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const { name, host, sites, ended_at, ended_by } = assistant;
  const remove = async () => {
    if (!ended_at && !confirm(`Disconnect ${name}? It stops working at once.`)) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/api/assistants/${assistant.id}`, { method: "DELETE" });
      onChange();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-2 py-3 text-sm">
      <div className="min-w-0 flex-1 basis-56">
        <div className="font-medium break-words">{name}</div>
        <div className="text-xs break-all text-muted">{host || "An app on your computer"}</div>
        {ended_at ? (
          <p className="mt-1 text-amber-700 dark:text-amber-400">
            {ended_by === "app"
              ? `The app disconnected itself on ${dateTime(ended_at)}. If you didn't do that in the app, someone may have copied its sign-in.`
              : `Essy disconnected it on ${dateTime(ended_at)}, because its sign-in was used twice. Someone may have copied it, or the app made a mistake.`}{" "}
            If you still use it, connect it again.
          </p>
        ) : (
          <>
            <div className="mt-1 break-words text-muted">
              {sites.length ? sites.map((site) => (site.revenue ? site.name : `${site.name} (without revenue)`)).join(", ") : "No websites: you no longer have access to the ones you picked"}
            </div>
            {sites.some((site) => site.suggest) && <div className="mt-0.5 text-xs break-words text-muted">Can save drafts of fixes for {sites.filter((site) => site.suggest).map((site) => site.name).join(", ")}</div>}
            <div className="mt-0.5 text-xs text-muted">
              Connected {timeAgo(assistant.connected_at)} · {assistant.last_used_at ? `last used ${timeAgo(assistant.last_used_at)}` : "never used"}
            </div>
          </>
        )}
        <ErrorBox error={error} />
      </div>
      <Button size="sm" loading={busy} onClick={remove}>
        {ended_at ? "Got it" : "Disconnect"}
      </Button>
    </div>
  );
}

/** The address to paste, and the person's connected assistants. In Account, and in each website's API & MCP settings. */
export function AssistantsSection() {
  const { data, error, reload } = useAccess();
  return (
    <Section
      title="Assistants"
      description="Let ChatGPT, Claude and other assistants see what to fix on your website. You sign in to connect one, and choose the websites it can read. If you allow it, it can save drafts of fixes. It can't publish anything."
    >
      <ErrorBox error={error} />
      {data &&
        (data.secure ? (
          <>
            <p className="mb-2 text-sm text-muted">To connect one, add this address in it as a custom connector (MCP server):</p>
            <div className="flex items-center gap-2">
              <code className="code flex-1 break-all">{data.address}</code>
              <CopyButton text={data.address} />
            </div>
          </>
        ) : (
          <p className="text-sm text-muted">
            To connect assistants, open Essy over https. If it already is, set <code className="code">PUBLIC_URL</code> to its https address.
          </p>
        ))}
      {!!data?.assistants.length && (
        <div className="mt-4 divide-y divide-line border-t border-line">
          {data.assistants.map((assistant) => (
            <AssistantRow key={assistant.id} assistant={assistant} onChange={reload} />
          ))}
        </div>
      )}
    </Section>
  );
}

/**
 * What still works after a new password: shown right after the change, since people often change it because they fear
 * that someone got in. Shows nothing when there's nothing left.
 */
export function RemainingAccess() {
  const { data, error } = useAccess();
  if (error) return <ErrorBox error={error} />;
  if (!data?.keys) return null;
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
      <p className="font-medium">
        {data.keys === 1 ? "Your API key or account token still works" : `Your ${data.keys} API keys and account tokens still work`}
      </p>
      <p className="mt-1">
        If someone may have seen {data.keys === 1 ? "it, revoke it" : "them, revoke them"}: account tokens on your Account page, API keys in each website's settings.
      </p>
    </div>
  );
}
