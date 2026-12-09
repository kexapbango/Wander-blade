// Weapon motions for EVERY humanoid rig (heroes, creatures, future ones): slash, thrust, draw (bow), cast (staff), throw. A rig that already has one packed plays its own; the rest are built at load by Rig.derive (js/rig.js) from one pose of the rig's attack plus the keys below. js/retarget.js then replaces the derived ones on chibi rigs with copies of the masters; tiny rigs keep these.
// Classic script, loaded after js/rigs_creatures.js. Rules: GAME_DESIGN 12 (Animations). Offsets: x = forward, y = up (rig units), ang = degrees, counter-clockwise (a positive Body angle leans back).
// One set of keys for all rigs. Humanoid = the rig's attack has Body, Left Arm and Left Hand (Rig.baseAt); the Boar and the NPCs have none. The start pose is the weapon arm held forward (Rig.baseAt); x / y are scaled by the rig's height / 250.
// The packed attack is the rig's own `draw` (rigs with a Bow part) or `slash` (all others); a packed `throw` is kept.
const XANIMS = {
  // slash: top-to-bottom, 400 ms, the hit lands at the middle: arm down and back, up over the head, down through the front, hold, back
  slash: { len: 400, hide: ['SlashFX', 'Arrow'], keys: [
    { t: 0, p: { 'Left Arm': { x: -20, ang: -55 }, 'Left Hand': { ang: 20 }, Body: { x: -6, ang: 3 } } },
    { t: 110, p: { 'Left Arm': { x: -36, y: 30, ang: 140 }, 'Left Hand': { ang: -45 }, Body: { x: -16, ang: 9 } } },
    { t: 200, p: { 'Left Arm': { x: 10, ang: 5 }, 'Left Hand': { ang: -5 }, Body: { x: 14, ang: -9 } } },
    { t: 300, p: { 'Left Arm': { x: 8, ang: -2 }, Body: { x: 10, ang: -6 } } },
    { t: 400, p: {} },
  ] },
  // spear thrust: as long as the slash (400 ms, the hit lands at the middle): pull back, jab, hold, back
  thrust: { len: 400, hide: ['SlashFX', 'Arrow'], keys: [
    { t: 0, p: {} },
    { t: 130, p: { 'Left Arm': { x: -35, ang: -25 }, 'Left Hand': { ang: 21 }, Body: { x: -12, ang: 4 } } },
    { t: 200, p: { 'Left Arm': { x: 45, ang: 35 }, 'Left Hand': { ang: -27 }, Body: { x: 18, ang: -8 } } },
    { t: 280, p: { 'Left Arm': { x: 40, ang: 32 }, 'Left Hand': { ang: -25 }, Body: { x: 15, ang: -7 } } },
    { t: 400, p: {} },
  ] },
  // bow draw: as quick as the bow shot (300 ms, the arrow leaves at the middle): the front arm holds the bow, the back arm reaches, pulls to the cheek, lets go
  draw: { len: 300, hide: ['SlashFX', 'Arrow'], keys: [
    { t: 0, p: { 'Right Arm': { x: 6, y: 4, ang: 10 } } },
    { t: 100, p: { 'Left Arm': { y: 10, ang: 10 }, 'Left Hand': { ang: -10 }, 'Right Arm': { x: -22, y: 30, ang: 60 }, Body: { x: -4, ang: 3 } } },
    { t: 150, p: { 'Left Arm': { y: 12, ang: 12 }, 'Left Hand': { ang: -12 }, 'Right Arm': { x: -42, y: 38, ang: 70 }, Body: { x: -6, ang: 4 } } },
    { t: 220, p: { 'Left Arm': { y: 10, ang: 10 }, 'Left Hand': { ang: -10 }, 'Right Arm': { x: -18, y: 18, ang: 35 }, Body: { x: -2, ang: 1 } } },
    { t: 300, p: {} },
  ] },
  // staff projectile: as quick as the bow shot (300 ms, the projectile leaves at the middle): raise, point, hold, back
  cast: { len: 300, hide: ['SlashFX', 'Arrow'], keys: [
    { t: 0, p: {} },
    { t: 90, p: { 'Left Arm': { x: -15, ang: 50 }, Body: { ang: 4 } } },
    { t: 150, p: { 'Left Arm': { x: 20, ang: 30 }, 'Left Hand': { ang: -32 }, Body: { ang: -5 } } },
    { t: 220, p: { 'Left Arm': { x: 18, ang: 28 }, 'Left Hand': { ang: -28 }, Body: { ang: -4 } } },
    { t: 300, p: {} },
  ] },
  // throw (only for rigs without a packed one): the weapon arm winds back over the shoulder, snaps forward at the middle (400 ms), follows through
  throw: { len: 400, hide: ['SlashFX', 'Arrow'], keys: [
    { t: 0, p: { 'Left Arm': { x: -20, ang: -40 } } },
    { t: 130, p: { 'Left Arm': { x: -30, y: 20, ang: 85 }, 'Left Hand': { ang: -20 }, Body: { x: -10, ang: 7 } } },
    { t: 200, p: { 'Left Arm': { x: 25, y: 8, ang: 25 }, Body: { x: 14, ang: -8 } } },
    { t: 300, p: { 'Left Arm': { x: 15, y: -4, ang: -15 }, Body: { x: 8, ang: -5 } } },
    { t: 400, p: {} },
  ] },
};
const XNAMES = ['slash', 'thrust', 'draw', 'cast', 'throw'];
for (const id in RIGS) {
  const at = Rig.baseAt(id); if (at == null) continue;
  const an = RIGS[id].anims, k = Math.round(Rig.box(id)[2] / 250 * 100) / 100;
  an[an.attack.tn.includes('Bow') ? 'draw' : 'slash'] = an.attack;
  for (const name of XNAMES) {
    if (an[name]) continue;
    const sp = XANIMS[name], keys = sp.keys.map(q => { const p = {}; for (const part in q.p) { const d = Object.assign({}, q.p[part]); if (d.x) d.x *= k; if (d.y) d.y *= k; p[part] = d; } return { t: q.t, p }; });
    Rig.derive(id, name, { len: sp.len, hide: sp.hide, keys, from: 'attack', at });
  }
}
