// Motion library (GAME_DESIGN 12, Motion masters). A master motion of one rig is copied by part name onto the rigs listed in `targets` (Rig.retarget, js/rig.js) and stored as <motion>M next to the rig's current motion,
// so the debug fit screen (Pose) shows both. The game does not play the copies yet. Classic script, loaded after js/xanims.js (the thrust master is built there).
// Masters: slash = the Warden's own slash (his packed attack), thrust = the Warden's thrust. Targets must be chibi rigs (RIGS[id].type).
const RETARGET = {
  masters: { slash: ['ranger3', 'slash'], thrust: ['ranger3', 'thrust'] },
  targets: ['ranger1', 'ranger2'],
  hide: ['SlashFX', 'Arrow'],        // parts drawn invisible, as in XANIMS
  weapon: 'Sword',                   // the master's own weapon part: the target's weapon hand is turned to point a hand-fit weapon the way this part points
  hold: -90,                         // the hand-fit angle (= W_BASE.ang in js/weapons.js, which loads later)
};
for (const id of RETARGET.targets) {
  if (!RIGS[id] || RIGS[id].type !== 'chibi') continue;
  for (const m in RETARGET.masters) { const [src, an] = RETARGET.masters[m]; if (RIGS[src].type === RIGS[id].type) Rig.retarget(src, an, id, m + 'M', { hide: RETARGET.hide, weapon: RETARGET.weapon, hold: RETARGET.hold }); }
}
