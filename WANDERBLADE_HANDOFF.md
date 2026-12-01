# Wanderblade — Handoff for the next AI

You are continuing an existing project. Read this whole file before touching code.
**Current build: Step 4a-3** (`wanderblade_step4a3.zip`, `VER = '4a3'`): card balance base (4a-1), the card system SPEC and DRAFT card data (4a-2), and the unique pass + overbuff nerf (4a-3). Cards come BEFORE Arc 2 (user's decision). Read 'Card system spec (agreed)' and 'Step 4a-1' / '4a-2' / '4a-3' at the very end of this file. The older builds (3.10a-d: ally engine, boss abilities, minions, the Valkyrie story and cutscenes) are described in sections 4 and 7. **Next: the card framework, then the skill engine, then Arc 2 (3.11a-g).** Wait for the user's **GO** before starting any step; "don't start yet" means discuss only.

This file is organized by topic (how the game works NOW), not by step history. Old plans that are built are gone; only what still matters is kept.

---

## 1. How the user works (important)

- **Platform:** the user uploads files by hand to a **private** GitHub repo from an **Android phone**. After every step give them:
  1. a ZIP of the full project, and
  2. **an exact list of changed and new files** (and say which files did NOT change, they ask).
- **Upload lists must be exact and complete.** Build them by hashing the new tree against the previous build, never from memory. If data references a new file (a rig part PNG, a sheet), it MUST be in the list or the thing is invisible. When a step adds many art files, ALSO give a "new files only" zip.
- **Go step by step.** Don't start the next step until the user reviews and says **GO**. Right-size steps: 1-2 features each (earlier big steps ran long and the user noticed). If you offered to split, split.
- **Discuss significant design decisions first.** Answer direct questions directly. The user answers short questions quickly and dislikes long explanations: answer first, details only if needed, ONE question or "say GO" at the end.
- **Rough is fine, but it must work.** Don't chase polish that wasn't asked for (the user got frustrated when effort went into one tree's tint). Note small cosmetic issues in one line and move on.
- Keep working features working. Don't rewrite unrelated systems.
- Keep assets in folders (no big base64 blobs). Only inspect the assets the current step needs.
- Personal, experimental project (private repo, not published or sold).
- The old Kenney enemies (`assets/enemies/`) and baked sheets are gone; don't bring them back. The satyr sprite problem was an incomplete upload, already solved; don't mention it.

---

## 2. The game and the user's design intent (their words, must be honored)

**Wanderblade** is a portrait 2D idle adventure game in HTML/JS for a phone at **1080×2436**, fullscreen. The hero runs right forever on a looping street. A run is split into **arcs**, each arc into **days**, each day into **nodes**. The arc's last day ends with the **boss**. Hunger is spent per step. Cards (run skills) come from levelling up. Layout: top half is the scene, bottom half is the dialogue/log panel; top bar has pause (left) and day progress; tabs are **Shop, Equip, Adventure, Skills, Upgrade**.

- **It must feel like an adventure, not a fighting game.** You should never know what comes next, and **a creature's look must never tell you what it wants** (a scary one can be friendly, a cute one hostile). Not every encounter pays out; that's part of the mystery.
- **Persistence (confirmed):** everything you collect is kept through resting, abandoning, winning, clearing an arc. **A defeat loses some** (usually only a little). **HP and hunger are permanent**: only adventuring, resting and eating/healing change them. **Exception for now: a defeat sets HP back to full.** Run cards only matter for that run; real progression is the Upgrade tab. **Defeats cost only a little: no harsh punishment.**
- **Story creatures (the identity of the game):** fixed NPCs whose choices change the adventure. The first is the **Valkyrie** (section 7, Step 3.10d). **Choices must not tell the player the outcome**: the options are plain actions, and the player does not know she will help at the boss.
- **Tank design intent:** the Blade Warden is a tank; his role is to defend weaker allies (taunt weight, Guard). Archer = glass cannon, Scout = many small hits + dodge counter. The user accepts the current hero balance as an early-game baseline; don't retune heroes unprompted.
- **Allies are SUPPORT, not weak.** The user wants the Valkyrie to be a real helper and wants bosses to be the hard part (abilities, minions), not an ally nerf. Bosses are "bosses for a reason" and must stay ranked Arc 1 < Arc 2 < Arc 3.

---

## 3. Tech overview

- Vanilla JS **classic scripts (no modules)**, canvas 2D, CSS inside `index.html`. Script order: `data.js, cards.js, rig.js, rigs_heroes.js, rigs_creatures.js, scene.js, app.js, adventure.js, encounters.js`.
- Save: `localStorage` key **`wanderblade_v3`**. Offline progress from a timestamp, capped at 8 h. `manifest.webmanifest`: fullscreen, portrait.
- **Cache-busting:** `const VER` in an inline script in `index.html`; script tags, CSS/img URLs and every image/audio URL in JS get `?v=` + VER. **Bump VER (and the `?v=` strings in index.html) on every code/asset release** (docs-only changes don't need it).
- Naming: the UI says **"scrap"**, internals still say `S.junk` / `run.junk` / `#rJunk`.

### File map
| File | Role |
|---|---|
| `index.html` | Layout, CSS, markup. Top bar (`#pauseBtn`, `#track`, `#nodes`, `#speedBtn`, pills), pages `p-shop/p-equip/p-adv/p-skills/p-upgrade`, adventure page (`#cv`, `#stageName`, `#restNote`, `#start`, `#panel` with `#statbar`, `#dayhead`, `#log`, `#next` CONTINUE, `#rest`), overlays `#pauseOv`, `#confirmOv`, `#cardOv`, `#dbgOv`, `#msgOv`, `#bagOv`, talk panel `#talk`. Body classes `run`, `rest`. |
| `js/app.js` | Shell only: tabs, `SFX(n)`, `fit()`, fullscreen, scroll lock. |
| `js/data.js` | `ENEMIES`, `STAGES`, `HEROES`, `ALLIES`, `EVENTS`, `FOODS`, `UP_COST/UP_CORE/UP_SPECIAL/UP_ABILITY`, `NPCS`, `NPC_ROLES`, text pools (`LINES`, `LORE`, `RIDDLES`, `FORTUNE`, `HINTS`, `PLACE`). Old `CARDS`/`RAR` unused. |
| `js/cards.js` | `RARITY` weights, `CARD_POOL` (23 old cards, the only ones offered), `SKILLS` + `CARD_NEW` (15 measured new cards, NOT offered), `CARD_DRAFT` (42 raw draft cards, data only), `CARD_SORT` (provisional type of each old card), `HERO_BASE` (default stats + unique-card hooks). |
| `js/rig.js` | Live Spriter player `Rig`. |
| `js/rigs_heroes.js`, `js/rigs_creatures.js` | GENERATED by `tools/pack_rigs.py`. |
| `js/scene.js` | Canvas scene IIFE `Scene`. |
| `js/adventure.js` | All game logic: run/day planning, combat, XP/cards, events, NPCs (`npcMeet`, `talk`), rest/camp, save, speed, debug menu. |
| `js/encounters.js` | Step 3.9: NPC roles `NPC_H`, places `PLACE_H`, callbacks, no-repeat, reward helpers. |
| `tools/` | `pack_rigs.py`, `fx_sheet.py`, `scml_bake.py` (only its `Rig` class is used by the packer), `balance_sim.js`, tests `test_game.py`, `test_defense.py`, `test_encounters.py`, `test_ally.py`. |

---

## 4. Systems as they work now

### 4.1 Scene (`js/scene.js`)
- Design units: screen is **1080 wide**, `k = W/1080`. Constants `HERO_X .3`, `ENEMY_X .7`, `FEET 232`, `PATH_H 366`, `SPEED 190`.
- **Street:** fixed seeded (mulberry32 `20261128`, `STREET_LEN 12960`), segments town/forest/meadow with props; parallax via `each(wx, w, period, p, fn)` (loops from `sx - period`).
- **Arc art:** `assets/scene/` is Arc 1; `assets/scene/arcN/` uses the SAME file names (path.jpg, ground_strip.png, bottom_ground.png, trees.png, house_a/b.png, fences.png, sign.png, grass.png, crates.png, barrels.png). A missing file falls back to Arc 1. `STAGES[i].theme` (sky, cloud, hills, backTrees, tint) recolours; `tintImg` desaturates then multiplies. The recolouring is a placeholder until real arc art.
- **Fighters** are live rigs (`Rig.draw(ctx,id,anim,t,loop,x,feet,turn,u,flash)`; non-looping anims hold their last pose, so `die` stays down; hit flash = second additive pass; draws only loaded parts and `console.warn`s missing ones). Exception: the legacy hero 'Old Wanderer' is a Kenney sprite (no further updates).
- **Minions in the scene (3.10c):** enemy-side helpers drawn next to the boss (tied to its position). `addMinion(slot,{fx,sc,off,hp,max})` (fades in), `minionHp(slot,hp,max)`, `killMinion(slot)` (die anim then fade), `removeMinions()`; ids `'min0'/'min1'` work in `attack(who, reach)`, `hurt`, `float`, `say`. `off` = units from the boss (+ right, - left); game constant `MIN_OFF = [205, -190]` (slot 0 behind the boss, slot 1 in front). A minion dashes at the hero (or past him to an ally) like the boss does. `killEnemy()`/`clearEnemy()` take the minions with them. Mirrored rigs (`mir`) turn automatically.
- **Pose overrides:** `draw(..., ov)`, `ov = { 'Left Arm': {ang,x,y} }` keyed by PART name, applied to the bone the part hangs on (`Rig.part(id, /regex/)`). The 3 rangers share one skeleton.
- **Staging:** enemy planted in world coords (`wx = camX + 1300`), `Scene.approach()` runs the camera up. `attack(who, reach)` resolves at the moment of impact (melee = dash in/strike/back; ranged = code-drawn projectile). 60 ms hit-freeze, knockback, flash, death anim then fade, `heroDie()`. Bosses/elites get a name tag; elites 1.18×. Dodge: hero hops back, "Miss!".
- **API:** `setWalking, setPaused, setGround, ground, resize, setHero(def), preview(canvas), showEnemy({fx,sc,boss,elite,maxhp,name,npc}), approach, attack, enemyHp, heroHp, setSpeed, setArc, killEnemy, clearEnemy, heroDie, dodge, hurt(who,big), float(text,color,who,big), setCamp(on), walkIn(stand), walkOut(), greet(secs), say(text,who,secs), turnHostile(maxhp), _skip(units)`; test hooks `_camp`, `_camp_t`, `_allies`, `_minions()`.
- **Camp (rest mode):** `setCamp(on)` from `setMode`. Hero sits (`CAMP_POSES.ranger.sit`; heroes opt in with `camp:'ranger'`) and warms hands every ~12 s. Campfire `assets/fx/campfire.png` (45 frames 202×204, 9 cols, 15 fps; `FX.campfire` `ay` 181, `sc` 1.6), planted in the world (`camp.wx`), drawn in front of the sitting hero but behind him once he walks on, removed 300 units off-screen. New FX sheets: `tools/fx_sheet.py <pixelfx dir> <effect> <out.png>`, register in `FX`.
- **Visitors at camp:** `REST_EVENTS` = `{vis, f}`; with `vis` and the Adventure page open `restShow()` walks a random `NPCS` creature up (`walkIn`), greets (`greet`: taunt anim or code-made wave), says a line (`say`), leaves (`walkOut`). CONTINUE sends it away; offline events are text only.
- **Allies in the scene (3.10a):** `allies{slot}`; ids `'ally0'/'ally1'` work in `attack`, `hurt`, `float`, `say`. `addAlly(slot,{fx,sc,off,hp,max,arrive})` (arrive = runs in from the left), `allyHp`, `allyDown` (plays Dying, stays down), `allyUp`, `removeAllies(how)` (default: run off left; `'now'` = gone at once). Allies are drawn behind the hero, follow his walk, have a small blue HP bar (`hpBar` has a width param), dash in to melee (the enemy dashes past the hero to reach an ally). Mirrored creature rigs (`mir`) turn automatically. Slot offsets: story `off` 160, summon about 255 (smaller `sc`).

### 4.2 Rigs and packing
- `tools/pack_rigs.py <creature root> [more roots]` reads each `.scml` (config table `RIGS`: id, kind hero/creature, idle height, mirror, anim-name overrides, optional `num=[...]`), copies only used part PNGs to `assets/heroes/<id>/` or `assets/creatures/<id>/` and writes `js/rigs_*.js`. **Adding a creature = one line in `RIGS` + run + one `ENEMIES` entry.** `--only=id,id` repacks just those rigs and keeps every other rig's data.
- `RIGS[id]`: `dir, s, mir, bb [left,right,top], parts, anims[logical]={len,ml,tl}` (+ `tn` timeline names). Logical anims: idle, walk, run, attack, throw, hurt, die, blink, taunt, jump (any rig may lack some; `run` falls back to walk then idle; hurt falls back to a 0.3 s flash/knockback). Others (Kicking, Jump Loop, Sliding...) exist in the `.scml` but aren't packed.
- **TRAP (cost a previous AI a lot):** part PNG numbering follows the order animations first use parts. **New logical animations go at the END of `CAND`** (or use `num=`), or old part numbers silently shift and the user would have to re-upload everything. ALWAYS diff the generated output and part PNGs against the previous build before shipping.
- **Rigs in the game (17):** heroes ranger1/2/3; fighters satyr1/2/3, golem1/2/3, goblin, orc, ogre, boar (Boar King, uses its 'Left' view; its Dying anim is a front view, accepted); NPC-only seer1, alchemist2, oracle1 (idle/blink/walk/jump); **valkyrie1** (idle/blink/walk/taunt/jump + attack/hurt/die/run; NO flying anim, she runs). Variants 1/2/3 of a creature are recolours of one skeleton.
- Heroes: Forest Archer (ranged, bow), Knife Scout (ranged, knives), Blade Warden (melee), Old Wanderer (legacy). Saved as `S.hero`; swapped with `<` `>` on the Equip tab, only between runs.

### 4.3 Run structure (`js/adventure.js`)
- `T = { NODES_PER_DAY:7, HUNGER_STEP:5, STARVE_HP:.08, REST_HUNGER_SEC:8, REST_HP_SEC:10, REST_EVENT_SEC:45, OFFLINE_EVENT_SEC:300, OFFLINE_CAP_H:8, TURN_MS:420, DEF_K:60, GROUND_IDLE:.62, GROUND_RUN:.47, ... }`, `xpNeed = lv => 15 + lv*10`, `T.XP_MUL 1.5`.
- **Arc length is random per run:** `T.ARC_DAYS = [[3,6],[5,10],[6,12]]` (per stage; looped arcs reuse it), rolled by `rollArcDays` into `run.arcDays` (saved; re-rolled after a defeat); `daysInArc()` takes no argument, returns `run.arcDays || 3`. The track shows only "Day N".
- **`planDay()`:** every node is `{t:'?', real}`; `real` rolled from `T.ENC = { fight:28, npc:22, loot:10, berries:6, trap:6, elite:5, nothing:11, place:12 }`, re-rolled (max 500) until guardrails pass: `DAY_MIN_FIGHTS 2` (elite counts), `DAY_MIN_NPC 1`, `DAY_MAX_ELITE 1`, `MAX_SAME_IN_ROW 2`. The last day = 6 '?' + the boss (skull icon, the only non-'?' node). Measured per day: fight 2.27, elite .35, npc 1.68, place .71, nothing .66, loot .61, berries .37, trap .37.
- `scout` card reveals icons (fight/elite/boss, speech bubble for npc, `·` quiet, `!` berries/trap, chest loot).
- **Defeat in Arc N:** back to Day 1 of Arc N; HP to full; each carried fruit has a 25% chance to be lost (`T.LOSE_FOOD`). Abandon run is in the pause menu behind a double confirm and clears the run.
- **Hunger:** each step costs hunger; at 0 you auto-rest, or choose to continue (then each step costs HP, with a warning). **REST** regenerates hunger/HP over real time and triggers rest events; offline gives a "While you were away" summary. Level-up heals 10%; no free healing after a win.
- **Speed toggle** 1x/2x saved in `S.speed`. `wait(ms)` respects pause and speed and rejects `'abort'` when the run id changes.
- **Debug menu:** 5 quick taps on `#top` (ignoring buttons). Entries: +1 Level, Pick a card, Full HP, Full/Empty hunger, +500 coins, +50 scrap, Win this fight (`DBG.win`), Jump to boss, Rest 1 hour, Next/Previous arc, +5 random fruit, Meet / place… (`debugEncounter`, forces any role/callback/place), **Ally joins next fight** (`DBG.ally`), Reset save.

### 4.4 Combat
- Turn-based. Hero first (combo chain up to `comboMax`), then each living ally once, then the enemy (combo chance). Elite ×1.5. No cooldowns (user's decision).
- **Defense (hybrid DEF, upgrades are % of base since the 3.10d DEF switch):** formula `DEF/(DEF+60)`, NO cap, a landed hit does at least 1. Two defenses: Physical `p.def` and Magical `p.mdef`. Cards/events/effects that change "DEF" change both (`stats()` replays the card list a second time on a copy whose `def` is the Magical DEF). Enemies/bosses have `def`, optional `mdef` (defaults to `def`), and `dtype` `'phys'|'mag'|'hyb'` (all current enemies physical). `reduceT(atk, pd, md, type, pen)`: hybrid = half of each. Hero attacks use `p.atype` (default phys). Damage floats: red physical, purple magical, pink hybrid. Stat line shows DEF and MDEF.
- **Base DEF (Phys/Mag):** Archer 2/3, Scout 3/3, Warden 8/8 (`HERO_BASE.mdef` 5). Warden `atkDef .2`: each ATK upgrade level switched on also gives +0.2 hybrid DEF to both.
- **Hero roles (base):** Archer HP 90, ATK 21 (max 180/42); Scout HP 105, ATK 11, combo 30% with `comboMax 3`, dodge 15% (max HP 210, ATK 22, crit 27%, combo 52.5%, dodge 40%, 3 counter knives at 90% ATK); Warden tanky (threat 2.5, Guard .3). Dodge cap 55%.
- **Abilities** (all passive; `UP_ABILITY` in data.js, `HEROES[].ab`, rank 1 owned from the start, ranks 2-5 bought):
  - **Eagle Eye** (Archer): every 3rd shot (every 2nd at rank 5) is a charged arrow that always crits; +15% damage per rank above 1; counts combo shots; stacks with the `triple` card.
  - **Shadow Step** (Scout): after a dodge, free counter knives: 1 + floor(rank/2) (1,2,2,3,3) at 50% + 10%/rank ATK; also +2% dodge per rank. `heroAttack(e,p,st,free)`: a free shot skips shot count, combo, opening and card extras.
  - **Iron Resolve** (Warden): each hit taken (blocked counts, dodges don't) = +6..10% ATK for the fight (`st.resolve`), max 5..7 stacks. Feeds only himself so far.
- Specials (3.7): Archer critDmg, pierce (`p.pen`), opening; Scout combo, crit, dodge; Warden block, lastStand, secondWind (chance 10% + 2%/lv, heals 40% of the RAW enemy hit, also on blocked hits, not on dodges).
- **Allies (3.10a):** `ALLIES` in data.js: `valkyrie: { fx, name, kind:'story', slot:0, of:'enemy', hp:.5, atk:.75, def:.5, mdef:.5, threat:.6, sc:1, off:160 }` (3.10c tune 2: `of:'enemy'` = shares of the enemy's BASE stats `e.base`; without `of` they are shares of the HERO: hp/atk of max HP/ATK and def/mdef flat). hp/atk (hero-based allies) are fractions of the HERO's max HP/ATK at fight start. `kind` 'story' = slot 0 (joins at a set moment, whole fight); 'summon' = slot 1 (Step 4 Meadow Companion: joins each fight from a card, the newer replaces the older). Max two allies.
  - `fight(e, planted, allyIds)` is a wrapper (builds the team, ally arrives, calls `fightCore` = the old loop; afterwards downed allies get up and everyone runs off; defeat or abort removes them at once). With an empty team the path is the old one (no extra random rolls). `DBG.ally` joins the next fight.
  - `allyAttack`: ATK vs the enemy's Physical DEF, no crits, one hit per round.
  - **Enemy targeting (only when an ally stands):** each enemy hit (a combo rolls again) picks a target by weighted random: hero `p.threat` (HERO_BASE 1.5; Warden 2.5) vs each living ally's `threat`. No position rule on purpose. **Guard:** Warden `p.guard .3`: when an ally is the chosen target he steps in ('Guard!'). A downed ally is skipped until the fight ends and gets up after a win (no permanent loss).
  - **Limits (on purpose):** allies don't level, don't carry HP between fights, have no abilities or magic, aren't in the Upgrade tab. One enemy per fight is the rule (multi-enemy would need target rules for both sides; suggestion: hit lowest-HP first).
- **Boss abilities (3.10b):** data on the boss entry in `STAGES[i].boss.abil`, copied by `makeBoss()` into `e.abil` (the sim copies it too). `heavy: {every, mul}`: every Nth round (round index `turn+1`) the boss shows a 'Winds up...' float + log line, waits 700 ms, then its FIRST hit that round does `mul`× damage (`e.mul`, reset after; a combo hit is normal; the hit may target an ally). `enrage: {at, atk}`: once, when HP < `at` share, `e.atk *= 1+atk` ('Enraged!' float, log, sound). Code is in `fightCore` right before the enemy turn. **Minions (3.10c):** `minions: {at:[.66,.33], atk, units:[{key,fx,sc,hp,ally?}, ...]}`: when the boss HP falls under the next threshold in `at` (checked once per round, after the hero and allies hit, so at most one per round) a minion appears (float 'Backup!', log line, sound). Stats (3.10c tune 2): ATK = `atk` (.5) × the boss's BASE ATK (`e.base`, before Enrage), DEF/MDEF = 0, no combo; HP = `units[i].hp` × boss base HP (goblin .2 = 52 HP, ogre .3 = 78 HP). `units: [{key,fx,sc,hp,ally?}]` is the call order; a unit with `ally:true` (the ogre) only comes when you fight with an ally, so solo you get one goblin at 66% only. It hits ONCE per round after the boss's turn and picks its own target with the same threat weights (`enemyHit(e,p,st,team,src,who)`; the Warden's Guard works on minion hits too). **While a minion lives, EVERYONE hits it first (decoy rule): the hero (`heroAttack` reads `e.mins`, incl. Shadow Step counters) and the ally (`allyAttack`).** Then the boss is the target again. Minions vanish when the boss dies or you lose. `e.minUsed` counts spent thresholds; the sim mirrors all of it. **Only the Arc 1 boss has `abil` now** (heavy 4 / x2, enrage .5 / +25%); Arcs 2 and 3 get theirs when they are built (data only; keep Arc 1 < 2 < 3).
- **Fight pace** (headless, noisy): Arc 1 normal fight, turns base/mid/max: Archer 3.5/2.4/1.6, Scout 5.0/2.9/1.6 (7.4/5.2/3.4 hero attacks), Warden 5.0/3.7/2.8. Each animated attack takes ~0.33-0.41 s to land plus waits (`TURN_MS` 420 twice per turn, 200 ms before each combo hit, 180-250 ms around counter knives). `node tools/balance_sim.js` prints a FIGHT LENGTH section.

### 4.5 Heroes, upgrades, economy
- **Upgrades are PER HERO** (not shared). `S.up[heroId] = { hp/atk/def/<special>: {b: bought, u: switched on}, ab: {b,u} }`; `def` also has `m` (Magical levels on; old saves without `m` use `m = u`). `heroBase(h)` applies core, then specials; cards stack on top (card stats are run-only).
- **Core:** HP and ATK +4% of THAT hero's base per level (max 25); **DEF is +8% of that hero's own base DEF / MDEF per level, to BOTH Physical and Magical** (max 25 = x3; base DEF was retuned in the % switch so the max totals stay about what the flat +15 gave: Archer 5.7/6 -> 17.1/18, Scout 6/6 -> 18/18, Warden 7.7 -> 23.1, plus his ATK-upgrade DEF), one Buy, two sub-rows each with its own − / +. **Specials** max 15 (Warden lastStand 10). **Ability** ranks 1-5.
- Buying a level switches it on if all levels were on; − / + switch bought levels off/on for free, never refund. **Upgrade lock `upLocked() = !!run`:** during a run (adventuring or resting) you can still BUY (auto on) but all − / + are disabled, with a red note. UI: `#upPanel`, hero picker `<` `>` (`upHero`), `upOf, upCost, upRow, renderUp, abRow`.
- **Costs:** `UP_COST` core 15 × 1.10^n, special 30 × 1.12^n, ability ranks 2-5 = 100/200/400/800. Mid build (core 10, specials 6, ability 3) = 1,749 coins; max one hero 9,282 (Warden 8,098).
- **Income:** `T.COIN_MUL 3` (fight coins, chests, camp merchant tips), `T.COIN_ARC .5` (normal fights +50% per arc), bosses use their own `coin` (Arc 1 60 → 180 after ×3; 300; 450). A full clear of fights + boss pays about 378 / 861 / 1,615 coins in Arc 1/2/3 (mid ≈ 4.6 Arc-1 clears, max ≈ 24.6; chests and events come on top). User's target: mid in ~4 runs, max in 15-20 Arc-1 equivalents.
- **Backpack + food (3.6):** `S.bag = [{id,n}]`, `T.BAG_SLOTS 8`, `T.BAG_STACK 5`, saved in S (not the run). `#bagBtn` + `#bagOv` (4×2 grid, Eat/Close); opening does NOT pause; eating is always manual; Eat disabled at 100 hunger. `FOODS` in data.js (Blueberries 8, Strawberry 10, Apple 15, Orange 18, Banana 22, Avocado 28, Golden Apple 50 rare; `w` = find weight; icons in `assets/items/food/`). Functions `rollFood, addFood(id,n), bagRoom, findFood(n), renderBag, eatSel`. Sources: berries node 1-2 fruit, treasure 40% (`T.LOOT_FOOD`), enemies 15% (`T.FOOD_DROP`), bosses always 2, merchant 'Fruit (2)', camp forage 1.
- `S.hp` / `S.hunger` are permanent (null hp = full); `showStats()` caps HP at max HP; hunger numbers on `#rHungerT` and `#hungerT`. Coins `S.coins` (`spend()`), scrap `S.junk` (UI "scrap"; no use yet, selling is Step 5).

### 4.6 NPCs, places, callbacks
- **NPC encounter (`npcMeet(force)`):** a creature from `NPCS` is planted (`npc:true`, no HP bar), hero runs up, it greets, `talk(who, text, choices)` shows 2-3 buttons. Empty `who` shows no speaker. The NPC is left behind when the hero walks on. Roles are hidden and independent of the creature's look.
- **Roles (`NPC_H[role](x)`, x = `{N,c,a,key,bye,cb}`, weights in `NPC_ROLES`):** merchant (hot meal/salve), gift (ATK buff / DEF buff / card pick via `chooseCard()`), healer, gambler (fair 50/50), shrine (pay HP for ATK or coins for DEF, 4 fights), ambush (`turnHostile` then `fight(e,true)`), **hungry** (gives the least filling fruit; half the time just thanks), **faith** (Yes/No, nothing for either; answer in `run.flags.faith`), storyteller, sleeper (wake: gift 45/fight 35/nothing 20), thief, swapper (only if bag has food), fortune (marks next '?' via `n.seen`), challenger (duel, `payCoins(18)` extra), riddler (`RIDDLES`), lost (left/right), stare. Sleeper/challenger/ambush creatures come from the arc pool (`POOL_ROLES`); `QUIET` roles skip the greeting wave.
- **Helpers:** `pickNR(array)` (random pick that never repeats the last pick), `ln(role,key)` = `pickNR(LINES[role][key])`; all roles use `LINES` pools (3 say + 3 ask lines; `LINES.meet`/`bye`). `run.recent` (last `T.RECENT_N` 3 role/place ids) excluded from the roll. `payCoins(base)` has a spread and a 3% Lucky chance (×3, `T.LUCKY`); `giveReward(big, noFood)` = coins / fruit / buff / (big) a skill pick.
- **Callbacks:** `run.cb = [{id,fx,day,ans?}]`, `addCb`. Feeding the hungry NPC: 50% chance the SAME creature returns 2-4 days later (**fedReturn**, big gift). Faith asker: 40% chance back 3-5 days later (**faithAgain**, "Still think so?", gives nothing). A due callback replaces the next random creature node.
- **Places** (`'place'` node, `PLACE_H`, `place(force)`): crossroads (3 blind paths), bridge/fallen tree (long way −12 hunger, push through −10% HP), abandoned camp, old well, weather (±10-15% ATK/DEF for 2 fights), footprints (vague hint).
- `run.flags`, `run.cb`, `run.recent` are saved with the run and **lost when the run ends** (old saves get them on load).
- Events (`EVENTS`): treasure, berries, trap, nothing (many lines); `TRAVELERS` (buffs/nerfs for gift NPCs and camp visitors). Not done on purpose: NPC exit smoke FX.

### 4.7 Content data (placeholders vs real)
- Arc 1 Meadow Road: pool goblin, satyr, satyr2, satyr3, orc, golem; boss **Boar King** `{hp:260, atk:13, def:10, combo:.1, xp:120, coin:60, abil:{heavy:{every:4,mul:2}, enrage:{at:.5,atk:.25}, minions:{at:[.66,.33], atk:.5, units:[{key:'goblin',fx:'goblin',sc:.9,hp:.2},{key:'ogre',fx:'ogre',sc:1,hp:.3,ally:true}]}}}` (3.10b first raised it to 280/14; with minions in 3.10c it went back to 260/13) (`ENEMIES[key].fx` = rig id; boss entries accept `sc`). `STAGES[i]` = name, theme, pool, boss.
- **Arcs 2 and 3 use placeholder creatures:** Ogre Chief (hp 700, atk 20, def 15, sc 1.35) and Stone Colossus (hp 1200, atk 28, def 20, sc 1.45, golem3). Names/themes are placeholders (user wants them renamed to fit the art in 3.11).
- Hero stats and cards are placeholders until Step 4. Hero camp poses exist only for the Forest Rangers.

### 4.8 Current balance (`node tools/balance_sim.js 1500`; cards NOT included)
Builds: base (core 0, specials 0, ability 1) / mid (10, 6, 3) / max (25, 15, 5). Includes an ALLY section with a team model.
- **Solo:** base heroes can't beat any boss. Mid builds beat the Arc 1 boss (Archer/Warden 100%, Scout 99%) and nothing mid beats the Arc 2 boss. Max builds beat the Arc 1 boss 100% and the Arc 2 boss (Archer 100%, Scout 98%, Warden 100%); whole Arc 2 from max with a full heal: Archer 97%, Scout 94%, Warden 81%; the Arc 3 boss is out of reach (Scout max 7% whole arc, 21% boss only).
- **Arc 1 boss numbers: OUTDATED here; see the 'Step 3.10c tune' sections at the end of this file for the current table** (Boar King 260/13 + heavy blow + enrage; goblin (+ ogre with ally) minions with no DEF; Valkyrie 50% HP / 75% ATK / 50% DEF of the boss base, threat .6). Old tuning notes kept for reference:  (Boar King 260/13 + heavy blow + enrage + 2 goblin minions; Valkyrie, old numbers; win% / HP lost%): **mid builds solo** Archer 78%/91, Scout 85%/69, Warden 100%/72 (the tank holds); **mid builds WITH her** 100%/57, 98%/52, 100%/56. Max builds win either way (HP lost solo 22/13/25% -> 9/10/19% with her). **Base builds can't win solo and with her only 0-1%.** The Valkyrie is a gift for mid+ builds. Arc 1 elite d5: base heroes 63/59/77% solo -> 99/94/100% with her. The Arc 2 boss is unchanged (no abilities yet; mid builds can't beat it, max can). She goes down often with Archer/Scout at base (34-45%) and sometimes at mid (6-13%), almost never with the Warden. Tuning knobs: `TUNE='{"val":{"hp":0.5,"atk":0.5},"boss0":{"hp":260,"atk":13}}' node tools/balance_sim.js 1500` overrides ALLIES.valkyrie / the Arc 1 boss without editing files. The numbers are steep: +20 boss HP or +1 ATK moves mid solo wins by 10-20 points (the minions alone cost about 20 points at 280/14, so those stats were taken back to 260/13). Cards are NOT in the sim, so real runs should be a bit easier; retune after playing, not before.
- **Watch (not changed):** maxed Scout loses less HP to the Arc 2 boss than the Warden (dodge beats flat DEF there; if wrong, give the Warden HP/block or trim Scout dodge); Archer isn't really 'glass' at max; Scout may be strong in Arc 2 (if so `comboMax` 2); Eagle Eye rank 5 is a cliff (Archer vs Arc 2 boss: 26% at rank 1, 61% at rank 3, 100% at rank 5).

---

## 5. Assets the user has (they provide them as needed; only inspect what the current step needs)

- **Creatures: the game uses ONLY the Spriter vector parts** (`Vector Parts/*.png` + `Animations.scml`), played live. Ignore the other formats (AI, EPS, PSD, PNG sequences, spritesheets, Unity). The `*.autosave.scml` files are duplicates.
- **Rig stock: 61 `.scml` rigs.** `creatures_assets.zip` (43): Goblin, Orc, Ogre; 'some monster' ×10 (idle/attack/fly/fall/dying, no hurt); Seer ×3; Golem v1 ×3; Zombie Villager ×3; Wraith ×3 (no walk); Dark Oracle ×3; Bloody Alchemist ×3; Satyr ×3; Forest Ranger ×3 (heroes); Skeleton Crusader ×3; bosses with 4 views (front/right/left/back): Boar King, Devil Leader, Shaman King. `swords_staves_shield_button_creature.zip` has 18 more (Valkyrie, Skeleton Warrior, Fallen Angels, Minotaur, Golem v2, Reaper Man; ×3 each). Most humanoids have idle, blink, walk, run, slash, throw, hurt, die, kick, jump; Satyrs and Golem v1 have Taunt instead of throw/run.
- **Not rigs:** `slime_pixel`, `predator_plant_pixel` (PNG frames), static monsters, xmas candy zombie (spritesheets).
- **Heroes:** only the three Forest Rangers (+ legacy Old Wanderer). The user doesn't plan new heroes.
- **Environment (`environment_assets.zip`):** `environment` 1-4 (battleground layers), `environment2` 1-4 (sky/mountain backdrops), `swamp environment` (cartoon props; ground tiles are top-down, NOT used), `bg` trees/bushes/rocks/clouds (pixel art: try to depixelate with scale2x/Lanczos/light blur/re-threshold alpha, else use as is), `some cool object/rocky`. The user plans per-arc art in `assets/scene/arcN/`.
- **FX:** pixelfx (248 effects, only `fire/campfire` used) and the cartoon FX pack `cartoon_fx_assets.zip` (507 frames: explosions, fire/water spells, slashes, smoke + Icons; the intended hero attack/skill FX). **Never ship frames raw:** pack each effect into one downscaled sheet (frames ~200-256 px, a few columns) like `tools/fx_sheet.py` and register it in `FX`. Sort frame names numerically.
- **`random_icon.zip`** (icons in `icon/<Category>/<n>/256px/`, variants 1st/2nd/Outline/Black/White, **file names contain spaces**, rename on copy, downscale to ~96-128 px): Food, Nature, Item (Backpack, Chest, Gift, Potion, Skull...), Main, Currency, Player, UI (Question, Chat, Exclamation...). `cozy_ui_pack/` (buttons, cards, containers, inventory slots). `kenney.zip` (generic items, UI packs, foliage, backgrounds, platformer pack = Old Wanderer; no SFX).
- Only used assets get copied into the project, in folders (`assets/items/`, `assets/ui/`, ...).

---

## 6. Testing, tools and working efficiently

- **Read only what you need.** JS files have very long lines: use `grep -n symbol file` and `sed -n a,bp file | cut -c1-300`; don't `cat` whole files or re-read a file you just edited (syntax-check instead: `node -e "new Function(require('fs').readFileSync('js/scene.js','utf8'))"`).
- **Edit in batches:** several edits in ONE python script with an `assert text.count(old) == 1` replace helper, then syntax-check.
- **Check assumptions cheaply before building on them** (see the packer TRAP in 4.2). Diff generated output against the previous build before shipping.
- **Screenshots are expensive:** crop, downscale, put several frames in ONE contact sheet; view only what you must judge. At 360×812: fights (run mode) y 110-360; camp (rest mode) y 330-560; fighters get cropped at the feet in short clips (use a taller clip on a longer fight).
- **Tests:** Python Playwright with bundled Chromium (`p.chromium.launch()`), 360×812. Start the server in the SAME shell command (it dies between calls): `cd <project> && (python3 -m http.server 8123 >/tmp/srv.log 2>&1 &) ; sleep 1; timeout 120 python3 tools/test_xxx.py`. Scripts: `test_game.py` (UI), `test_defense.py`, `test_encounters.py` (forces every role/place), `test_ally.py` (fights with/without the ally for all 3 heroes, who gets hurt, weak ally goes down, no ally left on screen; `--shots` writes /tmp/ally_sheet.png). Run the changed feature's test plus ONE regression.
- **Harness traps:** `page.evaluate` WAITS for a returned Promise, so wrap async calls in `(()=>{ ...; })()`. Never `pkill -f "http.server ..."` (kills your own shell). Always use timeouts. Top-level `const`s (`Scene`, `S`, `run`, `ENEMIES`, `DBG`) are reachable from `page.evaluate`; hooks: `npcMeet(role)`, `restShow({vis,fl,col})`, `Scene._camp`, `Scene._camp_t`, `Scene._allies`, `Scene.setGround(.62)`, `Scene.setWalking(false)`. On `file://` the canvas is tainted: pass `--allow-file-access-from-files` for `getImageData`. Live-fight checks: wrap `Scene.float` and set `run.plan.forEach(n=>n.real='fight')`.
- **Balance:** `node tools/balance_sim.js [N]` uses the REAL data.js/cards.js with a copy of the combat formulas (no animation). **When you change combat formulas in adventure.js, mirror them in the sim.**
- **Exact file lists:** hash the new tree against the previous build's tree; present with `present_files`; add a new-files-only zip when many art files are new.
- **If something doesn't appear, check for a missing/404 file first** (network tab) before hunting a logic bug.
- **Keep replies short.** Don't re-explain decisions already in this file; don't ask questions it already answers.

---

## 7. Roadmap (each step waits for the user's GO)

The user wants **quick steps** (1-2 features). The old single "3.10b Valkyrie story" was split into three after a design talk; the decisions below override anything older.

### 3.10b — boss abilities + Valkyrie retune: DONE
Built as described in 4.4 (Boss abilities) and 4.8 (numbers). Targets met: mid builds solo ~75-100% losing most HP (Warden the exception, as the tank), with her ~98-100%, base builds can't win solo. Tests: `tools/test_ally.py` also checks that a boss fight shows 'Winds up...' and 'Enraged!' and a normal fight shows neither; `test_game.py` and `test_defense.py` pass. Not played on a phone. Cosmetic: no special wind-up animation (a float + log line only).

### 3.10c — minions: DONE
Built as described in 4.1 (scene), 4.4 (Minions) and 4.8 (numbers). Boss ranking for later arcs (add data only, when each arc is built): Arc 2 Ogre Chief = heavy blow + enrage + two minion calls (maybe a tougher minion `key`); Arc 3 Stone Colossus = all of that plus a shield phase or magic damage (`dtype`). Tests: `tools/test_ally.py` now runs a boss fight with and without the Valkyrie and checks 'Backup!' / 'Winds up...' / 'Enraged!' fire, and that no minion is left on screen; `test_game.py`, `test_defense.py`, `test_encounters.py` pass. A screenshot contact sheet showed the goblin standing behind the boss with its own HP bar. Not played on a phone. Cosmetic: no special spawn effect (it fades in), and the ally runs toward the boss when she hits a minion standing behind it.

### 3.10d — the Valkyrie story (Arc 1)
**Arc 1 becomes a real story (text only, no new systems):** the Boar King's raiders terrorize the farms along Meadow Road (Day 1 intro line); the existing 'a great shadow' boss hint points at him; the Arc 1 clear message says the town is safe at last.

**Meeting her** (once per Arc 1 run, rolled in `newRun` as `run.story = {id:'valkyrie', day, done}` on a random day BEFORE the boss day; one random '?' node becomes her; old saves get no story). Remove `valkyrie1` from the random `NPCS` list so she stays special. She lies wounded on the ground (last frame of her Dying animation, held). Her lines only explain the scene: she came to hunt the Boar King and his raiders ambushed her. **The buttons must NOT hint at the outcome** (plain actions; the player must not know she will help at the boss). **Every help option must cost something real:**
- **Share a fruit** (one fruit from the backpack).
- **Let her draw your strength:** your CURRENT HP drains (a share of current HP, about 15%, **so it can never kill you**) and transfers to her; she visibly stands taller.
- **Walk on** (nothing happens).
- **Decided by the user: exactly these three buttons** (fruit, drain, walk on); no scrap option. The fruit button doesn't show if the bag has no food.
- Help (either of the first two) → `run.flags.valk = 'helped'`; she thanks you (no promise, no boss hint) and **runs away** (add a run option to `Scene.walkOut`). 1-2 days later a text-only teaser, a feather on the road (`run.cb`). Walk on → `'ignored'`.

**At the boss:** if `valk === 'helped'` she runs in before the fight (`fight(makeBoss(), false, ['valkyrie'])`) and fights beside you. Add a `keep` option to the `fight` wrapper so she stays on screen for the cutscene. **No skill pick and no reward** (the run resets after the boss anyway; her help IS the gift).

**After the boss dies (short cutscene, she walks in and talks, no choices, no reward):**
| What happened | What you see |
|---|---|
| She is standing at the end | She says she couldn't have beaten the Boar King without you and thanks you; closing line suggests she's on your side, e.g. "I won't forget this. If our roads cross again, I'll be glad of it." |
| She was knocked out | She's sorry she was too weak, but you two killed it together and it would never have fallen without you; e.g. "Next time I'll stand beside you properly. Until then, thank you." |
| You ignored her | You are alone. A single feather on a fence post. Nothing is said about her. |
| You lose the fight | The run ends and the story resets, like everything else. |
She is only ever knocked out, never killed (defeats cost only a little).

**Saved result:** store a one-word result (`friend` / `knocked` / `ignored`) in the MAIN save (`S`, not `run`, so it survives the run reset). **No return in Arcs 2/3 is planned**; the record just keeps the option open. Don't build a return unless the user asks.
- Her lines go in `LINES.valk` (same pools as 3.9 roles, `ln()`). Add debug entries (meet the Valkyrie, set the flag; 'Jump to boss' exists) and `tools/test_story.py`.

### 3.11 — arcs 2 and 3
- **SUPERSEDED** by 'Arcs 2 and 3: plan agreed in discussion' at the end of this file (Shaman King / Devil Leader / four-directional bosses are dropped). The bullets below are the old suggestion, kept only for the technical notes.
- New names, art, creature pools, bosses (with the 3.10b/c abilities). Suggested: **Arc 2 swamp** (swamp props, willow-style trees, night/misty sky; zombie villagers, skeleton warriors/crusaders, bloody alchemist, wraiths, pixel slimes/plants; boss Shaman King), **Arc 3 wasteland/ruins** (`environment/game_background_1` or `_3`, desert/canyon rocks, dead trees; reapers, fallen angels, golem v2, minotaurs; boss Devil Leader). Names to decide with the user.
- Magic enemies arrive: wraiths/shamans/fallen angels with `dtype:'mag'`; the user wants creatures with different Physical/Magical DEF bases. Enemy-side counters (pierce, armor shred, poison, unavoidable hits) were discussed but not decided.
- Needs loopable road/ground per scene and `scene.js` support for layered backdrops; each arc folder uses the Arc 1 file names (see `assets/scene/arc2/README.txt`).
- Targeting follow-ups: Iron Resolve could also feed allies; the Archer's glass-cannon fragility could come from targeting (his threat equals the Scout's now).

### Later
- **Step 4:** skills, cards (real ones), FX, arc skills (incl. **Meadow Companion** = a summon ally, slot 1), Skills tab, Boss Challenge. Hero skills are mostly magical.
- **Step 5:** equipment, inventory, storage, sell (extends the backpack; scrap gets a use).
- **Step 6:** shop, polish, audio.

## 8. Known small issues (low priority, don't chase unless asked)
- Arc recolouring is a placeholder; internal names still say `junk`.
- Walk animation speed isn't matched to scroll speed (feet slide a little); the user said it doesn't matter.
- The Boar King's death is a front-view animation (accepted).
- Not tested on a phone yet (3.10a ran in a headless browser only).


## 3.10c tune (user request, after delivery)
- Minions: HP 25% / ATK 50% of the boss; 2nd call is an Ogre (`units` in data). Hero AND ally hit a living minion first (decoy).
- Valkyrie now `of:'enemy'`: HP / ATK / DEF / MDEF = 50% of the enemy she fights beside (team entries carry `df`/`mdf`), not of the hero. Summons stay hero-based.
- Sim (600 runs, no cards), arc 1 boss solo -> with her: Archer mid 0% -> 54%, Scout mid 35% -> 81%, Warden mid 21% -> 100%; max builds 100% either way; base builds 0%. SOLO MID IS NOW MUCH HARDER than before (was 78/85/100%), so the old table in 4.8 is outdated. Retune after playing (boss 260/13 and minion shares are the knobs; `TUNE` env in balance_sim).
- Tests: `test_ally.py` passes, no errors, no minions left on screen.

## 3.10c tune 2 (user request)
- Minions have NO DEF/MDEF (def 0), no combo. ATK = 50% of the boss's BASE ATK (`mn.atk`). HP is per unit: goblin 20% of boss base HP; ogre 30% (`units[i].hp`). Units flagged `ally:true` (the ogre) only come when you fight WITH an ally; solo you get just the goblin at 66% and nothing at 33%.
- `e.base` = {maxhp, atk, def, mdef} captured at the fight start (before Enrage). Minions and the Valkyrie scale from it, so Enrage never makes them stronger.
- Valkyrie `of:'enemy'`: HP .5 / ATK .75 / DEF .5 / MDEF .5 of the boss BASE stats. (100% ATK also tested, see below.)
- Sim (800 runs, no cards), arc 1 boss mid build solo -> with her at 75% ATK: Archer 31% -> 57%, Scout 72% -> 92%, Warden 100% -> 100%. At 100% ATK: Archer 71%, Scout 95%. At 50% ATK: Archer 39%. Max builds win always; base builds can't win. Knob: `TUNE='{"val":{"atk":1}}' node tools/balance_sim.js 800`.
- Not done (user did not answer): spill-over of extra damage from a minion kill to the boss (would help the Archer).

## Step 3.10d-1 — meeting the Valkyrie: DONE (the rest of 3.10d is 3.10d-2)
- **Roll:** `newRun()` sets `run.story = {id:'valkyrie', day, done:false}` in Arc 1 only (`S.arc === 0`), `day` random in 1..arcDays-1. `planDay()` ends with `valkPlan()` (js/encounters.js): on the story day one node (preferably a 'place' / 'nothing' / 'npc' node) becomes `real:'valk'`; `resolve()` sends it to `npcMeet('valk')` -> `valkMeet()`. Old saves have no `run.story`, so nothing happens. `valkyrie1` was removed from the random `NPCS` list.
- **Scene:** `showEnemy({..., lie:true})` holds the LAST frame of her 'die' animation (she lies on the ground, no HP bar); `Scene.rise()` gets her up; `Scene.walkOut(true)` makes her RUN off (fast); test hook `Scene._enemy()`.
- **Buttons (exactly three, plain wording, costs shown):** `Share a fruit (<least filling fruit>)` (hidden when the bag is empty), `Let her draw your strength (-N HP)` (N = floor(15% of CURRENT HP), so it can never kill you; disabled with 'you are too weak' when N < 1), `Walk on` (grey, free). Either help button -> `run.flags.valk = 'helped'`, `story.done = true`, she rises, thanks you (no promise, no boss hint), runs off, and `addCb('valkTeaser', null, 1, 2)` (day clamped to the arc's last day). Walk on -> `'ignored'`, nothing else, she is left lying by the road. A closed talk panel counts as Walk on.
- **Teaser:** callback role `valkTeaser` (in `CB_ROLES`): when due, an npc node just logs a feather line (`LINES.valk.feather`), no creature, no choices (handled at the top of `npcMeet`).
- **Text:** `LINES.valk` = meet / say / ask / thanks / leave / feather.
- **Debug:** 'Meet / place…' lists `valk` and `valkTeaser`; new 'Valkyrie flag: cycle' (unset -> helped -> ignored) sets `run.flags.valk` for testing 3.10d-2.
- **Tests:** `tools/test_story.py` (story roll, one node on the story day only, no story in Arc 2 / old saves, fruit / drain / walk on, low-HP drain disabled, teaser, no page errors). Screenshot checked: she lies curled next to the hero with the three buttons. Not played on a phone.
- **Not in 3.10d-1 (do in 3.10d-2):** boss entrance with her (`fight(makeBoss(), false, ['valkyrie'])` + a `keep` option), the ending cutscene (friend / knocked / ignored), the saved one-word result in the main save `S`, the Day 1 raiders intro line, the boss hint wording, the Arc 1 clear message. Her knocked-out state at the boss only exists in the fight code already.

## Step 3.10d-2 — the Boar King intro cutscene: DONE
Design (from the user): the Boar King stands in the road mid-boast, raiders running about behind him; you arrive and he does not know you. Ignored version: he underestimates you, sometimes brags about the winged woman, sometimes not. Helped version: you start to speak and are cut off by a fast bolt, dust, the Valkyrie is revealed, he recognises her, a few lines, the fight begins.
- **Hook:** `fight()` calls `bossIntro(e, team)` (js/encounters.js) for the Arc 1 boss (`e.boss && !planted && S.arc === 0 && !window.NO_INTRO`), then runs `fightCore(e, true, team)` (planted path = `turnHostile` + intro log). `resolve()` passes `['valkyrie']` when `run.flags.valk === 'helped'` (debug ally also counts). Team members that arrived in the cutscene have `a.here = true` so `fight()` does not add them again.
- **Beats:** boss far off (`showEnemy({far:1750, npc:true})`), `Scene.raiders(3,'goblin')`, black bars, camera runs to a STANDOFF (`Scene.approach(986)`), boast bubble, notice line, then ignored: hero reply -> mention (40%) or generic -> call; helped: hero cut-off line -> `addAlly({arrive:true, bolt:true})` -> recognise -> her reply (bubble on `'ally'+slot`) -> `callTwo`. Then raiders run off, bars out, camera steps in to the fighting distance.
- **Scene additions (js/scene.js):** `approach(stopUnits)`, `showEnemy.far`, `bars(on)`, `raiders(n,fx)` / `raidersLeave()` (drawn behind the boss), `endIntro(snap)`, bolt ally arrival (`bolt`: streak overlay, hidden until she lands, then shake + hit-stop + white flash + dust puffs + fade-in), `overlay()` draws streak / dust / flash / bars. Test hook `Scene._allies()`.
- **Skip:** `#skipBtn` (index.html, shown while `body.cut`). A tap jumps to the fight (`Scene.endIntro(true)`); if she had not arrived yet she then runs in the normal way.
- **Waits:** the cutscene uses REAL-TIME waits (`rw` in bossIntro): not scaled by game speed (speech bubbles last real time) but pausing still pauses them. Do not switch them back to `wait()` (bubbles overlap at 2x). Remember `Scene.setWalking(false)` after each approach or the camera keeps scrolling and the boss walks off screen.
- **Text:** `LINES.boar` (boast / notice / heroReply / mention / generic / call / heroCut / recognize / valk / callTwo, 2-3 variants each, no repeats in a row). The 33% ogre call has a shout, `units[1].shout` ('Bring out the big one!').
- **Tests:** `tools/test_intro.py` (helped, ignored, Skip; screenshots /tmp/intro_*.png), `NO_INTRO` flag set in `test_ally.py`. Not played on a phone; the optional slow zoom was NOT built.
- **Left for 3.10d-3:** ending cutscene (friend / knocked out / ignored), the one-word saved result in `S`, Day 1 raiders intro line, boss hint wording, Arc 1 clear message.

## Fix pass after 3.10d-2 (user's bug list)
1. **Equip tab broken:** `.slot` was defined twice; the backpack's later rule (`position:relative`, aspect-ratio, slot.png) overrode the hero's absolutely placed equip slots. The backpack rules are now scoped to `#bagGrid .slot`. Do not use a bare `.slot` selector for new UI.
2. **A creature you just talked to vanished when the next encounter started:** `Scene.showEnemy` now moves a living NPC into `gone` (kept planted in the world, drawn, idle animation, removed when it scrolls off the left). `clearEnemy()` empties `gone`. A lying Valkyrie (ignored) stays lying and scrolls away too.
3. **Hunger ran out right after an encounter:** the NPC sprite stayed stuck in rest mode. `rest()` now calls `Scene.dismissNpc()` (the creature walks off to the right and is removed). The encounter itself was never skipped: the node is finished before the auto-rest starts; the next CONTINUE starts the NEXT node.
4. **Adventure HUD defense:** two numbers now: blue shield = DEF (`sDef`), purple shield = MDEF (`sMdef`), always both.
5. **Equal DEF upgrade numbers:** a design question, not changed. Damage taken = raw x (1 - DEF/(DEF+60)). Each Physical/Magical DEF level is +0.6 flat for every hero, so the same level is a bigger RELATIVE gain for low-base heroes (Archer) and a smaller one for the Warden (base 8 + ATK bonus). Options if it should feel fairer: per-hero DEF per level, or % of base.
6. **Full stat sheet:** `statSheet(heroBase(h))` lists 13 stats incl. empty ones (HP, ATK, DEF, MDEF, Crit, Crit dmg, Pierce, Dodge, Block, Combo, Opening, Last Stand, 2nd Wind) on the Equip tab (`#stats`) and on top of the Upgrade tab (`#upStats`). Class `.statsheet`, empty ones dimmed (`.z`).
7. **Second Wind** already triggers on hits you TAKE (heals 40% of the raw hit, `enemyAttack`). **Iron Resolve** gives +ATK per hit taken only, NOT DEF (the Blade Warden's hybrid DEF comes from his ATK upgrades, `atkDef`). Not changed; ask the user if Iron Resolve should also give DEF.
8. **Minions faced right:** creature rigs are all `mir:true` and `Rig.draw` already mirrors them (flip false = faces left, true = faces right). The extra `mir ? !flip : flip` swap in the minion (and raider) draw code made them face right. Minions and raiders now pass `flip` directly. Allies still use the swap on purpose (they face right, like the hero).
9. Seer's closed eyes: it is the asset, nothing to do.
10. **Animation loops popped after the blink:** idle and blink are the same length, but idle was played at phase `t` while the blink cycle used `t + seed`. `idlePick` now uses `t + seed` for both, so the loop joins seamlessly (assuming the blink starts and ends on the idle pose).
- **Tests:** `tools/test_fixes.py` (leftover NPC, dismiss, two DEF numbers, stat sheets); the others still pass.

## DEF upgrade switched to % of base (user request, no balance sim run)
- `UP_CORE.def = { per:.08, max:25, hybrid:true }`: each level is +8% of the hero's own base DEF (Physical and Magical separately), 25 levels = x3. In `stats()`: `p.def *= 1 + per*u; p.mdef *= 1 + per*m` (then the Warden's `atkDef` is added flat as before). `defRows` shows '+N% (total X)'.
- Base DEF retuned so the MAX totals stay near the old flat +15 ((old base + 15) / 3): Archer 2/3 -> 5.7/6, Scout 3/3 -> 6/6, Warden 8/8 -> 7.7/7.7. Side effect: starting DEF is higher for the Archer / Scout (about 9% vs 3% damage reduction at level 0), a tiny bit lower for the Warden. NOT validated with `balance_sim.js` (it uses the same formulas, so a run will work whenever wanted); early-game fights and the Arc 1 boss numbers above were measured with the OLD DEF values.
- `tools/test_defense.py` updated to the new numbers.

## Iron Resolve revamp + stat sheet fix (user request)
- **Iron Resolve (Blade Warden):** a hit taken (blocked too) now gives stacking HYBRID DEF for the fight (`resolve.def` = .5 + .1 x rank per stack, up to 5 + rank/2 stacks) instead of ATK. New passive: every DEF point above 8 (the HIGHER of Physical / Magical, including this fight's stacks) gives +10% ATK (`resolve.k = .1`), CAPPED at the old full-stack bonus (`resolve.cap` = (.05 + .01 x rank) x stacks: 30% at rank 1 ... 70% at rank 5). So with huge DEF you simply sit at the cap. At base DEF (7.7) the stacks alone reach about the old bonus (rank 5, 7 hits: +67% vs +70%); a well-upgraded Warden (DEF above 15) starts every fight at the cap. Code: `resolveAtk(p, st)` (adventure.js, used by `heroAttack`), the DEF bonus `rd` in `enemyAttack`; mirrored in `tools/balance_sim.js`. `data.js` `UP_ABILITY.ironResolve` holds the numbers + description. The `atkDef` (.2 DEF per ATK level) and the base stats were NOT touched, as the user decided.
- **Stat sheet:** `statSheet(b, h)` = 8 stats every hero has, even when 0 (HP, ATK, DEF, MDEF, Crit, Crit dmg, Pierce, Dodge) + only the hero's OWN specials from his `sp` list (Opening / Combo / Block / Last Stand / 2nd Wind). Abilities (Eagle Eye, Shadow Step, Iron Resolve) are not stats and are not listed.
- **Test:** `tools/test_fixes.py` (Iron Resolve numbers, stat sheet per hero).

## New hero idea: DROPPED by the user (candidates were boring). The creature_sheets_rigable.zip (tiny/<Name>-Tiny-Style-2D-Character-Sprites(2).webp: 3 colour variants + vector parts, 1440x960) stays available if he wants a hero later.

## (old note) candidates from creature_sheets_rigable.zip
Each `tiny/<Name>-Tiny-Style-2D-Character-Sprites(2).webp` is 1440x960 and holds 3 colour variants of one character plus separate vector body parts and the weapon, so it can be rigged like the current heroes (same Tiny Style pack). Shortlist (by existing `HERO_BASE` hooks, so little new code): Gold Miner (`coinMul`, `junkChance`), Vampire (`steal`, `killHeal`), Barbarian / Viking (`berserk`), Wizard / Druid (`atype:'magic'` plus a projectile, or a sustain kit), Dwarf / Ent (`thorns`).

## Design decisions to build (user, not built yet)
### Stats
- **What counts as a BASIC stat (shown for every hero, even at 0):** simple stats that are common in other games and have no odd name or mechanic. Basic list: HP, ATK, DEF, MDEF, Crit, Crit dmg, Pierce, Dodge (avoids a hit completely, capped 55%), **Block** (chance to halve a hit, `p.block`, `dmg *= .5`: a softer dodge; Warden-only for now but still basic), **Combo** (chance to hit again; 3 cards grant it to anyone), **Lifesteal** (new row for `p.steal`). Hero-specific (shown only on the hero that has them): oddly named / mechanic-specific stats such as Opening, Last Stand, 2nd Wind. Future stats are added by the hero / mechanic that needs them, not forced on everyone.
- **Implementation idea:** one stat registry in data.js (key, label, format, basic yes/no, one-line description); a stat shows if it is basic or the hero's base / upgrades define it. **Tapping a stat should show its description (NOT in the game yet; add it with the registry).**
- **Lifesteal is strong:** today Leech = 5% of damage dealt per stack (max 3 = 15%) and the Vampire mythic = +20% (-20% max HP), so up to 35%. User wants lifesteal-related effects LOW for now (suggested: cap the total around 10%, Leech 3% per stack, rework Vampire). `killHeal` (Victory Snack) is separate.
- **Not now:** Threat as a visible stat (no team fights yet), speed (too complex for a cozy game). Teams are planned; enemies that summon MORE THAN ONE creature (it existed before and was removed, reason not recorded) are wanted again. Minions already allow two on screen (3.10c).
### Cards rework: SUPERSEDED
The old card-plan notes (rounds 1-4) were merged and corrected in **'Card system spec (agreed)'** at the end of this file. Facts worth keeping from them:
- Damage types already exist as a mechanism (`p.atype` on heroes, all 'phys' today; `dtype` on enemies defaults to 'phys'; `reduceT` picks DEF or MDEF). No hero or enemy uses magic yet (`dtype:'mag'` appears nowhere in data.js), so skills and the planned magic enemies are the first users.
- Each arc clear resets the run (`arcCleared`: `run = S.run = null; S.arc++`), so level, XP and cards are per-arc. Bosses give no EXP and no pick (done in 3.10d-3; coins stay).
- Skill trigger rules (user's idea, adopted): each skill declares its own trigger; a small fixed set of trigger kinds; cooldowns count rounds and show as a small counter on the skill icon; a cast caused by a trigger does NOT count as a cast for other triggers (no chain loops); decide whether combo hits count as attacks; keep skill animations short and queued so fights stay readable on a phone; skills deal magic damage by default so MDEF matters.

## Step 3.10d-3 — the ending after the Boar King: DONE (3.10d is complete)
- **Flow:** `resolve()` boss branch calls `fight(makeBoss(), false, allies, {keep, out})` then `bossEnding(out)` (js/encounters.js) for Arc 1 (not with `NO_INTRO`). `keep` leaves a surviving team on screen (the cutscene removes it); `out.valk` = `'friend'` (she stood) or `'knocked'` (she was down). Without her in the team: `run.flags.valk === 'ignored'` gives the feather ending; never met her = no ending at all.
- **Saved result:** `S.valk = 'friend' | 'knocked' | 'ignored'` in the MAIN save (survives the run reset; no return planned). Set at the START of the ending so Skip still counts.
- **Cutscene:** same look as the intro (body.cut hides all UI, black bars, ground .74, real-time waits, Skip). friend: `LINES.valkEnd.friendA/B`; knocked: she rises (`Scene.allyUp(0)`) then `knockedA/B/C`; she runs off (`removeAllies()`). ignored: `Scene.feather(dx)` drifts a code-drawn feather onto a fence post, caption `#capt` (new DOM element, `caption(text)`), nothing said about her.
- **Boss EXP removed:** bosses give no EXP and no skill pick (`if (!e.boss) await gainXp`); coins stay. The win log no longer shows EXP for bosses.
- **Text:** Day 1 of Arc 1 logs `STAGES[0].story` (raiders burning the farms along Meadow Road); `FORTUNE.boss0` / `HINTS.boss0` (Arc 1 only) name the Boar King; the Arc 1 clear message (`arcCleared`, when `S.arc === 1` after the increment) says the farms are safe at last.
- **Tests:** `tools/test_ending.py` (friend, knocked, ignored, never met, Skip, no boss EXP, texts); `test_intro.py` still passes. Not played on a phone.


## Arcs 2 and 3: plan agreed in discussion (NOTHING BUILT; the user decides everything, they are the only tester)
Items marked (DRAFT) were proposed by Claude and not explicitly approved; (OPEN) = undecided.

### Principles
- **Arc 1 stays as built** (Boar King, 4-view boss, Valkyrie). **No four-directional bosses in future arcs** (Shaman King and Devil Leader dropped): bosses are chibi/tiny rigs scaled up.
- **Tone: Adventure Time.** Early arcs are standalone weird episodes; odd things happen and you fix them because you are the hero. Deadpan, short (10-14 words), never mean, jokes live in text (`LINES`, intros, places), not in mechanics. **The Lich is the one thing that is never funny.** Connecting the dots into a bigger story is for FUTURE us: do NOT build `S.dots` or any reveal; avoid hard-to-undo lore.
- **The Valkyrie does not return** in later arcs. Normal citizens/villagers: a few in Arc 1, rarer later so they feel special.
- **Dialogue may be mature, darker and longer** than speech bubbles; cutscene text is not limited. The user pasted famous cartoon-villain lines only as inspiration: write ORIGINAL lines in that cold, short-command cadence, never copy wording or reference the show.

### Arc 2: Gloomwater Marsh (working name; swamp, undead and magic)
- **Pool (DRAFT, Arc 2 absolute numbers, day scaling on top; tier scaling only after the loop; format HP/ATK/DEF-MDEF):** Zombie Villager 80/11/4-4, Ghoul 70/14/3-3 combo .3, Skeleton Warrior 95/13/10-3, Skeleton Crusader 120/14/16-6, Mummy 130/12/8-12, Wraith (mag) 85/16/20-4, Necromancer of Shadow (mag) 75/18/5-14, Bloody Alchemist (hyb) 90/15/6-6. Magic enemies use `dtype:'mag'` and split Physical/Magical DEF on purpose. Optional later: wasp, mosquito, larva (fliers need a scene height offset). Deadpan intro lines (examples): zombie "looking for his keys", skeleton "his jaw falls off, he puts it back on", mummy "a long way", wraith "moaning mostly about the weather", necromancer "I am in the middle of raising someone".
- **Texts (DRAFT):** Day 1 `STAGES[1].story` "A cold fog hangs over the marsh road. Something old is waking the dead. The frogs are being weird about it."; boss hint/fortune like "a silence, and a crown in the dark."; footprints "The frogs have stopped croaking. Everything has."; an NPC hint "Don't go to the end of the marsh. The frogs don't."
- **Running gag (DRAFT):** a frog that stares at you in marsh places and does nothing; gone on boss day.
- **Weird events (DRAFT, existing roles only):** Drowned Farmer (Villager rig, hungry: "Have you seen my cow?"), Old Hero (storyteller, a bear tale, no lore), lost Fairy (lost/gambler), Sleeping Mummy (sleeper: "Is it Tuesday?"), blob merchant (static blob, merchant; needs a code-made bounce), optional Mimic ambush. Swamp re-skins of places: crossroads, abandoned camp (a boat), well (a staring frog), weather (fog).
- **Art:** `assets/scene/arc2/` uses the Arc 1 file names (`path.jpg, ground_strip.png, bottom_ground.png, trees.png, house_a/b.png, fences.png, sign.png, grass.png, crates.png, barrels.png`; missing files fall back to Arc 1 tinted by `theme`). No loopable road exists in the environment pack: tint the Arc 1 road. Backdrop: `environment2` #3 (night forest). Props from `swamp environment`: houses/stump houses -> house_a/b, skull sign -> sign, reeds/lily pads -> grass, trees/planks -> trees/fences, rocks/lantern -> crates/barrels. Arc 3 idea (OPEN): bone ruins (`rocky` objects, `environment` #1 or #3), minotaur/reaper/fallen angels/bats/lizards; boss not decided (giant Minotaur, Skeleton King, Demon of Darkness, Medusa, Forest Guardian all possible).

### The Lich (Arc 2 boss): AGREED shape
He is the embodiment of death who wants everything dead; a scholar of endings; calm, unhurried, never loud, amused by the hero (he is PLAYING with the hero; this is deliberate, it leaves an unanswered question; never confirm that he let the hero win). He fights ALONE: no minions, no allies (he trusts nobody). The old ideas Rise Again, Heavy Blow/Enrage for him, minions and the staged loss are DROPPED.
1. **Entrance cutscene:** the background turns dark, ALL UI disappears, the hero is frozen, only the Lich is on screen (wide shot). He says "Fall." The hero drops and cannot move. A little talk. Then a NORMAL fight begins.
2. **Phase 1:** looks completely normal (he takes and deals damage).
3. **Below 80% HP:** he hits harder, damage is HP-BASED (a percentage of the hero's current HP, so it cannot kill by itself) and dodging does not work (OPEN: dodge still shows as 'Dodge!' but the damage lands, vs fully unavoidable). Scout/Warden notice they cannot dodge.
4. **"Cease" (some time later):** the fight PAUSES, UI disappears, background black again, only the hero and the Lich, but this time the camera ZOOMS into the Lich while he does/says something (content OPEN: a speech; draft idea: he asks the hero a question the hero cannot answer). The hero falls and cannot move; then the fight resumes. (New code: a camera zoom in `scene.js`.)
5. **Green fog:** a light green fog builds on the battlefield: his ability, it drains the hero's life (DRAFT numbers: about 1% of max HP per round rising to about 4%, until he dies; tune with the sim).
6. **The Lich CAN be defeated** (this replaced the staged loss). On defeat he disappears. The marsh is silent, nobody celebrates, a shiver; then a VOICE in the hero's mind questions it (user's wording: "you thought you killed me?", can be longer; draft idea: ask instead of declare, so the game never says whether he is dead or whether he let the hero win). Then the hero wakes up in Arc 3.
7. **After the wake-up the game continues NORMALLY:** it congratulates the player for beating the boss and offers the arc skill pick, but Arc 2 has only ONE arc skill (Arc 1 has three). The kill is never confirmed in text; the voice is a hook for future us. Suggested saved flag (DRAFT): `S.lich = 'beaten'` in the main save like `S.valk`.
- **Rig:** the user is REMAKING the Lich, Mummy and Ghoul (in progress; the latest upload still has them identical to the old ones). Do NOT pack the old versions. Stand-in for the Lich until the new rig is in: the stock Reaper Man (about 1.3 scale). Draft stats (OPEN, tune with sim): HP 620, ATK 19, DEF 8, MDEF 16, dtype mag, no minions. Draft cold lines (not approved): "Cease." / "Life is a loan. I only collect." / "I would like to watch you fall twice." / voice: "Did you think a thing like you could end a thing like me?"
- Arc 2 cannot be revisited (no Boss Challenge for it; whether the loop skips Arc 2 or brings the Lich back as a rematch is OPEN).

### Boss Challenge (Step 4, user's description) and its lore
- A menu where you pick an arc; it sends you STRAIGHT to that arc's boss; if you win you pick one of the arc skills you do not have yet. The first clear gives one arc skill, each challenge win gives one more of the remaining skills, until all. Arc 1 has THREE arc skills (Meadow Companion + two more); Arc 2 has ONE and cannot be revisited. (Difficulty of the challenge boss: not specified; Claude assumed normal.)
- **Lore (user's idea):** the challenge works through a device (magic) that for some reason cannot take you back to Arc 2. The device comes from a FIXED event in Arc 3. Claude's suggestion (OPEN): the **Echo Bell**, a cracked bell found in Arc 3 that rings an arc's echo; its note for Arc 2 comes out flat and dead (a clue about the Lich). Alternative: a map of walked roads whose Arc 2 line is blank. The challenge unlocks after that Arc 3 event.
- OPEN: whether challenges skip or replay the intro/ending cutscenes (Boar King intro, Valkyrie, ending); whether the Valkyrie joins; a defeat in a challenge costs nothing (suggested).

### Creature pool and rigs (read by names; sorted)
- **Stock (rigged):** chibi Goblin, Ogre, Orc, Valkyrie, Bloody Alchemist, Dark Oracle, Fallen Angels, Forest Ranger, Golem v2, Minotaur, Necromancer of Shadow, Reaper Man, Seer, Skeleton Crusader, Skeleton Warrior, Zombie Villager; tiny Golem, Minotaur, Satyr, Wraith (anims Idle, Taunt, Moving Forward, Attack, Casting Spells, Hurt, Dying: needs a walk override in the packer); four-directional Boar King, Devil Leader, Shaman King; Monster 1-10 (fliers 1-5 have no walk/hurt); 40 static blob monsters (single images, would need a code-made bounce); pixel slime/plant; xmas candy zombie.
- **User's experiment rigs (`experiment_rig_creatures*.zip`, standard chibi anim set):** Fairy (tiny, 3 variants), Citizens (3), Women (3, NEW in the latest upload), Villagers (3), Old Hero (3), Blood Demon (3, NEW), Mummy, Lich, Ghoul (1 variant each, being remade).
- **`rigable_by_theme.zip`:** the 119 unrigged sets (82 chibi + 32 tiny + done/pending) sorted into 12 theme folders with INDEX.md; two pictures per character (final look with 3 variants + parts sheet). Chibi is the main game style, so rig chibi first; about 8-10 sheets are enough for Arcs 2 and 3. The user remembers a 'merchant' rig but no file named merchant exists in any zip sent so far.

### Build order (each step waits for the user's GO)
1. **3.11a** pack the stock rigs (Zombie Villager, Skeleton Warrior, Skeleton Crusader, Necromancer, Wraith with the walk override, Bloody Alchemist as an enemy) + the Reaper Man as the Lich stand-in.
2. **3.11b** stage data, enemy table, texts/hints.
3. **3.11c** Lich fight mechanics (HP-based undodgeable damage below 80%, Cease pause, green fog).
4. **3.11d** Lich cutscenes (entrance, Cease zoom, ending voice) + camera zoom + wake-up + the one arc skill pick.
5. **3.11e** swamp art/scene theme. 6. **3.11f** events, places, frog gag.
7. **3.11g** swap in the user's new Lich/Mummy/Ghoul, put them in the pool, balance tune with the sim, tests (`test_lich.py`).
- Arc skill content, the Echo Bell and the Boss Challenge are Step 4 / Arc 3, not part of 3.11.


## Step 4a-1 — card balance base: DONE (user decided: cards before Arc 2; Arc 2/3 wait)
**What the user said (honor it):** Unique cards = "can be anything": conditional / scaling / rule-bending, affect stats, skills, hero abilities, anything; think Slay the Spire relics / Balatro jokers / Vampire Survivors. There is NO ally mechanic yet except the Valkyrie (Arc 1), and the player is alone, so **no card may depend on an ally or on several enemies** (one enemy per fight; minions only at bosses). Companion cards (a summon) are allowed as a card that GIVES you an ally. Old cards may be cut or retuned (they are not sacred). Hero-only cards must be big (they were 'underwhelming'). FX: **use pixelfx first (depixelate it), cartoon pack only for extras**. The user said the previous AI was 'overwhelmed by the amount of cards': **do not draft dozens of cards at once; draft a few, MEASURE, then add more.**

**New tool `tools/card_sim.js`:** `node tools/card_sim.js [N=1500] [LV=1] [card ids...]` (5 s for all cards). Mid-build hero (Archer/Scout/Warden), applies the card, reports how many POINTS LESS HP the hero loses (a lost fight = 100%) in 3 fights (Arc 1 elite d5 / Arc 2 normal d6 / Arc 1 boss), averaged over the 3 heroes. Noise is about +/-1 point even at N=3000. **Rarity bands are judged on the MEAN of the 3 fights** (HP is permanent, so normal fights matter as much as bosses): Common 2.5-4.5, Rare 4.5-7, Epic 7.5-10.5, Legendary 11.5-16, Mythic 17-30. Utility cards (food, coins, scout, snack) are not measurable. **Insurance cards (Berserk, Cornered-type) are undervalued by this metric** (mid builds rarely drop low).

**Sim extension (`tools/balance_sim.js`, `fight()`):** now also runs Third Strike (`triple`), Iron Skin (`ironSkin` + `dmgTaken`), Thorns, Berserk, Twin Blades (`hits`, `dmgTaken`), plus the NEW mechanics below. With no cards the sim numbers are unchanged (checked against the 3.10c tune table). **When the real fight code gets these mechanics, mirror it in the sim (or the sim becomes the spec).**
- **Skills (data-driven):** `SKILLS` in cards.js: `{n, r, trig, mul, times, ign, drain, heal, dot, slow, stun, up, fx, d, extra, max}`. `trig`: `{atk:N}` every Nth attack | `{cd:N}` every N rounds (first cast on round N) | `{crit:1}` on a crit. A cast deals `p.atk x mul` as MAGIC damage (vs MDEF), no crit, hits a living minion first, `up` (default +20%) per extra level. `dot` = burn/poison per round, `slow` = enemy ATK -k for n rounds, `stun` = enemy skips n turns (a stunned round also clears the boss's heavy-blow flag). A card puts its level in `p.sk[id]`. **In the real game `stats()` must start every run with a fresh `p.sk = {}`** (HERO_BASE is shared; do not store objects in it).
- **Unique hooks added to HERO_BASE (all 0 = off):** `fresh, counterStance, momentum, execute, parry, overdrive, drain`.
- **`CARD_NEW` (first 15 new cards) is NOT in `CARD_POOL`, so the game does not offer them.** Nothing in adventure.js reads `p.sk` or the new hooks yet. Skills (8): Spark, Frost Shard, Fireball, Venom Bloom, Meteor, Soul Drain, Arcane Barrage, Starfall (pixelfx ids in `fx`). Uniques (7): Fresh Legs, Counter Stance, Momentum, Finisher, Parry, Overdrive, Borrowed Power.
- **Old cards retuned in `CARD_POOL` (these DO change the game now):** Guard Up +7 DEF, Keen Eye +12% crit, Combo Training +15%, **Piercing moved to Common, ignores 65% DEF (max 2; the old 12% did nothing)**, Third Strike +100%, Iron Skin (first hit -50% AND all damage -15%), Thorns reflect 80%, Berserk +100%, Fortify +60% DEF / +35% HP, Chain Combo +30% combo, Twin Blades takes 10% more damage, Glass Cannon +190% ATK, Bulwark DEF x8 / -10% ATK (it made you WORSE before), Endless Combo +50% combo / -10% ATK. Unchanged: Sharp Edge, Tough Skin, Leech, Vampire (user wants lifesteal LOW, so Vampire stays at 20% and Leech at 5%: both measure at the bottom of their band on purpose) and the utility cards. `tools/test_defense.py` updated for Guard Up +7.
- **Still flagged by the tool (not chased):** Leech 4.4 / Vampire 14.4 (lifesteal kept low on purpose), Berserk 4.9 (insurance card), Meteor 6.7 and Momentum 6.8 (edge of Epic, inside noise), Finisher 4.8 (only helps in the second half of a long fight).
- **Findings worth remembering:** Momentum as 'streak without being hit' never builds (the enemy hits every round), Executioner (<25%) and Cornered (<30% HP) barely trigger at mid builds, so they were reworked (Momentum = each attack hits 9% harder than the last; Finisher; Parry). Cooldown skills shine in the boss fight and are small in normal fights.
- **VER '4a1'.** Changed files: `index.html` (VER only), `js/cards.js`, `tools/balance_sim.js`, `tools/test_defense.py`; new: `tools/card_sim.js`. Tests: `test_defense.py` ALL PASS, `test_game.py` no page errors. Not played on a phone.

**FX stock the user sent (not packed yet):** `pixelfx_.zip` = 248 effects in 23 categories (fire, ice, lightning, arcane incl. time-stop / star-fall / arcane-missiles, holy incl. heal / divine-shield / resurrection, shadow incl. soul-drain / life-steal / curse, nature incl. poison-cloud / vine-whip / tornado, 13 STATUS effects (burning, poisoned, frozen, slowed, stunned, bleeding, cursed...), melee, impacts incl. critical-hit / shield-block / parry, projectiles); catalog in `pixelfx/docs/CATALOG.md`, render with `node tools/render.mjs <id> --gif`; pack with `tools/fx_sheet.py`. `cartoon_fx_assets.zip` = about 30 effects (fire/water spells, slashes, smoke, 10 explosions) + 640 px icons; no ice, shadow, holy or nature. Plan: pixelfx for skills and statuses (TEST depixelating 2-3 effects first: smoothing may look muddy), cartoon icons for card/skill icons, cartoon slashes if wanted.

**Draft cards:** the whole second wave is now stored as raw data in `CARD_DRAFT` (see 'Step 4a-2'). Hero-ability cards (Patient Aim and the other five rare/epic ones from an even earlier draft) are NOT recorded anywhere: they must be rebuilt BIG (Eagle Eye / Shadow Step / Iron Resolve), not +1 knife. Every card is measured with `card_sim.js` before it is added to the game.

**Next steps (each waits for GO):** (1) card framework per 'Card system spec (agreed)': 3 type slots, Mythic slot, slot-weighted offers, Upgrade cards, Skip, swap, pity and hidden Luck, sort the old cards; (2) skill engine in `adventure.js` (triggers, statuses, the FX) mirrored from the sim; (3) uniques; (4) mythic event; (5) fix the overbuffed old cards (see spec) and add a stacking test. Arc 2 (3.11a-g) after that.


## Card system spec (agreed with the user; nothing of the framework is built yet)
Everything below is the user's decision unless marked OPEN. It replaces the older "Cards rework" notes.

### Types, slots, rarity
- **Three card types:** **Skill** (magic with a trigger; mostly magic damage), **Unique** ("can be anything": conditional, scaling, rule-bending, run-layer; think Slay the Spire relics / Balatro jokers / Vampire Survivors) and **Stat** (plain power, "makes your run stronger"; also the fallback).
- **Slots:** 3 different cards per type per run (Skill 3, Unique 3, Stat 3). **Legendary has NO slot of its own** (it competes inside its type). **Mythic has its own slot** (1, maybe 2; OPEN) because it is not a level-up card: it comes from an event.
- **Rarity per type:** Skill and Unique use Common, Rare, Epic, Legendary. **Stat uses Common, Rare, Epic only** (no Legendary): the same stat family at three sizes (Common: one small stat; Rare: bigger or two stats; Epic: a stat with a twist). Stat Epic must stay below Skill / Unique Epic power. Mythic = event-only, rule-breaker with a hard cost.
- **No ally dependence:** one enemy per fight, minions only at bosses, the player is alone (only the Arc 1 Valkyrie exists). No card may need an ally or several enemies. A card may GIVE you an ally (Stray Companion, Squire, Shadow Clone).
- **Unique must really be unique.** Test: if a card can be rewritten as "+X% ATK" and lose nothing, it is a Stat card in disguise. In 4a-3 the stat-like ones were moved: Fresh Legs, Momentum, Veteran, Underdog and Arcane Focus are now **Stat** cards (`kind:'stat'`); Counter Stance and Finisher got a twist; Second Helping was cut. The old Third Strike / Iron Skin / Thorns / Berserk still mostly fail the test (OPEN: twist or move them). **Idea pool the user liked (now stored in `CARD_DRAFT` with `src:'idea'`, unmeasured):** fight rule-benders: Loaded Dice, Shield Bash (attacks use DEF), Last Word (if you would die, deal all damage taken this fight), Copycat (reuse the boss's heavy blow), Blood Pact (skills cost HP, no cooldown), Coin Toss (each fight +50% ATK or +50% DEF at random); run-layer: Glutton (eating fruit also heals and gives a short ATK boost), Hoarder (+1% ATK per 50 coins held), Haggler (cheaper shops, merchants give extra), Trailblazer (? nodes revealed, bonus on first visit of a place), Campfire Tales (resting heals more and buffs the next fight); new abilities: Stray Companion, Shadow Clone, Open Mind (+1 Skill slot). Run-layer cards cannot be scored by the sim (judge by feel and a rough power budget); fight cards are balanced by points.
- **Old cards:** may be kept, retuned or cut. Provisional sort in `CARD_SORT`: Stat = Sharp Edge, Tough Skin, Guard Up, Keen Eye, Piercing, Combo Training, Leech; Unique = Light Eater, Lucky Pouch, Victory Snack, Scavenger, Third Strike, Iron Skin, Thorns, Scout, Berserk, Chain Combo, Fortify; Mythic = Twin Blades, Glass Cannon, Bulwark, Endless Combo, Vampire. **OPEN:** Fortify, Glass Cannon, Bulwark, Vampire are pure stat cards at high rarity (Stat has no Legendary): give them a twist or lower them.

### Upgrades
- Upgrading is NOT "the same card shows up again". There is a separate **Upgrade card** ("pick one of your cards to upgrade it") with its own rarity. An Upgrade can only target cards of its own rarity or lower; the higher it is above the card's rarity, the more levels it gives:

| Upgrade card | On Common | On Rare | On Epic | On Legendary |
|---|---|---|---|---|
| Common | +1 | no | no | no |
| Rare | +2 | +1 | no | no |
| Epic | +3 | +2 | +1 | no |
| Legendary | +3 | +3 | +2 | +1 |

- Never overshoot a card's max. **Max levels:** Common 3, Rare 3, Epic 3, **Legendary 2** (level 1 must already be a complete card), **rule-changers (Open Mind, Overdrive...) and Mythic 1**.
- An Upgrade card never appears when nothing can be upgraded; max-level cards are not targets; show the result before the pick ("Spark: 50% -> 70%"). Stat cards can be upgraded too.

### Offers
- One level-up shows **3 cards**. **Random and equal** among eligible cards: NO per-offer type limits (no "at most one stat card").
- **Slot weighting:** a type with empty slots shows MORE often, a type with all 3 slots filled shows LESS often (it can still show because you can swap); once every type is full, all types are equal again. (The user knows this pushes players to fill every slot first, so a run gets longer; tune it with the pacing numbers.)
- **Upgrade card:** at most ONE per offer. It shows LESS when you own few cards or no type is full, MORE as slots fill and upgradable cards pile up.
- **Skip:** always available (replaces "no Skip"; it existed in the older notes as "Skip is back"); gives a small reward because you give up a choice (coins or similar; amount OPEN, tune later).
- **Swap:** only offered when the type's slots are full. Works like a normal pick but asks which owned card to replace; replacing an **Epic or higher shows a warning** (with the level that will be lost) that can be turned off in settings.
- **Rarity weights:** a hidden **pity counter** (each offer without Rare+ raises the better-rarity weights, resets when one shows) and a hidden **Luck** (`run.luck` multiplies Rare+ weights; never shown as a number; a non-numeric tell; capped or fading; sources: an NPC blessing via the callback system, a shrine, a clover...). Numbers OPEN.
- **Mythic event:** low chance, with a cost (HP, coins, max HP, food...), offers 3 mythic choices; not rolled while the Mythic slot is full. Luck affects it LESS than the card rarities; one run does not guarantee a mythic, but long runs may get one. Chance and how it fits the node / event randomness: OPEN (read the current event rolls first).

### Skills and the engine (see Step 4a-1 for the data schema)
Triggers: every Nth attack, cooldown in rounds, on crit, plus the drafted ones (any skill cast, on dodge or block, round start, HP threshold once, on death, once per fight). Engine pieces still missing: statuses (burn, poison, slow, stun), shield, revive, area hit on minions, skill-cast chain rules, state for uniques (round number, HP %, hunger, fruit in the bag, fights won this run, hits taken). FX: pixelfx first (depixelate; test 2-3 first: fireball, zap, heal), cartoon for extras and for icons.

### Balance rules and OPEN problems
- **Overbuffed (user: "ridiculous"): NERFED in 4a-3 by judgment, NO sim run, so every new number is UNMEASURED.** Piercing 65% -> 35% DEF ignored per level (max 2; the game clamps `Math.max(0, def*(1-pen))`, so over 100% is safe but wasted), Glass Cannon x2.9 -> x2.4 ATK, Bulwark DEF x8 -> x5, Fortify +60% DEF / +35% HP -> +50% / +30%, Thorns reflect 80% -> 60%, Berserk +100% -> +80% ATK per level. Left alone on purpose: Third Strike (about +33% average at level 1), Twin Blades, Endless Combo, Iron Skin, Guard Up, Keen Eye, Combo Training, Chain Combo, Vampire, Leech. **Still to do:** run `card_sim.js` on the new numbers, add a STACKING test (several cards together, since nobody measured that), and narrow the Mythic band 17-30.
- **OPEN numbers:** Skip reward, pity and Luck strength, Mythic chance, slot-weight formula, Upgrade chance, Stat card list (about 8-10 cards x 3 rarities), Mythic slot count, hero-only cards (all BIG), how many level-ups a run really gives (estimate 6-10, NOT counted; level-ups need `15 + 10 x level` XP; enemy XP 8-18 base x1.5, elites x2; later arcs get longer and give more XP, so test later).

## Step 4a-2 — draft card data: DONE (data only)
- **`CARD_DRAFT` in `js/cards.js`** held 33 draft cards as raw data (4a-3: now 42): 14 skills (Ember, Mending Light, Chain Lightning, Vine Lash, Blizzard, Divine Shield, Storm Caller, Tempest, Inferno Ground, Phoenix Rebirth, Time Stop, Echo, Archmage, Overclock) and 19 unique (Veteran, Second Helping [cut in 4a-3], Well Fed, Heavy Pockets, Arcane Focus, Stray Companion, Underdog, Loaded Dice, Spellblade, Mana Sponge, Squire, Open Mind, Fortune's Favourite, Shadow Clone, Dead Eye, Shadow Dancer, Unbreakable, Reaper's Mark, Hourglass). They have NO `f` function, are not in `CARD_POOL` or `CARD_NEW`, and nothing in the game or the sim reads them. Fields: `kind`, `r`, `max` (new upgrade ladder), `d`, `fx` (pixelfx id as drafted, verify), `spec` (SKILLS-style numbers for skills), `needs` (engine pieces that do not exist yet), `cost`, `hero`, `note`. Numbers are the last draft, UNMEASURED.
- **Not included (superseded):** Executioner and Cornered (rarely trigger, became Finisher and Parry); Pack Hunter, Pack Leader, Lone Wolf, Doppelganger (need allies or several enemies). Hourglass nearly duplicates Overdrive (keep one). Second Helping nearly duplicates Victory Snack.
- **`CARD_SORT`** = provisional type of each of the 23 old cards. Also: `RARITY.mythic` comment now says the 5-level rule is current CODE and the event is the plan.
- **To make a draft card real:** build its `needs` in the engine, give it an `f` (or add it to `SKILLS` for skills), move it into `CARD_NEW`, run `node tools/card_sim.js`, then offer it. Cards with no `needs` and a plain effect (Loaded Dice, Second Helping) can be tried first.
- **VER '4a2'.** Changed: `js/cards.js`, `index.html` (VER only), this handoff. The game plays exactly like 4a1 (nothing new is offered). No sim, `test_game` or `test_defense` was run for this step (only `node --check` on cards.js and a load check that the id lists have no duplicates).

## Step 4a-3 — unique pass + overbuff nerf: DONE (judgment only; NO sim, test_game or test_defense run; only `node --check` and a load check)
- **Moved to Stat (`kind:'stat'`):** Fresh Legs, Momentum (both in `CARD_NEW`, mechanics unchanged), Veteran, Underdog, Arcane Focus (in `CARD_DRAFT`). Stat cards use Common / Rare / Epic only.
- **Twisted (text and `needs` changed; the sim hook still measures only the old base part until the engine has the twist):** Counter Stance (+30% and ignores half the enemy DEF), Finisher (+120% below half HP; a kill below 25% HP heals 10% and drops extra coins).
- **Kept as Unique:** Well Fed and Heavy Pockets (tied to hunger and the bag), Borrowed Power (Mythic, its HP cost is the trade-off), Parry, Overdrive.
- **Cut:** Second Helping (duplicate of Victory Snack).
- **Idea pool added to `CARD_DRAFT` (10 cards, `src:'idea'`, unmeasured, numbers are Claude's guesses):** Coin Toss, Shield Bash, Last Word, Copycat (only matters at bosses; needs a normal-fight version), Blood Pact, Glutton, Hoarder, Haggler, Trailblazer (overlaps Scout), Campfire Tales. `CARD_DRAFT` now has 42 cards (the `kind` counts across `CARD_NEW` + `CARD_DRAFT`: 22 skill, 5 stat, 30 unique).
- **Nerfs in `CARD_POOL` (these DO change the real game):** see the 'Overbuffed' bullet in the spec. `tools/test_defense.py` only tests Guard Up (+7), which is unchanged.
- **Changed files:** `js/cards.js`, `index.html` (VER '4a3'), this handoff. Not played on a phone.

