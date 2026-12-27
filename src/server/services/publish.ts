import type { Runtime } from "../context";
import { decryptString, encryptString } from "../lib/crypto";
import { getSecret } from "./instance";
import type { Change, Proposal, Published } from "./fixes";
import type { Site } from "./sites";

/**
 * Puts an approved change on the website. Essy changes only the exact words that were approved, and only where they
 * appear exactly once; anything else stops with an explanation. It can't delete pages, or change themes, settings,
 * orders or customers. On GitHub it opens a pull request and never merges it.
 */

export class PublishError extends Error {}

export interface WordPressConfig {
  type: "wordpress";
  url: string;
  user: string;
  password: string;
}
export interface GitHubConfig {
  type: "github";
  repo: string;
  branch: string;
  token: string;
}
export type PublisherConfig = WordPressConfig | GitHubConfig;
type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

const MAX_ANSWER = 4 * 1024 * 1024;
const base64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

export async function savePublisher(rt: Runtime, site: Site, config: PublisherConfig, label: string, now = Date.now()) {
  const sealed = await encryptString(await getSecret(rt), JSON.stringify(config));
  await rt.db.run(
    `INSERT INTO publishers (site_id, type, config, label, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (site_id) DO UPDATE SET type = excluded.type, config = excluded.config, label = excluded.label, created_at = excluded.created_at`,
    [site.id, config.type, sealed, label, now],
  );
}

export async function getPublisher(rt: Runtime, siteId: string): Promise<PublisherConfig | null> {
  const row = await rt.db.first<{ config: string }>("SELECT config FROM publishers WHERE site_id = ?", [siteId]);
  if (!row) return null;
  try {
    return JSON.parse(await decryptString(await getSecret(rt), row.config)) as PublisherConfig;
  } catch {
    throw new PublishError("The saved login can't be read. Connect the website again.");
  }
}

