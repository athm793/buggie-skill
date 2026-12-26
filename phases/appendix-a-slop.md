# Buggie — Appendix A: AI-slop design tells

Used by Phase 2.7·VC (`ui-sweep.md`) and by `slop-scan.mjs`.

## Appendix A — AI-slop / "vibe-coded" design tells (detect → why → cure)

Ranked roughly by how often people name them as the giveaway. **Detect** columns are literal grep patterns / computed-style checks — run them, cite the hit as evidence. **Cure** is always *toward the project's brand anchor* (§2.7·VC Step 1), never toward another default. A tell is only a finding when it's an **unowned default**, not a choice the project's standards declare.

| # | Tell | Detect (grep / computed style) | Why it reads as AI | Cure (anchored) |
|---|---|---|---|---|
| 1 | AI-purple / lavender accent & purple→blue gradients | `purple\|violet\|indigo\|#8b5cf6\|#7c3aed\|#a855f7\|from-purple\|to-blue\|from-violet\|from-indigo`; computed `background-image` gradient at hue 250–290 on hero/CTA/buttons | "VibeCode purple" leaks from image-gen and default landing prompts — the single loudest tell | Pick ONE real brand color (not violet). Solid fill, or a subtle gradient in the brand hue only |
| 2 | Permanent dark theme, no light mode | one hardcoded near-black bg (`bg-[#0a0a0a]\|slate-950\|zinc-950`), no toggle, no `prefers-color-scheme` | 34% top tell; also usually paired with low-contrast body text | Choose the theme on purpose; support both where sensible; fix contrast to AA |
| 3 | Gradient hero text | `bg-clip-text` + `text-transparent` + gradient | Instant AI-landing signature | Solid color; create emphasis with type scale/weight, not a rainbow |
| 4 | Neon glow / big colored box-shadow | `box-shadow: 0 0 \d+px <color>`, `shadow-[...]` with color + large blur, `drop-shadow` glows | "Glow = AI hero" | Flat cards + 1px hairline border; elevation only for floating layers |
| 5 | Emoji used as icons | emoji unicode in JSX/labels; nav/list items starting with an emoji | Named tell; reads as unfinished | Inline SVG (Lucide-style, `currentColor`) — never emoji glyphs |
| 6 | Untouched shadcn/Tailwind defaults | default `rounded-md`, default `border`, default focus `ring-2 ring-offset`, Inter as the only font, unmodified shadcn component look | "they all look the same" — the base kit unchanged | Customize the tokens: radius, border color, shadow, focus ring, to the brand |
| 7 | Default / cliché type | `font-family`/`next/font` = Inter only; the Space Grotesk + Instrument Serif combo; serif-*italic* accent words | Default font stacks + a known AI combo | A deliberate pairing that fits the brand; emphasis via weight/size |
| 8 | Centered-hero + badge-above-H1 + 3 identical icon cards | hero `text-center` with a pill badge above the H1; `grid-cols-3` of twin `<Card>` icon+title+blurb | 22% icon-card grids — the canonical AI landing skeleton | Asymmetric/left-aligned hero, a real product visual, differentiated sections instead of three twins |
| 9 | Colored left-border rail on cards | `border-l-[2-4]`, `border-left: …solid <color>` | Template tell (also banned by the project's own standards) | Status via pill/dot; no accent side-rail |
| 10 | Eyebrow labels, all caps + wide tracking | `uppercase tracking-[wider]` on section labels; `quiet()` `all-caps-label`; a small label above a heading that already says it | AI over-uses the eyebrow label | Delete the eyebrow; the heading carries it. Sentence case; keep uppercase only where the project declares it |
| 11 | Filler blocks: zero-padded "01/02/03" numbering, invented stats | `>01<`, `step: "01"`; `6,545+`, `10k+`, `7x faster`, `99.9%`. For each number, ask where it comes from | Template padding with no real data | A number with a source, the actual product UI in its place, or delete the section |
| 12 | Placeholder content shipped | `Lorem ipsum`, `Acme`, `Your Company`, dummy avatars/testimonials, `href="#"` | Unfinished AI scaffold left in | Real content, or remove the section entirely |
| 13 | Over-rounded / over-soft everything | blanket `rounded-2xl`/`rounded-3xl` on every surface | Default AI softness | A chosen radius scale applied intentionally |
| 14 | Marketing whitespace on an app surface | uniform huge `py-16/20/24`, no density on a workspace/dashboard | Reads as a template landing, not a tool | Density tokens; tight, purposeful spacing |
| 15 | Mesh-blob / multi-color gradient backgrounds | multiple `blur-3xl` colored circles, `radial-gradient` blobs | AI hero decoration | Remove, or one subtle brand-hue element |
| 16 | Generic AI copy | `Unlock\|Supercharge\|Seamless\|Effortless\|Elevate\|Transform your` | AI marketing voice | Specific, concrete copy (route through the `avoid-ai-writing` skill) |
| 17 | Sparkle icon, usually on anything AI | `Sparkles`, `IconSparkles`, `lucide-sparkles`; `quiet()` `sparkle-icon` | The stock "AI" symbol; it says nothing about what the button does | An icon for the action itself (write, search, summarise), or no icon |
| 18 | Facts strung together with separator characters | `word · word`, `a \| b`, `x • y`; `quiet()` `separator-chars`. Browser-tab titles are exempt (3.5 A3) | Three facts in one grey line: layout skipped, nothing stands out | Give each fact a place: a column, its own line, space between them. Often one of them can go |
| 19 | Decorative characters in headings and lists | `¶ § ※ ❖ ◆ ✦ ▸ →` opening a heading or item | Ornament standing in for typography | Plain text and the list's own marker |
| 20 | A badge on everything | `quiet()` `badge-says-the-default`: the same badge on 80% or more of the rows; badges holding plain metadata | When every row is marked, no mark is noticed | Badge only the exception (Overdue, Failed). The normal case is plain text or nothing. A status column people sort and filter by may stay |
| 21 | Slogan copy: "X, not Y", "not just X", cute headings | `not just`, `more than just`, `…, not …` in headings; headings that could sit on any product | The best-known cadence of generated text | Say literally what the thing is or does. A heading names its section |
| 22 | Decorative icons | an icon beside every heading, card title or list item, all in one tint; delete it and nothing is lost | Filling, like the icon in tell 8 | Icons only where they help find or recognise something: actions, navigation, file types, brands |
| 23 | Monospace as a style | `quiet()` `monospace-prose`; `font-mono` on labels, dates, menu and dropdown options | "Technical" costume | Monospace only for literal machine text: code, commands, ids. Everything else in the body font, with tabular digits where numbers line up |
| 24 | Pulsing "live" dots | `tells()` `live-pulse`; `animate-ping` | Movement that reports nothing | Say when it was last updated (3.5 D11), or remove it |

**Upsell and promotion are the exception.** They may use colour, repeat their button and appear before the person can act on them, and a locked feature stays visible with what unlocks it. What they may not do is mislead (3.5 K2, 3.6 W6).

**Fix order that actually works:** (1) set the brand anchor, (2) replace tells #1–#7 (color, theme, glow, icons, type, defaults) — these carry ~70% of the "looks AI" signal, (3) rework the layout skeleton (#8), (4) sweep the rest. Verify by re-screenshotting and re-grepping: zero tell-pattern hits + a coherent brand = not vibe-coded.

*Catalog synthesized from the ranked Reddit data in [JCarterJohnson/vibecoded-design-tells](https://github.com/JCarterJohnson/vibecoded-design-tells), the cure approach from [VoltAgent/awesome-design-md](https://github.com/voltagent/awesome-design-md) and [maxbogo/awesome-ai-tools-for-ui](https://github.com/maxbogo/awesome-ai-tools-for-ui), reconciled with this workspace's own UI standards. Tells 17–24 and the "less on the screen" rules in 2.7j, 3.5 L29–L34 and 3.6 V13–V14 were worked out from the rules in [gwevans/skills `deslop-ui`](https://github.com/gwevans/skills).*
