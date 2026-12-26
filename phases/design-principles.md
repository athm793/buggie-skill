# Buggie — Phase 3.6 Design principles and coverage

Part of `/buggie` (`~/.claude/commands/buggie.md`). Owned by `product-designer`; the main thread reads it only when running `--design` solo.

Phase 2.7 checks the finish and Phase 3.5 checks the effort. This phase asks two other questions: **does the design follow the principles good products are built on**, and **does it hold up everywhere people meet it** (themes, languages, browsers, screen sizes, emails, shared links, charts, checkout)?

## Ground rules

- **A principle is not evidence.** "Violates Hick's Law" is not a finding. "The person has to compare 14 equal options to send one invoice" is, and the law explains why it matters. Name the harm first, the principle second.
- **"Big companies do it" is not evidence either.** They have different users, and some of their choices are mistakes.
- **The project's declared design wins.** Break a principle on purpose and say so, and it's a choice, not a finding.
- **Each problem has one home.** Many rows point at a check in another phase (`3.5 C1`). If that phase ran, use its result for the scorecard and don't file the finding twice. If it didn't, test the row yourself.
- Defect or proposal on every finding (`is_defect`), as in Phase 3.5. At most ten proposals.

## Step 1 — the principle scorecard

Fill in one row per principle: **pass, fail or N/A, with the evidence**. A pass needs evidence too: what you did, and what you saw.

### Nielsen's ten usability heuristics

| # | Heuristic | Passes when | Proved by |
|---|---|---|---|
| N1 | Visibility of system status | At any moment I can tell what the app is doing, what is saved and where I am | 3.5 A13–A15, D1–D11 |
| N2 | Match with the real world | Words, order and icons are the user's, not the database's | 3.5 A10–A12, W1 |
| N3 | User control and freedom | Every action has a way out: cancel, undo, back | 3.5 E1, E10, E11, G1 |
| N4 | Consistency and standards | Same thing, same look, word and place; platform conventions kept | 2.7a, 2.7g, S1 |
| N5 | Error prevention | The mistake is hard to make: limits, defaults, previews, safe order of buttons | 3.5 C6, C19, E3, E4 |
| N6 | Recognition rather than recall | I never have to remember something from an earlier screen | walk: note every time you had to |
| N7 | Flexibility and efficiency | Beginners aren't blocked, daily users have faster ways | 3.5 effort budget, section H |
| N8 | Aesthetic and minimalist design | Everything on screen serves the job of that screen | 3.5 section L |
| N9 | Recognise, diagnose, recover from errors | Plain words, the exact problem, the next step | 3.5 C7, E5, E6 |
| N10 | Help and documentation | Help is where I'm stuck, short, and about my task | 3.5 K9 |

### Laws of UX, as tests

| # | Principle | Test | Fails when |
|---|---|---|---|
| U1 | **Fitts**: time to hit a target depends on its size and distance | Measure the main action, and its distance from where the person's pointer or thumb already is | The main action is the smallest or farthest; a destructive one sits beside it |
| U2 | **Hick / choice overload**: more and harder choices, slower decisions | Count equal choices at each decision in the main journeys | No default, no recommendation and no grouping where there are many |
| U3 | **Jakob**: people expect your product to work like the ones they know | Step 2 | A familiar pattern behaves differently for no benefit |
| U4 | **Miller / chunking / working memory**: group, and don't make people hold things in mind | Look for long codes, card and phone numbers, long forms and lists shown as one run | Ungrouped, or information needed on step 3 only shown on step 1 |
| U5 | **Tesler**: complexity can't vanish, only move | For each fiddly input, ask whether the software could do it | The person does the arithmetic, formatting, matching or looking-up |
| U6 | **Doherty**: keep the response under 400ms | Time every common action on scratch | Slower, with nothing to mask it |
| U7 | **Postel**: accept loosely, output strictly | 3.5 C10 | Sensible input refused |
| U8 | **Proximity, common region, similarity, connectedness** (Gestalt) | `principles()` V2, V3 and the squint test | Things that belong together look apart, or the reverse; two different things look the same |
| U9 | **Von Restorff**: the different one is noticed | Squint at the screen: what stands out? | Not the most important thing, or several things at once |
| U10 | **Serial position**: first and last are remembered | Look at menus, lists of plans and navigation | What matters most is in the middle |
| U11 | **Peak-end**: people judge by the best or worst moment and the last | Name the worst moment of each journey, and its last screen | The journey ends on a blank page, a spinner or "Success" |
| U12 | **Goal gradient, Zeigarnik**: visible progress pulls people through | Multi-step flows | No progress shown, or progress that is false (starting at an invented 80%) |
| U13 | **Pareto**: a few features carry most use | The feature map from 3.5 L | The rare 80% gets the same space as the vital 20% |
| U14 | **Active user paradox**: nobody reads the manual | First-time walk with every tip dismissed | The job needs the tour |
| U15 | **Selective attention**: people ignore what looks like an advert | Look for important messages in banners or side panels | Something they need sits in a spot they skip |
| U16 | **Aesthetic-usability**: good looks hide problems | Re-check the best-looking screen by doing its job | You passed it because it was pretty |

