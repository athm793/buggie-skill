export const meta = {
  name: 'buggie-ultra',
  description: 'Deepest review of one feature (or the whole app): parallel specialists, 3-lens adversarial verification per finding, completeness loop until two dry rounds',
  whenToUse: 'Invoked by /buggie --ultra. Expects the main thread to have already run Phase 0 (green baseline, scanners, work-list, roster) and to pass the roster in args.',
  phases: [
    { title: 'Hunt', detail: 'each specialist reviews its own file set' },
    { title: 'Verify', detail: 'three skeptics per finding, each trying to refute it' },
    { title: 'Twins', detail: 'every confirmed MEDIUM+ bug becomes a signature, hunted across the whole repo' },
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
//   promises    path to .buggie/promises.json ('' if Phase 0.7 was skipped)
//   hotspots    path to .buggie/hotspots.json ('' if not a git repo)
//   scratch     one paragraph: scratch port + data dir, off-limits live port/paths, and the
//               five Phase 0g rules VERBATIM ('' if no instance could be stood up)
//   roster      may include flow-tracer units (one per journey) and should
//   feature     one feature from the map: its object from "features" in .buggie/feature-map.json (null with --whole-app)
//   screens     path to screens.json from screen-check.mjs ('' if there is no UI)
//   signatures  optional [{of, mistake, shape, search, not_a_twin_if, scope}] — normally
//               built by this script from confirmed findings; pass to override
// ---------------------------------------------------------------------------

const A = args || {}
const ROOT = A.root || '.'
const ROSTER = Array.isArray(A.roster) ? A.roster : []
const MAX_ROUNDS = A.maxRounds || 4
const FEATURE = A.feature && A.feature.id ? A.feature : null
const FEATURE_ROWS = FEATURE ? (FEATURE.screens || []).filter((s) => !s.na).map((s) => `${s.id} ${s.kind}: ${s.name} (${s.how}${s.needs ? '; open ' + s.needs : ''}; seen by ${(s.audiences || ['?']).join(', ')})`).join('\n') || `no screens; files: ${(FEATURE.files || []).join(', ')}` : ''
const AT_ONCE = 3 // buggie never runs more than three subagents at once (hard rule 32), whatever the engine allows
let running = 0
const queue = []
async function crewAgent(prompt, opts) {
  if (running >= AT_ONCE) await new Promise((go) => queue.push(go)) // the one that finishes hands over its place
  else running++
  try {
    return await agent(prompt, opts)
  } finally {
    if (queue.length) queue.shift()()
    else running--
  }
}
const VERIFY_CAP = 40 // per specialist; anything dropped is logged, never silent
const TWIN_CAP = 12 // signatures hunted; the rest are logged

// The number people are told comes from the roster itself.
log(`Crew: ${ROSTER.length} specialist${ROSTER.length === 1 ? '' : 's'}${FEATURE ? ` on ${FEATURE.id} ${FEATURE.name}` : ' on the whole app'}`)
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
          promise: { type: 'string' },
          journey: { type: 'string' },
          variant_of: { type: 'string' },
          screen: { type: 'string' },
          is_defect: { type: 'boolean' },
          check: { type: 'string' },
        },
      },
    },
    coverage: {
      type: 'object',
      required: ['covered', 'skipped', 'depth'],
      properties: {
        covered: { type: 'array', items: { type: 'string' } },
        skipped: { type: 'array', items: { type: 'string' } },
        depth: {
          type: 'array',
          items: {
            type: 'object',
            required: ['file', 'question', 'answer', 'cite', 'verdict'],
            properties: {
              file: { type: 'string' }, question: { type: 'string' }, answer: { type: 'string' },
              cite: { type: 'string' }, verdict: { type: 'string', enum: ['guarded', 'finding', 'unknown'] },
            },
          },
        },
        promises_checked: { type: 'array', items: { type: 'object' } },
        executed: { type: 'array', items: { type: 'string' } },
        screens: { type: 'array', items: { type: 'object', required: ['id', 'audience', 'width', 'shot'], properties: { id: { type: 'string' }, audience: { type: 'string' }, width: { type: 'number' }, shot: { type: 'string' }, record: { type: 'string' } } } },
        effort_budget: { type: 'array', items: { type: 'object' } },
        matrix: {}, principles: {}, environments: {}, compared_with: {},
        new_screens: { type: 'array', items: { type: 'string' } },
        largest_records: { type: 'array', items: { type: 'string' } },
        left_behind: { type: 'array', items: { type: 'object', required: ['where', 'id'], properties: { where: { type: 'string' }, id: { type: 'string' } } } },
        journey: { type: 'string' },
        result: { type: 'string' },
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
    shallow: { type: 'array', items: { type: 'object' } },
    unchecked_promises: { type: 'array', items: { type: 'string' } },
    unjudged_screens: { type: 'array', items: { type: 'object' } },
    untraced_journeys: { type: 'array', items: { type: 'object' } },
    dry: { type: 'boolean' },
  },
}

