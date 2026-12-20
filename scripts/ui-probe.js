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
  const cs = (el) => getComputedStyle(el);
  // `clip: rect(0,0,0,0)` is the classic visually-hidden idiom — the element keeps a real box (so it
  // stays focusable and screen-reader visible) but paints nothing. Counting those as visible reported
  // every enhanced <select>'s hidden native element as an unstyled control.
  const shown = (el) => { const r = el.getBoundingClientRect(); const s = cs(el);
    return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.display !== "none"
      && !/^rect\(0p?x?,? 0p?x?,? 0p?x?,? 0p?x?\)$/.test((s.clip || "").replace(/\s+/g, " ")); };
  const sel = (el) => { if (el.id) return "#" + el.id;
    const c = [...el.classList].slice(0, 2).join(".");
    const i = el.parentElement ? [...el.parentElement.children].indexOf(el) : 0;
    return `${el.tagName.toLowerCase()}${c ? "." + c : ""}:nth(${i})`; };
  const CFG = window.__AUDIT_CONFIG || {};
  // Scope to the open overlay if there is one, else the visible view, else the body.
  const OVERLAY = [CFG.scope, 'dialog[open]', '[role=dialog]:not([aria-hidden=true])', '[aria-modal=true]',
    '.drawer[aria-hidden="false"]', '.drawer.open', '[data-state=open][role=dialog]'].filter(Boolean).join(',');
  const VIEWS = CFG.views || '.view, main, [role=main]';
  const scope = () => [...document.querySelectorAll(OVERLAY)].filter(shown).pop()
    || [...document.querySelectorAll(VIEWS)].find((v) => !v.hidden && shown(v)) || document.body;
  const all = (s, r) => [...(r || scope()).querySelectorAll(s)].filter(shown);

  // Collect every selector in every stylesheet that carries an interaction pseudo-class, once.
  const pseudo = (() => { const out = { hover: [], active: [], focus: [] };
    for (const ss of document.styleSheets) { let rules; try { rules = ss.cssRules; } catch { continue; }
      for (const r of rules || []) { const t = r.selectorText; if (!t) continue;
        if (t.includes(":hover")) out.hover.push(t.replace(/:hover/g, ""));
        if (t.includes(":active")) out.active.push(t.replace(/:active/g, ""));
        if (t.includes(":focus")) out.focus.push(t.replace(/:focus-visible/g, "").replace(/:focus/g, "")); } }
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
      if (document.documentElement.scrollWidth > innerWidth + 1)
        out.push({ sel: ":root", scrollW: document.documentElement.scrollWidth, clientW: innerWidth });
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

    /** 2.7i QUALITY OF LIFE — the measurable part. Each item is a small friction a user feels every day.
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
      for (const f of all("form")) if (!f.querySelector("button:not([type=button]),input[type=submit]"))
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
        shadows: this.shadows(), tells: this.tells(), cls: this.cls(), fit: this.fit(), qol: this.qol() };
      const r = { id, url: location.href, hash: location.hash, vw: innerWidth, vh: innerHeight,
        tables: this.tables(), controls: this.enumerate(), variants: this.variants(), brand: this.brand() };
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
