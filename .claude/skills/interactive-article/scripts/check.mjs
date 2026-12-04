// Headless checks for an interactive post: 1280x800 and 390x844, reading and Present mode,
// light and dark. Screenshots go to OUT_DIR; prints problems and exits 1 if any were found.
// Usage: node check.mjs <site dir (jekyll build -d ...)> <post url path> [out dir]
// Example: node check.mjs /tmp/site /2026/06/30/my-post.html /tmp/shots
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // CJS lookup also finds a global install
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { join, extname, resolve } from 'node:path';

const [siteDir, urlPath, outDir = 'ix-shots'] = process.argv.slice(2);
if (!siteDir || !urlPath) {
  console.error('Usage: node check.mjs <site dir> <post url path> [out dir]');
  process.exit(2);
}
await mkdir(outDir, { recursive: true });

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.xml': 'application/xml' };
const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  try {
    const file = join(resolve(siteDir), p.endsWith('/') ? p + 'index.html' : p);
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;

const problems = [];
const report = (where, msg) => problems.push(`[${where}] ${msg}`);

// Layout checks that run inside the page.
function audit() {
  const out = [];
  const present = document.documentElement.classList.contains('ix-present');
  const vis = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  if (!present && document.documentElement.scrollWidth > window.innerWidth + 1) {
    out.push(`page scrolls sideways: scrollWidth ${document.documentElement.scrollWidth} > ${window.innerWidth}`);
  }
  if (present) {
    document.querySelectorAll('.ix-slide').forEach((s, i) => {
      if (s.scrollWidth > s.clientWidth + 1) out.push(`slide ${i + 1} scrolls sideways (${s.scrollWidth} > ${s.clientWidth})`);
    });
    const cur = document.querySelector('.ix-slide.is-current');
    if (!cur) out.push('no current slide in Present mode');
  }
  // Tap targets
  document.querySelectorAll('.ix-root button, .ix-root select, .ix-sections a, .ix-root input[type=range]').forEach((el) => {
    if (!vis(el) || (present && el.closest('.ix-slide:not(.is-current)'))) return; // dimmed slides are scaled down
    const r = el.getBoundingClientRect();
    if (r.height < 43.5 || (el.tagName !== 'A' && el.tagName !== 'INPUT' && r.width < 43.5)) {
      out.push(`tap target ${Math.round(r.width)}x${Math.round(r.height)}: ${el.tagName.toLowerCase()} "${el.textContent.trim().slice(0, 30)}"`);
    }
  });
  // Clipped text in controls and bar
  document.querySelectorAll('.ix-bar *, .ix-sections a, .ix-fig button').forEach((el) => {
    if (vis(el) && el.children.length === 0 && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible') {
      out.push(`clipped text: "${el.textContent.trim().slice(0, 30)}"`);
    }
  });
  // Bar items overlapping each other
  const barItems = Array.from(document.querySelectorAll('.ix-bar > *')).filter(vis).map((el) => [el, el.getBoundingClientRect()]);
  for (let i = 0; i < barItems.length; i += 1) {
    for (let j = i + 1; j < barItems.length; j += 1) {
      const a = barItems[i][1];
      const b = barItems[j][1];
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) {
        out.push(`bar items overlap: .${barItems[i][0].className} / .${barItems[j][0].className}`);
      }
    }
  }
  // Overlapping SVG labels (visible ones only)
  document.querySelectorAll('.ix-fig svg').forEach((svg, k) => {
    const texts = Array.from(svg.querySelectorAll('text')).filter((t) => {
      if (!vis(t)) return false;
      let n = t;
      while (n && n !== svg) {
        const cs = getComputedStyle(n);
        if (Number(cs.opacity) < 0.5 || cs.display === 'none') return false;
        n = n.parentElement;
      }
      return !t.closest('.ix-chip');
    }).map((t) => [t, t.getBoundingClientRect()]);
    for (let i = 0; i < texts.length; i += 1) {
      for (let j = i + 1; j < texts.length; j += 1) {
        const a = texts[i][1];
        const b = texts[j][1];
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) {
          out.push(`svg #${k + 1}: labels overlap "${texts[i][0].textContent}" / "${texts[j][0].textContent}"`);
        }
      }
      // label wider than the svg
      const s = svg.getBoundingClientRect();
      const a = texts[i][1];
      if (a.left < s.left - 1 || a.right > s.right + 1) out.push(`svg #${k + 1}: label outside the figure "${texts[i][0].textContent}"`);
    }
  });
  return out;
}

