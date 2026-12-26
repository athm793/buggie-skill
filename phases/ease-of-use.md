# Buggie — Phase 3.5 Ease of use and quality of life

Part of `/buggie` (`~/.claude/commands/buggie.md`). Owned by `usability-tester`; the main thread reads it only when running `--ease` solo.

The other UI phases ask whether the screen is well made. This one asks whether a person can **get their work done on it quickly, without thinking, without losing anything, and without being annoyed**. Users rarely report these problems. They work around them, then leave.

**Boundaries.** Looks, motion, spacing and components are Phase 2.7. Contrast, screen readers and focus order are Phase 2.6. Missing features and product judgement are Phase 3. When you see one of those in passing, put it in COVERAGE `skipped` as a pointer.

## Ground rules

- **Do, don't read.** Every row marked *do* must be performed on the scratch instance. A row judged from the code alone stays `PROBABLE`.
- **D or P.** Every row is a **D**efect (something breaks, misleads, or loses work) or a **P**roposal (it works; it could be easier). Set `is_defect` accordingly. L21–L28 are always defects. Proposals go to the roadmap section of the debrief, never the bug list.
- **Only what applies.** Before sweeping, write down what the app is (marketing site, form flow, daily-use tool, data app, shop, content, admin) and mark whole sections N/A with one reason. A five-page site doesn't need a command palette, and saying it does buries the real finding.
- **The project's choices win.** A rule in its `CLAUDE.md`, design file or `.buggierc.json` `allow` overrides a row here.
- **One finding per behaviour, not per place.** "No way to copy an ID: 7 surfaces (list)" is one finding.
- **Ten good ones beat a hundred.** Rank by how often it is felt × how much it costs each time × how many people hit it. Report every D that is MEDIUM or higher, then the ten best P. Group LOW defects by behaviour, one line each with a count. Count the remaining proposals on one line.

## Step 1 — the three passes

Take the 3 most-used journeys from `promises.json` and walk each one three times.

1. **First time.** Know nothing, read no docs. Before every click, write what you expect to happen; afterwards, write what did. **Each mismatch is a finding**, and so is each point where you had to guess.
2. **Fiftieth time.** Do the same job as fast as the app allows. Whatever you had to repeat, re-choose, re-type, wait for or scroll past is a finding.
3. **Bad day.** Do it interrupted: refresh in the middle, press Back, double-click, paste messy text, lose the network, let the session expire, come back tomorrow, switch to a phone.

Record an **effort budget** for each journey, counted and not estimated:

| Journey | Clicks | Fields typed | Decisions | Page loads | Longest wait | Re-entered data | Times you guessed | Least possible |
|---|---|---|---|---|---|---|---|---|

Count the same way every time: a click is any press of the mouse, focusing a field included; Enter and Tab are free; a decision is a point where two or more choices were plausible and you had to pick; a guess is a decision the screen gave you nothing to make with.

"Least possible" is the fewest steps that still collect what the job needs. A daily job at twice that or more is a finding, and the budget is its evidence. After a fix, redo the row: the before and after counts are the proof.

## Step 2 — the tools

```bash
node ~/.claude/buggie/scripts/ease-scan.mjs <root> --json    # code patterns: candidates with file:line, never findings
```

On each surface, inject `ui-probe.js` (Phase 2.7·M in `ui-sweep.md` says how; `browser.mjs` has `probe()`) and run `__AUDIT.ease()`, `__AUDIT.qol()` and `__AUDIT.nesting()`. `screen-check.mjs` runs `__AUDIT.burden()` on every sub-screen for you: read its `screens.json` first. Run them again **inside every open dialog, drawer and error state**, and once at 375px wide, since several checks only apply there. Hand-check a sample of hits on the first surface before trusting the counts. `missing-autocomplete` is wrong on a form about **someone else** (adding a client, inviting a colleague): autofill there would enter the user's own details.

The tools cover the rows marked *scan* and *probe*. Everything marked *do* is yours.

## Step 3 — the checklist

Record pass, fail or N/A per surface. In a crew run you cannot write files, so return the grid as `"matrix"` and the feature map as `"feature_map"` in your COVERAGE record, and the main thread saves them (`MATRIX.md`, `feature-map.md`). A blank cell means not checked and must be explained in COVERAGE.

### A. Knowing where I am and what I can do

