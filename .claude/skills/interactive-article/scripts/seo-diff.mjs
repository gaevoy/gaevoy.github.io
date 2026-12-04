// Compare a post rendered with `layout: post` (before) and `layout: interactive` (after).
// Loads both with JavaScript DISABLED, so it also proves the page reads completely without JS.
// Usage: node seo-diff.mjs before.html after.html
// Exit code 1 when anything that matters for SEO differs.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // CJS lookup also finds a global install
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const [beforePath, afterPath] = process.argv.slice(2);
if (!beforePath || !afterPath) {
  console.error('Usage: node seo-diff.mjs before.html after.html');
  process.exit(2);
}

// Interactive chrome and components are allowed extras; everything else must match.
const EXTRA = '.ix-fig, .ix-bar, .ix-toc, .ix-view, script, style, template';

function extract() {
  const meta = (sel) => document.querySelector(sel)?.getAttribute('content') ?? null;
  const main = document.querySelector('[role=main]').cloneNode(true);
  main.querySelectorAll(window.__EXTRA).forEach((n) => n.remove());
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  const ld = Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map((s) => {
    try { return JSON.parse(s.textContent)['@type']; } catch { return 'INVALID JSON-LD'; }
  });
  return {
    head: {
      title: document.title,
      description: meta('meta[name=description]'),
      canonical: document.querySelector('link[rel=canonical]')?.href ?? null,
      robots: meta('meta[name=robots]'),
      keywords: meta('meta[name=keywords]'),
      'og:title': meta('meta[property="og:title"]'),
      'og:description': meta('meta[property="og:description"]'),
      'og:url': meta('meta[property="og:url"]'),
      'og:image': meta('meta[property="og:image"]'),
      jsonld: ld.join(', ') || null,
    },
    h1count: main.querySelectorAll('h1').length,
    headings: Array.from(main.querySelectorAll('h1, h2, h3, h4')).map((h) => h.tagName + ' ' + norm(h.textContent)),
    links: Array.from(main.querySelectorAll('a[href]')).map((a) => a.getAttribute('href') + ' | ' + norm(a.textContent)),
    images: Array.from(main.querySelectorAll('img')).map((i) => i.getAttribute('src') + ' | alt=' + i.getAttribute('alt')),
    code: Array.from(main.querySelectorAll('pre')).map((p) => p.textContent),
    words: norm(main.textContent).split(' '),
  };
}

const browser = await chromium.launch();
const context = await browser.newContext({ javaScriptEnabled: false });
async function load(p) {
  const page = await context.newPage();
  await page.route('**/*', (r) => (r.request().url().startsWith('file:') ? r.continue() : r.abort()));
  await page.goto(pathToFileURL(resolve(p)).href);
  const data = await page.evaluate(`(${extract.toString().replace('window.__EXTRA', JSON.stringify(EXTRA))})()`);
  await page.close();
  return data;
}
const before = await load(beforePath);
const after = await load(afterPath);
await browser.close();

let failures = 0;
const fail = (msg) => { failures += 1; console.log('FAIL ' + msg); };
const ok = (msg) => console.log('ok   ' + msg);

for (const k of Object.keys(before.head)) {
  if (before.head[k] === after.head[k]) ok(`${k}: ${after.head[k] ?? '(none)'}`);
  else if (before.head[k] === null && after.head[k] !== null) ok(`${k}: added "${after.head[k]}"`);
  else fail(`${k}: "${before.head[k]}" -> "${after.head[k]}"`);
}
if (after.h1count === 1) ok('exactly one H1'); else fail(`H1 count is ${after.h1count}`);

function listDiff(name, a, b) {
  const max = Math.max(a.length, b.length);
  for (let i = 0; i < max; i += 1) {
    if (a[i] !== b[i]) {
      fail(`${name} #${i + 1}: "${a[i] ?? '(missing)'}" -> "${b[i] ?? '(missing)'}"`);
      return;
    }
  }
  ok(`${name}: ${a.length} identical, same order`);
}
listDiff('headings', before.headings, after.headings);
listDiff('links (href | anchor text)', before.links, after.links);
listDiff('images (src | alt)', before.images, after.images);
listDiff('code blocks', before.code, after.code);

const i = before.words.findIndex((w, k) => w !== after.words[k]);
if (i === -1 && before.words.length === after.words.length) {
  ok(`article text: ${before.words.length} words identical`);
} else {
  const at = i === -1 ? Math.min(before.words.length, after.words.length) : i;
  fail(`article text differs at word ${at}:\n     before: ...${before.words.slice(Math.max(0, at - 8), at + 12).join(' ')}\n     after:  ...${after.words.slice(Math.max(0, at - 8), at + 12).join(' ')}`);
}

const comments = (readFileSync(afterPath, 'utf8').match(/<!--[\s\S]*?-->/g) || []).filter((c) => c !== '<!--more-->');
if (comments.length) console.log(`note ${comments.length} HTML comment(s) in output (theme/includes): ${comments.map((c) => c.slice(0, 40).replace(/\s+/g, ' ')).join(' | ')}`);

console.log(failures ? `\n${failures} SEO difference(s).` : '\nSEO parity: OK');
process.exit(failures ? 1 : 0);
