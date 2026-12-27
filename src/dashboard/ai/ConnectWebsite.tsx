import { Check, Copy, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button, Card, ErrorBox, Favicon, Loading } from "../components/ui";
import { useApi } from "../lib/api";
import { canEdit, useSite } from "../lib/context";
import { PublisherForm } from "../pages/settings/Publisher";
import { type FixesResponse, Heading, LinkButton, useBase } from "./shared";

type Kind = "wordpress" | "github";

/** Where approved changes go. Settings, Connections has the same form. */
export function ConnectWebsite() {
  const { role, site } = useSite();
  const fixes = useApi<FixesResponse>(`${useBase()}/fixes`);
  const [open, setOpen] = useState<Kind | null>(null);
  const editor = canEdit(role);
  const now = fixes.data?.publisher ?? null;
  const connect = (kind: Kind) => (
    <Button aria-expanded={open === kind} variant={now || open === kind ? "secondary" : "money"} onClick={() => setOpen(open === kind ? null : kind)}>
      {open === kind ? "Close" : now?.type === kind ? "Edit" : "Connect"}
    </Button>
  );
  const form = (kind: Kind) =>
    open === kind &&
    site && (
      <div className="mt-4 rounded-xl bg-raised p-4">
        <PublisherForm site={site} type={kind} current={now} onChange={fixes.reload} />
      </div>
    );

  if (!fixes.data && !fixes.error) return <Loading />;
  return (
    <div className="space-y-4">
      <Heading crumbs={[{ label: "Fixes", to: "/fixes" }, { label: "Connect your website" }]} title="Where is your website built?" sub="You do this once. Essy then publishes the changes you approve." />
      <ErrorBox error={fixes.error} />
      {!editor ? (
        <Card className="p-4 text-sm text-muted">Only an owner or admin of this website can connect it.</Card>
      ) : (
        <div className="grid items-start gap-3 lg:grid-cols-[1.36fr_1fr]">
          <Card className="px-4">
            <Row icon={<Favicon domain="wordpress.org" />} name="WordPress" text={now?.type === "wordpress" ? `Connected to ${now.label}` : "Uses an application password, which you can take away at any time"} action={connect("wordpress")}>
              {form("wordpress")}
            </Row>
            <Row icon={<Favicon domain="github.com" />} name="GitHub" text={now?.type === "github" ? `Connected to ${now.label}` : "Essy opens a pull request, and you merge it"} action={connect("github")}>
              {form("github")}
            </Row>
            <Row icon={<Favicon domain="shopify.com" />} name="Shopify" text="Not ready yet. Copy and paste works today." />
            <Row icon={<Favicon domain="webflow.com" />} name="Webflow" text="Not ready yet. Copy and paste works today." />
            <Row icon={<Copy className="h-4 w-4" strokeWidth={1.75} />} name="Something else" text="Copy the new text and paste it in" action={<LinkButton href="/fixes">Use copy and paste</LinkButton>} />
          </Card>
          <Card className="p-4 text-[13px]">
            <h2 className="mb-3 text-sm">Essy can</h2>
            <List ok items={["Read the page you want to fix", "Show you each change first", "Publish the changes you approve", "Put the old text back"]} />
            <h2 className="mt-5 mb-3 border-t border-line pt-4 text-sm">Essy never</h2>
            <List items={["Changes anything without your approval", "Deletes pages", "Looks at your customers or orders", "Changes your theme, plugins or settings"]} />
          </Card>
        </div>
      )}
    </div>
  );
}

function List({ items, ok }: { items: string[]; ok?: boolean }) {
  return <ul className="space-y-3">{items.map((t) => <li key={t} className="flex gap-3">{ok ? <Check className="h-4 w-4 shrink-0 text-money" /> : <X className="h-4 w-4 shrink-0 text-muted" />}{t}</li>)}</ul>;
}

function Row({ icon, name, text, action, children }: { icon: ReactNode; name: string; text: string; action?: ReactNode; children?: ReactNode }) {
  return (
    <div className="border-b border-line py-4 last:border-0">
      <div className="flex flex-wrap items-center gap-3 sm:flex-nowrap">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-raised">{icon}</span>
        <div className="min-w-0 flex-1"><div className="text-sm">{name}</div><div className="text-[13px] text-muted">{text}</div></div>
        {action}
      </div>
      {children}
    </div>
  );
}