| # | Check | How | Kind |
|---|---|---|---|
| A1 | Within five seconds a newcomer can say what the page is for and what to do first | do | D |
| A2 | One main action per screen, and it looks like the main one. Not three equal buttons, not a bright button for the rare action | do | P |
| A3 | Every page has its own browser-tab title, most specific part first ("Invoice 204 · App"); no "Vite App" or bare app name | probe | D |
| A4 | The page heading matches the link that led there | do | D |
| A5 | Buttons say what they do ("Send invoice"), not "OK", "Submit", "Yes" or "Click here" | probe | D |
| A6 | Things that can be clicked look clickable **before** I hover, clickable rows included; things that can't, don't | do | D |
| A7 | Icon-only buttons show their name on hover and focus, not just to screen readers | probe | D |
| A8 | Actions are visible without hovering, or have another way in. Hover-only actions don't exist on a phone | probe + do | D |
| A9 | A greyed-out control says why, next to it or on hover/focus | probe | D |
| A10 | The same thing has one name everywhere (not client / customer / account) | do | D |
| A11 | No internal words: raw statuses (`in_progress`), table names, ids in place of names, error codes on their own | probe | D |
| A12 | Unfamiliar terms and calculated numbers are explained where they appear, with unit and time period | do | P |
| A13 | In a multi-step flow I can see which step I'm on, how many remain, and go back without losing answers | do | D |
| A14 | What is selected, filtered or switched on is visible at a glance, including filters hidden inside a closed menu | do | D |
| A15 | In apps with several workspaces, accounts or environments, the current one is always visible | do | D |

### B. First use and coming back

| # | Check | How | Kind |
|---|---|---|---|
| B1 | A new user reaches something useful without filling in things that could wait | do | P |
| B2 | Every empty screen says what I'll get from it and offers the action that fills it, if I'm able to. A section that can't apply to me is left out, not shown empty; a locked or paid feature stays, with what unlocks it | probe + do | D |
| B3 | "Nothing yet", "nothing matches your filters" and "couldn't load" are three different messages | do | D |
| B4 | Tours and tips can be skipped, don't come back, and can be found again | do | D |
| B5 | Sign-up asks only for what is needed now; optional fields say so | do | P |
| B6 | After signing in I land where I was going, not on the home page | do | D |
| B7 | An expired session asks me to sign in and returns me to the same place with my work intact | do | D |
| B8 | On return, the app remembers my view, sort, page size, filters, sidebar, theme and last workspace | do | P |
| B9 | "Forgot password" is on the sign-in screen, carries over the email I typed, and works on the first try | do | D |
| B10 | Verification codes can be pasted whole, fill from the phone's message, and can be resent with a visible wait | do | D |

### C. Forms

| # | Check | How | Kind |
|---|---|---|---|
| C1 | **Nothing typed is ever lost**: after a validation error, server error, refresh, Back, closed dialog or expired session | do | D |
| C2 | Leaving with unsaved changes warns me, or the draft is saved. No warning when nothing changed | do + scan | D |
| C3 | Enter submits where people expect it; in multi-line boxes Enter adds a line | do + probe | D |
| C4 | Enter while picking a character in Japanese, Chinese or Korean does not submit | scan | D |
| C5 | The first field is focused when a form or dialog opens (not on phones, where the keyboard hides the page) | do | P |
| C6 | Rules are stated **before** I break them: length, format, allowed characters, password rules. That is the only standing text a field needs besides its label: a line that repeats the label is a finding (L19) | probe | D |
| C7 | Errors appear next to the field, on leaving it or on submit, say how to fix it, and clear once fixed | do | D |
| C8 | On submit, the page moves to the first error. All errors show at once, not one per attempt | do | D |
| C9 | Required or optional is marked consistently | probe | D |
| C10 | Input is accepted as people write it: spaces in card and phone numbers, `example.com` without `https://`, capitals in emails, `1,200`, trailing spaces | do | D |
| C11 | Paste works everywhere, including password and code fields | scan + do | D |
| C12 | Pasting a list into a multi-value field (emails, tags) splits it | do | P |
| C13 | Phones show the right keyboard, and fields don't zoom the page (text at least 16px) | probe | D |
| C14 | The browser and password manager can fill name, email, address, card and password fields | probe | D |
| C15 | Passwords can be shown; no "type it again" field when showing is possible | probe | P |
| C16 | Labels stay visible while typing | probe | D |
| C17 | Clicking the label toggles its checkbox or radio | probe | D |
| C18 | The app never asks for what it already knows or can work out (country, time zone, city from postcode, company from email) | do | P |
| C19 | Defaults suit most people, and no default is risky or opts me into something | do | D |
| C20 | Few options are shown openly; long lists can be searched by typing; common choices come first | probe + do | P |
| C21 | Dates can be typed **and** picked, show the expected format, and ranges have shortcuts ("Last 30 days") | probe + do | P |
| C22 | Long forms are grouped, and long text boxes grow or can be resized | probe | P |
| C23 | Length limits show a count before the limit, and never silently cut pasted text | do + probe | D |
| C24 | The submit button explains what is missing; it isn't just dead | scan + do | D |
| C25 | Uploads accept drag and drop and paste, state type and size limits first, show progress, can be cancelled, and one bad file doesn't fail the rest | do + probe | D |
| C26 | Autocorrect and capitalisation are off for usernames, codes, keys and slugs | probe | P |
| C27 | Adding several items in a row doesn't mean reopening the form each time ("Save and add another") | do | P |
| C28 | A missing related record can be created without leaving the form | do | P |

