import { aiMessage } from "../../shared/ai-message";
import type { Framework } from "../../shared/checkout";
import { useLocalStorage } from "../lib/api";
import { useSite } from "../lib/context";
import { scriptUrl, useTrackerBase } from "./InstallGuide";
import { CopyButton } from "./ui";

/** What the website's checkout is made with, as chosen in this browser. */
export function useFramework() {
  const { site } = useSite();
  return useLocalStorage<Framework>(`essy_framework_${site?.id}`, "nextjs");
}

/** A message to paste into an AI coding tool, made for this website. */
export function AiMessage({ script = false, provider, what }: { script?: boolean; provider?: string; what?: "checkout" | "subscription" }) {
  const { site } = useSite();
  const base = useTrackerBase();
  const [framework] = useFramework();
  if (!site) return null;
  const cookieless = !!site.settings.cookieless;
  const text = aiMessage({
    domain: site.domain,
    websiteId: site.id,
    scriptUrl: scriptUrl(base, cookieless ? "cookieless" : "default"),
    script,
    checkout: provider ? { provider, framework, what } : null,
    cookieless,
    // The page this is on, without what comes after the website's id.
    dashboardUrl: window.location.href.replace(/(\/sites\/[^/?#]+).*$/, "$1"),
  });
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-line px-4 py-3 text-sm">
      <p className="min-w-0 flex-1 basis-60 text-muted">
        <span className="font-medium text-ink">Let your AI coding tool do it.</span> Paste this message into Claude Code, Cursor, Copilot, Lovable, v0 or another one.
      </p>
      <CopyButton text={text} label="Copy message" />
    </div>
  );
}
