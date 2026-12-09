// Motion library (GAME_DESIGN 12, Motion masters). Each weapon motion has one master rig; every other humanoid rig of the master's type plays a COPY of it (Rig.retarget, js/rig.js, by part name)
// instead of the motion js/xanims.js derived for it. A rig's own packed motion (no `der` flag) is kept. The copies are stored under the standard names (slash, thrust, draw, cast, throw), flagged `from`.
// Classic script, loaded after js/xanims.js (the thrust master is built there). Tiny rigs and the Boar keep the derived motions.
// Masters: slash and thrust = the Warden's, draw = the Archer's packed bow shot, throw = the Warden's native Throwing (the same on all three heroes), cast = the default cast (CAST, built below on the Warden, no packed source exists).
// Targets = every rig with the master's type (RIGS[id].type) that has a humanoid attack (Rig.baseAt): a new chibi rig needs nothing here.
const RETARGET = {
  masters: {
    slash: { from: ['ranger3', 'slash'], weapon: 'Sword' },
    thrust: { from: ['ranger3', 'thrust'], weapon: 'Sword' },
    draw: { from: ['ranger1', 'draw'], weapon: 'Bow' },
    cast: { from: ['ranger3', 'cast'], weapon: 'Sword' },     // built below (CAST) on the Warden, replacing his derived one
    throw: { from: ['ranger3', 'throw'] },                    // no weapon part: the thrown weapon is a projectile, the hand is not turned
  },                                                          // weapon = the master's own weapon part: the target's weapon hand is turned to point a hand-fit weapon the way this part points
  hide: ['SlashFX', 'Arrow'],        // parts drawn invisible, as in XANIMS
  hold: -90,                         // the hand-fit angle (= W_BASE.ang in js/weapons.js, which loads later)
};
// The default cast (GAME_DESIGN 12, Motions): the staff raised slightly toward the enemy and held while the projectile leaves (at the middle), then back. No Body move and no lean: the start pose (the end of the Warden's slash hold) tilts the Body 7 degrees forward, so every key stands it back up (Body ang 7 = upright as in idle). Same units as XANIMS (x forward, y up, ang counter-clockwise).
const UP = { Body: { ang: 7 } };
const CAST = { len: 300, keys: [
  { t: 0, p: UP },
  { t: 100, p: { 'Left Arm': { y: 4, ang: 10 }, 'Left Hand': { ang: 4 }, Body: UP.Body } },
  { t: 150, p: { 'Left Arm': { y: 6, ang: 15 }, 'Left Hand': { ang: 6 }, Body: UP.Body } },
  { t: 230, p: { 'Left Arm': { y: 6, ang: 15 }, 'Left Hand': { ang: 6 }, Body: UP.Body } },
  { t: 300, p: UP },
] };
{ const [src] = RETARGET.masters.cast.from;
  if (Rig.baseAt(src) != null) Rig.derive(src, 'cast', { len: CAST.len, hide: RETARGET.hide, from: 'attack', at: Rig.baseAt(src), keys: CAST.keys.map(q => { const p = {}, k = Math.round(Rig.box(src)[2] / 250 * 100) / 100; for (const n in q.p) { const d = Object.assign({}, q.p[n]); if (d.x) d.x *= k; if (d.y) d.y *= k; p[n] = d; } return { t: q.t, p }; }) }); }
for (const id in RIGS) {
  if (Rig.baseAt(id) == null) continue;
  for (const m in RETARGET.masters) {
    const { from: [src, an], weapon } = RETARGET.masters[m], own = RIGS[id].anims[m];
    if (id === src || RIGS[src].type !== RIGS[id].type || (own && !own.der)) continue;     // the master itself, another type, or the rig's own packed motion
    Rig.retarget(src, an, id, m, { hide: RETARGET.hide, weapon, hold: RETARGET.hold });
  }
}
