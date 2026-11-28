# Wanderblade — Handoff for the next AI

You are continuing an existing project. Read this whole file before touching code.
The latest build is **Step 3.2** (zip `wanderblade_step3_2.zip`). **Next up: Step 4. Don't start until the user says GO.**

---

## 1. How the user works (important)

- **Platform:** the user uploads files by hand to a **private** GitHub repo from an **Android phone**. After every step, give them:
  1. a ZIP of the full project, and
  2. **an exact list of changed and new files**, so they upload only those. If a file didn't change, say so (they've asked about this before).
- **Go step by step.** Don't start the next step until the user reviews and says **GO**. "Don't start yet" means discuss only.
- **Discuss significant design decisions first.** Answer questions directly when they ask you to ("Answer right away").
- **Rough is fine, but it must work.** Don't do unnecessary work and **don't chase polish that wasn't asked for.** The user got frustrated when effort went into a cosmetic detail (one tree's tint) instead of the main task. Fix what was asked, note small cosmetic issues in one line, and move on.
- Keep working features working. Don't rewrite unrelated systems.
- Keep assets in folders (no big base64 blobs). Only inspect the assets relevant to the current step.
- This is personal and experimental (a private repo, not published or sold).

---

## 2. The game

**Wanderblade** is a portrait 2D idle adventure game in HTML/JS, targeting a phone at **1080×2436**, fullscreen.
The hero runs right forever on a looping street. A run is split into **arcs** (stages), each arc into **days**, and each day into **nodes** (fights, events, loot, unknown "?"). The last day ends with the arc **boss**. Hunger is spent per step. Cards (run skills) come from levelling up.

Reference UI the user wants: the top half is the scene and the bottom half is the dialogue/log panel. A top bar shows pause (top-left) and day progress. The bottom tabs are **Shop, Equip, Adventure, Skills, Upgrade** (Upgrade replaced Loot).

---

## 3. Tech overview

- Vanilla JS **classic scripts (no modules)**, canvas 2D, CSS inside `index.html`.
- Script order: `js/data.js`, `js/cards.js`, `js/scene.js`, `js/app.js`, `js/adventure.js`.
- Save: `localStorage` key **`wanderblade_v3`**. Offline progress comes from a timestamp, capped at 8 h.
- `manifest.webmanifest`: display fullscreen, portrait. Fullscreen and orientation lock are requested on the first pointerdown/touchend.
- Testing I used: Python Playwright with Chrome (`/usr/bin/google-chrome`) at a 360×812 mobile viewport. Note: on `file://` the canvas is tainted, so pass `--allow-file-access-from-files` if you need `getImageData`.

### File map
| File | Role |
|---|---|
| `index.html` | Layout, CSS and markup. Top bar (`#pauseBtn`, `#track` with "Day N" and `#nodes`, `#speedBtn`, pills for hunger/coins/scrap), pages `p-shop/p-equip/p-adv/p-skills/p-upgrade`, the adventure page (`#cv` canvas, `#stageName`, `#restNote`, `#start` yellow START, `#panel` with `#statbar`, `#dayhead`, `#log`, `#next` green CONTINUE, `#rest` grey REST), overlays `#pauseOv` (Resume + Abandon run), `#confirmOv`, `#cardOv` ("Choose a Skill"), `#dbgOv` (debug), `#msgOv`. Body classes: `run` (tabs slide away, track and panel shown) and `rest`. |
| `js/app.js` | Shell only: tabs, `SFX(n)` → `assets/sfx/ui_*.ogg`, `fit()` font sizing, fullscreen, scroll lock on `#wrap` (fixes a bug where the tabs and top bar scrolled out of view). |
| `js/data.js` | `ENEMIES` (slime, snail, mouse, ladybug, worm, fire: hp/atk/def/combo/xp/coin/spr/intro), `STAGES` (name, theme, pool, boss), `EVENTS`. Old `CARDS`/`RAR` are unused. |
| `js/cards.js` | `RARITY` weights (common 55, rare 28, epic 12, legendary 5, mythic 0, because mythic only comes every 5 levels), `CARD_POOL` (23 **placeholder** stat cards, each with `f(p)` applied per level), `HERO_BASE` (maxhp 120, atk 15, def 5, crit .05, critDmg 1.8, comboMax 1, dodge 0 (unused until 3.2), killHeal 0, junkChance .25, …). |
| `js/scene.js` | The canvas scene IIFE `Scene`: parallax, street, hero/enemy sprites, HP bars, floats, per-arc art loading and tint. |
| `js/adventure.js` | All game logic: run/day planning, combat, XP/cards, events, rest/offline, save, speed toggle, debug menu. |

