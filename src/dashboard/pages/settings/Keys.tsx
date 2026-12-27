import { KeyRound, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, CopyButton, ErrorBox } from "../../components/ui";
import { api, useApi } from "../../lib/api";
import { timeAgo } from "../../lib/format";
import type { Row } from "../../lib/types";

export function KeysList({
  listPath,
  createPath,
  deletePath,
  label,
  version = 0,
}: {
  listPath: string;
  createPath: string;
  deletePath: (id: string) => string;
  label: string;
  /** Another number reloads the list and leaves a key that was just created on screen. */
  version?: number;
}) {
  const { data, reload } = useApi<{ keys?: Row[]; tokens?: Row[] }>(listPath);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const keys = data?.keys ?? data?.tokens ?? [];
  useEffect(() => {
    if (version) reload();
  }, [version, reload]);
  return (
    <div>
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          try {
            const r = await api<{ key: string }>(createPath, { body: { name: name || label } });
            setCreated(r.key);
            setName("");
            reload();
          } catch (err) {
            setError(err);
          }
        }}
      >
        <input className="input" aria-label={`${label} name`} placeholder={`${label} name, e.g. "Backend"`} value={name} onChange={(e) => setName(e.target.value)} />
        <Button variant="primary" type="submit">
          <KeyRound className="h-4 w-4" /> Create
        </Button>
      </form>
      {error ? (
        <div className="mt-3">
          <ErrorBox error={error} />
        </div>
      ) : null}
      {created && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-500/10">
          <div className="mb-1.5 text-xs font-medium text-amber-800 dark:text-amber-300">Copy it now. It won't be shown again.</div>
          <div className="flex items-center gap-2">
            <code className="code flex-1 truncate">{created}</code>
            <CopyButton text={created} />
          </div>
        </div>
      )}
      <div className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-800">
        {keys.map((k) => (
          <div key={String(k.id)} className="flex items-center gap-3 py-2 text-sm">
            <KeyRound className="h-4 w-4 text-zinc-400" />
            <span className="flex-1">
              {k.name} <code className="code ml-1">{k.prefix}…</code>
            </span>
            <span className="text-xs text-zinc-400">{k.last_used_at ? `used ${timeAgo(Number(k.last_used_at))}` : "never used"}</span>
            <button
              aria-label={`Delete ${k.name}`}
              className="text-zinc-400 hover:text-red-500"
              onClick={async () => {
                if (!confirm(`Revoke "${k.name}"?`)) return;
                setError(null);
                try {
                  await api(deletePath(String(k.id)), { method: "DELETE" });
                  reload();
                } catch (err) {
                  setError(err);
                }
              }}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
