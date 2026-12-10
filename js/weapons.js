// Weapon art data: the sheets of the weapon pack, which design the game uses per family, and the fit numbers (grip, angle, size) that put a weapon in a hero's hand.
// Classic script, loaded after js/gear.js and before js/adventure.js. Only data and small helpers run at load; the debug fit screen is js/fit.js.
// Rules are in GAME_DESIGN 12 (weapon art, defaults and exceptions); sheets are made by tools/pack_weapons.py into assets/weapons/<family>.png.

// The cells are the rigs' STANDARD weapon boxes (held melee weapons 400 x 128 with the hilt at the left end, bows 200 x 320), so a weapon replaces a rig's own weapon part by a plain image swap (tools/pack_weapons.py).
// One sheet per family: a grid, column = image - 1, row = design - 1, every cell w x h. `box` = the standard box a wider cell extends on its tip side (the spear's 512 cell holds 470 px spears; the left 400 x 128 lines up with the box), so it still swaps in.
// cols = how many images are packed: 4 = Common, Rare, Epic, Legendary (the ladder: image = starting rarity + 1; the 5th, Mythic, is a placeholder and not packed).
const WPACK = {
  sword:  { w: 400, h: 128, cols: 4, rows: 8, name: 'Sword' },  saber: { w: 400, h: 128, cols: 4, rows: 8, name: 'Saber' },
  axe:    { w: 400, h: 128, cols: 4, rows: 8, name: 'Axe' },    cudgel: { w: 400, h: 128, cols: 4, rows: 8, name: 'Cudgel' },
  spear:  { w: 512, h: 128, box: [400, 128], cols: 4, rows: 8, name: 'Spear' },  dagger: { w: 400, h: 128, cols: 4, rows: 8, name: 'Dagger' },
  bow:    { w: 200, h: 320, cols: 4, rows: 8, name: 'Bow' },    staff: { w: 400, h: 128, cols: 4, rows: 8, name: 'Staff' },
  shield: { w: 160, h: 160, cols: 4, rows: 8, name: 'Shield' },
};
const WFAMS = Object.keys(WPACK);
// the motion a weapon family plays on any humanoid rig (GAME_DESIGN 12, Motions); the shield has none. The fit screen's "Weapon motion" chip uses it, and so will the attack once it follows the weapon.
const WMOTION = { sword: 'slash', axe: 'slash', dagger: 'slash', saber: 'slash', cudgel: 'slash', spear: 'thrust', bow: 'draw', staff: 'cast' };

// Which rig part a hero's weapon replaces (`part`, whose picture has the size `box`: a weapon whose sheet cell has the same size SWAPS in as it is, no numbers needed; any other weapon is hung on the hand with the fit numbers below), which part it hangs on (`at`: the hand that holds the weapon in the rig),  what that part really is (`tag`: the part names say "Sword" for everything, so the type is a tag set in the fit screen),
// and the parts that go away when another family is held (the Archer's arrow).
const WRIG = {
  ranger1: { part: 'Bow',   box: [200, 320], at: 'Left Hand', tag: 'bow',   hide: ['Arrow'] },
  ranger2: { part: 'Bow',   box: [200, 320], at: 'Left Hand', tag: 'bow',   hide: ['Arrow'] },
  ranger3: { part: 'Sword', box: [400, 128], at: 'Left Hand', tag: 'spear', hide: [], slashAt: [9, 151] },
};
// `slashAt` (rigs that have a SlashFX part): the rig point the slash is scaled about when a shorter or longer weapon is held = the weapon hand at rest (design units).
const W_SLASH_REF = 360;      // the drawn weapon length (px) that the rig's own slash was made for = a sword

// The design (1..8) of each family that the game uses (Arc 1). The fit screen can change it; the export prints the new table.
const WDESIGN = { sword: 1, saber: 1, axe: 1, cudgel: 1, spear: 1, dagger: 1, bow: 1, staff: 1, shield: 1 };

