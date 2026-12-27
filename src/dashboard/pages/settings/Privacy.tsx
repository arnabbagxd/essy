import { useState } from "react";
import { snippet, useTrackerBase } from "../../components/InstallGuide";
import { ReplaySettings } from "../../components/ReplaySettings";
import { CodeBlock, ErrorBox, Section, Toggle } from "../../components/ui";
import type { Site } from "../../lib/types";
import { ExclusionSettings } from "./Exclusions";
import { PageHead, useSave } from "./shared";

export function PrivacySettings({ site }: { site: Site }) {
  return (
    <>
      <PageHead title="Privacy">{site.settings.cookieless ? "Essy uses no cookies on your website." : "Essy uses a cookie on your website to know people who come back."}</PageHead>
      <Cookies site={site} />
      <ExclusionSettings site={site} />
      <Section title="Known bots">
        <p className="text-sm text-muted">Bots that say who they are never count as visitors. AI bots have their own page, once your server reports them.</p>
      </Section>
      <ReplaySettings site={site} />
      <Section title="Delete one person">
        <p className="text-sm text-muted">Someone asked you to delete what you know about them? Open that person in Visitors and choose to delete them there.</p>
      </Section>
    </>
  );
}

/** Without cookies the website's line is another one, so changing this isn't finished until that line is replaced. */
function Cookies({ site }: { site: Site }) {
  const base = useTrackerBase();
  const [remember, setRemember] = useState(!site.settings.cookieless);
  const [changed, setChanged] = useState(false);
  const { busy, error, save } = useSave(site);
  return (
    <Section title="Cookies">
      <Toggle
        checked={remember}
        disabled={busy}
        onChange={async (v) => {
          setRemember(v);
          if (await save({ settings: { cookieless: !v } })) setChanged(true);
          else setRemember(!v);
        }}
        label="Remember visitors who come back"
        help="Off: no cookie, and Essy can't tell that someone came back on another day. A sale days after the first visit is then often not matched. On: matches more payments to visits, but it uses a cookie, so in many countries you must ask visitors first."
      />
      <ErrorBox error={error} />
      {changed && (
        <div className="mt-5 space-y-3 border-t border-line pt-4">
          <p className="text-sm">
            <b>One step left.</b> Replace Essy's line on your website with this one.{remember && " If you use a cookie banner, take the line under Connections, Website script, Cookie consent instead."}
          </p>
          <CodeBlock code={snippet(site, base, remember ? "default" : "cookieless")} />
        </div>
      )}
    </Section>
  );
}
