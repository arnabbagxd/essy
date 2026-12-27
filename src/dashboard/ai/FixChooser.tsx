import { Copy, Plug, Wrench } from "lucide-react";
import type { ReactNode } from "react";
import { Button, CopyButton, cx, ErrorBox, Modal } from "../components/ui";
import { AiLogo } from "./logos";
import { type Finding, type FixesResponse, LinkButton, Pill, plural, stepsText } from "./shared";

/** The three ways to make a fix. Nothing here changes the website: writing only makes a draft to review. */
export function FixChooser({ open, onClose, finding, fixes, onWrite, busy, error }: {
  open: boolean;
  onClose: () => void;
  finding: Finding;
  fixes: FixesResponse;
  onWrite: () => void;
  busy: boolean;
  error: unknown;
}) {
  const { plan, pro_open, publisher } = fixes;
  const active = !!plan && (plan.active || plan.trial);
  const used = !!plan && plan.fixes_left < 1;
  return (
    <Modal open={open} onClose={onClose} title={`How do you want to fix ${finding.page}?`}>
      <p className="-mt-2 mb-4 text-[13px] text-muted">Nothing changes on your website until you approve it</p>
      <div className="space-y-3">
        <Way
          icon={<Wrench className="h-4 w-4" strokeWidth={1.75} />}
          title="Let Essy write it"
          strong={pro_open && finding.writable}
          pill={!pro_open ? <Pill>Not open yet</Pill> : active ? <Pill dot={used ? "warn" : "good"}>{plan!.trial ? plural(plan!.fixes_left, "free fix", "free fixes") : plural(plan!.fixes_left, "fix", "fixes")} left</Pill> : <Pill>Pro</Pill>}
          text={
            !finding.writable
              ? "This one is a setting on your website, not text, so it needs your hands. The steps below show how."
              : !pro_open
                ? "Essy Pro isn't open yet. For now, use the free steps below."
                : used
                  ? "You have used all your fixes for now. Your reports stay free, and so are the steps below."
                  : "Essy writes the new text and shows you every change next to the old one."
          }
        >
          {finding.writable && pro_open && (
            <div className="mt-3 space-y-3">
              <p className="text-xs text-muted">Only this page's public text and its numbers are sent. Never anything about your visitors or customers.</p>
              <div className="flex flex-wrap gap-2">
                {active && !used && (
                  <Button variant="money" loading={busy} onClick={onWrite}>
                    {busy ? "Writing, up to 3 minutes" : "Write the fix"}
                  </Button>
                )}
                {!active && <LinkButton href="/settings/plan" variant="money">Connect Essy Pro</LinkButton>}
                {active && <LinkButton href="/fixes/connect">{publisher ? "Change website" : "Connect your website"}</LinkButton>}
              </div>
              {publisher && <p className="text-xs text-muted">{publisher.type === "wordpress" ? "Publishes to WordPress" : "Opens a pull request on GitHub"}: {publisher.label}</p>}
            </div>
          )}
          <div className="mt-3 empty:hidden"><ErrorBox error={error} /></div>
        </Way>

        <Way
          icon={<Plug className="h-4 w-4" strokeWidth={1.75} />}
          title="Use your own AI tool"
          pill={<Pill>{pro_open ? "Pro" : "Not open yet"}</Pill>}
          text="ChatGPT, Claude, Cursor or any tool that supports MCP. It suggests the change, and you review it here."
        >
          {pro_open && (
            <div className="mt-3 flex items-center justify-between gap-3">
              <LinkButton href="/settings/ai-tools">Choose a tool</LinkButton>
              <span className="flex gap-2"><AiLogo name="ChatGPT" /><AiLogo name="Claude" /></span>
            </div>
          )}
        </Way>

        <Way icon={<Copy className="h-4 w-4" strokeWidth={1.75} />} title="Do it yourself" pill={<Pill>Free</Pill>} strong={!pro_open || !finding.writable} text="Copy the steps, change your website, then mark it as done here.">
          <CopyButton text={stepsText(finding)} label={`Copy the ${plural(finding.steps.length, "step")}`} className="mt-3 !h-9" />
        </Way>
      </div>
    </Modal>
  );
}

function Way({ icon, title, text, pill, strong, children }: { icon: ReactNode; title: string; text: string; pill: ReactNode; strong?: boolean; children?: ReactNode }) {
  return (
    <section className={cx("flex gap-3 rounded-xl border p-4", strong ? "border-ink" : "border-line")}>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-raised">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm">{title}</h3>
          {pill}
        </div>
        <p className="mt-1 text-[13px] leading-5 text-muted">{text}</p>
        {children}
      </div>
    </section>
  );
}