// Fit numbers. gx, gy = the grip point on the weapon picture (0..1 from the top-left corner), which sits on the rig's weapon pivot (the hand);
// the weapon hangs on the hand part, whose origin is the hand's top-left corner, so x, y = 64, 64 is the middle of the hand; ang = degrees added to the hand's own angle (counter-clockwise; the hands are turned about 90, so -90 points a horizontal weapon forward); len = the long side of the weapon in design units (the hero is about 250 tall);
// flip = 1 mirrors the picture; x, y = a nudge of the hand in design units (y down); top = 1 draws the weapon in front of the whole hero, 0 in the weapon part's own place in the rig's order.
// Layers, the most specific wins: base -> family default (WFAM) -> WFIT.fam -> WFIT.des['family:design'] -> WFIT.rig['hero:family'] -> WFIT.rigdes['hero:family:design'].
// hand = 1 forces the hand fit even where the weapon would swap in (an exception).
const W_BASE = { gx: .02, gy: .52, ang: -90, len: 400, flip: 0, x: 64, y: 64, top: 1, hand: 0, dx: 0 };      // the standard melee box: the hilt is at (.02, .52) and the box is drawn 1:1
const WFAM = {
  // HOLD: the hand must grip the middle of the grip, not the guard. Every held melee family uses the sword's grip (middle at x 43 of the 400 box) except the saber (36) and the spear (gripped 80 in: the packer puts its butt at 28, as on the Warden's own spear, so the butt sits 52 px behind the hand and shows a little below it, wanted).
  // hand-fit weapons put that point on the hand (gx = grip / 400); a swapped weapon (the Warden) is moved along by dx = 80 - grip, because his hand sits 80 px along the part (the rig's own spear: dx 0).
  sword: { gx: .11, dx: 37 }, axe: { gx: .11, dx: 37 }, cudgel: { gx: .11, dx: 37 }, dagger: { gx: .11, dx: 37 }, staff: { gx: .11, dx: 37 },
  saber: { gx: .09, dx: 44 }, spear: { gx: .156, len: 512 },      // spear: grip 80 px in of its 512 cell, drawn 1:1
  bow: { gx: .68, gy: .5, len: 320 },        // the bow box: the grip is at (137, 160) of 200 x 320
  // the shield is an OFF-HAND item: it hangs on the rig's rear Right Hand, in front of everything, and replaces no weapon part. The numbers are copied from the Valkyrie rig (her Shield part, 160 x 160, pivot at the top-left,
  // measured against her Right Hand in her idle pose: x -42.6, y 14.5 in the hand's own axes, turned 19.1 degrees); the hero rigs have the same hand layout.
  shield: { gx: 0, gy: 0, len: 160, ang: 19.1, x: -42.6, y: 14.5, hand: 1, top: 1, at: 'Right Hand' },
};
const WFIT = {
  fam: {
    bow: { gx: 0.49, gy: 0.51, hand: 0, top: 0 },
    sword: { top: 0 },
    dagger: { top: 0 },
  },
  des: {},
  rig: {},
  rigdes: {},
};

// ---- numbers made in the fit screen are kept in this browser until they are exported into the lists above ----
const WKEY = 'wanderblade_wfit';
function wSave() { try { localStorage.setItem(WKEY, JSON.stringify({ fit: WFIT, design: WDESIGN, tag: Object.fromEntries(Object.keys(WRIG).map(k => [k, WRIG[k].tag])) })); } catch (e) {} }
function wLocalClear() { try { localStorage.removeItem(WKEY); } catch (e) {} }
(function wLoad() {
  let o; try { o = JSON.parse(localStorage.getItem(WKEY) || 'null'); } catch (e) {}
  if (!o) return;
  for (const l of ['fam', 'des', 'rig', 'rigdes']) Object.assign(WFIT[l], (o.fit || {})[l] || {});
  for (const f in o.design || {}) if (WPACK[f]) WDESIGN[f] = o.design[f];
  for (const r in o.tag || {}) if (WRIG[r] && WPACK[o.tag[r]]) WRIG[r].tag = o.tag[r];
})();

// the fit of family fam, design d on hero rig `rig` (rig may be null: no hero exceptions)
function weaponFit(rig, fam, d) {
  const out = Object.assign({}, W_BASE, WFAM[fam] || {}, WFIT.fam[fam], WFIT.des[fam + ':' + d]);
  if (rig) Object.assign(out, WFIT.rig[rig + ':' + fam], WFIT.rigdes[rig + ':' + fam + ':' + d]);
  return out;
}

// the picture of a design: the sheet and the cell (image index 0..cols-1; a bigger index uses the last packed image)
const WSHEETS = {};
function weaponSheet(fam) {
  return WSHEETS[fam] || (WSHEETS[fam] = Object.assign(new Image(), { onerror() { console.warn('Weapon sheet missing: ' + fam); }, src: 'assets/weapons/' + fam + '.png?v=' + VER }));
}
function weaponCell(fam, d, imgIdx) {
  const p = WPACK[fam], c = Math.min(Math.max(imgIdx | 0, 0), p.cols - 1), r = Math.min(Math.max(d, 1), p.rows) - 1;
  return { img: weaponSheet(fam), sx: c * p.w, sy: r * p.h, sw: p.w, sh: p.h };
}
// the weapon of a gear item: its family, the design the game uses for it, and the image of its STARTING rarity (0 Common .. 4 Mythic; the placeholder ladder)
function weaponArt(itemId, origin) {
  const g = GEAR[itemId], fam = g && g.fam; if (!fam || !WPACK[fam]) return null;
  return Object.assign({ fam, design: WDESIGN[fam] }, weaponCell(fam, WDESIGN[fam], origin || 0));
}
// the object Rig.draw takes as its last argument: draws the weapon in place of the hero's weapon part. extra = { always, mark }.
function weaponSpec(rig, fam, d, imgIdx, extra) {
  const wr = WRIG[rig]; if (!wr || !WPACK[fam]) return null;
  const f = weaponFit(rig, fam, d), c = weaponCell(fam, d, imgIdx), p = WPACK[fam];
  const off = fam === 'shield';                                          // the off-hand item: hangs on the other hand, no rig part is replaced
  const bx = p.box || [p.w, p.h], swap = !off && !f.hand && bx[0] === wr.box[0] && bx[1] === wr.box[1];          // same box as the rig's own part: a plain image swap
  const L = ((WLEN[fam] || [])[d - 1] || [])[c.sx / p.w], slash = off || fam === 'bow' || !L ? 0 : Math.min(1.15, Math.max(.6, L * (swap ? 1 : f.len / Math.max(p.w, p.h)) / W_SLASH_REF));    // the slash follows the drawn length
  return Object.assign({ name: off ? null : wr.part, at: wr.at, hide: swap || off || fam === 'bow' ? [] : wr.hide, swap, ext: p.w / bx[0], slash, slashAt: wr.slashAt }, c, f, extra || {});
}
