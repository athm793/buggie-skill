# Buggie — Phase 2.7 UI/UX quality sweep

Part of `/buggie` (`~/.claude/commands/buggie.md`). Executed by `ux-auditor`; the main thread reads it only when running `--ux`/`--ui` solo.
Related: the tell catalog is `appendix-a-slop.md` in this folder.

## Phase 2.7 — UI/UX quality sweep: consistency · motion · navigation · implementation

Runs in full/`--ui`. Standalone with `--ux`. This phase catches the polish-level defects a code scan can't see and a rushed build ships anyway. **Ground truth is THIS PROJECT's own declared standards** (its `CLAUDE.md`, design tokens, existing components — detected in Phase 0) plus what the app itself does consistently elsewhere. Buggie's own taste applies only under `--house-style`, and always as a **proposal**, never an auto-rewrite of intentional design. Every finding here still needs **evidence** — a measured computed style, a screenshot delta, a console warning, a failed navigation — not a vibe. Repetitive LOWs are grouped and counted.

Two internal rules for this whole phase:
- **Establish the app's own baseline first.** Sample 3–5 "reference" surfaces the app clearly gets right, and derive its de-facto system (spacing scale, radius, shadow, primary button, transition duration/easing, icon style). Then a "consistency" finding is a **measured deviation from the app's own norm**, not from buggie's preference. This keeps false positives down and respects intentional design.
- **Reduced-motion is sacred.** Any motion finding is checked against `prefers-reduced-motion`. Motion that *should* exist may legitimately be absent when reduced-motion is emulated; motion that ignores reduced-motion is itself a finding.

### 2.7·M — Measure the surface, and generate the checklist from the DOM (run this before anything else)

The rest of this phase says "measure, don't eyeball" but supplies nothing to measure with, and a hand-written
checklist always omits the control you didn't notice. Both are fixed by one instrument.

**Install the probe** — `~/.claude/buggie/scripts/ui-probe.js`. Copy it into the app's own static dir (gitignore it)
and inject a **same-origin `<script src>` tag**, not `eval` — any app with a sane CSP blocks `unsafe-eval`, and the
tag route needs no exception. A reload wipes `window.__AUDIT`, so re-inject after every navigation. It scopes itself
to the open drawer/modal if there is one, else the visible view. Twelve checks, each mapping to one standard:

| method | measures | standard |
|---|---|---|
| `dead()` | container padding-box vs union bbox of children; flags `lone` (one child, void beside it) and `grow` | no dead space — fill it or shrink it |
| `soft()` | computed background alpha strictly between 0 and 1 on pill/chip/badge/tag/status/dot | solid status fills, never a translucent wash |
| `digits()` | leaf nodes containing digits without `tabular-nums`/`tnum` | numbers don't jitter as they change |
| `natives()` | un-enhanced native `<select>` (test the enhancement marker, not "any select") | on-design controls only |
| `tables()` | `<thead>` count vs max body cells; ALL-CAPS/tracking on `th`; `aria-sort`/caret; width hints | header parity · sentence case · every column sortable |
| `overflow()` | `scrollWidth > clientWidth` where overflow is visible | no horizontal overflow |
| `feedback()` | walks every stylesheet for `:hover`/`:active` rules, then `matches()` each interactive node | every control has hover + press |
| `titles()` | native `title=` where the app's tooltip component should be | tooltips, not native chrome |
| `shadows()` | `box-shadow` on anything not inside a genuinely floating layer | flat cards; elevation only for overlays |
| `tells()` | emoji glyphs, AI-purple gradients, coloured side-rails, pulsing "live" dots | anti-vibe-coded (feeds 2.7·VC) |
| `cls()` | numeric content that can grow its box; wrapping where it should truncate | reserve space, truncate don't wrap |
| `fit()` | controls whose label wraps, text clipped with no ellipsis, truncation with no way to read the full text, numbers that wrap, mid-word breaks, heading orphans | 2.7h — text fits its slot |
| `variants()` | per role (button, input, select, tab, badge, card, link, heading, table): distinct computed looks, and the React component behind each | 2.7g — one look per role |
| `brand()` | untouched browser/framework defaults, colours, radii and fonts outside the brand tokens | 2.7g — nothing unbranded |
| `qol()` | the measurable quality-of-life gaps (unnamed icon buttons, wrong input types, no autocomplete, forms Enter can't submit, long tables with no pager/search, values with no copy, relative dates with no absolute, destructive actions to verify) | 2.7i |
| `enumerate()` | **every interactive node in document order** | this output *is* the checklist |

**Configure it for the app first.** Set `window.__AUDIT_CONFIG` before injecting: the app's overlay selector, its enhanced-select marker, extra floating layers, and above all `tokens` (brand colours, radii, fonts from the project's design file). Without tokens, `brand()` can still find browser and framework defaults but cannot say what is off-brand.