/** The one place where `from` stands, or an error that says what to do. */
export function replaceOnce(content: string, from: string, to: string): string {
  const at = content.indexOf(from);
  if (!from || at < 0) throw new PublishError(`These words aren't on the page any more: "${from.slice(0, 80)}". Nothing was changed.`);
  if (content.indexOf(from, at + 1) >= 0) throw new PublishError(`These words are on the page more than once, so Essy can't tell which to change: "${from.slice(0, 80)}". Nothing was changed.`);
  return content.slice(0, at) + to + content.slice(at + from.length);
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Page text with one change. The page can hold the words as they are or with HTML codes; new words never add HTML. */
export function changeHtml(html: string, { from, to }: Change): string {
  const coded = escapeHtml(from);
  return replaceOnce(html, coded !== from && html.includes(coded) ? coded : from, escapeHtml(to));
}

// ---- WordPress ---------------------------------------------------------------

async function wordpress<T>(rt: Runtime, config: WordPressConfig, path: string, body?: unknown): Promise<T> {
  const url = new URL(`${config.url.replace(/\/$/, "")}/wp-json/wp/v2${path}`);
  const headers = { Authorization: `Basic ${base64(`${config.user}:${config.password}`)}`, Accept: "application/json" };
  const send = body === undefined ? rt.getPublic?.(url, headers, MAX_ANSWER) : rt.postPublic?.(url, JSON.stringify(body), { ...headers, "Content-Type": "application/json" });
  if (!send) throw new PublishError("Essy can't reach other websites from this server");
  let res: { status: number; body: string };
  try {
    res = await send;
  } catch {
    throw new PublishError("The WordPress website didn't answer");
  }
  if (res.status === 401 || res.status === 403) throw new PublishError("WordPress didn't accept the login, or this user may not edit pages");
  if (res.status < 200 || res.status >= 300) throw new PublishError(`WordPress answered with error ${res.status}`);
  try {
    return JSON.parse(res.body) as T;
  } catch {
    throw new PublishError("WordPress sent an answer Essy can't read");
  }
}

interface WpPost {
  id: number;
  link: string;
  title: { raw?: string };
  content: { raw?: string };
}

const samePath = (a: string, b: string) => {
  const clean = (p: string) => {
    try {
      p = decodeURI(p);
    } catch {
      /* keep */
    }
    return p.replace(/\/+$/, "") || "/";
  };
  return clean(a) === clean(b);
};

async function wordpressPage(rt: Runtime, config: WordPressConfig, page: string): Promise<{ kind: "pages" | "posts"; post: WpPost }> {
  const slug = page.split("/").filter(Boolean).pop();
  if (!slug) throw new PublishError("Essy can't change the home page of a WordPress website yet. Copy the change and paste it in yourself.");
  for (const kind of ["pages", "posts"] as const) {
    const found = await wordpress<WpPost[]>(rt, config, `/${kind}?context=edit&slug=${encodeURIComponent(slug)}`);
    const post = Array.isArray(found) ? found.find((p) => samePath(new URL(p.link).pathname, page)) : undefined;
    if (post) return { kind, post };
  }
  throw new PublishError(`WordPress has no page or post at ${page}`);
}

function changePost(post: WpPost, changes: Change[]): { title?: string; content?: string } {
  let title = post.title.raw ?? "";
  let content = post.content.raw ?? "";
  const before = { title, content };
  for (const c of changes) {
    if (title === c.from) title = c.to;
    else content = changeHtml(content, c);
  }
  return { ...(title !== before.title ? { title } : {}), ...(content !== before.content ? { content } : {}) };
}

// ---- GitHub ------------------------------------------------------------------

async function github<T>(config: GitHubConfig, path: string, fetchFn: FetchFn, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetchFn(`https://api.github.com/repos/${config.repo}${path}`, {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${config.token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "Essy", ...(init.body ? { "Content-Type": "application/json" } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new PublishError("GitHub didn't answer");
  }
  if (res.status === 401) throw new PublishError("GitHub didn't accept the token");
  if (res.status === 403 || res.status === 404) throw new PublishError("GitHub couldn't find that, or the token may not use it. The token needs access to this repository, with permission to write contents and pull requests.");
  if (!res.ok) throw new PublishError(`GitHub answered with error ${res.status}`);
  return (await res.json()) as T;
}

const TEXT_FILE = /\.(html?|mdx?|markdown|astro|vue|svelte|[jt]sx|njk|liquid|hbs|ejs|erb|php|twig)$/i;
const NOT_PAGES = /(^|\/)(node_modules|dist|build|vendor|\.git|\.next|coverage|tests?|__tests__)\//;
const MAX_FILES = 150;

const words = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
/** Files whose name looks like the page first. */
export function likelyFiles(paths: string[], page: string): string[] {
  const wanted = new Set(words(page));
  const score = (p: string) => words(p).filter((w) => wanted.has(w)).length * 10 + (!wanted.size && /(^|\/)(index|home|page)\.[a-z]+$/i.test(p) ? 5 : 0) - p.split("/").length / 10;
  return paths.filter((p) => TEXT_FILE.test(p) && !NOT_PAGES.test(p)).sort((a, b) => score(b) - score(a) || a.localeCompare(b)).slice(0, MAX_FILES);
}

/** New words must not become code or tags in a source file. */
function safeForCode(path: string, to: string) {
  if (/[<>{}`]|\$\{|<\?/.test(to) || (/\.([jt]sx|vue|svelte|astro|php|erb|ejs)$/i.test(path) && /["\\]/.test(to))) {
    throw new PublishError("The new text has signs that could break this file (such as < > { } or quotes). Change the text, or make this change by hand.");
  }
}

const decodeFile = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

async function githubChange(config: GitHubConfig, page: string, proposal: Proposal, id: string, fetchFn: FetchFn): Promise<Published> {
  const head = await github<{ object: { sha: string } }>(config, `/git/ref/heads/${config.branch.split("/").map(encodeURIComponent).join("/")}`, fetchFn);
  const tree = await github<{ tree: { path: string; type: string; sha: string; size?: number }[] }>(config, `/git/trees/${head.object.sha}?recursive=1`, fetchFn);
  const blobs = new Map(tree.tree.filter((t) => t.type === "blob" && (t.size ?? 0) < 300_000).map((t) => [t.path, t.sha]));
  const files = new Map<string, { text: string; changed: string }>();
  const left = new Set(proposal.changes);
  for (const path of likelyFiles([...blobs.keys()], page)) {
    if (!left.size) break;
    const blob = await github<{ content: string }>(config, `/git/blobs/${blobs.get(path)}`, fetchFn);
    const text = decodeFile(blob.content);
    for (const c of [...left]) {
      if (!text.includes(c.from)) continue;
      safeForCode(path, c.to);
      const f = files.get(path) ?? { text, changed: text };
      f.changed = replaceOnce(f.changed, c.from, c.to);
      files.set(path, f);
      left.delete(c);
    }
  }
  if (left.size) throw new PublishError(`Essy couldn't find these words in the repository: "${[...left][0].from.slice(0, 80)}". Nothing was changed.`);
  const made = await github<{ sha: string }>(config, "/git/trees", fetchFn, {
    method: "POST",
    body: { base_tree: head.object.sha, tree: [...files].map(([path, f]) => ({ path, mode: "100644", type: "blob", content: f.changed })) },
  });
  const commit = await github<{ sha: string }>(config, "/git/commits", fetchFn, { method: "POST", body: { message: `Update the text of ${page}`, tree: made.sha, parents: [head.object.sha] } });
  const branch = `essy/fix-${id.toLowerCase()}`;
  await github(config, "/git/refs", fetchFn, { method: "POST", body: { ref: `refs/heads/${branch}`, sha: commit.sha } });
  const pull = await github<{ number: number; html_url: string }>(config, "/pulls", fetchFn, {
    method: "POST",
    body: { title: `Update the text of ${page}`, head: branch, base: config.branch, body: "This change was approved in Essy. Merge it to publish it, or close it to leave the page as it is." },
  });
  return { type: "github", url: pull.html_url, at: Date.now(), ref: { number: pull.number, repo: config.repo } };
}

/** Whether a pull request was merged or closed, and when. */
export async function pullState(config: GitHubConfig, number: number, fetchFn: FetchFn = fetch): Promise<{ merged: boolean; closed: boolean; at: number | null }> {
  const pull = await github<{ merged: boolean; merged_at: string | null; state: string; closed_at: string | null }>(config, `/pulls/${number}`, fetchFn);
  const at = Date.parse((pull.merged ? pull.merged_at : pull.closed_at) ?? "");
  return { merged: pull.merged === true, closed: pull.state === "closed", at: Number.isFinite(at) ? at : null };
}

// ---- Both --------------------------------------------------------------------

export async function testPublisher(rt: Runtime, config: PublisherConfig, fetchFn: FetchFn = fetch): Promise<string> {
  if (config.type === "wordpress") {
    const me = await wordpress<{ name?: string; capabilities?: Record<string, boolean> }>(rt, config, "/users/me?context=edit");
    if (!me.capabilities?.edit_pages) throw new PublishError("This WordPress user may not edit pages. Use an Editor account.");
    return new URL(config.url).hostname;
  }
  const repo = await github<{ full_name: string; permissions?: { push?: boolean } }>(config, "", fetchFn);
  if (repo.permissions && !repo.permissions.push) throw new PublishError("This token can read the repository but not change it");
  await github(config, `/git/ref/heads/${config.branch.split("/").map(encodeURIComponent).join("/")}`, fetchFn);
  return repo.full_name;
}

export async function publish(rt: Runtime, config: PublisherConfig, fix: { id: string; page: string; proposal: Proposal; published?: Published | null }, fetchFn: FetchFn = fetch): Promise<Published> {
  // The branch has one name per attempt, so GitHub refuses the same attempt twice.
  const again = fix.published?.undone_at;
  if (config.type === "github") return githubChange(config, fix.page, fix.proposal, again ? `${fix.id}-${again.toString(36)}` : fix.id, fetchFn);
  const { kind, post } = await wordpressPage(rt, config, fix.page);
  const body = changePost(post, fix.proposal.changes);
  if (!Object.keys(body).length) throw new PublishError("The page already has these words");
  await wordpress(rt, config, `/${kind}/${post.id}`, body);
  return { type: "wordpress", url: post.link, at: Date.now(), ref: { id: post.id, kind } };
}

/** Puts the old words back, but only where the new ones still stand: later edits by people are never overwritten. */
export async function undo(rt: Runtime, config: PublisherConfig, fix: { proposal: Proposal; published: Published }, fetchFn: FetchFn = fetch): Promise<void> {
  const { ref } = fix.published;
  if (config.type !== fix.published.type) throw new PublishError("The website is connected in another way now. Undo this change on the website itself.");
  if (config.type === "github") {
    if (ref.repo !== config.repo) throw new PublishError("Another repository is connected now. Undo this change on GitHub.");
    const pull = await github<{ merged: boolean; state: string }>(config, `/pulls/${Number(ref.number)}`, fetchFn);
    if (pull.merged) throw new PublishError("This change was already merged. Press \"Revert\" on the pull request in GitHub.");
    if (pull.state !== "closed") await github(config, `/pulls/${Number(ref.number)}`, fetchFn, { method: "PATCH", body: { state: "closed" } });
    return;
  }
  const kind = ref.kind === "posts" ? "posts" : "pages";
  const post = await wordpress<WpPost>(rt, config, `/${kind}/${Number(ref.id)}?context=edit`);
  await wordpress(rt, config, `/${kind}/${post.id}`, changePost(post, [...fix.proposal.changes].reverse().map((c) => ({ from: c.to, to: c.from }))));
}
