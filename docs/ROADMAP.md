# Wanderblade — ROADMAP (planned steps and status; each step waits for the user's GO)

Read README_FIRST.md first.

## Order of steps
1. **4c-6 Boss Challenge** (plan below; needs a rule for how the challenge boss scales with your arc).
2. **Arc 2** (Gloomwater Marsh, the Lich) with enemy crowd control. **HEAVILY DELAYED:** it was planned before cards, but cards and arc skills came first (the user realized the story was being updated too early). **Arc 3 is undecided** (only a rough theme). Both are placeholders in the game today.
3. **Speed system:** last, its own step, behind a switch (design in GAME_DESIGN, Arc skills section).

## Card rework plan (decided, user, not built)
- **Slot jobs (built in 4d-9 for stats; Rarity rule: common / rare = plain stats, epic / legendary = stat cards with a twist):** Skill = active casts. Stat = anything that is a number on the stat sheet, including a stat with a twist. Unique = anything that changes a rule (fighting or adventure). Every card list is sorted by this test.
- **Unique (rule changers and adventure):** Loaded Dice, Last Word, Copycat, Overdrive, Blood Pact, Dead Eye, Shadow Dancer, Unbreakable, Stray / Squire / Shadow Clone; Light Eater, Lucky Pouch, Haggler, Victory Snack, Scavenger, Campfire Tales, Coin Toss, Glutton, Hoarder, Well Fed, Heavy Pockets, Trailblazer, Scout, Fortune's Favourite. Mythic cards stay as they are.

**Placeholders to replace later:** the Meadow Companion's sprite (now the goblin rig) and the goblin rig used by the Stray card.

**Later, the user decides when:** gear (Step 5; DEF from other sources uses diminishing returns, NOT confirmed; see GAME_DESIGN, DEF from other sources), rebuilding `tools/balance_sim.js` (it is outdated), per-role growth rates for HP / ATK, cleaning old wording in the rest of the game, true damage, boss resistance to burn / poison, DR-bypass cards.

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
**Regrowth (future arc skill idea, removed from Verdant Ward):** heal each round (1% max HP, 1.5% under half HP at the last numbers); be careful with any heal-every-round effect, it broke the game's balance.

**True damage (decided, NOT built):** a damage TYPE (like phys / mag / hyb), not a hero stat and there is no base stat that counters Damage Reduction (the user checked: games keep DR absolute). True damage ignores DEF and Damage Reduction; it is flat or a percent of HP; it is separate from "unavoidable" (ignores Evasion and Block; the Lich's HP-based hits would be both). For bosses and enemy skills later; burn / poison are NOT true damage (cut by Magical DEF, Magic Penetration applies).

- **Idea saved:** a future "Hunter" hero could convert crit damage into crit rate (the Eagle Eye conversion idea); Eagle Eye itself was kept simple.
