---
name: interactive-article
description: Give an existing gaevoy.com post (Jekyll Markdown in _posts/) a second, interactive view at the same URL with the same text - layout: interactive with a Classic/Interactive switch (Classic is the default and looks like a normal post), and in the Interactive view a reading-progress bar, sticky section nav and 3-6 components built from the post's own facts. Use when asked to make a post interactive or build interactive diagrams/explainers for a post.
---

# Interactive article (gaevoy.com)

An interactive post is the **same Markdown post** with `layout: interactive` and a few
`{% include %}` lines. The layout splits the rendered Markdown into one `<section>` per H2
on the server (Liquid), so the HTML holds every word and JavaScript only changes layout.

One page, two views, toggled by a **Classic / Interactive** switch:

- **Classic** (default, and the only view without JS): looks exactly like `layout: post`,
  plus one row above the title with the right-aligned switch. That row is the same
  `.ix-bar` as in Interactive and spans the same width, so the switch stays at the same
  spot in both views (`check.mjs` asserts it). Each button has a generic hover/focus tooltip
  (`ix_view_tips` in `_config.yml` overrides it), so it fits every post. Readers who have
  never used the switch get a one-off nudge in Classic: sheen + two soft ring pulses on
  Interactive and its tooltip shown for ~3 s (so phones see it too). Never with reduced
  motion; `?nudge` in the URL replays it for checking.
- **Interactive** (`html.ix-on`): sticky bar with progress and the switch, sticky section
  nav at the bottom, reveal-on-scroll, components, two columns from 1100px; comments
  (Giscus/Disqus) span the full layout width.

The reader's choice is stored in `localStorage["article-view"]` and applies to every
interactive post; `?view=interactive` or `?view=classic` overrides it for one visit. An
inline script in `default.html` applies it before first paint. Switching keeps the
paragraph being read in the same place on screen. Labels and tooltips can be changed in `_config.yml`:
`ix_view_labels: [Classic, Interactive]`, `ix_view_tips: ["...", "..."]`.

The switch, its tooltips and the nudge are shared by every interactive post: never
restyle or reword them per post. Per-post work is only front matter, components and
`css/ix/<slug>.css`.

Worked example: `_posts/2026-06-30-modular-monolith-dotnet-enforcing-boundaries-dependency-inversion.md`
with its components in `_includes/ix/modular-monolith/` and CSS in `css/ix/modular-monolith.css`.

## Building blocks (already in the repo)

| File | Role |
|---|---|
| `_layouts/interactive.html` | Wraps `layout: default`; H1 + meta + tags, view switch, one `<section>` per H2, sticky bar, bottom section nav, comments |
| `css/interactive.css` | Tokens (light + `body.dark`), switch, bar, nav, reveal, 2-column grid, component primitives; all interactive rules under `.ix-on` |
| `js/interactive.js` | View switch, progress, current section, reveal, table labels, generic components (`data-ix`) |
| `_layouts/default.html` | Inline script that applies the stored view before first paint; links the CSS/JS above (and `ix_css`) only for `layout: interactive` |
| `_includes/seo.html` | Open Graph + BlogPosting JSON-LD for every post (in `default.html` head) |
| `_includes/post-comments.html` | Giscus/Disqus block shared by `post` and `interactive` layouts |
| `scripts/seo-diff.mjs` | Before/after parity check with JavaScript disabled |
| `scripts/check.mjs` | Headless checks + screenshots at 1280x800 and 390x844, both views, both themes |

Bump `?v=N` on `interactive.css` / `interactive.js` in `_layouts/default.html` when you change them.

## Workflow

1. **Read the post** in full. List its H2s (each becomes a section in the nav) and the facts that a
   component could make clearer. If the post has no H2s, or which components fit is a real
   judgement call, ask the user before building.
2. **Baseline first**, before editing anything (the post still has `layout: post`):
   ```bash
   S=<scratchpad>; jekyll build -d $S/site-before -q
   cp $S/site-before/<url path of the post> $S/before.html
   ```
   If the post was already edited, build HEAD in a worktree instead:
   `git worktree add $S/base HEAD && (cd $S/base && jekyll build -d $S/site-before -q)`.
   Jekyll isn't preinstalled in cloud sessions: `gem install jekyll jekyll-paginate jekyll-sitemap kramdown-parser-gfm`.
3. **Front matter**: change only `layout`, and add
   ```yaml
   layout: interactive
   ix_labels: ["Black Hole", "Feature modules"]   # 2 short progress end labels: old state -> new state
   ix_nav: ["Intro", "Problem", "Solution", "Compare", "Takeaways", "Links"]  # intro first, then one per H2, 1-2 words
   ix_css: /css/ix/<slug>.css?v=1                  # only if the components need their own CSS
   image: /img/...                                 # if the post has a main image (og:image, JSON-LD)
   ```
   Keep `title`, `description`, `tags`, `date`, comments flags as they are. Add
   `last_modified_at: YYYY-MM-DD` only if the text really changed (feeds JSON-LD `dateModified`).
