# Design tokens

- Brand: teal `#0f766e` (hover `#115e59`). Text `#0f172a`, muted `#475569`, border `#e2e8f0`, surface `#ffffff`, canvas `#f8fafc`.
- Font: Geist, falling back to system sans.
- Radius: 6px on controls and cards. Pills are fully rounded.
- Shared components: `src/components/ui/` — use `Button`, `Modal`, `Select`, `Pill`. Do not build new ones per feature.
- Controls stay on one line; long names truncate with an ellipsis and show the full text in a tooltip.