### D. Feedback and waiting

| # | Check | How | Kind |
|---|---|---|---|
| D1 | Every click shows something within about 100ms | do | D |
| D2 | Under 1s: no loader flash. 1–10s: a loader that says what it's doing. Over 10s: real progress, and I can leave | do | D |
| D3 | A pending button can't be pressed twice, and keeps its width and label context ("Saving…") | do | D |
| D4 | Success says what changed and where it is now, with a link when it moved ("Invited 3 people") | scan + do | D |
| D5 | Saved or not saved is always clear in auto-saving screens | do | D |
| D6 | Messages stay long enough to read, pause on hover, and can be closed. Errors stay until dismissed | scan + do | D |
| D7 | Messages never cover the thing I need next, and don't pile up | do | D |
| D8 | Refreshing keeps the old content visible, my scroll place and my focus; nothing jumps under my pointer | do | D |
| D9 | Long jobs carry on in the background, can be cancelled, and tell me when they finish or fail | do | D |
| D10 | A partial result says so: "48 of 50 sent, 2 failed", which ones, why, and a retry for just those | do | D |
| D11 | Data that may be old shows when it was last updated and can be refreshed | do | P |

### E. Mistakes and recovery

| # | Check | How | Kind |
|---|---|---|---|
| E1 | Destructive actions can be undone, or ask first and **name the thing** and the consequence ("Delete Acme and its 14 invoices?") | do | D |
| E2 | Ordinary, reversible actions do **not** ask. Constant confirmations train people to click Yes | do | P |
| E3 | Confirm buttons say the action ("Delete", "Keep"), the safe choice is easy, and Enter doesn't destroy | probe + do | D |
| E4 | Destructive buttons sit apart from common ones | do | D |
| E5 | Errors say what happened, whether my work is safe, and what to do next. No "Something went wrong" alone, no raw server text | scan + do | D |
| E6 | A failed load or action offers Retry, and retrying doesn't duplicate or lose anything | do | D |
| E7 | Offline is noticed and said; work typed offline survives | do | D |
| E8 | A deleted, moved or forbidden page says which it is and offers a way on (request access, go to list) | do | D |
| E9 | Deleted things can be recovered for a while, or the app says clearly that they can't | do | P |
| E10 | Drag and drop and bulk edits can be undone, and drag has a click or keyboard alternative | do | D |
| E11 | Closing by clicking outside or pressing Esc never throws away typed work | do | D |
| E12 | Two people (or tabs) editing the same thing are warned, not silently overwritten | do | D |

### F. Lists, tables and search

