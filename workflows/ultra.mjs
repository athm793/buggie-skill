export const meta = {
  name: 'buggie-ultra',
  description: 'Full-firm code review: parallel specialists, 3-lens adversarial verification per finding, completeness loop until two dry rounds',
  whenToUse: 'Invoked by /buggie --ultra. Expects the main thread to have already run Phase 0 (green baseline, scanners, work-list, roster) and to pass the roster in args.',
  phases: [
    { title: 'Hunt', detail: 'each specialist reviews its own file set' },
    { title: 'Verify', detail: 'three skeptics per finding, each trying to refute it' },
    { title: 'Completeness', detail: 'find what nobody looked at, then go look at it' },
  ],
}

// ---------------------------------------------------------------------------
// args (supplied by the /buggie main thread, which owns Phase 0 and the filesystem):
//   root        absolute repo root
//   roster      [{ agent, brief, files, label }]  — already staffed from the work-list
//   baseline    path to .buggie/baseline-green.json ('' if the gate was skipped)
//   scanners    path to the shared scanner JSON ('' if none)
//   runDir      .buggie/run-<stamp>/ — where the main thread will read agent output
//   maxRounds   optional hard cap on completeness rounds (default 4)
// ---------------------------------------------------------------------------

const A = args || {}
const ROOT = A.root || '.'
const ROSTER = Array.isArray(A.roster) ? A.roster : []
const MAX_ROUNDS = A.maxRounds || 4
const VERIFY_CAP = 40 // per specialist; anything dropped is logged, never silent

if (!ROSTER.length) {
  log('No roster supplied — nothing to staff. Pass args.roster from the buggie main thread.')
  return { findings: [], coverage: [], rounds: 0, error: 'empty-roster' }
}

const FINDINGS_SCHEMA = {
  type: 'object',
  required: ['findings', 'coverage'],
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        required: ['type', 'severity', 'confidence', 'category', 'file', 'anchor', 'claim', 'evidence'],
        properties: {
          type: { type: 'string' },
          severity: { type: 'string', enum: ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] },
          confidence: { type: 'string', enum: ['CONFIRMED', 'PROBABLE', 'UNVERIFIED'] },
          category: { type: 'string' },
          owner: { type: 'string' },
          file: { type: 'string' },
          anchor: { type: 'string' },
          line: { type: 'number' },
          claim: { type: 'string' },
          evidence: { type: 'string' },
          trigger: { type: 'string' },
          effort: { type: 'string' },
          impact: { type: 'string' },
          fix: { type: 'string' },
        },
      },
    },
    coverage: {
      type: 'object',
      required: ['covered', 'skipped'],
      properties: {
        covered: { type: 'array', items: { type: 'string' } },
        skipped: { type: 'array', items: { type: 'string' } },
      },
    },
  },
}

const VERDICT_SCHEMA = {
  type: 'object',
  required: ['verdict', 'reason', 'evidence'],
  properties: {
    lens: { type: 'string' },
    verdict: { type: 'string', enum: ['REFUTED', 'UPHELD', 'UNDECIDED'] },
    reason: { type: 'string' },
    evidence: { type: 'string' },
    repro: { type: 'string' },
    severity_adjustment: { type: 'string', enum: ['none', 'raise', 'lower'] },
    adjustment_reason: { type: 'string' },
  },
}

const GAPS_SCHEMA = {
  type: 'object',
  required: ['gaps', 'dry'],
  properties: {
    gaps: {
      type: 'array',
      items: {
        type: 'object',
        required: ['what', 'risk', 'assign_to', 'brief'],
        properties: {
          what: { type: 'string' },
          why_it_matters: { type: 'string' },
          risk: { type: 'string', enum: ['HIGH', 'MEDIUM', 'LOW'] },
          assign_to: { type: 'string' },
          brief: { type: 'string' },
        },
      },
    },
    distrusted_empties: { type: 'array', items: { type: 'object' } },
    dry: { type: 'boolean' },
  },
}