**VERIFY THE INSTRUMENT BEFORE YOU TRUST IT.** On the first surface, hand-check a sample of hits in every category.
A probe that reports "149/149 controls fail" is measuring itself, not the app, and a run built on it produces a
report of fictional findings — the most expensive failure mode in this whole skill. Known traps, already handled in
the shipped probe and worth re-reading before extending it: focus rings can't be probed by `.focus()` (`:focus-visible`
needs a focused browser *window*); text wrapping is `Range.getClientRects().length`, never `scrollHeight/lineHeight`
(padding inflates it); an enhanced select usually keeps its native node alive; visually-hidden (`clip: rect(0,0,0,0)`)
nodes are not visible controls; disabled controls legitimately have no `:hover`. Found while building `fit()` and
`variants()`: a container of controls (a tab bar, a table cell holding a pill) must not be judged as one control; an
inline checkbox or padded pill sits a few pixels off the text's line and is not a second line (cluster line tops with a
half-line tolerance); `role=tab` buttons belong to the tab family, not the button family.

**Generate the checklist, then work it.** Run `enumerate()` **and write `checklist/<surface>.md` to disk before a
single edit.** Machine-generated, so it cannot skip the control you never saw — the tab titles, the search input, the
page-size dropdown, the pagination footer. Mark each `[ ]` pending → `[x]` clean → `[!]` filed → `[~]` fixed.

**A control is not ticked until what it OPENS has its own scan record.** Opening a modal/drawer/popover creates a new
surface: re-inject, re-run `snapshot()` scoped to it, and give it its own checklist. A button that looks right and
opens an unstyled panel is not done. Each checklist line that opens something carries `-> child <id>`, and an
**unresolved child is a hard blocker on closing the parent.**

**Prove the sweep was exhaustive — as a set difference computed twice, not as diligence.** On claiming a surface done,
re-run `enumerate()` on the *fixed* surface and key on **label + role, not selector** (selectors move when you edit):

- `after \ checklist` → controls that exist now and were never audited. Must be empty, or appended and swept.
- `checklist \ after` → controls that vanished. Each must be a deliberate, logged removal.

State-dependent controls (a bulk bar that exists only when rows are selected, an error-state retry) are covered
because you re-run `enumerate()` *inside* each state and append them as `S07.041@bulk`, `S07.042@error`.

**Numbers first, screenshot second.** Run `snapshot()` and save it verbatim *before* looking. The eye anchors on
whatever is prettiest and stops looking; the screenshot then adds only what numbers can't express — rhythm,
alignment, hierarchy, icon quality, copy tone. And screenshots do not survive a context compaction, which is exactly
why the saved `scan/*.json` is the durable evidence. **No finding may rest solely on "the screenshot showed it."**

### 2.7·VC — The "vibe-coded" tell sweep (run after 2.7·M — it's the #1 reason apps look AI-made)

**Why this exists:** telling a model "don't make it look AI-generated" does not work — it's not an actionable signal. This sweep works because it converts each tell into a **mechanical detection** (a grep pattern or a measured computed style) and a **concrete, project-anchored replacement**. You are not asking for taste; you are finding `from-purple-500 to-blue-500` at a specific line and swapping it for the brand token. That is why this catches what repeated prompting misses.

**Step 1 — Establish the brand anchor (the root cause).** The reason AI output looks generic is the *absence of a defined brand*, so the model falls back to framework defaults. Detect whether this project has:
- **One** primary brand color that is **not** default violet/indigo (`#8b5cf6`/`#7c3aed` family).
- A deliberate type pairing (not Inter-as-the-only-font, not the Space-Grotesk+Instrument-Serif combo).
- A chosen radius / shadow / spacing scale (tokens, not blanket `rounded-2xl` + glow).
- A deliberate light/dark stance (not an accidental permanent dark theme).
If any is missing, that is the **top finding of the whole run** (Category: consistency, HIGH) — because every downstream tell flows from it. The cure is to *define* one; under `--fix` (with approval) buggie can seed a `DESIGN.md`/token set from a real reference system (the `awesome-design-md` approach) so the model has something concrete to build against instead of defaults.

