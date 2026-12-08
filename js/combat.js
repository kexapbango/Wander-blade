// Combat: enemies, attacks, skills, statuses, allies, the fight loop. Classic script, shared globals; loaded before adventure.js.

// ---------- fights ----------
function makeEnemy(key, kind) {
  const d = ENEMIES[key], a = S.arc, day = run.day, el = kind === 'elite', tr = 1 + .8 * tier(a);
  const bm = run.cards && run.cards.brutal ? (el ? 1.2 : 1.5) : 1;        // Brutal Expedition: 1.5x HP, ATK, DEF and MDEF (Elites 1.2x; bosses are made elsewhere)
  const hm = (1 + .1 * (day - 1)) * (el ? 1.5 : 1) * tr * bm, am = (1 + .06 * (day - 1)) * (el ? 1.25 : 1) * tr * bm;
  return { name: (el ? 'Big ' : '') + (d.name || key[0].toUpperCase() + key.slice(1)), fx: d.fx, elite: el, hp: Math.round(d.hp * hm), maxhp: Math.round(d.hp * hm),
    atk: d.atk * am, def: (d.def || 0) * tr * bm * kNow() / T.DEF_K, mdef: (d.mdef == null ? d.def || 0 : d.mdef) * tr * bm * kNow() / T.DEF_K, dtype: d.dtype || 'phys', spd: d.spd || 100, combo: d.combo || 0, xp: Math.round(d.xp * (el ? 2 : 1) * tr * T.XP_MUL), coin: d.coin * (el ? 2 : 1) * tr * (1 + T.COIN_ARC * (a % STAGES.length)),
    intro: (el ? 'A big one! ' : '') + pick(d.intro), boss: false };
}
function makeBoss() {
  const a = arcNow(), b = stage(a).boss, tr = 1 + .8 * tier(a), m = chal ? chal.mul : 1;       // a challenge multiplies HP, ATK, DEF and MDEF (the minions follow through e.base)
  return { name: b.name, fx: b.fx, sc: b.sc, hp: Math.round(b.hp * tr * m), maxhp: Math.round(b.hp * tr * m), atk: b.atk * tr * m, def: (b.def || 0) * tr * m * kNow() / T.DEF_K, mdef: (b.mdef == null ? b.def || 0 : b.mdef) * tr * m * kNow() / T.DEF_K, dtype: b.dtype || 'phys', spd: b.spd || 100, combo: b.combo || 0, abil: b.abil || null,
    xp: Math.round(b.xp * tr * T.XP_MUL), coin: b.coin * tr, intro: b.name + ' blocks the road!', boss: true };
}
const reduce = (atk, def, pen) => { const d = Math.max(0, def * (1 - pen)); return atk * (1 - d / (d + kNow())); };
// damage type: 'phys' is cut by Physical DEF, 'mag' by Magical DEF, 'hyb' (hybrid) is half and half
const penOf = (p, type) => type === 'mag' ? p.mpen : type === 'hyb' ? (p.ppen + p.mpen) / 2 : p.ppen;      // Physical / Magic Penetration
const reduceT = (atk, pd, md, type, pen) => type === 'mag' ? reduce(atk, md, pen) : type === 'hyb' ? (reduce(atk, pd, pen) + reduce(atk, md, pen)) / 2 : reduce(atk, pd, pen);
const DMG_COL = { phys: '#ff6b6b', mag: '#b57bff', hyb: '#e58bd8' };

