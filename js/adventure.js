// ===== Step 3: idle adventure loop =====
// Turn-based fights (you -> enemy -> you ...), encounters (fights, events, creatures that talk), EXP + card picks, hunger, resting by a campfire (also offline), losing, arcs.
// All tuning numbers live in T so balancing is easy.
const T = {
  NODES_PER_DAY: 7,
  HUNGER_STEP: 5,          // hunger used per CONTINUE (100 = full)
  STARVE_HP: .08,          // HP lost per step when starving (share of max HP); starving never kills (stops at 1 HP)
  REST_HUNGER_SEC: 8,      // resting: +1 hunger every N seconds
  REST_HP_SEC: 10,         // resting: +1% max HP every N seconds
  REST_EVENT_SEC: 45,      // resting: a small event finds you every N seconds (app open)
  OFFLINE_EVENT_SEC: 300,  // ...and every N seconds while the app is closed
  OFFLINE_CAP_H: 8,        // resting while the app is closed counts up to N hours
  TURN_MS: 420,            // pause between turns in a fight
  DEF_K: 60, K_ARC: 1.5,               // damage reduction = DEF / (DEF + DEF_K)
  GROUND_IDLE: .62, GROUND_RUN: .47,
  SPEED_ON: true,   // Speed system: false = every fighter acts once per round (the old rules); the Speed stat is hidden too
  ARC_DAYS: [[3, 6], [5, 10], [6, 12]],   // arc length is random (min..max days, inclusive), rolled per run, per arc (index = stage); looped arcs reuse it
  // what a '?' node turns out to be (weights). quiet = nothing happens. Guardrails per day are in planDay().
  ENC: { fight: 28, pack: 5, npc: 22, loot: 10, berries: 6, trap: 6, elite: 5, nothing: 11, place: 12 },   // place = Step 3.9: nobody talks (crossroads, bridge, well...)
  RECENT_N: 3, LUCKY: .03,   // the same role/place never shows twice within the last RECENT_N; 3% of coin rewards are Lucky (x3)
  DAY_MIN_FIGHTS: 2, DAY_MIN_NPC: 1, DAY_MAX_ELITE: 1, MAX_SAME_IN_ROW: 2,
  XP_MUL: 1.5,
  COIN_MUL: 3,             // Step 3.8c: all coin income (fights, treasure, camp tips) x3 to match the cheaper upgrade costs
  COIN_ARC: .5,            // normal fights pay +50% per arc (Arc 2 x1.5, Arc 3 x2); bosses have their own numbers in data.js
  BAG_SLOTS: 8, BAG_STACK: 5, LOOT_SLOTS: 50, LOOT_STACK: 10,   // backpack: slots, items per stack (each food type stacks on its own)
  FOOD_DROP: .15, LOOT_FOOD: .4, // chance an enemy drops a fruit / a treasure also holds one
  LOSE_FOOD: .25,           // defeated: each carried fruit has this chance to be lost             // fewer fights per day since Step 3.5, so each fight gives more EXP
};
const rollArcDays = a => { const r = T.ARC_DAYS[a % STAGES.length] || T.ARC_DAYS[T.ARC_DAYS.length - 1]; return r[0] + Math.floor(Math.random() * (r[1] - r[0] + 1)); };
const daysInArc = () => (run && run.arcDays) || 3;   // old saves without arcDays: 3 days
const xpNeed = lv => 15 + lv * 10;
const stage = a => STAGES[a % STAGES.length];
const tier = a => Math.floor(a / STAGES.length); // after the last arc the list loops, tougher
const rnd = (a, b) => a + Math.random() * (b - a);
function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
const GSFX = n => { try { const a = new Audio('assets/sfx/sfx_' + n + '.ogg?v=' + VER); a.volume = .35; a.play().catch(() => {}); } catch (e) {} };
const CARD_BY_ID = Object.fromEntries(CARDS_ALL.map(c => [c.id, c]));

const DBG = { win: false, ally: null, cc: null };      // ally = an ALLIES id that joins the NEXT fight (debug menu)
// ---------- save ----------
const SAVE_KEY = 'wanderblade_v3';
let S = null; try { S = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) {}
S = S || { coins: 0, junk: 0, arc: 0, run: null, t: Date.now() };
// HP and hunger are permanent (not part of a run) since Step 3.6; old saves take them from the run in progress
if (S.hunger == null) S.hunger = S.run && S.run.hunger != null ? S.run.hunger : 100;
if (S.hp == null) S.hp = S.run && S.run.hp != null ? S.run.hp : null;   // null = full (set in showStats)
S.bag = S.bag || [];
S.book = S.book || {};      // Card Book: ids of cards used in an adventure
S.loot = S.loot || [];      // loot bag: [{id,n}], see LOOT in data.js
if (S.eqUp == null) S.eqUp = true;          // Equip tab: true = the My Equipment panel is pulled up (stats hidden)
S.up = S.up || {};
if (!S.abMig) { S.abMig = 1; if (S.arc > 0 || S.coins > 0 || S.run || Object.keys(S.up).length) for (const h of HEROES.slice(0, 3)) { S.up[h.id] = S.up[h.id] || {}; if (!S.up[h.id].ab) S.up[h.id].ab = { b: 1, u: 1 }; } }      // Step 4d-4a: every hero's ability starts at rank 0; saves that already played keep the rank 1 the first three heroes used to own
S.asks = S.asks || { own: [], eq: null, v: {} };      // arc skills (Step 4c-5): own = ids, eq = the equipped one, v = chosen variant per id
const hero = () => HEROES.find(h => h.id === S.hero) || HEROES[0];       // the selected hero (Equip tab)
const abMin = hid => { const h = HEROES.find(x => x.id === hid); return h && h.abStart != null ? h.abStart : 0; };      // the rank a hero starts with: 0 for every hero (rank 0 does nothing; rank 1 is bought)
const upOf = (hid, key) => {                    // b = levels bought, u = levels switched on (DEF: u = Physical side, m = Magical side)
  const o = ((S.up[hid] || {})[key]) || (key === 'ab' ? { b: abMin(hid), u: abMin(hid) } : { b: 0, u: 0 });
  return key === 'def' ? { b: o.b, u: o.u, m: o.m == null ? o.u : o.m } : o;      // old saves have no m: it starts equal to u
};
const upLocked = () => !!run;                    // Step 3.8b: while a run is active (adventuring OR resting) you can buy, but not switch levels off/on
let chal = null;                                                          // Boss Challenge in progress: { arc, mul, diff } (Step 4c-6)
const arcNow = () => chal ? chal.arc : S.arc;                               // the arc being played (a challenge plays an earlier arc)
const kNow = () => T.DEF_K * Math.pow(T.K_ARC, arcNow() || 0);             // K of the arc being played: x1.5 per arc (enemy DEF grows with it)
const coreCap = () => 10 * ((S.arc || 0) + 1);                             // core levels you may own: 10 per arc (clearing an arc opens the next 10)
const DEF_ARCS = 10;                                                      // 4d-6c: the role cap is reached after this many arcs (10 DEF levels each); every level gives the same blocked %
function defLv(base, L, cap) {                                            // blocked share after L levels: base share + (cap - base share) x L / (10 x DEF_ARCS); returned as DEF points in the current K
  const s0 = base / (base + T.DEF_K), c = Math.max(cap, s0), s = Math.min(c, s0 + (c - s0) * L / (10 * DEF_ARCS)); return s / (1 - s) * kNow();
}
function heroBase(h = hero()) {                 // base stats + Upgrade tab (core % of this hero's base, then its specials)
  const p = Object.assign({}, HERO_BASE, (ROLES[h.role] || {}).base, h.base);
  for (const k in UP_CORE) { const c = UP_CORE[k], o = upOf(h.id, k);
    if (c.hybrid) { const rc = ROLES[h.role] || {}, cp = h.defCap || rc.defCap || .25, cm = h.mdefCap || rc.mdefCap || cp; p.def = defLv(p.def, o.u, cp); p.mdef = defLv(p.mdef, o.m, cm); } else { p[c.stat] *= 1 + c.per * o.u; if (c.stat === 'atk') p.mp *= 1 + c.per * o.u; } }        // the ATK upgrade also raises Magic Power (the attack stat of magical heroes); DEF follows defLv (hybrid: Physical and Magical have their own switched-on levels)
  for (const k of h.sp || []) UP_SPECIAL[k].f(p, Math.min(UP_SPECIAL[k].max, upOf(h.id, k).u));
  if (h.ab && upOf(h.id, 'ab').u > 0) UP_ABILITY[h.ab].f(p, upOf(h.id, 'ab').u);          // hero ability (Character special), rank 1..5 (rank 0 does nothing)
  return p;
}
// every stat of a hero build, even the empty ones (Equip + Upgrade tabs); b = a heroBase() result
const STAT_GROUPS = [['Core', ['maxhp', 'atk', 'mp', 'def', 'mdef']], ['Offense', ['spd', 'crit', 'critDmg', 'acc', 'ppen', 'mpen', 'combo', 'steal', 'vamp']], ['Defense', ['dodge', 'block', 'dr', 'resil', 'thorns']], ['Hero', ['opening', 'lastStand', 'swChance']]];
function statSheet(b, h, adv) {      // adv = the adventure view: card-only stats (Thorns, lifesteal, spellvamp, accuracy, resilience) show only when above 0
                       // the stats EVERY hero has (even when empty) + the hero's own special stats (only the ones in his `sp` list, e.g. 2nd Wind only on the Warden)
  const pc = x => Math.round(x * 1000) / 10 + '%', fm = { n: x => Math.round(x), r: x => Math.round(x * 10) / 10, p: pc, d: x => Math.round(100 * x / (x + kNow())) + '% (' + Math.round(x) + ')' };      // d = DEF: damage blocked first, DEF points in brackets
  const by = {}; for (const s of STATS) { if (s.k === 'spd' && !T.SPEED_ON) continue; const own = s.basic || (h && (h.sp || []).some(k => k === s.spk)), card = s.cardOnly && !s.basic; if (card ? b[s.k] > 0 : own) by[s.k] = s; }      // every basic stat (even at 0) + the hero's own special stats
  return STAT_GROUPS.map(([g, keys]) => { const l = keys.filter(k => by[k]); return l.length ? `<i class="sg">${g}</i>` + l.map(k => { const v = fm[by[k].f](b[k] || 0); return `<span data-k="${k}" data-v="${v}"${by[k].t ? ` data-t="${by[k].t(b)}"` : ''} class="${v === 0 || v === '0%' ? 'z' : ''}">${by[k].n}<b>${v}</b></span>`; }).join('') : ''; }).join('');
}
// tap a stat on any stat sheet: a speech bubble (pointing at the stat) with what it is; tap it again or elsewhere to close
document.addEventListener('click', e => {
  const old = document.querySelector('.stip'), sp = e.target.closest && e.target.closest('.statsheet span[data-k]'), same = old && sp && old.dataset.k === sp.dataset.k && old.parentElement === sp.parentElement;
  if (old) old.remove(); if (!sp || same) return;
  const s = STATS.find(x => x.k === sp.dataset.k), box = sp.parentElement; if (!s) return;
  const tip = document.createElement('div'); tip.className = 'stip'; tip.dataset.k = s.k; tip.innerHTML = `<b>${s.n}</b> <em>${sp.dataset.v}</em><br>${kw(sp.dataset.t || s.d)}`; box.appendChild(tip);
  const cx = sp.offsetLeft + sp.offsetWidth / 2, left = Math.max(0, Math.min(cx - tip.offsetWidth / 2, box.clientWidth - tip.offsetWidth)), above = sp.offsetTop > box.clientHeight / 2;
  tip.style.left = left + 'px'; tip.style.top = (above ? sp.offsetTop - tip.offsetHeight - 9 : sp.offsetTop + sp.offsetHeight + 9) + 'px'; tip.style.setProperty('--ax', (cx - left) + 'px'); if (above) tip.classList.add('up');
});
let resetting = false;
function bookSync() { if (S.run && S.run.cards && !S.run.chal) for (const id in S.run.cards) S.book[id] = 1; }      // cards of the current run go into the Card Book (called before a run is cleared too)
function save() { if (resetting) return; bookSync(); S.t = Date.now(); try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {} }

if (S.chalBak) { const b = S.chalBak; S.hp = b.hp; S.hunger = b.hunger; S.coins = b.coins; S.junk = b.junk; S.bag = b.bag; S.loot = b.loot || S.loot; S.chalBak = null; if (S.run && S.run.chal) S.run = null; }      // the app closed during a Boss Challenge: put everything back
let run = S.run, mode = 'idle', paused = false, busy = false;
if (run) { run.flags = run.flags || {}; run.cb = run.cb || []; run.recent = run.recent || []; run.slots = run.slots || {}; run.spent = run.spent || {}; if (run.cards.openmind) { delete run.cards.openmind; run.slots.skill = 1; } }     // old saves (Step 3.9 fields)

// ---------- hero stats for this run (base + cards + temporary event effects) ----------
function stats() {
  const p = heroBase();
  if (run) {          // cards and effects are hybrid: replay them on a copy that carries Magical DEF as its `def`, then read it back
    const q = Object.assign({}, p, { def: p.mdef, _m: true });
    for (const t of [p, q]) {
      for (const id in run.cards) { const c = CARD_BY_ID[id]; if (!c) continue; if (c.fl) c.fl(t, run.cards[id]); else for (let i = 0; i < run.cards[id]; i++) c.f(t); }
      for (const e of run.effects) t[e.stat] *= e.mult;
    }
    p.mdef = q.def;
  }
  p.maxhp = Math.round(p.maxhp); p.steal = Math.min(.2, p.steal); p.vamp = Math.min(.2, p.vamp); if (run && run.comp && run.comp.hp > 0) p.hungerMul *= 1.1;      // Meadow Companion: +10% hunger while he is alive
  p.arc = S.asks.eq && S.asks.own.includes(S.asks.eq) && ARCSK[S.asks.eq].built !== false ? { id: S.asks.eq, v: Math.min(S.asks.v[S.asks.eq] || 0, ARCSK[S.asks.eq].vars.length - 1) } : null; return p;      // dodge is capped at 55%
}
const heal = (amt, p = stats()) => { S.hp = Math.min(p.maxhp, S.hp + amt); };

// ---------- UI ----------
const ICON = {
  '?': '?', event: '!', nothing: '·',
  npc: '<svg viewBox="0 0 20 20"><path d="M3 3h14a1 1 0 011 1v9a1 1 0 01-1 1H9l-4 4v-4H3a1 1 0 01-1-1V4a1 1 0 011-1z"/></svg>',
  fight: '<svg viewBox="0 0 20 20"><path d="M3 2l2 0 8 8-2 2-8-8zM17 2h-2l-8 8 2 2 8-8zM4 14l2 2-2 2-2-2zM16 14l-2 2 2 2 2-2z"/></svg>',
  loot:  '<svg viewBox="0 0 20 20"><path d="M2 8a8 5 0 0116 0zM2 9h16v8H2z"/></svg>',
  boss:  '<svg viewBox="0 0 20 20"><path d="M10 2a7 7 0 00-7 7c0 2.5 1.3 4.2 3 5v3h8v-3c1.7-.8 3-2.5 3-5a7 7 0 00-7-7zM7 8.5a1.6 1.6 0 110 3.2 1.6 1.6 0 010-3.2zm6 0a1.6 1.6 0 110 3.2 1.6 1.6 0 010-3.2z"/></svg>',
};
ICON.elite = ICON.boss;
const kindIcon = r => r === 'fight' || r === 'pack' || r === 'elite' || r === 'boss' || r === 'npc' || r === 'nothing' ? r : r === 'loot' ? 'loot' : 'event';
function drawTrack() {
  if (!run) return; const p = stats();
  $('tDay').textContent = run.day; $('day').textContent = run.day;
  $('nodes').innerHTML = run.plan.map((n, i) => {
    const show = n.t === '?' && (p.scout || n.seen) ? kindIcon(n.real) : n.t;
    return `<span class="node ${n.t === 'boss' ? 'boss' : n.t === 'elite' ? 'elite' : ''} ${i < run.node ? 'done' : i === run.node ? 'cur' : ''}">${ICON[show]}</span>`;
  }).join('');
}
const r1 = x => Math.round(x * 10) / 10;
function syncComp() {       // keeps the Meadow Companion on the street while the run lasts: appears with the run, HP bar follows run.comp, gone when he falls or the run ends
  const al = Scene._allies(), a = al[1], c = run && run.comp;
  if (c && c.hp > 0) { if (!a) Scene.addAlly(1, { fx: ALLIES.meadow.fx, sc: ALLIES.meadow.sc, hp: c.hp, max: c.max, comp: true }); else if (a.comp && !a.down) Scene.allyHp(1, c.hp, c.max); }
  else if (a && a.comp && !inFight) Scene.removeComp();       // (a fallen Companion stays lying until the fight is over)
}
let inFight = false, curFoe = null, curSt = null, curTeam = [];      // the enemy and allies of the fight in progress (read by the Stats window)
function showStats() {
  syncComp();
  if (typeof updateCardsBtn === 'function') updateCardsBtn();
  const p = stats(), r = run;
  if (S.hp == null) S.hp = p.maxhp; S.hp = Math.min(S.hp, p.maxhp);          // HP carries over between runs (capped at the current max)
  const hp = Math.max(0, Math.ceil(S.hp));
  $('sLv').textContent = r ? r.lv : 1; $('sXp').style.width = r ? (100 * r.xp / xpNeed(r.lv)) + '%' : '0%';
  $('sAtk').textContent = Math.round(p.atk * (r && S.hp < p.maxhp * .5 ? 1 + p.berserk : 1)); $('sDef').textContent = Math.round(p.def); $('sMdef').textContent = Math.round(p.mdef);
  $('sHp').textContent = hp + '/' + p.maxhp; $('sHpBar').style.width = (100 * hp / p.maxhp) + '%';
  const hu = Math.max(0, Math.min(100, S.hunger)), hut = Math.floor(hu) + '/100';
  $('rHungerT').textContent = hut; $('hungerT').textContent = hut;
  Scene.heroHp(hp, p.maxhp, !!r && mode === 'run');
  $('rHunger').style.width = hu + '%'; $('rHunger').classList.toggle('empty', hu <= 0);
  $('rCoins').textContent = r ? r.coins : 0; $('rJunk').textContent = r ? r.junk : 0;
  $('hunger').style.width = hu + '%'; $('coins').textContent = S.coins; $('junk').textContent = S.junk;
  $('stats').innerHTML = statSheet(heroBase(), hero()); if (typeof layoutInv === 'function') layoutInv();
}
function log(text, cls) {
  const p = document.createElement('p'); p.textContent = text; if (cls) p.className = cls;
  const L = $('log'); L.appendChild(p); while (L.children.length > 80) L.firstChild.remove(); L.scrollTop = L.scrollHeight;
}
(function glue() { $('panel').style.top = (Scene.ground * 100) + '%'; requestAnimationFrame(glue); })();
function setBusy(b) { busy = b; $('next').disabled = b; $('rest').disabled = b; }
function setTitle() { const a = arcNow(); $('stageName').textContent = (a + 1) + '. ' + stage(a).name; Scene.setArc(a % STAGES.length, stage(a).theme); }

