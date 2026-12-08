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
  DEF_K: 60, K_ARC: 1,               // damage reduction = DEF / (DEF + K); K = DEF_K x K_ARC^arc (1 = the same K in every arc, so DEF points do not inflate)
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
  LOOT_FIGHT: .22, LOOT_ELITE: .5, KEEP_DROP: .08, KEEP_BOSS: .3, KEEP_TREASURE: .2,   // Step 5b: chance a fight / an elite drops an item (a boss always does), chance of a keepsake with it
  FOOD_DROP: .15, LOOT_FOOD: .4, // chance an enemy drops a fruit / a treasure also holds one
  EQUIP_SLOTS: 20, EQUIP_STACK: 9,   // equipment bag: slots, items per stack (the same item and rarity stack)
  GEAR_FIGHT: .05, GEAR_ELITE: .2, GEAR_TREASURE: .1,   // Step 5d: chance a fight / an elite / a treasure find drops a piece of gear (a boss always drops one)
  EXP_SEC: 3600, EXP_ROLLS: 3, EXP_P: .4,               // gear expedition: seconds a hero is away, tries per trip, chance of gear per try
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
S.gear = S.gear || { bag: [], eq: {} };      // equipment bag and what each hero wears, see js/gear.js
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
const kNow = () => T.DEF_K * Math.pow(T.K_ARC, arcNow() || 0);             // K of the arc being played (K_ARC per arc; enemy DEF is scaled by the same factor, so blocked shares never depend on it)
const coreCap = () => 10 * ((S.arc || 0) + 1);                             // core levels you may own: 10 per arc (clearing an arc opens the next 10)
const DEF_ARCS = 10;                                                      // 4d-6c: the role cap is reached after this many arcs (10 DEF levels each); every level gives the same blocked %
function defLv(base, L, cap) {                                            // blocked share after L levels: base share + (cap - base share) x L / (10 x DEF_ARCS); returned as DEF points in the current K
  const s0 = base / (base + T.DEF_K), c = Math.max(cap, s0), s = Math.min(c, s0 + (c - s0) * L / (10 * DEF_ARCS)); return s / (1 - s) * kNow();
}
function heroBase(h = hero()) {                 // base stats + Upgrade tab (core % of this hero's base, then its specials)
  const p = Object.assign({}, HERO_BASE, (ROLES[h.role] || {}).base, h.base), b0 = Object.assign({}, p);
  for (const k in UP_CORE) { const c = UP_CORE[k], o = upOf(h.id, k);
    if (c.hybrid) { const rc = ROLES[h.role] || {}, cp = h.defCap || rc.defCap || .25, cm = h.mdefCap || rc.mdefCap || cp; p.def = defLv(p.def, o.u, cp); p.mdef = defLv(p.mdef, o.m, cm); } else { p[c.stat] *= 1 + c.per * o.u; if (c.stat === 'atk') p.mp *= 1 + c.per * o.u; } }        // the ATK upgrade also raises Magic Power (the attack stat of magical heroes); DEF follows defLv (hybrid: Physical and Magical have their own switched-on levels)
  for (const k of h.sp || []) UP_SPECIAL[k].f(p, Math.min(UP_SPECIAL[k].max, upOf(h.id, k).u));
  if (h.ab && upOf(h.id, 'ab').u > 0) UP_ABILITY[h.ab].f(p, upOf(h.id, 'ab').u);          // hero ability (Character special), rank 1..5 (rank 0 does nothing)
  gearApply(p, h, b0);          // equipped gear (js/gear.js)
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
let run = S.run, mode = 'idle', paused = false, frozen = false, busy = false;      // `paused` = the pause window, `frozen` = the Freeze button (everything stops, every window and button still works)
if (run) { run.flags = run.flags || {}; run.cb = run.cb || []; run.recent = run.recent || []; run.slots = run.slots || {}; run.spent = run.spent || {}; if (run.cards.openmind) { delete run.cards.openmind; run.slots.skill = 1; } if (!run.myth && !run.chal) { const dl = daysInArc(); run.myth = { day: Math.min(dl, run.day + 1 + Math.floor(Math.random() * Math.max(1, dl - run.day))), n: 0 }; } }     // old saves (Step 3.9 fields; the Mythic flow)

// ---------- hero stats for this run (base + cards + the speed / max HP run effects; ATK / DEF run effects are in js/statmods.js) ----------
function stats() {
  const p = heroBase();
  if (run) {          // cards and effects are hybrid: replay them on a copy that carries Magical DEF as its `def`, then read it back
    const q = Object.assign({}, p, { def: p.mdef, _m: true });
    for (const t of [p, q]) {
      for (const id in run.cards) { const c = CARD_BY_ID[id]; if (!c) continue; if (c.fl) c.fl(t, run.cards[id]); else for (let i = 0; i < run.cards[id]; i++) c.f(t); }
      for (const e of run.effects) if (!RUN_STATS[e.stat]) t[e.stat] *= e.mult;      // ATK / DEF effects are in the modifier layer (js/statmods.js); other stats (speed, max HP) are applied here
    }
    p.mdef = q.def;
  }
  p.maxhp = Math.round(p.maxhp); p.spd = Math.max(10, p.spd); p.steal = Math.min(.2, p.steal); p.vamp = Math.min(.2, p.vamp); if (run && run.comp && run.comp.hp > 0) p.hungerMul *= 1.1;      // Meadow Companion: +10% hunger while he is alive
  p.arc = S.asks.eq && S.asks.own.includes(S.asks.eq) && ARCSK[S.asks.eq].built !== false ? { id: S.asks.eq, v: Math.min(S.asks.v[S.asks.eq] || 0, ARCSK[S.asks.eq].vars.length - 1) } : null; return p;      // dodge is capped at 55%
}
const heal = (amt, p = stats()) => { S.hp = amt < 0 ? Math.max(Math.min(1, S.hp), S.hp + amt) : Math.min(p.maxhp, S.hp + amt); };      // a negative amount (Starfall's Spellvamp) never kills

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
let inFight = false, curFoe = null, curSt = null, curP = null, curTeam = [];      // the enemy and allies of the fight in progress (read by the Stats window); curP = the fight's own copy of your stats
// ATK / DEF / MDEF pills: read the stat modifier layer (js/statmods.js), the same numbers combat uses. In a fight: the fight's copy of your stats; outside: your stats with Berserk.
function showAtk(p0) {
  const p = curP && curSt && run ? curP : viewStats(p0 || stats());
  $('sAtk').textContent = Math.round(p.atk); $('sDef').textContent = Math.round(p.def); $('sMdef').textContent = Math.round(p.mdef);
}
function showStats() {
  syncComp();
  if (typeof updateCardsBtn === 'function') updateCardsBtn();
  const p = stats(), r = run;
  if (S.hp == null) S.hp = p.maxhp; S.hp = Math.min(S.hp, p.maxhp);          // HP carries over between runs (capped at the current max)
  const hp = Math.max(0, Math.ceil(S.hp));
  $('sLv').textContent = r ? r.lv : 1; $('sXp').style.width = r ? (100 * r.xp / xpNeed(r.lv)) + '%' : '0%';
  showAtk(p);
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
      if (!paused && !frozen) t += 50 * (S.speed || 1); if (t >= ms) { clearInterval(iv); res(); }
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
  valkPlan(); mythPlan();
}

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
    gain(c, j); Scene.float('+' + c, '#ffd23f', 'hero'); GSFX('gem'); log(pick(EVENTS.treasure) + ` +${c} coins, +${j} scrap.` + (Math.random() < T.LOOT_FOOD ? ' ' + findFood(1) : '') + ' ' + findLoot(T.KEEP_TREASURE) + ' ' + findGear(T.GEAR_TREASURE));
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
  if (n.real === 'altar') { Scene.setWalking(false); await wait(250); return (await PLACE_H.altar.f()) !== false; }       // the Mythic altar (planned by mythPlan)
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
const buff = (stat, mult, fights, text, src) => { run.effects.push({ stat, mult, fights, src }); log(text, 'good'); GSFX('magic'); };      // src = where it came from (shown when you tap the icon)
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
    if (i === 0) buff('atk', 1.2, 3, 'You eat well. +20% ATK for the next 3 fights.', 'Hot meal');
    else if (i === 1) buff('def', 1.3, 3, 'Your armor shines. +30% DEF for the next 3 fights.', 'Polished armor');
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
    if (i === 0) { S.hp = Math.max(1, S.hp - Math.round(p.maxhp * .2)); Scene.hurt('hero', false); buff('atk', 1.25, 4, 'You pay in blood. +25% ATK for the next 4 fights.', 'Shrine'); await bye(); }
    else if (i === 1) { spend(coin); buff('def', 1.25, 4, `You pay ${coin} coins. +25% DEF for the next 4 fights.`, 'Shrine'); await bye(); }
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
  run.myth = { day: 1 + Math.floor(Math.random() * run.arcDays), n: 0 };       // the Mythic flow: the day of the guaranteed first Mythic is decided now (encounters.js, mythPlan)
  if (S.arc === 0) run.story = { id: 'valkyrie', day: 1 + Math.floor(Math.random() * (run.arcDays - 1)), done: false };       // Step 3.10d: she lies wounded on one random day before the boss day (Arc 1 only; old saves have no story)
  { const p0 = stats(); if (p0.arc && p0.arc.id === 'meadow') { const mx = Math.round(p0.maxhp * ((ROLES[hero().role] || {}).compHp || 1.75)); run.comp = { hp: mx, max: mx, v: p0.arc.v }; } }       // Meadow Companion: set when the run starts
  planDay(); $('log').innerHTML = '';
  log('Day 1. You set out down ' + stage(S.arc).name + '.'); if (stage(S.arc).story) log(stage(S.arc).story, 'warn'); log('Tap CONTINUE for the next encounter.', 'muted'); save();
}
async function startOrContinue() {
  if (busy) return;
  if (!run && heroAway()) return message('Away', hero().name + ' is away on an expedition.');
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
  if (mode !== 'run' || busy || paused || frozen || !run) return;
  setBusy(true); SFX('select_001');
  try {
    const p = stats();
    run.steps = (run.steps || 0) + 1;
    if (p.wayfarer && run.steps % p.wayfarer === 0) { log("Wayfarer's Rhythm: this step costs no hunger.", 'good'); Scene.float('Free step', '#7be07b', 'hero'); }      // Wayfarer's Rhythm
    else if (S.hunger > 0) S.hunger = Math.max(0, S.hunger - T.HUNGER_STEP * p.hungerMul);
    else { const l = Math.max(1, Math.round(p.maxhp * T.STARVE_HP)); S.hp = Math.max(1, S.hp - l); log('Starving... -' + l + ' HP.', 'warn'); Scene.float('-' + l, '#ff6b6b', 'hero'); }
    if (p.stepDrain) { const l = p.maxhp * p.stepDrain; S.hp -= l; Scene.float('-' + Math.max(1, Math.round(l)), '#ff6b6b', 'hero'); showStats(); if (S.hp <= 0) return await lose(); }      // Borrowed Power: every step costs life and can kill you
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
function rest() { if (mode !== 'run' || busy) return; Scene.dismissNpc(); log('You stop to rest.', 'muted'); run.starveOk = false; { const c = stats().campfire; run.effects = run.effects.filter(x => x.tag !== 'campfire'); if (c) { run.effects.push({ stat: 'atk', mult: 1 + .15 * c, fights: 1, tag: 'campfire', src: 'Campfire Tales' }); log('Campfire Tales: +' + 15 * c + '% ATK for the next fight.', 'good'); } } setMode('rest'); save(); SFX('close_001'); }
async function lose() {
  const d = run.day, lv = run.lv; GSFX('hurt'); Scene.heroDie(); log('You fell...', 'warn');
  bookSync(); run = S.run = null; const gearNote = gearHome(); S.hp = stats().maxhp;                 // for now a defeat brings HP back to full (gear from the loot bag moves to the equipment bag first)
  let lost = 0; S.bag.forEach(s => { for (let i = s.n; i > 0; i--) if (Math.random() < T.LOSE_FOOD) { s.n--; lost++; } }); S.bag = S.bag.filter(s => s.n > 0); renderBag();
  save(); await new Promise(r => setTimeout(r, 1000));
  await message('You fell!', `Day ${d} of ${stage(S.arc).name}, level ${lv}.<br>Your run level and skills are lost.<br>Coins and scrap you found are kept.` + (lost ? `<br>${lost} fruit fell out of your backpack.` : '') + gearNote, 'Back to Day 1');
  Scene.clearEnemy(); setMode('idle');
}
// ---------- arc skills (Step 4c-5a) ----------
async function markStrike(e, p, st) {               // Raider's Mark: every 4th round, 200% ATK (can crit) or 300% (cannot). Uses ATK or Magic Power, whichever is higher; your Penetration applies, nothing extra
  const t = pickFoe(e), id = t.id || 'enemy', brutal = p.arc.v === 1;
  Scene.float("Raider's Mark!", '#ff9f43', 'hero'); GSFX('magic'); await wait(220);
  let a = Math.max(p.atk, p.mp) * (brutal ? 3 : 2) * rnd(.9, 1.1); const crit = !brutal && Math.random() < p.crit; if (crit) a *= p.critDmg;
  const dm = Math.max(1, Math.round(reduceT(a, t.def, t.mdef, p.atype, penOf(p, p.atype)) * dealMul(p, t, e)));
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
  bookSync(); run = S.run = null; S.arc++; const gearNote = gearHome(); save();
  await message('Arc cleared!', `You beat ${name}!<br>` + (S.arc === 1 ? 'The Boar King is gone. The farms along Meadow Road are safe at last.<br>' : '') + `Next: ${stage(S.arc).name}.` + gearNote, 'Continue');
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
  if (heroAway()) return message('Boss Challenge', hero().name + ' is away on an expedition.');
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
    chal = null; run = S.run = null; syncComp(); Scene.clearEnemy(); setBusy(false); paused = false; frozen = false; syncPause(); setMode('idle'); renderBag(); updateCardsBtn(); save();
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
  { vis: true, f: r => { const t = pick(TRAVELERS.slice(0, 2)); r.effects.push({ stat: t.stat, mult: t.mult, fights: t.fights, src: 'Traveler' }); return { t: t.t, say: t.say }; } },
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

$('start').onclick = startOrContinue;
$('next').onclick = nextStep;
$('rest').onclick = rest;
$('swapWarn').checked = !S.noSwapWarn; $('swapWarn').onchange = e => { S.noSwapWarn = !e.target.checked; save(); };
function syncPause() { Scene.setPaused(paused || frozen); $('freezeBtn').classList.toggle('on', frozen); document.body.classList.toggle('frozen', frozen); }
function setFreeze(on) { if (mode !== 'run' || paused) return; frozen = on; syncPause(); SFX(on ? 'open_001' : 'close_001'); }      // Freeze: the road and the fight stop, nothing else does
$('freezeBtn').onclick = () => setFreeze(!frozen);
function setPause(on) { if (mode !== 'run') return; paused = on; syncPause(); $('pauseOv').classList.toggle('on', on); SFX(on ? 'open_001' : 'close_001'); }
$('pauseBtn').onclick = () => setPause(!paused);
$('resume').onclick = () => setPause(false);
$('abandon').onclick = async () => {
  if (!await ask('Abandon run?', 'Your hero goes back to Day 1.', 'Yes')) return;
  if (!await ask('Are you sure?', 'Your run level and skills will be lost. Coins, scrap and equipment are kept.', 'Abandon')) return;
  bookSync(); run = S.run = null; const gearNote = gearHome(); save(); paused = false; frozen = false; syncPause(); $('pauseOv').classList.remove('on'); closeTalk(); Scene.clearEnemy(); setBusy(false); setMode('idle');
  if (gearNote) message('Equipment', gearNote.replace(/^<br>/, ''));
};

// ---------- hero select (Equip tab: < and > swap the hero between runs) ----------
const heroLine = h => (ROLES[h.role] ? ROLES[h.role].n + ' · ' : '') + h.info;
function applyHero() { const h = hero(); Scene.setHero(h); $('heroName').textContent = h.name; $('heroInfo').textContent = heroLine(h); showStats(); if (typeof renderGear === 'function') renderGear(); }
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