4. **Components** (3-6) in `_includes/ix/<slug>/<name>.html`, inserted into the Markdown as
   `{% include ix/<slug>/<name>.html %}` on its own line with a blank line before and after.
   Rules below.
5. **Verify** (all three, then fix and repeat):
   ```bash
   jekyll build -d $S/site-after -q && cp $S/site-after/<url path> $S/after.html
   node .claude/skills/interactive-article/scripts/seo-diff.mjs $S/before.html $S/after.html
   node .claude/skills/interactive-article/scripts/check.mjs $S/site-after <url path> $S/shots
   ```
   `check.mjs` covers: sideways scroll, overlapping or cut-off SVG/bar labels, tap targets,
   console errors, Classic showing nothing interactive, the switch at the same spot in both
   views, the reader keeping their place when switching both ways, focus after switching,
   the choice surviving a reload, and every tab, slider stage and checker pair.
   Then **look** at `$S/shots/*-fig-*.png` (every component, phone and desktop, light and
   dark) and `*-classic-*.png` / `*-interactive-*.png`: Classic must look like the plain
   post; your eyes catch ugly spacing and unreadable text that scripts miss.
   External CDNs (Mermaid, Font Awesome, comments) may be blocked in the sandbox: Mermaid
   then shows its source block in screenshots, which is expected.
6. **Reply**: which components and where, anything removed, SEO elements missing from the
   post (no main image, no `description`, ...), and the check results. For a local preview
   (`jekyll serve`), `?view=interactive` opens the Interactive view and `?nudge` replays the
   switch animation (it never plays again once the switch was used in that browser).

## SEO rules (never break)

- Do not touch article text: every heading (same words, same order), paragraph, list,
  table, quote, code block, link (same href, same anchor text) and image (same alt) stays
  in the Markdown exactly. `seo-diff.mjs` must print `SEO parity: OK`.
- Exactly one H1 (the layout prints `page.title`). Every H2 becomes a `<section>`.
- Never add article text with JavaScript, never hide it (`display:none`, `hidden`) in either
  view. Only components, bar and section nav are view-specific. Components repeat facts;
  they never replace text.
- `<title>`, meta description, canonical, keywords come from `default.html` and stay
  identical; `seo.html` adds OG and JSON-LD (author and publisher: Volodymyr Gaevoy).
- Components go **after `<!--more-->`**: everything before it lands in the homepage excerpt
  and the RSS description (first 50 words, HTML stripped).
- Only facts from the post. No invented numbers, results, error codes, quotes or case studies.
  Example values must be labelled "Example settings".
- Report any HTML comments, editor notes or placeholders in the post (`<!--more-->` is the
  excerpt marker: keep it).

## Component rules

- Root: `<figure class="ix-fig" ... aria-labelledby="...">` starting at column 0 (the
  `ix-fig` class is what hides a component in Classic and places it in the side column), with a
  `<p class="ix-fig-title">` and, if useful, `<p class="ix-fig-lead">`. No blank lines and no
  4-space indentation inside an include (kramdown would turn them into code blocks).
- **The HTML is the default state**: it must read correctly with JS off (`seo-diff` loads
  the page with JS disabled). Mark default tabs/steps with `is-on` / `is-current` /
  `aria-pressed="true"` in the markup.
- SVG: `role="img"` + `<title id>` describing what it shows; `viewBox` sized so 11-12px
  labels stay readable at 340px wide; colours via classes (`n-contracts`, `n-impl`,
  `n-host`, `n-old`, `n-ghost`, `t-on`, `t-ink`, `t-mute`, `e-line`, `e-teal`, `e-claret`,
  `e-flow`), never hard-coded colours that break dark mode.
- IDs must be unique on the page: prefix with a component short name (`ix-bnd-...`).
- Never two includes back to back. On laptops the first component of a section is sticky
  beside the whole section start, the next ones beside the paragraph they follow.
- Tap targets >= 44px; use `<button>`, `<select>`, `<input type=range>` (keyboard works).
- Animations: complete at rest, CSS only, and covered by the reduced-motion block.

### Generic behaviours (`data-ix`, no JS to write)

