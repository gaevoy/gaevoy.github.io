/* Interactive article: two views of the same server-rendered HTML.
   Classic (default) looks exactly like layout: post; Interactive (html.ix-on) adds the
   progress bar, section nav, reveal and components. The reader's choice is kept in
   localStorage["article-view"]; ?view=interactive|classic overrides it for one visit
   (applied early by the inline script in _layouts/default.html).
   This script never adds article text: it only toggles classes and attributes. */
{
  const root = document.querySelector('[data-ix-root]');
  if (root) {
    const doc = document.documentElement;
    const body = document.body;
    const KEY = 'article-view';
    doc.classList.add('ix-js');

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const bar = root.querySelector('.ix-bar');
    const article = root.querySelector('.ix-article');
    const sections = Array.from(article.children).filter((el) => el.classList.contains('ix-section'));
    const toc = root.querySelector('.ix-toc');
    const track = toc.querySelector('.ix-toc-track');
    const links = Array.from(toc.querySelectorAll('a'));
    const fill = bar.querySelector('.ix-fill');
    const switches = Array.from(root.querySelectorAll('.ix-switch'));
    let current = -1;

    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const behavior = () => (reduce.matches ? 'auto' : 'smooth');
    const isOn = () => doc.classList.contains('ix-on');
    const measure = () => body.style.setProperty('--ix-bar-h', bar.offsetHeight + 'px');

    /* Tables: label cells so they can stack into rows on phones */
    root.querySelectorAll('.ix-body table').forEach((table) => {
      const heads = Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent.trim());
      table.querySelectorAll('tbody tr').forEach((tr) => {
        Array.from(tr.children).forEach((td, i) => {
          if (heads[i]) td.setAttribute('data-label', heads[i]);
        });
      });
    });

    /* Two-column grid: each component sits beside the text it follows, sticky until the next one.
       Each component goes into an .ix-aside box spanning its grid rows: sticky never leaves its
       parent box, so without it a component stays stuck for the whole section and the next one
       slides over it. Text rows are .ix-body > :not(.ix-fig):not(.ix-aside). */
    root.querySelectorAll('.ix-body').forEach((box) => {
      const kids = Array.from(box.children);
      if (!kids.some((k) => k.classList.contains('ix-fig'))) return;
      box.classList.add('ix-has-aside');
      const textRows = kids.filter((k) => !k.classList.contains('ix-fig')).length;
      let row = 0;
      const figs = [];
      kids.forEach((k) => {
        if (k.classList.contains('ix-fig')) {
          // the first component rides beside the whole section start; later ones beside the text they follow
          figs.push({ el: k, start: figs.length === 0 ? 1 : Math.max(1, row) });
        } else {
          row += 1;
        }
      });
      figs.forEach((f, i) => {
        const next = figs[i + 1];
        let end = next ? next.start : textRows + 1;
        if (end <= f.start) end = f.start + 1;
        if (next && next.start < end) next.start = end;
        const aside = document.createElement('div');
        aside.className = 'ix-aside';
        aside.style.gridRow = f.start + ' / ' + end;
        f.el.before(aside);
        aside.append(f.el);
      });
    });

    /* Reveal sections as they enter the viewport (interactive view only); once revealed, stays revealed */
    const reveal = (s) => s.classList.remove('ix-pending');
    const revealer = !reduce.matches && 'IntersectionObserver' in window
      ? new IntersectionObserver((entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            reveal(e.target);
            revealer.unobserve(e.target);
          }
        });
      }, { rootMargin: '0px 0px -12% 0px' })
      : null;
    sections.forEach((s) => {
      s.querySelectorAll(':scope > .post-header, :scope > .ix-body > *').forEach((el, i) => {
        el.style.setProperty('--ix-i', Math.min(i, 8));
      });
    });
    const armReveal = () => {
      if (!revealer) return;
      sections.forEach((s) => {
        if (s.getBoundingClientRect().top > window.innerHeight * 0.88) {
          s.classList.add('ix-pending');
          revealer.observe(s);
        }
      });
    };

    /* Current section and progress */
    const setCurrent = (i) => {
      if (i === current) return;
      current = i;
      links.forEach((a, k) => {
        if (k === i) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
      const a = links[i];
      if (a) {
        const left = a.offsetLeft - track.offsetLeft;
        const right = left + a.offsetWidth;
        if (left < track.scrollLeft || right > track.scrollLeft + track.clientWidth) {
          track.scrollTo({ left: left - (track.clientWidth - a.offsetWidth) / 2, behavior: behavior() });
        }
      }
    };
    const readingIndex = () => {
      const line = bar.offsetHeight + window.innerHeight * 0.3;
      let idx = 0;
      sections.forEach((s, i) => {
        if (s.getBoundingClientRect().top <= line) idx = i;
      });
      return idx;
    };
    const update = () => {
      // the bar sticks once the article top scrolls past it (Classic fades its label then)
      bar.classList.toggle('ix-stuck', root.getBoundingClientRect().top < 0);
      if (!isOn()) return;
      setCurrent(readingIndex());
      const r = article.getBoundingClientRect();
      const span = r.height - window.innerHeight + bar.offsetHeight;
      const p = span > 0 ? (bar.offsetHeight - r.top) / span : 1;
      fill.style.setProperty('--ix-p', clamp(p, 0, 1).toFixed(4));
    };
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        ticking = false;
        update();
      });
    };

    /* View switch: keep the paragraph the reader is on at the same place on screen.
       The bar is sticky in both views, so the switch can be used anywhere in the article */
    const anchor = () => {
      const line = bar.offsetHeight;
      const items = article.querySelectorAll('.ix-section > .post-header, .ix-body > :not(.ix-fig):not(.ix-aside)');
      let partial = null;
      for (const el of items) {
        const r = el.getBoundingClientRect();
        if (r.top >= line) return { el, top: r.top };       // first element starting on screen
        if (!partial && r.bottom > line + 1) partial = { el, top: r.top };
        if (r.top > window.innerHeight) break;
      }
      return partial;
    };
    const syncSwitches = () => {
      const on = isOn();
      switches.forEach((sw) => sw.querySelectorAll('[data-view]').forEach((b) => {
        b.setAttribute('aria-pressed', String((b.dataset.view === 'interactive') === on));
      }));
    };
    const setView = (on, fromSwitch) => {
      if (on === isOn()) return;
      const a = anchor();
      doc.classList.toggle('ix-on', on);
      syncSwitches();
      try { window.localStorage.setItem(KEY, on ? 'interactive' : 'classic'); } catch (e) { /* private mode */ }
      measure();
      if (a) {
        const target = Math.max(a.top, bar.offsetHeight + 8);
        window.scrollBy(0, a.el.getBoundingClientRect().top - target);
      }
      if (on) armReveal();
      else sections.forEach(reveal);
      // the clicked switch may have just been hidden: move focus to the visible one
      if (fromSwitch) {
        const visible = switches.find((sw) => sw.offsetParent !== null);
        const btn = visible && visible.querySelector('[data-view="' + (on ? 'interactive' : 'classic') + '"]');
        if (btn) btn.focus({ preventScroll: true });
      }
      current = -1;
      update();
    };
    switches.forEach((sw) => sw.querySelectorAll('[data-view]').forEach((b) => {
      b.addEventListener('click', () => setView(b.dataset.view === 'interactive', true));
    }));
    syncSwitches();
    if (isOn()) armReveal();

    /* One-time nudge on the switch in the Classic view: once per page load, only for readers
       who have never used the switch, when it is fully on screen, never with reduced motion */
    // ?nudge replays it even after the switch was used (handy for checking the animation)
    let used = false;
    try { used = window.localStorage.getItem(KEY) !== null; } catch (e) { /* private mode */ }
    if (new URLSearchParams(window.location.search).has('nudge')) used = false;
    if (!used && !isOn() && !reduce.matches && 'IntersectionObserver' in window) {
      const sw = bar.querySelector('.ix-switch');
      const stopHint = () => bar.classList.remove('ix-hint');
      const nudge = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        nudge.disconnect();
        window.setTimeout(() => {
          if (isOn()) return;
          bar.classList.add('ix-hint');
          window.setTimeout(stopHint, 4600);
        }, 700);
      }, { threshold: 1 });
      nudge.observe(sw);
      sw.addEventListener('pointerenter', stopHint);
      sw.addEventListener('focusin', stopHint);
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', () => {
      measure();
      update();
    });

    /* ---------- Components (generic, driven by data-ix) ---------- */

    /* steps: range input; [data-step=k] gets .is-on when k <= value and .is-current when k == value */
    root.querySelectorAll('[data-ix="steps"]').forEach((el) => {
      const range = el.querySelector('input[type="range"]');
      const items = Array.from(el.querySelectorAll('[data-step]'));
      const max = Number(range.max);
      let timer = null;
      const set = (n) => {
        items.forEach((it) => {
          const s = Number(it.dataset.step);
          it.classList.toggle('is-on', s <= n);
          it.classList.toggle('is-current', s === n);
        });
        range.value = String(n);
        const label = el.querySelector('li.is-current strong');
        if (label) range.setAttribute('aria-valuetext', n + ' of ' + max + ': ' + label.textContent);
      };
      const stop = () => { if (timer) { clearInterval(timer); timer = null; } };
      range.addEventListener('input', () => { stop(); set(Number(range.value)); });
      set(Number(range.value));
      if (el.hasAttribute('data-autoplay') && !reduce.matches && 'IntersectionObserver' in window) {
        const io = new IntersectionObserver((entries) => {
          if (!entries.some((en) => en.isIntersecting)) return;
          io.disconnect();
          let n = 1;
          set(n);
          timer = setInterval(() => {
            n += 1;
            set(n);
            if (n >= max) stop();
          }, 1100);
        }, { threshold: 0.6 });
        io.observe(el);
      }
    });

    /* tabs: [data-tab] buttons; [data-show="a b"] parts are shown for the listed tabs */
    root.querySelectorAll('[data-ix="tabs"]').forEach((el) => {
      const buttons = Array.from(el.querySelectorAll('[data-tab]'));
      const parts = Array.from(el.querySelectorAll('[data-show]'));
      const set = (v) => {
        buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === v)));
        parts.forEach((p) => p.classList.toggle('is-on', p.dataset.show.split(' ').includes(v)));
        el.dataset.current = v;
      };
      buttons.forEach((b) => b.addEventListener('click', () => set(b.dataset.tab)));
    });

    /* boundary: "ask the compiler" for a Contracts / Impl / Host project graph */
    root.querySelectorAll('[data-ix="boundary"]').forEach((el) => {
      const [from, to] = el.querySelectorAll('select');
      const msgs = Array.from(el.querySelectorAll('[data-msg]'));
      const demo = el.querySelector('[data-demo-note]');
      const edge = el.querySelector('.ix-check-edge');
      const demoEdges = new Set(Array.from(el.querySelectorAll('[data-edge]')).map((e) => e.dataset.edge));
      const pick = (sel) => {
        const o = sel.options[sel.selectedIndex];
        return { name: o.value, kind: o.dataset.kind, feature: o.dataset.feature };
      };
      const rule = (a, b) => {
        if (a.name === b.name) return 'self';
        if (b.kind === 'host') return 'to-host';
        if (a.kind === 'host') return 'host';
        if (a.kind === 'contracts') return 'from-contracts';
        if (b.kind === 'contracts') return a.feature === b.feature ? 'own-contracts' : 'other-contracts';
        return 'impl-impl';
      };
      const box = (name) => {
        const r = el.querySelector('[data-node="' + name + '"]');
        const x = Number(r.getAttribute('x'));
        const y = Number(r.getAttribute('y'));
        return { cx: x + Number(r.getAttribute('width')) / 2, top: y, bottom: y + Number(r.getAttribute('height')), el: r };
      };
      const run = () => {
        const a = pick(from);
        const b = pick(to);
        const key = rule(a, b);
        let verdict = '';
        msgs.forEach((m) => {
          const on = m.dataset.msg === key;
          m.hidden = !on;
          if (on) verdict = m.dataset.verdict || '';
          m.querySelectorAll('[data-fill="from"]').forEach((f) => { f.textContent = a.name; });
          m.querySelectorAll('[data-fill="to"]').forEach((f) => { f.textContent = b.name; });
        });
        if (demo) demo.hidden = !demoEdges.has(a.name + '>' + b.name);
        el.querySelectorAll('[data-node]').forEach((n) => n.classList.remove('is-from', 'is-to'));
        if (key === 'self') { edge.setAttribute('d', ''); return; }
        const p = box(a.name);
        const q = box(b.name);
        p.el.classList.add('is-from');
        q.el.classList.add('is-to');
        let d;
        if (p.top === q.top) {
          const lift = 40 + Math.abs(p.cx - q.cx) * 0.15;
          d = 'M' + p.cx + ' ' + p.top + ' Q' + (p.cx + q.cx) / 2 + ' ' + (p.top - lift) + ' ' + q.cx + ' ' + q.top;
        } else if (p.top < q.top) {
          d = 'M' + p.cx + ' ' + p.bottom + ' L' + q.cx + ' ' + q.top;
        } else {
          d = 'M' + p.cx + ' ' + p.top + ' L' + q.cx + ' ' + q.bottom;
        }
        edge.setAttribute('d', d);
        edge.setAttribute('class', 'ix-check-edge ' + (verdict === 'allowed' ? 'e-teal' : 'e-claret'));
        edge.setAttribute('marker-end', 'url(#' + (verdict === 'allowed' ? 'ix-arrow-teal' : 'ix-arrow-claret') + ')');
      };
      from.addEventListener('change', run);
      to.addEventListener('change', run);
      run();
    });

    measure();
    update();
  }
}