function setMode(m) {
  mode = m; document.body.classList.toggle('run', m === 'run'); document.body.classList.toggle('rest', m === 'rest'); Scene.setCamp(m === 'rest');
  Scene.setWalking(m === 'run' && !busy); Scene.setGround(m === 'run' ? T.GROUND_RUN : T.GROUND_IDLE);
  $('start').textContent = m === 'rest' ? 'CONTINUE · DAY ' + run.day : 'START';
  if (m === 'run') {
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x.dataset.p === 'adv'));
    document.querySelectorAll('.page').forEach(p => p.classList.toggle('on', p.id === 'p-adv'));
  }
  if (m === 'rest') $('restNote').textContent = 'Resting... events still find you, just slower.';
  setTitle(); showStats(); drawTrack();
}

// ---------- dialogs ----------
function ask(title, msg, yes) {
  return new Promise(res => {
    $('cTitle').textContent = title; $('cMsg').textContent = msg; $('cYes').textContent = yes || 'Yes';
    $('confirmOv').classList.add('on'); SFX('open_001');
    $('cYes').onclick = () => { $('confirmOv').classList.remove('on'); res(true); };
    $('cNo').onclick = () => { $('confirmOv').classList.remove('on'); SFX('back_001'); res(false); };
  });
}
function message(title, msg, ok) {
  return new Promise(res => {
    $('mTitle').textContent = title; $('mMsg').innerHTML = msg; $('mOk').textContent = ok || 'OK';
    $('msgOv').classList.add('on'); $('mOk').onclick = () => { $('msgOv').classList.remove('on'); SFX('click_001'); res(); };
  });
}
// waits that respect pause and stop instantly if the run is abandoned/lost
function wait(ms) {
  const id = run && run.id;
  return new Promise((res, rej) => {
    let t = 0; const iv = setInterval(() => {
      if (!run || run.id !== id) { clearInterval(iv); rej('abort'); return; }
      if (!paused) t += 50 * (S.speed || 1); if (t >= ms) { clearInterval(iv); res(); }
    }, 50);
  });
}

// waits for a scene action (dash, shot, run-up); stops if the run was abandoned/lost meanwhile
async function sc(p) { const id = run && run.id, v = await p; if (!run || run.id !== id) throw 'abort'; return v; }

// ---------- day plan ----------
const fightMul = () => { const c = (run && run.cards) || {}; return (c.dtrouble ? 2 : 1) * (c.brutal ? .5 : 1); };        // how often a '?' is a fight, next to normal (Double Trouble x2, Brutal Expedition x0.5)
function rollDay(W, n, minF) {                  // n '?' nodes by weight, redrawn until the day guardrails hold
  const keys = Object.keys(W), tot = keys.reduce((s, k) => s + W[k], 0);
  const roll = () => { let x = Math.random() * tot; for (const k of keys) if ((x -= W[k]) < 0) return k; return keys[0]; };
  const okDay = d => { const c = k => d.filter(r => r === k).length;
    if (c('fight') + c('elite') + c('pack') < minF || c('npc') < T.DAY_MIN_NPC || c('elite') > T.DAY_MAX_ELITE) return false;
    for (let i = T.MAX_SAME_IN_ROW; i < d.length; i++) if (d.slice(i - T.MAX_SAME_IN_ROW, i + 1).every(r => r === d[i])) return false;
    return true; };
  let d; for (let i = 0; i < 500; i++) { d = Array.from({ length: n }, roll); if (okDay(d)) break; }
  return d;
}
const FIGHT_KEYS = ['fight', 'pack', 'elite'], KCAL = {};
function fightWeights(m, minF) {                // T.ENC with the fight / pack / elite weights scaled so that, AFTER the guardrails, their share of '?' nodes is m times the normal share (tried out once per m, then kept)
  const mk = k => { const W = Object.assign({}, T.ENC); FIGHT_KEYS.forEach(x => W[x] = T.ENC[x] * k); return W; };
  const share = (W, mf) => { let f = 0, t = 0; for (let i = 0; i < 400; i++) rollDay(W, T.NODES_PER_DAY, mf).forEach(r => { t++; if (FIGHT_KEYS.includes(r)) f++; }); return f / t; };
  if (KCAL[m] == null) {
    const goal = Math.min(.85, share(T.ENC, T.DAY_MIN_FIGHTS) * m); let lo = .05, hi = 40;
    for (let i = 0; i < 12; i++) { const mid = Math.sqrt(lo * hi); if (share(mk(mid), minF) < goal) lo = mid; else hi = mid; }
    KCAL[m] = Math.sqrt(lo * hi);
  }
  return mk(KCAL[m]);
}
function planDay() {
  // every node is a '?' (weighted roll from T.ENC) with guardrails; only the arc's last day ends with the (visible) boss
  const last = run.day >= daysInArc(), n = T.NODES_PER_DAY - (last ? 1 : 0), m = fightMul();
  const d = m === 1 ? rollDay(T.ENC, n, T.DAY_MIN_FIGHTS) : rollDay(fightWeights(m, m < 1 ? 1 : T.DAY_MIN_FIGHTS), n, m < 1 ? 1 : T.DAY_MIN_FIGHTS);      // Double Trouble / Brutal Expedition change how often a '?' is a fight
  run.plan = d.map(real => ({ t: '?', real }));
  if (last) run.plan.push({ t: 'boss', real: 'boss' });
  valkPlan();
}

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