**Steps / timeline** - a range input; every `[data-step=k]` gets `.is-on` when k <= value
and `.is-current` when k == value (dimmed otherwise). `data-autoplay` replays 1..N once
when it scrolls into view. Put all steps in an `<ol class="ix-steps-list">` so the
explanations are in the HTML.
```html
<figure class="ix-fig" data-ix="steps" data-autoplay aria-labelledby="ix-x-title">
<p class="ix-fig-title" id="ix-x-title">...</p>
<svg viewBox="0 0 340 240" role="img" aria-labelledby="ix-x-svg"><title id="ix-x-svg">...</title>
<g data-step="1" class="is-on">...</g><g data-step="2" class="is-on">...</g></svg>
<label for="ix-x-range">Stage</label>
<input type="range" id="ix-x-range" min="1" max="2" step="1" value="2">
<ol class="ix-steps-list">
<li data-step="1" class="is-on"><strong>Title.</strong> <span class="ix-step-detail">Detail.</span></li>
<li data-step="2" class="is-on is-current"><strong>Title.</strong> <span class="ix-step-detail">Detail.</span></li>
</ol>
</figure>
```

**Tabs / toggles / explorer / decision helper** - `[data-tab=v]` buttons; any element with
`data-show="v1 v2"` is shown only for those tabs (SVG groups, notes, badges).
```html
<figure class="ix-fig" data-ix="tabs" aria-labelledby="...">
<div class="ix-seg" role="group" aria-label="..."><button type="button" data-tab="a" aria-pressed="true">A</button><button type="button" data-tab="b" aria-pressed="false">B</button></div>
<g data-show="a" class="is-on">...</g><g data-show="b">...</g>
<p class="ix-note is-on" data-show="a">...</p><p class="ix-note" data-show="b">...</p>
</figure>
```

**Boundary checker** - two `<select>`s whose options carry `data-kind`
(`contracts|impl|host`) and `data-feature`; messages `<p data-msg=key data-verdict=allowed|blocked>`
with `<code data-fill="from|to">`; SVG nodes `<rect data-node=name>`, existing references
as `<path data-edge="A>B">`, and one `<path class="ix-check-edge">`. See
`_includes/ix/modular-monolith/boundary.html`. Fits any Contracts/Impl/Host post.

New kinds of behaviour go into `js/interactive.js` as another generic `data-ix` block,
never as inline `<script>` in the post.

### What to build (pick what fits the post)

- Hero diagram after `<!--more-->` showing the core idea (before -> after)
- Timeline/steps for anything that accumulates or happens in order
- Explorer (tabs) over the items of a list or table; the table stays in the text
- Decision helper: toggles that highlight which options from the post fit
- Checker/simulator for a rule the post states ("the compiler says no")
- Planner with segmented controls and a live summary, pre-filled and labelled "Example settings"

Skip components for sections that are already lists of links or takeaways.

## Design

- The blog's own look: Lato 900 headings, Merriweather body, site header/nav/footer, dark
  mode via `body.dark` (`js/theme-selector.js`). Components use Lato.
- Tokens in `css/interactive.css`: `--ix-teal` (new, allowed, positive),
  `--ix-claret` (warning, blocked, the old pain), `--ix-old`, `--ix-card`, `--ix-rule`,
  plus the post's own diagram colours (`--ix-contracts/impl/host` match the Mermaid diagram).
- Text column stays the blog measure (46rem); from 1100px components ride in a sticky right
  column, below that they sit inline. Cards: `--ix-card`, 1px `--ix-rule`, 10px radius.
- No emoji, purple gradients, uppercase eyebrows or "01/02/03" numbering.

## Pitfalls already hit (don't repeat)

- The theme styles bare `p` and `li` (large size, 2.25rem line-height) and `code`. They leak
  into components; `.ix-fig p, .ix-fig li` resets them, so keep component text inside
  `.ix-fig` and check `*-fig-*.png` for oversized text.
- Never put `clip-path` or `overflow: hidden` on `.ix-bar`, `.ix-switch` or their buttons:
  the tooltips hang below the bar and get cut off. The bar's full-width background is a
  `border-image` for that reason; the sheen has its own clipped `.ix-sheen` span.
- `100vw` widths cause sideways scroll (scrollbar width). Full-bleed backgrounds use
  `border-image` outset or a box-shadow + clip-path (bottom nav only); layout widths use
  `100cqw` (`.post` is a size container for this layout).
- `position: sticky` never leaves the element's parent box, and a grid item's parent is the
  whole section, not its grid rows. So `js/interactive.js` wraps each component in an
  `.ix-aside` box spanning its rows; without it, the first component of a section stays
  stuck to the end and the next one slides over it. Select text rows with
  `.ix-body > :not(.ix-fig):not(.ix-aside)`. A component taller than the text beside it
  stretches its rows and leaves a gap in the text column: include it a paragraph earlier
  or make it shorter.
- Mermaid, Font Awesome and the comment widgets load from CDNs that the sandbox blocks: the
  Mermaid source shows as code, and icon links (like `.theme-switcher`) have zero size, so
  click them with `el.click()` in `page.evaluate`, not `page.click`.
- In Playwright, `locator.click()` and `locator.focus()` scroll the element into view first.
  To test that switching keeps the reader's place mid-article, click with `el.click()`.
- The scripts load Playwright through `createRequire`, because ESM `import` doesn't find a
  global install.
