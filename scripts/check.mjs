// Checks the rules every page in site/ must follow. Reads files only; changes nothing.
// Run before deploying: node scripts/check.mjs
// Exit code 0 means every check passed. Otherwise each failure is printed and the exit code is 1.

import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const site = join(root, "site");
const origin = "https://srdjankojic.com";

const failures = [];
const fail = (page, msg) => failures.push(`${page}: ${msg}`);

const read = (p) => readFileSync(p, "utf8");
const htmlFiles = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? htmlFiles(join(dir, e.name)) : e.name.endsWith(".html") ? [join(dir, e.name)] : []);

const pages = htmlFiles(site).map((file) => {
  const name = relative(site, file);
  return { name, html: read(file) };
});

const one = (html, re) => html.match(re)?.[1];
const meta = (html, attr, key) => one(html, new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`));
const decode = (s) => s?.replaceAll("&amp;", "&").replaceAll("&lt;", "<").replaceAll("&gt;", ">");
const urlFor = (name) => origin + "/" + name.replace(/(^|\/)index\.html$/, "").replace(/\.html$/, "");

// 1. The theme snippet is identical on every page, and its hash is the one the CSP allows.
const snippetRe = /<script>(.*?)<\/script>/;
const snippets = new Map(pages.map((p) => [p.name, one(p.html, snippetRe)]));
const reference = snippets.get("index.html");
for (const [name, s] of snippets) {
  if (s === undefined) fail(name, "theme snippet missing from <head>");
  else if (s !== reference) fail(name, "theme snippet differs from index.html");
}
const hash = "sha256-" + createHash("sha256").update(reference ?? "").digest("base64");
const headers = read(join(site, "_headers"));
const cspHash = one(headers, /script-src[^;]*'(sha256-[^']+)'/);
if (cspHash !== hash) fail("_headers", `CSP allows ${cspHash}, theme snippet hashes to ${hash}`);

// 2. The header is the same on every page that has a nav. Links are compared as /#section.
const headerOf = (html) => one(html, /(<header class="site-header">[\s\S]*?<\/header>)/)?.replaceAll('href="#', 'href="/#');
const withNav = pages.filter((p) => headerOf(p.html)?.includes("<nav"));
const refHeader = headerOf(read(join(site, "index.html")));
for (const p of withNav) if (headerOf(p.html) !== refHeader) fail(p.name, "header differs from index.html");

// 3. Every page that loads main.js has the command menu dialog, identical to index.html's.
const dialogOf = (html) => one(html, /(<dialog class="palette"[\s\S]*?<\/dialog>)/);
const refDialog = dialogOf(read(join(site, "index.html")));
for (const p of pages.filter((p) => p.html.includes('src="/main.js"'))) {
  if (dialogOf(p.html) !== refDialog) fail(p.name, "command menu dialog missing or differs from index.html");
}

// 4. Every nav link to a section points at an id that exists on the home page.
const homeIds = new Set([...read(join(site, "index.html")).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
for (const [, id] of refHeader?.matchAll(/href="\/#([^"]+)"/g) ?? []) {
  if (!homeIds.has(id)) fail("index.html", `nav links to #${id}, which has no matching id`);
}

// 5. No inline style attributes: the CSP blocks them.
for (const p of pages) if (/\sstyle="/.test(p.html)) fail(p.name, 'inline style="" is blocked by the CSP; use styles.css');

// 6. Indexable pages: canonical URL matches the path, sharing tags agree, and the page is in the sitemap.
const sitemap = new Set([...read(join(site, "sitemap.xml")).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]));
const indexable = pages.filter((p) => !/<meta name="robots" content="noindex"/.test(p.html));
for (const p of indexable) {
  const want = urlFor(p.name);
  const canonical = one(p.html, /<link rel="canonical" href="([^"]+)"/);
  if (canonical !== want) fail(p.name, `canonical is ${canonical}, expected ${want}`);
  if (!sitemap.has(want)) fail("sitemap.xml", `missing ${want}`);
  const ogTitle = meta(p.html, "property", "og:title");
  if (!ogTitle) continue; // pages without sharing tags (privacy) skip the rest
  const title = decode(one(p.html, /<title>([^<]*)<\/title>/));
  if (!title?.startsWith(decode(ogTitle))) fail(p.name, `<title> does not start with og:title`);
  for (const k of ["title", "description", "image"]) {
    if (meta(p.html, "name", `twitter:${k}`) !== meta(p.html, "property", `og:${k}`)) fail(p.name, `twitter:${k} differs from og:${k}`);
  }
  if (meta(p.html, "property", "og:url") !== want) fail(p.name, `og:url is not ${want}`);
}
for (const loc of sitemap) {
  if (!indexable.some((p) => urlFor(p.name) === loc)) fail("sitemap.xml", `${loc} has no matching page`);
}

// 7. The home page uses the approved positioning wording from positioning.json.
const pos = JSON.parse(read(join(root, "positioning.json")));
const home = pages.find((p) => p.name === "index.html").html;
const ld = JSON.parse(one(home, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/));
const checks = [
  ["<title>", decode(one(home, /<title>([^<]*)<\/title>/)), pos.headline],
  ["og:title", meta(home, "property", "og:title"), pos.headline],
  ["JSON-LD name", ld.name, pos.headline],
  ["JSON-LD jobTitle", ld.mainEntity?.jobTitle, pos.jobTitle],
  ["meta description", meta(home, "name", "description"), pos.description],
  ["og:description", meta(home, "property", "og:description"), pos.summary],
];
for (const [where, got, want] of checks) if (got !== want) fail("index.html", `${where} does not match positioning.json\n    got:  ${got}\n    want: ${want}`);

if (failures.length) {
  console.error(`${failures.length} check(s) failed:\n` + failures.map((f) => "  " + f).join("\n"));
  process.exit(1);
}
console.log(`All checks passed (${pages.length} pages).`);