const browser = await chromium.launch();
const viewports = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'phone', width: 390, height: 844 },
];
for (const vp of viewports) {
  for (const theme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, colorScheme: theme, reducedMotion: 'reduce' });
    await ctx.addInitScript((t) => localStorage.setItem('theme', t), theme);
    const page = await ctx.newPage();
    const where = (m) => `${vp.name} ${theme} ${m}`;
    page.on('pageerror', (e) => report(where('js'), `uncaught: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/Failed to load resource|net::ERR|googletagmanager|disqus|giscus|fonts\.g/i.test(m.text())) {
        report(where('console'), m.text());
      }
    });
    await page.goto(base + urlPath, { waitUntil: 'load' });
    await page.waitForTimeout(600);
    for (const p of await page.evaluate(audit)) report(where('reading'), p);
    await page.screenshot({ path: join(outDir, `${vp.name}-${theme}-reading-top.png`) });
    // Middle of the article, components in view
    const slides = await page.locator('.ix-slide').count();
    await page.locator('.ix-slide').nth(Math.min(2, slides - 1)).evaluate((s) => s.scrollIntoView());
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(outDir, `${vp.name}-${theme}-reading-mid.png`) });
    for (const p of await page.evaluate(audit)) report(where('reading mid'), p);

    // Every component: screenshot, then exercise it
    const figs = page.locator('.ix-fig');
    const nfig = await figs.count();
    for (let k = 0; k < nfig; k += 1) {
      const fig = figs.nth(k);
      await fig.scrollIntoViewIfNeeded();
      await page.waitForTimeout(150);
      await fig.screenshot({ path: join(outDir, `${vp.name}-${theme}-fig-${k + 1}.png`) });
      const issues = await fig.evaluate(async (el) => {
        const out = [];
        const wait = () => new Promise((r) => setTimeout(r, 30));
        const kind = el.dataset.ix;
        if (kind === 'tabs') {
          for (const b of el.querySelectorAll('[data-tab]')) {
            b.click();
            await wait();
            if (b.getAttribute('aria-pressed') !== 'true') out.push(`tab "${b.textContent}" not pressed after click`);
          }
          el.querySelector('[data-tab]').click();
        }
        if (kind === 'steps') {
          const r = el.querySelector('input[type=range]');
          for (let n = Number(r.min); n <= Number(r.max); n += 1) {
            r.value = String(n);
            r.dispatchEvent(new Event('input', { bubbles: true }));
            await wait();
            if (el.querySelectorAll('.is-current').length < 1) out.push(`step ${n}: nothing marked current`);
          }
        }
        if (kind === 'boundary') {
          const [a, b] = el.querySelectorAll('select');
          for (let i = 0; i < a.options.length; i += 1) {
            for (let j = 0; j < b.options.length; j += 1) {
              a.selectedIndex = i; a.dispatchEvent(new Event('change'));
              b.selectedIndex = j; b.dispatchEvent(new Event('change'));
              const shown = Array.from(el.querySelectorAll('[data-msg]')).filter((m) => !m.hidden).length;
              if (shown !== 1) out.push(`${a.value} -> ${b.value}: ${shown} messages shown`);
            }
          }
        }
        return out;
      });
      issues.forEach((m) => report(where(`fig ${k + 1}`), m));
    }
    await page.reload({ waitUntil: 'load' });
    await page.waitForTimeout(400);
    await page.locator('.ix-slide').nth(Math.min(2, slides - 1)).evaluate((s) => s.scrollIntoView());
    await page.waitForTimeout(300);

    // Present mode keeps the section, then walk the deck with the keyboard
    const before = await page.evaluate(() => document.querySelector('.ix-sections a[aria-current]')?.textContent);
    await page.click('.ix-mode');
    await page.waitForTimeout(500);
    const after = await page.evaluate(() => document.querySelector('.ix-sections a[aria-current]')?.textContent);
    if (before !== after) report(where('present'), `section changed on mode switch: ${before} -> ${after}`);
    for (const p of await page.evaluate(audit)) report(where('present'), p);
    await page.screenshot({ path: join(outDir, `${vp.name}-${theme}-present.png`) });
    await page.keyboard.press('Home');
    await page.waitForTimeout(300);
    for (let i = 0; i < slides; i += 1) {
      const count = await page.locator('.ix-count-now').textContent();
      if (Number(count) !== i + 1) report(where('present'), `after ${i} x ArrowRight the counter shows ${count}`);
      await page.screenshot({ path: join(outDir, `${vp.name}-${theme}-slide-${i + 1}.png`) });
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(300);
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    const back = await page.evaluate(() => ({ present: document.documentElement.classList.contains('ix-present'), cur: document.querySelector('.ix-sections a[aria-current]')?.textContent }));
    if (back.present) report(where('escape'), 'Esc did not leave Present mode');
    await ctx.close();
  }
}
await browser.close();
server.close();

console.log(problems.length ? problems.join('\n') + `\n\n${problems.length} problem(s). Screenshots: ${outDir}` : `All checks passed. Screenshots: ${outDir}`);
process.exit(problems.length ? 1 : 0);