const SHARED = [
  `Repo root: ${ROOT}`,
  A.baseline ? `Pre-existing failures (NOT your findings) are recorded in: ${A.baseline}. Read it first.` : 'No green baseline was established — say so in your coverage record.',
  A.scanners ? `Shared deterministic scanner output (already run for you, do not re-run): ${A.scanners}` : '',
  'Return the structured object you were asked for. No prose.',
].filter(Boolean).join('\n')

const LENSES = ['reachability', 'upstream-guard', 'reproduction']

function huntPrompt(unit) {
  return [
    unit.brief,
    '',
    `Your file set (review ONLY these): ${unit.files}`,
    '',
    SHARED,
  ].join('\n')
}

function skepticPrompt(f, lens) {
  // Deliberately withholds the finder's reasoning: a skeptic shown the argument
  // grades the argument, a skeptic shown only the claim goes and reads the code.
  return [
    `Someone claims this is a defect. Try to prove them WRONG.`,
    '',
    `Claim: ${f.claim}`,
    `Location: ${f.file}${f.anchor ? ' :: ' + f.anchor : ''}${f.line ? ' (around line ' + f.line + ')' : ''}`,
    `Claimed severity: ${f.severity}`,
    '',
    `Your assigned lens: ${lens}.`,
    'You have NOT been given the reporter\'s reasoning, and you must not ask for it. Reach your own verdict from the code.',
    'REFUTED requires naming the specific guard, constraint, or unreachability that settles it. Uncertainty is UNDECIDED, never REFUTED.',
    '',
    `Repo root: ${ROOT}`,
  ].join('\n')
}

// --- Act 1 + 2: hunt, and verify each specialist's findings the moment it finishes ---

phase('Hunt')

const hunted = await pipeline(
  ROSTER,
  (unit) =>
    agent(huntPrompt(unit), {
      agentType: unit.agent,
      label: unit.label || unit.agent,
      phase: 'Hunt',
      schema: FINDINGS_SCHEMA,
    }),
  async (result, unit) => {
    if (!result) return { unit, findings: [], coverage: { covered: [], skipped: ['agent failed or returned nothing'] } }
    const all = result.findings || []
    const worth = all.filter((f) => f.severity !== 'LOW')
    const lows = all.filter((f) => f.severity === 'LOW')

    let toVerify = worth
    if (worth.length > VERIFY_CAP) {
      const rank = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 }
      toVerify = [...worth].sort((a, b) => (rank[b.severity] || 0) - (rank[a.severity] || 0)).slice(0, VERIFY_CAP)
      log(`${unit.agent}: ${worth.length} non-LOW findings exceeds the ${VERIFY_CAP} verification cap — ${worth.length - VERIFY_CAP} lowest-severity go UNVERIFIED, not dropped.`)
    }
    const unverified = worth.filter((f) => !toVerify.includes(f))

    const judged = await parallel(
      toVerify.map((f) => () =>
        parallel(
          LENSES.map((lens) => () =>
            agent(skepticPrompt(f, lens), {
              agentType: 'adversarial-skeptic',
              label: `refute:${lens}:${(f.anchor || f.file || 'finding').slice(0, 28)}`,
              phase: 'Verify',
              schema: VERDICT_SCHEMA,
            })
          )
        ).then((votes) => {
          const v = votes.filter(Boolean)
          const refuted = v.filter((x) => x.verdict === 'REFUTED')
          const upheld = v.filter((x) => x.verdict === 'UPHELD')
          // Majority refutes → dead. Otherwise upheld-majority earns CONFIRMED;
          // anything else is honest doubt, which stays in the report as UNVERIFIED.
          if (v.length && refuted.length > v.length / 2) {
            return { ...f, verdict: 'REFUTED', refutedBy: refuted.map((x) => x.reason) }
          }
          const adj = v.find((x) => x.severity_adjustment && x.severity_adjustment !== 'none')
          return {
            ...f,
            verdict: 'UPHELD',
            confidence: upheld.length > v.length / 2 ? 'CONFIRMED' : 'UNVERIFIED',
            evidence: `${f.evidence}\n— survived ${v.length} refutation attempt(s): ${v.map((x) => `[${x.lens || '?'}/${x.verdict}] ${x.reason}`).join(' | ')}`,
            severityNote: adj ? `${adj.severity_adjustment}: ${adj.adjustment_reason}` : '',
          }
        })
      )
    )

    const survivors = judged.filter(Boolean).filter((f) => f.verdict !== 'REFUTED')
    const killed = judged.filter(Boolean).filter((f) => f.verdict === 'REFUTED')
    log(`${unit.agent}: ${all.length} raised → ${killed.length} refuted → ${survivors.length + lows.length + unverified.length} reported`)

    return {
      unit,
      findings: [
        ...survivors,
        ...unverified.map((f) => ({ ...f, confidence: 'UNVERIFIED', evidence: `${f.evidence}\n— not verified: verification cap reached this round` })),
        ...lows,
      ],
      refuted: killed,
      coverage: result.coverage || { covered: [], skipped: [] },
    }
  }
)