**Step 2 — Run the AI-slop tells catalog (Appendix A).** **Prefer the deterministic scanner** — run `node ~/.claude/buggie/scripts/slop-scan.mjs <scope> --json` (see §Automated scanners); it returns every tell hit with file:line so you don't rely on remembering to grep. Then inspect computed styles live for the ones a scanner can't see (measured color hue, glow, layout skeleton). Report every hit as a `UI` finding (Category: consistency) with the detected evidence and the anchored cure. Group repeats and count them. Under `--fix`, replace each tell with the project's brand-anchored token — never with another generic default, and never by inventing a component that isn't in this project.

**Guardrail:** these are the *defaults* the model reached for, not necessarily mistakes — if the project has *deliberately* chosen (e.g.) a dark-only theme or an all-caps eyebrow style and its standards declare it, that is intentional design, not a tell. Confirm against the project's declared standards before flagging; the target is *unowned defaults*, not owned decisions.

### 2.7a — Visual & component consistency (Category: consistency)
Using `preview_inspect` (exact computed styles — never eyeball) across routes and repeated components:
- **Token/style drift:** the same logical element rendered with different padding, margin, font-size/weight, line-height, `border-radius`, `box-shadow`, or color across places it should match. Report the measured values and the two locations.
- **Ad-hoc values off the scale:** hardcoded colors/spacings/shadows that don't match the project's token set or its de-facto scale (e.g. a `13px` gap in a `4/8/12/16` system, a raw hex where a token exists).
- **Duplicate/variant components:** two implementations doing the same job differently (two button styles, two date pickers, two modal shells, two "pill" renderers) — a maintainability + consistency trap; point at both and name the canonical one.
- **Icon/style mixing:** stroke vs filled icons mixed, emoji glyphs where the app uses SVG, inconsistent icon sizes/weights.
- **Alignment / rhythm:** misaligned baselines, inconsistent control heights in a row, uneven grid gutters, off-grid elements — measured, not guessed.
- **Dead space & layout economy:** a bordered container measurably wider/taller than its content with nothing filling it, or a lone control pinned to a far edge with a void beside it — measure container vs content box with `preview_inspect`. (Enforce the project's own density rules if it declares them.)
- **Text/formatting consistency:** casing convention drift in headers/labels/buttons, inconsistent number/date/currency formatting for the same value class, tabular-vs-proportional digit jitter on live-updating numbers.

### 2.7b — Motion & animation (Category: motion)
- **Missing feedback:** interactive controls (buttons, rows, cards, tabs, menu items) with **no hover and no active/press transition** — inspect computed `transition`/`transition-property`; a control that reads as dead. Report per control class, grouped.
- **Missing state motion:** overlays (modal/drawer/menu/popover/tooltip) that **mount/unmount instantly**; expand/collapse (accordion, row detail) that snaps; list add/remove with **no exit animation** on dismiss/delete; **no route/page transition** where the app otherwise animates; **no skeleton/loading motion** on data fetch. Verify by triggering the interaction and watching for a transition via `preview_eval` (observe class/style changes) + before/after screenshots.
- **Broken animation:**
  - **Ignores reduced-motion** — emulate `prefers-reduced-motion: reduce` (DevTools emulation via `preview_eval`/CDP if available; otherwise inspect the code for the `@media`/`useReducedMotion()` guard and report as UNVERIFIED if it can't be exercised) and confirm motion neutralizes. Motion that still fires is a finding.
  - **Causes layout shift (CLS):** animating `width/height/top/left/margin` instead of `transform/opacity`; content that jumps as an element animates in. Cross-check with the CLS/perf signals.
  - **Jank / never completes / flicker:** an element stuck mid-animation, a flash-of-unstyled or double-mount flicker, a spinner that animates forever with no resolution, a transition that stutters (long-frame during interaction).
  - **Libraries fighting:** a motion lib animating a node a drag/DnD lib (dnd-kit, etc.) also transforms → the dragged node jitters; or two systems (CSS transition + JS animation) applied to the same property. Detect by inspecting who owns `transform` during the interaction.
  - **Instant unmount:** an entrance animation with no matching exit (element pops out with no `AnimatePresence`/leave transition).
- **Consistency of motion:** wildly different durations/easings for the same interaction class across the app — derive the app's norm (2.7-baseline) and flag outliers.

### 2.7c — Navigation integrity (Category: navigation)
Drive it, don't read it. For every nav control and route (from 2a discovery):
- **Dead / broken links:** a nav item that 404s, crashes, no-ops, or points to a route that doesn't exist. Click each; record landing route + console + network.
- **Wrong destination:** link text/label doesn't match where it lands.
- **Active-state correctness:** the current route is reflected in the nav (active item highlighted); no stale/missing active state; no two items active at once.
- **Mobile nav:** hamburger/drawer opens AND closes; closes on selection; doesn't trap scroll; overlay dismiss works. Test at 375px.
- **Back/forward & deep-link:** browser back after navigating lands correctly with no stale data (ties to 2f); loading a nested route **directly by URL** (deep link) works and doesn't bounce to root; auth redirects return the user to the intended page after login, no redirect loop.
- **Focus & scroll on route change:** focus moves to the new page's heading/main (a11y — screen-reader users otherwise get lost); scroll resets to top on a new page (or is intentionally preserved) rather than stranding mid-page.
- **Breadcrumbs/tabs:** breadcrumb path matches the actual location; tab/sub-tab selection persists in the URL so refresh and back behave (enforce the project's "back = history" / "state in URL" rules if declared).
- **Broken hierarchy:** a route with no way back, an orphaned page not reachable from any nav, a 404 page with no path home.

### 2.7d — Implementation issues (Category: ui / consistency)
Live + console-driven defects that aren't logic bugs but ship broken:
- **Clipped overlays:** popover/menu/tooltip/dropdown cut off by an `overflow:hidden`/`auto` ancestor because it isn't portaled, or positioned so it overflows the viewport near an edge without flipping. Trigger near edges and screenshot.
- **z-index / stacking bugs:** an overlay rendered behind content, a sticky header covering a focused input, a modal backdrop that doesn't cover everything.
- **Unhandled UI states:** live-confirm that loading, empty, and error states actually render (not a blank screen, a raw `undefined`, `[object Object]`, `NaN`, a broken image icon, or a permanent spinner). Force each state where possible.
- **Framework/console warnings as findings:** hydration mismatch (Next.js), missing `key` in lists, controlled/uncontrolled input switch, `act()`/state-update-on-unmounted warnings, failed prop types — read from `preview_console_logs` (noise-filtered) and report the real ones.
- **Responsive breakage:** horizontal overflow, content clipped/overlapping, tap targets colliding, text truncation broken (mid-word cut, ellipsis missing) — at 375px and desktop.
- **Focus-visible removed:** `outline:none` with no visible focus replacement (ties to a11y 2.6b).
- **CLS from late content:** chips/badges/counts/images appearing without reserved space, shifting the layout — measure.

### 2.7e — Project-declared rules & house style
- For each rule **this project actually declares** (its `CLAUDE.md`, design system, lint/config): sweep for violations and report as `UI-*` (e.g. "pagination default N", "on-design Select, no native `<select>`", "table header/column parity", "no CLS", any motion/density rules it states).
- Under `--house-style`, additionally apply buggie's global opinions (from the user's global `CLAUDE.md`), clearly separated and **flagged as opinion/proposal** — never auto-applied to intentional, working design.

### 2.7g — Components: one implementation per job, branded, actually shared (Category: consistency)

The most expensive UI defect is not a wrong colour. It is **the second implementation of something that already exists**: a second button, a second modal, a third date picker, a per-feature badge. Each copy drifts on its own (different padding, a missing focus ring, no loading state, no keyboard support), each fix has to be made N times, the bundle grows, and the product slowly stops looking like one product. Screenshots never reveal it, because each copy looks fine on its own.

**Step 1 — the static inventory.**

```bash
node ~/.claude/buggie/scripts/component-census.mjs <root> [--ds <shared-components-dir>] --json
```

It lists: every component and how many places use it; **families** (several components playing one role: button, modal, select, input, table, card, badge, tabs, tooltip, toast, loading, empty state, pagination, date, toggle, menu); **near-duplicates** (components whose tags, classes, attributes and props overlap ≥60%, i.e. copy-paste); raw native `<button>/<select>/<input>/<table>/<dialog>` outside the shared layer; files with hard-coded colours, arbitrary Tailwind values and inline styles; unused components; and the lines of code sitting in non-canonical family members (the bloat).

If it reports **no shared component directory**, that is the first finding: there is no design system for anything to conform to, and every other result in this section follows from it.

**Step 2 — the live inventory.** On every surface, `__AUDIT.variants()` gives, per role, how many **distinct computed looks** actually render and (in React apps) which component produced each. Join the two:

> button: **6 looks** on S03 from `Button` (2 looks: primary, ghost — intended), `BillingButton` (indigo, radius 12 — copy of Button, 1 use), `Btn` (blue-600, 15px — 1 use), raw `<button>` ×2 (browser default grey; unnamed icon button).

**Step 3 — judge each family.** For every family with more than one member, or more than the intended number of looks, decide and record:

| Question | How to answer |
|---|---|
| Which member is canonical? | The one in the shared directory, used most, and named in the project's design doc. If none qualifies, that is the finding. |
| Why does each other member exist? | Read its file and git log (`git log --format=%s -- <file>`). The usual reasons are telling: "needed a footer", "needed its own colour", "didn't know it existed", "copied to change one prop". |
| What does the copy lack that the canonical has (or vice versa)? | Diff behaviour, not just looks: focus ring, disabled and loading states, keyboard handling, ARIA, size variants, dark mode. A copy usually lacks several, and those become a11y and UX findings too. |
| Can the canonical absorb the need? | Usually one prop or slot (`footer`, `tone`, `size`) closes the reason the copy exists. Name it. |
| What does consolidation cost and save? | Uses to migrate, lines deleted, and the number of future fixes that become one. |

**Step 4 — unstandardised raw controls.** Every raw native control outside the shared layer is either deliberate (a hidden native input inside the custom select, a semantic `<table>` the shared Table renders) or a bypass. Bypasses get findings grouped per file, with the shared component that should replace them.

**Step 5 — unbranded.** `__AUDIT.brand()` on every surface, with tokens configured. It reports untouched browser defaults (blue/purple links, grey `buttonface` buttons, `accent-color: auto` checkboxes, radios and ranges, the native file input's "Choose file", native date pickers), framework defaults (Tailwind's blue-600, indigo-600, violet-500 and gray-200 border used **as-is** where the brand defines its own), system-font-only text, and every colour, radius and font that isn't in the brand tokens, with counts. Then look at what the probe can't measure: unmodified library components (an untouched shadcn/MUI/Chakra look), default scrollbars on custom panels, default text-selection colour on branded surfaces, default spinners, default toasts.

**Severity.** A duplicate family with behavioural gaps (the copy has no focus ring, no disabled state) is MEDIUM. A whole missing shared layer is HIGH for a product with more than a few screens. Off-brand colours and defaults are LOW individually and grouped with counts: "41 off-brand colour uses across 9 files, 3 distinct values".

**Fix direction** (under `--fix`, with approval): extend the canonical component with the prop the copy needed, migrate every use, delete the copy, and add a lint rule or the census to CI so the next copy is caught. Never consolidate *toward* the copy.

### 2.7h — Text fitting: every slot, under hostile text (Category: ui)

Demo data always fits. Real names, translated labels, big numbers and narrow screens don't. Run this **after** seeding the torture rows from Phase 2e, at **375px, desktop, and 200% zoom**.

`__AUDIT.fit()` measures:

- **control-wraps** — a button, tab, menu item, pill, badge, table header, nav item or label whose text renders on more than one line. Controls stay on one line; the fix is a shorter label, a wider or flexible slot, or truncation with the full text available.
- **clipped-no-ellipsis** — text cut off by `overflow: hidden` with no `…`. The reader can't even tell something is missing.
- **truncated-no-full-text** — an ellipsis with no tooltip, `aria-label` or other way to read the rest. Fine for a decorative label, a finding for a name, an email, a company or an error message.
- **number-wraps** — a number or amount broken across lines (`$ 1,204,` / `500.00`). Numbers never wrap: `white-space: nowrap`, tabular digits and a reserved width.
- **label-breaks-mid-word** — `word-break: break-all` / `overflow-wrap: anywhere` on short labels, which produces `Invo-ices`.
- **heading-orphan** — a heading whose last line is one short word. LOW; the fix is `text-wrap: balance`.

Then by hand, for each list and detail surface:

1. **Longest real value in every slot.** Put the 120-character name, 200-character title, 400-character URL and 7-digit number from the torture rows into every place they appear: table cells, cards, page headers, breadcrumbs, select triggers and options, toasts, confirm dialogs ("Delete *Aleksandra Wiśniewska-Kowalczyk*?"), emails and exports.
2. **Pseudo-localisation.** If the app is or will be translated, lengthen every UI string by about 35% (German and Finnish run long) and re-run `fit()`. A label that wraps at +35% will wrap in production.
3. **Wrapping that should happen but doesn't.** Body text, descriptions and error messages **must** wrap. Look for `white-space: nowrap` on long-form text that then overflows (`overflow()` catches it) and for single-line inputs holding long content where a textarea is needed.
4. **Consistency of the strategy.** The same kind of value must fit the same way everywhere: names truncate with a tooltip in the table **and** in the card **and** in the header. Record the strategy per value type and flag the surfaces that differ.

### 2.7i — Quality of life: the small things people expect without asking (Category: ux)

Users rarely report these, and they are the difference between a tool people tolerate and one they like. Each one is cheap to fix and felt many times a day. Run `__AUDIT.qol()` on every surface for the measurable ones, then **exercise** each behaviour below on the scratch instance and record pass or fail per surface in `MATRIX.md` (the same grid as the Phase 3 capability matrix: surfaces × behaviours, every blank a candidate finding).

**Keyboard and focus**
- Enter submits single-field forms and dialogs; Esc closes every overlay and returns focus to the control that opened it.
- Opening a dialog or drawer focuses its first field; closing it restores focus.
- Common shortcuts exist where the app's users would expect them (`/` or Cmd/Ctrl+K for search, Cmd/Ctrl+Enter to send) and are discoverable (tooltip or menu hint).
- Tab order follows the visual order (ties to 2.6b).

**Forms**
- Inputs use the right `type` and `inputmode` (`qol()`: email, tel, url, numeric) so phones show the right keyboard.
- Personal and address fields carry `autocomplete` so the browser and password managers can fill them.
- Labels are real labels, not placeholders that disappear while typing.
- Validation runs at the right moment (on blur or submit, not on every keystroke of a half-typed email) and the message says how to fix it.
- **Nothing typed is lost**: after a validation error, a server error, an accidental navigation (an unsaved-changes prompt or a saved draft) or a session timeout.
- Sensible defaults and remembered choices (last-used filter, page size, view, export format).
- Paste works and is cleaned (a pasted email with spaces or a trailing newline is trimmed).

**Feedback and recovery**
- Every action acknowledges within about 100ms (pressed state, spinner, optimistic update), and long actions show progress, not a frozen button.
- Destructive actions offer **undo** (a toast with Undo) or a confirm that names the thing being destroyed. Prefer undo for frequent actions: confirm dialogs train people to click "Yes" without reading. (`qol()` lists each destructive control; click it on scratch.)
- Errors say what happened and what to do next, and offer a retry where retrying makes sense.
- Success states say what changed ("Invited 3 people"), not just "Success".

**Lists and data**
- Long lists have search, sort and filters, and **the state lives in the URL** so refresh, back and sharing keep it.
- Pagination remembers page size; going back from a detail view returns to the same page and scroll position.
- Empty states explain why it's empty and offer the next action; a filtered-to-empty state offers "clear filters".
- Counts are visible ("124 contacts") and stay correct after edits.
- Bulk actions exist wherever people act on many rows, with select-all-matching (not just the visible page).
- IDs, emails, URLs, API keys and codes have a one-click **copy** (`qol()` finds them), with a "Copied" acknowledgement.
- Relative dates ("3 days ago") show the absolute date and time on hover, and absolute ones show the time zone where it matters.

**Navigation and continuity**
- Deep links work for every meaningful state (an open record, a tab, a filter).
- Back goes back, through the real path taken.
- Work in one tab is reflected in another, or at least not silently overwritten (ties to Phase 1.6 C3).
- Long-running work continues in the background, and the user is told when it finishes.

**Severity.** Lost user input is HIGH. A missing undo or confirm on a destructive action is MEDIUM (HIGH when it destroys many records). Most of the rest is LOW, grouped per behaviour with the list of surfaces: "No copy affordance on IDs: 7 surfaces".

### 2.7f — Fix & propose (only when --fix; otherwise report)
- Propose/apply fixes **only using components and tokens that exist in this project** (found in 0a). If a needed shared component doesn't exist, say so — never invent or import one from another repo (no hardcoded `Pagination`/`stickyUnderTabs()`).
- Every motion fix must include a `prefers-reduced-motion` guard, use the project's existing motion system (don't introduce a second animation library), and animate `transform/opacity` (not layout properties). Re-verify in-and-out (entrance + exit) and with reduced-motion emulated before considering it done.
- Buggie **never rewrites the project's `CLAUDE.md`/standards on its own** — a rule worth adopting is *proposed* in the debrief for the user to accept.
