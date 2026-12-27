/**
 * Errors in the website's own scripts: script.errors.js. The tracker loads it after the page is done, only when the
 * website's owner turned error reports on (docs/tracking/page-errors.md). The tracker keeps the first few errors until
 * this file is there, so those of a page that's still loading aren't missed.
 *
 * It sends { type: "error", errors: [{ href, message, source }] }: the first line of the message, and the script's
 * address with the line, both without anything private (error-text.ts). Never a stack, or anything from the page.
 */
import { cleanMessage, cleanSource } from "./error-text";

interface OptionalApi {
  send: (type: string, data: Record<string, unknown>, beacon?: boolean) => void;
  /** What went wrong so far, with the address of the page it went wrong on. */
  errors: { length: number; push: (e: [Event, string]) => unknown; forEach: (fn: (e: [Event, string]) => void) => void };
  /** Notices a consent that was withdrawn in another tab. Only in the consent build. */
  check?: () => void;
}

/** Different errors of one page view. */
const MAX_PER_PAGE = 5;

(function () {
  const api = (window as unknown as { essy?: OptionalApi }).essy!;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (!api || !api.errors || nav.doNotTrack === "1" || nav.globalPrivacyControl) return;

  let waiting: Record<string, unknown>[] = [];
  let seen: Record<string, 1> = {};
  let count = 0;

  function take([event, href]: [Event, string]) {
    // An error in here would be reported again, without end.
    try {
      const e = event as ErrorEvent & PromiseRejectionEvent;
      const thrown = e.type === "error" ? null : e.reason;
      const message = cleanMessage(thrown === null ? e.message : typeof thrown === "string" ? thrown : thrown && thrown.message);
      // "Script error." is all a browser tells about a script of another website.
      if (!message || /^script error\.?$/i.test(message) || (e.filename && !/^https?:/.test(e.filename))) return;
      const url = new URL(href);
      const source = thrown === null ? cleanSource(e.filename, e.lineno, url.hostname) : "";
      const key = message + "|" + source;
      if (seen[key] || count >= MAX_PER_PAGE) return;
      seen[key] = 1;
      count++;
      if (!waiting.length) setTimeout(report, 1000);
      waiting.push({ href: url.origin + url.pathname + url.hash, message, source });
    } catch {
      /* it can't be described */
    }
  }

  function report() {
    if (!waiting.length) return;
    try {
      // This can take the consent back, which empties `waiting`.
      api.check?.();
      if (waiting.length) api.send("error", { errors: waiting, visitorId: undefined, referrer: undefined }, true);
    } catch {
      /* ignore */
    }
    waiting = [];
  }

  addEventListener("essy", (e) => {
    const { type, value } = (e as CustomEvent<{ type: string; value: unknown }>).detail;
    if (type === "pageview") {
      report();
      seen = {};
      count = 0;
    }
    // The visitor took their consent back: what wasn't sent yet is dropped.
    if (type === "consent" && !value) waiting = [];
  });
  addEventListener("pagehide", report);

  const early = api.errors;
  api.errors.forEach(take);
  early.length = 0;
  early.push = take;
})();
