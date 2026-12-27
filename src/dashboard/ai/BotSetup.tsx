import { useState } from "react";
import { Link } from "wouter";
import { Card, CodeBlock, Tabs } from "../components/ui";
import { publicBase } from "../lib/base";

type Platform = "nextjs" | "worker" | "express" | "curl";

/** How a website's server tells Essy about bots. The address each bot came from is what proves it's real. */
export function BotSetup({ pattern }: { pattern: string }) {
  const [platform, setPlatform] = useState<Platform>("worker");
  const endpoint = `${publicBase()}/api/v1/crawls`;
  const bots = `const BOTS = /${pattern}/i;`;
  const report = (path: string, ip: string, status: string | null, indent: string) =>
    `fetch("${endpoint}", {
  method: "POST",
  headers: { Authorization: \`Bearer \${ESSY_API_KEY}\`, "Content-Type": "application/json" },
  body: JSON.stringify({ path: ${path}, user_agent: ua, ip: ${ip}${status ? `, status: ${status}` : ""} }),
})`.replace(/\n/g, `\n${indent}`);
  const guides: Record<Platform, { step: string; code: string }> = {
    worker: {
      step: "In a Cloudflare Worker in front of your website. Your visitors don't wait for it.",
      code: `${bots}

export default {
  async fetch(request, env, ctx) {
    const res = await fetch(request);
    const ua = request.headers.get("user-agent") || "";
    const ESSY_API_KEY = env.ESSY_API_KEY;
    if (ESSY_API_KEY && BOTS.test(ua)) {
      ctx.waitUntil(${report("new URL(request.url).pathname", 'request.headers.get("cf-connecting-ip")', "res.status", "      ")}.catch(() => {}));
    }
    return res;
  },
};`,
    },
    nextjs: {
      step: "Add proxy.ts next to your app folder (before Next.js 16: middleware.ts with a function named middleware). x-real-ip must be set by your host, not by the visitor.",
      code: `import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";

${bots}
const ESSY_API_KEY = process.env.ESSY_API_KEY;

export function proxy(req: NextRequest, event: NextFetchEvent) {
  const ua = req.headers.get("user-agent") ?? "";
  if (ESSY_API_KEY && BOTS.test(ua)) {
    event.waitUntil(${report("req.nextUrl.pathname", 'req.headers.get("x-real-ip")', null, "    ")}.catch(() => {}));
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };`,
    },
    express: {
      step: "Add this before your routes. Behind a proxy, set Express's \"trust proxy\" so req.ip is the real address.",
      code: `${bots}
const ESSY_API_KEY = process.env.ESSY_API_KEY;

app.use((req, res, next) => {
  const ua = req.get("user-agent") || "";
  const path = req.path;
  if (ESSY_API_KEY && BOTS.test(ua)) {
    res.on("finish", () => {
      ${report("path", "req.ip", "res.statusCode", "      ")}.catch(() => {});
    });
  }
  next();
});`,
    },
    curl: {
      step: "From your server's access logs, up to 1,000 visits at a time.",
      code: `curl -X POST ${endpoint} \\
  -H "Authorization: Bearer $ESSY_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"hits": [
    {"path": "/pricing", "user_agent": "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)", "ip": "ADDRESS", "status": 200, "timestamp": "2026-12-26T09:12:00Z"}
  ]}'`,
    },
  };
  return (
    <Card className="p-4">
      <h2 className="text-sm">Connect AI bots</h2>
      <p className="mt-1 text-[13px] leading-5 text-muted">Bots don't run the normal Essy script, so your website's server has to tell Essy about them.</p>
      <ol className="my-4 list-decimal space-y-2 pl-5 text-[13px]">
        <li>
          Make a website key in <Link href="/settings/ai-tools" className="underline underline-offset-4">Settings</Link> and save it on your server as <code className="font-mono text-xs">ESSY_API_KEY</code>.
        </li>
        <li>{guides[platform].step}</li>
      </ol>
      <Tabs<Platform> value={platform} onChange={setPlatform} tabs={[{ value: "worker", label: "Cloudflare" }, { value: "nextjs", label: "Next.js" }, { value: "express", label: "Express" }, { value: "curl", label: "Server logs" }]} />
      <CodeBlock code={guides[platform].code} className="mt-3" />
      <p className="mt-3 text-xs text-muted">The address is only used to check that a bot is real. Essy doesn't keep it.</p>
    </Card>
  );
}