let findings = hunted.filter(Boolean).flatMap((r) => r.findings.map((f) => ({ ...f, agent: r.unit.agent })))
let refuted = hunted.filter(Boolean).flatMap((r) => r.refuted || [])
let coverage = hunted.filter(Boolean).map((r) => ({ agent: r.unit.agent, ...r.coverage }))

// --- Act 3: keep looking until two consecutive rounds find nothing left uncovered ---

phase('Completeness')

let dry = 0
let round = 0

while (dry < 2 && round < MAX_ROUNDS) {
  if (budget.total && budget.remaining() < 80000) {
    log(`Stopping the completeness loop: ${Math.round(budget.remaining() / 1000)}k tokens left, below the 80k reserve needed for another round.`)
    break
  }
  round++

  const critique = await agent(
    [
      'Audit the COVERAGE of this review, not the code.',
      '',
      `Repo root: ${ROOT}`,
      `Specialists that ran: ${coverage.map((c) => c.agent).join(', ')}`,
      '',
      'Their coverage reports:',
      JSON.stringify(coverage, null, 2),
      '',
      `Findings so far: ${findings.length} (${findings.filter((f) => f.severity === 'CRITICAL' || f.severity === 'HIGH').length} critical/high)`,
      '',
      'Enumerate the repo yourself from the filesystem and name what was never inspected. Be specific enough that each gap can be handed to one agent with a file set.',
    ].join('\n'),
    { agentType: 'completeness-critic', label: `completeness:round-${round}`, phase: 'Completeness', schema: GAPS_SCHEMA }
  )

  const gaps = (critique && critique.gaps) || []
  if (!gaps.length || (critique && critique.dry)) {
    dry++
    log(`Round ${round}: no meaningful gaps (${dry}/2 dry rounds).`)
    continue
  }
  dry = 0
  log(`Round ${round}: ${gaps.length} coverage gap(s) — dispatching follow-up specialists.`)

  const followups = await parallel(
    gaps.slice(0, 8).map((g) => () =>
      agent([g.brief, '', SHARED].join('\n'), {
        agentType: g.assign_to,
        label: `gap:${g.assign_to}:${String(g.what).slice(0, 30)}`,
        phase: 'Completeness',
        schema: FINDINGS_SCHEMA,
      })
    )
  )
  if (gaps.length > 8) log(`${gaps.length - 8} lower-risk gap(s) not dispatched this round — they carry into the next.`)

  for (const r of followups.filter(Boolean)) {
    findings = findings.concat((r.findings || []).map((f) => ({ ...f, agent: 'followup', round })))
    if (r.coverage) coverage.push({ agent: `followup-round-${round}`, ...r.coverage })
  }
}

if (round >= MAX_ROUNDS && dry < 2) {
  log(`Hit the ${MAX_ROUNDS}-round ceiling with gaps still open — the report must say coverage is incomplete.`)
}

return {
  findings,
  refuted,
  coverage,
  rounds: round,
  converged: dry >= 2,
  specialists: ROSTER.map((u) => u.agent),
  note: 'Write each agent\'s findings to .buggie/run-<stamp>/<agent>.json and run findings-merge.mjs over that directory — do not fingerprint or dedupe by hand.',
}