async function heroAttack(e, p, st, free) {        // free = {mul}: a counter shot (Shadow Step / Parry): no shot count, no combo, no extras
  if (DBG.win) { DBG.win = false; e.hp = 0; (e.mins || []).forEach(m => { if (m.group) m.hp = 0; }); Scene.enemyHp(0, e.maxhp); Scene.float('DEBUG WIN', '#ff6bd6', 'enemy', true); return; }
  let atk = (p.atype === 'mag' ? p.mp : p.atype === 'hyb' ? p.atk + p.mp : p.atk) * (S.hp < p.maxhp * .5 ? 1 + p.berserk : 1) * (p.atkMul || 1), charged = false, pen = penOf(p, p.atype), miss = false;      // Archmage: x0.5
  if (p.sbash) atk += (.1 + .1 * p.sbash) * (p.def + p.mdef);       // Shield Bash: 20/30/40% of EACH defense (Physical and Magical) is added to ATK (total 40/60/80% of the two)
  if (free) { atk *= free.mul; if (free.counter && p.counterBoost) atk *= 1 + p.counterBoost; }      // Counter Stance: counterattacks deal more
  else {
    st.attacks++;
    if (p.triple && st.attacks % 3 === 0) atk *= 1 + p.triple;
    if (p.opening && st.attacks === 1) atk *= 1 + p.opening;           // Opening Shot (Forest Archer special)
    if (p.eagle && st.attacks % p.eagle.n === 0) { charged = true; pen += p.chpen; atk *= (1 + p.eagle.mul) * (1 + p.deadEye); Scene.float('Eagle Eye!', '#ffd23f', 'hero'); }   // charged arrow, always crits
    if (p.fresh && st.t < 2) atk *= 1 + p.fresh;                       // Fresh Legs: the first 2 rounds
    if (p.counterStance && st.counter) { atk *= 1 + p.counterStance; st.counter = false; }   // Counter Stance: the attack after a counterattack
    if (p.momentum) atk *= 1 + p.momentum * Math.min(10, st.attacks - 1);                                            // Momentum
    if (st.spell) { atk *= 1 + p.spellblade; st.spell = false; }       // Spellblade: the attack after a skill cast
    if (p.dice) { const r = 1 + Math.floor(Math.random() * 6); if (r === 6) { atk *= 3; Scene.float('Six!', '#ffd23f', 'hero'); } else if (r === 1) miss = true; }   // Loaded Dice
  }
  const crit = !miss && (charged || Math.random() < p.crit); if (crit) atk *= p.critDmg;
  const t = pickFoe(e), id = t.id || 'enemy';      // boss fights: a living minion is the target first (decoy); packs: every enemy by its threat
  if (miss) { await sc(Scene.attack('hero', t.off || 0)); Scene.float('Miss!', '#9fe3ff', id); GSFX('jump'); }
  else {
    let dmg = Math.max(1, Math.round(reduceT(atk * rnd(.9, 1.1), t.def, t.mdef, p.atype, pen) * (p.execute && t === e && e.hp < e.maxhp * .5 ? 1 + p.execute * (e.boss ? .25 : e.elite ? .5 : 1) : 1)));      // Finisher: +40% below half HP (Elite half, Boss a quarter)
    await sc(Scene.attack('hero', t.off || 0));
    t.hp -= dmg; Scene.hurt(id, crit); GSFX('bump');
    if (t.id) Scene.minionHp(t.slot, t.hp, t.maxhp); else Scene.enemyHp(t.hp, t.maxhp);
    Scene.float(dmg + (crit ? '!' : ''), crit ? '#ffd23f' : '#ffffff', id, crit);
    if (t.id && t.hp <= 0) { await wait(150); Scene.killMinion(t.slot); log(`You take down the ${t.name}!`, 'good'); }
    await reap(e);
    if (p.steal) { heal(dmg * p.steal, p); showStats(); }
  }
  if (!free && alive(e)) {                           // skill cards: on a crit, then every Nth normal attack
    if (crit) for (const [sid, d] of SKS(p)) if (d.trig.crit && alive(e)) await castSkill(e, p, st, sid);
    for (const [sid, d] of SKS(p)) if (d.trig.atk && st.attacks % d.trig.atk === 0 && alive(e)) await castSkill(e, p, st, sid);
  }
}
// ---------- skill engine (Step 4b Stages B + C): same rules as the sim (tools/balance_sim.js cast()). No animations yet: a label on the hero + damage numbers ----------
const SK_COL = { spark: '#ffe14d', frost: '#8fd8ff', fireball: '#ff8a3d', venom: '#7be07b', meteor: '#ff6b3d', drain: '#c58bff', barrage: '#d9a8ff', starfall: '#ffd6ff', ember: '#ff9a4d', mending: '#fff3a0', chainlight: '#ffe14d', vine: '#8fe06b', blizzard: '#8fd8ff', dshield: '#fff3a0', storm: '#ffe14d', tempest: '#ffe14d', inferno: '#ff6b3d', phoenix: '#ffb050', timestop: '#d9c8ff', wisp: '#d9a8ff', rockfall: '#c9a36b', siphon: '#c58bff', thunderclap: '#ffe14d', ashwave: '#ff8a3d', lastspark: '#fff3a0' };
const SKS = p => Object.keys(p.sk || {}).map(id => [id, SK_ALL[id]]).filter(([, d]) => d && d.trig);     // castable skills (passives like Echo have no trigger)
const cdEff = (d, p) => Math.max(1, Math.round((d.trig.cd + (p.echo ? 1 : 0)) * (p.cdMul || 1)));         // Echo +1, Overclock x0.5
async function castSkill(e, p, st, id, opt = {}) {  // one cast: magic damage (no crit) on the first living minion or the boss (or all of them), then burn/poison, slow, stun, heal, shield
  if (st.supp > 0 && !opt.who) return false;          // Suppressed: no skills (the Companion is not suppressed)
  const d = SK_ALL[id], lv = p.sk[id], col = SK_COL[id] || '#c58bff', ign = 1 - (1 - (d.ign || 0)) * (1 - (p.arcPen || 0)) * (1 - penOf(p, d.type || 'mag'));
  let m = 1 + (d.up == null ? .2 : d.up) * (lv - 1); if (SK_FIRE.has(id) && p.fireUp) m *= 1 + p.fireUp; if (p.skillMul) m *= p.skillMul; if (opt.pow) m *= opt.pow;       // opt.who / opt.pow: cast by the Companion, at part power
  const wh = opt.who || 'hero';
  if (p.castCost && !opt.who) { S.hp = Math.max(1, S.hp - S.hp * p.castCost); showStats(); }                            // Overclock: each cast costs HP
  Scene.float(d.n + '!', col, wh); GSFX('magic'); await wait(220);
  const hitL = [];       // the enemies this cast hit (burn / poison / slow / stun go to them)
  if (d.mul) for (let i = 0; i < (d.times || 1) && alive(e); i++) {
    const living = (e.mins || []).filter(x => x.hp > 0), tgs = e.pack ? (d.area ? aliveFoes(e) : [pickFoe(e)]) : d.area ? living.concat([e]) : [living[0] || e];
    for (const t of tgs) { if (!hitL.includes(t)) hitL.push(t);
      const tid = t.id || 'enemy', dm = Math.max(1, Math.round(reduceT(Math.max(p.atk, p.mp) * d.mul * m * rnd(.9, 1.1), t.def * (1 - ign), t.mdef * (1 - ign), d.type || 'mag', 0)));
      t.hp -= dm; Scene.hurt(tid, false); GSFX('bump');
      if (t.id) Scene.minionHp(t.slot, t.hp, t.maxhp); else Scene.enemyHp(t.hp, t.maxhp);
      Scene.float(dm, col, tid);
      if (t.id && t.hp <= 0) { await wait(150); Scene.killMinion(t.slot); log(`You take down the ${t.name}!`, 'good'); }
      if (d.drain || p.vamp) { heal(dm * ((d.drain || 0) + (p.vamp || 0)), p); showStats(); }      // Spellvamp (stat) + the skill's own drain
    }
    await reap(e);
    if (i < (d.times || 1) - 1) await wait(130);
  }
  if (d.heal) { const h = Math.round(p.maxhp * d.heal * m); heal(h, p); Scene.float('+' + h, '#7be07b', 'hero'); showStats(); }
  if (d.shield) { st.divSh = true; st.shield = (st.shield || 0) + p.maxhp * d.shield * m; Scene.float('Shield!', col, 'hero'); Scene.heroShield(st.shield, p.maxhp); }
  if (e.pack && !hitL.length && (d.dot || d.slow || d.stun)) hitL.push(pickFoe(e));
  for (const t of e.pack ? hitL.filter(x => x.hp > 0) : alive(e) ? [e] : []) {          // status effects: every enemy has its own (packs); the leader's live in st
    const fs = foeFs(t, st, e), tid = t.id || 'enemy';
    if (d.dot) addDot(fs, { pct: d.dot.pct * m, left: d.dot.n, col, kind: id === 'venom' ? 'poison' : 'burn' }, id === 'venom' ? 'Poisoned' : 'Burning', tid);
    if (d.slow) { fs.slowK = d.slow.k; fs.slowLeft = d.slow.n; Scene.float('Slowed', col, tid); }
    if (d.stun) { fs.stun = Math.max(fs.stun || 0, d.stun); Scene.float('Stunned!', col, tid, true); }
  }
  if (d.resetCd) for (const x in st.cd) st.cd[x] = Math.max(0, cdEff(SK_ALL[x], p) - 1);                   // Tempest: every cooldown is ready next round
  if (p.spellblade && !opt.who) st.spell = true;                                                                          // Spellblade
  if (p.echo && !opt.echo && alive(e)) await castSkill(e, p, st, id, { echo: true, triggered: true });        // Echo: casts twice, the second does not retrigger
  if (!opt.triggered) for (const [cid, cd] of SKS(p)) if (cd.trig.cast && alive(e) && (cd.chance == null || Math.random() < cd.chance)) await castSkill(e, p, st, cid, { triggered: true });   // Chain Lightning / Storm Caller
  await wait(180);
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
  if (p.lastWord && !st.lw) { st.lw = 1; S.hp = 1; const dm = Math.max(1, Math.round(st.taken * p.lastWord)); e.hp -= dm; Scene.enemyHp(e.hp, e.maxhp); Scene.hurt('enemy', true); Scene.float('Last Word! ' + dm, '#ff6bd6', 'enemy', true); GSFX('magic'); showStats(); await wait(500); return true; }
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
    fs.dots = fs.dots.filter(d => d.left > 0); dm = Math.max(1, Math.round(dm)); t.hp -= dm;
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
    if (p.resolve && st.resolve < p.resolve.max) { st.resolve++; setTimeout(() => Scene.float('Resolve x' + st.resolve, '#ffb27f', 'hero'), 250); }      // dodges build Iron Resolve too
    if (p.swChance && Math.random() < p.swChance) { const h = Math.round(src.atk * (src.mul || 1) * p.swHeal); heal(h, p); Scene.float('+' + h, '#7be07b', 'hero'); }      // ...and can trigger Second Wind
    if (p.shadow) {                                                                          // Shadow Step (Knife Scout): 1-4 free counter knives after every dodge
      await wait(250); Scene.float('Shadow Step!', '#c9a8ff', 'hero');
      const kn = p.shadow.lo + Math.floor(Math.random() * (p.shadow.hi - p.shadow.lo + 1));
      for (let i = 0; i < kn && alive(e); i++) { if (i) await wait(180); await heroAttack(e, p, st, { mul: p.shadow.mul, counter: true }); }
      st.counter = true;
    }
    if (p.parryCtr && alive(e)) { await wait(250); Scene.float('Parry!', '#ffd23f', 'hero'); await heroAttack(e, p, st, { mul: p.parryCtr, counter: true }); st.counter = true; }      // Parry: a dodge counterattacks for 50% of the attack
    await avoidTrig(e, p, st);
    return; }
  const raw = src.atk * (src.mul || 1) * ((src.fs || st).slowLeft > 0 ? 1 - (src.fs || st).slowK : 1) * rnd(.9, 1.1); const et = src.dtype || 'phys'; const rd = p.resolve ? 1 + st.resolve * p.resolve.def : 1; let dmg = reduceT(raw, p.def * rd, p.mdef * rd, et, 0) * p.dmgTaken * (1 - p.dr);      // rd = Iron Resolve stacks (% of his DEF); p.dr = Damage Reduction
  dmg *= 1 - (st.rnd === 1 ? p.isk1 : p.isk2);      // Iron Skin: Damage Reduction, stronger in the first round
  const blocked = Math.random() < p.block; if (blocked) dmg *= .5;                         // Block (Blade Warden special)
  if (p.lastStand && S.hp < p.maxhp * .5) dmg *= 1 - p.lastStand;                          // Last Stand
  dmg = Math.max(1, Math.round(dmg));
  let sh = 0; if (st.shield > 0) { sh = Math.min(st.shield, dmg); st.shield -= sh; dmg -= sh; if (st.shield <= 0) { st.divSh = false; st.wardOn = false; } Scene.heroShield(st.shield, p.maxhp); }      // Divine Shield absorbs first
  S.hp -= dmg; st.taken += dmg; consTick('hit');
  if (p.resolve && st.resolve < p.resolve.max) { st.resolve++; setTimeout(() => Scene.float('Resolve x' + st.resolve, '#ffb27f', 'hero'), 250); }     // Iron Resolve: +hybrid DEF per hit taken this fight (see resolveAtk)
  Scene.hurt('hero', dmg > p.maxhp * .15); Scene.float((dmg > 0 ? '-' + dmg : 'Shield') + (blocked ? ' Block' : ''), blocked ? '#9fd0ff' : DMG_COL[et], 'hero'); GSFX('hurt');
  if (S.hp > 0 && p.swChance && Math.random() < p.swChance) {                            // Second Wind: heal 40% of the raw hit (before DEF/block)
    const h = Math.round(raw * p.swHeal); heal(h, p); await wait(150); Scene.float('+' + h, '#7be07b', 'hero');
  }
  if (p.thorns && e.hp > 0) { const r = Math.max(1, Math.round(dmg * p.thorns)); e.hp -= r; Scene.enemyHp(e.hp, e.maxhp); Scene.float(r, '#d9a8ff', 'enemy'); if (p.resolve && p.resolve.heal) { const h = Math.max(1, Math.round(r * p.resolve.heal)); heal(h, p); Scene.float('+' + h, '#7be07b', 'hero'); } }      // Iron Resolve rank 5: heals half of the Thorns damage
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
  const p = stats(), team = ids.map(id => { const d = ALLIES[id], en = d.of === 'enemy', b = e.base = e.base || { maxhp: e.maxhp, atk: e.atk, def: e.def || 0, mdef: e.mdef == null ? e.def || 0 : e.mdef }, mx = Math.round((en ? b.maxhp : p.maxhp) * d.hp); return { id, def: d, slot: d.slot, hp: mx, max: mx, atk: (en ? b.atk : p.atk) * d.atk, df: d.all ? p.def * d.all : en ? b.def * d.def : d.def, mdf: d.all ? p.mdef * d.all : en ? b.mdef * d.mdef : d.mdef, down: false }; });
  if (e.boss && !planted && S.arc === 0 && !chal && !window.NO_INTRO) { await bossIntro(e, team); planted = true; }       // Step 3.10d-2: the Boar King's intro cutscene (js/encounters.js); Skip is on screen
  const cm = run && run.comp; if (cm && cm.hp > 0) team.unshift({ id: 'meadow', def: ALLIES.meadow, slot: 1, hp: cm.hp, max: cm.max, atk: 0, df: p.def, mdf: p.mdef, down: false, comp: true, v: cm.v });
  team.forEach(a => { const lv = (p.summonLv || {})[a.id]; if (lv > 1) { const k = 1 + .2 * (lv - 1); a.hp = a.max = Math.round(a.hp * k); a.atk *= k; } });       // card allies grow with the card's level
  if (!team.length) { try { return await fightCore(e, planted, []); } finally { curFoe = null; curSt = null; curTeam = []; } }
  const vt = team.find(a => a.id === 'valkyrie');
  syncComp(); team.forEach(a => { if (a.comp) a.here = true; });       // the Companion is already standing next to you
  team.forEach(a => { if (!a.here) Scene.addAlly(a.slot, { fx: a.def.fx, sc: a.def.sc, off: a.def.off, hp: a.hp, max: a.max, arrive: true }); log(`${a.def.name} fights at your side.`, 'good'); });
  let ok = false;
  inFight = true;
  try { ok = await fightCore(e, planted, team); return ok; }
  finally {
    inFight = false; curFoe = null; curSt = null; curTeam = []; Scene.heroShield(0, 1);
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
  const p = stats(), st = { attacks: 0, hitTaken: false, resolve: 0, dots: [], skip: 0, supp: 0, ccName: 'Stunned', stun: 0, slowK: 0, slowLeft: 0, cd: {}, once: {}, shield: 0, taken: 0, t: 0, counter: false, spell: false, copy: 0, pact: 0 }, mins = (e.packUnits || []).slice(); curSt = st; e.minUsed = 0; e.mins = mins; e.base = e.base || { maxhp: e.maxhp, atk: e.atk, def: e.def || 0, mdef: e.mdef == null ? e.def || 0 : e.mdef };       // mins = the boss's minions (Step 3.10c)
  if (p.underdog && (e.boss || e.elite)) { const k = 1 + p.underdog; p.atk *= k; p.def *= k; p.mdef *= k; Scene.float('Underdog!', '#ffd23f', 'hero'); }      // Underdog: +25% ATK and DEF against bosses and elites
  for (let i = 0; i < (p.coinToss || 0); i++) { if (Math.random() < .5) { p.atk *= 1.5; Scene.float('Heads! +50% ATK', '#ffd23f', 'hero'); } else { p.def *= 1.5; p.mdef *= 1.5; Scene.float('Tails! +50% DEF', '#9fd0ff', 'hero'); } await wait(300); }      // Coin Toss
  if (p.arc && p.arc.id === 'ward') { const sh = [.10, .20][p.arc.v]; st.wardOn = true; st.shield += p.maxhp * sh; Scene.heroShield(st.shield, p.maxhp); Scene.float('Ward!', '#8fe08f', 'hero'); }      // Verdant Ward: opening shield
  for (let turn = 0; turn < 300; turn++) {
    st.rnd = turn + 1; st.fwardOn = !!p.fward && turn === 0; await roundStart(e, p, st, turn);
    if (DBG.cc) { const t = DBG.cc; DBG.cc = null; await heroCC(p, st, t, 1); }       // debug: stun / freeze / suppress me
    let hN = 1, eN = 1;       // actions this round (Speed system): the faster side gains speed / other speed, acts per whole point, keeps the rest; at most 2
    if (T.SPEED_ON) { const r = p.spd / (e.spd || 100); if (r >= 1) { st.hm = (st.hm || 0) + Math.min(2, r); hN = Math.floor(st.hm + 1e-9); st.hm -= hN; } else { st.em = (st.em || 0) + Math.min(2, 1 / r); eN = Math.floor(st.em + 1e-9); st.em -= eN; } }
    const lost = st.skip > 0; if (lost) { st.skip--; Scene.float(st.ccName + ': turn lost', '#ffd23f', 'hero'); await wait(450); }      // Stunned / Frozen: you skip your turn
    // your turn: normal hits, each can start a combo chain (Overdrive / Hourglass: every 2nd round you get the whole turn twice)
    for (let x = 0; x < (lost ? 0 : hN + (p.overdrive && (turn + 1) % p.overdrive === 0 ? 1 : 0)) && alive(e); x++) {
      if (x) { Scene.float('Extra turn!', '#ffd23f', 'hero'); await wait(300); }
      for (let h = 0; h < p.hits && alive(e); h++) {
        await heroAttack(e, p, st);
        for (let c = 0; alive(e) && c < p.comboMax && Math.random() < p.combo; c++) { await wait(200); Scene.float('Combo!', '#7fd8ff', 'hero'); await heroAttack(e, p, st); if (p.chain && alive(e) && Math.random() < p.chain) { await wait(200); Scene.float('Chain!', '#7fd8ff', 'hero'); await heroAttack(e, p, st, { mul: .5 }); } }
        if (h < p.hits - 1) await wait(220);
      }
    }
    if (alive(e) && !lost) await cdStage(e, p, st);
    if (alive(e) && !lost && p.arc && p.arc.id === 'mark' && (turn + 1) % 4 === 0) await markStrike(e, p, st);                                                                   // "every N rounds" skills
    if (p.drain) { S.hp = Math.max(1, S.hp - p.maxhp * p.drain); showStats(); }                                // Borrowed Power: costs life every round, never kills
    if (p.reaper && !e.boss && alive(e) && e.hp < e.maxhp * .25) { e.hp = 0; Scene.enemyHp(0, e.maxhp); Scene.float("Reaper's Mark!", '#c58bff', 'enemy', true); GSFX('magic'); await wait(400); }
    await reap(e);
    if (!alive(e)) break;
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
  showStats(); await wait(700);
  if (!e.boss) await gainXp(xp);
  if (!e.boss && p.freePick && Math.random() < p.freePick) { log("Fortune's Favourite: a free card pick!", 'good'); await chooseCard(); }                                  // bosses give no EXP / skill pick (the run resets after them)
  if (S.hp < stats().maxhp * .3) log('Your HP is low. Resting would heal you.', 'warn');
  return true;
}
const junkRoll = n => { const x = n * stats().junkMul; return Math.floor(x) + (Math.random() < x % 1 ? 1 : 0); };      // Scavenger: +30% scrap, the fraction is a chance
function gain(c, j) { j = junkRoll(j); run.coins += c; run.junk += j; S.coins += c; S.junk += j; }   // loot is banked right away, so losing keeps it

// ---------- EXP + card picks ----------
async function gainXp(x) {
  run.xp += x;
  while (run.xp >= xpNeed(run.lv)) {
    run.xp -= xpNeed(run.lv); run.lv++; GSFX('magic'); Scene.float('LEVEL UP!', '#ffd23f', 'hero', true);
    log('Level ' + run.lv + '!', 'good'); showStats(); await wait(500);
    await chooseCard();
    const p = stats(); heal(p.maxhp * .1, p);
  }
  showStats(); save();
}
// ---------- card framework (Step 4b, Stage A) ----------
// 3 Skill + 3 Unique + 3 Stat slots, plus 1 Mythic slot (Mythic comes only from the altar event). Picking a new card of a full type = Swap.
// Cards are never offered twice: an owned card only gets stronger through an Upgrade card. Skip = a few coins. All numbers are PLACEHOLDERS (balance comes last).
const TYPE_NAME = { skill: 'Skill', unique: 'Unique', stat: 'Stat', mythic: 'Mythic', upgrade: 'Upgrade' };
const HERO_KEY = { ranger1: 'archer', ranger2: 'scout', ranger3: 'warden' };      // hero-only cards (c.hero) use these short names
const owned = id => (run.cards[id] || 0);
const slotCards = s => CARDS_ALL.filter(c => c.slot === s && owned(c.id) > 0);
const slotMax = s => (SLOT_MAX[s] || 0) + ((run.slots || {})[s] || 0);      // Slot Scroll: +1 slot of the type you chose
const SCROLL_TYPES = ['skill', 'unique', 'stat'], scrollFree = () => SCROLL_TYPES.filter(t => !((run.slots || {})[t]));       // [placeholder] at most +1 per type
// Consumables (4d-10): a card with `cons: {on, n}` removes itself when its rule fires. on: 'save' (it saved you), 'use' (picked: instant), 'hit' (you take a hit), 'fight' (n fights won).
// A spent card leaves its slot and cannot be found again this adventure (run.spent).
function consume(id, why) { const c = CARD_BY_ID[id]; if (!c || !owned(id)) return; delete run.cards[id]; (run.spent = run.spent || {})[id] = 1; if (run.cons) delete run.cons[id]; log(`${c.n} is spent${why ? ' (' + why + ')' : ''}.`, 'warn'); updateCardsBtn(); }
function consTick(on) { if (!run) return; for (const id in run.cards) { const c = CARD_BY_ID[id]; if (!c || !c.cons || c.cons.on !== on) continue; if (on === 'fight') { run.cons = run.cons || {}; run.cons[id] = (run.cons[id] == null ? c.cons.n : run.cons[id]) - 1; if (run.cons[id] > 0) continue; } consume(id); } }
const slotFull = s => slotCards(s).length >= slotMax(s);
const upGain = (u, c) => Math.min((UP_TABLE[u] || {})[c.r] || 0, c.max - owned(c.id));
const upTargets = u => CARDS_ALL.filter(c => c.slot !== 'mythic' && !c.cons && owned(c.id) > 0 && upGain(u, c) > 0);
const ALLY_CARDS = ['stray', 'clone'];       // cards that add an ally to summon slot 1: hidden while the Companion holds it (hero + 2 allies at most)
const cardOk = c => !owned(c.id) && !(run.spent || {})[c.id] && !(c.id === 'slotscroll' && !scrollFree().length) && !(run && run.comp && ALLY_CARDS.includes(c.id)) && !(c.id === 'finaldest' && run.day >= daysInArc()) && (c.id !== 'counter' || HERO_KEY[S.hero] === 'scout' || owned('parry')) && (c.live || OFFER_INACTIVE) && (!c.hero || c.hero === (HERO_KEY[S.hero] || S.hero));
const slotBar = () => ['skill', 'unique', 'stat', 'mythic'].map(s => `${TYPE_NAME[s]} ${slotCards(s).length}/${slotMax(s)}`).join(' · ');
const skipCoins = () => Math.round(6 * (1 + .5 * S.arc));                        // [placeholder] Skip reward
function wpick(list, w) {                                                         // weighted pick, removes the item from list
  const tot = list.reduce((s, c) => s + w(c), 0); let r = Math.random() * tot;
  const i = list.findIndex(c => (r -= w(c)) < 0); return list.splice(i < 0 ? 0 : i, 1)[0];
}
const LEG_PITY = .6, LEG_GUARANTEE = 6;                                            // [placeholder, unmeasured] Legendary pity strength per missed offer; after this many misses the next offer is forced to contain one
function buildOffer(mythicOnly) {
  if (mythicOnly) return CARDS_ALL.filter(c => c.slot === 'mythic' && cardOk(c)).sort(() => Math.random() - .5).slice(0, 3);
  const pity = run.pity || 0, luck = 1 + (run.luck || 0);                         // hidden: pity grows each offer without a Rare+; luck has no source yet
  const pool = CARDS_ALL.filter(c => c.slot !== 'mythic' && cardOk(c));
  const types = ['skill', 'unique', 'stat'].filter(t => pool.some(c => c.slot === t)), allFull = types.every(slotFull);
  const lp = run.lpity || 0;                                                      // Legendary pity: offers in a row without a Legendary
  const rw = r => RARITY[r].w * (RANK[r] >= 1 ? (1 + .25 * pity) * luck : 1) * (r === 'legendary' ? 1 + LEG_PITY * lp : 1);     // [placeholder] Rare+ pity +25% per miss; Legendary pity +60% per miss
  const wt = c => allFull ? 1 : slotFull(c.slot) ? .5 : 1.6;                       // types with free slots show more, full ones less (all full = equal)
  const pickCard = (forceLeg, notType) => {                                        // rarity first (so the number of cards in a rarity does not change its odds), then a card of that rarity; notType = skip that card type
    const P = notType ? pool.filter(c => c.slot !== notType) : pool;
    let rs = ['common', 'rare', 'epic', 'legendary'].filter(r => P.some(c => c.r === r)); if (!rs.length) return null;
    if (forceLeg && rs.includes('legendary')) rs = ['legendary'];
    const r = wpick(rs.map(x => ({ r: x })), o => rw(o.r)).r, own = P.filter(c => c.r === r);
    return pool.splice(pool.indexOf(wpick(own, wt)), 1)[0];
  };
  let up = null;
  const nOwned = CARDS_ALL.filter(c => c.slot !== 'mythic' && owned(c.id)).length, ups = ['common', 'rare', 'epic', 'legendary'].filter(u => upTargets(u).length);
  if (ups.length && Math.random() < Math.min(.45, .04 * nOwned + (['skill', 'unique', 'stat'].some(slotFull) ? .12 : 0))) {   // [placeholder] more often as you own more / a type fills
    const u = wpick(ups.map(r => ({ r })), c => rw(c.r)).r;
    up = { id: 'up_' + u, n: 'Upgrade', r: u, type: 'upgrade', d: 'Choose one of your cards to level up. Stronger rarity upgrades more levels.' };
  }
  const out = [], forceLeg = lp >= LEG_GUARANTEE && !(up && up.r === 'legendary');            // soft guarantee after LEG_GUARANTEE offers without a Legendary
  const nOff = 3 + (owned('wideoffer') ? 1 : 0);                                  // Wide Offer: 4 cards
  while (out.length < (up ? nOff - 1 : nOff) && pool.length) { const c = pickCard(forceLeg && !out.length); if (!c) break; out.push(c); }
  if (!up && out.length >= 2 && out.every(c => c.slot === out[0].slot)) { const o = pickCard(false, out[0].slot); if (o) out[out.length - 1] = o; }      // an offer never holds only one card type
  if (up) out.splice(Math.floor(Math.random() * (out.length + 1)), 0, up);
  run.pity = out.some(c => RANK[c.r] >= 1) ? 0 : pity + 1;
  run.lpity = out.some(c => c.r === 'legendary') ? 0 : lp + 1;
  return out;
}
const CICON = {
  stat: '<svg viewBox="0 0 20 20"><path d="M15 2h3v3L8 15l-3-3zM3 13l4 4-2 1-3-3z"/></svg>',
  skill: '<svg viewBox="0 0 20 20"><path d="M11 1L3 11h6l-1 8 8-10h-6z"/></svg>',
  unique: '<svg viewBox="0 0 20 20"><path d="M10 2c4 3 6 6 6 9a6 6 0 01-12 0c0-3 2-6 6-9z"/></svg>',
  upgrade: '<svg viewBox="0 0 20 20"><path d="M10 2l7 8h-4v8H7v-8H3z"/></svg>',
  mythic: '<svg viewBox="0 0 20 20"><path d="M10 1l2.6 6 6.4.6-4.9 4.3 1.5 6.3L10 15l-5.6 3.2 1.5-6.3L1 7.6 7.4 7z"/></svg>',
};
// ---- card strip: one text strip fixed at the bottom of the screen; tap it to close (Card Book, Your cards, upgrade / replace screens)
function tipShow(ov, html) { const t = $('tipStrip'); t.innerHTML = html + '<small>Tap here to close</small>'; t.scrollTop = 0; t.classList.add('on'); ov.classList.add('tipOn'); }
function tipHide() { $('tipStrip').classList.remove('on'); document.querySelectorAll('.ov.tipOn').forEach(o => o.classList.remove('tipOn')); document.querySelectorAll('.ccard.sel').forEach(x => x.classList.remove('sel')); }
$('tipStrip').onclick = tipHide;
const ROMAN = ['', 'I', 'II', 'III', 'IV'];
// Card text with the level highlight (C2): numbers that change between levels are highlighted like an upgrading stat; c.at = one text per level. from > 0 shows "old → new" for those numbers.
const NUM_RE = /\d+(?:\.\d+)?%?/g;
function cardTxt(c, lv, from) {
  const L = c.at || [c.d], tk = s => String(s).match(NUM_RE) || [], cur = L[Math.min(Math.max(lv, 1), L.length) - 1], old = from && from !== lv ? tk(L[Math.min(Math.max(from, 1), L.length) - 1]) : null;
  const mine = tk(cur), diff = mine.map((x, k) => L.some(o => tk(o)[k] !== x)); let k = 0;
  return kw(String(cur).replace(NUM_RE, m => { const d = diff[k], o = old && old[k]; k++; return d ? uv(o && o !== m ? o + ' → ' + m : m) : m; }));
}
const cardBtn = (c, i, tag, to, from) => {
  const R = RARITY[c.r], t = c.slot === 'mythic' ? 'mythic' : c.type;
  return `<button class="card" data-i="${i}" style="--rc:${R.color}"><span class="cic"><span class="rt">${R.name}</span>${CICON[t]}</span>
    <span class="ctx"><b>${c.n}${tag ? ` <i>${tag}</i>` : ''}</b><span>${c.type === 'upgrade' ? c.d : cardTxt(c, to || 1, from)}</span><em class="ty">${TYPE_NAME[t]}${c.live === false ? ' · effect not built yet' : ''}</em></span></button>`;
};
function chooseCard(opts = {}) {                 // level-up offer (3 cards, maybe one is an Upgrade). opts.mythic = the altar's three Mythic gifts
  const mythic = !!opts.mythic, offer = opts.legUp ? [{ id: 'up_legendary', n: 'Upgrade', r: 'legendary', type: 'upgrade' }] : buildOffer(mythic);       // opts.legUp = a Boss Challenge pick: Legendary Upgrade only if (!offer.length) return Promise.resolve();
  $('cardOv').classList.toggle('mythic', mythic); $('cardOv').classList.add('on'); SFX('open_001');
  return new Promise(res => {
    const done = () => { tipHide(); $('cardOv').classList.remove('on'); showStats(); drawTrack(); save(); res(); };
    const useScroll = () => {         // Slot Scroll: pick a type, +1 slot, the card is never stored
      const f = scrollFree(); $('cardGo').style.display = 'none'; $('cardList').className = ''; $('cardSub').textContent = 'Which type gets a new slot?'; $('cardSkip').style.display = 'none'; $('cardBack').style.display = ''; $('cardBack').onclick = showOffer;
      $('cardList').innerHTML = f.map((t, i) => `<button class="card" data-i="${i}" style="--rc:${RARITY.legendary.color}"><span class="cic">${CICON[t]}</span><span class="ctx"><b>${TYPE_NAME[t]} slot</b><span>${slotCards(t).length}/${slotMax(t)} now</span></span></button>`).join('');
      listen(i => { const t = f[i]; (run.slots = run.slots || {})[t] = 1; GSFX('select'); log(`Slot Scroll: +1 ${TYPE_NAME[t]} slot.`, 'good'); done(); });
    };
    const learn = c => { run.cards[c.id] = 1; GSFX('select'); log('Learned ' + c.n + '.', 'good'); done(); };
    const listen = fn => $('cardList').querySelectorAll('.card').forEach(b => b.onclick = () => fn(+b.dataset.i));
    const showOffer = () => {
      $('cardSub').textContent = mythic ? 'The altar grants a gift. Choose one.' : 'Level ' + run.lv + '! Pick a card.';
      $('cardSlots').textContent = slotBar();
      tipHide(); $('cardGo').style.display = 'none'; $('cardList').className = '';
      $('cardList').innerHTML = offer.map((c, i) => cardBtn(c, i, c.type === 'upgrade' ? '' : c.instant ? 'use' : slotFull(c.slot) ? 'swap' : c.max > 1 ? 'Lv 1/' + c.max : '')).join('');
      $('cardBack').style.display = 'none';
      $('cardSkip').style.display = mythic ? 'none' : ''; $('cardSkip').textContent = `Skip (+${skipCoins()} coins)`;
      $('cardSkip').onclick = () => { gain(skipCoins(), 0); GSFX('coin'); log(`You skip the pick. +${skipCoins()} coins.`, 'muted'); done(); };
      listen(i => { const c = offer[i]; c.type === 'upgrade' ? showTargets(c) : c.instant ? useScroll() : slotFull(c.slot) ? showSwap(c) : learn(c); });
    };
    const sub = (txt, list, tags, fn, ups, extra) => {          // second screen (choose an upgrade target / a card to replace): tiles like Your cards, tap = select + strip, then the button
      tipHide(); $('cardSub').textContent = txt; $('cardSkip').style.display = 'none'; $('cardBack').style.display = ''; $('cardBack').onclick = () => { tipHide(); showOffer(); }; $('cardGo').style.display = ''; $('cardGo').disabled = true; $('cardGo').textContent = ups ? 'Upgrade' : 'Replace';
      const tn = c => TYPE_NAME[c.slot === 'mythic' ? 'mythic' : c.type]; let h = '', last = '', sel = -1;
      list.forEach((c, i) => { if (c.slot !== last) { last = c.slot; h += `<h4>${tn(c)}</h4>`; } h += `<button class="ccard" data-i="${i}" style="--rc:${RARITY[c.r].color}"><b>${c.n}</b><i>${RARITY[c.r].name} · ${tags[i]}</i></button>`; });
      $('cardList').className = 'grid'; $('cardList').innerHTML = h;
      $('cardList').querySelectorAll('.ccard').forEach(b => b.onclick = () => {
        sel = +b.dataset.i; $('cardList').querySelectorAll('.ccard.sel').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); $('cardGo').disabled = false; const c = list[sel];
        tipShow($('cardOv'), `<b>${c.n}</b> · ${RARITY[c.r].name} ${tn(c)}${c.max > 1 ? ` · level ${owned(c.id)}/${c.max}` : ''}<br>${cardTxt(c, ups ? owned(c.id) + upGain(ups, c) : owned(c.id) || 1, ups ? owned(c.id) : 0)}${extra ? `<br><br><b>Replace with:</b> ${extra}` : ''}`);
      });
      $('cardGo').onclick = () => { if (sel >= 0) { tipHide(); fn(list[sel]); } };
    };
    const showTargets = u => {
      const t = upTargets(u.r);
      sub(`Upgrade (${RARITY[u.r].name}): pick a card`, t, t.map(c => `${ROMAN[owned(c.id)]} → ${ROMAN[owned(c.id) + upGain(u.r, c)]}`), c => {
        run.cards[c.id] = owned(c.id) + upGain(u.r, c); GSFX('select'); log(`${c.n} upgraded to ${ROMAN[run.cards[c.id]]}.`, 'good'); done();
      }, u.r);
    };
    const showSwap = n => {
      const old = slotCards(n.slot);
      sub(`${TYPE_NAME[n.slot === 'mythic' ? 'mythic' : n.type]} slots are full. Replace one with ${n.n}:`, old, old.map(c => 'Lv ' + owned(c.id)), async c => {
        if (RANK[c.r] >= 2 && !S.noSwapWarn && !await ask('Replace ' + c.n + '?', `${RARITY[c.r].name} card, level ${owned(c.id)}. It is lost for the rest of this run.`, 'Replace')) return;
        delete run.cards[c.id]; log(c.n + ' replaced.', 'warn'); learn(n);
      }, 0, `<b>${n.n}</b> · ${RARITY[n.r].name}<br>${cardTxt(n, 1)}`);
    };
    if (opts.legUp) { showTargets(offer[0]); $('cardSub').textContent = `Legendary Upgrade ${opts.n || 1}/3: pick a card`; $('cardBack').style.display = 'none'; } else showOffer();
  });
}
// ---- the Cards window (button under the backpack): Stat | Unique | Skill columns, Mythic underneath. Cards past a type's slot count (debug) get a dashed border and the header turns red.
const bySlotRank = (a, b) => RANK[b.r] - RANK[a.r] || a.n.localeCompare(b.n);
const cardTip = c => `<b>${c.n}</b> · ${RARITY[c.r].name} ${TYPE_NAME[c.slot === 'mythic' ? 'mythic' : c.type]}${c.max > 1 ? ` · level ${owned(c.id)}/${c.max}` : ''}<br>${cardTxt(c, owned(c.id) || 1)}${c.at && owned(c.id) && owned(c.id) < c.max ? `<br>Next level: ${cardTxt(c, owned(c.id) + 1)}` : ''}`;
function updateCardsBtn() { $('cardsN').textContent = run ? CARDS_ALL.filter(c => owned(c.id)).length : 0; }
function renderCards() {
  const cols = $('cardsCols'), my = $('cardsMyth'); tipHide();
  if (!run) { cols.innerHTML = ''; my.innerHTML = ''; $('cardsNote').textContent = 'Start a run to collect cards. They only last for one run.'; return; }
  $('cardsNote').textContent = 'Cards last for this run only.';
  const tile = (c, extra) => `<button class="ccard${extra ? ' extra' : ''}" data-id="${c.id}" style="--rc:${RARITY[c.r].color}"><b>${c.n}</b><i>${RARITY[c.r].name}${c.max > 1 ? ' · ' + ROMAN[owned(c.id)] : ''}</i><i class="tl">${TYPE_NAME[c.slot === 'mythic' ? 'mythic' : c.type]}</i></button>`;
  cols.innerHTML = [['stat', 'Stats'], ['unique', 'Unique'], ['skill', 'Skills']].map(([s, nm]) => {
    const l = slotCards(s).sort(bySlotRank), mx = slotMax(s);
    return `<div class="ccol"><h4 class="${l.length > mx ? 'over' : ''}">${nm} ${l.length}/${mx}</h4>${l.map((c, i) => tile(c, i >= mx)).join('') || '<div class="none">empty</div>'}</div>`;
  }).join('');
  my.innerHTML = slotCards('mythic').map(c => tile(c)).join('');
  $('cardsOv').querySelectorAll('.ccard').forEach(b => b.onclick = () => {
    $('cardsOv').querySelectorAll('.ccard.sel').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); tipShow($('cardsOv'), cardTip(CARD_BY_ID[b.dataset.id]));
  });
}
$('cardsBtn').onclick = () => { renderCards(); $('cardsOv').classList.add('on'); SFX('open_001'); };      // a window like the backpack: the run is not paused
$('cardsClose').onclick = () => { tipHide(); $('cardsOv').classList.remove('on'); SFX('close_001'); };

