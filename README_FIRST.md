# Wanderblade — README FIRST (read this whole file before touching anything)

**Current build: Step 4d-6b** (`VER = '4d6b'`).  **Next, in order: 4c-5b1 (Meadow Companion logic: carried through the adventure, fights with threat and the two variants, rests/Continue healing, hunger cost, max 2 allies + hiding cards that would add a 3rd), 4c-5b2 (the companion walking on the street + enemy side mirrors the ally lanes), 4c-6 Boss Challenge, Arc 2 (enemy crowd control; may also bring fights with more than one enemy), speed system last (own step, behind a switch). Gear (Step 5) and the balance sim rebuild come much later: the user decides when.** Wait for the user's **GO** before starting any step; "don't start yet" means discuss only. The user does NOT want balance sims or tests run for now: build, syntax-check, quick functional check, tune after they play.

## The files
- `README_FIRST.md` (this): how to work with the user, the rules, the checklist.
- `docs/ARCHITECTURE.md`: how the game is built and where each system lives in the code (use it to find things).
- `docs/GAME_DESIGN.md`: the current numbers, the rules and every design decision (section 0 = current state).
- `docs/ROADMAP.md`: the step order, plans not built, and what is delayed.
- `docs/CHANGELOG.md`: what each step changed (history).

## Checklist for every step
1. Start only after the user says **GO**. Discussion questions get discussion answers.
2. Edit in batches, syntax-check (`node --check js/*.js`), do a quick functional check. No balance sims unless asked.
3. Bump `VER` in `index.html` (and the `?v=` strings) on every code release.
4. Update the docs: add a CHANGELOG entry, update GAME_DESIGN (current numbers) and ROADMAP (steps), and ARCHITECTURE if code locations changed. **Delete outdated lines instead of marking them superseded.**
5. Deliver the full project ZIP and an exact changed / new file list (hash the new tree against the previous build, say which files did NOT change). The docs are part of the project; no separate handoff upload.
6. Keep descriptions in the game short: say only what the thing does, no repeated names, no development words, no formulas (details go in the Glossary).

## How the user works (important)

- **Platform:** the user uploads files by hand to a **private** GitHub repo from an **Android phone**. After every step give them:
  1. a ZIP of the full project, and
  2. **an exact list of changed and new files** (and say which files did NOT change, they ask).
- **Upload lists must be exact and complete.** Build them by hashing the new tree against the previous build, never from memory. If data references a new file (a rig part PNG, a sheet), it MUST be in the list or the thing is invisible. When a step adds many art files, ALSO give a "new files only" zip.
- **Go step by step.** Don't start the next step until the user reviews and says **GO**. Right-size steps: 1-2 features each (earlier big steps ran long and the user noticed). If you offered to split, split.
- **Discuss significant design decisions first.** Answer direct questions directly. The user answers short questions quickly and dislikes long explanations: answer first, details only if needed, ONE question or "say GO" at the end. Discussion questions get discussion answers: **no sim, no code changes without the user's GO.**
- **Rough is fine, but it must work.** Don't chase polish that wasn't asked for (the user got frustrated when effort went into one tree's tint). Note small cosmetic issues in one line and move on.
- **Do not over-balance before the systems exist** (user: "frustrating over balancing too much"). Build the framework, the engine and the gear data first, mark numbers as placeholders, measure and tune afterwards.
- **Keep stat explanations technical** (the user rejected an "effective HP" display or simplified percentages). Don't re-ask what is default in games (example: equipped gear is saved per hero).
- Keep working features working. Don't rewrite unrelated systems.
- Keep assets in folders (no big base64 blobs). Only inspect the assets the current step needs.
- Personal, experimental project (private repo, not published or sold).
- The old Kenney enemies (`assets/enemies/`) and baked sheets are gone; don't bring them back. The satyr sprite problem was an incomplete upload, already solved; don't mention it.
