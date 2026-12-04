// Headless checks for an interactive post: 1280x800 and 390x844, Classic and Interactive view,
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
  const on = document.documentElement.classList.contains('ix-on');
  const vis = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  if (document.documentElement.scrollWidth > window.innerWidth + 1) {
    out.push(`page scrolls sideways: scrollWidth ${document.documentElement.scrollWidth} > ${window.innerWidth}`);
  }
  // Classic must look like a plain post: only the view switch, no progress, section nav or components
  if (!on) {
    document.querySelectorAll('.ix-brand, .ix-progress, .ix-toc, .ix-fig').forEach((el) => {
      if (vis(el)) out.push(`visible in Classic view: .${el.className.split(' ').join('.')}`);
    });
  }
  // Tap targets
  document.querySelectorAll('.ix-root button, .ix-root select, .ix-toc a, .ix-root input[type=range]').forEach((el) => {
    if (!vis(el)) return;
    const r = el.getBoundingClientRect();
    if (r.height < 43.5 || (el.tagName !== 'A' && el.tagName !== 'INPUT' && r.width < 43.5)) {
      out.push(`tap target ${Math.round(r.width)}x${Math.round(r.height)}: ${el.tagName.toLowerCase()} "${el.textContent.trim().slice(0, 30)}"`);
    }
  });
  // Clipped text in controls and bar
  // Bar labels squeezed by their flex parent
  document.querySelectorAll('.ix-progress-label').forEach((el) => {
    if (vis(el) && el.getBoundingClientRect().right > el.parentElement.getBoundingClientRect().right + 1) out.push(`bar label cut off: "${el.textContent}"`);
  });
  document.querySelectorAll('.ix-bar *, .ix-toc a, .ix-fig button, .ix-switch button').forEach((el) => {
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
    const view = () => page.evaluate(() => (document.documentElement.classList.contains('ix-on') ? 'interactive' : 'classic'));
    if ((await view()) !== 'classic') report(where('classic'), 'default view is not Classic');
    for (const p of await page.evaluate(audit)) report(where('classic'), p);
    await page.screenshot({ path: join(outDir, `${vp.name}-${theme}-classic-top.png`) });
    const switchRect = () => page.evaluate(() => {
      const r = document.querySelector('.ix-bar .ix-switch').getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top + window.scrollY), w: Math.round(r.width) };
    });
    const classicSwitch = await switchRect();

    // Switch views mid-article: the paragraph being read must stay roughly in place
    const sections = await page.locator('.ix-section').count();
    await page.locator('.ix-section').nth(Math.min(2, sections - 1)).evaluate((s) => window.scrollTo(0, s.getBoundingClientRect().top + window.scrollY + 400));
    await page.waitForTimeout(300);
    const probe = () => page.evaluate(() => {
      const bar = document.querySelector('.ix-bar');
      const line = document.documentElement.classList.contains('ix-on') ? bar.offsetHeight : 0;
      const el = Array.from(document.querySelectorAll('.ix-body > :not(.ix-fig):not(.ix-aside)')).find((e) => e.getBoundingClientRect().top >= line);
      return { text: el.textContent.trim().slice(0, 40), top: Math.round(el.getBoundingClientRect().top) };
    });
    const atClassic = await probe();
    await page.screenshot({ path: join(outDir, `${vp.name}-${theme}-classic-mid.png`) });
    const switchTo = async (v) => {
      // press the visible switch without scrolling to it, to test that the reader keeps their place
      const btn = page.locator(`.ix-switch [data-view="${v}"]:visible`).first();
      await btn.evaluate((b) => b.click());
      await page.waitForTimeout(400);
    };
    await switchTo('interactive');
    if ((await view()) !== 'interactive') report(where('switch'), 'Interactive button did not switch view');
    const atOn = await page.evaluate((t) => {
      const el = Array.from(document.querySelectorAll('.ix-body > :not(.ix-fig):not(.ix-aside)')).find((e) => e.textContent.trim().startsWith(t));
      return el ? Math.round(el.getBoundingClientRect().top) : null;
    }, atClassic.text);
    if (atOn === null || Math.abs(atOn - Math.max(atClassic.top, 64)) > 40) report(where('switch'), `reader lost their place: "${atClassic.text}" moved from y=${atClassic.top} to y=${atOn}`);
    const focused = await page.evaluate(() => document.activeElement?.dataset?.view);
    if (focused !== 'interactive') report(where('switch'), `focus after switching is on "${focused}"`);
    for (const p of await page.evaluate(audit)) report(where('interactive mid'), p);
    await page.screenshot({ path: join(outDir, `${vp.name}-${theme}-interactive-mid.png`) });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    for (const p of await page.evaluate(audit)) report(where('interactive top'), p);
    await page.screenshot({ path: join(outDir, `${vp.name}-${theme}-interactive-top.png`) });
    const onSwitch = await switchRect();
    if (Math.abs(onSwitch.x - classicSwitch.x) > 2 || Math.abs(onSwitch.y - classicSwitch.y) > 2) {
      report(where('switch'), `switch moves between views: classic ${JSON.stringify(classicSwitch)} vs interactive ${JSON.stringify(onSwitch)}`);
    }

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
    // The choice survives a reload, and the bar switch goes back to Classic
    await page.reload({ waitUntil: 'load' });
    await page.waitForTimeout(400);
    if ((await view()) !== 'interactive') report(where('reload'), 'Interactive view was not remembered');
    await page.locator('.ix-section').nth(Math.min(2, sections - 1)).evaluate((s) => window.scrollTo(0, s.getBoundingClientRect().top + window.scrollY + 400));
    await page.waitForTimeout(300);
    const atOn2 = await probe();
    await switchTo('classic');
    if ((await view()) !== 'classic') report(where('switch back'), 'Classic button did not switch view');
    const atClassic2 = await page.evaluate((t) => {
      const el = Array.from(document.querySelectorAll('.ix-body > :not(.ix-fig):not(.ix-aside)')).find((e) => e.textContent.trim().startsWith(t));
      return el ? Math.round(el.getBoundingClientRect().top) : null;
    }, atOn2.text);
    if (atClassic2 === null || Math.abs(atClassic2 - atOn2.top) > 40) report(where('switch back'), `reader lost their place: "${atOn2.text}" moved from y=${atOn2.top} to y=${atClassic2}`);
    for (const p of await page.evaluate(audit)) report(where('classic again'), p);
    await ctx.close();
  }
}
await browser.close();
server.close();

console.log(problems.length ? problems.join('\n') + `\n\n${problems.length} problem(s). Screenshots: ${outDir}` : `All checks passed. Screenshots: ${outDir}`);
process.exit(problems.length ? 1 : 0);