| # | Check | How | Kind |
|---|---|---|---|
| F1 | Anything longer than a page can be searched, sorted and filtered, over **all** rows, not just the ones loaded | probe + do | D |
| F2 | Filters, sort, page and tab live in the address, so refresh, Back and sharing keep them | scan + do | D |
| F3 | Opening an item and coming back restores page, scroll place, filters and selection | do | D |
| F4 | Search forgives case, accents, extra spaces, partial words and word order; it waits for a pause in typing, and old answers never replace new ones | do | D |
| F5 | Search says what it covers, shows how many matched, and can be cleared in one click | probe + do | P |
| F6 | Active filters are visible, removable one at a time, with "Clear all" | do | D |
| F7 | Row counts are shown and stay right after edits | do | D |
| F8 | Bulk actions exist where people act on many rows: Shift-click ranges, "select all 1,240 matching", and a visible count | do | P |
| F9 | Selection survives paging and sorting, or its loss is obvious | do | D |
| F10 | Column headings stay visible while scrolling long tables, and the name column while scrolling sideways | probe + do | P |
| F11 | Numbers line up on the right, with thousands separators and units | probe | P |
| F12 | Rows open in a new tab with Ctrl/Cmd-click or middle-click: they are real links | probe + scan | D |
| F13 | Selecting text in a clickable row doesn't open it | do | D |
| F14 | Columns people don't need can be hidden, where tables are wide; the choice is remembered | do | P |
| F15 | A newly created item is visible afterwards, not lost on page 4 or behind a filter | do | D |
| F16 | From one record I can go to the next and previous without returning to the list | do | P |
| F17 | Export gives what is on screen (same filters, same columns), opens cleanly in a spreadsheet, and has a meaningful file name | do | D |
| F18 | Imports have a sample file, a preview, column matching, row-level errors, and can be re-run without duplicates | do | D |

### G. Moving around

| # | Check | How | Kind |
|---|---|---|---|
| G1 | Back goes to where I really was; it closes a full-screen overlay on a phone; it never traps me | do | D |
| G2 | Refresh keeps me on the same thing | do | D |
| G3 | Every record, tab and view has an address I can send to a colleague | do | D |
| G4 | The main daily jobs are one or two clicks from anywhere | do | P |
| G5 | Related things link to each other (the invoice's client, the client's invoices) | do | P |
| G6 | The logo goes home, and breadcrumbs are clickable | do | P |
| G7 | Links to other sites and new tabs are marked, and links inside the app don't open new tabs | probe | P |
| G8 | Long pages have a way back up or a contents list; linked headings don't hide under a fixed bar | do | P |
| G9 | Menus tolerate a slightly wrong mouse path and close on Esc, outside click and choice | do | D |
| G10 | The page scrolls normally: no hijacked wheel, no scroll boxes inside scroll boxes, no background scrolling behind a dialog | do | D |

### H. Speed for people who use it every day

| # | Check | How | Kind |
|---|---|---|---|
| H1 | Frequent actions have shortcuts, shown in tooltips or a `?` list. They never fire while typing, or override the browser's own | do | P |
| H2 | Search or jump-to-anything opens from the keyboard, in apps with many records or screens | do | P |
| H3 | Common edits happen in place, without opening a full form | do | P |
| H4 | Recent, pinned or favourite items exist where people return to the same few | do | P |
| H5 | Similar items can be duplicated or made from a template | do | P |
| H6 | Filters or views used repeatedly can be saved | do | P |
| H7 | Long lists of choices work from the keyboard: arrows, type to find, Enter, Esc | do | D |

### I. Reading, copying and sharing

| # | Check | How | Kind |
|---|---|---|---|
| I1 | Text can be selected, and right-click isn't blocked | probe + scan | D |
| I2 | Ids, emails, links, keys and codes copy in one click, confirm it, and copy the clean value | probe + do | P |
| I3 | Dates read naturally, with the exact time on hover and the time zone where it matters | probe | P |
| I4 | No `undefined`, `null`, `NaN`, `Invalid Date`, `[object Object]` or raw timestamps on screen | probe | D |
| I5 | Counts read properly: "1 item", not "1 items" or "item(s)" | probe + scan | D |
| I6 | Numbers and dates follow the reader's locale; money shows its currency | do | D |
| I7 | Body text is at least 12px and lines are at most about 90 characters | probe | P |
| I8 | Links people share show a proper title and picture, and private ones say who can open them | do | P |
| I9 | Pages people print (invoices, receipts, reports) print cleanly | do | P |
| I10 | Emails the app sends say what happened, link straight to it, and can be replied to or turned off | do | P |

### J. Phones and touch

| # | Check | How | Kind |
|---|---|---|---|
| J1 | The main jobs can be **finished** on a phone, not just viewed | do | D |
| J2 | Targets are at least 24px everywhere and 44px for touch, with space between them | probe | D |
| J3 | The keyboard doesn't hide the field being typed in or the submit button | do | D |
| J4 | Pinch zoom isn't disabled | probe + scan | D |
| J5 | Wide tables become cards or scroll inside their own box with a visible hint | do | D |
| J6 | Swipe and long-press actions have a visible alternative | do | D |
| J7 | Phone numbers, addresses and emails open the right app | do | P |
| J8 | Turning the phone keeps my place and my text | do | D |