### Scene details (`js/scene.js`)
- Design units: the screen is **1080 units wide**, `k = W/1080`. Constants: `HERO_X .3`, `ENEMY_X .7`, `FEET 300`, `PATH_H 458`, `SPEED 190`.
- Parallax uses `each(wx, w, period, p, fn)`, which loops from `sx - period` (an earlier bug left a ghost strip).
- **Fixed seeded street:** mulberry32 seed `20261128`, `STREET_LEN 12960`. Segments are town, forest or meadow, with props: trees, houseA/B (houses were doubled in size on request), fence, sign, grass, crates, barrels. There's also a back row of darker trees, plus sky, clouds and hills drawn in code.
- **Arc art:** `assets/scene/` is Arc 1. `assets/scene/arcN/` holds arc N with the **same file names** (path.jpg, ground_strip.png, bottom_ground.png, trees.png, house_a.png, house_b.png, fences.png, sign.png, grass.png, crates.png, barrels.png). A missing file falls back to Arc 1. `STAGES[i].theme` (sky, cloud, hills, backTrees, tint) recolours the art. `tintImg` desaturates, then multiplies.
- API: `setWalking, setPaused, setGround, ground, resize, showEnemy(spr, boss, hp), enemyHp(hp,max), heroHp(hp,max,show), setSpeed(x), setArc(a, theme), killEnemy, clearEnemy, lunge(who), hurt(who,big), float(text,color,who,big), _skip(units)`.
- The hero is still a Kenney placeholder (`assets/chars/character_beige_{idle,walk_a,walk_b,hit}.png`). Enemies use `assets/enemies/<spr>_a/_b.png`.
- **Current visual weakness (fixed in 3.2):** the enemy slides in at screen coordinates instead of standing on the ground, so it looks disconnected. The path and fighters are too big.

### Game logic (`js/adventure.js`)
- Tuning: `T = { NODES_PER_DAY:7, HUNGER_STEP:5, STARVE_HP:.08, REST_HUNGER_SEC:8, REST_HP_SEC:10, REST_EVENT_SEC:45, OFFLINE_EVENT_SEC:300, OFFLINE_CAP_H:8, TURN_MS:420, DEF_K:60, GROUND_IDLE:.62, GROUND_RUN:.47 }`, `daysInArc = a => 3 + a`, `xpNeed = lv => 15 + lv*10`.
- **Day plan (3.1):** 3 fights plus 3 slots that are each '?', event or loot, shuffled. Then an **elite** at the end of the day, or the **boss** on the last day. A '?' resolves to fight/loot/berries/trap/traveler/nothing.
- **Combat:** turn-based. The hero goes first (hits, combo chain up to `comboMax`), then the enemy (with a combo chance). Damage reduction = `DEF/(DEF+60)`. There's no cooldown system, only combos (the user's decision). `wait(ms)` respects pause and speed, and rejects `'abort'` when the run id changes. Elite is ×1.5. There's no free healing after a win; levelling up heals 10%.
- **Hunger:** each step costs hunger. At 0 you auto-rest, but you can choose to keep going, in which case each step costs HP (with a warning).
- **REST button:** rest mode regenerates hunger and HP over real time and triggers rest events. Offline gives a "While you were away" summary.
- **Losing in Arc N** sends you back to **Day 1 of Arc N**. Abandon run is in the pause menu, behind a double confirm.
- Cards: `offerCards`/`chooseCard`; every 5 levels all 3 offers are Mythic.
- Travelers give buffs or nerfs. Events: treasure, berries, trap.
- The **speed toggle** (1x/2x) is saved in `S.speed`.
- **Debug menu:** 5 quick taps on `#top`, ignoring buttons. Entries: +1 Level, Pick a card…, Full HP, Full/Empty hunger, +500 coins, +50 scrap, Win this fight (`DBG.win`), Jump to boss, Rest 1 hour, Next/Previous arc, Reset save.
- Naming: the UI says **"scrap"**, but internal variables are still `S.junk` / `run.junk` / `#rJunk`.