// ---- Card Book (C2): every card; an entry unlocks once you used the card in an adventure (S.book)
function renderBook() {
  const ord = { stat: 0, unique: 1, skill: 2, mythic: 3 }, tl = t => ({ stat: 'Stat', unique: 'Unique', skill: 'Skill', mythic: 'Mythic' })[t];
  const all = CARDS_ALL.slice().sort((x, y) => ord[x.slot] - ord[y.slot] || RANK[x.r] - RANK[y.r] || x.n.localeCompare(y.n)); let last = '', h = '';
  for (const c of all) { if (c.slot !== last) { last = c.slot; h += `<h4>${tl(c.slot)}</h4>`; } const on = S.book[c.id]; h += `<button class="ccard${on ? '' : ' lock'}" data-id="${c.id}" style="--rc:${RARITY[c.r].color}"><b>${on ? c.n : '???'}</b><i>${RARITY[c.r].name}</i></button>`; }
  $('bookList').innerHTML = h; $('bookN').textContent = all.filter(c => S.book[c.id]).length + '/' + all.length; tipHide();
  $('bookList').querySelectorAll('.ccard').forEach(b => b.onclick = () => {
    $('bookList').querySelectorAll('.ccard.sel').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); const c = CARD_BY_ID[b.dataset.id];
    tipShow($('bookOv'), S.book[c.id] ? `<b>${c.n}</b> · ${RARITY[c.r].name} ${tl(c.slot)}${c.max > 1 ? ` · ${c.max} levels` : ''}${c.hero ? ` · ${c.hero} only` : ''}<br>${c.at ? c.at.map((x, i) => `${c.at.length > 1 ? 'Level ' + (i + 1) + ': ' : ''}${cardTxt(c, i + 1)}`).join('<br>') : cardTxt(c, 1)}` : 'Not found yet. Use this card in an adventure to unlock it.');
  });
}
$('mBook').onclick = () => { menuClose(); renderBook(); $('bookOv').classList.add('on'); SFX('open_001'); };
$('bookOv').onclick = e => { if (e.target === $('bookOv')) { tipHide(); $('bookOv').classList.remove('on'); } };
$('bookClose').onclick = () => { tipHide(); $('bookOv').classList.remove('on'); SFX('close_001'); };

// ---------- events ----------
const TRAVELERS = [
  { t: 'A traveling cook shares a hot meal. +20% ATK for the next 3 fights.', say: 'Hot meal? Eat up, friend!', stat: 'atk', mult: 1.2, fights: 3 },
  { t: 'A blacksmith polishes your armor. +30% DEF for the next 3 fights.', say: 'Let me polish that armor.', stat: 'def', mult: 1.3, fights: 3 },
  { t: 'You step in sticky mud. -15% DEF for the next 2 fights.', stat: 'def', mult: .85, fights: 2 },
  { t: 'A bee stings your sword hand. -10% ATK for the next 2 fights.', stat: 'atk', mult: .9, fights: 2 },
];
async function event(type) {
  const p = stats(), a = S.arc;
  if (type === 'treasure') {
    const c = Math.round(rnd(8, 16) * T.COIN_MUL * (1 + .5 * a) * p.coinMul), j = 1 + Math.floor(Math.random() * 2);
    gain(c, j); Scene.float('+' + c, '#ffd23f', 'hero'); GSFX('gem'); log(pick(EVENTS.treasure) + ` +${c} coins, +${j} scrap.` + (Math.random() < T.LOOT_FOOD ? ' ' + findFood(1) : ''));
  } else if (type === 'berries') {
    const got = findFood(1 + (Math.random() < .5 ? 1 : 0)); GSFX('magic'); log(pick(EVENTS.berries) + ' ' + got);
  } else if (type === 'trap') {
    const d = Math.max(1, Math.round(p.maxhp * .12)); S.hp = Math.max(1, S.hp - d);
    Scene.hurt('hero', true); Scene.float('-' + d, '#ff6b6b', 'hero'); GSFX('hurt'); log(pick(EVENTS.trap) + ` -${d} HP.`, 'warn');
  } else log(pick(EVENTS.nothing), 'muted');
  showStats(); await wait(600);
}
async function resolve(n) {
  if (n.real === 'fight' || n.real === 'elite') return fight(makeEnemy(pick(stage(S.arc).pool), n.real));
  if (n.real === 'pack') return fight(makePack());
  if (n.real === 'boss') {
    const out = {}, ok = await fight(makeBoss(), false, run.flags && run.flags.valk === 'helped' ? ['valkyrie'] : [], { keep: S.arc === 0 && !window.NO_INTRO, out });
    if (ok && S.arc === 0 && !window.NO_INTRO) await bossEnding(out);                                // Step 3.10d-3: the ending cutscene (js/encounters.js)
    return ok;
  }
  if (n.real === 'npc') return npcMeet();
  if (n.real === 'valk') return npcMeet('valk');
  if (n.real === 'place') return place();
  await event(n.real === 'loot' ? 'treasure' : n.real); return true;
}

