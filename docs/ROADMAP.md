# Wanderblade — ROADMAP (planned steps and status; each step waits for the user's GO)

Read README_FIRST.md first.

## Order of steps
1. **4d-6b (this build):** keyword colours, split handoff docs.
2. **4c-5b1:** Meadow Companion logic (lasts the whole adventure, takes hits by threat, healer / caster variants, heals through Continue and rests, +10% hunger, max 2 allies and cards that would add a 3rd are hidden). Details: GAME_DESIGN, Arc skills.
3. **4c-5b2:** the companion walking on the street; the enemy side mirrors the ally lanes.
4. **Group fights:** enemies come with their own helpers (up to 3 units per side); both sides pick targets by threat; burn / poison / stuns live on each enemy.
5. **4c-6 Boss Challenge** (plan below; needs a rule for how the challenge boss scales with your arc).
6. **Arc 2** (Gloomwater Marsh, the Lich) with enemy crowd control. **HEAVILY DELAYED:** it was planned before cards, but cards and arc skills came first (the user realized the story was being updated too early). **Arc 3 is undecided** (only a rough theme). Both are placeholders in the game today.
7. **Speed system:** last, its own step, behind a switch (design in GAME_DESIGN, Arc skills section).

**Later, the user decides when:** gear (Step 5), rebuilding `tools/balance_sim.js` (it is outdated), per-role growth rates for HP / ATK, cleaning old wording in the rest of the game, true damage, boss resistance to burn / poison, DR-bypass cards.

## Arc 2 build order (when the user decides)

**Arc 2 build order (3.11):**
1. **3.11a** pack the stock rigs (Zombie Villager, Skeleton Warrior, Skeleton Crusader, Necromancer, Wraith with the walk override, Bloody Alchemist as an enemy) + the Reaper Man as the Lich stand-in.
2. **3.11b** stage data, enemy table, texts/hints.
3. **3.11c** Lich fight mechanics (HP-based undodgeable damage below 80%, Cease pause, green fog).
4. **3.11d** Lich cutscenes (entrance, Cease zoom, ending voice) + camera zoom + wake-up + the one arc skill pick.
5. **3.11e** swamp art/scene theme. 6. **3.11f** events, places, frog gag.
7. **3.11g** swap in the user's new Lich/Mummy/Ghoul, put them in the pool, balance tune with the sim, tests (`test_lich.py`).
Arc skill content, the Echo Bell and the Boss Challenge are Step 4 / Arc 3, not part of 3.11.

## Boss Challenge for Arc 1 (plan, not built)
- **How you get them:** clearing Arc 1 normally = the EASY clear = pick 1 of 3. After the first Arc 1 clear the **Boss Challenge** unlocks: a menu where you pick an arc (only Arc 1 usable now) and go STRAIGHT to its boss. The first challenge is MEDIUM (all boss stats +50%), the next HARD (all stats +100%, additive: x1.5 then x2.0; HP, ATK, DEF and MDEF, minions follow the boss). Each win lets you pick one arc skill you do not have yet. Until all three are owned the challenge picks the next difficulty. After that you can replay any difficulty (Easy = base boss) for NOTHING.
- **Challenge rules:** no cutscenes (intro and ending skipped), the Valkyrie does not join, a defeat costs nothing, the fight starts at FULL HP and must not change the saved HP or hunger. **Entry:** the game rolls 9 cards (3 Stat + 3 Unique + 3 Skill, normal rarity odds, no guarantee but Epic/Legendary possible and not easy), shows them in the same Stats | Unique | Skills column layout, then gives 3 picks that offer ONLY Legendary Upgrade cards (upgrade any card you own, within the upgrade table).
- **Lore for the unlock (older idea, undecided):** the Echo Bell from an Arc 3 event; the user now unlocks it after the first Arc 1 clear instead.

## Other plans, not built
**True damage (decided, NOT built):** a damage TYPE (like phys / mag / hyb), not a hero stat and there is no base stat that counters Damage Reduction (the user checked: games keep DR absolute). True damage ignores DEF and Damage Reduction; it is flat or a percent of HP; it is separate from "unavoidable" (ignores Evasion and Block; the Lich's HP-based hits would be both). For bosses and enemy skills later; burn / poison are NOT true damage (cut by Magical DEF, Magic Penetration applies).

- **Idea saved:** a future "Hunter" hero could convert crit damage into crit rate (the Eagle Eye conversion idea); Eagle Eye itself was kept simple.