---

## 4. Step history
1. **Shell:** done. Tabs, fullscreen, fixed START doing nothing.
2. **Scene:** done. The looping street from the user's assets, plus a revision.
3. **Idle loop:** done. Day nodes, combat, events, hunger, rest, offline, cards (placeholder), pause/abandon.
3.1. **Done (current build):** fewer fights, no free regen, level-up heal 10%, arc folders and themes, debug menu, 1x/2x speed, HP bars under the fighters, junk renamed to Scrap with a new icon `assets/items/scrap.png` (composed from Kenney generic items 063/004/075/018/009).

3.2. **Done (current build):** creatures baked from the Spriter rigs, 4 selectable heroes, new fight staging (details below).

### Step 3.2 as built (read this before touching scene.js / fights)
- **Baking:** `tools/scml_bake.py` renders a `.scml` rig (own Python renderer, numpy+PIL) into a sprite sheet (rows = animations, cols = frames, 12 fps, 256-colour PNG). `tools/bake_all.sh <path to assets2/creature>` re-bakes everything and runs `tools/gen_fighters_js.py`, which writes **`js/fighters.js`** (`FIGHTERS` = frame size `w,h`, feet anchor `ax,ay`, `anims[name]={row,n}`; no fetch needed). Sheets live in `assets/fighters/<id>.png`; 1 baked pixel = 1 design unit. Enemies are baked facing left (`--flip`), heroes facing right. Baked: ranger1/2/3, satyr1/2, golem1, boar (Boar King; its own Dying anim is a front view, so `die` = the Hurt pose and `topple:true` makes the game rotate it).
- **Heroes** (`HEROES` in data.js): Forest Archer (ranged, bow), Knife Scout (ranged, thrown knives, combo .2, dodge .1), Blade Warden (melee sword, tanky), Old Wanderer (the Kenney hero, legacy, no further updates). Saved as `S.hero`; swapped with the `<` `>` buttons on the Equip tab (only between runs). Per-hero `base` overrides `HERO_BASE`. Real abilities come in Step 4.
- **Enemies:** `ENEMIES[key].fx` = baked sheet id; entries without `fx` still use the old 2-frame Kenney sprites (arcs 2 and 3 still do). Meadow Road pool: slime (old sprite), satyr, satyr2, golem. Boss: Boar King (260 HP).
- **Staging (scene.js):** path height 366, `FEET 232`. The enemy is **planted in world coordinates** (`wx = camX + 1300`) and `Scene.approach()` runs the camera up to it (walk -> run -> decelerate to fighting distance). `Scene.attack(who)` returns a promise that resolves **at the moment of impact**: melee = dash in, strike, run back (sprite flipped); ranged = aim anim + projectile (arrow/knife drawn in code). Impact gives a 60 ms hit-freeze; `Scene.hurt` plays the hurt anim + knockback + flash; `killEnemy` plays the die anim then fades; `heroDie()` on a loss. Bosses/elites get a name tag under the HP bar; elites are drawn 1.18x.
- **Dodge:** `p.dodge` capped at 55% in `stats()`; on a dodge the hero hops back and "Miss!" shows (`enemyAttack`).
- `sc(promise)` in adventure.js wraps scene waits so an abandoned run aborts cleanly.
- Not done from the old 3.2 list: elite-specific creatures, per-enemy attack timing tweaks. Cosmetic: ranger sprites are not yet matched to walk speed (foot sliding).

## 5. Remaining plan

### (Step 3.2 — original plan, now built, see above)
- **Creatures:** about 43 creatures come as **Spriter `.scml`** skeletal files (bones, object_refs, pivots), with Vector Parts / Spritesheets / PNG Sequences folders in the user's packs. Convert them into sprite sheets (idle, walk/run, attack, hurt, die). A Python preview renderer for .scml worked for all 43, but you'll need to rewrite it; it isn't in the project. Choose between the PNG sequences (easy, large) and rendering from the vector parts (smaller, flexible). Ask the user if unsure.
- **Heroes:** the 3 **forest rangers** (from the creature packs) become playable heroes. The Kenney hero stays as a 4th legacy hero (**it gets no further updates**). Heroes are swapped with **"<" and ">" arrows on the Equip tab**. Each hero has different base stats and a different basic attack (abilities get wired up in Step 4).
- **Meadow Road enemies** come from the creatures (satyrs, forest rangers, golems, …). The boss is the **Boar King**. (The user likes the old pixel slime; we discussed keeping it, possibly smoothed.)
- **Staging:** shrink the path by about 20% and make the fighters slightly smaller. **Enemies are planted in world coordinates** and scroll in with the ground. The hero goes walk → run → stops at a distance, and there's enough space to run in and back. Melee attacks: dash in, strike, run back. Ranged attacks are thrown.
- **Dodge stat:** capped at about 50–60%. On a dodge, show "Miss!" and the dodger hops back.
- **Feel:** hit freeze, knockback, death animations, bigger bosses with name tags. (The speed toggle already exists.)

