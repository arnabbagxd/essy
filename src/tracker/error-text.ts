/**
 * What may be kept of an error: enough to recognise it, nothing about the visitor. Used in the browser, so private parts
 * never leave it, and again on the server, since anyone can send events.
 */
export const MAX_MESSAGE = 200;
export const MAX_SOURCE = 200;

const private_ = (s: string) =>
  s
    .replace(/[^\s@<>()"',;:/]{1,64}@[^\s@<>()"',;:/]{1,190}/g, "[email]")
    .replace(/[\w-]{24,}/g, (word) => (/\d/.test(word) ? "[id]" : word))
    .replace(/\d(?:[\d .-]{3,}\d)/g, "[number]");

export function cleanMessage(raw: unknown): string {
  if (typeof raw !== "string") return "";
  let s = raw.slice(0, 1000).split(/[\r\n]/)[0].replace(/[\u0000-\u001f\u007f]/g, " ");
  // Addresses keep their page, not what follows it.
  s = s.replace(/(\bhttps?:\/\/[^\s?#"'`()<>]*)[?#][^\s"'`()<>]*/gi, "$1").replace(/([/\w])\?[\w%.~+-]+=[^\s"'`()<>]*/g, "$1");
  // Browsers quote what they were reading, which can be text of the page or an answer with someone's details.
  if (/JSON|token/i.test(s)) s = s.replace(/"[^"]*("|$)/g, "[text]");
  // Not an apostrophe inside a word.
  s = s.replace(/(^|\W)(["'`])(?:(?!\2).){41,}(\2|$)/g, "$1[text]");
  return private_(s).replace(/\s+/g, " ").trim().slice(0, MAX_MESSAGE);
}

/** The script's address without its query, shorter when it's the website's own, with the line. Empty when unknown. */
export function cleanSource(raw: unknown, line: unknown, host: string): string {
  if (typeof raw !== "string") return "";
  let url: URL;
  try {
    url = new URL(raw.slice(0, 2000));
  } catch {
    return "";
  }
  if (!/^https?:$/.test(url.protocol)) return "";
  const path = private_(url.pathname);
  const at = typeof line === "number" && line > 0 && line < 1e7 ? ":" + Math.floor(line) : "";
  return ((url.hostname === host ? "" : url.hostname) + path).slice(0, MAX_SOURCE - at.length) + at;
}