### K. Control, trust and interruptions

| # | Check | How | Kind |
|---|---|---|---|
| K1 | Nothing pops up over my work uninvited: newsletter, survey, chat bubble, tour | do | D |
| K2 | No tricks: pre-ticked extras, guilt-worded refusals, hidden costs, a harder way out than in | do | D |
| K3 | Prices, limits and quotas are shown before I hit them, with what happens next | do | D |
| K4 | Notifications can be tuned by type and channel, marked read, and lead to the thing itself | do | P |
| K5 | Settings are findable, say when they take effect, and can be reset | do | P |
| K6 | I can leave: cancel, export my data and delete my account without writing to anyone | do | D |
| K7 | The browser's location or notification prompt appears only after I ask for something that needs it | scan + do | D |
| K8 | Sound and video never start by themselves | do | D |
| K9 | Help is reachable from where I'm stuck, and support sees what I was doing | do | P |
| K10 | When my role can't do something, the app says who can | do | D |

### L. Overcomplication and nesting

Every feature added makes every other one harder to find. This section looks for what to **remove, merge, flatten or hide until needed**. Start from `.buggie/feature-map.md`, which lists every screen, tab, dialog and state from the code. Walk it: add what you meet that isn't on it, and note for each row its click depth and how often its job is done (daily / sometimes / rare). Most rows outside L21–L28 can be read off that.

| # | Check | How | Kind |
|---|---|---|---|
| L1 | A dialog never opens another dialog. A small confirm on top is the one exception | probe + do; scan in component code | D |
| L2 | No tabs inside tabs. If both levels are needed, the outer one is navigation | probe | P |
| L3 | Menus go at most one level deep: no menu that opens a menu that opens a menu | probe | D |
| L4 | No boxes inside boxes inside boxes: a card within a card within a panel says nothing the spacing couldn't | probe | P |
| L5 | No expanding section inside another expanding section | probe | P |
| L6 | Navigation has at most two levels, plus tabs on the page | probe | P |
| L7 | **Depth matches use.** Daily jobs are within 2 clicks of home, occasional ones within 3. Nothing daily sits under a "More" menu or in settings | do (map) | D |
| L8 | Every level earns its place: no folder, category or menu holding one item, no landing page that only links onward, no page with one tab | probe + do | P |
| L9 | I always know how deep I am, and one action gets me out, not one per layer | do | D |
| L10 | A screen shows what its job needs, and the main choice is louder than the rest | probe + do | P |
| L11 | Advanced and rare options are tucked behind one clearly named "Advanced", with good defaults. The common case never opens it | do | P |
| L12 | No setting where a good default would do. For each one ask who changes it and what goes wrong if it's gone | do | P |
| L13 | No step that only says "Next", no wizard for a form that fits on one screen, no confirm followed by a second confirm | do | P |
| L14 | One way to do a thing on a screen, or the second one is a deliberate shortcut. Not the same action in the toolbar, the row, the menu and the footer | probe + do | P |
| L15 | No two features doing nearly the same job (tags **and** labels **and** categories; archive **and** hide) | do (map) | P |
| L16 | Simple things don't need the app's internal model explained first (create a workspace, then a project, then a board, to write one note) | do | D |
| L17 | No nested ownership people must keep in their head: which of three levels a setting, permission or filter applies to is stated where it's set | do | D |
| L18 | Filters start simple. And/or groups inside groups appear only if I ask for them | do | P |
| L19 | Text explains the exception, not the obvious. Cover each sublabel, subtitle and helper line: if I'd still act the same, delete it; useful but secondary goes in a tooltip. If a control needs a paragraph beside it, the control is the problem | do | P |
| L20 | No dead weight: features with nothing in them, switched off, "coming soon", or that no journey touches | do + data | P |
| L29 | Each fact appears once on a page: not in the heading, the card and the table | probe (sentences) + do | P |
| L30 | Every count, timestamp, total and share bar shown is one somebody acts on. Ask what they'd do differently if it changed; "nothing" means it goes | do | P |
| L31 | Summary first: long lists inside a page show the first few and "Show more", with the total. A main list has search and paging instead (F1) | do | P |
| L32 | Each control sits next to the thing it changes | do | D |
| L33 | Brands, integrations and payment methods are shown by their logo, named for screen readers | do | P |
| L34 | Simple isn't bland: each screen keeps one strong thing the eye lands on (3.6 V14) | do | P |