## Step 2 — conventions people already know

List the app's 5–10 standard parts (sign-in, search, cart, checkout, settings, table, filters, editor, calendar, notifications) and record, for each, where it is, what it looks like and how it behaves. Compare with **two or three well-known products in the same category**, opened and looked at, never from memory. If you can't open them, use the platform's published guidance and say so. If a design-research tool or connector is already available in the session, use it for this step.

| # | Check | Kind |
|---|---|---|
| S1 | Each standard part is where people look for it and behaves as they expect: logo top left goes home, cart top right, underlined text is a link, a switch acts at once, a checkbox waits for Save | D |
| S2 | Icons carry their usual meaning. Anything less common than search, close, menu, settings or delete has a word beside it | P |
| S3 | Colours carry their usual meaning, and one colour has one meaning | D |
| S4 | The right control for the job: switch for instant on/off, radio for one of a few, checkbox for several, select for one of many, slider only when precision doesn't matter | D |
| S5 | The same pattern is used for the same kind of task across the app (always a drawer, or always a page) | D |
| S6 | Follows the platform it runs on: native date and share behaviour on phones, keyboard habits of the user's system | P |
| S7 | Where the app departs from convention, it gains something the person can feel | P |

## Step 3 — visual communication

Run `__AUDIT.principles()` on every surface, at 375px and desktop, then judge.

| # | Check | How | Kind |
|---|---|---|---|
| V1 | **Squint test.** Blur a screenshot (`filter: blur(8px)` on the page). The most important thing and the main action still stand out, in the right order | do | D |
| V2 | A label is closer to its own field than to the one above | probe | D |
| V3 | A heading is closer to what it introduces than to what came before | probe | P |
| V4 | Heading sizes step down with their level, one main heading, and few sizes overall | probe | P |
| V5 | Things line up on a few shared edges | probe (count) + do | P |
| V6 | Colour is never the only signal: status, required, selected, errors, links in text, chart series | probe + do | D |
| V7 | Images keep their proportions, are sharp, aren't broken, and faces and products aren't cropped away | probe + do | D |
| V8 | Numbers people compare are in the same unit, precision and alignment | do | D |
| V9 | Space groups first. Lines and boxes only where space isn't enough | do | P |
| V10 | Things that are equal look equal; one stays loud | do | P |
| V11 | Interface movement is short (about 100–400ms), explains where something came from or went, and never makes people wait | probe | P |
| V12 | Fixed bars leave the content most of the screen, on a phone in landscape too | probe | D |
| V13 | On a 14-inch laptop (about 1440×780 inside the browser) the main content starts, and its main action shows, without scrolling | do | D |
| V14 | One dominant element per view. Name it in a word; if two people would name different things, there isn't one | do | P |

## Step 4 — words

| # | Check | Kind |
|---|---|---|
| W1 | Plain, short, the reader's words. The first two words of a link, button or heading carry the meaning | P |
| W2 | Labels start with a verb when they act and are nouns when they navigate, one capitalisation style | P |
| W3 | Tone fits the moment. No jokes in errors, payment, deletion or bad news | D |
| W4 | Error text never blames the person | D |
| W5 | The most important thing comes first; details follow | P |
| W6 | No claim the product doesn't keep, no fake urgency or invented numbers | D |
| W7 | "You" and "your" or "my": one of them, everywhere | P |

## Step 5 — everywhere people meet it

Mark each block N/A with a reason when the product doesn't have it.

