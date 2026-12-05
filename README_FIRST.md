# Wanderblade — README FIRST (read this whole file before touching anything)

**Current build: C2c** (`VER = '5a-c2c'`). **Next: the order in docs/ROADMAP.md.** The balance sim rebuild comes much later: the user decides when. Wait for the user's **GO** before starting any step; "don't start yet" means discuss only. The user does NOT want balance sims or tests run for now: build, syntax-check, quick functional check, tune after they play.

## The files (one fact lives in ONE file)
- `README_FIRST.md` (this): how to work with the user, the rules, the checklist. Not about the game itself.
- `docs/ROADMAP.md`: the steps: what was built last, what comes next in order, plans not built, what is delayed.
- `docs/GAME_DESIGN.md`: the master plan: every rule, number and decision, and the user's intent.
- `docs/ARCHITECTURE.md`: where each system lives in the code, plus assets, tools and testing. Use it to find things.

## Checklist for every step
1. **HARD RULE, no exceptions:** change no code, doc or zip until the user says **GO**. This includes small fixes and fixing your own mistakes: say what is wrong and wait. "Don't start yet" or "discuss only" overrides everything else in the same message. Discussion questions get discussion answers.
2. Edit in batches, syntax-check (`node --check js/*.js`), do a quick functional check. No balance sims unless asked.
3. Bump `VER` in `index.html` (and the `?v=` strings) on every code release.
4. **Update the docs before delivering (stale lines are the main doc problem):**
   - `grep` all docs for every name, number and card you changed and fix EVERY line that mentions it, then re-read the lines you touched.
   - One fact, one file: rules and numbers only in GAME_DESIGN, code locations only in ARCHITECTURE, steps only in ROADMAP. Point to the other file instead of copying.
   - GAME_DESIGN: update when something is implemented or decided (and the card ledger 7.4 whenever a card changes). ROADMAP: when plans or steps change (move the finished step to "Built last"). ARCHITECTURE: when code locations change. This file: the "Current build" line above.
   - Describe the current state only: no step names, no "was X before", no "superseded". Delete outdated lines instead of marking them.
5. **Changelog (from step L1 on):** add short lines for the release to the in-game changelog (`CHANGELOG` in `js/data.js`), newest first, in plain player words (what changed, not how).
6. Deliver the full project ZIP and an exact changed / new file list (hash the new tree against the previous build, say which files did NOT change). The docs are part of the project; no separate handoff upload.
7. Keep descriptions in the game short: say only what the thing does, no repeated names, no development words, no formulas (details go in the Glossary; rules in GAME_DESIGN 11).

## How the user works (important)
- **Platform:** the user uploads files by hand to a **private** GitHub repo from an **Android phone**. After every step give them a ZIP of the full project and **an exact list of changed and new files** (and say which files did NOT change, they ask).
- **Upload lists must be exact and complete.** Build them by hashing the new tree against the previous build, never from memory. If data references a new file (a rig part PNG, a sheet), it MUST be in the list or the thing is invisible. When a step adds many art files, ALSO give a "new files only" zip.
- **Go step by step.** Don't start the next step until the user reviews and says **GO**. Right-size steps: 1-2 features each (earlier big steps ran long and the user noticed). If you offered to split, split.
- **Discuss significant design decisions first.** Answer direct questions directly. The user answers short questions quickly and dislikes long explanations: answer first, details only if needed, ONE question or "say GO" at the end. No sim, no code changes without the user's GO.
- **Rough is fine, but it must work.** Don't chase polish that wasn't asked for. Note small cosmetic issues in one line and move on.
- **Do not over-balance before the systems exist** (user: "frustrating over balancing too much"). Build the framework, the engine and the gear data first, mark numbers as placeholders, measure and tune afterwards.
- **Keep stat explanations technical** (the user rejected an "effective HP" display or simplified percentages). Don't re-ask what is default in games (example: equipped gear is saved per hero).
- Keep working features working. Don't rewrite unrelated systems. Keep assets in folders (no big base64 blobs); only inspect the assets the current step needs.
- Personal, experimental project (private repo, not published or sold).
- The old Kenney enemies (`assets/enemies/`) and baked sheets are gone; don't bring them back. The satyr sprite problem was an incomplete upload, already solved; don't mention it.
