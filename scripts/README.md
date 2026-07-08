# buggie scanners

Deterministic, dependency-free Node scanners that back `/buggie`'s Appendix A (design tells) and Appendix B (security). They turn "don't make it look vibe-coded / don't ship it insecure" into a **grep you can gate CI on** — no model judgment required for the mechanical checks.

Canonical location: `~/.claude/buggie/scripts/`. Copy this folder into a project as `.buggie/scripts/` to run it locally / in CI, or run it in place pointing at a project root.

## Usage

```bash
# scan the current project
node ~/.claude/buggie/scripts/slop-scan.mjs .        # AI-slop design tells   → exit 1 on HIGH tells
node ~/.claude/buggie/scripts/sec-scan.mjs  .        # vibe-coded security    → exit 1 on CRITICAL
node ~/.claude/buggie/scripts/buggie-scan.mjs .      # both, combined exit code

# machine-readable
node ~/.claude/buggie/scripts/buggie-scan.mjs . --json
```

Requires Node 18+ (ESM). No `npm install`.

## What each checks

**slop-scan.mjs** — grep + heuristic for the ranked tells: AI-purple/violet gradients, gradient hero text, neon glow, emoji-as-icons, Inter-default, left-border rails, all-caps eyebrows, over-rounding, mesh blobs, placeholder content, generic copy, and permanent-dark-theme (dark bg + no toggle). HIGH tells gate CI; MED tells are review-only. Each hit prints the file:line and the anchored cure.

**sec-scan.mjs** — the CRITICAL few that actually breach AI-generated apps: hardcoded/`NEXT_PUBLIC_` secrets, `.env` committed or in git history, Supabase-without-RLS-evidence, Firebase `if true` rules, unauthenticated mutation API routes (Next.js `app/`+`pages/api`), plus XSS sinks, `*` CORS, and unresolved/possibly-hallucinated dependencies.

## Suppressing owned choices

Both scanners are *heuristics* — they flag defaults, and some "defaults" are deliberate. Declare owned decisions in a project-root `.buggierc.json`:

```json
{ "allow": ["dark-theme", "purple", "all-caps-eyebrow", "cors"] }
```

An id in `allow` is skipped. Use it when your brand genuinely is purple, or dark-only is intentional — otherwise fix, don't suppress.

## CI gate (GitHub Actions example)

```yaml
- name: buggie scan
  run: node .buggie/scripts/buggie-scan.mjs .
```

Non-zero exit fails the job. Pair with `/buggie --ux` and `/buggie --security` for the live checks static analysis can't do (computed styles, real auth probes, IDOR).

## Limits (honest)

Static heuristics: false negatives are possible (a dynamic auth guard grep can't see, a tell built at runtime). Green here means "no *static* hits," not "verified safe/clean." The live buggie phases are the second half.
