// buggie ui-probe — the measurement instrument for Phase 2.7-M (design conformance, measured).
//
// Each method maps to one rule in the design standard and returns MEASUREMENTS, not opinions — so a
// finding can be re-checked after a fix by diffing counts rather than re-staring at a screenshot.
//
// INSTALL: copy this file into the app's own static dir (gitignore it) and inject a same-origin tag.
// Do NOT use eval() — any app with a sane CSP blocks 'unsafe-eval'; a script tag needs no exception.
//   cp ~/.claude/buggie/scripts/ui-probe.js <static-dir>/_buggie-probe.js
//   await new Promise((ok, no) => { const s = document.createElement('script');
//     s.src = '/_buggie-probe.js?' + Date.now(); s.onload = ok; s.onerror = no;
//     document.head.appendChild(s); });
// A reload wipes window.__AUDIT, so re-inject after every navigation.
//
// USE: __AUDIT.snapshot() for all checks + counts; __AUDIT.enumerate() for the control checklist.
//
// CONFIGURE PER APP (before injecting, or by re-assigning and calling again). Every field optional:
//   window.__AUDIT_CONFIG = {
//     scope: '.drawer.open, [role=dialog][open]',   // what counts as the open overlay to scope to
//     views: '.view, main',                          // the visible view when no overlay is open
//     enhancedSelect: '[data-od], [data-enhanced]',  // marker the app puts on a select it has replaced
//     floating: '.popover, .toast',                  // extra layers allowed to cast a shadow
//     interactive: '.row-click',                     // extra selectors that are clickable
//     tokens: { colors: ['#0f766e', 'rgb(15,118,110)'], radii: ['6px'], fonts: ['Geist'] },  // the brand
//   }
// Without config the probe uses generic defaults (dialogs, drawers, menus, popovers, main/[role=main]).
// Scopes itself to the open drawer/modal if there is one, else the visible view.
//
// VERIFY THE INSTRUMENT BEFORE TRUSTING IT. On the first surface, hand-check a sample of hits in each
// category. Known false-positive traps already fixed here, kept as a warning for anyone extending it:
//   - focus rings cannot be probed by .focus() — :focus-visible needs a focused browser WINDOW
//   - text wrapping is Range.getClientRects().length, never scrollHeight/lineHeight (padding inflates it)
//   - enhanced <select> keeps the native node around: test the tag, not "any select"
//   - visually-hidden (clip-rect) nodes are not visible controls
//   - disabled controls legitimately have no :hover/:active
window.__AUDIT = (() => {
  const px = (n) => Math.round(n);
  // The size the person sees. A page wider than a phone makes the browser zoom out, and innerWidth and innerHeight
  // grow with it: a 530 px wide page then looked as if it fitted, and shorter than it is.
  const VW = () => { const w = document.documentElement.clientWidth; return w && innerWidth - w > 40 ? w : innerWidth; };
  const VH = () => Math.round(innerHeight * VW() / innerWidth);
  const cs = (el) => getComputedStyle(el);
  // `clip: rect(0,0,0,0)` is the classic visually-hidden idiom — the element keeps a real box (so it
  // stays focusable and screen-reader visible) but paints nothing. Counting those as visible reported
  // every enhanced <select>'s hidden native element as an unstyled control.
  const shown = (el) => { const r = el.getBoundingClientRect(); const s = cs(el);
    return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.display !== "none"
      && !/^rect\(0p?x?,? 0p?x?,? 0p?x?,? 0p?x?\)$/.test((s.clip || "").replace(/\s+/g, " ")); };
  const sel = (el) => { if (el.id) return "#" + el.id;
    if (el.getAttribute("name")) return `${el.tagName.toLowerCase()}[name="${el.getAttribute("name")}"]`; // three fields in three <p>s are all input:nth(0)
    const c = [...el.classList].slice(0, 2).join(".");
    const i = el.parentElement ? [...el.parentElement.children].indexOf(el) : 0;
    return `${el.tagName.toLowerCase()}${c ? "." + c : ""}:nth(${i})`; };
  const CFG = window.__AUDIT_CONFIG || {};
  // Scope to the open overlay if there is one, else the visible view, else the body.
  const OVERLAY = [CFG.scope, 'dialog[open]', '[role=dialog]:not([aria-hidden=true])', '[aria-modal=true]',
    '.drawer[aria-hidden="false"]', '.drawer.open', '[data-state=open][role=dialog]'].filter(Boolean).join(',');
  const VIEWS = CFG.views || '.view, main, [role=main]';
  // A closed drawer is often parked outside the window with a transform, still "visible" to CSS. Treating it
  // as open made the probe measure a shut cart instead of the page.
  const onScreen = (el) => { const r = el.getBoundingClientRect();
    return !el.closest("[inert]") && r.right > 1 && r.left < VW() - 1 && r.bottom > 1 && r.top < VH() - 1; };
  const scope = () => [...document.querySelectorAll(OVERLAY)].filter((el) => shown(el) && onScreen(el) && cs(el).opacity !== "0").pop()
    || [...document.querySelectorAll(VIEWS)].find((v) => !v.hidden && shown(v)) || document.body;
  const all = (s, r) => [...(r || scope()).querySelectorAll(s)].filter(shown);

  // Collect every selector in every stylesheet that carries an interaction pseudo-class, once.
  // Recurses into @media, @layer and nested rules: Tailwind v4 puts every hover rule inside both, and a
  // top-level-only walk reported every control in such an app as having no hover state.
  const pseudo = (() => { const out = { hover: [], active: [], focus: [], reveal: [] };
    // Swap the pseudo-class for :is(*) rather than nothing: a site-wide ":focus-visible" rule would become
    // an empty, invalid selector, and every control would be reported as having no focus style.
    const visit = (rules, parent) => { for (const r of rules || []) {
      const t = r.selectorText ? (parent && r.selectorText.includes("&") ? r.selectorText.replaceAll("&", `:is(${parent})`) : r.selectorText) : parent;
      if (r.selectorText) {
        if (t.includes(":hover")) { const h = t.replace(/:hover/g, ":is(*)"); out.hover.push(h);
          if (parseFloat(r.style?.opacity) > 0 || r.style?.visibility === "visible") out.reveal.push(h); }
        if (t.includes(":active")) out.active.push(t.replace(/:active/g, ":is(*)"));
        if (t.includes(":focus")) out.focus.push(t.replace(/:focus-visible/g, ":is(*)").replace(/:focus(?!-)/g, ":is(*)")); }
      if (r.cssRules?.length) visit(r.cssRules, t); } };
    for (const ss of document.styleSheets) { let rules; try { rules = ss.cssRules; } catch { continue; } visit(rules, ""); }
    return out; })();
  const hits = (el, list) => list.some((s) => { try { return el.matches(s); } catch { return false; } });

  // .pill/.chip are NOT here: in this app they are status DISPLAY elements (an "open" chip, a match
  // count), not controls, and including them made every status badge look like a control missing its
  // hover state. Rows opt in via [data-open], which is what actually makes a row clickable.
  const INTERACTIVE = "button,a[href],input,select,textarea,summary,[role=button],[role=tab],[role=menuitem],"
    + "[role=option],[role=switch],[role=checkbox],[role=combobox],[tabindex]:not([tabindex='-1']),"
    + "th[aria-sort],th[data-sort],tr[data-id],tr[data-open],[onclick]" + (CFG.interactive ? "," + CFG.interactive : "");
  // A disabled control legitimately has no hover/press state — flagging it is a false positive.
  const enabled = (el) => !(el.disabled === true || el.getAttribute("aria-disabled") === "true" || el.closest("[disabled]"));
  const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2B00}-\u{2BFF}]/u;

  return {
    /** THE ONE LAW: a container wider/taller than its content must be filled or shrunk. */
    dead(min = 24) { const out = [];
      for (const el of all("[class*=card],[class*=panel],[class*=stat],[class*=kpi],[class*=tile],section,[class*=toolbar],fieldset,[class*=empty],[role=region]")) {
        const r = el.getBoundingClientRect(), s = cs(el);
        const pad = { l: parseFloat(s.paddingLeft), r: parseFloat(s.paddingRight), t: parseFloat(s.paddingTop), b: parseFloat(s.paddingBottom) };
        const kids = [...el.children].filter(shown).map((k) => k.getBoundingClientRect());
        if (!kids.length) { out.push({ sel: sel(el), why: "bordered box, no visible content", w: px(r.width), h: px(r.height) }); continue; }
        const L = Math.min(...kids.map((k) => k.left)), R = Math.max(...kids.map((k) => k.right));
        const T = Math.min(...kids.map((k) => k.top)), B = Math.max(...kids.map((k) => k.bottom));
        const slackX = px((r.right - pad.r) - R + (L - (r.left + pad.l)));
        const slackY = px((r.bottom - pad.b) - B + (T - (r.top + pad.t)));
        if (slackX > min || slackY > min) out.push({ sel: sel(el), slackX, slackY, w: px(r.width), h: px(r.height),
          kids: kids.length, lone: kids.length === 1,
          grow: s.flexGrow !== "0" || /1fr|minmax/.test(cs(el.parentElement || el).gridTemplateColumns || "") });
      } return out; },

    /** Status affordances must be SOLID. A semi-transparent wash reads as unfinished. */
    soft() { return all("[class*=pill],[class*=chip],[class*=badge],[class*=tag],[class*=status],[class*=dot]")
      .map((el) => { const bg = cs(el).backgroundColor, m = bg.match(/rgba?\(([^)]+)\)/);
        const a = m ? parseFloat(m[1].split(",")[3] ?? "1") : 1;
        return (a > 0 && a < 1) ? { sel: sel(el), bg, alpha: a, text: el.textContent.trim().slice(0, 24) } : null; })
      .filter(Boolean); },

    /** Proportional digits change width as values change — that is layout shift. */
    digits() { return all("*").filter((el) => !el.children.length && /\d/.test(el.textContent)
        && !/tabular-nums/.test(cs(el).fontVariantNumeric) && !/tnum/.test(cs(el).fontFeatureSettings))
      .map((el) => ({ sel: sel(el), text: el.textContent.trim().slice(0, 24) })); },

    /** Enhanced selects usually keep the native node and tag it, so "any select" is the wrong test. */
    natives() { const enh = CFG.enhancedSelect || "[data-od],[data-enhanced],[aria-hidden=true],[hidden]";
      return all("select").filter((el) => !el.matches(enh)).map((el) => ({ sel: sel(el), id: el.id })); },

    /** Header/column parity, sentence case, sortability, width hints — all in one pass. */
    tables() { return [...scope().querySelectorAll("table")].filter(shown).map((t) => {
        const th = [...t.querySelectorAll("thead th")];
        const bodyCols = Math.max(0, ...[...t.querySelectorAll("tbody tr")].map((r) => r.cells.length));
        return { sel: sel(t), headers: th.length, bodyCols, parity: th.length === bodyCols,
          rows: t.querySelectorAll("tbody tr").length,
          cols: th.map((h) => { const x = h.textContent.trim(); return { text: x,
            upper: cs(h).textTransform === "uppercase" || (x.length > 2 && x === x.toUpperCase() && /[A-Z]/.test(x)),
            tracking: cs(h).letterSpacing,
            sortable: h.hasAttribute("aria-sort") || !!h.dataset.sort || /sort/i.test(h.className) || !!h.querySelector("svg,.caret"),
            width: cs(h).width }; }) }; }); },

    overflow() { const out = [];
      if (document.documentElement.scrollWidth > VW() + 1)
        out.push({ sel: ":root", scrollW: document.documentElement.scrollWidth, clientW: VW() });
      for (const el of all("*")) if (el.scrollWidth > el.clientWidth + 1 && cs(el).overflowX === "visible")
        out.push({ sel: sel(el), scrollW: el.scrollWidth, clientW: el.clientWidth });
      return out.slice(0, 40); },

    /** A control with no :hover/:active/:focus rule feels dead.
     *  Text-entry controls are exempt from :active — you do not "press" a text box, and there is no
     *  pressed state for one to have. Requiring it reported every search field in the app as broken. */
    feedback() { const TEXTUAL = /^(text|search|url|email|tel|password|number|date|time|datetime-local|month|week)$/;
      const typed = (el) => el.tagName === "TEXTAREA"
        || (el.tagName === "INPUT" && TEXTUAL.test(el.getAttribute("type") ?? "text"));
      return all(INTERACTIVE).filter(enabled).map((el) => {
        const h = hits(el, pseudo.hover), a = typed(el) || hits(el, pseudo.active), f = hits(el, pseudo.focus);
        return (h && a && f) ? null : { sel: sel(el), hover: h, active: hits(el, pseudo.active), focus: f,
          label: (el.getAttribute("aria-label") || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 32) }; })
      .filter(Boolean); },

    /** Native title= where the app's own tooltip component should be. */
    titles() { return all("[title]").map((el) => ({ sel: sel(el), title: el.getAttribute("title").slice(0, 40) })); },

    /** Resting cards are flat; only genuinely floating layers get elevation. */
    shadows() { const FLOAT = ".drawer,[role=dialog],dialog,[role=menu],[role=listbox],[role=tooltip],.toast,.toasts,.popover,[data-radix-popper-content-wrapper],[data-floating-ui-portal],.bulk-bar"
        + (CFG.floating ? "," + CFG.floating : "");
      const floating = (el) => el.closest(FLOAT);
      return all("*").filter((el) => cs(el).boxShadow !== "none" && !floating(el))
        .map((el) => ({ sel: sel(el), shadow: cs(el).boxShadow.slice(0, 60) })); },

    /** The vibe-coded blacklist. */
    tells() { const out = [];
      for (const el of all("*")) { const s = cs(el);
        if (!el.children.length && EMOJI.test(el.textContent))
          out.push({ sel: sel(el), kind: "emoji", text: el.textContent.trim().slice(0, 12) });
        if (/gradient/.test(s.backgroundImage) && /(139,\s*92,\s*246|124,\s*58,\s*237|168,\s*85,\s*247)/.test(s.backgroundImage))
          out.push({ sel: sel(el), kind: "ai-purple-gradient", v: s.backgroundImage.slice(0, 60) });
        if (parseFloat(s.borderLeftWidth) >= 3 && s.borderLeftColor !== s.borderTopColor)
          out.push({ sel: sel(el), kind: "coloured-side-rail", v: s.borderLeft });
        if (/pulse|blink/i.test(s.animationName)) out.push({ sel: sel(el), kind: "live-pulse", v: s.animationName }); }
      return out; },

    /** Appendix A 10-23, 2.7j, 3.5 L29 — LESS ON THE SCREEN. What could be removed or said by the layout instead. */
    quiet() { const out = []; const add = (el, kind, extra = {}) => out.push({ sel: sel(el), kind, ...extra });
      const txt = (el) => (el.innerText ?? el.textContent ?? "").trim().replace(/\s+/g, " ");
      const CODE = "code,pre,kbd,samp,textarea,[contenteditable=true],[class*=code],[class*=terminal]", ROW = "tr,li,[role=row],[role=listitem],nav";
      // The element that owns the text: inline children (<b>, <span>) are part of it, and only the innermost match is reported.
      const own = (el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join("").trim();
      const seen = new Map();
      for (const el of all("*")) { if (el.closest("svg")) continue; const mine = own(el); if (!mine || el.closest(CODE)) continue; const t = txt(el), s = cs(el);
        if (/(^|\s)[·•|](\s|$)/.test(mine) && /\S\s*[·•|]\s*\S/.test(txt(el.parentElement || el))) add(el, "separator-chars", { text: t.slice(0, 50) });
        if (el.matches("h1,h2,h3,h4,h5,h6,li") && /^[¶§※❖◆✦▸→]/.test(t)) add(el, "decorative-char", { text: t.slice(0, 40) });
        if (!el.closest("table,time") && /^0[1-9]\.?$/.test(t)) add(el, "zero-numbering", { text: t });
        // Styled capitals, or two typed words: "PDF", "README" and "ID" are names. Table headers are tables()'s job.
        if (!el.closest("th") && (s.textTransform === "uppercase" && /[A-Za-z]{4}/.test(t) || t === t.toUpperCase() && /[A-Z]{2,} [A-Z]{2,}/.test(t)) && parseFloat(s.fontSize) <= 14) add(el, "all-caps-label", { text: t.slice(0, 40) });
        if (/^[^,]*(mono|courier|consolas|menlo)/i.test(s.fontFamily) && /[a-z]{2,} [a-z]{2,} [a-z]{2,}/i.test(t)) add(el, "monospace-prose", { text: t.slice(0, 40) });
        if (t.length >= 20 && t.split(" ").length >= 4 && !el.closest(ROW + ",[aria-hidden=true]") && !el.matches(INTERACTIVE)) { const k = t.toLowerCase(); seen.set(k, [...(seen.get(k) || []), el]); } }
      for (const [k, v] of seen) { const outer = v.filter((e) => !v.some((o) => o !== e && o.contains(e))); if (outer.length > 1) add(outer[1], "same-sentence-twice", { text: k.slice(0, 50), times: outer.length }); }
      for (const el of scope().querySelectorAll("svg[class*=sparkle i],[data-icon*=sparkle i],[data-lucide*=sparkle i],i[class*=sparkle i]")) if (shown(el)) add(el, "sparkle-icon");
      // One badge text on 80% of a list's rows (5 or more) marks the normal case, not the exception.
      for (const list of all("table tbody,ul,ol,[role=rowgroup],[role=list]")) { const rows = [...list.children].filter(shown); if (rows.length < 5) continue; const n = new Map();
        for (const r of rows) for (const t of new Set([...r.querySelectorAll("[class*=badge],[class*=pill],[class*=chip],[class*=tag],[class*=status]")].filter(shown).map(txt))) if (t) n.set(t, (n.get(t) || 0) + 1);
        for (const [t, c] of n) if (c / rows.length >= 0.8) add(list, "badge-says-the-default", { text: t.slice(0, 24), rows: c, of: rows.length }); }
      // Tables: one bordered box, or one red action, repeated on 80% of the rows (5 or more); a short value on two lines.
      const red = (c) => { const [r, g, b, a = 1] = (c.match(/[\d.]+/g) || []).map(Number); return a > 0.3 && r > 120 && r > g * 1.8 && r > b * 1.8; };
      const boxed = (e) => { const s = cs(e); return ["Top", "Right", "Bottom", "Left"].every((d) => parseFloat(s[`border${d}Width`]) > 0 && s[`border${d}Style`] !== "none" && !/^transparent$|, 0\)$/.test(s[`border${d}Color`])); };
      for (const body of all("table tbody,[role=rowgroup]")) { const rows = [...body.children].filter(shown); if (rows.length < 5) continue;
        const most = (f) => { const n = rows.filter(f).length; return n / rows.length >= 0.8 ? n : 0; };
        const b = most((r) => [...r.querySelectorAll("input:not([type=checkbox],[type=radio],[type=hidden]),select,[role=combobox]")].some((e) => shown(e) && boxed(e)));
        if (b) add(body, "bordered-input-every-row", { rows: b, of: rows.length });
        const d = most((r) => [...r.querySelectorAll("button,a,[role=button]")].some((e) => shown(e) && /^(remove|delete|revoke|void|cancel)\b/i.test(e.getAttribute("aria-label") || txt(e)) && (red(cs(e).color) || red(cs(e).backgroundColor))));
        if (d) add(body, "red-action-every-row", { rows: d, of: rows.length });
        for (const c of body.querySelectorAll("td,[role=cell]")) { const t = own(c); if (c.children.length || !t || t.length > 28 || !shown(c)) continue;
          const g = document.createRange(); g.selectNodeContents(c); if (new Set([...g.getClientRects()].map((x) => Math.round(x.top))).size > 1) { add(c, "cell-wraps", { text: t }); break; } } }
      for (const l of all("[role=tablist],nav")) { const it = [...l.querySelectorAll("[role=tab],a[href],button")].filter(shown), on = (e) => e.matches("[aria-selected=true],[aria-current]:not([aria-current=false]),[data-state=active]");
        const a = it.find(on), b = a && it.find((e) => !on(e) && e.parentElement.parentElement === a.parentElement.parentElement); if (b && cs(a).fontWeight !== cs(b).fontWeight) add(a, "selection-changes-weight", { chosen: cs(a).fontWeight, others: cs(b).fontWeight }); }
      return out; },

    /** Content that can change length without a reserved box, and text that wraps where it should clip.
     *  The wrap test only looks at TEXT-ONLY nodes: an element with an icon child has a scrollHeight
     *  taller than its line-height for reasons that have nothing to do with wrapping, and counting
     *  those made every icon+label button in the app look like a defect. */
    cls() { const out = [];
      // Count the line boxes the text ACTUALLY renders into. Deriving it from scrollHeight/lineHeight
      // is wrong twice over: `line-height: normal` does not parseFloat, and an element's padding
      // inflates scrollHeight — together those reported every padded single-line button as wrapping.
      const lineCount = (el) => { const r = document.createRange(); r.selectNodeContents(el);
        return r.getClientRects().length; };
      for (const el of all("[class*=pill],[class*=chip],[class*=count],[class*=badge],td,th")) { const s = cs(el);
        // A cell in a fixed-layout table takes its width from the <colgroup>, so min-width is moot.
        const fixedCol = el.closest("table")?.classList.contains("fixed-cols");
        if (!fixedCol && s.minWidth === "0px" && /^\s*[\d.,%$kKmM+-]+\s*$/.test(el.textContent) && el.textContent.trim())
          out.push({ sel: sel(el), kind: "no-min-width", text: el.textContent.trim().slice(0, 16) });
        if (!el.children.length && el.textContent.trim() && s.whiteSpace === "normal"
            && s.textOverflow !== "ellipsis" && lineCount(el) > 1)
          out.push({ sel: sel(el), kind: "wraps-should-truncate", lines: lineCount(el),
                     text: el.textContent.trim().slice(0, 30) }); }
      return out; },

    /** 2.7h TEXT FITTING. Every text slot that must stay on one line, measured: controls whose label
     *  wraps, text clipped with no ellipsis, truncation with no way to read the full text, and
     *  short labels broken mid-word. Run it with torture data (Phase 2e) — demo data always fits. */
    fit() { const out = [];
      // Count rendered lines of TEXT only. Line boxes are clustered with a tolerance of half a line:
      // an inline checkbox, icon or padded pill sits a few px off the text's top and is not a new line.
      // (Both traps produced false "wraps" on the first verification run.)
      const lines = (el) => { const tops = [];
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let t = w.nextNode(); t; t = w.nextNode()) { if (!t.textContent.trim()) continue;
          const r = document.createRange(); r.selectNodeContents(t);
          for (const x of r.getClientRects()) if (x.width > 0) tops.push(x.top); }
        tops.sort((a, b) => a - b); const lh = parseFloat(cs(el).lineHeight) || parseFloat(cs(el).fontSize) * 1.2 || 16;
        let n = 0, last = -Infinity; for (const t of tops) { if (t - last > lh * 0.5) { n++; last = t; } } return n; };
      const ONE_LINE = "button,[role=button],[role=tab],[role=menuitem],a[class*=btn],a[class*=button],th,"
        + "[class*=pill],[class*=chip],[class*=badge],[class*=tag],[class*=status],label,nav a,nav li,"
        + "[class*=breadcrumb] *,[class*=tab],option,[role=option]";
      for (const el of all(ONE_LINE)) { const t = (el.textContent || "").trim(); if (!t) continue;
        // A container of controls (a tab bar, a cell holding a pill) is not itself a one-line control.
        if ([...el.querySelectorAll(ONE_LINE)].some((d) => d !== el && shown(d))) continue;
        const s = cs(el), n = lines(el);
        if (n > 1) out.push({ sel: sel(el), kind: "control-wraps", lines: n, text: t.slice(0, 40), w: px(el.getBoundingClientRect().width) });
        if (/break-all|anywhere/.test(s.wordBreak + s.overflowWrap) && t.length < 40)
          out.push({ sel: sel(el), kind: "label-breaks-mid-word", text: t.slice(0, 40) }); }
      for (const el of all("*")) { if (el.children.length) continue; const t = (el.textContent || "").trim(); if (!t) continue;
        const s = cs(el); const clipped = el.scrollWidth > el.clientWidth + 1 && /hidden|clip/.test(s.overflowX + s.overflow);
        if (clipped && s.textOverflow !== "ellipsis")
          out.push({ sel: sel(el), kind: "clipped-no-ellipsis", text: t.slice(0, 40), scrollW: el.scrollWidth, clientW: el.clientWidth });
        if (clipped && s.textOverflow === "ellipsis") {
          const full = el.getAttribute("aria-label") || el.getAttribute("data-tip") || el.getAttribute("data-tooltip")
            || el.closest("[data-tip],[data-tooltip],[aria-describedby]") || el.getAttribute("title");
          if (!full) out.push({ sel: sel(el), kind: "truncated-no-full-text", text: t.slice(0, 40) }); }
        if (/^\s*[-+]?\s*[$€£¥]?\s*[-+]?[\d.,]+\s*[%$€£kKmMbB]?\s*$/.test(t) && /\d/.test(t) && lines(el) > 1)
          out.push({ sel: sel(el), kind: "number-wraps", text: t }); }
      for (const el of all("h1,h2,h3")) { const n = lines(el); if (n < 2) continue;
        const r = document.createRange(); r.selectNodeContents(el); const rects = [...r.getClientRects()];
        const last = rects.at(-1), first = rects[0];
        if (last && first && last.width < first.width * 0.2 && cs(el).textWrap !== "balance" && cs(el).textWrap !== "pretty")
          out.push({ sel: sel(el), kind: "heading-orphan", text: el.textContent.trim().slice(0, 40) }); }
      return out; },

    /** 2.7g VISUAL VARIANTS. Group every rendered control by role, fingerprint its computed look, and
     *  count distinct looks. Six different-looking buttons is six components or six one-off styles;
     *  either way the UI is not standardised. Where React is present, names the component behind each
     *  look (read from the fiber), so "6 looks" becomes "6 looks from Button, Btn, BillingButton, raw". */
    variants() {
      const FAMILIES = { button: "button:not([role=tab]):not([role=menuitem]):not([role=option]),[role=button],a[class*=btn],a[class*=button]", input: "input:not([type=checkbox]):not([type=radio]):not([type=hidden]),textarea,[role=combobox]",
        select: "select,[role=combobox][aria-haspopup],[class*=select] button", tab: "[role=tab],[class*=tab]:not([class*=table])",
        badge: ":is([class*=pill],[class*=chip],[class*=badge],[class*=tag],[class*=status]):not(td,th,tr,table,tbody,section,div:has(> *))", card: "[class*=card],[class*=tile],[class*=panel]",
        link: "a[href]:not([class*=btn]):not([class*=button])", heading: "h1,h2,h3,h4", table: "table" };
      const fp = (el) => { const s = cs(el), r = el.getBoundingClientRect();
        return [s.fontSize, s.fontWeight, s.fontFamily.split(",")[0], Math.round(r.height / 4) * 4 + "h", s.paddingLeft, s.borderRadius,
          s.borderTopWidth + " " + s.borderTopStyle + " " + s.borderTopColor, s.backgroundColor, s.color, s.boxShadow === "none" ? "" : "shadow"].join(" | "); };
      const compName = (el) => { const k = Object.keys(el).find((x) => x.startsWith("__reactFiber$")); let f = k && el[k];
        while (f) { const t = f.elementType; if (t && typeof t !== "string") return t.displayName || t.name || "anon"; f = f.return; }
        return el.tagName.toLowerCase(); };
      const out = {};
      for (const [fam, q] of Object.entries(FAMILIES)) { const m = new Map();
        for (const el of all(q)) { if ([...el.querySelectorAll(q)].some((d) => shown(d))) continue; // a container, not a member
          const k = fp(el); const v = m.get(k) || { look: k, n: 0, components: new Set(), example: sel(el), text: (el.textContent || "").trim().slice(0, 24) };
          v.n++; v.components.add(compName(el)); m.set(k, v); }
        const looks = [...m.values()].sort((a, b) => b.n - a.n).map((v) => ({ ...v, components: [...v.components] }));
        if (looks.length) out[fam] = { distinctLooks: looks.length, components: [...new Set(looks.flatMap((l) => l.components))], looks: looks.slice(0, 12) }; }
      return out; },

    /** 2.7g UNBRANDED DEFAULTS. Browser and framework defaults nobody customised, and colours, radii and
     *  fonts that are not in the brand tokens (pass them via __AUDIT_CONFIG.tokens). */
    brand() { const out = [];
      const norm = (c) => { const d = document.createElement("div"); d.style.color = c; document.body.appendChild(d);
        const v = getComputedStyle(d).color.replace(/\s+/g, ""); d.remove(); return v; };
      const brandColors = new Set((CFG.tokens?.colors || []).map(norm));
      const brandRadii = new Set(CFG.tokens?.radii || []);
      const brandFonts = (CFG.tokens?.fonts || []).map((f) => f.toLowerCase());
      const DEFAULT_LINK = new Set(["rgb(0,0,238)", "rgb(85,26,139)", "rgb(0,0,255)"]);
      const DEFAULT_BTN_BG = new Set(["rgb(239,239,239)", "rgb(240,240,240)", "rgb(233,233,237)", "buttonface"]);
      const TW_DEFAULT = new Map([["rgb(59,130,246)", "tailwind blue-500"], ["rgb(37,99,235)", "tailwind blue-600"], ["rgb(79,70,229)", "tailwind indigo-600"],
        ["rgb(99,102,241)", "tailwind indigo-500"], ["rgb(139,92,246)", "tailwind violet-500"], ["rgb(124,58,237)", "tailwind violet-600"], ["rgb(229,231,235)", "tailwind gray-200 border"]]);
      const SYSTEM_ONLY = /^("?(times new roman|times|serif|arial|helvetica|sans-serif|system-ui|-apple-system|blinkmacsystemfont|segoe ui|roboto)"?,?\s*)+$/i;
      const used = { colors: new Map(), radii: new Map(), fonts: new Map() };
      for (const el of all("*")) { const s = cs(el); const t = (el.textContent || "").trim();
        const c = s.color.replace(/\s+/g, ""), bg = s.backgroundColor.replace(/\s+/g, ""), bc = s.borderTopColor.replace(/\s+/g, "");
        if (el.matches("a[href]") && DEFAULT_LINK.has(c)) out.push({ sel: sel(el), kind: "default-link-colour", v: c });
        if (el.matches("button,input[type=button],input[type=submit]") && DEFAULT_BTN_BG.has(bg)) out.push({ sel: sel(el), kind: "default-button", v: bg });
        if (el.matches("input[type=checkbox],input[type=radio],input[type=range],progress") && s.accentColor === "auto" && s.appearance !== "none")
          out.push({ sel: sel(el), kind: "native-unstyled-" + el.type, v: "accent-color: auto" });
        if (el.matches("input[type=file]") && s.appearance !== "none") out.push({ sel: sel(el), kind: "native-file-input", v: "Choose file" });
        if (el.matches("input[type=date],input[type=time],input[type=datetime-local]")) out.push({ sel: sel(el), kind: "native-date-input", v: el.type });
        for (const [v, name] of TW_DEFAULT) if ((c === v || bg === v || bc === v) && !brandColors.has(v)) out.push({ sel: sel(el), kind: "framework-default-colour", v: name });
        if (t && !el.children.length) { const f = s.fontFamily.toLowerCase(); used.fonts.set(f, (used.fonts.get(f) || 0) + 1);
          if (SYSTEM_ONLY.test(s.fontFamily)) out.push({ sel: sel(el), kind: "system-font-only", v: s.fontFamily.slice(0, 40) });
          if (brandFonts.length && !brandFonts.some((b) => f.includes(b))) out.push({ sel: sel(el), kind: "off-brand-font", v: s.fontFamily.slice(0, 40) }); }
        for (const v of [c, bg]) if (!/rgba\(0,0,0,0\)|transparent/.test(v)) used.colors.set(v, (used.colors.get(v) || 0) + 1);
        if (s.borderRadius !== "0px") used.radii.set(s.borderRadius, (used.radii.get(s.borderRadius) || 0) + 1); }
      const off = brandColors.size ? [...used.colors].filter(([v]) => !brandColors.has(v) && !/^rgba?\((0,0,0|255,255,255)/.test(v)) : [];
      const offRadii = brandRadii.size ? [...used.radii].filter(([v]) => !brandRadii.has(v)) : [];
      return { defaults: out, palette: { distinctColours: used.colors.size, offBrand: off.sort((a, b) => b[1] - a[1]).slice(0, 20) },
        radii: { distinct: used.radii.size, values: [...used.radii].sort((a, b) => b[1] - a[1]).slice(0, 12), offBrand: offRadii },
        fonts: [...used.fonts].sort((a, b) => b[1] - a[1]).slice(0, 6),
        note: brandColors.size ? "" : "No tokens configured: off-brand colours/radii not computed. Pass __AUDIT_CONFIG.tokens." }; },

    /** Phase 3.5 QUALITY OF LIFE — the measurable part. Each item is a small friction a user feels every day.
     *  The behavioural part (Esc closes, Enter submits, undo, state kept on back) is exercised by hand. */
    qol() { const out = [];
      const named = (el) => (el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.textContent || el.getAttribute("title") || "").trim();
      for (const el of all("button,[role=button],a[href]")) if (!named(el) && el.querySelector("svg,img,i"))
        out.push({ sel: sel(el), kind: "icon-button-unnamed" });
      for (const el of all("input")) { const hint = `${el.name} ${el.id} ${el.placeholder} ${el.getAttribute("aria-label") || ""}`.toLowerCase();
        const type = (el.getAttribute("type") || "text").toLowerCase();
        if (type === "text" && /e-?mail/.test(hint)) out.push({ sel: sel(el), kind: "email-field-not-type-email" });
        if (type === "text" && /phone|tel|mobile/.test(hint)) out.push({ sel: sel(el), kind: "phone-field-not-type-tel" });
        if (type === "text" && /\burl\b|website|domain|link/.test(hint)) out.push({ sel: sel(el), kind: "url-field-not-type-url" });
        if (type === "text" && /amount|price|qty|quantity|count|number|age/.test(hint) && !el.inputMode) out.push({ sel: sel(el), kind: "number-field-no-numeric-keyboard" });
        if (/e-?mail|name|phone|tel|address|city|zip|postal|country|company|organi[sz]ation|password/.test(hint) && !el.autocomplete)
          out.push({ sel: sel(el), kind: "missing-autocomplete", hint: hint.trim().slice(0, 30) });
        if (el.placeholder && !el.labels?.length && !el.getAttribute("aria-label") && !el.getAttribute("aria-labelledby"))
          out.push({ sel: sel(el), kind: "placeholder-as-label", v: el.placeholder.slice(0, 30) }); }
      for (const f of all("form")) if (!f.querySelector("button:not([type=button]):not([type=reset]),input[type=submit],input[type=image]")
        // With exactly one text field the browser submits on Enter even without a button.
        && f.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=file])").length > 1)
        out.push({ sel: sel(f), kind: "form-without-submit (Enter does nothing)" });
      for (const t of all("table")) { const rows = t.querySelectorAll("tbody tr").length;
        const hasSearch = !!scope().querySelector("input[type=search],[role=searchbox],input[placeholder*=earch i]");
        const hasPager = !!scope().querySelector("[class*=pagina],[aria-label*=pagina i],nav[aria-label*=page i]");
        if (rows > 15 && !hasPager) out.push({ sel: sel(t), kind: "long-table-no-pagination", rows });
        if (rows > 15 && !hasSearch) out.push({ sel: sel(t), kind: "long-table-no-search", rows }); }
      const COPYABLE = /^([\w.+-]+@[\w-]+\.[\w.-]+|https?:\/\/\S+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|(sk|pk|key|tok)_[\w-]{8,})$/i;
      for (const el of all("*")) { if (el.children.length) continue; const t = (el.textContent || "").trim();
        if (COPYABLE.test(t) && !el.closest("a,button,input,textarea") && !(el.parentElement && el.parentElement.querySelector("[aria-label*=opy i],[data-copy],[class*=copy]")))
          out.push({ sel: sel(el), kind: "copyable-value-no-copy", text: t.slice(0, 40) });
        if (/\b(\d+\s+(sec|min|minute|hour|day|week|month|year)s?\s+ago|just now|yesterday)\b/i.test(t) && !el.closest("time[datetime],[data-tip],[title],[aria-describedby]"))
          out.push({ sel: sel(el), kind: "relative-time-no-absolute", text: t.slice(0, 30) }); }
      for (const el of all("button,[role=button],a")) { const t = named(el).toLowerCase();
        if (/^(delete|remove|archive|discard|revoke|disconnect|cancel subscription)/.test(t))
          out.push({ sel: sel(el), kind: "destructive-action — verify confirm or undo by clicking on scratch", text: t.slice(0, 24) }); }
      return out; },

    /** Phase 3.5 EASE OF USE — the measurable rows of phases/ease-of-use.md; `row` is the row number there.
     *  Candidates: hand-check a sample. Run it inside each open overlay and again at 375px. */
    ease() { const out = []; const add = (el, row, kind, extra = {}) => out.push({ sel: typeof el === "string" ? el : sel(el), row, kind, ...extra });
      const txt = (el) => (el.innerText ?? el.textContent ?? "").trim().replace(/\s+/g, " ");
      const named = (el) => (el.getAttribute("aria-label") || txt(el) || "").trim();
      const HINT = "[data-tip],[data-tooltip],[title],[aria-describedby]";
      const controls = all(INTERACTIVE), phone = Math.min(VW(), screen.width) < 768; // an overflowing page inflates VW() under mobile emulation
      const labelOf = (el) => [...(el.labels || [])].map(txt).join(" ") || el.getAttribute("aria-label") || "";
      const describedBy = (el) => (el.getAttribute("aria-describedby") || "").split(/\s+/).map((i) => i && document.getElementById(i)).filter(Boolean).map(txt).join(" ");
      // Text a person sees near a field: its own wrapper, unless that wrapper holds several fields.
      const near = (el) => { let p = el.parentElement; const many = (n) => n.querySelectorAll("input:not([type=hidden]),select,textarea").length > 1;
        if (!p || many(p)) return `${labelOf(el)} ${describedBy(el)}`; if (p.tagName === "LABEL" && p.parentElement && !many(p.parentElement)) p = p.parentElement;
        return `${txt(p)} ${labelOf(el)} ${describedBy(el)}`; };

      // A: orientation and labels
      const top = scope(), inOverlay = top.matches(OVERLAY); // whole-page checks run once, not again in every dialog
      if (!inOverlay && /^(|document|untitled|vite app|vite \+ .*|react app|create next app|next\.?js( app)?|localhost.*|home|index|app)$/i.test(document.title.trim()))
        add(":root", "A3", "generic-tab-title", { v: document.title });
      for (const el of controls) { const n = named(el);
        if (el.matches("button,[role=button],a[href],input[type=submit]")) {
          if (!el.hasAttribute("aria-haspopup") && /^(ok|okay|yes|no|submit|click here|here|go|more|read more|learn more|link|button)$/i.test(n || el.value || "")) add(el, "A5", "vague-label", { text: n || el.value });
          if (!txt(el) && el.querySelector("svg,img,i") && !el.closest(HINT)) add(el, "A7", "icon-button-no-visible-name", { v: n }); }
        // Invisible (opacity 0) and brought back by a :hover rule. Opacity 0 alone also matches every card that
        // fades in on scroll. Reveals done in JavaScript are not seen here: check those by hand.
        for (let p = el, i = 0; p && i < 4; p = p.parentElement, i++) if (cs(p).opacity === "0" && hits(p, pseudo.reveal) && !el.matches("input,select")) { add(el, "A8", "hover-only-action", { text: n.slice(0, 24) }); break; }
        if (!enabled(el) && el.matches("button,[role=button],input[type=submit]") && !el.closest(HINT) && !el.parentElement?.closest(HINT)) add(el, "A9", "disabled-without-reason", { text: n.slice(0, 24) }); }

      // Text nodes: raw values, raw enums, plurals, unformatted numbers
      for (const el of all("*")) { if (el.children.length || el.closest("code,pre,kbd,samp,script,style,textarea,[contenteditable=true]")) continue; const t = txt(el); if (!t || t.length > 300) continue;
        if (/\bundefined\b|\bNaN\b|\[object Object\]|\bInvalid Date\b|^null$|\bnull null\b|\{\{.*\}\}|\$\{.*\}/.test(t)) add(el, "I4", "raw-value-shown", { text: t.slice(0, 40) });
        if (/\b\d{4}-\d\d-\d\dT\d\d:\d\d/.test(t)) add(el, "I4", "raw-timestamp-shown", { text: t.slice(0, 40) });
        if (/^[a-z]+(_[a-z]+)+$/.test(t) || /^[A-Z]{2,}(_[A-Z]+)+$/.test(t)) add(el, "A11", "raw-status-shown", { text: t.slice(0, 40) });
        const one = t.match(/(?<![\d.,:/-])\b1 ([a-z]{3,}s)\b/); // "1 items"; not "1 address", "1 status", "1 analysis"
        if (one && !/(ss|us|is)$/.test(one[1])) add(el, "I5", "wrong-plural", { text: one[0] });
        if (/[a-z]\((s|es)\)/i.test(t)) add(el, "I5", "lazy-plural", { text: t.slice(0, 40) });
        const fs = parseFloat(cs(el).fontSize); if (fs < 12 && t.length > 2) add(el, "I7", "tiny-text", { px: fs, text: t.slice(0, 24) });
        if (cs(el).userSelect === "none" && t.length > 20 && !el.closest(INTERACTIVE + ",label,summary,th")) add(el, "I1", "text-not-selectable", { text: t.slice(0, 40) }); }
      for (const p of all("p,li")) { const w = p.getBoundingClientRect().width, fs = parseFloat(cs(p).fontSize), t = txt(p);
        if (t.length > 140 && w / (fs * 0.5) > 95) add(p, "I7", "line-too-long", { approxChars: px(w / (fs * 0.5)) }); }

      // B: empty screens with no way forward. The smallest element whose own text says "nothing here".
      for (const el of all("p,h1,h2,h3,h4,div,span,td")) { const t = txt(el); if (t.length > 160 || !/^(no|nothing|you (don.t|have no|haven.t))\b.*\b(yet|found|here|to show|results?|items?|data|match\w*)\b/i.test(t)) continue;
        if ([...el.children].some((c) => txt(c) === t)) continue;
        // Only an action that belongs to the message counts. A toolbar in the same parent is not a way forward.
        const own = el.closest("[class*=empty],td"), near2 = own ? [own] : el.parentElement?.querySelector("input,table,h1,nav") ? [el, el.nextElementSibling] : [el.parentElement];
        if (!near2.some((b) => b && (b.matches("a[href],button") || b.querySelector("a[href],button")))) add(el, "B2", "empty-state-no-action", { text: t.slice(0, 50) }); }

      // C: forms
      const fields = all("input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]),textarea,select").filter(enabled);
      for (const el of fields) { const type = (el.getAttribute("type") || el.tagName).toLowerCase(), hint = `${el.name || ""} ${el.id} ${el.placeholder || ""} ${labelOf(el)}`.toLowerCase(), around = near(el);
        if (/^(checkbox|radio)$/.test(type)) { if (!el.labels?.length) add(el, "C17", "label-not-clickable"); continue; }
        if (el.required && !/\*|required/i.test(around) && fields.some((f) => !f.required && !/checkbox|radio/.test(f.type))
          && !fields.some((f) => !f.required && /optional/i.test(near(f)))) add(el, "C9", "required-not-marked", { v: hint.trim().slice(0, 30) });
        if ((el.pattern || el.minLength > 0) && !/\d|character|format|example|e\.g\.|letters|at least/i.test(around)) add(el, "C6", "rule-not-stated", { v: el.pattern || `min ${el.minLength}` });
        if (el.maxLength > 0 && el.maxLength <= 500 && type !== "password" && !/one-time-code/.test(el.autocomplete) && el.maxLength > 12 && !/\d+\s*(\/|of|char|left|remain)/i.test(around)) add(el, "C23", "limit-without-count", { max: el.maxLength });
        if (type === "password") { const wrap = el.closest("label,div,form") || el.parentElement;
          if (![...wrap.querySelectorAll("button,[role=button],input[type=checkbox]")].some((b) => /show|reveal|hide|visib/i.test(named(b) + (b.labels ? labelOf(b) : "")))) add(el, "C15", "password-no-show");
          if (/confirm|repeat|again|verify/.test(hint)) add(el, "C15", "password-typed-twice"); }
        if (/\b(otp|2fa|verification code|one.?time|passcode)\b/.test(hint) && el.autocomplete !== "one-time-code") add(el, "B10", "code-field-no-autofill");
        if (/username|slug|api.?key|token|coupon|promo|handle|subdomain/.test(hint) && type === "text" && el.getAttribute("spellcheck") !== "false" && !/none|off/.test(el.getAttribute("autocapitalize") || "")) add(el, "C26", "autocorrect-on-code-field", { v: hint.trim().slice(0, 30) });
        if (type === "text" && /\bdate\b|dd.mm|mm.dd|yyyy/.test(hint) && !el.getAttribute("aria-haspopup") && !el.parentElement?.querySelector("button")) add(el, "C21", "date-typed-only");
        if (type === "file" && !(el.accept && /\d+\s*(kb|mb|gb)/i.test(around))) add(el, "C25", "upload-limits-not-stated", { accept: el.accept });
        if (phone && !/file|range|color/.test(type) && parseFloat(cs(el).fontSize) < 16) add(el, "C13", "field-zooms-page-on-iphone", { px: parseFloat(cs(el).fontSize) });
        if (type === "text" && /\b(search|find|filter)\b/.test(hint) && ![...(el.parentElement?.querySelectorAll("button") || [])].some((b) => /clear|reset|×|✕/i.test(named(b)))) add(el, "F5", "search-no-clear");
        if (type === "textarea" && cs(el).resize === "none" && cs(el).fieldSizing !== "content" && el.scrollHeight > el.clientHeight + 4) add(el, "C22", "text-box-cannot-grow"); }
      for (const f of all("form")) { const n = [...f.querySelectorAll("input:not([type=hidden]):not([type=radio]):not([type=submit]),textarea,select")].filter(shown).length;
        if (n > 8 && !f.querySelector("fieldset,legend,h2,h3,h4,[role=group]")) add(f, "C22", "long-form-ungrouped", { fields: n }); }
      for (const l of all("[role=listbox],[role=menu]")) { const n = l.querySelectorAll("[role=option],[role=menuitem],[role=menuitemradio]").length;
        if (n > 15 && !l.querySelector("input") && !l.parentElement?.querySelector("input,[role=combobox]")) add(l, "C20", "long-choice-list-no-search", { n }); }

      // F: tables
      for (const t of all("table")) { const rows = [...t.querySelectorAll("tbody tr")], heads = [...t.querySelectorAll("thead th")];
        if (t.getBoundingClientRect().height > VH() && heads.length && ![heads[0], heads[0].parentElement, t.tHead].some((h) => cs(h).position === "sticky")) add(t, "F10", "headings-scroll-away", { rows: rows.length });
        heads.forEach((h, i) => { const cells = rows.map((r) => r.cells[i]).filter((c) => c && txt(c)); if (cells.length < 3) return;
          if (/\b(id|zip|post(al)?|phone|code|year|date|#|no\.?|ref)\b/i.test(txt(h))) return;
          const nums = cells.filter((c) => /^[-+]?\s*[$€£¥₹]?\s*[\d.,]+\s*[%kKmM]?$/.test(txt(c))); if (nums.length < cells.length * 0.8) return;
          if (!nums.some((c) => /right|end/.test(cs(c).textAlign) || /flex-end|right|end/.test(cs(c).justifyContent))) add(h, "F11", "numbers-not-lined-up", { col: txt(h) });
          const raw = nums.find((c) => /^\D*\d{5,}(\.\d+)?\D*$/.test(txt(c))); if (raw) add(h, "F11", "no-thousands-separator", { col: txt(h), text: txt(raw) }); }); }
      for (const r of all("tr[onclick],tr[data-open],tr[data-href],tr[role=link],tr[role=button],[role=link]:not(a)" + (CFG.interactive ? "," + CFG.interactive : "")))
        if (!r.querySelector("a[href]") && !r.closest("a[href]")) add(r, "F12", "row-is-not-a-link");
      for (const a of all("a")) { const h = a.getAttribute("href");
        if (h === null || h === "" || h === "#" || /^javascript:/i.test(h)) { if (a.id && h === null && !txt(a)) continue; add(a, "F12", "link-goes-nowhere", { text: txt(a).slice(0, 24) }); }
        else if (a.target === "_blank" && !/new (tab|window)|external/i.test(named(a) + (a.title || "")) && !a.querySelector("svg,img")) add(a, "G7", "opens-new-tab-unmarked", { text: txt(a).slice(0, 24) }); }

      // E and J: overlays, touch, zoom
      if (inOverlay) {
        if (!top.contains(document.activeElement)) add(top, "C5", "dialog-opened-without-focus");
        if (![...top.querySelectorAll("button,[role=button],a")].some((b) => /close|cancel|dismiss|done|keep|back|not now|×|✕/i.test(named(b)))) add(top, "E11", "dialog-no-visible-way-out"); }
      for (const el of controls) { const r = el.getBoundingClientRect(), min = phone ? 44 : 24;
        if (!enabled(el) || cs(el).display === "inline" || el.closest("p") || /^(checkbox|radio)$/.test(el.type) && el.labels?.length || el.tagName === "TR") continue;
        if (r.width < min || r.height < min) add(el, "J2", `target-under-${min}px`, { w: px(r.width), h: px(r.height), text: named(el).slice(0, 20) }); }
      const vp = document.querySelector("meta[name=viewport]")?.content || "";
      if (inOverlay) return out;
      if (!vp) add(":root", "J4", "no-viewport-tag"); else if (/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/.test(vp)) add(":root", "J4", "zoom-disabled", { v: vp });
      return out; },

    /** Phase 3.5 section L — OVERCOMPLICATION. `hits` are nesting problems found on this surface; `load` is
     *  how much the surface asks of a person at once. Move the mouse to a corner first: a hover colour
     *  changes loudButtons. Numbers say where to look, they are not verdicts. */
    nesting() { const hitsOut = []; const add = (el, row, kind, extra = {}) => hitsOut.push({ sel: sel(el), row, kind, ...extra });
      const txt = (el) => (el.innerText ?? el.textContent ?? "").trim().replace(/\s+/g, " ");
      const root = scope(), depthOf = (el, q) => { let n = 0; for (let p = el.parentElement; p; p = p.parentElement) if (p.matches(q)) n++; return n; };
      // Overlays open at the same time. A wrapper and its own dialog are one layer, so nested matches count
      // once unless the inner one is itself a dialog with its own label.
      const DIALOG = "dialog[open],[role=dialog]:not([aria-hidden=true]),[role=alertdialog],[aria-modal=true]" + (CFG.scope ? "," + CFG.scope : "");
      const layers = [...document.querySelectorAll(DIALOG)].filter((d) => shown(d) && onScreen(d) && cs(d).opacity !== "0").filter((d) => !d.parentElement?.closest(DIALOG) || d.matches("dialog,[role=dialog],[role=alertdialog]") && !!d.parentElement.closest("dialog,[role=dialog],[role=alertdialog]"));
      const confirmLike = (d) => d.matches("[role=alertdialog]") || (!d.querySelector("input,select,textarea") && d.querySelectorAll("button").length <= 3 && txt(d).length < 300);
      if (layers.length > 1 && !(layers.length === 2 && confirmLike(layers[1]))) add(layers.at(-1), "L1", "dialog-on-dialog", { layers: layers.length });
      const TABS = "[role=tablist],[class~=tabs],[class*=tab-list],[class*=tablist]";
      const tabs = all(TABS).filter((t) => !t.parentElement.closest(TABS)); // a styled wrapper and its list are one
      for (const t of tabs) if (t.closest("[role=tabpanel],[class*=tab-panel],[class*=tab-content],[class*=tabpanel]")) add(t, "L2", "tabs-inside-tabs");
      if (tabs.length > 1 && !hitsOut.some((h) => h.kind === "tabs-inside-tabs")) add(tabs[1], "L2", "several-tab-bars-on-one-screen", { n: tabs.length });
      // Submenus: look in the whole document, since menus are drawn at the end of the body.
      if (!root.matches(OVERLAY)) for (const m of document.querySelectorAll("[role=menu] [aria-haspopup]:not([aria-haspopup=false])")) { const d = depthOf(m, "[role=menu]");
        if (d >= 2) add(m, "L3", "menu-three-levels-deep", { text: txt(m).slice(0, 24) }); else if (shown(m) && !m.parentElement.querySelector("[role=menu] [aria-haspopup]:not([aria-haspopup=false])")) add(m, "L3", "submenu (verify it opens no third level)", { text: txt(m).slice(0, 24) }); }
      // A "box" is anything that draws an outline or its own background; three deep is boxes in boxes in boxes.
      const isBox = (el) => { const s = cs(el), r = el.getBoundingClientRect(); if (r.width < 120 || r.height < 48 || el.matches(INTERACTIVE + ",table,table *,label,html,body,main")) return false;
        const sides = ["Top", "Right", "Bottom", "Left"].filter((k) => parseFloat(s[`border${k}Width`]) > 0 && s[`border${k}Style`] !== "none" && !/, 0\)$/.test(s[`border${k}Color`])).length;
        return sides === 4 || s.boxShadow !== "none"; };
      const boxes = new Set([...(root.matches("*") ? [root] : []), ...all("*")].filter(isBox)); let deepest = 0;
      for (const b of boxes) { let d = 1; for (let p = b.parentElement; p; p = p.parentElement) if (boxes.has(p)) d++; deepest = Math.max(deepest, d);
        if (d === 3) add(b, "L4", "box-in-box-in-box"); }
      for (const d of all("details details,[aria-expanded] ~ * [aria-expanded]:not([aria-haspopup]):not([role=combobox])")) if (d.tagName === "DETAILS" || !d.closest("nav,table,[role=tree],[role=treegrid]")) add(d, "L5", "expander-inside-expander");
      for (const nav of document.querySelectorAll("nav")) { if (!shown(nav) || /breadcrumb/i.test(nav.className + (nav.getAttribute("aria-label") || ""))) continue; const items = [...nav.querySelectorAll("a[href],button")].filter(shown);
        const levels = Math.max(0, ...items.map((i) => { let n = 0; for (let p = i.parentElement; p && p !== nav; p = p.parentElement) if (/^(UL|OL|DETAILS)$/.test(p.tagName) && p.parentElement?.closest("li,details")) n++; return n + 1; }));
        if (levels > 2) add(nav, "L6", "navigation-too-deep", { levels });
        if (items.length > 12) add(nav, "L10", "long-navigation", { items: items.length }); }
      for (const t of tabs) if (t.querySelectorAll("[role=tab],button,a").length === 1) add(t, "L8", "single-tab");
      for (const m of all("[role=menu]")) { const n = m.querySelectorAll(":scope [role=menuitem]").length; if (n === 1) add(m, "L8", "menu-with-one-item"); if (n > 10) add(m, "L10", "crowded-menu", { items: n }); }
      // Scroll boxes inside scroll boxes (G10): only ones that really scroll, same direction.
      const scrolls = (el) => /auto|scroll/.test(cs(el).overflowY) && el.scrollHeight > el.clientHeight + 8;
      for (const el of all("*")) if (scrolls(el) && el.tagName !== "TEXTAREA") for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (scrolls(p)) { add(el, "G10", "scroll-box-inside-scroll-box"); break; }
      // The same action offered several times on one screen. Per-row and per-card repeats are normal.
      const acts = all("button,[role=button],a[class*=btn],a[class*=button]").filter((b) => !b.closest("tr,li,[role=row],[class*=card],[class*=row]"));
      const seen = new Map(); for (const b of acts) { const k = (b.getAttribute("aria-label") || txt(b)).toLowerCase(); if (k.length > 2) seen.set(k, [...(seen.get(k) || []), b]); }
      for (const [k, v] of seen) if (v.length > 1) add(v[1], "L14", "same-action-repeated", { text: k.slice(0, 24), n: v.length });
      // Loud buttons: filled with a saturated colour, outside rows.
      const filled = acts.filter((b) => { const m = cs(b).backgroundColor.match(/[\d.]+/g)?.map(Number); return m && (m[3] ?? 1) > 0.5 && Math.max(m[0], m[1], m[2]) - Math.min(m[0], m[1], m[2]) > 40; });
      const content = root.querySelector("table,[role=grid],[role=table],ul[class*=list],[class*=board]"), top = content && shown(content) ? content.getBoundingClientRect().top - root.getBoundingClientRect().top : null;
      const above = top === null ? [] : all(INTERACTIVE).filter((c) => c.getBoundingClientRect().bottom <= content.getBoundingClientRect().top);
      const rowsAbove = new Set(above.map((c) => Math.round(c.getBoundingClientRect().top / 24))).size;
      if (rowsAbove > 3) add(content, "L10", "content-starts-late", { controlRows: rowsAbove, px: px(top) });
      if (filled.length > 1) add(filled[1], "A2", "several-main-actions", { n: filled.length, text: filled.map((b) => txt(b).slice(0, 16)).join(" | ").slice(0, 80) });
      return { hits: hitsOut, load: { controlsOutsideRows: all(INTERACTIVE).filter((c) => !c.closest("tr,li,[role=row]")).length, buttons: acts.length, loudButtons: filled.length,
        fields: all("input:not([type=hidden]),select,textarea").length, switches: all("[role=switch],input[type=checkbox]").filter((c) => !c.closest("tr,[role=row]")).length,
        tabBars: tabs.length, dialogsOpen: layers.length, deepestBox: deepest, controlRowsBeforeContent: rowsAbove, words: txt(root).split(" ").length } }; },

    /** Phase 3.5 L21-L28 — TOO COMPLEX, TOO LONG. One screen as one audience, with the largest real content and every
     *  optional part on: the default record hides both problems. opts.reading: an article or legal page, where length is
     *  fine. opts.daily: selector or visible words of the first thing people come here to do every day. These have
     *  thresholds because "it feels busy" was reported as a taste proposal and nobody acted on it. */
    burden(opts = {}) { const hits = []; const txt = (el) => (el.innerText ?? el.textContent ?? "").trim().replace(/\s+/g, " ");
      const root = scope(), overlay = root.matches(OVERLAY), vh = VH(), box = (el) => el.getBoundingClientRect();
      // The page may scroll inside a box instead of the window. Use whichever holds the most.
      const scrollers = all("*").filter((e) => /auto|scroll/.test(cs(e).overflowY) && e.scrollHeight > e.clientHeight + 8 && e.clientHeight > vh * 0.5 && e.clientWidth > VW() * 0.4);
      const holder = scrollers.sort((a, b) => b.scrollHeight - a.scrollHeight)[0], doc = document.scrollingElement || document.documentElement;
      const inner = holder && holder.scrollHeight > doc.scrollHeight ? holder : overlay ? root : doc, height = inner.scrollHeight, view = inner === doc ? vh : inner.clientHeight || vh;
      const screens = Math.round(height / view * 10) / 10, offset = inner === doc ? scrollY : inner.scrollTop - box(inner).top, topOf = (el) => px(box(el).top + offset);
      const inRow = (c) => c.closest("tbody tr,li,[role=row],[role=listitem],nav"), ctr = all(INTERACTIVE).filter((c) => !c.parentElement?.closest("button,a[href],label button"));
      const outside = ctr.filter((c) => !inRow(c));
      // Rows of tabs, and rows of joined switches that look the same to the person using them.
      const TABS = "[role=tablist],[class~=tabs],[class*=tab-list],[class*=tablist],[class*=segment],[role=radiogroup]";
      const bars = all(TABS).filter((t) => !t.parentElement.closest(TABS) && !inRow(t) && [...t.querySelectorAll("button,a,[role=tab],[role=radio],label")].filter(shown).length > 1);
      const barItems = bars.map((t) => { const real = [...t.querySelectorAll("[role=tab]")].filter(shown); return (real.length ? real : [...t.querySelectorAll("button,a")].filter(shown)).length; });
      const stacked = bars.filter((b) => topOf(b) < view * 1.5).length, peers = Math.max(0, ...barItems);
      const find = (d) => { try { const e = [...root.querySelectorAll(d)].find(shown); if (e) return e; } catch {} return ctr.find((c) => (c.getAttribute("aria-label") || txt(c)).toLowerCase().includes(String(d).toLowerCase())); };
      const daily = opts.daily ? find(opts.daily) : null, dailyTop = daily ? topOf(daily) : null;
      // The same words on several headings or controls that are not rows of a list.
      const names = new Map(); for (const e of [...all("h1,h2,h3,h4,legend"), ...outside.filter((c) => c.matches("button,a,[role=tab]"))]) { const k = txt(e).toLowerCase(); if (k.length > 2 && k.length < 40) names.set(k, (names.get(k) || 0) + 1); }
      const repeated = [...names].filter(([, n]) => n > 2).map(([k, n]) => `${k} x${n}`);
      const optional = all("section,fieldset,details,[class*=card],[class*=panel],[class*=block]").filter((e) => !e.parentElement.closest("section,fieldset,details,[class*=card],[class*=panel],[class*=block]") && box(e).height > 40).length;
      // What makes the page long: the deepest group of like items that still holds most of the height.
      let longest = null; for (const e of all("*")) { const kids = [...e.children].filter(shown); if (kids.length < 5) continue; const tag = kids[0].tagName; if (kids.filter((k) => k.tagName === tag).length < kids.length * 0.7) continue;
        const h = Math.max(e.scrollHeight, box(e).height); if (h > view && (!longest || h > longest.px * 0.6)) longest = { sel: sel(e), items: kids.length, px: px(h) }; }
      // Things needed all the way down that stay at one end.
      const stays = (e) => { for (let p = e; p && p !== document.body; p = p.parentElement) if (/fixed|sticky/.test(cs(p).position)) return true; return inner !== doc && !inner.contains(e); };
      const NEED = /^(save|save changes|publish|next|continue|submit|done|apply|update|previous|back to top)\b/i;
      const lost = screens > 2 ? ctr.filter((c) => !inRow(c) && NEED.test(txt(c) || c.getAttribute("aria-label") || "") && !stays(c)) : [];
      const picker = screens > 2 ? bars.filter((b, i) => barItems[i] > 2 && !stays(b)) : [];
      const over = (row, kind, value, limit, extra = {}) => hits.push({ row, kind, value, limit, ...extra });
      if (stacked >= 3) over("L21", "stacked-rows-of-tabs", stacked, 2, { sels: bars.slice(0, 5).map(sel) });
      if (peers > 7) over("L22", "too-many-tabs-side-by-side", peers, 7);
      if (opts.daily && !daily) over("L23", "daily-tool-not-found", 0, 1, { looked: opts.daily }); else if (dailyTop !== null && dailyTop > view) over("L23", "daily-tool-below-first-screen", dailyTop, view);
      if (outside.length >= 40) over("L24", "too-many-controls", outside.length, 39);
      if (repeated.length) over("L25", "same-name-used-again", repeated.length, 0, { names: repeated.slice(0, 6) });
      if (!opts.reading && screens > 4) over("L26", "page-too-long", screens, 4, { because: longest });
      if (lost.length) over("L27", "needed-control-scrolls-away", lost.length, 0, { names: [...new Set(lost.map((c) => txt(c).slice(0, 24)))].slice(0, 5) });
      if (picker.length && !opts.reading) over("L28", "picker-scrolls-away", picker.length, 0, { sels: picker.slice(0, 3).map(sel) });
      // Three limits passed on one screen, or a page over ten screens, is what people call unusable.
      const big = hits.filter((h) => h.row !== "L25").length, severity = big >= 3 || (!opts.reading && screens > 10) ? "HIGH" : big ? "MEDIUM" : hits.length ? "LOW" : null;
      return { numbers: { height: px(height), screens, controlsOutsideRows: outside.length, controlsTotal: ctr.length, tabRowsStacked: stacked, mostTabsInARow: peers, dailyTop, blocks: optional, repeatedNames: repeated.length, longest }, hits, severity }; },

    /** Phase 3.6 DESIGN PRINCIPLES — the measurable rows of phases/design-principles.md. Candidates, not verdicts. */
    principles() { const out = []; const add = (el, row, kind, extra = {}) => out.push({ sel: typeof el === "string" ? el : sel(el), row, kind, ...extra });
      const txt = (el) => (el.innerText ?? el.textContent ?? "").trim().replace(/\s+/g, " ");
      const root = scope(), inOverlay = root.matches(OVERLAY), box = (el) => el.getBoundingClientRect();
      const overlapX = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0;
      const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number), vivid = (c) => { const [r, g, b, a = 1] = rgb(c); return a > 0.5 && Math.max(r, g, b) - Math.min(r, g, b) > 50; };

      // V2 proximity: a label above its field must sit nearer to that field than to the previous one.
      const fields = all("input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]),select,textarea").filter((f) => f.labels?.length);
      fields.forEach((f, i) => { const l = box(f.labels[0]), b = box(f); if (!i || l.bottom > b.top + 2 || f.labels[0].contains(f)) return;
        const prev = box(fields[i - 1]); if (prev.bottom > l.top || !overlapX(prev, l)) return;
        const own = b.top - l.bottom, other = l.top - prev.bottom; if (own >= other && own > 2) add(f.labels[0], "V2", "label-nearer-wrong-field", { own: px(own), other: px(other), text: txt(f.labels[0]).slice(0, 24) }); });

      // V3 and V4: headings
      const heads = all("h1,h2,h3,h4").filter((h) => txt(h));
      for (const h of heads) { const p = h.previousElementSibling, n = h.nextElementSibling; if (!p || !n || !shown(p) || !shown(n)) continue;
        const above = box(h).top - box(p).bottom, below = box(n).top - box(h).bottom; if (above >= 0 && below > above + 4) add(h, "V3", "heading-nearer-what-came-before", { above: px(above), below: px(below), text: txt(h).slice(0, 24) }); }
      const size = (h) => parseFloat(cs(h).fontSize), byLevel = {}; for (const h of heads) (byLevel[h.tagName] ??= []).push(size(h));
      const lv = Object.keys(byLevel).sort(); for (let i = 1; i < lv.length; i++) if (Math.max(...byLevel[lv[i]]) > Math.min(...byLevel[lv[i - 1]])) add(heads.find((h) => h.tagName === lv[i]), "V4", "lower-heading-looks-bigger", { v: `${lv[i]} ${Math.max(...byLevel[lv[i]])}px, ${lv[i - 1]} ${Math.min(...byLevel[lv[i - 1]])}px` });
      const h1 = [...document.querySelectorAll("h1")].filter((h) => h.textContent.trim() && cs(h).display !== "none" && !h.closest("[hidden]")).length; // whole page, visually-hidden ones too
      if (!inOverlay && h1 !== 1) add(":root", "V4", "main-heading-count", { n: h1 });
      const sizes = new Set(all("*").filter((e) => [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())).map((e) => cs(e).fontSize)); if (sizes.size > 8) add(":root", "V4", "many-text-sizes", { n: sizes.size, v: [...sizes].sort((a, b) => parseFloat(a) - parseFloat(b)).join(" ") });

      // V6: colour as the only signal
      for (const el of all("span,i,b,div")) { const r = box(el); if (el.childElementCount || txt(el) || r.width > 16 || r.height > 16 || r.width < 5 || r.height < 5 || !vivid(cs(el).backgroundColor)) continue;
        if (!el.getAttribute("aria-label") && !el.title && !txt(el.parentElement)) add(el, "V6", "colour-only-status", { v: cs(el).backgroundColor }); }
      for (const a of all("p a[href],li a[href]")) { const p = a.parentElement, s = cs(a), q = cs(p); if (a.closest("nav") || txt(p).length < txt(a).length + 20) continue;
        if (!/underline/.test(s.textDecorationLine) && s.borderBottomWidth === "0px" && s.fontWeight === q.fontWeight && s.backgroundColor === q.backgroundColor) add(a, "V6", "link-only-by-colour", { text: txt(a).slice(0, 24) }); }

      // V7: pictures. Unloaded lazy images have no natural size yet, so only a finished load can be broken.
      for (const im of all("img")) { const r = box(im), nw = im.naturalWidth, nh = im.naturalHeight; if (im.complete && !nw && im.currentSrc) { add(im, "V7", "broken-image", { v: im.currentSrc.slice(-40) }); continue; } if (!nw || r.width < 24) continue;
        const vector = /\.svg(\?|$)|^data:image\/svg/.test(im.currentSrc), fit = cs(im).objectFit;
        if (fit === "fill" && Math.abs((r.width / r.height) / (nw / nh) - 1) > 0.04) add(im, "V7", "stretched-image", { v: `${nw}x${nh} shown ${px(r.width)}x${px(r.height)}` });
        const need = fit === "contain" || fit === "scale-down" ? Math.min(r.width, r.height * nw / nh) : r.width; if (!vector && nw < need * 0.95) add(im, "V7", "blurry-image", { v: `${nw}px shown at ${px(need)}px` }); }

      // V11: slow interface movement, on controls and overlays only (a scroll reveal is not a response).
      for (const el of all(INTERACTIVE)) { const d = Math.max(...cs(el).transitionDuration.split(",").map((t) => parseFloat(t) * (/ms/.test(t) ? 1 : 1000))); if (d > 500) add(el, "V11", "slow-response-animation", { ms: d }); }
      // V12: how much of the window fixed bars take. Counts each covered pixel row once.
      if (!inOverlay) { const rows = new Set(); for (const el of document.querySelectorAll("body *")) { const s = cs(el); if (!/fixed|sticky/.test(s.position) || !shown(el) || s.opacity === "0" || s.pointerEvents === "none") continue; let r = box(el); if (s.position === "sticky") { if (r.top > VH()) continue; // where it will sit once the page scrolls
            if (s.top !== "auto") r = { width: r.width, height: r.height, top: parseFloat(s.top), bottom: parseFloat(s.top) + r.height }; else if (s.bottom !== "auto") r = { width: r.width, height: r.height, top: VH() - r.height, bottom: VH() }; else continue; }
          if (r.width < VW() * 0.8 || r.height > VH() * 0.8 || (r.top > 2 && r.bottom < VH() - 2)) continue; for (let y = Math.max(0, px(r.top)); y < Math.min(VH(), r.bottom); y++) rows.add(y); }
        if (rows.size > VH() * 0.25) add(":root", "V12", "fixed-bars-eat-the-screen", { percent: px(100 * rows.size / VH()) }); }

      // X6: right-to-left text laid out left to right
      const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/g;
      for (const el of all("*")) { if (el.childElementCount) continue; const t = txt(el), letters = t.replace(/[\s\d\p{P}]/gu, ""), n = (t.match(RTL) || []).length;
        if (n > 8 && n > letters.length * 0.6 && cs(el).direction === "ltr" && cs(el).unicodeBidi !== "plaintext") add(el, "X6", "rtl-text-laid-out-ltr", { text: t.slice(0, 24) }); }
      // X11: what the page looks like from outside
      if (!inOverlay) { const has = (q) => document.querySelector(q); if (!has("link[rel~=icon]")) add(":root", "X11", "no-tab-icon-declared (check /favicon.ico)");
        if (!has("meta[name=description][content]")) add(":root", "X11", "no-description"); if (!has("meta[property='og:title']") || !has("meta[property='og:image']")) add(":root", "X11", "no-share-title-or-picture"); }
      // V5: shared left edges. A count to compare between surfaces, not a hit.
      const edges = new Map(); for (const el of all("h1,h2,h3,p,label,input,select,table,form,button")) { const x = Math.round(box(el).left / 2) * 2; edges.set(x, (edges.get(x) || 0) + 1); }
      return { hits: out, textSizes: sizes.size, leftEdges: edges.size, loneEdges: [...edges.values()].filter((n) => n === 1).length }; },

    /** THE CHECKLIST. Every interactive node in document order — machine-generated so it cannot omit one. */
    enumerate() { let n = 0;
      return all(INTERACTIVE).map((el) => { const r = el.getBoundingClientRect(); return { n: ++n, sel: sel(el),
        tag: el.tagName.toLowerCase(),
        label: (el.getAttribute("aria-label") || el.getAttribute("data-tip") || el.textContent || el.value || "")
          .trim().replace(/\s+/g, " ").slice(0, 48),
        opens: el.getAttribute("aria-controls") || el.dataset.drawer || el.dataset.tab || el.dataset.view || "",
        disabled: el.disabled === true || el.getAttribute("aria-disabled") === "true",
        x: px(r.x), y: px(r.y), w: px(r.width), h: px(r.height) }; }); },

    // NOTE: there is deliberately no live focus-ring probe. `el.focus()` does not make an element
    // match :focus-visible when the browser window itself is not focused — which it never is while
    // being driven remotely — so such a check reports 100% failure on a page whose CSS is fine.
    // The :focus coverage in feedback() reads the stylesheet instead, which is window-independent.

    /** Roll a finding list up by shape, so 15 identical table rows read as one finding with n=15
     *  rather than 15 findings. Raw counts of repeated rows drown the signal in a long table. */
    group(list, extra = "") { const m = new Map();
      for (const f of list) { const k = f.sel.replace(/:nth\(\d+\)/g, "") + "|" + (f.kind || "") + "|" + (extra ? f[extra] : "");
        const hit = m.get(k); if (hit) { hit.n++; continue; } m.set(k, { ...f, n: 1 }); }
      return [...m.values()]; },

    snapshot(id) { const raw = { dead: this.dead(), soft: this.soft(), digits: this.digits(), natives: this.natives(),
        overflow: this.overflow(), feedback: this.feedback(), titles: this.titles(),
        shadows: this.shadows(), tells: this.tells(), quiet: this.quiet(), cls: this.cls(), fit: this.fit(), qol: this.qol(), ease: this.ease() };
      const nest = this.nesting(); raw.nesting = nest.hits; const pr = this.principles(); raw.principles = pr.hits;
      const r = { id, url: location.href, hash: location.hash, vw: VW(), vh: VH(),
        tables: this.tables(), controls: this.enumerate(), variants: this.variants(), brand: this.brand(), burden: this.burden(CFG.burden || {}), load: { ...nest.load, textSizes: pr.textSizes, leftEdges: pr.leftEdges, loneEdges: pr.loneEdges } };
      for (const [k, v] of Object.entries(raw)) r[k] = this.group(v);
      r.counts = Object.fromEntries(Object.entries(r).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.length]));
      r.instances = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v.length]));
      return r; },
  };
})();

// Real layout shift, armed from first paint. Read window.__CLS after an interaction.
window.__CLS = 0;
try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__CLS += e.value; })
  .observe({ type: "layout-shift", buffered: true }); } catch {}
"probe installed";
