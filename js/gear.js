// Gear: the item list, rarity, the stat maths and the equipment bag operations (add, equip, unequip, merge, move from the loot bag).
// The Equip tab's gear screen (slots, bag grid, the item window) is in js/equip.js.
// Classic script, loaded after js/statmods.js and BEFORE js/adventure.js: heroBase() calls gearApply while the page loads, so this file must exist by then.
// Only the data below runs at load; everything that reads S, T, run or hero() runs later, from handlers and the run. Numbers are placeholders (rules in GAME_DESIGN 12).

const GSLOTS = ['weapon', 'off', 'head', 'armor', 'boots', 'acc'];
const GSLOT_NAME = { weapon: 'Weapon', off: 'Off-hand', head: 'Head', armor: 'Armor', boots: 'Boots', acc: 'Accessory' };
const GSLOT_IC = { weapon: 'sword', off: 'shield', head: 'head', armor: 'armor', boots: 'boots', acc: 'acc' };      // the faint icon of an empty slot
const GRAR = ['common', 'rare', 'epic', 'legendary'];          // rarity r = 0..3, the names and colors are the card rarities (RARITY in cards.js); Mythic gear is hand-made and not built
const GMERGE = [3, 4, 5];                                      // copies of the SAME item at rarity r that merge into rarity r + 1; Legendary does not merge
const GMAIN_MUL = [1, 1.5, 2, 2.5];                            // the main stat grows with rarity; the extras are fixed per item and switch on one per rarity step (Rare 1, Epic 2, Legendary 3)
const GARC_MUL = [1, 1.5, 2, 2.5];                             // the gear tier of an arc; an item of a later arc than the last entry uses the last one (frozen)

// How each stat is given. pct = a share of the hero's BASE stat (before upgrades), added into the total as a flat amount; pts = percentage points added to the stat;
// blk = a blocked share, combined with the upgrades and cards by diminishing returns (it raises both Physical and Magical DEF).
const GSTAT = {
  atk: { n: 'ATK', k: 'pct' }, maxhp: { n: 'HP', k: 'pct' }, spd: { n: 'Speed', k: 'pct' },
  def: { n: 'DEF', k: 'blk' },
  crit: { n: 'Crit', k: 'pts' }, critDmg: { n: 'Crit dmg', k: 'pts' }, ppen: { n: 'Phys Pen', k: 'pts' }, mpen: { n: 'Magic Pen', k: 'pts' }, combo: { n: 'Combo', k: 'pts' },
  dodge: { n: 'Evasion', k: 'pts' }, acc: { n: 'Accuracy', k: 'pts' }, resil: { n: 'Resilience', k: 'pts' }, block: { n: 'Block', k: 'pts' }, steal: { n: 'Lifesteal', k: 'pts' }, thorns: { n: 'Thorns', k: 'pts' },
};

// slot, fam (weapons and off-hands: the family a hero must be allowed to use; head / armor / boots / accessories fit every hero), ic = icon file in assets/items/gear/,
// arc = its gear tier, main = [stat, Common amount], ex = three extras [stat, amount]; the first `r` of them are on at rarity r.
const GEAR = {
  short_bow:       { name: 'Short Bow',        slot: 'weapon', fam: 'bow',    ic: 'bow',     arc: 0, main: ['atk', .06],   ex: [['crit', .01],  ['critDmg', .04], ['ppen', .02]] },
  throwing_knives: { name: 'Throwing Knives',  slot: 'weapon', fam: 'dagger', ic: 'dagger',  arc: 0, main: ['atk', .06],   ex: [['combo', .02], ['crit', .01],    ['acc', .02]] },
  iron_sword:      { name: 'Iron Sword',       slot: 'weapon', fam: 'sword',  ic: 'sword',   arc: 0, main: ['atk', .06],   ex: [['block', .01], ['ppen', .02],    ['crit', .01]] },
  wood_shield:     { name: 'Wooden Shield',    slot: 'off',    fam: 'shield', ic: 'shield',  arc: 0, main: ['def', .004],  ex: [['block', .01], ['resil', .02],   ['thorns', .02]] },
  leather_quiver:  { name: 'Leather Quiver',   slot: 'off',    fam: 'quiver', ic: 'quiver',  arc: 0, main: ['critDmg', .03], ex: [['crit', .01], ['ppen', .02],    ['acc', .02]] },
  lucky_charm:     { name: 'Lucky Charm',      slot: 'off',    fam: 'charm',  ic: 'charm',   arc: 0, main: ['crit', .01],  ex: [['dodge', .01], ['critDmg', .02], ['combo', .01]] },
  leather_cap:     { name: 'Leather Cap',      slot: 'head',   ic: 'head',   arc: 0, main: ['maxhp', .04], ex: [['def', .002], ['resil', .02], ['dodge', .01]] },
  iron_helm:       { name: 'Iron Helm',        slot: 'head',   ic: 'head',   arc: 0, main: ['maxhp', .05], ex: [['def', .003], ['block', .01], ['resil', .02]] },
  leather_vest:    { name: 'Leather Vest',     slot: 'armor',  ic: 'armor',  arc: 0, main: ['def', .005],  ex: [['maxhp', .03], ['dodge', .01], ['spd', .01]] },
  chain_shirt:     { name: 'Chain Shirt',      slot: 'armor',  ic: 'armor',  arc: 0, main: ['def', .006],  ex: [['maxhp', .04], ['block', .01], ['resil', .01]] },
  worn_boots:      { name: 'Worn Boots',       slot: 'boots',  ic: 'boots',  arc: 0, main: ['spd', .02],   ex: [['dodge', .01], ['acc', .02], ['maxhp', .02]] },
  sturdy_boots:    { name: 'Sturdy Boots',     slot: 'boots',  ic: 'boots',  arc: 0, main: ['spd', .015],  ex: [['maxhp', .03], ['def', .002], ['dodge', .01]] },
  copper_ring:     { name: 'Copper Ring',      slot: 'acc',    ic: 'acc',    arc: 0, main: ['crit', .01],  ex: [['critDmg', .03], ['combo', .01], ['steal', .01]] },
  bone_amulet:     { name: 'Bone Amulet',      slot: 'acc',    ic: 'acc',    arc: 0, main: ['steal', .01], ex: [['thorns', .02], ['maxhp', .03], ['dodge', .01]] },
};

