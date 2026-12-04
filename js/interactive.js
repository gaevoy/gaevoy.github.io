/* Interactive article: reading progress, section nav, reveal, Present mode, components.
   Loaded last in <body> by _layouts/default.html for layout: interactive.
   It never adds article text: it only toggles classes and attributes on server-rendered HTML. */
{
  const root = document.querySelector('[data-ix-root]');
  if (root) {
    const doc = document.documentElement;
    const body = document.body;
    doc.classList.add('ix-js');

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const bar = root.querySelector('.ix-bar');
    const deck = root.querySelector('.ix-deck');
    const slides = Array.from(deck.children).filter((el) => el.classList.contains('ix-slide'));
    const nav = root.querySelector('.ix-sections');
    const track = nav.querySelector('.ix-sections-track');
    const links = Array.from(nav.querySelectorAll('a'));
    const modeBtn = bar.querySelector('.ix-mode');
    const prevBtn = bar.querySelector('.ix-prev');
    const nextBtn = bar.querySelector('.ix-next');
    const countNow = bar.querySelector('.ix-count-now');
    const fill = bar.querySelector('.ix-fill');
    const last = slides.length - 1;
    let current = -1;

    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const behavior = () => (reduce.matches ? 'auto' : 'smooth');
    const isPresent = () => doc.classList.contains('ix-present');

    const measure = () => {
      body.style.setProperty('--ix-bar-h', bar.offsetHeight + 'px');
      body.style.setProperty('--ix-nav-h', nav.offsetHeight + 'px');
    };

    /* Tables: label cells so they can stack into rows on phones */
    root.querySelectorAll('.ix-body table').forEach((table) => {
      const heads = Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent.trim());
      table.querySelectorAll('tbody tr').forEach((tr) => {
        Array.from(tr.children).forEach((td, i) => {
          if (heads[i]) td.setAttribute('data-label', heads[i]);
        });
      });
    });

    /* Two-column grid: each component sits beside the text it follows, sticky until the next one */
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
        f.el.style.gridRow = f.start + ' / ' + end;
      });
    });

    /* Reveal sections as they enter the viewport; visible by default, once revealed stays revealed */
    const reveal = (s) => s.classList.remove('ix-pending');
    let revealer = null;
    if (!reduce.matches && 'IntersectionObserver' in window) {
      revealer = new IntersectionObserver((entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            reveal(e.target);
            revealer.unobserve(e.target);
          }
        });
      }, { rootMargin: '0px 0px -12% 0px' });
      slides.forEach((s) => {
        s.querySelectorAll(':scope > .post-header, :scope > .ix-body > *').forEach((el, i) => {
          el.style.setProperty('--ix-i', Math.min(i, 8));
        });
        if (s.getBoundingClientRect().top > window.innerHeight * 0.88) {
          s.classList.add('ix-pending');
          revealer.observe(s);
        }
      });
    }

    /* Current section */
    const setCurrent = (i) => {
      if (i === current) return;
      current = i;
      links.forEach((a, k) => {
        if (k === i) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
      slides.forEach((s, k) => s.classList.toggle('is-current', k === i));
      countNow.textContent = String(i + 1);
      prevBtn.disabled = i === 0;
      nextBtn.disabled = i === last;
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
      slides.forEach((s, i) => {
        if (s.getBoundingClientRect().top <= line) idx = i;
      });
      return idx;
    };
    const presentIndex = () => clamp(Math.round(deck.scrollLeft / Math.max(1, deck.clientWidth)), 0, last);

    const update = () => {
      let p;
      if (isPresent()) {
        setCurrent(presentIndex());
        const max = deck.scrollWidth - deck.clientWidth;
        p = max > 0 ? deck.scrollLeft / max : 0;
      } else {
        setCurrent(readingIndex());
        const r = deck.getBoundingClientRect();
        const span = r.height - window.innerHeight + bar.offsetHeight;
        p = span > 0 ? (bar.offsetHeight - r.top) / span : 1;
      }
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

    /* Navigation */
    const goTo = (i, smooth = true) => {
      i = clamp(i, 0, last);
      if (isPresent()) {
        deck.scrollTo({ left: i * deck.clientWidth, behavior: smooth ? behavior() : 'auto' });
      } else {
        slides[i].scrollIntoView({ block: 'start', behavior: smooth ? behavior() : 'auto' });
      }
    };

    const setMode = (present) => {
      if (present === isPresent()) return;
      const i = present ? readingIndex() : presentIndex();
      doc.classList.toggle('ix-present', present);
      modeBtn.setAttribute('aria-pressed', String(present));
      modeBtn.textContent = present ? modeBtn.dataset.labelPresent : modeBtn.dataset.labelRead;
      measure();
      current = -1;
      if (present) {
        slides.forEach(reveal);
        deck.scrollLeft = i * deck.clientWidth;
        slides[i].scrollTop = 0;
        deck.focus({ preventScroll: true });
      } else {
        slides.forEach((s) => { s.scrollTop = 0; });
        slides[i].scrollIntoView({ block: 'start' });
      }
      setCurrent(i);
      update();
    };

    modeBtn.addEventListener('click', () => setMode(!isPresent()));
    prevBtn.addEventListener('click', () => goTo(current - 1));
    nextBtn.addEventListener('click', () => goTo(current + 1));

    document.addEventListener('keydown', (e) => {
      if (!isPresent() || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.target.closest && e.target.closest('input, select, textarea, [contenteditable]')) return;
      let i = null;
      switch (e.key) {
        case 'ArrowRight': case 'PageDown': i = current + 1; break;
        case 'ArrowLeft': case 'PageUp': i = current - 1; break;
        case 'Home': i = 0; break;
        case 'End': i = last; break;
        case 'Escape': e.preventDefault(); setMode(false); return;
        default: return;
      }
      e.preventDefault();
      goTo(i);
    });

    /* In-page links (section nav, #anchors in text) move the deck in Present mode */
    root.addEventListener('click', (e) => {
      const a = e.target.closest('a[href^="#"]');
      if (!a || !isPresent()) return;
      const target = document.getElementById(decodeURIComponent(a.hash.slice(1)));
      const slide = target && target.closest('.ix-slide');
      if (!slide) return;
      e.preventDefault();
      goTo(slides.indexOf(slide));
    });

    window.addEventListener('scroll', onScroll, { passive: true });
    deck.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', () => {
      measure();
      if (isPresent() && current >= 0) deck.scrollLeft = current * deck.clientWidth;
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