// ---------- creatures that talk instead of fight (hidden role: the look of a creature never tells what it wants) ----------
let talkRes = null;
function talk(who, text, choices) {          // text + buttons in the panel; resolves with the index of the chosen button (-1 if cancelled)
  $('talkTx').innerHTML = (who ? `<b>${who}:</b> ` : '') + text; $('talkBtns').innerHTML = '';
  choices.forEach((c, i) => { const b = document.createElement('button'); b.className = 'cbtn ' + (c.cls || 'green'); b.textContent = c.label; b.disabled = !!c.off; b.onclick = () => { SFX('click_001'); closeTalk(i); }; $('talkBtns').appendChild(b); });
  document.body.classList.add('talk'); SFX('open_001');
  return new Promise(res => { talkRes = res; });
}
function closeTalk(i) { document.body.classList.remove('talk'); const r = talkRes; talkRes = null; if (r) r(i === undefined ? -1 : i); }
const NPC_ROLES = [['merchant', 3], ['gift', 3], ['healer', 2], ['gambler', 2], ['shrine', 2], ['ambush', 2],
  ['hungry', 3], ['faith', 2], ['storyteller', 2], ['sleeper', 2], ['thief', 2], ['swapper', 2], ['fortune', 1], ['challenger', 2], ['riddler', 2], ['lost', 2], ['stare', 2]];   // Step 3.9 roles: handlers in js/encounters.js
const cap = x => x[0].toUpperCase() + x.slice(1);
const spend = c => { S.coins = Math.max(0, S.coins - c); };
const buff = (stat, mult, fights, text) => { run.effects.push({ stat, mult, fights }); log(text, 'good'); GSFX('magic'); };
async function npcMeet(force) {                  // force = a role id, for testing
  const a = S.arc; run.cb = run.cb || []; run.flags = run.flags || {};
  let role = force, cb = null;
  if (!role) { const i = run.cb.findIndex(c => c.day <= run.day); if (i >= 0) { cb = run.cb.splice(i, 1)[0]; role = cb.id; } else role = rollRole(); }   // a callback that is due comes first
  if (role === 'valk') return valkMeet();                                                           // Step 3.10d (js/encounters.js)
  if (role === 'valkTeaser') { log(ln('valk', 'feather'), 'good'); await wait(1000); return true; }  // text only: a feather on the road
  if (!CB_ROLES.includes(role)) noteSeen(role);
  let c, key = null;
  if (POOL_ROLES.includes(role)) { key = pick(stage(a).pool); c = { fx: ENEMIES[key].fx, name: (NPCS.find(n => n.fx === ENEMIES[key].fx) || { name: ENEMIES[key].name.toLowerCase() }).name }; }
  else if (cb && cb.fx) c = NPCS.find(n => n.fx === cb.fx) || pick(NPCS);
  else c = pick(NPCS);
  const N = cap(c.name), p = stats();
  Scene.showEnemy({ fx: c.fx, npc: true, maxhp: 1 });
  const an = (/^[aeiou]/.test(c.name) ? 'an ' : 'a ') + c.name;
  log(pickNR((LINES[role] && LINES[role].meet) || LINES.meet).replace('{A}', cap(an)).replace('{a}', an));
  await sc(Scene.approach()); Scene.setWalking(false); await wait(300);
  if (!QUIET.includes(role)) await sc(Scene.greet(1.1));
  const bye = async (line, cls, quiet) => { if (line) log(line, cls || ''); showStats(); if (!quiet) Scene.say(pickNR(LINES.bye), 'enemy', 2); await wait(quiet ? 1100 : 1300); };
  if (NPC_H[role]) return (await NPC_H[role]({ N, c, p, a, key, bye, cb })) !== false;      // Step 3.9 roles (js/encounters.js); false = you lost a duel
  if (role === 'merchant') {
    const hg = Math.pow(.85, p.haggle || 0), meal = Math.round(8 * (1 + .5 * a) * hg), salve = Math.round(14 * (1 + .5 * a) * hg), more = p.haggle ? 1 : 0, sh = .35 + .1 * (p.haggle || 0);      // Haggler: prices -15% per level, a little extra
    Scene.say(ln('merchant', 'say'), 'enemy', 3);
    const i = await sc(talk(N, ln('merchant', 'ask') + ' <small>(Items and cards come later.)</small>',
      [{ label: `Fruit · ${meal} coins (${2 + more} to your fruit bag)`, off: S.coins < meal || !bagRoom() }, { label: `Salve · ${salve} coins (+${Math.round(sh * 100)}% HP)`, off: S.coins < salve }, { label: 'No thanks', cls: 'grey' }]));
    if (i === 0) { spend(meal); GSFX('coin'); await bye(`You buy fruit for ${meal} coins. ` + findFood(2 + more)); }
    else if (i === 1) { spend(salve); heal(p.maxhp * sh, p); Scene.float('+HP', '#7be07b', 'hero'); GSFX('magic'); await bye(`You buy a salve for ${salve} coins. +${Math.round(sh * 100)}% HP.`); }
    else await bye('You wave the merchant off.', 'muted');
  } else if (role === 'gift') {
    Scene.say(ln('gift', 'say'), 'enemy', 3);
    const i = await sc(talk(N, ln('gift', 'ask'), [{ label: 'A hot meal · +20% ATK (3 fights)' }, { label: 'Polished armor · +30% DEF (3 fights)' }, { label: 'A lesson · learn a skill' }]));
    if (i === 0) buff('atk', 1.2, 3, 'You eat well. +20% ATK for the next 3 fights.');
    else if (i === 1) buff('def', 1.3, 3, 'Your armor shines. +30% DEF for the next 3 fights.');
    else if (i === 2) await sc(chooseCard());
    await bye();
  } else if (role === 'healer') {
    const cost = Math.round(12 * (1 + .5 * a));
    Scene.say(ln('healer', 'say'), 'enemy', 3);
    const i = await sc(talk(N, ln('healer', 'ask'), [{ label: 'Accept help · free (+40% HP)' }, { label: `Full treatment · ${cost} coins (full HP, curses removed)`, off: S.coins < cost }, { label: 'No thanks', cls: 'grey' }]));
    if (i === 0) { heal(p.maxhp * .4, p); Scene.float('+HP', '#7be07b', 'hero'); GSFX('magic'); await bye('Warm hands, quick work. +40% HP.', 'good'); }
    else if (i === 1) { spend(cost); S.hp = p.maxhp; run.effects = run.effects.filter(x => x.mult >= 1); Scene.float('+HP', '#7be07b', 'hero'); GSFX('magic'); await bye(`Fully healed for ${cost} coins.`, 'good'); }
    else await bye('You decline politely.', 'muted');
  } else if (role === 'gambler') {
    const b1 = Math.round(10 * (1 + .5 * a)), b2 = b1 * 3;
    Scene.say(ln('gambler', 'say'), 'enemy', 3);
    const i = await sc(talk(N, ln('gambler', 'ask'), [{ label: `Bet ${b1} coins`, off: S.coins < b1 }, { label: `Bet ${b2} coins`, off: S.coins < b2 }, { label: 'Walk away', cls: 'grey' }]));
    if (i === 0 || i === 1) { const bet = i ? b2 : b1;
      if (Math.random() < .5) { gain(bet, 0); Scene.float('+' + bet, '#ffd23f', 'hero'); GSFX('coin'); await bye(`You win! +${bet} coins.`, 'good'); }
      else { spend(bet); Scene.float('-' + bet, '#ff6b6b', 'hero'); GSFX('hurt'); await bye(`You lose. -${bet} coins.`, 'warn'); } }
    else await bye('You walk away.', 'muted');
  } else if (role === 'shrine') {
    const coin = Math.round(18 * (1 + .5 * a));
    Scene.say(ln('shrine', 'say'), 'enemy', 3);
    const i = await sc(talk(N, ln('shrine', 'ask'), [{ label: 'Offer 20% HP · +25% ATK (4 fights)', off: S.hp <= p.maxhp * .25 }, { label: `Offer ${coin} coins · +25% DEF (4 fights)`, off: S.coins < coin }, { label: 'No thanks', cls: 'grey' }]));
    if (i === 0) { S.hp = Math.max(1, S.hp - Math.round(p.maxhp * .2)); Scene.hurt('hero', false); buff('atk', 1.25, 4, 'You pay in blood. +25% ATK for the next 4 fights.'); await bye(); }
    else if (i === 1) { spend(coin); buff('def', 1.25, 4, `You pay ${coin} coins. +25% DEF for the next 4 fights.`); await bye(); }
    else await bye('You refuse the offer.', 'muted');
  } else {                                                         // ambush: friendly until you let your guard down
    Scene.say(ln('ambush', 'say'), 'enemy', 3);
    await sc(talk(N, ln('ambush', 'ask'), [{ label: 'Greet them' }, { label: 'Keep walking', cls: 'grey' }]));
    Scene.say(ln('ambush', 'turn'), 'enemy', 2.5); Scene.hurt('enemy', false); await wait(700);
    const e = makeEnemy(key, 'fight'); e.intro = `It was a trap! The ${c.name} attacks!`;
    return fight(e, true);
  }
  return true;
}

// ---------- run flow ----------
function newRun() {
  run = S.run = { id: Date.now(), day: 1, node: 0, lv: 1, xp: 0, cards: {}, pity: 0, luck: 0, effects: [], coins: 0, junk: 0, starveOk: false, plan: [], arcDays: rollArcDays(S.arc), flags: {}, cb: [], recent: [], slots: {}, spent: {} };
  if (S.arc === 0) run.story = { id: 'valkyrie', day: 1 + Math.floor(Math.random() * (run.arcDays - 1)), done: false };       // Step 3.10d: she lies wounded on one random day before the boss day (Arc 1 only; old saves have no story)
  { const p0 = stats(); if (p0.arc && p0.arc.id === 'meadow') { const mx = Math.round(p0.maxhp * ((ROLES[hero().role] || {}).compHp || 1.75)); run.comp = { hp: mx, max: mx, v: p0.arc.v }; } }       // Meadow Companion: set when the run starts
  planDay(); $('log').innerHTML = '';
  log('Day 1. You set out down ' + stage(S.arc).name + '.'); if (stage(S.arc).story) log(stage(S.arc).story, 'warn'); log('Tap CONTINUE for the next encounter.', 'muted'); save();
}
async function startOrContinue() {
  if (busy) return;
  if (!run) newRun();
  else {
    if (S.hunger <= 0 && !await ask('Starving!', 'You have no hunger left. Every step will cost ' + Math.round(T.STARVE_HP * 100) + '% of your max HP until you eat or rest. Go anyway?', 'Go')) return;
    run.starveOk = S.hunger <= 0; log('You get back on the road.', 'muted');
  }
  if (visiting) Scene.clearEnemy();                        // a camp visitor is sent off when you get back on the road
  setMode('run'); SFX('open_001');
}
function newDay() {         // Fresh Start: heal at the start of every day
  const q = stats(); if (!q.dawn || S.hp <= 0) return;
  const h = Math.round(q.maxhp * q.dawn); heal(h, q); Scene.float('+' + h, '#7be07b', 'hero'); log(`Fresh Start: +${h} HP.`, 'good'); showStats();
}
async function nextStep() {
  if (mode !== 'run' || busy || paused || !run) return;
  setBusy(true); SFX('select_001');
  try {
    const p = stats();
    run.steps = (run.steps || 0) + 1;
    if (p.wayfarer && run.steps % p.wayfarer === 0) { log("Wayfarer's Rhythm: this step costs no hunger.", 'good'); Scene.float('Free step', '#7be07b', 'hero'); }      // Wayfarer's Rhythm
    else if (S.hunger > 0) S.hunger = Math.max(0, S.hunger - T.HUNGER_STEP * p.hungerMul);
    else { const l = Math.max(1, Math.round(p.maxhp * T.STARVE_HP)); S.hp = Math.max(1, S.hp - l); log('Starving... -' + l + ' HP.', 'warn'); Scene.float('-' + l, '#ff6b6b', 'hero'); }
    if (run.comp && run.comp.hp > 0) run.comp.hp = Math.min(run.comp.max, run.comp.hp + run.comp.max * .002);       // Companion: +0.2% max HP per step
    showStats(); Scene.setWalking(true); await wait(700);
    const n = run.plan[run.node];
    if (!await resolve(n)) return await lose();          // `await`, so the finally below does not restart walking while the death message is open
    if (n.real === 'boss') return await arcCleared();
    if (owned('finaldest') && run.day < daysInArc()) { run.day = daysInArc(); run.node = 0; planDay(); consume('finaldest', 'used'); log(`Final Destination: you skip ahead. Day ${run.day} begins, the last day of this road.`, 'good'); newDay(); }      // Final Destination: the first adventure of the final day
    else {
      if (owned('finaldest')) consume('finaldest', 'already on the last day');
      run.node++;
      if (run.node >= T.NODES_PER_DAY) { run.day++; run.node = 0; planDay(); log('Day ' + run.day + ' begins.', 'muted'); newDay(); }
    }
    drawTrack(); Scene.setWalking(true); save();
    if (S.hunger <= 0 && !run.starveOk) { log('Too hungry to go on. You stop to rest.', 'warn'); setBusy(false); rest(); }       // rest() sends a creature you just talked to on its way
  } catch (e) { if (e !== 'abort') throw e; }
  finally { setBusy(false); if (mode === 'run') Scene.setWalking(true); }
}
function rest() { if (mode !== 'run' || busy) return; Scene.dismissNpc(); log('You stop to rest.', 'muted'); run.starveOk = false; { const c = stats().campfire; run.effects = run.effects.filter(x => x.tag !== 'campfire'); if (c) { run.effects.push({ stat: 'atk', mult: 1 + .15 * c, fights: 1, tag: 'campfire' }); log('Campfire Tales: +' + 15 * c + '% ATK for the next fight.', 'good'); } } setMode('rest'); save(); SFX('close_001'); }
async function lose() {
  const d = run.day, lv = run.lv; GSFX('hurt'); Scene.heroDie(); log('You fell...', 'warn');
  bookSync(); run = S.run = null; S.hp = stats().maxhp;                 // for now a defeat brings HP back to full
  let lost = 0; S.bag.forEach(s => { for (let i = s.n; i > 0; i--) if (Math.random() < T.LOSE_FOOD) { s.n--; lost++; } }); S.bag = S.bag.filter(s => s.n > 0); renderBag();
  save(); await new Promise(r => setTimeout(r, 1000));
  await message('You fell!', `Day ${d} of ${stage(S.arc).name}, level ${lv}.<br>Your run level and skills are lost.<br>Coins and scrap you found are kept.` + (lost ? `<br>${lost} fruit fell out of your backpack.` : ''), 'Back to Day 1');
  Scene.clearEnemy(); setMode('idle');
}
// ---------- arc skills (Step 4c-5a) ----------
async function markStrike(e, p, st) {               // Raider's Mark: every 4th round, 200% ATK (can crit) or 300% (cannot). Uses ATK or Magic Power, whichever is higher; your Penetration applies, nothing extra
  const t = pickFoe(e), id = t.id || 'enemy', brutal = p.arc.v === 1;
  Scene.float("Raider's Mark!", '#ff9f43', 'hero'); GSFX('magic'); await wait(220);
  let a = Math.max(p.atk, p.mp) * (brutal ? 3 : 2) * rnd(.9, 1.1); const crit = !brutal && Math.random() < p.crit; if (crit) a *= p.critDmg;
  const dm = Math.max(1, Math.round(reduceT(a, t.def, t.mdef, p.atype, penOf(p, p.atype))));
  t.hp -= dm; Scene.hurt(id, false); GSFX('bump');
  if (t.id) Scene.minionHp(t.slot, t.hp, t.maxhp); else Scene.enemyHp(t.hp, t.maxhp);
  Scene.float(dm + (crit ? ' Crit' : ''), crit ? '#ffd23f' : DMG_COL[p.atype] || '#ff9f43', id);
  if (t.id && t.hp <= 0) { await wait(150); Scene.killMinion(t.slot); log(`You take down the ${t.name}!`, 'good'); }
  if (p.vamp) { heal(dm * p.vamp, p); showStats(); }      // Spellvamp
  await wait(260);
}
const arcCard = (id, btn) => { const d = ARCSK[id]; return `<div class="arcc"><b>${d.n}</b>${d.built === false ? ' <small>(effect comes in the next update)</small>' : ''}<div class="arcd">${d.d}</div>${d.vars.map(v => `<div class="arcd"><b>${v.n}:</b> ${v.d}</div>`).join('')}${btn || ''}</div>`; };
function arcPick() {                               // first Arc 1 clear: pick 1 of the Arc 1 arc skills
  return new Promise(res => {
    const ids = Object.keys(ARCSK).filter(i => ARCSK[i].arc === 1 && !S.asks.own.includes(i));
    $('arcPickList').innerHTML = ids.map(id => arcCard(id, `<button class="cbtn ${ARCSK[id].built === false ? 'grey' : 'green'}" data-ap="${id}" ${ARCSK[id].built === false ? 'disabled' : ''}>${ARCSK[id].built === false ? 'Coming soon' : 'Take'}</button>`)).join('');
    $('arcPickOv').classList.add('on');
    $('arcPickList').onclick = ev => { const b = ev.target.closest('[data-ap]'); if (!b || b.disabled) return; const id = b.dataset.ap; S.asks.own.push(id); if (!S.asks.eq) S.asks.eq = id; save(); $('arcPickOv').classList.remove('on'); SFX('click_001'); renderArcSkills(); res(); };
  });
}
function renderArcSkills() {                       // Skills tab: owned arc skills, one equipped, variants. Locked while an adventure is running
  const A = S.asks, lock = !!S.run, el = $('arcPanel'); if (!el) return;
  if (!A.own.length) { el.innerHTML = '<h4>Arc skills</h4><p class="upnote">No arc skills yet. Clear Arc 1 to pick your first.</p>'; return; }
  el.innerHTML = '<h4>Arc skills</h4><p class="upnote">' + (lock ? 'Locked: you are on an adventure.' : 'Equip one arc skill and pick its variant. Locked during an adventure.') + '</p>' + A.own.map(id => {
    const d = ARCSK[id], eq = A.eq === id, v = A.v[id] || 0;
    return `<div class="arcc${eq ? ' eq' : ''}"><b>${d.n}</b>${eq ? ' <span class="maxtag">Equipped</span>' : ''}${d.built === false ? ' <small>(effect comes in the next update)</small>' : ''}<div class="arcd">${d.d}</div>` +
      d.vars.map((x, i) => `<label class="arcv"><input type="radio" name="av_${id}" data-ak="${id}" data-v="${i}" ${i === v ? 'checked' : ''} ${lock ? 'disabled' : ''}><span><b>${x.n}:</b> ${x.d}</span></label>`).join('') +
      `<button class="cbtn ${eq ? 'grey' : 'green'}" data-ae="${id}" ${lock ? 'disabled' : ''}>${eq ? 'Unequip' : 'Equip'}</button></div>`;
  }).join('');
}
$('arcPanel').addEventListener('click', ev => { if (S.run) return; const b = ev.target.closest('[data-ae]'); if (!b) return; S.asks.eq = S.asks.eq === b.dataset.ae ? null : b.dataset.ae; save(); renderArcSkills(); });
$('arcPanel').addEventListener('change', ev => { const r = ev.target.closest('[data-ak]'); if (!r || S.run) return; S.asks.v[r.dataset.ak] = +r.dataset.v; save(); renderArcSkills(); });
document.querySelector('.tab[data-p="skills"]').addEventListener('click', renderArcSkills); renderArcSkills();
async function arcCleared() {
  const name = stage(S.arc).name; GSFX('magic'); log(name + ' cleared!', 'good');
  bookSync(); run = S.run = null; S.arc++; save();
  await message('Arc cleared!', `You beat ${name}!<br>` + (S.arc === 1 ? 'The Boar King is gone. The farms along Meadow Road are safe at last.<br>' : '') + `Next: ${stage(S.arc).name}.`, 'Continue');
  Scene.clearEnemy(); setMode('idle');
  if (S.arc === 1 && !S.asks.own.length) await arcPick();       // the first Arc 1 clear: choose a permanent arc skill
}