#### Too complex and too long: limits, not opinions

Judge **every main screen, once per audience** (the maker's side and the visitor's side are two screens), at 1280 and 375, with **the largest real record and every optional part switched on**. The default record hides all of this: one page was measured with a plain video, looked fine, and stacked its rows of switches only for the people who used it most.

| # | Over the limit | Limit | Kind |
|---|---|---|---|
| L21 | Rows of tabs or joined switches stacked on one screen | 3 or more | D |
| L22 | Tabs side by side in one row | more than 7 | D |
| L23 | The first daily tool, distance from the top | below the first screen | D |
| L24 | Controls visible outside rows of a list | 40 or more | D |
| L25 | One name used on several headings or controls that aren't rows | 3 or more | D |
| L26 | Height of a working screen (not an article or a legal page), in screens | more than 4 | D |
| L27 | Save, Next, Publish and the like that scroll away | any, on a page over 2 screens | D |
| L28 | A picker or row of tabs that scrolls away | any, on a working page over 2 screens | D |

- **Severity**: one limit passed is MEDIUM, L25 alone LOW. Three or more on one screen, or a working page over 10 screens, is HIGH. `burden()` works it out.
- **L26 names the cause and the simpler version**: which list makes it long (the probe says), and one of: collapsed groups, one at a time, a side list, pages, a search, controls that stay in view.
- **Every one names the simpler version**, and what stays possible, as below.
- **Look at the picture too.** A screen under every limit can still be a muddle. That finding needs a wrong turn you actually took.
- An editor or a trading screen can earn an exception: write down the reason and who confirmed it. "Its users are experts" is a guess until someone says so.
- Return a **judged table** in COVERAGE as `screens`: one line per main screen, audience and size, and `largest_records`. A main screen without one is a HIGH gap, however it was skipped.

**Judging L1–L20 and L29–L34.** The numbers (2 clicks, one menu level) are where to look, not the verdict. An editor or trading screen is dense because its users need it dense. A finding from these rows must show the cost: a longer effort budget, a wrong turn you actually took, or a duplicate you can name on the map.

**Every finding names the simpler version**: what goes, what merges into what, what moves up, and that **everything people could do before is still possible**. "Too complex" with no simpler version is not a finding. Removing a feature is always a proposal and needs evidence that it's unused.

**Check the rest of this report against this section.** Shortcuts, saved views, tooltips and hints from A–K are themselves additions. Before proposing one, ask whether removing a step would do the job instead, and never propose more than one new visible control per screen. New text counts too: a proposal to explain something comes after the proposal to make it need no explaining.

## Severity

- **HIGH** — three or more of L21–L28 on one screen, or a working page over 10 screens; typed work is lost (C1, B7, E11, E12) or accepted and never saved, a main job can't be finished (J1), many records destroyed with no confirm or undo (E1), or the screen states something false (F1 searching only loaded rows, D10 hiding failures).
- **MEDIUM** — one limit of L21–L28 passed; a control that does nothing or opens the wrong thing; a daily job buried past the L7 depth; a daily job at twice the least possible effort or more; no recovery from an ordinary mistake; people have to guess at a decision that matters; single-record destruction with neither confirm nor undo.
- **LOW** — everything else, grouped by behaviour with a count.

A proposal is never above MEDIUM.

## Evidence

- *do* rows: the exact steps, what you expected, what happened. "Typed 5 fields, server refused the email, all 5 were empty."
- Effort findings: the budget row, with the least-possible route written out.
- *probe* rows: the count and a sample with its selector and surface. *scan* rows: `file:line`, **after opening the file**. A scan hit you didn't open is not a finding.
- Never invent how many users are affected, or how much time is saved. Steps counted are facts; "saves 30% of support tickets" is not.

## Fixing (only with `--fix`, or when the person agreed the changes)

Fix the shared thing once: one confirm-or-undo helper, one error message component, one "keep this in the address" hook, one copy button. Defects are eligible as usual; every proposal needs the user's go-ahead. Re-walk the journey afterwards and report the effort budget before and after.