const SHARED = [
  `Repo root: ${ROOT}`,
  A.baseline ? `Pre-existing failures (NOT your findings) are recorded in: ${A.baseline}. Read it first.` : 'No green baseline was established — say so in your coverage record.',
  A.scanners ? `Shared deterministic scanner output (already run for you, do not re-run): ${A.scanners}` : '',
  A.promises ? `Promise ledger and journeys: ${A.promises}. Check the promises that touch your files before the pattern checklist; tag findings with "promise".` : 'No promise ledger was written — say so in your coverage record.',
  A.hotspots ? `History hotspots: ${A.hotspots}. Do your hotspots first, and give each one a cited depth entry.` : '',
  FEATURE ? `This pass is about ONE feature: ${FEATURE.id} ${FEATURE.name}. Anything you notice elsewhere is one line in "skipped". Its screens and sub-screens:\n${FEATURE_ROWS}\nOpen every row your brief gives you, with the largest real record and every optional part on. Return each under "screens" with a picture on disk, and what isn't listed under "new_screens".` : '',
  A.screens ? `Every sub-screen was already opened and measured: ${A.screens}. Limits passed (L21-L28 in ease-of-use.md) are defects, never proposals.` : '',
  'Test data you cannot delete goes in "left_behind" with its exact id. The main thread deletes it.',
  A.scratch ? `Scratch instance (run what you read; obey every rule):\n${A.scratch}` : 'No scratch instance could be stood up: trace statically and list what you could not run in "skipped".',
  'Your coverage record must include "depth" entries (question, answer, cite, verdict) for every hotspot or high-risk file in your set.',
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

function verifyOne(f) {
  return parallel(
    LENSES.map((lens) => () =>
      crewAgent(skepticPrompt(f, lens), {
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
}

// Every non-LOW finding from ANY source — first round, twins, completeness follow-ups — is
// attacked before it reaches the report. LOWs pass through; nits aren't worth a panel.
async function verifyAll(list) {
  return parallel(list.map((f) => () => verifyOne(f)))
}

async function verifyBatch(list, source) {
  const worth = list.filter((f) => f.severity !== 'LOW')
  const lows = list.filter((f) => f.severity === 'LOW')
  const judged = (await verifyAll(worth.slice(0, VERIFY_CAP))).filter(Boolean)
  const over = worth.slice(VERIFY_CAP).map((f) => ({ ...f, confidence: 'UNVERIFIED', evidence: `${f.evidence}\n— not verified: verification cap reached` }))
  const killed = judged.filter((f) => f.verdict === 'REFUTED')
  log(`${source}: ${list.length} raised → ${killed.length} refuted`)
  return { kept: [...judged.filter((f) => f.verdict !== 'REFUTED'), ...over, ...lows], killed }
}

const SIG_SCHEMA = {
  type: 'object',
  required: ['signatures'],
  properties: {
    signatures: {
      type: 'array',
      items: {
        type: 'object',
        required: ['of', 'mistake', 'shape', 'search', 'not_a_twin_if'],
        properties: {
          of: { type: 'string' }, mistake: { type: 'string' }, shape: { type: 'string' },
          search: { type: 'array', items: { type: 'string' } }, not_a_twin_if: { type: 'string' }, scope: { type: 'string' },
        },
      },
    },
  },
}


// --- Act 1 + 2: hunt, and verify each specialist's findings the moment it finishes ---

phase('Hunt')

const hunted = await pipeline(
  ROSTER,
  (unit) =>
    crewAgent(huntPrompt(unit), {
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

    const judged = await verifyAll(toVerify)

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

// --- Act 2.5: the twin hunt. A confirmed bug is a search pattern. ---

phase('Twins')

const parents = findings.filter(
  (f) => (f.confidence === 'CONFIRMED' || f.verdict === 'UPHELD') && ['CRITICAL', 'HIGH', 'MEDIUM'].includes(f.severity) && !f.variant_of
)
let signatures = Array.isArray(A.signatures) ? A.signatures : []
if (!signatures.length && parents.length) {
  parents.forEach((f, i) => { f.sigId = f.sigId || `T${i + 1}` })
  const drafted = await crewAgent(
    [
      'Turn each confirmed bug below into a SIGNATURE: the mistake made general, not the instance.',
      'Merge bugs that are the same mistake into one signature (list every id in "of", comma-separated).',
      'Fields: of, mistake (one general sentence), shape (what code looks like when it makes this mistake),',
      'search (3-6 grep patterns that find candidates), not_a_twin_if (what makes a candidate safe), scope.',
      `Read the code at each location first (repo root: ${ROOT}). Do not hunt yet.`,
      '',
      ...parents.map((f) => `${f.sigId}: [${f.type}/${f.severity}] ${f.claim} — ${f.file}${f.anchor ? ' :: ' + f.anchor : ''}`),
    ].join('\n'),
    { agentType: 'variant-hunter', label: 'twins:signatures', phase: 'Twins', schema: SIG_SCHEMA }
  )
  signatures = (drafted && drafted.signatures) || []
}
if (signatures.length > TWIN_CAP) log(`${signatures.length - TWIN_CAP} signature(s) over the ${TWIN_CAP} cap not hunted — listed in the return value.`)

const hunts = await parallel(
  signatures.slice(0, TWIN_CAP).map((sig) => () =>
    crewAgent(
      [
        'Find every OTHER place in this codebase that makes the mistake in this signature.',
        JSON.stringify({ ...sig, scope: sig.scope || 'whole repo' }, null, 2),
        `Set "variant_of" on each twin to: ${sig.of}`,
        'Exclude the original location(s). A grep hit is not a twin: read each candidate and its upstream guards.',
        '',
        SHARED,
      ].join('\n'),
      { agentType: 'variant-hunter', label: `twins:${String(sig.of).slice(0, 20)}`, phase: 'Twins', schema: FINDINGS_SCHEMA }
    )
  )
)
const twinRaw = hunts.filter(Boolean).flatMap((r) => (r.findings || []).map((f) => ({ ...f, agent: 'variant-hunter' })))
for (const r of hunts.filter(Boolean)) if (r.coverage) coverage.push({ agent: 'variant-hunter', ...r.coverage })
// Twins are not pre-confirmed by their parent: they face the same panel.
const twinVerdict = await verifyBatch(twinRaw, 'twin hunt')
findings = findings.concat(twinVerdict.kept)
refuted = refuted.concat(twinVerdict.killed)
const twinSummary = { signatures: signatures.length, hunted: Math.min(signatures.length, TWIN_CAP), raised: twinRaw.length, kept: twinVerdict.kept.length }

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

  const critique = await crewAgent(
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
      A.promises ? `Promise ledger: ${A.promises}` : 'No promise ledger.',
      A.hotspots ? `Hotspots: ${A.hotspots}` : 'No hotspots.',
      FEATURE ? `The feature under review: ${FEATURE.id} ${FEATURE.name}. Its rows:\n${FEATURE_ROWS}\nBuild the table main screen x audience x computer/phone from the "screens" records${A.screens ? ' and ' + A.screens : ''}. An empty cell, a row with no picture, or a missing largest record is a HIGH gap.` : '',
      'Enumerate the repo yourself from the filesystem and name what was never inspected. Check depth entries on every hotspot and risky file (open the cites), unchecked promises, and untraced journeys. Be specific enough that each gap can be handed to one agent with a file set.',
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
      crewAgent([g.brief, '', SHARED].join('\n'), {
        agentType: g.assign_to,
        label: `gap:${g.assign_to}:${String(g.what).slice(0, 30)}`,
        phase: 'Completeness',
        schema: FINDINGS_SCHEMA,
      })
    )
  )
  if (gaps.length > 8) log(`${gaps.length - 8} lower-risk gap(s) not dispatched this round — they carry into the next.`)

  const followRaw = []
  for (const r of followups.filter(Boolean)) {
    followRaw.push(...(r.findings || []).map((f) => ({ ...f, agent: 'followup', round })))
    if (r.coverage) coverage.push({ agent: `followup-round-${round}`, ...r.coverage })
  }
  // Follow-up findings used to reach the report unverified. They face the panel too.
  const followVerdict = await verifyBatch(followRaw, `completeness round ${round}`)
  findings = findings.concat(followVerdict.kept)
  refuted = refuted.concat(followVerdict.killed)
}

if (round >= MAX_ROUNDS && dry < 2) {
  log(`Hit the ${MAX_ROUNDS}-round ceiling with gaps still open — the report must say coverage is incomplete.`)
}

return {
  findings,
  refuted,
  coverage,
  rounds: round,
  twins: twinSummary,
  signatures,
  converged: dry >= 2,
  specialists: ROSTER.map((u) => u.agent),
  note: 'Write each agent\'s findings to .buggie/run-<stamp>/agents/<agent>.json and run findings-merge.mjs over that agents folder (with --feature for one feature) — do not fingerprint or dedupe by hand.',
}