// ---------- Boss Challenge (Step 4c-6): replay a cleared arc's boss for arc skills ----------
const CHAL_DIFF = [{ n: 'Easy', m: 1 }, { n: 'Medium', m: 1.5 }, { n: 'Hard', m: 2 }];
const CHAL_SKIP = ['slotscroll', 'wideoffer', 'forager', 'lucky', 'snack', 'scrap', 'scout', 'wellfed', 'pockets', 'cointoss', 'glutton', 'hoarder', 'haggler', 'trailblazer', 'campfire', 'fortune'];      // cards that do nothing in a single boss fight are not rolled
const chalOwned = () => Object.keys(ARCSK).filter(i => ARCSK[i].arc === 1 && S.asks.own.includes(i)).length;
const chalTotal = () => Object.keys(ARCSK).filter(i => ARCSK[i].arc === 1).length;
const chalForced = () => chalOwned() >= chalTotal() ? null : chalOwned() <= 1 ? 1 : 2;      // difficulty index while an arc skill is still to win: Medium, then Hard; null = free choice (no reward)
function chalMenu() {
  return new Promise(res => {
    const forced = chalForced(); let d = forced != null ? forced : 0;
    const draw = () => {
      $('chalArcs').innerHTML = STAGES.map((s, i) => `<button class="cbtn ${i === 0 ? 'yellow' : 'grey'}" disabled>${i + 1}. ${s.name}${i ? ' (locked)' : ''}</button>`).join('');
      $('chalDiff').innerHTML = (forced != null ? [forced] : [0, 1, 2]).map(i => `<button class="cbtn ${i === d ? 'green' : 'grey'}" data-d="${i}">${CHAL_DIFF[i].n}</button>`).join('');
      $('chalTx').innerHTML = forced != null ? `Fight the boss with ${CHAL_DIFF[forced].n === 'Medium' ? '+50%' : '+100%'} stats. Win to pick an arc skill you do not have yet.` : 'Fight the boss again. Easy is the normal boss; Medium has +50% stats and Hard +100%. There is no reward.';
    };
    draw(); $('chalOv').classList.add('on'); SFX('open_001');
    $('chalDiff').onclick = ev => { const b = ev.target.closest('[data-d]'); if (!b || forced != null) return; d = +b.dataset.d; draw(); };
    $('chalNo').onclick = () => { $('chalOv').classList.remove('on'); SFX('back_001'); res(null); };
    $('chalGo').onclick = () => { $('chalOv').classList.remove('on'); SFX('click_001'); res({ arc: 0, diff: d }); };
  });
}
function rollChalCards() {       // 3 Stat + 3 Unique + 3 Skill, normal rarity odds (rarity first, then a card of it)
  for (const t of ['stat', 'unique', 'skill']) for (let i = 0; i < 3; i++) {
    const pool = CARDS_ALL.filter(c => c.slot === t && !CHAL_SKIP.includes(c.id) && cardOk(c));
    const rs = ['common', 'rare', 'epic', 'legendary'].filter(r => pool.some(c => c.r === r)); if (!rs.length) break;
    const r = wpick(rs.map(x => ({ r: x })), o => RARITY[o.r].w).r;
    run.cards[pick(pool.filter(c => c.r === r)).id] = 1;
  }
}
function chalShowCards() {
  return new Promise(res => {
    const old = $('cardsClose').onclick; renderCards(); $('cardsNote').textContent = 'These are your cards for the fight.'; $('cardsClose').textContent = 'Next'; $('cardsOv').classList.add('on'); SFX('open_001');
    $('cardsClose').onclick = () => { $('cardsOv').classList.remove('on'); $('cardsClose').textContent = 'Close'; $('cardsClose').onclick = old; res(); };
  });
}
async function bossChallenge() {
  if (busy || run || S.run || mode !== 'idle' || S.arc < 1) return;
  const ch = await chalMenu(); if (!ch) return;
  const reward = chalForced() != null;
  setBusy(true);
  S.chalBak = { hp: S.hp, hunger: S.hunger, coins: S.coins, junk: S.junk, bag: JSON.parse(JSON.stringify(S.bag)), loot: JSON.parse(JSON.stringify(S.loot)) };      // a challenge changes none of these (also restored if the app closes)
  chal = { arc: ch.arc, mul: CHAL_DIFF[ch.diff].m, diff: ch.diff };
  let ok = null;
  try {
    run = S.run = { id: Date.now(), chal: true, day: 1, node: 0, lv: 1, xp: 0, cards: {}, pity: 0, luck: 0, effects: [], coins: 0, junk: 0, starveOk: false, plan: [], arcDays: 1, flags: {}, cb: [], recent: [], slots: {}, spent: {} };
    { const p0 = stats(); if (p0.arc && p0.arc.id === 'meadow') { const mx = Math.round(p0.maxhp * ((ROLES[hero().role] || {}).compHp || 1.75)); run.comp = { hp: mx, max: mx, v: p0.arc.v }; } }
    rollChalCards(); updateCardsBtn(); setTitle(); await chalShowCards();
    for (let i = 1; i <= 3 && upTargets('legendary').length; i++) await chooseCard({ legUp: true, n: i });
    S.hp = stats().maxhp; save();
    setMode('run'); Scene.setWalking(true); await wait(700);
    ok = await fight(makeBoss(), false, [], {});
    if (ok) { GSFX('magic'); log('Challenge won!', 'good'); }
    else { GSFX('hurt'); Scene.heroDie(); log('You fell...', 'warn'); await new Promise(r => setTimeout(r, 1000)); }
    await message(ok ? 'Challenge won!' : 'Defeated', ok ? `${stage(ch.arc).name}: the boss is beaten on ${CHAL_DIFF[ch.diff].n}.` + (reward ? '<br>Pick an arc skill.' : '') : 'Nothing is lost. Try again whenever you like.', ok && reward ? 'Choose' : 'OK');
  } catch (e) { if (e !== 'abort') throw e; ok = null; }
  finally {
    const b = S.chalBak; if (b) { S.hp = b.hp; S.hunger = b.hunger; S.coins = b.coins; S.junk = b.junk; S.bag = b.bag; S.loot = b.loot || S.loot; S.chalBak = null; }
    chal = null; run = S.run = null; syncComp(); Scene.clearEnemy(); setBusy(false); paused = false; Scene.setPaused(false); setMode('idle'); renderBag(); updateCardsBtn(); save();
  }
  if (ok && reward) await arcPick();
}
$('mChal').onclick = () => { menuClose(); if (run) return message('Boss Challenge', 'Finish or abandon your run first.'); if (S.arc < 1) return message('Boss Challenge', 'Clear Arc 1 to unlock it.'); bossChallenge(); };

// ---------- resting (in the app and while it is closed) ----------
// each event: f(run) applies it and returns { t: log text, fl/col: floating text over the hero, say: override of the visitor's line }; vis = a creature walks up to the camp and says it
const REST_EVENTS = [
  { f: () => { const k = rollFood(), n = addFood(k, 1); return { t: n ? `You forage near your camp: 1 ${FOODS[k].name}.` : 'You find fruit, but your fruit bag is full.', fl: n ? '+1 ' + FOODS[k].name : '', col: '#7be07b' }; } },
  { vis: 'Rest well, friend. Here, take this.', f: () => { const c = Math.round(rnd(3, 8) * T.COIN_MUL * (1 + .5 * S.arc) * stats().coinMul); gain(c, 0); return { t: `A passing merchant tips you ${c} coins.`, fl: '+' + c, col: '#ffd23f' }; } },
  { f: () => { gain(0, 1); return { t: 'You find some scrap near your camp. +1 scrap.', fl: '+1 scrap', col: '#cfd8e3' }; } },
  { vis: true, f: r => { const t = pick(TRAVELERS.slice(0, 2)); r.effects.push({ stat: t.stat, mult: t.mult, fights: t.fights }); return { t: t.t, say: t.say }; } },
  { vis: 'Nice fire. Mind if I warm up a moment?', f: () => ({ t: 'A wanderer warms up at your fire, nods, and moves on.' }) },
];
function restFor(sec, evSec = T.REST_EVENT_SEC) {   // apply `sec` seconds of resting; returns event texts (and .ev with what to show for each)
  const p = stats();
  S.hunger = Math.min(100, S.hunger + sec / T.REST_HUNGER_SEC);
  if (run.comp && run.comp.hp > 0) run.comp.hp = Math.min(run.comp.max, run.comp.hp + run.comp.max * .01 * sec / 60);       // Companion: 1% max HP per minute while resting
  heal(p.maxhp * .01 * sec / T.REST_HP_SEC * (1 + .3 * (p.campfire || 0)), p);       // Campfire Tales: resting heals 30% more
  run.restT = (run.restT || 0) + sec; const out = []; out.ev = [];
  while (run.restT >= evSec) { run.restT -= evSec; const e = pick(REST_EVENTS), o = e.f(run); out.push(o.t); out.ev.push({ vis: o.say || (e.vis === true ? '' : e.vis), fl: o.fl, col: o.col }); }
  return out;
}
// live view of a rest event (only while the app is open on the Adventure page): a creature walks up to the camp, says its line, and leaves
let visiting = false;
async function restShow(m) {
  if (visiting || mode !== 'rest' || !run || !$('cv').offsetParent) return;
  if (!m.vis) { if (m.fl) Scene.float(m.fl, m.col, 'hero'); return; }
  visiting = true; const id = run.id, ok = () => mode === 'rest' && run && run.id === id;
  try {
    Scene.showEnemy({ fx: pick(NPCS).fx, npc: true, maxhp: 1 });
    await Scene.walkIn(800); if (!ok()) return;
    await Scene.greet(1); if (!ok()) return;
    Scene.say(m.vis, 'enemy', 3.4); if (m.fl) Scene.float(m.fl, m.col, 'hero');
    await wait(3400); if (!ok()) return;
    await Scene.walkOut();
  } catch (e) { if (e !== 'abort') throw e; }
  finally { visiting = false; if (mode === 'rest') Scene.clearEnemy(); }
}
let restSave = 0, lastTick = Date.now();
setInterval(() => {   // uses real elapsed time, so time with the app minimised counts too
  const now = Date.now(), sec = Math.min(T.OFFLINE_CAP_H * 3600, (now - lastTick) / 1000); lastTick = now;
  if (mode !== 'rest' || !run) return;
  const evs = restFor(sec); evs.forEach((t, i) => { log(t); $('restNote').textContent = 'Resting... ' + t; if (sec < 5) restShow(evs.ev[i]); });
  showStats(); if (++restSave % 5 === 0) save();
}, 1000);

// ---------- buttons ----------
// ---------- fruit bag ----------
// S.bag = [{ id, n }]: one slot per stack, T.BAG_SLOTS slots, T.BAG_STACK per stack. Kept through rests, arcs, abandoning; a defeat loses some.
const rollFood = () => { const ks = Object.keys(FOODS), tot = ks.reduce((s, k) => s + FOODS[k].w, 0); let x = Math.random() * tot; for (const k of ks) if ((x -= FOODS[k].w) < 0) return k; return ks[0]; };
function addFood(id, n) {                    // returns how many fit
  let put = 0;
  while (put < n) {
    let s = S.bag.find(s => s.id === id && s.n < T.BAG_STACK);
    if (!s) { if (S.bag.length >= T.BAG_SLOTS) break; s = { id, n: 0 }; S.bag.push(s); }
    s.n++; put++;
  }
  renderBag(); return put;
}
const bagRoom = () => S.bag.length < T.BAG_SLOTS || S.bag.some(s => s.n < T.BAG_STACK);
function findFood(n, low) {                  // n random fruit into the fruit bag; returns the log text
  const got = {}; let full = 0;
  for (let i = 0; i < n; i++) { const k = rollFood(); if (addFood(k, 1)) got[k] = (got[k] || 0) + 1; else full++; }
  const ks = Object.keys(got); if (ks.length) { Scene.float('+' + (n - full) + ' fruit', '#7be07b', 'hero'); save(); }
  const txt = ks.map(k => got[k] + ' ' + FOODS[k].name).join(', ');
  return (txt ? (low ? txt + '.' : 'You found ' + txt + '.') : '') + (full ? ' Your fruit bag is full.' : '');
}
// ---------- loot bag (Step 5a) ----------
// S.loot = [{ id, n }], T.LOOT_SLOTS slots, T.LOOT_STACK per stack. Never lost on a defeat. Viewable any time.
function addLoot(id, n) {                    // returns how many fit
  let put = 0;
  while (put < n) {
    let s = S.loot.find(s => s.id === id && s.n < T.LOOT_STACK);
    if (!s) { if (S.loot.length >= T.LOOT_SLOTS) break; s = { id, n: 0 }; S.loot.push(s); }
    s.n++; put++;
  }
  renderLoot(); save(); return put;
}
let lootSel = -1, lootAll = false;
function renderLoot() {
  if (!$('lootGrid')) return;
  if (lootSel >= S.loot.length) lootSel = -1;
  let h = ''; for (let i = 0; i < T.LOOT_SLOTS; i++) { const s = S.loot[i], f = s && LOOT[s.id];
    h += `<button class="slot${i === lootSel ? ' sel' : ''}" data-i="${i}">${f ? `<img src="${f.icon}?v=${VER}" alt=""><b>${s.n}</b>` : ''}</button>`; }
  $('lootGrid').innerHTML = h;
  $('lootGrid').querySelectorAll('.slot').forEach(b => b.onclick = () => { const i = +b.dataset.i; if (!S.loot[i]) return; lootSel = i; SFX('click_001'); renderLoot(); });
  const s = S.loot[lootSel], f = s && LOOT[s.id], n = s ? (lootAll ? s.n : 1) : 0, junk = f && f.kind === 'junk';
  $('lootInfo').innerHTML = f ? `<b>${f.name}</b> ×${s.n}<br>${junk ? `Sells for ${f.coins} coins or makes ${f.scrap} scrap each.` : f.info}` : (S.loot.length ? 'Tap an item.' : 'Empty. Loot you find goes here.');
  $('lootSell').style.display = $('lootScrap').style.display = junk || !f ? '' : 'none';
  $('lootSell').disabled = $('lootScrap').disabled = !f; $('lootDrop').disabled = !f;
  $('lootSell').textContent = f ? `Sell +${f.coins * n || 0}` : 'Sell';
  $('lootScrap').textContent = f ? `Scrap +${f.scrap * n || 0}` : 'Scrap';
  $('lootAll').textContent = lootAll ? 'Whole stack' : 'One at a time';
  $('lootN').textContent = S.loot.reduce((x, s) => x + s.n, 0);
}
function lootAct(kind) {                     // 'sell' | 'scrap' | 'drop' on the selected stack (one item or the whole stack)
  const s = S.loot[lootSel]; if (!s) return; const f = LOOT[s.id], n = lootAll ? s.n : 1;
  if (kind === 'sell' && f.kind === 'junk') { S.coins += f.coins * n; Scene.float('+' + f.coins * n + ' coins', '#ffd34e', 'hero'); GSFX('coin'); }
  else if (kind === 'scrap' && f.kind === 'junk') { S.junk += junkRoll(f.scrap * n); GSFX('magic'); }
  else if (kind !== 'drop') return;
  s.n -= n; if (s.n <= 0) { S.loot.splice(lootSel, 1); lootSel = -1; }
  showStats(); renderLoot(); save();
}
$('mLoot').onclick = () => { menuClose(); lootSel = -1; renderLoot(); $('lootOv').classList.add('on'); SFX('open_001'); };
$('lootOv').onclick = e => { if (e.target === $('lootOv')) $('lootOv').classList.remove('on'); };
$('lootClose').onclick = () => { $('lootOv').classList.remove('on'); SFX('close_001'); };
$('lootSell').onclick = () => lootAct('sell'); $('lootScrap').onclick = () => lootAct('scrap'); $('lootDrop').onclick = () => lootAct('drop');
$('lootAll').onclick = () => { lootAll = !lootAll; SFX('click_001'); renderLoot(); };
let bagSel = -1;
function renderBag() {
  if (!$('bagGrid')) return;
  if (bagSel >= S.bag.length) bagSel = -1;
  let h = ''; for (let i = 0; i < T.BAG_SLOTS; i++) { const s = S.bag[i], f = s && FOODS[s.id];
    h += `<button class="slot${i === bagSel ? ' sel' : ''}" data-i="${i}">${f ? `<img src="${f.icon}?v=${VER}" alt=""><b>${s.n}</b>` : ''}</button>`; }
  $('bagGrid').innerHTML = h;
  $('bagGrid').querySelectorAll('.slot').forEach(b => b.onclick = () => { const i = +b.dataset.i; if (!S.bag[i]) return; bagSel = i; SFX('click_001'); renderBag(); });
  const s = S.bag[bagSel], f = s && FOODS[s.id], full = S.hunger >= 100;
  $('bagInfo').innerHTML = f ? `<b>${f.name}</b> ×${s.n}<br>+${f.hunger} hunger` : (S.bag.length ? 'Tap a fruit to eat it.' : 'Empty. Fruit you find goes here.');
  $('bagEat').disabled = !f || full; $('bagEat').textContent = f && full ? 'Not hungry' : 'Eat';
  $('bagN').textContent = S.bag.reduce((x, s) => x + s.n, 0);
}
function eatSel() {
  const s = S.bag[bagSel]; if (!s || S.hunger >= 100) return; const f = FOODS[s.id];
  const hg = Math.round(f.hunger * (1 + (run ? stats().feast : 0)));       // Second Helping: more hunger from fruit
  S.hunger = Math.min(100, S.hunger + hg); if (--s.n <= 0) { S.bag.splice(bagSel, 1); bagSel = -1; }
  GSFX('magic'); Scene.float('+' + hg + ' hunger', '#7be07b', 'hero'); if (run) log(`You eat a ${f.name}. +${hg} hunger.`, 'good');
  if (run) { const p = stats(); if (p.glutton) { heal((p.maxhp - S.hp) * .05 * p.glutton, p); run.effects.push({ stat: 'atk', mult: 1 + .15 * p.glutton, fights: 2 }); log('Glutton: heals ' + 5 * p.glutton + '% of your lost HP and +' + 15 * p.glutton + '% ATK for 2 fights.', 'good'); } }       // Glutton
  showStats(); renderBag(); save();
}
$('bagOv').onclick = e => { if (e.target === $('bagOv')) $('bagOv').classList.remove('on'); };   // just a window: the run is not paused, but CONTINUE is covered
$('bagClose').onclick = () => { $('bagOv').classList.remove('on'); SFX('close_001'); };
$('bagEat').onclick = eatSel;
renderBag(); renderLoot();