// the stats an item gives at rarity r: [{ stat, v }]
function gearStats(id, r) {
  const d = GEAR[id], am = GARC_MUL[Math.min(d.arc, GARC_MUL.length - 1)];
  const out = [{ stat: d.main[0], v: d.main[1] * GMAIN_MUL[r] * am }];
  for (let i = 0; i < r && i < d.ex.length; i++) out.push({ stat: d.ex[i][0], v: d.ex[i][1] * am });
  return out;
}
const gearPct = v => Math.round(v * 1000) / 10;
const gearLines = (id, r) => gearStats(id, r).map(s => '+' + gearPct(s.v) + '% ' + GSTAT[s.stat].n + (GSTAT[s.stat].k === 'blk' ? ' blocked' : ''));
const gearRar = r => RARITY[GRAR[r]];                          // { name, color, ... }
const gearLootId = (id, r) => 'g_' + id + '_' + r;
const gearFams = h => (h.fams || []).concat((ROLES[h.role] || {}).shield ? ['shield'] : []);      // the families a hero may use: his own list, and the shield when his role holds one
const gearUse = (h, id) => !GEAR[id].fam || gearFams(h).includes(GEAR[id].fam);

// In the loot bag gear is an entry of kind 'gear' (one per item and rarity), so it stacks and shows like any loot but has no sell / scrap / discard.
for (const id in GEAR) for (let r = 0; r < GRAR.length; r++) {
  LOOT[gearLootId(id, r)] = { name: GEAR[id].name + ' (' + gearRar(r).name + ')', icon: 'assets/items/gear/' + GEAR[id].ic + '.svg', kind: 'gear', gear: { id, r },
    info: GSLOT_NAME[GEAR[id].slot] + (GEAR[id].fam ? ' · ' + GEAR[id].fam : '') + '. Moves to your equipment when the run ends.<br>' + gearLines(id, r).join('<br>') };
}

// Adds the equipped gear of hero h to p (his stats after upgrades); b0 = his base stats before upgrades. Called at the end of heroBase().
function gearApply(p, h, b0) {
  const eq = (S.gear && S.gear.eq[h.id]) || {}, blk = [];
  for (const sl of GSLOTS) {
    const it = eq[sl]; if (!it || !GEAR[it.id]) continue;
    for (const { stat, v } of gearStats(it.id, it.r)) {
      const k = GSTAT[stat].k;
      if (k === 'pct') { if (stat === 'atk') { p.atk += b0.atk * v; p.mp += b0.mp * v; } else p[stat] += b0[stat] * v; }      // ATK also raises Magic Power, like the ATK upgrade
      else if (k === 'pts') p[stat] = (p[stat] || 0) + v;
      else blk.push(v);
    }
  }
  if (blk.length) {          // blocked share: 1 - (1 - upgrades) x (1 - gear), turned back into DEF points of this arc's K
    const g = 1 - blk.reduce((a, v) => a * (1 - v), 1), K = kNow();
    for (const k of ['def', 'mdef']) { const s = p[k] / (p[k] + K), s2 = 1 - (1 - s) * (1 - g); p[k] = s2 / (1 - s2) * K; }
  }
}

