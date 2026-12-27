import { CodeBlock, Section } from "../../components/ui";
import { useAuth } from "../../lib/context";
import { AdminSection, UsageSection } from "../Account";
import { PageHead } from "./shared";

export function UpdateSettings() {
  const { user, instance, refresh } = useAuth();
  return (
    <>
      <PageHead title="Updates">
        You have Essy {instance?.version}, running on {instance?.platform}.
      </PageHead>
      <Section title="Get the newest version" description="Essy can't update itself from this page. Whoever runs your server does it with one command. Make a backup first.">
        <p className="mb-2 text-sm text-muted">With Docker:</p>
        <CodeBlock code="docker compose pull && docker compose up -d" />
        <p className="mt-4 mb-2 text-sm text-muted">Installed with the set-up wizard:</p>
        <CodeBlock code="npm run update" />
        <p className="mt-4 text-sm">
          <a className="underline" href="https://github.com/arnabbagxd/essy/blob/main/docs/self-hosting/upgrading.md" target="_blank" rel="noreferrer">
            What to know before you update
          </a>
        </p>
      </Section>
      {user?.is_admin ? (
        <>
          <AdminSection signupEnabled={!!instance?.signupEnabled} proxy={!!instance?.proxyAuth} onChange={refresh} />
          <UsageSection />
        </>
      ) : null}
    </>
  );
}
