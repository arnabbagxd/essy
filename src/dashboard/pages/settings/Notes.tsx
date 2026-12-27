import { Trash2 } from "lucide-react";
import { Section } from "../../components/ui";
import { api, useApi } from "../../lib/api";
import { dateTime } from "../../lib/format";
import type { Row, Site } from "../../lib/types";

export function NotesSection({ site }: { site: Site }) {
  const { data, reload } = useApi<{ notes: Row[] }>(`/api/sites/${site.id}/notes`);
  return (
    <Section title="Chart notes" description="Annotations shown on the main chart. Add them from the dashboard with the “Note” button.">
      {!data?.notes.length ? (
        <p className="text-sm text-zinc-500">No notes yet.</p>
      ) : (
        <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {data.notes.map((n) => (
            <div key={String(n.id)} className="flex items-center gap-3 py-2 text-sm">
              <span className="w-28 shrink-0 text-zinc-500">{dateTime(Number(n.ts), site.timezone)}</span>
              <span className="flex-1">{n.text}</span>
              <button
                className="text-zinc-400 hover:text-red-500"
                onClick={async () => {
                  await api(`/api/sites/${site.id}/notes/${n.id}`, { method: "DELETE" });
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
  );
}
