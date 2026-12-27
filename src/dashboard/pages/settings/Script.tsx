import { useState } from "react";
import { InstallGuide, scriptUrl, snippet, useTrackerBase, VerifyInstall } from "../../components/InstallGuide";
import { CodeBlock, ErrorBox, Section, Toggle } from "../../components/ui";
import { api } from "../../lib/api";
import { useSite } from "../../lib/context";
import type { Site } from "../../lib/types";
import { SPEED_HELP } from "../Speed";

/** A switch that saves at once. */
function SettingToggle({ site, setting, label, help }: { site: Site; setting: "speed" | "errors"; label: string; help: string }) {
  const { reloadSite } = useSite();
  const [on, setOn] = useState(!!(site.settings as Partial<Record<typeof setting, boolean>>)[setting]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  async function change(next: boolean) {
    setBusy(true);
    setOn(next);
    setError(undefined);
    try {
      await api(`/api/sites/${site.id}`, { method: "PATCH", body: { settings: { [setting]: next } } });
      reloadSite();
    } catch (e) {
      setOn(!next);
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      <Toggle checked={on} onChange={change} disabled={busy} label={label} help={help} />
      <ErrorBox error={error} />
    </div>
  );
}

const ERRORS_HELP = "Counts the errors in your website's code that visitors run into, and on which page. Messages are shortened, and emails and long numbers are removed before they are saved.";

export function TrackingSettings({ site }: { site: Site }) {
  const trackerBase = useTrackerBase();
  return (
    <>
      <Section title="Install the tracking script" description="Add this snippet to every page of your website. It's ~4 kB compressed, loads asynchronously and never slows your site down.">
        <InstallGuide site={site} cookieless={site.settings.cookieless} />
        <div className="mt-5">
          <VerifyInstall siteId={site.id} />
        </div>
      </Section>
      <Section title="Speed and errors" description="How your pages work for real visitors.">
        <div className="space-y-5">
          <SettingToggle site={site} setting="speed" label="Measure page speed" help={SPEED_HELP} />
          <SettingToggle site={site} setting="errors" label="Track errors people hit" help={ERRORS_HELP} />
        </div>
      </Section>
      {!site.settings.cookieless && (
        <Section
          title="Cookie consent"
          description="Showing a cookie banner? Use the consent build instead: it tracks without cookies until the visitor accepts, then switches to cookies and keeps the same visit."
        >
          <CodeBlock code={snippet(site, trackerBase, "consent")} />
          <p className="mt-4 mb-2 text-sm text-zinc-600 dark:text-zinc-400">Then tell Essy what the visitor chose, from your banner's buttons (this needs the short line from Goals in your &lt;head&gt;):</p>
          <CodeBlock
            code={`// When the visitor accepts analytics cookies:
essy("consent", true);

// When they reject them, or withdraw consent later:
essy("consent", false);`}
          />
          <p className="mt-4 text-sm text-zinc-500">
            Using Google Consent Mode? Add <code className="code">data-consent="google"</code> and Essy follows <code className="code">analytics_storage</code>{" "}
            instead.{" "}
            <a
              className="text-ink underline"
              href="https://github.com/arnabbagxd/essy/blob/main/docs/tracking/privacy-and-cookies.md#cookieless-until-consent"
              target="_blank"
              rel="noreferrer"
            >
              Consent guide
            </a>
          </p>
        </Section>
      )}
      <Section title="Script options">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {[
                ["data-website-id", "Required. Your website id: " + site.id],
                ["data-domain", "Your root domain, used for cookies across subdomains."],
                ["data-allowed-hostnames", "Comma-separated extra domains for cross-domain tracking."],
                ["data-api-url", "Custom events endpoint, for proxies (default: the script's address up to /js/, + /api/events). Alias: data-api."],
                ["data-allow-localhost", "Set to true to track localhost."],
                ["data-allow-file-protocol", "Set to true to track pages opened from file://."],
                ["data-hash", "Set to true for hash-based routing (or use script.hash.js)."],
                ["data-cookieless", "Set to true for cookieless tracking (or use script.cookieless.js)."],
                ["data-consent", 'With script.consent.js: set to "google" to follow Google Consent Mode instead of essy("consent", …).'],
                ["data-disable-payments", "Disable automatic payment link tagging & checkout detection."],
                ["data-disable-outbound", "Disable outbound link tracking."],
                ["data-disable-console", "Silence console messages."],
                ["data-debug", "Allow tracking inside iframes."],
              ].map(([k, v]) => (
                <tr key={k}>
                  <td className="py-2 pr-4 align-top">
                    <code className="code">{k}</code>
                  </td>
                  <td className="py-2 text-zinc-600 dark:text-zinc-400">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-sm text-zinc-500">
          Ad blockers? Serve the script from your own domain with a proxy:{" "}
          <a className="text-ink underline" href="https://github.com/arnabbagxd/essy/blob/main/docs/tracking/proxy.md" target="_blank" rel="noreferrer">
            proxy guides
          </a>
          . Script URL: <code className="code">{scriptUrl(trackerBase)}</code>
        </p>
      </Section>
    </>
  );
}
