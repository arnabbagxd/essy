import { AssistantsSection } from "../../components/Assistants";
import { CodeBlock, Section } from "../../components/ui";
import { publicBase, url } from "../../lib/base";
import type { Site } from "../../lib/types";
import { KeysList } from "./Keys";
import { PageHead } from "./shared";

export function AiToolSettings({ site }: { site: Site }) {
  const origin = publicBase();
  const keys = `/api/sites/${site.id}/keys`;
  return (
    <>
      <PageHead title="AI tools and API">Use ChatGPT, Claude, Cursor or any other tool that works with MCP, the common way for AI tools to connect.</PageHead>
      <AssistantsSection />
      <Section title="Things to ask">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          <li>Which pages did AI send the most visitors to this month?</li>
          <li>Which source brought the most money?</li>
          <li>What changed compared with last month?</li>
        </ul>
        <p className="mt-4 text-sm text-muted">AI tools can't delete anything here and never see your payment keys or passwords.</p>
      </Section>
      <PageHead title="For developers" />
      <Section title="API keys" description="A key can read this website's numbers and send payments, goals and names. It acts as you: it sees money when you can. Treat it like a password.">
        <KeysList label="API key" listPath={keys} createPath={keys} deletePath={(id) => `${keys}/${id}`} />
      </Section>
      <Section title="Connect an AI tool with a key" description="For tools that can't sign in on their own.">
        <p className="mb-2 text-sm text-muted">In a settings file, usually called mcp.json (Cursor and many others):</p>
        <CodeBlock code={JSON.stringify({ mcpServers: { essy: { url: `${origin}/mcp`, headers: { Authorization: "Bearer YOUR_API_KEY" } } } }, null, 2)} />
        <p className="mt-4 mb-2 text-sm text-muted">With one command (Claude Code):</p>
        <CodeBlock code={`claude mcp add --transport http essy ${origin}/mcp --header "Authorization: Bearer YOUR_API_KEY"`} />
      </Section>
      <Section
        title="API"
        description={
          <>
            Every address and field is in{" "}
            <a className="text-ink underline" href={url("/api/v1/openapi.json")} target="_blank" rel="noreferrer">
              openapi.json
            </a>
            .
          </>
        }
      >
        <CodeBlock
          code={`curl "${origin}/api/v1/analytics/overview?period=30d" \\\n  -H "Authorization: Bearer YOUR_API_KEY"\n\ncurl "${origin}/api/v1/analytics/breakdowns/source?period=30d&sort=revenue" \\\n  -H "Authorization: Bearer YOUR_API_KEY"`}
        />
      </Section>
    </>
  );
}