const dealMul = (p, t, e) => (p.dealMul || 1) * (p.reaper && t === e && (e.boss || e.elite) && e.hp < e.maxhp * .25 ? 1.5 : 1);      // Bulwark: all damage dealt x0.8; Reaper's Mark: Elites and bosses under 25% HP take 50% more
async function heroAttack(e, p, st, free) {        // free = {mul}: a counter shot (Shadow Step / Parry): no shot count, no combo, no extras
  if (DBG.win) { DBG.win = false; e.hp = 0; (e.mins || []).forEach(m => { if (m.group) m.hp = 0; }); Scene.enemyHp(0, e.maxhp); Scene.float('DEBUG WIN', '#ff6bd6', 'enemy', true); return; }
  let atk = (p.atype === 'mag' ? p.mp : p.atype === 'hyb' ? p.atk + p.mp : p.atk) * (p.atkMul || 1), charged = false, pen = penOf(p, p.atype), miss = false;      // Archmage: x0.5
  if (p.echo && st.t < 3) atk *= .5;                                  // Echo: basic attacks deal half damage in the first 3 rounds
  if (free) { atk *= free.mul; if (free.counter && p.counterBoost) atk *= 1 + p.counterBoost; }      // Counter Stance: counterattacks deal more
  else {
    st.attacks++;
    if (p.triple && st.attacks % 3 === 0) atk *= 1 + p.triple;
    if (p.opening && st.attacks === 1) atk *= 1 + p.opening;           // Opening Shot (Forest Archer special)
    { const c = abil('beforeAttack', { p, st, e, atk, pen, charged, free, n: st.attacks }); atk = c.atk; pen = c.pen; charged = c.charged; }      // hero ability hooks (js/abilities.js): Eagle Eye
    if (p.counterStance && st.counter) { atk *= 1 + p.counterStance; st.counter = false; }   // Counter Stance: the attack after a counterattack
    if (p.momentum) atk *= 1 + p.momentum * Math.min(10, st.attacks - 1);                                            // Momentum
    if (st.spell) { atk *= 1 + p.spellblade; st.spell = false; }       // Spellblade: the attack after a skill cast
    if (p.dice) { const r = 1 + Math.floor(Math.random() * 6); if (r === 6) { atk *= 3; Scene.float('Six!', '#ffd23f', 'hero'); } else if (r === 1) miss = true; }   // Loaded Dice
  }
  const crit = !miss && (charged || Math.random() < p.crit); if (crit) atk *= p.critDmg;
  const t = pickFoe(e), id = t.id || 'enemy';      // boss fights: a living minion is the target first (decoy); packs: every enemy by its threat
  if (miss) { await sc(Scene.attack('hero', t.off || 0)); Scene.float('Miss!', '#9fe3ff', id); GSFX('jump'); }
  else {
    let dmg = Math.max(1, Math.round(reduceT(atk * rnd(.9, 1.1), t.def, t.mdef, p.atype, pen) * (p.execute && t === e && e.hp < e.maxhp * .5 ? 1 + p.execute * (e.boss ? .25 : e.elite ? .5 : 1) : 1) * dealMul(p, t, e)));      // Finisher: +40% below half HP (Elite half, Boss a quarter)
    await sc(Scene.attack('hero', t.off || 0));
    t.hp -= dmg; Scene.hurt(id, crit); GSFX('bump');
    if (t.id) Scene.minionHp(t.slot, t.hp, t.maxhp); else Scene.enemyHp(t.hp, t.maxhp);
    Scene.float(dmg + (crit ? '!' : ''), crit ? '#ffd23f' : '#ffffff', id, crit);
    if (t.id && t.hp <= 0) { await wait(150); Scene.killMinion(t.slot); log(`You take down the ${t.name}!`, 'good'); }
    await reap(e);
    if (p.steal) { heal(dmg * p.steal, p); showStats(); }
  }
  abil('afterAttack', { p, st, e, crit, free }); if (!free) showAtk();
  if (!free && alive(e)) {                           // skill cards: on a crit, then every Nth normal attack
    if (crit) for (const [sid, d] of SKS(p)) if (d.trig.crit && alive(e)) await castSkill(e, p, st, sid);
    for (const [sid, d] of SKS(p)) if (d.trig.atk && st.attacks % d.trig.atk === 0 && alive(e)) await castSkill(e, p, st, sid);
  }
}
// ---------- skill engine (Step 4b Stages B + C): same rules as the sim (tools/balance_sim.js cast()). No animations yet: a label on the hero + damage numbers ----------
const SK_COL = { spark: '#ffe14d', frost: '#8fd8ff', fireball: '#ff8a3d', venom: '#7be07b', meteor: '#ff6b3d', drain: '#c58bff', barrage: '#d9a8ff', starfall: '#ffd6ff', ember: '#ff9a4d', mending: '#fff3a0', chainlight: '#ffe14d', vine: '#8fe06b', blizzard: '#8fd8ff', dshield: '#fff3a0', storm: '#ffe14d', tempest: '#ffe14d', inferno: '#ff6b3d', phoenix: '#ffb050', timestop: '#d9c8ff', wisp: '#d9a8ff', rockfall: '#c9a36b', siphon: '#c58bff', thunderclap: '#ffe14d', ashwave: '#ff8a3d', lastspark: '#fff3a0' };
const SKS = p => Object.keys(p.sk || {}).map(id => [id, SK_ALL[id]]).filter(([, d]) => d && d.trig);     // castable skills (passives like Echo have no trigger)
const cdEff = (d, p) => Math.max(1, d.trig.cd);
async function castSkill(e, p, st, id, opt = {}) {  // one cast: magic damage (no crit) on the first living minion or the boss (or all of them), then burn/poison, slow, stun, heal, shield
  if (st.supp > 0 && !opt.who) return false;          // Suppressed: no skills (the Companion is not suppressed)
  const d = SK_ALL[id], lv = p.sk[id], col = SK_COL[id] || '#c58bff', ign = 1 - (1 - (d.ign || 0)) * (1 - (p.arcPen || 0)) * (1 - penOf(p, d.type || 'mag'));
  let m = 1 + (d.up == null ? .2 : d.up) * (lv - 1); if (SK_FIRE.has(id) && p.fireUp) m *= 1 + p.fireUp; if (p.skillMul) m *= p.skillMul; if (p.starHalf && id !== 'starfall' && !opt.who && st.t < p.starHalf) m *= .5; if (opt.pow) m *= opt.pow;       // Starfall: your other skills deal half damage in the first rounds       // opt.who / opt.pow: cast by the Companion, at part power
  const wh = opt.who || 'hero';
  Scene.float(d.n + '!', col, wh); GSFX('magic'); await wait(220);
  const hitL = [];       // the enemies this cast hit (burn / poison / slow / stun go to them)
  if (d.mul) for (let i = 0; i < (d.times || 1) && alive(e); i++) {
    const living = (e.mins || []).filter(x => x.hp > 0), tgs = e.pack ? (d.area ? aliveFoes(e) : [pickFoe(e)]) : d.area ? living.concat([e]) : [living[0] || e];
    for (const t of tgs) { if (!hitL.includes(t)) hitL.push(t);
      const tid = t.id || 'enemy', dm = Math.max(1, Math.round(reduceT(Math.max(p.atk, p.mp) * d.mul * m * rnd(.9, 1.1), t.def * (1 - ign), t.mdef * (1 - ign), d.type || 'mag', 0) * dealMul(p, t, e)));
      t.hp -= dm; Scene.hurt(tid, false); GSFX('bump');
      if (t.id) Scene.minionHp(t.slot, t.hp, t.maxhp); else Scene.enemyHp(t.hp, t.maxhp);
      Scene.float(dm, col, tid);
      if (t.id && t.hp <= 0) { await wait(150); Scene.killMinion(t.slot); log(`You take down the ${t.name}!`, 'good'); }
      { const hv = dm * ((d.drain || 0) + (opt.who && p.vamp < 0 ? 0 : p.vamp || 0)); if (hv) { heal(hv, p); if (hv < 0) Scene.float('-' + Math.round(-hv), '#c58bff', 'hero'); showStats(); } }      // Spellvamp (stat, can be negative: Starfall) + the skill's own drain
    }
    await reap(e);
    if (i < (d.times || 1) - 1) await wait(130);
  }
  if (d.heal) { const h = Math.round(p.maxhp * d.heal * m); heal(h, p); Scene.float('+' + h, '#7be07b', 'hero'); showStats(); }
  if (d.shield) { st.divSh = true; st.shield = (st.shield || 0) + p.maxhp * d.shield * m; Scene.float('Shield!', col, 'hero'); Scene.heroShield(st.shield, p.maxhp); }
  if (d.stunAll && e.pack) aliveFoes(e).forEach(u => { if (!hitL.includes(u)) hitL.push(u); });         // Time Stop stuns every enemy
  if (d.zeroSpd) st.tsLeft = d.stun;                                                                      // Time Stop: enemy Speed is 0 while they lose their turns (see the Speed block in fightCore)
  if (e.pack && !hitL.length && (d.dot || d.slow || d.stun)) hitL.push(pickFoe(e));
  for (const t of e.pack ? hitL.filter(x => x.hp > 0) : alive(e) ? [e] : []) {          // status effects: every enemy has its own (packs); the leader's live in st
    const fs = foeFs(t, st, e), tid = t.id || 'enemy';
    if (d.dot) addDot(fs, { pct: d.dot.pct * m, left: d.dot.n, col, kind: id === 'venom' ? 'poison' : 'burn' }, id === 'venom' ? 'Poisoned' : 'Burning', tid);
    if (d.slow) { fs.slowK = d.slow.k; fs.slowLeft = d.slow.n; Scene.float('Slowed', col, tid); }
    if (d.stun) { fs.stun = Math.max(fs.stun || 0, d.stun); Scene.float('Stunned!', col, tid, true); }
  }
  if (d.resetCd) for (const x in st.cd) st.cd[x] = Math.max(0, cdEff(SK_ALL[x], p) - 1);                   // Tempest: every cooldown is ready next round
  if (p.spellblade && !opt.who) st.spell = true;                                                                          // Spellblade
  if (p.echo && !opt.echo && !opt.who && !st.echoed[id] && alive(e)) { st.echoed[id] = 1; await castSkill(e, p, st, id, { echo: true, triggered: true }); }        // Echo: the first cast of each skill in a fight casts twice at full power, the second does not retrigger
  if (!opt.triggered) for (const [cid, cd] of SKS(p)) if (cd.trig.cast && alive(e) && (cd.chance == null || Math.random() < cd.chance)) await castSkill(e, p, st, cid, { triggered: true });   // Chain Lightning / Storm Caller
  await wait(180);
}
async function overclockCast(e, p, st) {            // Overclock: at the start of every turn of yours a random skill goes off without its trigger, for 2% of your current HP
  if (st.supp > 0) return;
  const ids = SKS(p).filter(([, d]) => !d.once && (d.mul || d.dot || d.heal)).map(([id]) => id); if (!ids.length) return;
  S.hp = Math.max(1, S.hp - S.hp * p.overclock); showStats();
  await castSkill(e, p, st, pick(ids), { triggered: true });
}
// ---------- Hourglass (Mythic): a real 3-second sand countdown in every fight; it runs on the fight clock (pause stops it, Speed x2 halves it) ----------
const HG_MS = 3000; let hg = null;
const hgSvg = '<svg viewBox="0 0 60 90"><defs><clipPath id="hgT"><rect id="hgTr" x="0" y="6" width="60" height="38"/></clipPath><clipPath id="hgB"><rect id="hgBr" x="0" y="84" width="60" height="0"/></clipPath></defs>' +
  '<polygon points="8,6 52,6 30,45" fill="#e8b84a" clip-path="url(#hgT)"/><polygon points="30,45 52,84 8,84" fill="#e8b84a" clip-path="url(#hgB)"/><line id="hgSt" x1="30" y1="45" x2="30" y2="84" stroke="#e8b84a" stroke-width="1.6"/>' +
  '<polygon points="8,6 52,6 30,45 52,84 8,84 30,45" fill="none" stroke="#5b3b1e" stroke-width="3" stroke-linejoin="round"/><rect x="4" y="1" width="52" height="6" rx="2" fill="#5b3b1e"/><rect x="4" y="83" width="52" height="6" rx="2" fill="#5b3b1e"/></svg>';
