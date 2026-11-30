# Wanderblade
Upload everything in this folder to a GitHub repo, then enable Settings > Pages > Deploy from branch (main, / root).
`index.html` must stay at the top level next to the `js/` and `assets/` folders.
Add content in `js/data.js` (stages, enemies, cards). Art is Kenney (CC0), see assets/LICENSE files.
Fighters (heroes and creatures) are live Spriter rigs: parts in assets/heroes/<id>/ and assets/creatures/<id>/, animation data in js/rigs_*.js (made by tools/pack_rigs.py), played by js/rig.js.
Resting happens by a campfire (assets/fx/campfire.png, made with tools/fx_sheet.py); creatures can talk instead of fight (npcMeet in js/adventure.js; the newer roles, places and callbacks are in js/encounters.js).
Allies (Step 3.10a) and boss abilities and minions (Steps 3.10b/c, `abil` on the boss in js/data.js), the Valkyrie story and the Boar King intro cutscene (Step 3.10d: js/encounters.js, tools/test_story.py, tools/test_intro.py): ALLIES in js/data.js, fight() / enemyHit() in js/adventure.js, ally drawing in js/scene.js. Test: tools/test_ally.py (needs `python3 -m http.server 8123`).