### Step 4 — skills, cards, FX, arc skills, Skills tab, Boss Challenge
- **Run cards** are temporary for the run and can be any element. They include real combat skill cards (Fireball, Arrow Volley, Dagger Flurry, Lightning Call, Ice Lance, Sword Combo, Uppercut (stun), Hammer Smash) plus stat, trigger, adventure and arc-skill-upgrade cards. Repeat picks level a card I→III.
- **Rarities:** Common, Rare, Epic, Legendary, **Mythic**. Every 5 levels, all 3 offers are Mythic and you pick one. Mythics have trade-offs and can only be taken once per run.
- **Arc skills** have **no rarity**, are themed to their arc, and are **permanent** (still usable in later arcs). They're stronger than cards (worth about 2–3 Epic cards) but not overpowering, and they define a playstyle. You get 1 slot at first, growing to 3. Some cards empower or complement arc skills.
- **Meadow Road arc skills:**
  - **Wrath of the Meadow:** every 4th turn, a leaf storm hits for 150% ATK, and the enemy takes +10% damage (stacks up to 3).
  - **Meadow Companion:** a critter ally attacks every turn for 35% ATK.
  - **Bloom Guardian:** once per fight, below 40% HP, heal 30% and gain a shield worth 15% of max HP.
- **After the arc boss:** pick 1 of the 3 arc skills for free. The other 2 are **sealed** in the Skills tab.
- **Boss Challenge:** a button on the main screen, beside the scene, sends you straight to that arc's boss. It's only available after the first win. It's harder: +40% on the first rematch and +80% on the second. Each win unseals one arc skill of your choice, with **max 2 rematch wins per arc**. **Retries are free.** Before the fight you can pick **up to 10 card levels**, or skip cards with a button. Still open: whether those picks are a free choice from the whole list. My suggested limits were at most 1 Mythic and 2 Legendary, not confirmed. **Ask the user.**
- **Shards** are for non-arc skills (event and special skills). The user doesn't want arc revisiting to be a grind.
- **FX:** stack several effects into named moves.
  - **pixelfx** library (ES modules, MIT): render with `node tools/render.mjs <cat/effect> --sheet --out <dir>`. Its painter snaps to whole cells and uses dithered transparency, so switch it to real alpha if possible.
  - To depixelate: scale2x ×2, then Lanczos upscale, then a light premultiplied blur, then re-threshold the alpha. This looked better than bicubic plus blur.
  - The cartoon FX from the user's `assets1` pack are the main hero attack and skill FX.
  - The user has the pixelfx zip and the asset packs. Ask them to re-upload what you need.

### Step 5 — equipment, inventory, storage, sell
- Enemies drop items into **storage** (a dropdown at the top-left, below the top UI). Items can be **sold for coins** or **broken down into scrap**.
- Gear is separate; the user has another plan for it later.

### Step 6 — shop, polish, audio

---

## 6. Assets the user has (they'll provide them as needed)
- Kenney packs: characters (the current hero), generic items, UI and SFX.
- Creature packs with Spriter `.scml` rigs (about 43 creatures: forest rangers, satyrs, golems, Boar King, and more). Some packs also have a schoolgirl or similar characters that could become heroes. Packs come in formats like AI/EPS/PSD/PNG/Unity; **use the PNG or Spriter parts.**
- pixelfx (code-generated pixel FX) and `assets1` cartoon FX.
- More environment packs (trees, bushes, rocks, Tiled maps, Aseprite files). The user plans to make per-arc art later, in `assets/scene/arcN/`.

## 7. Known small issues (low priority, don't chase unless asked)
- The arc recolouring is a rough placeholder until each arc gets real art.
- Internal names still say `junk`.