$('start').onclick = startOrContinue;
$('next').onclick = nextStep;
$('rest').onclick = rest;
$('swapWarn').checked = !S.noSwapWarn; $('swapWarn').onchange = e => { S.noSwapWarn = !e.target.checked; save(); };
function setPause(on) { if (mode !== 'run') return; paused = on; Scene.setPaused(on); $('pauseOv').classList.toggle('on', on); SFX(on ? 'open_001' : 'close_001'); }
$('pauseBtn').onclick = () => setPause(!paused);
$('resume').onclick = () => setPause(false);
$('abandon').onclick = async () => {
  if (!await ask('Abandon run?', 'Your hero goes back to Day 1.', 'Yes')) return;
  if (!await ask('Are you sure?', 'Your run level and skills will be lost. Coins, scrap and equipment are kept.', 'Abandon')) return;
  bookSync(); run = S.run = null; save(); paused = false; Scene.setPaused(false); $('pauseOv').classList.remove('on'); closeTalk(); Scene.clearEnemy(); setBusy(false); setMode('idle');
};

// ---------- hero select (Equip tab: < and > swap the hero between runs) ----------
// ---------- Equip tab: the My Equipment panel is a drawer over the stats. Hold its title bar (~0.2 s), then drag up (stats hidden) or down (stats shown); it snaps and remembers (S.eqUp) ----------
let invRange = { up: 0, down: 0 };
function layoutInv() {
  const pg = $('p-equip'), inv = $('inv'); if (!pg.offsetHeight) return;
  const up = $('hero').offsetHeight, em = parseFloat(getComputedStyle(inv).fontSize) || 16, st = $('stats');
  invRange = { up, down: Math.max(up, Math.min(st.offsetTop + st.offsetHeight + 8, pg.clientHeight - 9 * em)) };
  inv.style.top = (S.eqUp ? invRange.up : invRange.down) + 'px';
}
(function () {
  const inv = $('inv'), hd = $('invHandle'); let d = null;
  hd.addEventListener('contextmenu', e => e.preventDefault());
  hd.addEventListener('pointerdown', e => {
    d = { y0: e.clientY, top0: inv.offsetTop, on: false };
    d.t = setTimeout(() => { if (!d) return; d.on = true; inv.classList.add('drag'); try { hd.setPointerCapture(e.pointerId); } catch (x) {} if (navigator.vibrate) navigator.vibrate(15); }, 200);
  });
  hd.addEventListener('pointermove', e => {
    if (!d) return;
    if (!d.on) { if (Math.abs(e.clientY - d.y0) > 10) { clearTimeout(d.t); d = null; } return; }      // moved before the hold finished: ignore (it was a scroll or a slip)
    e.preventDefault(); inv.style.top = Math.max(invRange.up, Math.min(invRange.down, d.top0 + e.clientY - d.y0)) + 'px';
  });
  const end = e => {
    if (!d) return; clearTimeout(d.t); const was = d; d = null; inv.classList.remove('drag'); if (!was.on) return;
    const dy = e.clientY - was.y0; S.eqUp = Math.abs(dy) > 25 ? dy < 0 : S.eqUp;      // a clear drag goes that way, a tiny one stays
    layoutInv(); SFX('click_001'); save();
  };
  hd.addEventListener('pointerup', end); hd.addEventListener('pointercancel', end);
  document.querySelector('.tab[data-p="equip"]').addEventListener('click', () => requestAnimationFrame(layoutInv));
  window.addEventListener('resize', () => requestAnimationFrame(layoutInv));
})();
const heroLine = h => (ROLES[h.role] ? ROLES[h.role].n + ' · ' : '') + h.info;
function applyHero() { const h = hero(); Scene.setHero(h); $('heroName').textContent = h.name; $('heroInfo').textContent = heroLine(h); showStats(); }
function swapHero(d) {
  if (run) { $('heroInfo').textContent = 'Heroes can only be swapped between runs.'; SFX('back_001'); setTimeout(() => $('heroInfo').textContent = heroLine(hero()), 2200); return; }
  S.hero = HEROES[(HEROES.indexOf(hero()) + d + HEROES.length) % HEROES.length].id; save(); applyHero(); SFX('click_001');
}
// ---------- Upgrade tab ----------
// Quick switch (Step 4d-4b): tapping the same - or + twice quickly shows x5 / x10 chips next to it for a few seconds (switching bought levels only; buying stays one by one)
let quick = null, qlast = null;
const qx = (k, f) => (quick && quick.id === k + (f || '') && Date.now() < quick.until) ? [5, 10].map(n => `<button class="ub qx" data-k="${k}"${f ? ` data-f="${f}"` : ''} data-a="${quick.dir * n}">${quick.dir < 0 ? '−' : '+'}${n}</button>`).join('') : '';
document.addEventListener('click', e => { if (quick && !(e.target.closest && e.target.closest('.ub'))) { quick = null; renderUp(); } });
let upHero = null;                               // the hero shown on the Upgrade tab (any hero, no need to swap)
const atkLabel = h => { const t = heroBase(h).atype; return t === 'mag' ? 'Magic Power' : t === 'hyb' ? 'Hybrid Attack' : 'Physical Attack'; };      // the ATK upgrade is named after the hero's attack type
const upCost = (kind, b) => Math.round(UP_COST[kind].base * Math.pow(UP_COST[kind].grow, b - (UP_COST[kind].off || 0)));
function defRows(h) {                           // DEF is a hybrid bundle: one Buy for both sides, but Physical and Magical each get their own - / +
  const def = UP_CORE.def, o = upOf(h.id, 'def'), cost = upCost('def', o.b), atMax = o.b >= coreCap(), b = heroBase(h), lk = upLocked();
  const side = (label, f, tot) => `<div class="uprow sub"><div class="un"><b>${label}</b><small>blocks ${uvB(Math.round(100 * tot / (tot + kNow())) + '%')} · DEF ${r1(tot)}</small><small>Lv ${o[f]} / ${o.b} bought</small></div>
    ${qx('def', f)}<button class="ub" data-k="def" data-f="${f}" data-a="-1" ${lk || o[f] <= 0 ? 'disabled' : ''}>−</button><button class="ub" data-k="def" data-f="${f}" data-a="1" ${lk || o[f] >= o.b ? 'disabled' : ''}>+</button></div>`;
  return `<div class="uprow"><div class="un"><b>DEF <small style="display:inline">(hybrid)</small></b><small>Raises Physical and Magical DEF</small><small>Lv ${o.b} bought · max ${coreCap()}</small></div>
    <button class="cbtn ${atMax ? 'grey' : 'yellow'} ubuy" data-k="def" data-kind="core" ${atMax || S.coins < cost ? 'disabled' : ''}>${atMax ? 'MAX' : 'Buy ' + cost}</button></div>`
    + side('Physical DEF', 'u', b.def) + side('Magical DEF', 'm', b.mdef);
}
function upRow(h, key, kind, def) {
  if (key === 'def') return defRows(h);
  const o = upOf(h.id, key), cost = upCost(kind, o.b), mx = kind === 'core' ? coreCap() : def.max, atMax = o.b >= mx, lk = upLocked();
  const nm = key === 'atk' ? atkLabel(h) : def.name, sk = key === 'atk' && heroBase(h).atype === 'mag' ? 'mp' : def.stat, tot = sk === 'maxhp' ? Math.round(heroBase(h).maxhp) : (Math.round(heroBase(h)[sk] * 10) / 10);
  const desc = kind === 'core' ? `${uv('+' + Math.round(def.per * o.u * 100) + '%', key === 'hp' ? 'g' : sk === 'mp' ? 'm' : 'r')} ${nm} (${tot})` + (o.u ? '' : ` · +${Math.round(def.per * 100)}% of base per level`) : def.d(o.u);
  const full = kind !== 'core' && o.u >= def.max;
  return `<div class="uprow"><div class="un${full ? ' max' : ''}"><b>${nm}</b><small>${kind === 'core' ? desc : kw(desc)}${full ? ' <span class="maxtag">MAX</span>' : ''}</small><small>Lv ${o.u} / ${o.b} bought · max ${mx}</small></div>
    ${qx(key)}<button class="ub" data-k="${key}" data-a="-1" ${lk || o.u <= 0 ? 'disabled' : ''}>−</button><button class="ub" data-k="${key}" data-a="1" ${lk || o.u >= o.b ? 'disabled' : ''}>+</button>
    <button class="cbtn ${atMax ? 'grey' : 'yellow'} ubuy" data-k="${key}" data-kind="${kind}" ${atMax || S.coins < cost ? 'disabled' : ''}>${atMax ? 'MAX' : 'Buy ' + cost}</button></div>`;
}
function abRow(h) {
  const def = UP_ABILITY[h.ab], o = upOf(h.id, 'ab'), cost = upCost('ab', o.b), atMax = o.b >= def.max, lk = upLocked();
  return `<div class="uprow"><div class="un${o.u >= def.max ? ' max' : ''}"><b>${def.name}</b><small>${o.u ? kw(def.d(o.u)) : 'Not learned yet.'}${o.u >= def.max ? ' <span class="maxtag">MAX</span>' : ''}</small>` +
    `<small>Rank 5: ${kw(o.u >= def.max ? uv(def.r5) : def.r5)}</small><small>Rank ${o.u} / ${o.b} bought · max ${def.max}</small></div>
    ${qx('ab')}<button class="ub" data-k="ab" data-a="-1" ${lk || o.u <= abMin(h.id) ? 'disabled' : ''}>−</button><button class="ub" data-k="ab" data-a="1" ${lk || o.u >= o.b ? 'disabled' : ''}>+</button>
    <button class="cbtn ${atMax ? 'grey' : 'yellow'} ubuy" data-k="ab" data-kind="ab" ${atMax || S.coins < cost ? 'disabled' : ''}>${atMax ? 'MAX' : 'Buy ' + cost}</button></div>`;
}
function renderUp() {
  const h = upHero || hero(); upHero = h;
  $('upName').textContent = h.name + (h.id === hero().id ? ' (selected)' : ''); $('upCoins').textContent = S.coins;
  $('upLock').style.display = upLocked() ? '' : 'none'; $('upStats').innerHTML = statSheet(heroBase(h), h);
  $('upCore').innerHTML = Object.keys(UP_CORE).map(k => upRow(h, k, 'core', UP_CORE[k])).join('');
  $('upSpec').innerHTML = (h.sp || []).length ? h.sp.map(k => upRow(h, k, 'special', UP_SPECIAL[k])).join('') : '<p class="upnote">This hero has no specials.</p>';
  $('upAb').innerHTML = h.ab ? abRow(h) : '<p class="upnote">This hero has no ability.</p>';
  $('p-upgrade').querySelectorAll('.ub').forEach(b => b.onclick = () => {
    if (upLocked()) return;                                          // switching levels is locked during a run (buying is not)
    const k = b.dataset.k, f = b.dataset.f || 'u', o = upOf(h.id, k), a = +b.dataset.a, id = k + (b.dataset.f || ''), now = Date.now();
    if (b.classList.contains('qx')) quick.until = now + 3500;
    else if (qlast && qlast.id === id && qlast.dir === a && now - qlast.t < 700) { quick = { id, dir: a, until: now + 3500 }; setTimeout(() => { if (quick && Date.now() >= quick.until) { quick = null; renderUp(); } }, 3600); }
    else quick = null;
    qlast = { id, dir: Math.sign(a), t: now };
    const v = Math.max(k === 'ab' ? abMin(h.id) : 0, Math.min(o.b, o[f] + a)); if (v === o[f]) { if (quick) renderUp(); return; }
    S.up[h.id] = S.up[h.id] || {}; S.up[h.id][k] = Object.assign({}, o, { [f]: v }); SFX('click_001'); save(); showStats(); renderUp();
  });
  $('p-upgrade').querySelectorAll('.ubuy').forEach(b => b.onclick = () => {
    const k = b.dataset.k, o = upOf(h.id, k), def = b.dataset.kind === 'core' ? UP_CORE[k] : b.dataset.kind === 'ab' ? UP_ABILITY[h.ab] : UP_SPECIAL[k], cost = upCost(k === 'def' ? 'def' : b.dataset.kind, o.b);
    if (o.b >= (b.dataset.kind === 'core' ? coreCap() : def.max) || S.coins < cost) return;
    const on = x => x + (upLocked() || x === o.b ? 1 : 0);          // a new level is switched on if all were on, and always when bought during a run (you can't switch it yourself then)
    spend(cost); S.up[h.id] = S.up[h.id] || {}; S.up[h.id][k] = k === 'def' ? { b: o.b + 1, u: on(o.u), m: on(o.m) } : { b: o.b + 1, u: on(o.u) };
    GSFX('coin'); save(); showStats(); renderUp();
  });
}
// Glossary (Step 4d-4b)
function openGlossary() { $('gloList').innerHTML = GLOSSARY.map(([t, c, d]) => `<div class="gterm"><b class="${c}">${t}</b>: ${d}</div>`).join(''); $('gloOv').classList.add('on'); SFX('open_001'); }
document.querySelectorAll('.gloBtn').forEach(b => b.onclick = openGlossary); $('gloClose').onclick = () => { $('gloOv').classList.remove('on'); SFX('click_001'); };
$('upPrev').onclick = () => { upHero = HEROES[(HEROES.indexOf(upHero || hero()) - 1 + HEROES.length) % HEROES.length]; SFX('click_001'); renderUp(); };
$('upNext').onclick = () => { upHero = HEROES[(HEROES.indexOf(upHero || hero()) + 1) % HEROES.length]; SFX('click_001'); renderUp(); };
document.querySelector('.tab[data-p="upgrade"]').addEventListener('click', () => { upHero = hero(); renderUp(); });

$('heroPrev').onclick = () => swapHero(-1); $('heroNext').onclick = () => swapHero(1);
Scene.preview($('heroCv')); applyHero();

// ---------- boot: restore a saved run as resting, and count time spent away ----------
setTitle();
if (run) {
  const away = Math.min(T.OFFLINE_CAP_H * 3600, (Date.now() - (S.t || Date.now())) / 1000);
  log('Welcome back. Day ' + run.day + '.', 'muted');
  setMode('rest');
  if (away > 60) {
    const c0 = S.coins, j0 = S.junk, h0 = S.hunger, ev = restFor(away, T.OFFLINE_EVENT_SEC);
    ev.slice(-5).forEach(t => log(t)); save(); showStats();
    const hm = Math.floor(away / 3600) + 'h ' + Math.floor(away % 3600 / 60) + 'm';
    message('While you were away', `You rested for ${hm}.<br>+${Math.round(S.hunger - h0)} hunger, +${S.coins - c0} coins, +${S.junk - j0} scrap.<br>${ev.length} small events happened.`, 'Nice');
  }
} else setMode('idle');
addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

// ---------- fight speed (1x / 2x) ----------
function applySpeed() { const f = (S.speed || 1) > 1; $('speedBtn').textContent = f ? '2x' : '1x'; $('speedBtn').classList.toggle('fast', f); Scene.setSpeed(S.speed || 1); }
$('speedBtn').onclick = () => { S.speed = (S.speed || 1) > 1 ? 1 : 2; applySpeed(); save(); SFX('click_001'); };
applySpeed();

