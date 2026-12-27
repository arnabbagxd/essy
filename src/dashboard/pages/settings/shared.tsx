import { useState, type ReactNode } from "react";
import { Button, cx, ErrorBox } from "../../components/ui";
import { api } from "../../lib/api";
import { useSite } from "../../lib/context";
import type { Site, SiteSettings } from "../../lib/types";

export function useSave(site: Site) {
  const { reloadSite, reloadMeta } = useSite();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const save = async (body: Partial<Site> | { settings: Partial<SiteSettings> }) => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await api(`/api/sites/${site.id}`, { method: "PATCH", body });
      reloadSite();
      reloadMeta();
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      return true;
    } catch (err) {
      setError(err);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, saved, save };
}

export function SaveRow({ busy, saved, error, onSave }: { busy: boolean; saved: boolean; error: unknown; onSave: () => void }) {
  return (
    <div className="mt-5 flex items-center gap-3">
      <Button variant="primary" loading={busy} onClick={onSave}>
        Save changes
      </Button>
      {saved && <span className="text-sm text-money-600">Saved</span>}
      <div className="flex-1">
        <ErrorBox error={error} />
      </div>
    </div>
  );
}

/** The title of a settings page. */
export function PageHead({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div>
      <h2 className="text-xl font-semibold">{title}</h2>
      {children && <p className="mt-1 text-sm text-muted">{children}</p>}
    </div>
  );
}

/** A button for something that can't be undone: it only works once the website's address was typed. */
export function ConfirmByName({ name, action, help, onConfirm }: { name: string; action: string; help: ReactNode; onConfirm: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <div className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <div className="text-sm font-medium">{action}</div>
          <p className="mt-0.5 text-[13px] text-muted">{help}</p>
        </div>
        {!open && <Button onClick={() => setOpen(true)}>{action}</Button>}
      </div>
      {open && (
        <form
          className="mt-3 space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (text.trim() !== name) return;
            setBusy(true);
            setError(null);
            try {
              await onConfirm();
              setOpen(false);
              setText("");
            } catch (err) {
              setError(err);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="block text-sm">
            <span className="mb-1.5 block">
              This can't be undone. Type <b>{name}</b> to go on.
            </span>
            <input className="input max-w-sm" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} autoFocus />
          </label>
          <ErrorBox error={error} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="danger" disabled={text.trim() !== name} loading={busy}>
              {action}
            </Button>
            <Button type="button" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

export type Health = "ok" | "help" | "off" | "wait";

export function StatusPill({ state, label }: { state: Health; label?: string }) {
  if (state === "off") return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-xs whitespace-nowrap">
      <span className={cx("h-1.5 w-1.5 rounded-full", state === "ok" ? "bg-action" : state === "help" ? "bg-warn-dot" : "bg-muted")} />
      {label ?? (state === "ok" ? "Connected" : state === "help" ? "Needs help" : "Waiting")}
    </span>
  );
}

export const put = <T,>(path: string, body: unknown) => api<T>(path, { method: "PUT", body });
