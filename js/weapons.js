// Weapon art data: the sheets of the weapon pack, which design the game uses per family, and the fit numbers (grip, angle, size) that put a weapon in a hero's hand.
// Classic script, loaded after js/gear.js and before js/adventure.js. Only data and small helpers run at load; the debug fit screen is js/fit.js.
// Rules are in GAME_DESIGN 12 (weapon art, defaults and exceptions); sheets are made by tools/pack_weapons.py into assets/weapons/<family>.png.

// One sheet per family: a grid, column = image - 1, row = design - 1, every cell w x h. cols = how many of the 5 images are packed (the ladder: image = starting rarity + 1).
const WPACK = {
  sword:  { w: 317, h: 118, cols: 2, rows: 8, name: 'Sword' },  saber: { w: 310, h: 119, cols: 2, rows: 8, name: 'Saber' },
  axe:    { w: 296, h: 120, cols: 2, rows: 8, name: 'Axe' },    cudgel: { w: 319, h: 119, cols: 2, rows: 8, name: 'Cudgel' },
  spear:  { w: 317, h: 92,  cols: 2, rows: 8, name: 'Spear' },  dagger: { w: 229, h: 106, cols: 2, rows: 8, name: 'Dagger' },
  bow:    { w: 90,  h: 222, cols: 2, rows: 8, name: 'Bow' },    staff: { w: 400, h: 128, cols: 2, rows: 8, name: 'Staff' },
  shield: { w: 160, h: 160, cols: 2, rows: 8, name: 'Shield' },
};
const WFAMS = Object.keys(WPACK);

// Which rig part a hero's weapon replaces (`part`), which part it hangs on (`at`: the hand that holds the weapon in the rig),  what that part really is (`tag`: the part names say "Sword" for everything, so the type is a tag set in the fit screen),
// and the parts that go away when another family is held (the Archer's arrow).
const WRIG = {
  ranger1: { part: 'Bow',   at: 'Left Hand', tag: 'bow',   hide: ['Arrow'] },
  ranger2: { part: 'Bow',   at: 'Left Hand', tag: 'bow',   hide: ['Arrow'] },
  ranger3: { part: 'Sword', at: 'Left Hand', tag: 'spear', hide: [] },
};

// The design (1..8) of each family that the game uses (Arc 1). The fit screen can change it; the export prints the new table.
const WDESIGN = { sword: 1, saber: 1, axe: 1, cudgel: 1, spear: 1, dagger: 1, bow: 1, staff: 1, shield: 1 };

// Fit numbers. gx, gy = the grip point on the weapon picture (0..1 from the top-left corner), which sits on the rig's weapon pivot (the hand);
// the weapon hangs on the hand part, whose origin is the hand's top-left corner, so x, y = 64, 64 is the middle of the hand; ang = degrees added to the hand's own angle (counter-clockwise; the hands are turned about 90, so -90 points a horizontal weapon forward); len = the long side of the weapon in design units (the hero is about 250 tall);
// flip = 1 mirrors the picture; x, y = a nudge of the hand in design units (y down); top = 1 draws the weapon in front of the whole hero, 0 in the weapon part's own place in the rig's order.
// Layers, the most specific wins: base -> family default (WFAM) -> WFIT.fam -> WFIT.des['family:design'] -> WFIT.rig['hero:family'] -> WFIT.rigdes['hero:family:design'].
const W_BASE = { gx: .1, gy: .5, ang: -90, len: 300, flip: 0, x: 64, y: 64, top: 1 };
const WFAM = {
  sword: { len: 380 }, saber: { len: 360 }, axe: { len: 300 }, cudgel: { len: 330 }, spear: { len: 460, gx: .15 }, dagger: { len: 230 },
  bow: { len: 320, gx: .5, gy: .5 }, staff: { len: 400 }, shield: { len: 150, gx: .5, gy: .5 },
};
const WFIT = { fam: {}, des: {}, rig: {}, rigdes: {} };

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
  const f = weaponFit(rig, fam, d), c = weaponCell(fam, d, imgIdx);
  return Object.assign({ name: wr.part, at: wr.at, hide: fam === 'bow' ? [] : wr.hide }, c, f, extra || {});
}