// ---------- the equipment bag: S.gear = { bag: [{ id, r, n }], eq: { heroId: { weapon: { id, r }, ... } } } ----------
// T.EQUIP_SLOTS stacks, T.EQUIP_STACK per stack. Gear can only be changed between runs (no run active).
const GEAR_LOCK = 'Gear can only be changed between runs.', GEAR_FULL = 'Your equipment bag is full.';
function gearAdd(id, r, n) {                    // returns how many fit
  let put = 0;
  while (put < n) {
    let s = S.gear.bag.find(s => s.id === id && s.r === r && s.n < T.EQUIP_STACK);
    if (!s) { if (S.gear.bag.length >= T.EQUIP_SLOTS) break; s = { id, r, n: 0 }; S.gear.bag.push(s); }
    s.n++; put++;
  }
  return put;
}
function gearTake(i, n = 1) { const s = S.gear.bag[i]; s.n -= n; if (s.n <= 0) S.gear.bag.splice(i, 1); }
// the three actions return '' when they worked, else the text to show
function gearEquip(h, i) {                      // bag stack i onto hero h; what was in that slot goes back to the bag
  if (run) return GEAR_LOCK;
  const s = S.gear.bag[i]; if (!s) return '';
  if (!gearUse(h, s.id)) return h.name + ' cannot use this.';
  const it = { id: s.id, r: s.r }, eq = S.gear.eq[h.id] = S.gear.eq[h.id] || {}, sl = GEAR[s.id].slot, old = eq[sl];
  gearTake(i);
  if (old && !gearAdd(old.id, old.r, 1)) { gearAdd(it.id, it.r, 1); return GEAR_FULL; }
  eq[sl] = it; return '';
}
function gearUnequip(h, sl) {
  if (run) return GEAR_LOCK;
  const eq = S.gear.eq[h.id] || {}, it = eq[sl]; if (!it) return '';
  if (!gearAdd(it.id, it.r, 1)) return GEAR_FULL;
  delete eq[sl]; return '';
}
function gearMerge(i) {                         // GMERGE[r] copies of the same item and rarity become one of the next rarity
  if (run) return GEAR_LOCK;
  const s = S.gear.bag[i]; if (!s || GMERGE[s.r] == null || s.n < GMERGE[s.r]) return '';
  const id = s.id, r = s.r, need = GMERGE[r];
  gearTake(i, need);
  if (!gearAdd(id, r + 1, 1)) { gearAdd(id, r, need); return GEAR_FULL; }
  return '';
}
// When a run ends (win, defeat, abandon) the gear of the loot bag moves to the equipment bag. What does not fit stays in the loot bag. Returns a note (html) for the end window, '' when everything moved.
// A Boss Challenge moves nothing.
function gearHome() {
  if (chal || !S.loot.some(s => LOOT[s.id] && LOOT[s.id].kind === 'gear')) return '';
  let left = 0;
  for (const s of S.loot) { const f = LOOT[s.id]; if (!f || f.kind !== 'gear') continue; s.n -= gearAdd(f.gear.id, f.gear.r, s.n); left += s.n; }
  S.loot = S.loot.filter(s => s.n > 0); renderLoot(); if (typeof renderGear === 'function') renderGear(); save();
  return left ? '<br>' + left + ' gear stays in your loot bag: your equipment bag is full.' : '';
}

// ---------- drops (the adventure) ----------
// Rarity weights (Common, Rare, Epic, Legendary) by arc; an arc past the last row uses the last row. The item is picked evenly from the items of the newest gear tier that exists (GEAR_TOP).
const GEAR_DROP = [[95, 5, 0, 0], [89, 10, 1, 0], [75, 20, 5, 0], [59, 30, 10, 1], [43, 40, 15, 2], [27, 50, 20, 3], [16, 60, 20, 4], [0, 75, 20, 5]];      // Arc 1..8; Arc 9 and later repeat Arc 8 for now (to be decided)
const GEAR_TOP = Math.max(...Object.values(GEAR).map(d => d.arc));
function rollGear(arc) {          // one random piece of gear for an arc: { id, r }
  const w = GEAR_DROP[Math.min(arc, GEAR_DROP.length - 1)], pool = Object.keys(GEAR).filter(id => GEAR[id].arc === Math.min(arc, GEAR_TOP));
  let x = Math.random() * w.reduce((a, b) => a + b, 0), r = 0; for (; r < w.length - 1; r++) if ((x -= w[r]) < 0) break;
  return { id: pool[Math.floor(Math.random() * pool.length)], r };
}
function findGear(p) {            // a piece of gear with chance p into the loot bag; returns the log text, '' when nothing dropped (a Boss Challenge drops nothing)
  if (chal || Math.random() >= p) return '';
  const g = rollGear(S.arc), put = addLoot(gearLootId(g.id, g.r), 1);
  if (put) Scene.float('+gear', gearRar(g.r).color, 'hero');
  return put ? 'You found ' + GEAR[g.id].name + ' (' + gearRar(g.r).name + ').' : 'You found gear, but your loot bag is full.';
}