// ---------- debug menu: tap the top bar 5 times quickly ----------
let taps = [], dbgWasPaused = false;
$('top').addEventListener('click', e => {
  if (e.target.closest('button')) return;
  const now = Date.now(); taps = taps.filter(t => now - t < 2000); taps.push(now);
  if (taps.length >= 5) { taps = []; openDebug(); }
});
const DEBUG = [
  ['+1 Level', true, async () => { setBusy(true); try { await gainXp(xpNeed(run.lv) - run.xp); } catch (e) { if (e !== 'abort') throw e; } finally { setBusy(false); } }],
  ['Pick a card…', true, () => { showDebugCards(); return 'stay'; }],
  ['Meet / place…', true, () => { showDebugRoles(); return 'stay'; }],
  ['Max all heroes', false, () => { S.up = {}; for (const h of HEROES) { const c = coreCap(), u = S.up[h.id] = { hp: { b: c, u: c }, atk: { b: c, u: c }, def: { b: c, u: c, m: c } }; for (const k of h.sp || []) u[k] = { b: UP_SPECIAL[k].max, u: UP_SPECIAL[k].max }; if (h.ab) u.ab = { b: UP_ABILITY[h.ab].max, u: UP_ABILITY[h.ab].max }; } renderUp(); log('[debug] Every hero is maxed (core up to this arc\'s cap).', 'muted'); }],
  ['Reset all hero levels', false, () => { S.up = {}; renderUp(); log('[debug] Every hero is back to level 0.', 'muted'); }],
  ['Full HP', true, () => { S.hp = stats().maxhp; }],
  ['Full hunger', false, () => { S.hunger = 100; }],
  ['Empty hunger', false, () => { S.hunger = 0; }],
  ['+5 random fruit', false, () => { log('[debug] ' + findFood(5), 'muted'); }],
  ['+500 coins', false, () => { S.coins += 500; }],
  ['+50 scrap', false, () => { S.junk += 50; }],
  ['Reveal all cards', false, () => { CARDS_ALL.forEach(c => { S.book[c.id] = 1; }); }],
  ['Clear card book', false, () => { S.book = {}; }],
  ['Give loot (1 of each)', false, () => { Object.keys(LOOT).forEach(k => addLoot(k, 1)); }],
  ['Give 10 junk', false, () => { addLoot('rust_nail', 10); }],
  ['Ally joins next fight', true, () => { DBG.ally = 'valkyrie'; log('[debug] The Valkyrie will join your next fight.', 'muted'); }],
  ['Valkyrie flag: cycle', true, () => { const o = [undefined, 'helped', 'ignored'], v = o[(o.indexOf(run.flags.valk) + 1) % 3]; if (v) run.flags.valk = v; else delete run.flags.valk; log('[debug] run.flags.valk = ' + (v || 'unset'), 'muted'); }],
  ['Next encounter: pack fight', true, () => { if (run && run.plan[run.node]) { run.plan[run.node].real = 'pack'; log('[debug] The next encounter is a pack fight.', 'muted'); } }],
  ['Win this fight', true, () => { DBG.win = true; }],
  ['Grant all arc skills', false, () => { S.asks.own = Object.keys(ARCSK); if (!S.asks.eq) S.asks.eq = 'ward'; save(); renderArcSkills(); log('[debug] All arc skills granted (Verdant Ward equipped).', 'muted'); }],
  ['Reset arc skills', false, () => { S.asks = { own: [], eq: null, v: {} }; save(); renderArcSkills(); log('[debug] Arc skills reset.', 'muted'); }],
  ['Speed x1.25 (3 fights)', true, () => { run.effects.push({ stat: 'spd', mult: 1.25, fights: 3 }); showStats(); log('[debug] Speed x1.25.', 'muted'); }],
  ['Stun me (next round)', true, () => { DBG.cc = 'stun'; }],
  ['Freeze me (next round)', true, () => { DBG.cc = 'frozen'; }],
  ['Suppress me (next round)', true, () => { DBG.cc = 'suppress'; }],
  ['Jump to boss', true, () => { run.day = daysInArc(); planDay(); run.node = T.NODES_PER_DAY - 1; log('[debug] Jumped to the boss.', 'muted'); }],
  ['Rest 1 hour', true, () => { const h0 = S.hunger, ev = restFor(3600, T.OFFLINE_EVENT_SEC); log(`[debug] Rested 1h: +${Math.round(S.hunger - h0)} hunger, ${ev.length} events.`, 'muted'); }],
  ['Next arc', false, () => { run = S.run = null; S.arc++; Scene.clearEnemy(); setBusy(false); paused = false; Scene.setPaused(false); setMode('idle'); }],
  ['Previous arc', false, () => { run = S.run = null; S.arc = Math.max(0, S.arc - 1); Scene.clearEnemy(); setBusy(false); paused = false; Scene.setPaused(false); setMode('idle'); }],
  ['Reset save', false, async () => { if (await ask('Reset save?', 'Deletes all progress (coins, scrap, arcs, current run).', 'Reset')) { resetting = true; localStorage.removeItem(SAVE_KEY); location.reload(); } }, 'danger'],
];
function openDebug() {
  dbgWasPaused = paused; paused = true; Scene.setPaused(true);
  $('dbgBtns').innerHTML = DEBUG.map(([l, needRun, , cls], i) => `<button data-i="${i}" class="${cls || ''}" ${needRun && !run ? 'disabled' : ''}>${l}</button>`).join('');
  $('dbgCards').classList.remove('on'); $('dbgOv').classList.add('on');
  $('dbgBtns').querySelectorAll('button').forEach(b => b.onclick = async () => {
    const [, , fn] = DEBUG[+b.dataset.i];
    if (!b.textContent.endsWith('…')) closeDebug();
    const r = await fn(); if (r !== 'stay' && !resetting) { showStats(); drawTrack(); save(); }
  });
}
function closeDebug() { $('dbgOv').classList.remove('on'); paused = dbgWasPaused; Scene.setPaused(paused); }
function showDebugCards() {                      // every card (80), forced into the run: ignores slots. * = effect not built yet
  const box = $('dbgCards');
  const TO = { skill: 0, unique: 1, stat: 2 }, list = CARDS_ALL.filter(c => !c.instant).sort((a, b) => RANK[a.r] - RANK[b.r] || (TO[a.type] ?? 3) - (TO[b.type] ?? 3) || a.n.localeCompare(b.n));
  box.innerHTML = list.map((c, i) => (i && list[i - 1].r === c.r ? '' : `<div class="dh" style="color:${RARITY[c.r].color}">${RARITY[c.r].name}</div>`) +
    `<button data-id="${c.id}" style="--rc:${RARITY[c.r].color}">${c.live ? '' : '* '}${c.n} <b>${owned(c.id) ? ROMAN[owned(c.id)] : ''}</b><em>${TYPE_NAME[c.slot === 'mythic' ? 'mythic' : c.type]}</em></button>`).join('');
  box.classList.add('on');
  box.querySelectorAll('button').forEach(b => b.onclick = () => {
    const c = CARD_BY_ID[b.dataset.id];
    if (owned(c.id) >= c.max) { b.style.opacity = .4; return; }
    run.cards[c.id] = owned(c.id) + 1; b.querySelector('b').textContent = ROMAN[run.cards[c.id]];
    log('[debug] Learned ' + c.n + '.', 'muted'); showStats(); drawTrack(); save(); updateCardsBtn();
  });
}
async function debugEncounter(kind, id) {            // force one encounter from the debug menu
  if (busy || !run) return; setBusy(true);
  try { Scene.setWalking(true); await wait(500); const ok = kind === 'place' ? await place(id) : await npcMeet(id); if (!ok) await lose(); }
  catch (e) { if (e !== 'abort') throw e; }
  finally { setBusy(false); if (mode === 'run') Scene.setWalking(true); showStats(); drawTrack(); save(); }
}
function showDebugRoles() {
  const box = $('dbgCards'), ids = NPC_ROLES.map(r => ['npc', r[0]]).concat(['valk'].concat(CB_ROLES).map(r => ['npc', r]), Object.keys(PLACE_H).map(r => ['place', r]));
  box.innerHTML = ids.map(([k, id]) => `<button data-k="${k}" data-id="${id}">${k === 'place' ? '[place] ' : ''}${id}</button>`).join(''); box.classList.add('on');
  box.querySelectorAll('button').forEach(b => b.onclick = () => { closeDebug(); debugEncounter(b.dataset.k, b.dataset.id); });
}
$('dbgClose').onclick = closeDebug;

// Menu + full stat view (Step 4d-8a)
const DT_NAME = { phys: 'Physical', mag: 'Magical', hyb: 'Hybrid' };
function abilLines(e) {
  const a = e.abil || {}, l = [], pc = x => Math.round(x * 100) + '%';
  if (a.heavy) l.push(`<b>Heavy blow</b>: every ${a.heavy.every}th round its first hit does ${a.heavy.mul}x damage.`);
  if (a.enrage) l.push(`<b>Enrage</b>: below ${pc(a.enrage.at)} HP its ATK rises by ${pc(a.enrage.atk)}.`);
  if (a.minions) l.push(`<b>Backup</b>: calls helpers at ${a.minions.at.map(x => pc(x)).join(' and ')} HP.`);
  if (e.pack) l.push('<b>Pack</b>: fights with helpers at its side.');
  return l;
}
function statViews() {       // [{tab, title, sub(), html(), extra}] for you, each ally and the enemy
  const v = [], p = stats(), h = hero(), r = run;
  v.push({ tab: 'You', title: h.name, sub: () => `HP ${Math.max(0, Math.ceil(S.hp == null ? p.maxhp : S.hp))}/${p.maxhp}${r ? ' · Level ' + r.lv : ''} · Threat ${r1(p.threat)}`, html: () => statSheet(stats(), h, true), extra: [] });
  const al = curFoe ? curTeam : (r && r.comp && r.comp.hp > 0 ? [{ comp: true, def: ALLIES.meadow, hp: r.comp.hp, max: r.comp.max, atk: 0, df: p.def, mdf: p.mdef, v: r.comp.v }] : []);
  for (const a of al) {
    const vr = a.comp && ARCSK.meadow.vars[a.v || 0], vn = vr ? (typeof vr === 'string' ? vr : vr.n || vr.name || '') : '';
    v.push({ tab: a.def.name, title: a.def.name + (vn ? ' · ' + vn : ''), sub: () => `HP ${Math.max(0, Math.ceil(a.hp))}/${a.max}${a.down ? ' · down' : ''} · Threat ${r1(a.def.threat)}`,
      html: () => statSheet({ maxhp: a.max, atk: a.atk, mp: 0, def: a.df, mdef: a.mdf, spd: a.spd || 100 }, null, true), extra: a.comp ? ['<b>Companion</b>: no attack of his own; he takes hits for you.'] : [] });
  }
  if (curFoe) { const e = curFoe;
    v.push({ tab: e.name, title: e.name, sub: () => `HP ${Math.max(0, Math.ceil(e.hp))}/${e.maxhp} · ${DT_NAME[e.dtype] || 'Physical'} damage`,
      html: () => statSheet({ maxhp: e.maxhp, atk: e.dtype === 'mag' ? 0 : e.atk, mp: e.dtype === 'phys' || !e.dtype ? 0 : e.atk, def: e.def, mdef: e.mdef == null ? e.def : e.mdef, combo: e.combo || 0, spd: e.spd || 100 }, null, true), extra: abilLines(e) }); }
  return v;
}
let stView = 0;
function renderStatView(keep) {
  const vs = statViews(); stView = Math.min(stView, vs.length - 1); const v = vs[stView];
  $('stTabs').innerHTML = vs.map((x, i) => `<button class="stab${i === stView ? ' on' : ''}" data-i="${i}">${x.tab}</button>`).join('');
  $('stTitle').textContent = v.title; $('stSub').textContent = v.sub();
  if (!keep) { $('stBody').innerHTML = v.html(); $('stAbil').innerHTML = v.extra.map(x => `<p>${kw(x)}</p>`).join(''); }
  $('stTabs').querySelectorAll('.stab').forEach(b => b.onclick = () => { stView = +b.dataset.i; renderStatView(); });
}
function openStats(i) { stView = i || 0; renderStatView(); $('statOv').classList.add('on'); SFX('open_001'); }
$('stClose').onclick = () => { $('statOv').classList.remove('on'); SFX('close_001'); };
setInterval(() => { if ($('statOv').classList.contains('on')) { const open = document.querySelector('#stBody .stip'); renderStatView(!!open); } }, 500);
$('cv').addEventListener('click', e => {         // tap the enemy (right) or yourself / an ally (left) for the full stat view
  if (!run || document.body.classList.contains('cut') || (mode !== 'run' && !curFoe)) return; const r = $('cv').getBoundingClientRect(), x = (e.clientX - r.left) / r.width, vs = statViews();
  if (x > .5) { if (curFoe) openStats(vs.length - 1); } else openStats(x < .2 && vs.length > (curFoe ? 2 : 1) ? 1 : 0);
});
const menuClose = () => $('menuDd').classList.remove('on');
$('menuBtn').onclick = e => { e.stopPropagation(); $('mChal').classList.toggle('off', S.arc < 1 || !!run); $('menuDd').classList.toggle('on'); SFX('click_001'); };
document.addEventListener('click', e => { if (!e.target.closest('#menuDd, #menuBtn')) menuClose(); });
$('mBag').onclick = () => { menuClose(); bagSel = -1; renderBag(); $('bagOv').classList.add('on'); SFX('open_001'); };      // just a window: the run is not paused, but CONTINUE is covered
$('mGlo').onclick = () => { menuClose(); openGlossary(); };
$('mLog').onclick = () => { menuClose(); $('logList').innerHTML = CHANGELOG.map(r => `<div class="clog"><b>${r.v}</b><ul>${r.lines.map(l => `<li>${l}</li>`).join('')}</ul></div>`).join(''); $('logOv').classList.add('on'); SFX('open_001'); };
$('logClose').onclick = () => { $('logOv').classList.remove('on'); SFX('click_001'); };
$('mSet').onclick = () => { menuClose(); $('setOv').classList.add('on'); SFX('open_001'); };
$('mStat').onclick = () => { menuClose(); openStats(0); };
$('setClose').onclick = () => { $('setOv').classList.remove('on'); SFX('close_001'); };

// ---- Effect row (Step 4d-8b): your buffs / debuffs under the hunger row, the enemy's statuses on the enemy; tap one to read it ----
function heroEffs() {
  const o = [];
  if (run) for (const x of run.effects || []) { const id = { atk: 'atk', def: 'def', maxhp: 'hp' }[x.stat]; if (!id) continue; o.push({ id: id + (x.mult >= 1 ? 'Up' : 'Down'), d: (x.mult >= 1 ? '+' : '-') + Math.round(Math.abs(x.mult - 1) * 100) + '%, ' + x.fights + (x.fights === 1 ? ' fight' : ' fights') }); }
  const st = curSt; if (st) {
    if (st.fwardOn) o.push({ id: 'fward', d: 'this round' });
    if (st.resolve > 0) o.push({ id: 'resolve', d: st.resolve + (st.resolve === 1 ? ' stack' : ' stacks') });
    if (st.shield > 0) { if (st.divSh) o.push({ id: 'shield', d: Math.ceil(st.shield) + ' left' }); if (st.wardOn) o.push({ id: 'ward', d: Math.ceil(st.shield) + ' left' }); }
    if (st.skip > 0) o.push({ id: st.ccName === 'Frozen' ? 'frozen' : 'stun', d: st.skip + (st.skip === 1 ? ' turn' : ' turns') });
    if (st.supp > 0) o.push({ id: 'suppress', d: st.supp + (st.supp === 1 ? ' round' : ' rounds') });
  }
  return o;
}
function foeEffs() {
  if (!curFoe || !curSt) return [];
  const us = curFoe.pack ? aliveFoes(curFoe) : [curFoe], c = { burn: 0, poison: 0, slow: 0, foeStun: 0 };
  for (const t of us) { const fs = foeFs(t, curSt, curFoe); for (const d of fs.dots || []) c[d.kind || 'burn']++; if (fs.slowLeft > 0) c.slow++; if (fs.stun > 0) c.foeStun++; }
  return Object.keys(c).filter(k => c[k] > 0).map(k => ({ id: k, d: (k === 'burn' || k === 'poison' ? c[k] + (c[k] === 1 ? ' stack' : ' stacks') : us.length > 1 ? c[k] + ' of ' + us.length : '') }));
}
const effN = d => { const m = /^(\d+) stacks?/.exec(d); const n = m ? +m[1] : 0; return n > 1 ? n : 0; };
const effHtml = l => l.map(x => { const f = EFFECTS[x.id], n = effN(x.d); return `<span class="eff" data-id="${x.id}" data-d="${x.d}" style="--c:${f.col}"><svg viewBox="0 0 20 20"><path d="${EFF_IC[f.ic]}" fill-rule="evenodd"/></svg>${f.b ? `<i class="${f.b}"></i>` : ''}${n ? `<u>${n}</u>` : ''}</span>`; }).join('');
let effLast = ['', ''];
function renderEffs() {
  const h = effHtml(heroEffs()), f = effHtml(foeEffs());
  if (h !== effLast[0]) { $('effRow').innerHTML = h; effLast[0] = h; }
  if (f !== effLast[1]) { $('foeEff').innerHTML = f; effLast[1] = f; }
}
setInterval(renderEffs, 250);
document.addEventListener('click', e => {
  const old = document.querySelector('.etip'), el = e.target.closest && e.target.closest('.eff'), same = old && el && old.dataset.id === el.dataset.id && old.parentElement === el.parentElement;
  if (old) old.remove(); if (!el || same) return;
  const f = EFFECTS[el.dataset.id], box = el.parentElement, tip = document.createElement('div'); tip.className = 'etip'; tip.dataset.id = el.dataset.id;
  tip.innerHTML = `<b>${f.n}</b>${el.dataset.d ? ' <em>' + el.dataset.d + '</em>' : ''}<br>${kw(f.t)}`; box.appendChild(tip);
  const cx = el.offsetLeft + el.offsetWidth / 2, left = Math.max(0, Math.min(cx - tip.offsetWidth / 2, box.clientWidth - tip.offsetWidth)); tip.style.left = left + 'px'; tip.style.setProperty('--ax', (cx - left) + 'px');
  SFX('click_001');
});