| # | Check | How | Kind |
|---|---|---|---|
| X1 | **Sizes**: 320, 375, 768, 1024, 1440 and 1920+ wide, and a phone in landscape. Nothing overlaps or stretches into unreadable lines | do | D |
| X2 | Full-height layouts survive a phone's moving address bar (`100dvh`, not `100vh`), and nothing sits under the notch or home bar (`env(safe-area-inset-*)`) | scan + do | D |
| X3 | **Themes**: light and dark each checked on every surface: logos, images, charts, shadows, disabled text, autofilled fields, embedded widgets. No flash of the wrong theme on load | do | D |
| X4 | Windows high-contrast mode (`forced-colors`) still shows buttons, focus and icons | do | D |
| X5 | **Browsers**: the main journeys in a Chromium browser and, where one can be run, Firefox and WebKit (Playwright ships both). Not run means "not tested" in the debrief | do | D |
| X6 | **Right-to-left**: the layout mirrors, arrows and progress flip, logos, numbers and media controls don't; mixed text reads in the right order | probe + scan + do | D |
| X7 | **Languages**: no text baked into images, no sentences glued from pieces, plurals per language, names and addresses in any format, fonts that contain the script | do | D |
| X8 | **Slow phone, slow network** (CPU 4×, Slow 4G): main content within 2.5s, responses within 200ms, layout shift at most 0.1 (Google's "good" limits, judged at the 75th percentile of real visits; a lab run is a hint) | do | D |
| X9 | **Touch, mouse, keyboard**: every job works with each one alone. Dragging has another way (WCAG 2.5.7), focus isn't hidden behind sticky bars (2.4.11), help stays in one place (3.2.6), nothing is asked twice (3.3.7), sign-in needs no puzzle or memory test (3.3.8) | do | D |
| X10 | Touch targets reach the platform's own size: 44×44pt on Apple, 48×48dp on Android; 24×24px is the WCAG floor | 3.5 J2 | D |
| X11 | **Outside the app**: browser-tab icon, page description, share title and picture, installed-app icon | probe | P |
| X12 | **Emails and messages** the product sends: readable in dark mode, with images off and on a phone; clear sender and subject; one action; the link opens the right place signed in or not | do | D |
| X13 | **PDFs, exports and print**: real page breaks, repeated table headings, nothing cut, a sensible file name | do | D |
| X14 | **Old and extreme accounts**: one record, 10,000 records, an expired plan, a removed teammate, a role that can see but not edit | do | D |

## Step 6 — special surfaces

| # | Surface | Check |
|---|---|---|
| Y1 | **Charts** | The type fits the question. Bars start at zero. Axes, units, period and source are stated. Series labelled directly or by more than colour. Exact values reachable by mouse, touch and keyboard. No data, one point and partial periods are drawn honestly: a point with no neighbours gets a visible mark, or it vanishes from a line chart. Straight lines between points, since a smoothed curve draws values nobody measured, and square bar ends, so the length is exact. No 3D, no two scales on one chart without strong labelling |
| Y2 | **Dashboards** | Each number answers a question somebody acts on, says compared with what, and opens the records behind it. The most urgent thing is first |
| Y3 | **Landing pages** | What it is, who it's for and what to do are clear without scrolling. The proof is real and near the claim. One main action, repeated, not competing |
| Y4 | **Pricing and checkout** | Full cost, tax and renewal before the last step. Guest checkout where an account isn't needed. The order can be reviewed and edited. A failed payment keeps everything and charges nothing twice. The receipt arrives |
| Y5 | **Sign-up and onboarding** | Reach something useful before being asked for effort. Count the fields and minutes to the first real result |
| Y6 | **Search results** | Best match first, why it matched is visible, misspellings are forgiven, no result offers a next step |
| Y7 | **Settings** | Grouped by what people want to do, searchable when long, the current value visible without opening |
| Y8 | **Media** | Captions, controls, no sound by surprise, a poster picture, a way to skip |
| Y9 | **AI features** | It says what is AI-made and what it's based on, can be edited, stopped, undone and retried, and shows doubt honestly |
| Y10 | **Notifications** | Each one is worth an interruption, groups with its kind, and opens the exact thing |

## Step 7 — can the team tell if it works?

Google's HEART framework names five things to measure: happiness, engagement, adoption, retention, task success. For each main journey, check that the product records at least **task success**: started, finished, where people stopped, how long it took, and which errors they saw. A journey nobody can measure is a LOW proposal naming the two or three events to add. Never ask for more tracking than the question needs, and never invent the numbers yourself.

## Severity

As in Phase 3.5. HIGH only when a main job fails or misleads (a chart that lies, a hidden cost, a layout unusable in a supported language or theme). A broken principle with no harm you can show is not a finding.

## Output

Findings as usual, plus in COVERAGE: `"principles"`: `[{"id": "N1", "result": "pass|fail|na", "evidence"}]` for every N and U row, `"compared_with"` for Step 2, and `"environments"`: the sizes, themes, languages and browsers **actually** run.
