import { Download } from "lucide-react";
import { useState } from "react";
import { useLocation } from "wouter";
import { ImportHistory } from "../../components/ImportHistory";
import { Section } from "../../components/ui";
import { api } from "../../lib/api";
import { url } from "../../lib/base";
import { canEdit, useSite } from "../../lib/context";
import type { Site } from "../../lib/types";
import { ConfirmByName, PageHead } from "./shared";

const LABELS: Record<string, string> = { sessions: "Visits", events: "Page views and goals", payments: "Payments", costs: "Costs", visitors: "Visitors" };

export function DataSettings({ site }: { site: Site }) {
  const { role, canSeeRevenue, reloadMeta } = useSite();
  const [, navigate] = useLocation();
  const [done, setDone] = useState(false);
  return (
    <>
      <PageHead title="Your data">It belongs to you. Take it with you, bring old numbers in, or delete it.</PageHead>
      {canEdit(role) && (
        <Section title="Download" description="Each file opens in Excel or Google Sheets.">
          <div className="flex flex-wrap gap-2">
            {["sessions", "events", ...(canSeeRevenue ? ["payments", "costs"] : []), "visitors"].map((k) => (
              <a key={k} href={url(`/api/sites/${site.id}/export/${k}`)} download className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm hover:bg-raised">
                <Download className="h-4 w-4" /> {LABELS[k]}
              </a>
            ))}
          </div>
        </Section>
      )}
      {canEdit(role) && <ImportHistory />}
      <Section title="Full backup">
        <p className="text-sm text-muted">
          Essy can't make a full backup from this page yet. Whoever runs your server can copy the database. The files above leave out your settings.{" "}
          <a className="text-ink underline" href="https://github.com/arnabbagxd/essy/blob/main/docs/self-hosting/upgrading.md" target="_blank" rel="noreferrer">
            How to back up
          </a>
        </p>
      </Section>
      {role === "owner" && (
        <Section title="Delete">
          <div className="divide-y divide-line">
            <ConfirmByName
              name={site.domain}
              action="Delete all numbers"
              help="Every visit, goal and payment of this website. Its settings and connections stay."
              onConfirm={async () => {
                setDone(false);
                await api(`/api/sites/${site.id}/reset`, { body: {} });
                setDone(true);
                reloadMeta();
              }}
            />
            <ConfirmByName
              name={site.domain}
              action="Delete this website"
              help="The website in Essy, with all its numbers, settings and connections. Your real website isn't touched."
              onConfirm={async () => {
                await api(`/api/sites/${site.id}`, { method: "DELETE" });
                navigate("~/");
              }}
            />
          </div>
          {done && (
            <p role="status" className="mt-3 text-sm text-money">
              All numbers of {site.domain} were deleted.
            </p>
          )}
        </Section>
      )}
    </>
  );
}
