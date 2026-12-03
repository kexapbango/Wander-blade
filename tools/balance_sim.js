// !!! OUTDATED (Step 4d-5): this sim no longer matches the game (roles, specials, crit damage, burn/poison, crowd control, arc skills, Shadow Step knives, Iron Resolve rules changed). Do not trust its numbers. The user wants it rebuilt after gear is added.
// Headless balance test: uses the REAL data (data.js, cards.js) and a copy of the combat formulas from adventure.js (no animation, no waits).
// Run: node tools/balance_sim.js [N]     (cards are NOT included; hero builds are base / mid / max upgrades)
const fs = require('fs'), vm = require('vm');
const N = +process.argv[2] || 3000;
const src = fs.readFileSync(__dirname + '/../js/data.js', 'utf8') + fs.readFileSync(__dirname + '/../js/cards.js', 'utf8') + `
const rnd = (a, b) => a + Math.random() * (b - a);
if (TUNE.val) Object.assign(ALLIES.valkyrie, TUNE.val);
if (TUNE.boss0) Object.assign(STAGES[0].boss, TUNE.boss0);
const reduce = (atk, def, pen) => { const d = Math.max(0, def * (1 - pen)); return atk * (1 - d / (d + 60)); };   // T.DEF_K 60
const reduceT = (atk, pd, md, type, pen) => type === 'mag' ? reduce(atk, md, pen) : type === 'hyb' ? (reduce(atk, pd, pen) + reduce(atk, md, pen)) / 2 : reduce(atk, pd, pen);
const XP_MUL = 1.5, xpNeed = lv => 15 + lv * 10;
function build(h, lv) {            // lv = {core, spec, ab}  (levels switched on)
  const p = Object.assign({}, HERO_BASE, h.base);
  for (const k in UP_CORE) { const c = UP_CORE[k], n = Math.min(lv.core, c.max);
    if (c.hybrid) { p.def *= 1 + c.per * n; p.mdef *= 1 + c.per * n; } else p[c.stat] *= 1 + c.per * n; }
  if (h.atkDef) { const a = Math.min(lv.core, UP_CORE.atk.max); p.def += h.atkDef * a; p.mdef += h.atkDef * a; }   // Blade Warden
  for (const k of h.sp || []) UP_SPECIAL[k].f(p, Math.min(lv.spec, UP_SPECIAL[k].max));
  if (h.ab && lv.ab) UP_ABILITY[h.ab].f(p, lv.ab);   // ab 0 = no ability (for the ability-value test)
  p.maxhp = Math.round(p.maxhp); p.dodge = Math.min(.55, p.dodge); return p;
}
function makeEnemy(key, kind, a, day) {
  const d = ENEMIES[key], el = kind === 'elite', tr = 1 + .8 * Math.floor(a / STAGES.length);
  const hm = (1 + .1 * (day - 1)) * (el ? 1.5 : 1) * tr, am = (1 + .06 * (day - 1)) * (el ? 1.25 : 1) * tr;
  return { hp: Math.round(d.hp * hm), atk: d.atk * am, def: (d.def || 0) * tr, mdef: (d.mdef == null ? d.def || 0 : d.mdef) * tr, dtype: d.dtype || 'phys', combo: d.combo || 0, xp: Math.round(d.xp * (el ? 2 : 1) * tr * XP_MUL), coin: d.coin * (el ? 2 : 1) * tr };
}
function makeBoss(a) { const b = STAGES[a % STAGES.length].boss, tr = 1 + .8 * Math.floor(a / STAGES.length);
  return { hp: Math.round(b.hp * tr), atk: b.atk * tr, def: (b.def || 0) * tr, mdef: (b.mdef == null ? b.def || 0 : b.mdef) * tr, dtype: b.dtype || 'phys', combo: b.combo || 0, abil: b.abil || null, maxhp: Math.round(b.hp * tr), xp: Math.round(b.xp * tr * XP_MUL), coin: b.coin * tr }; }
// one fight; s = {hp} is the hero's current HP (mutated). returns true if the hero won.
const CNT = { turns: 0, hero: 0, enemy: 0, down: 0 };   // counters for the FIGHT LENGTH section
function fight(p, s, e, ally) {          // ally = an ALLIES id (Step 3.10a team model: it hits once per round, the enemy picks targets by threat, the Warden's Guard)
  const st = { attacks: 0, resolve: 0, t: 0, streak: 0, counter: false, hitTaken: false, dot: null, stun: 0, slowK: 0, slowLeft: 0 };
  const SK = typeof SKILLS !== 'undefined' ? SKILLS : {}, sk = p.sk || {};     // Step 4 prep: skill cards (SKILLS in cards.js), p.sk = {id: level}
  const b = e.base = { maxhp: e.maxhp, atk: e.atk, def: e.def || 0, mdef: e.mdef == null ? e.def || 0 : e.mdef };
  const al = ally ? (d => { const en = d.of === 'enemy'; return { d, hp: Math.round((en ? b.maxhp : p.maxhp) * d.hp), atk: (en ? b.atk : p.atk) * d.atk, df: en ? b.def * d.def : d.def, mdf: en ? b.mdef * d.mdef : d.mdef, down: false }; })(ALLIES[ally]) : null;
  const hit = free => { CNT.hero++;
    let atk = p.atk * (p.berserk && s.hp < p.maxhp * .5 ? 1 + p.berserk : 1), charged = false;
    if (p.resolve) atk *= 1 + Math.min(p.resolve.cap, p.resolve.k * Math.max(0, Math.max(p.def, p.mdef) + st.resolve * p.resolve.def - p.resolve.from));
    if (free) atk *= free.mul; else { st.attacks++;
      if (p.triple && st.attacks % 3 === 0) atk *= 1 + p.triple;
      if (p.fresh && st.t < 2) atk *= 1 + p.fresh;
      if (p.counterStance && st.counter) { atk *= 1 + p.counterStance; st.counter = false; }
      if (p.momentum) atk *= 1 + p.momentum * Math.min(10, st.attacks - 1);     // Momentum: each attack in a fight hits harder than the last
      if (p.opening && st.attacks === 1) atk *= 1 + p.opening;
      if (p.eagle && st.attacks % p.eagle.n === 0) { charged = true; atk *= 1 + p.eagle.mul; } }
    const crit = charged || Math.random() < p.crit; if (crit) atk *= p.critDmg;
    const tg = mins.find(m => m.hp > 0) || e, dmg = Math.max(1, Math.round(reduceT(atk * rnd(.9, 1.1), tg.def, tg.mdef, p.atype, p.ppen) * (p.execute && tg === e && e.hp < e.maxhp * .5 ? 1 + p.execute : 1))); tg.hp -= dmg;
    if (p.steal) s.hp = Math.min(p.maxhp, s.hp + dmg * p.steal);
    if (!free) { if (crit) for (const id in sk) { const d = SK[id]; if (d && d.trig.crit) cast(id); }
      for (const id in sk) { const d = SK[id]; if (d && d.trig.atk && st.attacks % d.trig.atk === 0) cast(id); } }
  };
  const mins = []; e.minUsed = 0;
  const cast = id => { const d = SK[id], lv = sk[id], m = 1 + (d.up == null ? .2 : d.up) * (lv - 1), tg = mins.find(x => x.hp > 0) || e;     // one skill cast (magic by default, no crit; skills hit a living minion first like everyone)
    if (d.mul) { const ig = 1 - (d.ign || 0); for (let i = 0; i < (d.times || 1); i++) { const dm = Math.max(1, Math.round(reduceT(p.atk * d.mul * m * rnd(.9, 1.1), tg.def * ig, tg.mdef * ig, d.type || 'mag', 0))); tg.hp -= dm; if (d.drain) s.hp = Math.min(p.maxhp, s.hp + dm * d.drain); } }
    if (d.heal) s.hp = Math.min(p.maxhp, s.hp + p.maxhp * d.heal * m);
    if (d.dot) st.dot = { dmg: e.maxhp * d.dot.pct * m * (e.boss ? .5 : 1), left: d.dot.n };
    if (d.slow) { st.slowK = d.slow.k; st.slowLeft = d.slow.n; }
    if (d.stun) st.stun = Math.max(st.stun, d.stun); };       // the boss's minions (3.10c)
  const enemyHit = (src) => { src = src || e; CNT.enemy++;
    if (al && !al.down) { let r = Math.random() * (p.threat + al.d.threat);
      if ((r -= p.threat) >= 0 && !(p.guard && Math.random() < p.guard)) { al.hp -= Math.max(1, Math.round(reduceT(src.atk * (src.mul || 1) * rnd(.9, 1.1), al.df, al.mdf, src.dtype || 'phys', 0))); if (al.hp <= 0) { al.down = true; CNT.down++; } return; } }
    if (p.parry && Math.random() < p.parry) { hit({ mul: 1 }); return; }     // Parry: avoid the hit and counter for 100% ATK
    if (Math.random() < p.dodge) { if (p.shadow) for (let i = 0; i < p.shadow.knives && e.hp > 0; i++) hit({ mul: p.shadow.mul }); return; }
    const raw = src.atk * (src.mul || 1) * (st.slowLeft > 0 ? 1 - st.slowK : 1) * rnd(.9, 1.1); const rd = p.resolve ? st.resolve * p.resolve.def : 0; const cf = p.cornered && s.hp < p.maxhp * .5 ? 1 + p.cornered : 1; let dmg = reduceT(raw, (p.def + rd) * cf, (p.mdef + rd) * cf, src.dtype || 'phys', 0) * p.dmgTaken;
    if (Math.random() < p.block) dmg *= .5;
    if (p.lastStand && s.hp < p.maxhp * .5) dmg *= 1 - p.lastStand;
    if (!st.hitTaken && p.ironSkin) dmg *= 1 - p.ironSkin; st.hitTaken = true;
    dmg = Math.max(1, Math.round(dmg)); s.hp -= dmg; st.streak = 0; if (p.counterStance) st.counter = true;
    if (p.thorns && e.hp > 0) e.hp -= Math.max(1, Math.round(dmg * p.thorns));
    if (p.resolve && st.resolve < p.resolve.max) st.resolve++;
    if (s.hp > 0 && p.swChance && Math.random() < p.swChance) s.hp = Math.min(p.maxhp, s.hp + Math.round(raw * p.swHeal));
  };
  for (let t = 0; t < 300; t++) { CNT.turns++; st.t = t;
    for (let x = 0; x < (p.overdrive && (t + 1) % p.overdrive === 0 ? 2 : 1) && e.hp > 0; x++) for (let h2 = 0; h2 < p.hits && e.hp > 0; h2++) { hit(); for (let c = 0; e.hp > 0 && c < p.comboMax && Math.random() < p.combo; c++) hit(); }
    if (e.hp > 0) for (const id in sk) { const d = SK[id]; if (d && d.trig.cd && (t + 1) % d.trig.cd === 0) cast(id); }
    if (p.drain) s.hp = Math.max(1, s.hp - p.maxhp * p.drain);     // Borrowed Power: costs life every round, can never kill
    if (e.hp <= 0) break;
    if (al && !al.down) { const tg = mins.find(m => m.hp > 0) || e; tg.hp -= Math.max(1, Math.round(reduceT(al.atk * rnd(.9, 1.1), tg.def, tg.mdef, 'phys', 0))); if (e.hp <= 0) break; }     // the ally hits minions first
    const mn = e.abil && e.abil.minions, mu = mn ? mn.units.filter(u => !u.ally || al) : [];     // ally-flagged units only come when you fight with an ally
    if (mn && e.minUsed < mu.length && e.hp < e.maxhp * mn.at[e.minUsed]) { const u = mu[e.minUsed++]; const mh = Math.max(1, Math.round(b.maxhp * u.hp)); mins.push({ hp: mh, atk: b.atk * mn.atk, def: 0, mdef: 0, dtype: 'phys', mul: 1 }); }
    const ab = e.abil;     // boss abilities (3.10b), same rules as adventure.js
    if (ab && ab.enrage && !e.enraged && e.hp < e.maxhp * ab.enrage.at) { e.enraged = true; e.atk *= 1 + ab.enrage.atk; }
    if (ab && ab.heavy && (t + 1) % ab.heavy.every === 0) e.mul = ab.heavy.mul;
    if (st.dot && st.dot.left > 0) { e.hp -= st.dot.dmg; st.dot.left--; if (e.hp <= 0) break; }     // burn / poison tick
    if (st.stun > 0) { st.stun--; e.mul = 1; } else {
    enemyHit(); e.mul = 1; if (s.hp > 0 && e.hp > 0 && Math.random() < e.combo) enemyHit();
    for (const m of mins) if (m.hp > 0 && s.hp > 0 && e.hp > 0) enemyHit(m); }
    if (st.slowLeft > 0) st.slowLeft--;
    if (s.hp <= 0 || e.hp <= 0) break;
  }
  return s.hp > 0;
}
const BUILDS = { base: { core: 0, spec: 0, ab: 1 }, mid: { core: 10, spec: 6, ab: 3 }, max: { core: 25, spec: 15, ab: 5 } };
const HS = HEROES.filter(h => h.id !== 'old' && h.ab);
const pct = x => (100 * x).toFixed(0).padStart(3) + '%';
const avg = a => a.reduce((s, x) => s + x, 0) / a.length;
// ---- 1. single fights from full HP: win rate / avg HP lost (of max HP) ----
function single(label, mk, a) {
  console.log('\\n' + label);
  console.log('hero/build'.padEnd(22) + 'win   HP lost   turns-ish');
  for (const h of HS) for (const bn in BUILDS) { const p = build(h, BUILDS[bn]); let w = 0, lost = [];
    for (let i = 0; i < N; i++) { const s = { hp: p.maxhp }, e = mk(); const ok = fight(p, s, e); if (ok) w++; lost.push(Math.max(0, p.maxhp - s.hp) / p.maxhp); }
    console.log((h.name + ' ' + bn).padEnd(22) + pct(w / N) + '   ' + pct(avg(lost)) + '     (maxhp ' + p.maxhp + ', atk ' + Math.round(p.atk) + ', def ' + (Math.round(p.def * 10) / 10) + '/' + (Math.round(p.mdef * 10) / 10) + ')'); }
}
const pool = a => STAGES[a].pool;
const rp = (a, day, kind) => () => makeEnemy(pool(a)[Math.floor(Math.random() * pool(a).length)], kind, a, day);
single('ARC1 normal enemy, day 1', rp(0, 1, 'n'), 0);
single('ARC1 normal enemy, day 5', rp(0, 5, 'n'), 0);
single('ARC1 ELITE, day 5', rp(0, 5, 'elite'), 0);
single('ARC1 BOSS (Boar King)', () => makeBoss(0), 0);
single('ARC2 normal enemy, day 6', rp(1, 6, 'n'), 1);
single('ARC2 BOSS (Ogre Chief)', () => makeBoss(1), 1);
single('ARC3 normal enemy, day 8', rp(2, 8, 'n'), 2);
single('ARC3 BOSS (Stone Colossus)', () => makeBoss(2), 2);
// ---- 2. a whole arc with NO resting/healing (only the 10% level-up heal; worst case), fights from the real day plan ----
const ENC = { fight: 30, npc: 25, loot: 10, berries: 8, trap: 7, elite: 5, nothing: 15 };
function planDay(last) {
  const n = 7 - (last ? 1 : 0), keys = Object.keys(ENC), tot = keys.reduce((s, k) => s + ENC[k], 0);
  const roll = () => { let x = Math.random() * tot; for (const k of keys) if ((x -= ENC[k]) < 0) return k; return keys[0]; };
  const ok = d => { const c = k => d.filter(r => r === k).length; if (c('fight') + c('elite') < 2 || c('npc') < 1 || c('elite') > 1) return false;
    for (let i = 2; i < d.length; i++) if (d.slice(i - 2, i + 1).every(r => r === d[i])) return false; return true; };
  let d; for (let i = 0; i < 500; i++) { d = Array.from({ length: n }, roll); if (ok(d)) break; } return d.filter(r => r === 'fight' || r === 'elite');
}
const ARCDAYS = [[3, 6], [5, 10], [6, 12]];
function arcRun(p, a, rest) {                    // rest = true: full heal before the boss only
  const [lo, hi] = ARCDAYS[a], days = lo + Math.floor(Math.random() * (hi - lo + 1)), s = { hp: p.maxhp }; let lv = 1, xp = 0, fights = 0;
  for (let day = 1; day <= days; day++) {
    for (const k of planDay(day === days)) { const e = makeEnemy(pool(a)[Math.floor(Math.random() * pool(a).length)], k === 'elite' ? 'elite' : 'n', a, day);
      if (!fight(p, s, e)) return { fights, boss: false, died: day };
      fights++; xp += e.xp; while (xp >= xpNeed(lv)) { xp -= xpNeed(lv); lv++; s.hp = Math.min(p.maxhp, s.hp + p.maxhp * .1); } }
  }
  if (rest) s.hp = p.maxhp;
  const hpb = s.hp / p.maxhp; const ok = fight(p, s, makeBoss(a)); return { fights, boss: ok, died: ok ? 0 : days, hpBeforeBoss: hpb };
}
function arcTable(a, rest) {
  console.log('\\nWHOLE ARC ' + (a + 1) + ', no resting' + (rest ? ' except a full heal before the boss' : '') + ' (no cards, no food): reached boss / beat boss / avg fights done');
  for (const h of HS) for (const bn in BUILDS) { const p = build(h, BUILDS[bn]); let reach = 0, beat = 0, f = [];
    for (let i = 0; i < N / 3; i++) { const r = arcRun(p, a, rest); f.push(r.fights); if (r.boss || r.hpBeforeBoss !== undefined) reach++; if (r.boss) beat++; }
    console.log((h.name + ' ' + bn).padEnd(22) + 'reach ' + pct(reach / (N / 3)) + '  beat boss ' + pct(beat / (N / 3)) + '  fights ' + avg(f).toFixed(1)); }
}
arcTable(0, false); arcTable(0, true); arcTable(1, true); arcTable(2, true);
// ---- 3. cost to max/mid vs income (Step 3.8c: prices from UP_COST, income x COIN_MUL and arc bonus; fights + boss only, loot/events/camp tips not counted) ----
const COIN_MUL = 3, COIN_ARC = .5;
const sumCost = (kind, n) => { let t = 0; for (let b = 0; b < n; b++) t += Math.round(UP_COST[kind].base * Math.pow(UP_COST[kind].grow, b)); return t; };
const heroCost = (h, core, spec, ab) => 3 * sumCost('core', core) + (h.sp || []).reduce((t, k) => t + sumCost('special', Math.min(spec, UP_SPECIAL[k].max)), 0) + (() => { let t = 0; for (let b = 1; b < ab; b++) t += Math.round(UP_COST.ab.base * Math.pow(UP_COST.ab.grow, b - 1)); return t; })();
function clearCoins(a) { let tot = 0; const R = 400;
  for (let i = 0; i < R; i++) { const [lo, hi] = ARCDAYS[a], days = lo + Math.floor(Math.random() * (hi - lo + 1));
    for (let day = 1; day <= days; day++) for (const k of planDay(day === days)) { const e = makeEnemy(pool(a)[Math.floor(Math.random() * pool(a).length)], k === 'elite' ? 'elite' : 'n', a, day); tot += e.coin * COIN_MUL * (1 + COIN_ARC * a); }
    tot += makeBoss(a).coin * COIN_MUL; }
  return tot / R; }
const clr = [0, 1, 2].map(clearCoins);
console.log('\\nECONOMY (fights + boss coins only; chests, events and camp tips come on top)');
console.log('avg coins for a full clear: arc1 ' + Math.round(clr[0]) + ', arc2 ' + Math.round(clr[1]) + ', arc3 ' + Math.round(clr[2]));
for (const h of HS) { const mid = heroCost(h, 10, 6, 3), mx = heroCost(h, 25, 15, 5);
  console.log((h.name).padEnd(16) + 'mid build ' + String(mid).padStart(6) + ' coins = ' + (mid / clr[0]).toFixed(1) + ' arc-1 clears | max ' + String(mx).padStart(6) + ' coins = ' + (mx / clr[0]).toFixed(1) + ' arc-1 clears, or ' + (mx / ((clr[0] + clr[1] + clr[2]) / 3)).toFixed(1) + ' clears at the arc 1-3 average'); }

// ---- 6. ALLY (Step 3.10a): the Valkyrie at your side. Win % and avg HP lost (of max HP) with and without her; 'down' = how often she is knocked down in a fight ----
console.log('\\nALLY: Valkyrie (from ALLIES in data.js; 50% ATK, 50% HP, DEF 6/6, threat .6 in 3.10b). Hero threat / Warden guard come from HERO_BASE / HEROES. win% | HP lost% | ally down%   (no ally -> with ally)');
for (const [sn, mk] of [['arc1 elite d5', rp(0, 5, 'elite')], ['arc1 boss', () => makeBoss(0)], ['arc2 boss', () => makeBoss(1)]]) {
  console.log(sn); for (const h of HS) { let row = '  ' + h.name.padEnd(14);
    for (const bn of ['base', 'mid', 'max']) { const p = build(h, BUILDS[bn]); const r = [];
      for (const al of [null, 'valkyrie']) { let w = 0, lost = 0, dn = 0; CNT.down = 0; for (let i = 0; i < N; i++) { const s = { hp: p.maxhp }; if (fight(p, s, mk(), al)) w++; lost += Math.max(0, p.maxhp - s.hp) / p.maxhp; } r.push([100 * w / N, 100 * lost / N, 100 * CNT.down / N]); }
      row += (bn + ' ' + r[0][0].toFixed(0) + '%/' + r[0][1].toFixed(0) + ' -> ' + r[1][0].toFixed(0) + '%/' + r[1][1].toFixed(0) + ' dn' + r[1][2].toFixed(0)).padEnd(30); }
    console.log(row); } }

// ---- 5. FIGHT LENGTH: turns and animated actions per fight (win or lose), so heroes can be compared for pace ----
console.log('\\nFIGHT LENGTH: avg turns | hero attacks (combo + counter knives count) | enemy attacks, per fight');
for (const [sn, mk] of [['arc1 normal d3', rp(0, 3, 'n')], ['arc1 elite d5', rp(0, 5, 'elite')], ['arc1 boss', () => makeBoss(0)], ['arc2 normal d6', rp(1, 6, 'n')]]) {
  console.log(sn); for (const h of HS) { let row = '  ' + h.name.padEnd(14);
    for (const bn of ['base', 'mid', 'max']) { const p = build(h, BUILDS[bn]); CNT.turns = CNT.hero = CNT.enemy = 0; let w = 0; const M = Math.min(N, 800);
      for (let i = 0; i < M; i++) { const s = { hp: p.maxhp }; if (fight(p, s, mk())) w++; }
      row += (bn + ' ' + (CNT.turns / M).toFixed(1) + 't/' + (CNT.hero / M).toFixed(1) + 'h/' + (CNT.enemy / M).toFixed(1) + 'e').padEnd(24); }
    console.log(row); } }

// ---- 4. what is the ability worth? (max core + specials, ability rank 0 / 1 / 3 / 5) : avg HP lost % (winning fights count, losses = 100%) ----
console.log('\\nABILITY VALUE at max core+specials: avg HP lost % (lower = better) | rank 0 / 1 / 3 / 5');
const scen = [['arc1 elite d5', () => rp(0, 5, 'elite')()], ['arc2 normal d6', () => rp(1, 6, 'n')()], ['arc2 boss', () => makeBoss(1)], ['arc3 normal d8', () => rp(2, 8, 'n')()]];
for (const h of HS) for (const [sn, mk] of scen) { let row = (h.name + ' ' + sn).padEnd(34);
  for (const r of [0, 1, 3, 5]) { const p = build(h, { core: 25, spec: 15, ab: r }); let lost = 0, w = 0; for (let i = 0; i < N; i++) { const s = { hp: p.maxhp }; if (fight(p, s, mk())) w++; lost += Math.max(0, p.maxhp - s.hp) / p.maxhp; }
    row += (100 * lost / N).toFixed(0).padStart(4) + '%(' + (100 * w / N).toFixed(0) + 'w) '; }
  console.log(row); }
`;
// Tuning overrides (optional): TUNE='{"val":{"hp":0.5,"atk":0.5},"boss0":{"hp":300,"atk":15,"def":11}}' node tools/balance_sim.js 1500
const TUNE = process.env.TUNE ? JSON.parse(process.env.TUNE) : {};
vm.runInNewContext(src, { console, Math, N, TUNE });