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
  // Scope to the open drawer if there is one, else the visible view — mirrors how app.js:358 shows views.
  const scope = () => document.querySelector('.drawer[aria-hidden="false"], .drawer.open')
    || [...document.querySelectorAll(".view")].find((v) => !v.hidden && shown(v)) || document.body;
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
  const INTERACTIVE = "button,a[href],input,select,textarea,[role=button],[role=tab],[role=menuitem],"
    + "[role=option],[role=switch],[tabindex]:not([tabindex='-1']),th[data-sort],th[data-asort],th[data-msort],"
    + "th[data-sigsort],th[data-techsort],th[data-scsort],th[data-rsort],tr[data-id],tr[data-open],.row-click";
  // A disabled control legitimately has no hover/press state — flagging it is a false positive.
  const enabled = (el) => !(el.disabled === true || el.getAttribute("aria-disabled") === "true" || el.closest("[disabled]"));
  const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2B00}-\u{2BFF}]/u;

  return {
    /** THE ONE LAW: a container wider/taller than its content must be filled or shrunk. */
    dead(min = 24) { const out = [];
      for (const el of all(".card,.panel,.stat,.kpi,.tile,section,.toolbar,.bar,.side-panel,fieldset,.empty,.od-panel,.ms-panel,.seg")) {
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

    /** enhanceSelect (app.js:2824) keeps the native node and tags it, so "any select" is the wrong test. */
    natives() { return all("select:not([data-od])").map((el) => ({ sel: sel(el), id: el.id })); },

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

    /** Native title= where the portal tooltip (app.js:104) should be. */
    titles() { return all("[title]").map((el) => ({ sel: sel(el), title: el.getAttribute("title").slice(0, 40) })); },

    /** Resting cards are flat; only genuinely floating layers get elevation. */
    shadows() { const floating = (el) => el.closest(".drawer,.od-panel,.ms-panel,#tipPortal,[role=dialog],[role=menu],.toast,.toasts,.fetch-dock,#fdPanel,.bulk-bar,#bulkBar,#homeAddMenu");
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
        shadows: this.shadows(), tells: this.tells(), cls: this.cls() };
      const r = { id, url: location.href, hash: location.hash, vw: innerWidth, vh: innerHeight,
        tables: this.tables(), controls: this.enumerate() };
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
