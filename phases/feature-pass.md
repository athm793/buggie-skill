# Buggie: one feature at a time

Part of `/buggie` (`~/.claude/commands/buggie.md`). The main thread reads this at the start of every run on a whole app. It is the default. `--whole-app` skips it, `--feature <name>` runs one feature only.

**Why.** Thirty agents split by layer and by a few long journeys all looked at an app, and nobody owned the course page. Three skipped it and one opened a tab to measure text. The person who asked for the review found the overloaded tabs, the 60-screen page and the missing tab themselves. A feature with one owner, a list of its sub-screens and a picture of each can't slip through like that, and the person can judge one feature properly where they can't judge an app.

## 1. Draw the map

```bash
node ~/.claude/buggie/scripts/feature-map.mjs "<root>"
```

It reads routes, components, tabs, dialogs and states from the code and writes `.buggie/feature-map.md`. Then correct what a scan can't know, in `.buggierc.json`, and run it again:

- **`features`**: routes that are one feature to the people using it. The maker's page and the visitor's page of the same thing belong together (`"Courses": ["/courses/**", "/[slug]/guide"]`).
- **`audiences`**: who sees which routes (owner, member, visitor). Every main screen is judged once per audience.
- **API groups no feature claims** and **screens no route leads to**: put each in a feature, or establish that it is dead.
- Walk the app's own menu once and `add` whatever the map lacks. A scan misses screens built at run time.

Accounts, background work, data and backups, outside services, and release are features on the map as well. They have no screens, so nobody would own them otherwise.

## 2. Agree the order

Show the person the list of features, one line each: the name in their words, how many screens and sub-screens, who uses it. Propose an order (most used and most complicated first, shared layers after) and ask one question: is this the right order, and is anything missing? Record it with `feature-map.mjs "<root>" order F03,F01,...`. Under `--ci`, take the proposed order and don't ask.

This is the only time the whole app is on the table. Don't start a second feature "while waiting".

## 3. Run one feature to the end

`feature-map.mjs "<root>" next` names it.

1. **Prepare.** `run-kit.mjs new "<root>"` makes the run folder and the brief. Find the **largest real record of each kind** in the feature and the one with **every optional part switched on** (count modules, comments, characters; if no record has everything on, switch it on in the private copy). A default record hides both complexity and length. Write their addresses in the brief.
2. **Open everything.** Turn the feature's rows into a plan (its format is in the header of `screen-check.mjs`: `id` is the row's id on the map, `steps` opens the sub-screen, `daily` names the control people need most, and `record` starts with the word `largest` when it is, since `check` looks for that word) and run `screen-check.mjs plan.json --out "<run>/screens"`: every sub-screen, every audience, computer and phone, a picture and measurements of each. **Look at every picture yourself.** Numbers can't see that a screen is confusing. **Then open the tabs one after another in one page load**, in both orders, and compare each with the same tab opened directly (computed size, padding, display, colours of the first few hundred elements). Style sheets of tabs opened earlier stay loaded, so two parts that share a class name break each other only in that order: two tabs were wrecked this way while every direct picture was right.
3. **A small crew, four to six, three running at a time** (`buggie.md` Act 1, with its check for dead ones), all on this feature: `flow-tracer` (its main job, live), `usability-tester` (the screens, section L, too complex and too long), one code specialist for what it is made of, `data-engineer` when it stores things, `security-engineer` when it has permissions, sharing, money or uploads, and always for sign-up, a free allowance, or anything that runs code (`abuse-and-breach.md`), and for sign-in, reset, checkout and codes (`attack-surface.md`). Shared layers get the specialists for that layer instead. Give each the rows it owns: every row has exactly one owner, who returns it under `screens` with a picture.
4. **Double-check, hunt twins** (Acts 2 and 2.5), and merge with `--feature F02` (Act 3). Twins are searched for in the whole repo; those outside this feature are noted on the feature they belong to.
5. **Close the gaps.** `feature-map.mjs "<root>" check F02 --run "<run>"` lists what nobody opened, by audience and size, and any main screen not opened with its largest record. Each line is a HIGH gap and starts another round (Act 3.5). A row that truly doesn't need opening is waived with a reason: `na F02.07 --why "..."`.
6. **Show the person this feature**, and only this one: section 4.
7. **Agree the changes.** Their yes to named changes is the go-ahead to make them, as `--fix` would be, for this feature. Without one, nothing is edited. A redesign gets a mockup first: section 5.
8. **Fix, and have the fixes checked by someone else** (`~/.claude/buggie/phases/fix.md`).
9. **Tick it off** (`--run` is the path from where you stand, such as `.buggie/<run>`; screens photographed by your own scripts count once listed in a `screens.json`-style file there as `{"id","shot"}`): `feature-map.mjs "<root>" done F02 --run "<run>"`. It refuses while a row is unopened. Then `next`.

## 4. What the person gets after each feature

Short, in their words, with pictures. In this order:

- **What this feature is** and who uses it, in a sentence.
- **The screens**: a picture of each main screen and any sub-screen with a problem, per audience. They should recognise their own app.
- **Too complex or too long**: its own heading, every time, even when the answer is "nothing". Each line has the measurement, what it does to the person using it, and the simpler version. Never move these into ideas or proposals. Said as "you could move settings lower", it gets skipped.
- **What is broken**: each as what happens to whom, worst first. Small ones as one counted line.
- **What I suggest changing**, as one question they can answer.
- **What wasn't tested** and what stands in the way.

No totals across the app, no list of everything found so far, no internal ids without words beside them.

## 5. A mockup covers the whole feature

A course page was once redrawn from a picture of its first tab. Three other views vanished from the drawing, and the note with it said nothing had been removed.

- Before drawing, read the feature's rows. Mark each part of the mockup with the row it stands for: `<section data-screen="F02.04">`.
- Every control that leads somewhere leads there in the mockup. Use the largest real record as its content.
- Before showing it, both of these must pass:

```bash
node ~/.claude/buggie/scripts/feature-map.mjs "<root>" mock F02 "<mockup.html>"      # sub-screens it leaves out
node ~/.claude/buggie/scripts/screen-check.mjs --mock "<mockup.html>" --out "<run>/mock"   # controls that do nothing
```

- If the redesign drops or merges something on purpose, say so in the first line you write about it.
- For a large redesign, draw about three options that differ in **structure** (what is on the screen and where), not in colour, and wait for a choice before writing code. Each one covers every row, as above.

## 6. After the last feature

One pass across features, for seams and repeats only: the same job done differently in two places, a change in one feature that another shows stale, a shared piece that behaves differently by host, root causes that span features. Two or three agents: one follows a change through every feature (rename, lock, unpublish, delete, the same person met three ways), one compares how the same job is done everywhere, and the main thread asks every API route as each role with a script and compares the answers with the app's own role rules. Have each upheld fix reviewed again: joining records of one person easily pulls in somebody else who used the same browser. Merge what they find with `--feature cross`, never without `--feature`. Then check causes against every feature's findings: copy `.buggie/findings-latest.json` into a new folder `<run>/all/` and run `findings-merge.mjs "<root>" --in "<run>/all" --causes .buggie/root-causes.json --dry --json`. The debrief (Phase 6) is written from that output.