function hgDraw(f) {                                // f = 0..1 of the sand that has fallen
  const T = $('hgTr'), B = $('hgBr'), S_ = $('hgSt'); if (!T) return;
  T.setAttribute('y', 6 + 38 * f); T.setAttribute('height', 38 * (1 - f)); B.setAttribute('y', 84 - 38 * f); B.setAttribute('height', 38 * f);
  S_.setAttribute('y2', f > 0 && f < 1 ? 84 - 38 * f : 45); S_.style.display = f > 0 && f < 1 ? '' : 'none';
}
function hgEnd() { if (hg) { clearInterval(hg.iv); hg = null; } const el = $('hg'); if (el) { el.className = ''; el.innerHTML = ''; } }
function hgStart() {                                // the first turn of the fight: the hourglass appears at the top, turns over, and the sand starts to fall
  hgEnd(); const el = $('hg'); el.innerHTML = hgSvg; el.className = 'on flip'; hgDraw(0);
  hg = { t: 0, done: false, iv: setInterval(() => { if (!hg) return; if (!paused && !frozen) { hg.t = Math.min(HG_MS, hg.t + 50 * (S.speed || 1)); hgDraw(hg.t / HG_MS); } }, 50) };
}
async function hgCheck(e, p, st) {                  // called between actions: when all the sand has fallen the roll is made (Luck shifts the odds; the result lands at once)
  const h = hg; if (!h || h.done || h.t < HG_MS || !alive(e)) return;
  h.done = true; clearInterval(h.iv);
  const lk = 1 + Math.max(0, (run && run.luck) || 0), win = Math.random() < lk / (1 + lk);      // 50/50; Luck raises the win chance
  $('hg').className = 'on ' + (win ? 'fall' : 'stuck');
  if (win) {
    const t = e.pack ? pickFoe(e) : e, share = e.boss ? .2 : e.elite ? .3 : .5, id = t.id || 'enemy', dm = Math.max(1, Math.round(t.maxhp * share));
    Scene.float('Sand falls!', '#ffd23f', 'hero', true); GSFX('magic'); await wait(350);
    t.hp -= dm; Scene.hurt(id, true); if (t.id) Scene.minionHp(t.slot, t.hp, t.maxhp); else Scene.enemyHp(t.hp, t.maxhp); Scene.float(dm, '#ffd23f', id, true);
    if (t.id && t.hp <= 0) { await wait(150); Scene.killMinion(t.slot); log(`The ${t.name} is swept away!`, 'good'); }
    await reap(e);
  } else {
    const l = Math.floor(S.hp * .5); Scene.float('Sand sticks!', '#c58bff', 'hero', true); GSFX('hurt'); await wait(350);
    S.hp = Math.max(1, S.hp - l); Scene.hurt('hero', true); Scene.float('-' + l, '#c58bff', 'hero'); showStats();
  }
  await wait(500); const el = $('hg'); if (el) el.className = '';
}
async function roundStart(e, p, st, turn) {         // start of each round: Inferno Ground, Time Stop (once per fight)
  st.t = turn;
  if (p.arc && p.arc.id === 'ward' && p.arc.v === 0 && S.hp > 0 && st.shield < p.maxhp * .10) {       // Verdant Ward, Renew: +1% max HP shield each round, up to 10%
    st.wardOn = true; st.shield = Math.min(p.maxhp * .10, st.shield + p.maxhp * .01); Scene.heroShield(st.shield, p.maxhp);
  }
  for (const [id, d] of SKS(p)) {
    if (d.trig.fight && !st.once[id] && alive(e)) { st.once[id] = 1; await castSkill(e, p, st, id); }
    if (d.trig.round && alive(e)) await castSkill(e, p, st, id);
  }
}
async function cdStage(e, p, st) {                  // "every N rounds" skills use a cooldown counter per skill (so Tempest can reset them). Blood Pact: no cooldowns, one cast a round for 4% max HP
  const l = SKS(p).filter(([, d]) => d.trig.atk || d.trig.cd || d.trig.crit || d.trig.round);
  for (const [id, d] of SKS(p)) if (d.trig.cd && alive(e)) { st.cd[id] = (st.cd[id] || 0) + 1; if (st.cd[id] >= cdEff(d, p)) { st.cd[id] = 0; await castSkill(e, p, st, id); } }
}
async function avoidTrig(e, p, st) { for (const [id, d] of SKS(p)) if (d.trig.avoid && alive(e)) await castSkill(e, p, st, id); }     // Vine Lash: on a dodge or block
async function lowTrig(e, p, st) {                  // Divine Shield: once, below 40% HP
  if (S.hp <= 0) return;
  for (const [id, d] of SKS(p)) if (d.trig.low && !st.once[id] && S.hp < p.maxhp * d.trig.low) { st.once[id] = 1; await castSkill(e, p, st, id); }
}
async function tryDeath(e, p, st) {                 // the hero fell: Phoenix Rebirth (revive + blast), then Last Word (1 HP + the damage you took). true = still alive
  const ph = p.sk && p.sk.phoenix && SK_ALL.phoenix;
  if (ph && !st.once.phoenix) { st.once.phoenix = 1; S.hp = Math.max(1, p.maxhp * ph.revive); Scene.float('Rebirth!', '#ffb050', 'hero', true); GSFX('magic'); showStats(); await wait(400); await castSkill(e, p, st, 'phoenix', { triggered: true }); consume('phoenix', 'once per adventure'); return true; }
  if (p.lastWord && !st.lw) { st.lw = 1; S.hp = 1; const dm = Math.max(1, Math.round(st.taken * p.lastWord * (p.dealMul || 1))); e.hp -= dm; Scene.enemyHp(e.hp, e.maxhp); Scene.hurt('enemy', true); Scene.float('Last Word! ' + dm, '#ff6bd6', 'enemy', true); GSFX('magic'); showStats(); await wait(500); return true; }
  return false;
}
// burn / poison (Step 4d-3b): each cast adds a stack worth a % of the enemy's MAX HP per round. Up to 5 stacks (a new one replaces the oldest), half damage on bosses,
// cut by the enemy's Magic DEF (your Magic Penetration applies), never crits.
function addDot(st, dot, label, tid = 'enemy') {
  if (st.dots.length >= 5) { st.dots.sort((a, b) => a.left - b.left); st.dots.shift(); }
  st.dots.push(dot); Scene.float(label + (st.dots.length > 1 ? ' x' + st.dots.length : ''), dot.col, tid);
}
const hasDots = (e, st) => (e.pack ? aliveFoes(e) : [e]).some(u => foeFs(u, st, e).dots.length);
async function tickDot(e, p, st) {      // burn / poison on every enemy that has stacks (bosses: only the boss itself)
  for (const t of e.pack ? aliveFoes(e) : [e]) {
    const fs = foeFs(t, st, e); if (!fs.dots.length) continue;
    const tid = t.id || 'enemy'; let dm = 0; for (const d of fs.dots) { dm += reduce(t.maxhp * d.pct * (t.boss ? .5 : 1), t.mdef || 0, p.mpen); d.left--; }
    fs.dots = fs.dots.filter(d => d.left > 0); dm = Math.max(1, Math.round(dm * (p.dealMul || 1))); t.hp -= dm;
    Scene.hurt(tid, false); if (t.id) Scene.minionHp(t.slot, t.hp, t.maxhp); else Scene.enemyHp(t.hp, t.maxhp);
    Scene.float(dm, fs.dots.length ? fs.dots[0].col : '#ff8a3d', tid); await wait(260);
    if (t.id && t.hp <= 0) { await wait(150); Scene.killMinion(t.slot); log(`The ${t.name} falls!`, 'good'); }
    await reap(e);
  }
}
// ---------- groups (Step 4c-5c): a "pack" fight has a leader (e) and up to 2 helpers (e.mins, group:true); every enemy has its own HP / threat / burn / slow / stun (helpers: u.fs, the leader: st) ----------
const aliveFoes = e => [e].concat(e.mins || []).filter(u => u.hp > 0);
const alive = e => e.hp > 0 || !!(e.pack && (e.mins || []).some(m => m.hp > 0));         // the fight goes on while any enemy stands (a pack)
const foeFs = (t, st, e) => t === e ? st : (t.fs || st);                                     // where an enemy keeps its status effects
function pickFoe(e) {                                                                         // who your hits land on: packs by threat; boss fights: a living minion first
  if (!e.pack) return (e.mins || []).find(m => m.hp > 0) || e;
  const l = aliveFoes(e); let r = Math.random() * l.reduce((s, u) => s + (u.threat || 1), 0);
  return l.find(u => (r -= (u.threat || 1)) < 0) || l[l.length - 1];
}
async function reap(e) { if (e.pack && e.hp <= 0 && !e.fell) { e.fell = true; Scene.leaderDown(); log(`${e.name} goes down!`, 'good'); await wait(250); } }       // the leader falls but stays lying there until the last helper is down
function makePack() {
  const pool = stage(S.arc).pool, e = makeEnemy(pick(pool), 'fight'), n = Math.random() < .6 ? 1 : 2;
  e.pack = true; e.intro = `${e.name} and ${n} more block the road!`;
  e.packUnits = Array.from({ length: n }, (_, slot) => { const u = makeEnemy(pick(pool), 'fight');
    return { id: 'min' + slot, slot, name: u.name, fx: u.fx, sc: 1, off: Scene.laneOff(slot), dy: Scene.laneDy(slot), hp: u.hp, maxhp: u.maxhp, atk: u.atk, def: u.def, mdef: u.mdef, dtype: u.dtype, spd: u.spd, mul: 1, combo: u.combo, xp: u.xp, coin: u.coin, threat: 1, group: true, fs: { dots: [], stun: 0, slowK: 0, slowLeft: 0 } }; });
  return e;
}
// Crowd control on YOU (Step 4d-3b): stun = lose your next turn (Resilience can resist it); frozen = lose your next turn, ignores Resilience; suppress = no skills for n rounds, ignores Resilience
async function heroCC(p, st, type, n) {
  if (type === 'stun' && Math.random() < p.resil) { Scene.float('Resisted!', '#9fe3ff', 'hero'); await wait(300); return; }
  if (type === 'suppress') { st.supp = Math.max(st.supp, n); Scene.float('Suppressed!', '#c9a8ff', 'hero', true); }
  else { st.skip = Math.max(st.skip, n); st.ccName = type === 'frozen' ? 'Frozen' : 'Stunned'; Scene.float(st.ccName + '!', type === 'frozen' ? '#8fd8ff' : '#ffd23f', 'hero', true); }
  GSFX('magic'); await wait(350);
}
async function enemyAttack(e, p, st, src, who) {       // src = who hits (the boss by default; a minion in Step 3.10c), who = its scene id
  src = src || e; who = who || 'enemy';
  await sc(Scene.attack(who));
  if (p.fward && st.rnd === 1) { Scene.float('Immune!', '#cfe8ff', 'hero'); GSFX('jump'); await wait(250); return; }      // First-Round Ward: no damage in round one
  if (Math.random() < Math.max(0, p.dodge - (src.acc || 0))) { Scene.dodge('hero'); Scene.float('Miss!', '#9fe3ff', 'hero'); GSFX('jump');
    if (p.swChance && Math.random() < p.swChance) { const h = Math.round(src.atk * (src.mul || 1) * p.swHeal); heal(h, p); Scene.float('+' + h, '#7be07b', 'hero'); }      // ...and can trigger Second Wind
    await abilA('onDodge', { p, st, e });                                                    // hero ability hooks: Iron Resolve stack, Shadow Step knives
    if (p.parryCtr && alive(e)) { await wait(250); Scene.float('Parry!', '#ffd23f', 'hero'); await heroAttack(e, p, st, { mul: p.parryCtr, counter: true }); st.counter = true; }      // Parry: a dodge counterattacks for 50% of the attack
    await avoidTrig(e, p, st);
    return; }
  const raw = src.atk * (src.mul || 1) * ((src.fs || st).slowLeft > 0 ? 1 - (src.fs || st).slowK : 1) * rnd(.9, 1.1); const et = src.dtype || 'phys'; let dmg = reduceT(raw, p.def, p.mdef, et, 0) * p.dmgTaken * (1 - p.dr);      // p.def / p.mdef already include every DEF buff (js/statmods.js); p.dr = Damage Reduction
  dmg *= 1 - (st.rnd === 1 ? p.isk1 : p.isk2);      // Iron Skin: Damage Reduction, stronger in the first round
  const blocked = Math.random() < p.block; if (blocked) dmg *= .5;                         // Block (Blade Warden special)
  if (p.lastStand && S.hp < p.maxhp * .5) dmg *= 1 - p.lastStand;                          // Last Stand
  dmg = Math.max(1, Math.round(dmg));
  let sh = 0; if (st.shield > 0) { sh = Math.min(st.shield, dmg); st.shield -= sh; dmg -= sh; if (st.shield <= 0) { st.divSh = false; st.wardOn = false; } Scene.heroShield(st.shield, p.maxhp); }      // Divine Shield absorbs first
  S.hp -= dmg; st.taken += dmg; consTick('hit');
  abil('onHit', { p, st, e });                                                                               // hero ability hooks: Iron Resolve stack
  Scene.hurt('hero', dmg > p.maxhp * .15); Scene.float((dmg > 0 ? '-' + dmg : 'Shield') + (blocked ? ' Block' : ''), blocked ? '#9fd0ff' : DMG_COL[et], 'hero'); GSFX('hurt');
  if (S.hp > 0 && p.swChance && Math.random() < p.swChance) {                            // Second Wind: heal 40% of the raw hit (before DEF/block)
    const h = Math.round(raw * p.swHeal); heal(h, p); await wait(150); Scene.float('+' + h, '#7be07b', 'hero');
  }
  if (p.thorns && e.hp > 0) { const r = Math.max(1, Math.round(dmg * p.thorns * (p.dealMul || 1))); e.hp -= r; Scene.enemyHp(e.hp, e.maxhp); Scene.float(r, '#d9a8ff', 'enemy'); const th = abil('thornsDealt', { p, st, e, dmg: r, heal: 0 }); if (th.heal) { heal(th.heal, p); Scene.float('+' + th.heal, '#7be07b', 'hero'); } }      // hero ability hook: Iron Resolve rank 5 heals from the Thorns damage
  showStats();
  if (blocked && S.hp > 0) await avoidTrig(e, p, st);
  await lowTrig(e, p, st);
}
// ---------- allies + enemy targeting (Step 3.10a) ----------
// team = [{ id, def (ALLIES entry), slot, hp, max, atk, down }], built from the hero's stats when the fight starts. With no ally in the team nothing below runs: fights are exactly as before.
async function allyAttack(t, a) {          // an ally's normal hit: its ATK against the target's Physical DEF; t = the boss/enemy, or a minion (Step 3.10c: minions first)
  const id = t.id || 'enemy'; await sc(Scene.attack('ally' + a.slot, t.off || 0));
  const dmg = Math.max(1, Math.round(reduceT(a.atk * rnd(.9, 1.1), t.def, t.mdef, 'phys', 0)));
  t.hp -= dmg; Scene.hurt(id, false); if (t.id) Scene.minionHp(t.slot, t.hp, t.maxhp); else Scene.enemyHp(t.hp, t.maxhp); GSFX('bump'); Scene.float(dmg, '#bfe3ff', id);
  if (t.id && t.hp <= 0) { await wait(150); Scene.killMinion(t.slot); log(`${a.def.name} takes down the ${t.name}!`, 'good'); }
}
async function compTurn(e, p, st, a) {       // the Companion's turn: Healer mends himself, Caster casts one random owned skill at 50% (a 20% basic hit if none)
  await wait(200);
  if (a.v === 0) { a.rt = (a.rt || 0) + 1; if (a.rt % 2) return; const h = Math.max(1, Math.round(a.max * .01)); a.hp = Math.min(a.max, a.hp + h); if (run && run.comp) run.comp.hp = a.hp; Scene.allyHp(a.slot, a.hp, a.max); Scene.float('+' + h, '#7be07b', 'ally' + a.slot); return; }
  const ids = Object.keys(p.sk || {}).filter(id => SK_ALL[id] && p.sk[id] > 0);
  if (ids.length) return castSkill(e, p, st, pick(ids), { who: 'ally' + a.slot, pow: .5, echo: true, triggered: true });
  a.atk = Math.max(p.atk, p.mp) * .2; return allyAttack(pickFoe(e), a);
}
async function enemyAttackAlly(e, a, src, who) {     // the enemy (or a minion) runs to the ally (past the hero) and hits it
  src = src || e; who = who || 'enemy';
  await sc(Scene.attack(who, Scene.laneOff(a.slot)));
  const et = src.dtype || 'phys', dmg = Math.max(1, Math.round(reduceT(src.atk * (src.mul || 1) * rnd(.9, 1.1), a.df, a.mdf, et, 0)));
  a.hp = Math.max(0, a.hp - dmg); if (a.comp && run && run.comp) run.comp.hp = a.hp; Scene.allyHp(a.slot, a.hp, a.max); Scene.hurt('ally' + a.slot, dmg > a.max * .15); Scene.float('-' + dmg, DMG_COL[et], 'ally' + a.slot); GSFX('hurt');
  if (a.hp <= 0) { a.down = true; await wait(250); Scene.allyDown(a.slot); Scene.float('Down!', '#ff9f9f', 'ally' + a.slot); log(`${a.def.name} is knocked down!`, 'warn'); }
}
async function enemyHit(e, p, st, team, src, who) {   // one enemy hit: picks a target by weight (threat); the hero is the only target when no ally is standing
  const live = team.filter(a => !a.down);
  if (!live.length) return enemyAttack(e, p, st, src, who);
  let r = Math.random() * (p.threat + live.reduce((t, a) => t + a.def.threat, 0));
  if ((r -= p.threat) < 0) return enemyAttack(e, p, st, src, who);
  const a = live.find(x => (r -= x.def.threat) < 0) || live[live.length - 1];
  if (p.guard && Math.random() < p.guard) { Scene.float('Guard!', '#9fd0ff', 'hero'); await wait(200); return enemyAttack(e, p, st, src, who); }      // Blade Warden steps in and takes the hit
  return enemyAttackAlly(e, a, src, who);
}
async function fight(e, planted, allyIds, opts) {   // opts (Step 3.10d-3): { keep: true } leaves a surviving team on screen for the ending cutscene; opts.out.valk = 'friend' | 'knocked' says how she ended
  ALLIES.clone.fx = hero().spr; opts = opts || {};   // allyIds = ALLIES ids that fight with you this time (plus DBG.ally from the debug menu)
  const hasC = !!(run && run.comp), ids = (allyIds || []).concat(DBG.ally ? [DBG.ally] : []).concat(stats().summons || []).filter((id, i, l) => ALLIES[id] && !(hasC && ALLIES[id].slot === 1) && l.findIndex(j => ALLIES[j].slot === ALLIES[id].slot) === i); DBG.ally = null;
  const p = stats(), vp = viewStats(p), team = ids.map(id => { const d = ALLIES[id], en = d.of === 'enemy', b = e.base = e.base || { maxhp: e.maxhp, atk: e.atk, def: e.def || 0, mdef: e.mdef == null ? e.def || 0 : e.mdef }, mx = Math.round((en ? b.maxhp : p.maxhp) * d.hp); return { id, def: d, slot: d.slot, hp: mx, max: mx, atk: (en ? b.atk : vp.atk) * d.atk, df: d.all ? vp.def * d.all : en ? b.def * d.def : d.def, mdf: d.all ? vp.mdef * d.all : en ? b.mdef * d.mdef : d.mdef, down: false }; });
  if (e.boss && !planted && S.arc === 0 && !chal && !window.NO_INTRO) { await bossIntro(e, team); planted = true; }       // Step 3.10d-2: the Boar King's intro cutscene (js/encounters.js); Skip is on screen
  const cm = run && run.comp; if (cm && cm.hp > 0) team.unshift({ id: 'meadow', def: ALLIES.meadow, slot: 1, hp: cm.hp, max: cm.max, atk: 0, df: vp.def, mdf: vp.mdef, down: false, comp: true, v: cm.v });
  team.forEach(a => { const lv = (p.summonLv || {})[a.id]; if (lv > 1) { const k = 1 + .2 * (lv - 1); a.hp = a.max = Math.round(a.hp * k); a.atk *= k; } });       // card allies grow with the card's level
  if (!team.length) { try { return await fightCore(e, planted, []); } finally { curFoe = null; curSt = null; curP = null; curTeam = []; hgEnd(); showAtk(); } }
  const vt = team.find(a => a.id === 'valkyrie');
  syncComp(); team.forEach(a => { if (a.comp) a.here = true; });       // the Companion is already standing next to you
  team.forEach(a => { if (!a.here) Scene.addAlly(a.slot, { fx: a.def.fx, sc: a.def.sc, off: a.def.off, hp: a.hp, max: a.max, arrive: true }); log(`${a.def.name} fights at your side.`, 'good'); });
  let ok = false;
  inFight = true;
  try { ok = await fightCore(e, planted, team); return ok; }
  finally {
    inFight = false; curFoe = null; curSt = null; curP = null; curTeam = []; Scene.heroShield(0, 1); hgEnd(); showAtk();
    { const c = team.find(a => a.comp); if (c && run && run.comp) run.comp.hp = Math.max(0, c.hp); }       // his HP carries over; he never gets back up
    if (ok && vt && opts.out) opts.out.valk = vt.down ? 'knocked' : 'friend';
    if (ok && opts.keep) { /* the ending cutscene lets them go */ }
    else if (ok) { if (team.some(a => a.down && !a.comp)) { team.forEach(a => a.down && !a.comp && Scene.allyUp(a.slot)); await wait(500); } Scene.removeAllies(); }       // after a win they get up and run off
    else Scene.removeAllies('now');                                                                                                                       // defeat or abort: gone at once
    syncComp();
  }
}
// Enemy side mirrors the ally lanes (4c-5b2): minion slot s stands Scene.laneOff(s) behind the boss (to its right), slot 0 on the upper lane, slot 1 on the lower lane (Scene.laneDy)
async function fightCore(e, planted, team) {        // planted = the creature is already standing there (an ambusher): it just turns hostile
  if (planted) { Scene.turnHostile(e.maxhp); log(e.intro, 'warn'); }
  else { Scene.showEnemy(e); log(e.intro, e.boss ? 'boss' : ''); await sc(Scene.approach()); }
  Scene.setWalking(false); curFoe = e; curTeam = team; await wait(450);
  if (T.SPEED_ON && Math.round(stats().spd) !== (e.spd || 100)) log(`Speed: you ${Math.round(stats().spd)}, ${e.name} ${e.spd || 100}.`, 'muted');
  for (const u of e.packUnits || []) Scene.addMinion(u.slot, { fx: u.fx, sc: u.sc, off: u.off, dy: u.dy, hp: u.hp, max: u.maxhp });       // the helpers of a pack
  const p = stats(), st = { attacks: 0, hitTaken: false, resolve: 0, dots: [], skip: 0, supp: 0, ccName: 'Stunned', stun: 0, slowK: 0, slowLeft: 0, cd: {}, once: {}, shield: 0, taken: 0, t: 0, counter: false, spell: false, copy: 0, pact: 0, echoed: {}, tsLeft: 0 }, mins = (e.packUnits || []).slice(); curSt = st; curP = p; e.minUsed = 0; e.mins = mins; e.base = e.base || { maxhp: e.maxhp, atk: e.atk, def: e.def || 0, mdef: e.mdef == null ? e.def || 0 : e.mdef };       // mins = the boss's minions (Step 3.10c)
  if (p.underdog && (e.boss || e.elite)) { addMod(p, st, { stats: ['atk', 'def', 'mdef'], pct: p.underdog, src: 'Underdog' }); Scene.float('Underdog!', '#ffd23f', 'hero'); }      // Underdog: +25% ATK and DEF against bosses and elites
  for (let i = 0; i < (p.coinToss || 0); i++) { if (Math.random() < .5) { addMod(p, st, { stats: ['atk'], pct: .5, src: 'Coin Toss' }); Scene.float('Heads! +50% ATK', '#ffd23f', 'hero'); } else { addMod(p, st, { stats: ['def', 'mdef'], pct: .5, src: 'Coin Toss' }); Scene.float('Tails! +50% DEF', '#9fd0ff', 'hero'); } await wait(300); }      // Coin Toss
  addHeroMods(p, st);                                                     // Berserk, Shield Bash, Fresh Legs (js/statmods.js); Iron Resolve adds its own at fightStart
  if (p.arc && p.arc.id === 'ward') { const sh = [.10, .20][p.arc.v]; st.wardOn = true; st.shield += p.maxhp * sh; Scene.heroShield(st.shield, p.maxhp); Scene.float('Ward!', '#8fe08f', 'hero'); }      // Verdant Ward: opening shield
  if (p.reaper) {                                                       // Reaper's Mark: the enemies strike first (one free hit each before round 1)
    st.rnd = 1; Scene.float('Strikes first!', '#c58bff', 'enemy', true); await wait(500);
    for (const u of e.pack ? aliveFoes(e) : [e]) { if (S.hp <= 0) break; if (e.pack && u !== e) await wait(200); await enemyHit(e, p, st, team, e.pack ? u : undefined, e.pack ? (u.id || 'enemy') : undefined); u.mul = 1; }
    if (S.hp <= 0 && !(await tryDeath(e, p, st))) { Scene.removeMinions(); return false; }
  }
  await abilA('fightStart', { p, st, e });                             // hero ability hooks
  if (p.hourglass) hgStart();                                          // Hourglass: the sand starts with the first turn
  for (let turn = 0; turn < 300; turn++) {
    st.rnd = turn + 1; st.fwardOn = !!p.fward && turn === 0; await abilA('roundStart', { p, st, e, turn }); await roundStart(e, p, st, turn); showAtk(); await hgCheck(e, p, st);
    if (DBG.cc) { const t = DBG.cc; DBG.cc = null; await heroCC(p, st, t, 1); }       // debug: stun / freeze / suppress me
    let hN = 1, eN = 1;       // actions this round (Speed system): the faster side gains speed / other speed, acts per whole point, keeps the rest; at most 2
    if (T.SPEED_ON && st.tsLeft > 0) { hN = 2; st.hm = 0; st.em = 0; }       // Time Stop: the enemy has 0 Speed, so you act at the top rate
    else if (T.SPEED_ON) { const r = p.spd / (e.spd || 100); if (r >= 1) { st.hm = (st.hm || 0) + Math.min(2, r); hN = Math.floor(st.hm + 1e-9); st.hm -= hN; } else { st.em = (st.em || 0) + Math.min(2, 1 / r); eN = Math.floor(st.em + 1e-9); st.em -= eN; } }
    const lost = st.skip > 0; if (lost) { st.skip--; Scene.float(st.ccName + ': turn lost', '#ffd23f', 'hero'); await wait(450); }      // Stunned / Frozen: you skip your turn
    // your turn: normal hits, each can start a combo chain (Overdrive / Hourglass: every 2nd round you get the whole turn twice)
    for (let x = 0; x < (lost ? 0 : hN + (p.overdrive && (turn + 1) % p.overdrive === 0 ? 1 : 0)) && alive(e); x++) {
      if (x) { Scene.float('Extra turn!', '#ffd23f', 'hero'); await wait(300); }
      if (p.overclock && alive(e)) await overclockCast(e, p, st);
      for (let h = 0; h < p.hits && alive(e); h++) {
        await heroAttack(e, p, st);
        for (let c = 0; alive(e) && c < p.comboMax && Math.random() < p.combo; c++) { await wait(200); Scene.float('Combo!', '#7fd8ff', 'hero'); await heroAttack(e, p, st); if (p.comboPlus && alive(e)) { await wait(200); Scene.float('Once more!', '#7fd8ff', 'hero'); await heroAttack(e, p, st, { mul: p.comboPlus }); } if (p.chain && alive(e) && Math.random() < p.chain) { await wait(200); Scene.float('Chain!', '#7fd8ff', 'hero'); await heroAttack(e, p, st, { mul: .5 }); } }
        if (h < p.hits - 1) await wait(220);
      }
    }
    if (alive(e) && !lost) await cdStage(e, p, st);
    if (alive(e) && !lost && p.arc && p.arc.id === 'mark' && (turn + 1) % 4 === 0) await markStrike(e, p, st);                                                                   // "every N rounds" skills
    if (p.drain && alive(e)) { S.hp -= p.maxhp * p.drain; showStats(); if (S.hp <= 0 && !(await tryDeath(e, p, st))) break; }       // Borrowed Power: costs life every round and can kill you
    if (p.reaper && !e.boss && !e.elite && alive(e) && e.hp < e.maxhp * .25) { e.hp = 0; Scene.enemyHp(0, e.maxhp); Scene.float("Reaper's Mark!", '#c58bff', 'enemy', true); GSFX('magic'); await wait(400); }
    await reap(e);
    if (!alive(e)) break;
    await hgCheck(e, p, st); if (!alive(e)) break;
    for (const a of team) { if (a.down || !alive(e)) continue; await wait(200); if (a.comp) await compTurn(e, p, st, a); else await allyAttack(pickFoe(e), a); }       // allies hit once each, after you; minions first
    if (!alive(e)) break;
    // minions (e.abil.minions): one is called each time the boss HP falls under the next threshold (one per round); it stands next to the boss and hits every round
    const mn = e.abil && e.abil.minions, mu = mn ? mn.units.filter(u => !u.ally || team.length) : [];       // units flagged `ally` only come when you fight with an ally
    if (mn && e.minUsed < mu.length && e.hp < e.maxhp * mn.at[e.minUsed]) {
      const un = mu[e.minUsed], slot = e.minUsed++ % 2, mhp = Math.max(1, Math.round(e.base.maxhp * un.hp)), nm = (ENEMIES[un.key] || {}).name || 'minion';
      const m = { id: 'min' + slot, slot, name: nm, off: Scene.laneOff(slot), dy: Scene.laneDy(slot), hp: mhp, maxhp: mhp, atk: e.base.atk * mn.atk, def: 0, mdef: 0, dtype: 'phys', mul: 1 }; mins.push(m);       // minions: no DEF, no combo, ATK = share of the boss's BASE ATK
      if (un.shout) Scene.say(un.shout, 'enemy', 2);
      Scene.addMinion(slot, { fx: un.fx, sc: un.sc, off: m.off, dy: m.dy, hp: mhp, max: mhp }); Scene.float('Backup!', '#ffb27f', 'enemy', true); log(`${e.name} calls a ${nm}!`, 'warn'); GSFX('magic'); await wait(650);
    }
    // boss abilities (data on the boss entry, e.abil): Enrage under a HP share, Heavy blow every Nth round (a warning first, then a multiplied first hit)
    const ab = e.abil;
    if (ab && ab.enrage && !e.enraged && e.hp < e.maxhp * ab.enrage.at) { e.enraged = true; e.atk *= 1 + ab.enrage.atk; Scene.float('Enraged!', '#ff6b3d', 'enemy', true); log(`${e.name} is enraged!`, 'warn'); GSFX('magic'); await wait(500); }
    const heavy = ab && ab.heavy && (turn + 1) % ab.heavy.every === 0;
    if (heavy) { Scene.float('Winds up...', '#ffb27f', 'enemy', true); log(`${e.name} winds up for a heavy blow!`, 'warn'); await wait(700); e.mul = ab.heavy.mul; }
    if (hasDots(e, st)) { await tickDot(e, p, st); if (!alive(e)) break; }       // burn / poison
    await wait(T.TURN_MS);
    // enemy turn (some enemies combo too); every hit picks its own target
    if (e.pack) {                                                                                        // a pack: every enemy acts on its own (own stun, own slow, own combo)
      for (const u of aliveFoes(e)) { if (S.hp <= 0) break; const fs = foeFs(u, st, e), uid = u.id || 'enemy';
        if (fs.stun > 0) { fs.stun--; u.mul = 1; Scene.float('Stunned!', '#ffd23f', uid); await wait(350); continue; }
        if (u !== e) await wait(200);
        let n = 1; if (T.SPEED_ON) { const r = (u.spd || 100) / p.spd; if (r > 1) { u.sm = (u.sm || 0) + Math.min(2, r); n = Math.floor(u.sm + 1e-9); u.sm -= n; } }       // Speed system: a unit faster than you acts more often, each unit on its own meter
        for (let k = 0; k < n && S.hp > 0 && u.hp > 0; k++) {
          if (k) { Scene.float('Extra turn!', '#ffb27f', uid); await wait(300); }
          await enemyHit(e, p, st, team, u, uid); u.mul = 1;
          if (S.hp > 0 && u.hp > 0 && Math.random() < (u.combo || 0)) { await wait(200); Scene.float('Combo!', '#ffb27f', uid); await enemyHit(e, p, st, team, u, uid); }
        }
      }
      for (const u of aliveFoes(e)) if (u.fs && u.fs.slowLeft > 0) u.fs.slowLeft--;
    }
    else if (st.stun > 0) { st.stun--; e.mul = 1; Scene.float('Stunned!', '#ffd23f', 'enemy'); await wait(400); }       // the enemy (and its minions) lose this turn
    else {
    if (ab && ab.cc && (turn + 1) % ab.cc.every === 0) await heroCC(p, st, ab.cc.type, ab.cc.n || 1);       // boss ability data: cc:{type:'stun'|'frozen'|'suppress', every:N, n}
    for (let k = 0; k < eN && S.hp > 0 && alive(e); k++) {       // eN = 1 unless the Speed system makes the enemy faster than you
      if (k) { Scene.float('Extra turn!', '#ffb27f', 'enemy'); await wait(300); }
      await enemyHit(e, p, st, team); e.mul = 1;
      if (S.hp > 0 && e.hp > 0 && Math.random() < e.combo) { await wait(200); Scene.float('Combo!', '#ffb27f', 'enemy'); await enemyHit(e, p, st, team); }
    }
    for (const m of mins) { if (m.hp <= 0 || S.hp <= 0 || !alive(e)) continue; await wait(200); await enemyHit(e, p, st, team, m, m.id); }       // each living minion hits once, picking its own target
    }
    if (st.slowLeft > 0) st.slowLeft--;
    if (st.tsLeft > 0) st.tsLeft--;
    if (st.supp > 0) st.supp--;
    if (S.hp <= 0 && !(await tryDeath(e, p, st))) break;       // Phoenix Rebirth / Last Word can save you
    if (!alive(e)) break;
    await wait(T.TURN_MS);
  }
  if (S.hp <= 0) { Scene.removeMinions(); return false; }
  // win
  Scene.killEnemy(); GSFX('coin');
  const grp = [e].concat(mins.filter(m => m.group)), bn = e.boss || e.elite ? 1 + p.bounty : 1, xp = Math.round(grp.reduce((s, u) => s + u.xp, 0) * p.xpMul), coins = Math.max(1, Math.round(grp.reduce((s, u) => s + u.coin, 0) * T.COIN_MUL * p.coinMul * bn * rnd(.8, 1.2))), j0 = (e.boss ? 6 : Math.random() < p.junkChance ? 1 + (Math.random() < .3 ? 1 : 0) : 0) * bn, junk = Math.floor(j0) + (Math.random() < j0 % 1 ? 1 : 0);      // Quick Study: EXP; Bounty Hunter: Elites and bosses pay more coins and scrap
  gain(coins, junk); Scene.float('+' + coins, '#ffd23f', 'enemy');
  run.wins = (run.wins || 0) + 1; if (run.cards.veteran) run.vetWins = (run.vetWins || 0) + 1; consTick('fight');                               // Veteran counts these
  if (p.killHeal) heal(p.maxhp * p.killHeal, p);
  { const c = team.find(a => a.comp); if (c) { if (c.down) log('Your companion has fallen and cannot get up.', 'warn'); else { if (c.v === 0) { const h = Math.round(p.maxhp * .05); heal(h, p); Scene.float('+' + h, '#7be07b', 'hero'); } log(`Companion: ${Math.ceil(c.hp)}/${c.max} HP.`, 'muted'); } } }
  run.effects = run.effects.filter(x => --x.fights > 0);       // temporary buffs/nerfs count down per fight
  log(`You defeated ${e.name}${grp.length > 1 ? ' and ' + (grp.length - 1) + ' more' : ''}! +${coins} coins${junk ? ', +' + junk + ' scrap' : ''}, ${e.boss ? '' : ', +' + xp + ' EXP'}` + (Math.random() < T.FOOD_DROP || e.boss ? '. It dropped ' + findFood(e.boss ? 2 : 1, true) : ''));
  if (p.fruitluck && Math.random() < p.fruitluck) log("Forager's Luck: " + findFood(1), 'good');      // Forager's Luck
  if (e.boss || Math.random() < (e.elite ? T.LOOT_ELITE : T.LOOT_FIGHT)) log(findLoot(e.boss ? T.KEEP_BOSS : T.KEEP_DROP), 'good');      // Step 5b: loot drop (a boss always drops)
  { const g = findGear(e.boss ? 1 : e.elite ? T.GEAR_ELITE : T.GEAR_FIGHT); if (g) log(g, 'good'); }      // gear drop (js/gear.js)
  showStats(); await wait(700);
  if (!e.boss) await gainXp(xp);
  if (!e.boss && p.freePick && Math.random() < p.freePick) { log("Fortune's Favourite: a free card pick!", 'good'); await chooseCard(); }                                  // bosses give no EXP / skill pick (the run resets after them)
  if (S.hp < stats().maxhp * .3) log('Your HP is low. Resting would heal you.', 'warn');
  return true;
}
const junkRoll = n => { const x = n * stats().junkMul; return Math.floor(x) + (Math.random() < x % 1 ? 1 : 0); };      // Scavenger: +30% scrap, the fraction is a chance
function gain(c, j) { j = junkRoll(j); run.coins += c; run.junk += j; S.coins += c; S.junk += j; }   // loot is banked right away, so losing keeps it
