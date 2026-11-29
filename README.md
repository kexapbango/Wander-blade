# Wanderblade
Upload everything in this folder to a GitHub repo, then enable Settings > Pages > Deploy from branch (main, / root).
`index.html` must stay at the top level next to the `js/` and `assets/` folders.
Add content in `js/data.js` (stages, enemies, cards). Art is Kenney (CC0), see assets/LICENSE files.
Fighters (heroes and creatures) are live Spriter rigs: parts in assets/heroes/<id>/ and assets/creatures/<id>/, animation data in js/rigs_*.js (made by tools/pack_rigs.py), played by js/rig.js.
Resting happens by a campfire (assets/fx/campfire.png, made with tools/fx_sheet.py); creatures can talk instead of fight (npcMeet in js/adventure.js).
