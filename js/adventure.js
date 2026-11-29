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
  DEF_K: 60,               // damage reduction = DEF / (DEF + DEF_K)
  GROUND_IDLE: .62, GROUND_RUN: .47,
};
const daysInArc = a => 3 + a;                 // arcs get longer
const xpNeed = lv => 15 + lv * 10;
const stage = a => STAGES[a % STAGES.length];
const tier = a => Math.floor(a / STAGES.length); // after the last arc the list loops, tougher
const rnd = (a, b) => a + Math.random() * (b - a);
function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
const GSFX = n => { try { const a = new Audio('assets/sfx/sfx_' + n + '.ogg'); a.volume = .35; a.play().catch(() => {}); } catch (e) {} };
const CARD_BY_ID = Object.fromEntries(CARD_POOL.map(c => [c.id, c]));

const DBG = { win: false };
// ---------- save ----------
const SAVE_KEY = 'wanderblade_v3';
let S = null; try { S = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) {}
S = S || { coins: 0, junk: 0, arc: 0, run: null, t: Date.now() };
const hero = () => HEROES.find(h => h.id === S.hero) || HEROES[0];       // the selected hero (Equip tab)
const heroBase = () => Object.assign({}, HERO_BASE, hero().base);
let resetting = false;
function save() { if (resetting) return; S.t = Date.now(); try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {} }

let run = S.run, mode = 'idle', paused = false, busy = false;

// ---------- hero stats for this run (base + cards + temporary event effects) ----------
function stats() {
  const p = heroBase();
  if (run) {
    for (const id in run.cards) for (let i = 0; i < run.cards[id]; i++) CARD_BY_ID[id].f(p);
    for (const e of run.effects) p[e.stat] *= e.mult;
  }
  p.maxhp = Math.round(p.maxhp); p.dodge = Math.min(.55, p.dodge); return p;      // dodge is capped at 55%
}
const heal = (amt, p = stats()) => { run.hp = Math.min(p.maxhp, run.hp + amt); };

// ---------- UI ----------
const ICON = {
  '?': '?', event: '!',
  fight: '<svg viewBox="0 0 20 20"><path d="M3 2l2 0 8 8-2 2-8-8zM17 2h-2l-8 8 2 2 8-8zM4 14l2 2-2 2-2-2zM16 14l-2 2 2 2 2-2z"/></svg>',
  loot:  '<svg viewBox="0 0 20 20"><path d="M2 8a8 5 0 0116 0zM2 9h16v8H2z"/></svg>',
  boss:  '<svg viewBox="0 0 20 20"><path d="M10 2a7 7 0 00-7 7c0 2.5 1.3 4.2 3 5v3h8v-3c1.7-.8 3-2.5 3-5a7 7 0 00-7-7zM7 8.5a1.6 1.6 0 110 3.2 1.6 1.6 0 010-3.2zm6 0a1.6 1.6 0 110 3.2 1.6 1.6 0 010-3.2z"/></svg>',
};
ICON.elite = ICON.boss;
const kindIcon = r => r === 'fight' || r === 'elite' || r === 'boss' ? r : r === 'loot' ? 'loot' : 'event';
function drawTrack() {
  if (!run) return; const p = stats();
  $('tDay').textContent = run.day; $('day').textContent = run.day;
  $('nodes').innerHTML = run.plan.map((n, i) => {
    const show = n.t === '?' && p.scout ? kindIcon(n.real) : n.t;
    return `<span class="node ${n.t === 'boss' ? 'boss' : n.t === 'elite' ? 'elite' : ''} ${i < run.node ? 'done' : i === run.node ? 'cur' : ''}">${ICON[show]}</span>`;
  }).join('');
}
function showStats() {
  const p = stats(), r = run;
  if (r) r.hp = Math.min(r.hp, p.maxhp);
  const hp = r ? Math.max(0, Math.ceil(r.hp)) : p.maxhp;
  $('sLv').textContent = r ? r.lv : 1; $('sXp').style.width = r ? (100 * r.xp / xpNeed(r.lv)) + '%' : '0%';
  $('sAtk').textContent = Math.round(p.atk * (r && r.hp < p.maxhp * .5 ? 1 + p.berserk : 1)); $('sDef').textContent = Math.round(p.def);
  $('sHp').textContent = hp + '/' + p.maxhp; $('sHpBar').style.width = (100 * hp / p.maxhp) + '%';
  const hu = r ? r.hunger : 100;
  Scene.heroHp(hp, p.maxhp, !!r && mode === 'run');
  $('rHunger').style.width = hu + '%'; $('rHunger').classList.toggle('empty', hu <= 0);
  $('rCoins').textContent = r ? r.coins : 0; $('rJunk').textContent = r ? r.junk : 0;
  $('hunger').style.width = hu + '%'; $('coins').textContent = S.coins; $('junk').textContent = S.junk;
  { const b = heroBase(); $('stats').innerHTML = `<span>HP ${b.maxhp}</span><span>ATK ${b.atk}</span><span>DEF ${b.def}</span>`; }
}
function log(text, cls) {
  const p = document.createElement('p'); p.textContent = text; if (cls) p.className = cls;
  const L = $('log'); L.appendChild(p); while (L.children.length > 80) L.firstChild.remove(); L.scrollTop = L.scrollHeight;
}
(function glue() { $('panel').style.top = (Scene.ground * 100) + '%'; requestAnimationFrame(glue); })();
function setBusy(b) { busy = b; $('next').disabled = b; $('rest').disabled = b; }
function setTitle() { $('stageName').textContent = (S.arc + 1) + '. ' + stage(S.arc).name; Scene.setArc(S.arc % STAGES.length, stage(S.arc).theme); }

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
function planDay() {
  // ~3 fights a day + 3 other slots (? / event / loot), shuffled; each day ends with a tough fight, the arc's last day with its boss
  const last = run.day >= daysInArc(S.arc);
  const slots = ['fight', 'fight', 'fight', pick(['?', 'event']), pick(['?', 'loot']), pick(['?', 'event', 'loot'])].sort(() => Math.random() - .5);
  run.plan = slots.map(t => ({ t, real: t === '?' ? pick(['fight', 'loot', 'berries', 'trap', 'npc', 'npc', 'nothing']) : t === 'event' ? pick(['berries', 'trap', 'npc']) : t }));
  run.plan.push(last ? { t: 'boss', real: 'boss' } : { t: 'elite', real: 'elite' });
}

// ---------- fights ----------
function makeEnemy(key, kind) {
  const d = ENEMIES[key], a = S.arc, day = run.day, el = kind === 'elite', tr = 1 + .8 * tier(a);
  const hm = (1 + .1 * (day - 1)) * (el ? 1.5 : 1) * tr, am = (1 + .06 * (day - 1)) * (el ? 1.25 : 1) * tr;
  return { name: (el ? 'Big ' : '') + (d.name || key[0].toUpperCase() + key.slice(1)), fx: d.fx, elite: el, hp: Math.round(d.hp * hm), maxhp: Math.round(d.hp * hm),
    atk: d.atk * am, def: (d.def || 0) * tr, combo: d.combo || 0, xp: Math.round(d.xp * (el ? 2 : 1) * tr), coin: d.coin * (el ? 2 : 1) * tr,
    intro: (el ? 'A big one! ' : '') + pick(d.intro), boss: false };
}
function makeBoss() {
  const b = stage(S.arc).boss, tr = 1 + .8 * tier(S.arc);
  return { name: b.name, fx: b.fx, sc: b.sc, hp: Math.round(b.hp * tr), maxhp: Math.round(b.hp * tr), atk: b.atk * tr, def: (b.def || 0) * tr, combo: b.combo || 0,
    xp: Math.round(b.xp * tr), coin: b.coin * tr, intro: b.name + ' blocks the road!', boss: true };
}
const reduce = (atk, def, pen) => { const d = Math.max(0, def * (1 - pen)); return atk * (1 - d / (d + T.DEF_K)); };

async function heroAttack(e, p, st) {
  if (DBG.win) { DBG.win = false; e.hp = 0; Scene.enemyHp(0, e.maxhp); Scene.float('DEBUG WIN', '#ff6bd6', 'enemy', true); return; }
  st.attacks++;
  let atk = p.atk * (run.hp < p.maxhp * .5 ? 1 + p.berserk : 1);
  if (p.triple && st.attacks % 3 === 0) atk *= 1 + p.triple;
  const crit = Math.random() < p.crit; if (crit) atk *= p.critDmg;
  const dmg = Math.max(1, Math.round(reduce(atk * rnd(.9, 1.1), e.def, p.pen)));
  await sc(Scene.attack('hero'));
  e.hp -= dmg; Scene.hurt('enemy', crit); Scene.enemyHp(e.hp, e.maxhp); GSFX('bump');
  Scene.float(dmg + (crit ? '!' : ''), crit ? '#ffd23f' : '#ffffff', 'enemy', crit);
  if (p.steal) { heal(dmg * p.steal, p); showStats(); }
}
async function enemyAttack(e, p, st) {
  await sc(Scene.attack('enemy'));
  if (Math.random() < p.dodge) { Scene.dodge('hero'); Scene.float('Miss!', '#9fe3ff', 'hero'); GSFX('jump'); return; }
  let dmg = reduce(e.atk * rnd(.9, 1.1), p.def, 0) * p.dmgTaken;
  if (!st.hitTaken && p.ironSkin) dmg *= 1 - p.ironSkin; st.hitTaken = true;
  dmg = Math.max(1, Math.round(dmg)); run.hp -= dmg;
  Scene.hurt('hero', dmg > p.maxhp * .15); Scene.float('-' + dmg, '#ff6b6b', 'hero'); GSFX('hurt');
  if (p.thorns && e.hp > 0) { const r = Math.max(1, Math.round(dmg * p.thorns)); e.hp -= r; Scene.enemyHp(e.hp, e.maxhp); Scene.float(r, '#d9a8ff', 'enemy'); }
  showStats();
}
async function fight(e, planted) {        // planted = the creature is already standing there (an ambusher): it just turns hostile
  if (planted) { Scene.turnHostile(e.maxhp); log(e.intro, 'warn'); }
  else { Scene.showEnemy(e); log(e.intro, e.boss ? 'boss' : ''); await sc(Scene.approach()); }
  Scene.setWalking(false); await wait(450);
  const p = stats(), st = { attacks: 0, hitTaken: false };
  for (let turn = 0; turn < 300; turn++) {
    // your turn: normal hits, each can start a combo chain
    for (let h = 0; h < p.hits && e.hp > 0; h++) {
      await heroAttack(e, p, st);
      for (let c = 0; e.hp > 0 && c < p.comboMax && Math.random() < p.combo; c++) { await wait(200); Scene.float('Combo!', '#7fd8ff', 'hero'); await heroAttack(e, p, st); }
      if (h < p.hits - 1) await wait(220);
    }
    if (e.hp <= 0) break;
    await wait(T.TURN_MS);
    // enemy turn (some enemies combo too)
    await enemyAttack(e, p, st);
    if (run.hp > 0 && e.hp > 0 && Math.random() < e.combo) { await wait(200); Scene.float('Combo!', '#ffb27f', 'enemy'); await enemyAttack(e, p, st); }
    if (run.hp <= 0 || e.hp <= 0) break;
    await wait(T.TURN_MS);
  }
  if (run.hp <= 0) return false;
  // win
  Scene.killEnemy(); GSFX('coin');
  const coins = Math.max(1, Math.round(e.coin * p.coinMul * rnd(.8, 1.2))), junk = e.boss ? 6 : Math.random() < p.junkChance ? 1 + (Math.random() < .3 ? 1 : 0) : 0;
  gain(coins, junk); Scene.float('+' + coins, '#ffd23f', 'enemy');
  if (p.killHeal) heal(p.maxhp * p.killHeal, p);
  run.effects = run.effects.filter(x => --x.fights > 0);       // temporary buffs/nerfs count down per fight
  log(`You defeated ${e.name}! +${coins} coins${junk ? ', +' + junk + ' scrap' : ''}, +${e.xp} EXP`);
  showStats(); await wait(700);
  await gainXp(e.xp);
  if (run.hp < stats().maxhp * .3) log('Your HP is low. Resting would heal you.', 'warn');
  return true;
}
function gain(c, j) { run.coins += c; run.junk += j; S.coins += c; S.junk += j; }   // loot is banked right away, so losing keeps it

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
function offerCards() {
  const can = c => (run.cards[c.id] || 0) < c.max;
  if (run.lv % 5 === 0) {                        // every 5 levels: all 3 choices are mythic
    const m = CARD_POOL.filter(c => c.r === 'mythic' && can(c));
    if (m.length >= 1) return m.sort(() => Math.random() - .5).slice(0, 3);
  }
  const pool = CARD_POOL.filter(c => c.r !== 'mythic' && can(c)), out = [];
  while (out.length < 3 && pool.length) {
    const tot = pool.reduce((s, c) => s + RARITY[c.r].w, 0); let r = Math.random() * tot;
    const i = pool.findIndex(c => (r -= RARITY[c.r].w) < 0); out.push(pool.splice(i < 0 ? 0 : i, 1)[0]);
  }
  return out;
}
const CICON = {
  stat: '<svg viewBox="0 0 20 20"><path d="M15 2h3v3L8 15l-3-3zM3 13l4 4-2 1-3-3z"/></svg>',
  trigger: '<svg viewBox="0 0 20 20"><path d="M11 1L3 11h6l-1 8 8-10h-6z"/></svg>',
  adventure: '<svg viewBox="0 0 20 20"><path d="M10 2c4 3 6 6 6 9a6 6 0 01-12 0c0-3 2-6 6-9z"/></svg>',
  mythic: '<svg viewBox="0 0 20 20"><path d="M10 1l2.6 6 6.4.6-4.9 4.3 1.5 6.3L10 15l-5.6 3.2 1.5-6.3L1 7.6 7.4 7z"/></svg>',
};
const ROMAN = ['', 'I', 'II', 'III', 'IV'];
function chooseCard() {
  const offer = offerCards(); if (!offer.length) return Promise.resolve();
  const mythic = offer[0].r === 'mythic';
  $('cardSub').textContent = mythic ? 'Level ' + run.lv + '! Mythic choice: pick one.' : 'Level ' + run.lv + '! Pick a skill for this run.';
  $('cardOv').classList.toggle('mythic', mythic);
  $('cardList').innerHTML = offer.map((c, i) => {
    const have = run.cards[c.id] || 0, R = RARITY[c.r];
    return `<button class="card" data-i="${i}" style="--rc:${R.color}"><span class="cic"><span class="rt">${R.name}</span>${CICON[c.kind]}</span>
      <span class="ctx"><b>${c.n}${c.max > 1 ? ` <i>${have ? ROMAN[have] + ' → ' : ''}${ROMAN[have + 1]}</i>` : ''}</b><span>${c.d}</span></span></button>`;
  }).join('');
  $('cardOv').classList.add('on'); SFX('open_001');
  return new Promise(res => {
    $('cardList').querySelectorAll('.card').forEach(b => b.onclick = () => {
      const c = offer[+b.dataset.i]; run.cards[c.id] = (run.cards[c.id] || 0) + 1;
      $('cardOv').classList.remove('on'); GSFX('select'); log('Learned ' + c.n + (c.max > 1 ? ' ' + ROMAN[run.cards[c.id]] : '') + '.', 'good');
      showStats(); drawTrack(); res();
    });
  });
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
    const c = Math.round(rnd(8, 16) * (1 + .5 * a) * p.coinMul), j = 1 + Math.floor(Math.random() * 2);
    gain(c, j); Scene.float('+' + c, '#ffd23f', 'hero'); GSFX('gem'); log(pick(EVENTS.treasure) + ` +${c} coins, +${j} scrap.`);
  } else if (type === 'berries') {
    heal(p.maxhp * .25, p); run.hunger = Math.min(100, run.hunger + 15); Scene.float('+HP', '#7be07b', 'hero'); GSFX('magic'); log(pick(EVENTS.berries) + ' (+25% HP, +15 hunger)');
  } else if (type === 'trap') {
    const d = Math.max(1, Math.round(p.maxhp * .12)); run.hp = Math.max(1, run.hp - d);
    Scene.hurt('hero', true); Scene.float('-' + d, '#ff6b6b', 'hero'); GSFX('hurt'); log(pick(EVENTS.trap) + ` -${d} HP.`, 'warn');
  } else log(pick(EVENTS.nothing), 'muted');
  showStats(); await wait(600);
}
async function resolve(n) {
  if (n.real === 'fight' || n.real === 'elite') return fight(makeEnemy(pick(stage(S.arc).pool), n.real));
  if (n.real === 'boss') return fight(makeBoss());
  if (n.real === 'npc') return npcMeet();
  await event(n.real === 'loot' ? 'treasure' : n.real); return true;
}

// ---------- creatures that talk instead of fight (hidden role: the look of a creature never tells what it wants) ----------
let talkRes = null;
function talk(who, text, choices) {          // text + buttons in the panel; resolves with the index of the chosen button (-1 if cancelled)
  $('talkTx').innerHTML = `<b>${who}:</b> ${text}`; $('talkBtns').innerHTML = '';
  choices.forEach((c, i) => { const b = document.createElement('button'); b.className = 'cbtn ' + (c.cls || 'green'); b.textContent = c.label; b.disabled = !!c.off; b.onclick = () => { SFX('click_001'); closeTalk(i); }; $('talkBtns').appendChild(b); });
  document.body.classList.add('talk'); SFX('open_001');
  return new Promise(res => { talkRes = res; });
}
function closeTalk(i) { document.body.classList.remove('talk'); const r = talkRes; talkRes = null; if (r) r(i === undefined ? -1 : i); }
const NPC_ROLES = [['merchant', 3], ['gift', 3], ['healer', 2], ['gambler', 2], ['shrine', 2], ['ambush', 2]];
const cap = x => x[0].toUpperCase() + x.slice(1);
const spend = c => { S.coins = Math.max(0, S.coins - c); };
const buff = (stat, mult, fights, text) => { run.effects.push({ stat, mult, fights }); log(text, 'good'); GSFX('magic'); };
async function npcMeet(force) {                  // force = a role id, for testing
  const a = S.arc, tot = NPC_ROLES.reduce((x, r) => x + r[1], 0); let r = Math.random() * tot, role = NPC_ROLES[0][0];
  for (const [id, w] of NPC_ROLES) if ((r -= w) < 0) { role = id; break; }
  if (force) role = force;
  let c, key = null;
  if (role === 'ambush') { key = pick(stage(a).pool); c = { fx: ENEMIES[key].fx, name: (NPCS.find(n => n.fx === ENEMIES[key].fx) || { name: ENEMIES[key].name.toLowerCase() }).name }; }
  else c = pick(NPCS);
  const N = cap(c.name), p = stats();
  Scene.showEnemy({ fx: c.fx, npc: true, maxhp: 1 });
  const an = (/^[aeiou]/.test(c.name) ? 'an ' : 'a ') + c.name;
  log(pick([`${cap(an)} is waiting by the road.`, `You meet ${an} on the road.`, `${cap(an)} steps out and waves.`]));
  await sc(Scene.approach()); Scene.setWalking(false); await wait(300);
  await sc(Scene.greet(1.1));
  const bye = async (line, cls) => { if (line) log(line, cls || ''); showStats(); Scene.say(pick(['Safe travels!', 'Farewell, traveler.', 'Good luck out there.', 'See you on the road.']), 'enemy', 2); await wait(1300); };
  if (role === 'merchant') {
    const meal = Math.round(8 * (1 + .5 * a)), salve = Math.round(14 * (1 + .5 * a));
    Scene.say('Fine wares, fair prices!', 'enemy', 3);
    const i = await sc(talk(N, 'Hungry? Hurt? I sell what a traveler needs. <small>(Items and cards come later.)</small>',
      [{ label: `Hot meal · ${meal} coins (+40 hunger)`, off: S.coins < meal }, { label: `Salve · ${salve} coins (+35% HP)`, off: S.coins < salve }, { label: 'No thanks', cls: 'grey' }]));
    if (i === 0) { spend(meal); run.hunger = Math.min(100, run.hunger + 40); Scene.float('+40 hunger', '#7be07b', 'hero'); GSFX('coin'); await bye(`You buy a hot meal for ${meal} coins. +40 hunger.`); }
    else if (i === 1) { spend(salve); heal(p.maxhp * .35, p); Scene.float('+HP', '#7be07b', 'hero'); GSFX('magic'); await bye(`You buy a salve for ${salve} coins. +35% HP.`); }
    else await bye('You wave the merchant off.', 'muted');
  } else if (role === 'gift') {
    Scene.say('I have a gift for you!', 'enemy', 3);
    const i = await sc(talk(N, 'You look like you could use a hand. Choose one.', [{ label: 'A hot meal · +20% ATK (3 fights)' }, { label: 'Polished armor · +30% DEF (3 fights)' }, { label: 'A lesson · learn a skill' }]));
    if (i === 0) buff('atk', 1.2, 3, 'You eat well. +20% ATK for the next 3 fights.');
    else if (i === 1) buff('def', 1.3, 3, 'Your armor shines. +30% DEF for the next 3 fights.');
    else if (i === 2) await sc(chooseCard());
    await bye();
  } else if (role === 'healer') {
    const cost = Math.round(12 * (1 + .5 * a));
    Scene.say('You look hurt. Let me help.', 'enemy', 3);
    const i = await sc(talk(N, 'I know a bit about healing.', [{ label: 'Accept help · free (+40% HP)' }, { label: `Full treatment · ${cost} coins (full HP, curses removed)`, off: S.coins < cost }, { label: 'No thanks', cls: 'grey' }]));
    if (i === 0) { heal(p.maxhp * .4, p); Scene.float('+HP', '#7be07b', 'hero'); GSFX('magic'); await bye('Warm hands, quick work. +40% HP.', 'good'); }
    else if (i === 1) { spend(cost); run.hp = p.maxhp; run.effects = run.effects.filter(x => x.mult >= 1); Scene.float('+HP', '#7be07b', 'hero'); GSFX('magic'); await bye(`Fully healed for ${cost} coins.`, 'good'); }
    else await bye('You decline politely.', 'muted');
  } else if (role === 'gambler') {
    const b1 = Math.round(10 * (1 + .5 * a)), b2 = b1 * 3;
    Scene.say('Feeling lucky, traveler?', 'enemy', 3);
    const i = await sc(talk(N, 'Double or nothing. A coin toss, fair and square.', [{ label: `Bet ${b1} coins`, off: S.coins < b1 }, { label: `Bet ${b2} coins`, off: S.coins < b2 }, { label: 'Walk away', cls: 'grey' }]));
    if (i === 0 || i === 1) { const bet = i ? b2 : b1;
      if (Math.random() < .5) { gain(bet, 0); Scene.float('+' + bet, '#ffd23f', 'hero'); GSFX('coin'); await bye(`You win! +${bet} coins.`, 'good'); }
      else { spend(bet); Scene.float('-' + bet, '#ff6b6b', 'hero'); GSFX('hurt'); await bye(`You lose. -${bet} coins.`, 'warn'); } }
    else await bye('You walk away.', 'muted');
  } else if (role === 'shrine') {
    const coin = Math.round(18 * (1 + .5 * a));
    Scene.say('Power asks a price...', 'enemy', 3);
    const i = await sc(talk(N, 'I can lend you strength, for a price.', [{ label: 'Offer 20% HP · +25% ATK (4 fights)', off: run.hp <= p.maxhp * .25 }, { label: `Offer ${coin} coins · +25% DEF (4 fights)`, off: S.coins < coin }, { label: 'No thanks', cls: 'grey' }]));
    if (i === 0) { run.hp = Math.max(1, run.hp - Math.round(p.maxhp * .2)); Scene.hurt('hero', false); buff('atk', 1.25, 4, 'You pay in blood. +25% ATK for the next 4 fights.'); await bye(); }
    else if (i === 1) { spend(coin); buff('def', 1.25, 4, `You pay ${coin} coins. +25% DEF for the next 4 fights.`); await bye(); }
    else await bye('You refuse the offer.', 'muted');
  } else {                                                         // ambush: friendly until you let your guard down
    Scene.say('Well met, traveler!', 'enemy', 3);
    await sc(talk(N, 'Fine day for a walk, isn\'t it? Come, share the road with me.', [{ label: 'Greet them' }, { label: 'Keep walking', cls: 'grey' }]));
    Scene.say('Hand over your coins!', 'enemy', 2.5); Scene.hurt('enemy', false); await wait(700);
    const e = makeEnemy(key, 'fight'); e.intro = `It was a trap! The ${c.name} attacks!`;
    return fight(e, true);
  }
  return true;
}

// ---------- run flow ----------
function newRun() {
  run = S.run = { id: Date.now(), day: 1, node: 0, lv: 1, xp: 0, hunger: 100, cards: {}, effects: [], coins: 0, junk: 0, starveOk: false, plan: [] };
  run.hp = stats().maxhp; planDay(); $('log').innerHTML = '';
  log('Day 1. You set out down ' + stage(S.arc).name + '.'); log('Tap CONTINUE for the next encounter.', 'muted'); save();
}
async function startOrContinue() {
  if (busy) return;
  if (!run) newRun();
  else {
    if (run.hunger <= 0 && !await ask('Starving!', 'You have no hunger left. Every step will cost ' + Math.round(T.STARVE_HP * 100) + '% of your max HP until you eat or rest. Go anyway?', 'Go')) return;
    run.starveOk = run.hunger <= 0; log('You get back on the road.', 'muted');
  }
  if (visiting) Scene.clearEnemy();                        // a camp visitor is sent off when you get back on the road
  setMode('run'); SFX('open_001');
}
async function nextStep() {
  if (mode !== 'run' || busy || paused || !run) return;
  setBusy(true); SFX('select_001');
  try {
    const p = stats();
    if (run.hunger > 0) run.hunger = Math.max(0, run.hunger - T.HUNGER_STEP * p.hungerMul);
    else { const l = Math.max(1, Math.round(p.maxhp * T.STARVE_HP)); run.hp = Math.max(1, run.hp - l); log('Starving... -' + l + ' HP.', 'warn'); Scene.float('-' + l, '#ff6b6b', 'hero'); }
    showStats(); Scene.setWalking(true); await wait(700);
    const n = run.plan[run.node];
    if (!await resolve(n)) return await lose();          // `await`, so the finally below does not restart walking while the death message is open
    if (n.real === 'boss') return await arcCleared();
    run.node++;
    if (run.node >= T.NODES_PER_DAY) { run.day++; run.node = 0; planDay(); log('Day ' + run.day + ' begins.', 'muted'); }
    drawTrack(); Scene.setWalking(true); save();
    if (run.hunger <= 0 && !run.starveOk) { log('Too hungry to go on. You stop to rest.', 'warn'); setBusy(false); rest(); }
  } catch (e) { if (e !== 'abort') throw e; }
  finally { setBusy(false); if (mode === 'run') Scene.setWalking(true); }
}
function rest() { if (mode !== 'run' || busy) return; log('You stop to rest.', 'muted'); run.starveOk = false; setMode('rest'); save(); SFX('close_001'); }
async function lose() {
  const d = run.day, lv = run.lv; GSFX('hurt'); Scene.heroDie(); log('You fell...', 'warn');
  run = S.run = null; save(); await new Promise(r => setTimeout(r, 1000));
  await message('You fell!', `Day ${d} of ${stage(S.arc).name}, level ${lv}.<br>Your run level and skills are lost.<br>Coins and scrap you found are kept.`, 'Back to Day 1');
  Scene.clearEnemy(); setMode('idle');
}
async function arcCleared() {
  const name = stage(S.arc).name; GSFX('magic'); log(name + ' cleared!', 'good');
  run = S.run = null; S.arc++; save();
  await message('Arc cleared!', `You beat ${name}!<br>Next: ${stage(S.arc).name}.<br><small>(Step 4: choose a permanent arc skill here.)</small>`, 'Continue');
  Scene.clearEnemy(); setMode('idle');
}

// ---------- resting (in the app and while it is closed) ----------
// each event: f(run) applies it and returns { t: log text, fl/col: floating text over the hero, say: override of the visitor's line }; vis = a creature walks up to the camp and says it
const REST_EVENTS = [
  { f: r => { r.hunger = Math.min(100, r.hunger + 10); return { t: 'You forage some berries. +10 hunger.', fl: '+10 hunger', col: '#7be07b' }; } },
  { vis: 'Rest well, friend. Here, take this.', f: () => { const c = Math.round(rnd(3, 8) * (1 + .5 * S.arc) * stats().coinMul); gain(c, 0); return { t: `A passing merchant tips you ${c} coins.`, fl: '+' + c, col: '#ffd23f' }; } },
  { f: () => { gain(0, 1); return { t: 'You find some scrap near your camp. +1 scrap.', fl: '+1 scrap', col: '#cfd8e3' }; } },
  { vis: true, f: r => { const t = pick(TRAVELERS.slice(0, 2)); r.effects.push({ stat: t.stat, mult: t.mult, fights: t.fights }); return { t: t.t, say: t.say }; } },
  { vis: 'Nice fire. Mind if I warm up a moment?', f: () => ({ t: 'A wanderer warms up at your fire, nods, and moves on.' }) },
];
function restFor(sec, evSec = T.REST_EVENT_SEC) {   // apply `sec` seconds of resting; returns event texts (and .ev with what to show for each)
  const p = stats();
  run.hunger = Math.min(100, run.hunger + sec / T.REST_HUNGER_SEC);
  heal(p.maxhp * .01 * sec / T.REST_HP_SEC, p);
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
function setPause(on) { if (mode !== 'run') return; paused = on; Scene.setPaused(on); $('pauseOv').classList.toggle('on', on); SFX(on ? 'open_001' : 'close_001'); }
$('pauseBtn').onclick = () => setPause(!paused);
$('resume').onclick = () => setPause(false);
$('abandon').onclick = async () => {
  if (!await ask('Abandon run?', 'Your hero goes back to Day 1.', 'Yes')) return;
  if (!await ask('Are you sure?', 'Your run level and skills will be lost. Coins, scrap and equipment are kept.', 'Abandon')) return;
  run = S.run = null; save(); paused = false; Scene.setPaused(false); $('pauseOv').classList.remove('on'); closeTalk(); Scene.clearEnemy(); setBusy(false); setMode('idle');
};

// ---------- hero select (Equip tab: < and > swap the hero between runs) ----------
function applyHero() { const h = hero(); Scene.setHero(h); $('heroName').textContent = h.name; $('heroInfo').textContent = h.info; showStats(); }
function swapHero(d) {
  if (run) { $('heroInfo').textContent = 'Heroes can only be swapped between runs.'; SFX('back_001'); setTimeout(() => $('heroInfo').textContent = hero().info, 2200); return; }
  S.hero = HEROES[(HEROES.indexOf(hero()) + d + HEROES.length) % HEROES.length].id; save(); applyHero(); SFX('click_001');
}
$('heroPrev').onclick = () => swapHero(-1); $('heroNext').onclick = () => swapHero(1);
Scene.preview($('heroCv')); applyHero();

// ---------- boot: restore a saved run as resting, and count time spent away ----------
setTitle();
if (run) {
  const away = Math.min(T.OFFLINE_CAP_H * 3600, (Date.now() - (S.t || Date.now())) / 1000);
  log('Welcome back. Day ' + run.day + '.', 'muted');
  setMode('rest');
  if (away > 60) {
    const c0 = S.coins, j0 = S.junk, h0 = run.hunger, ev = restFor(away, T.OFFLINE_EVENT_SEC);
    ev.slice(-5).forEach(t => log(t)); save(); showStats();
    const hm = Math.floor(away / 3600) + 'h ' + Math.floor(away % 3600 / 60) + 'm';
    message('While you were away', `You rested for ${hm}.<br>+${Math.round(run.hunger - h0)} hunger, +${S.coins - c0} coins, +${S.junk - j0} scrap.<br>${ev.length} small events happened.`, 'Nice');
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
  ['Full HP', true, () => { run.hp = stats().maxhp; }],
  ['Full hunger', true, () => { run.hunger = 100; }],
  ['Empty hunger', true, () => { run.hunger = 0; }],
  ['+500 coins', false, () => { S.coins += 500; }],
  ['+50 scrap', false, () => { S.junk += 50; }],
  ['Win this fight', true, () => { DBG.win = true; }],
  ['Jump to boss', true, () => { run.day = daysInArc(S.arc); planDay(); run.node = T.NODES_PER_DAY - 1; log('[debug] Jumped to the boss.', 'muted'); }],
  ['Rest 1 hour', true, () => { const h0 = run.hunger, ev = restFor(3600, T.OFFLINE_EVENT_SEC); log(`[debug] Rested 1h: +${Math.round(run.hunger - h0)} hunger, ${ev.length} events.`, 'muted'); }],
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
    if (b.textContent !== 'Pick a card…') closeDebug();
    const r = await fn(); if (r !== 'stay' && !resetting) { showStats(); drawTrack(); save(); }
  });
}
function closeDebug() { $('dbgOv').classList.remove('on'); paused = dbgWasPaused; Scene.setPaused(paused); }
function showDebugCards() {
  const box = $('dbgCards');
  box.innerHTML = CARD_POOL.map(c => `<button data-id="${c.id}" style="--rc:${RARITY[c.r].color}">${c.n} <b>${run.cards[c.id] ? ROMAN[run.cards[c.id]] : ''}</b></button>`).join('');
  box.classList.add('on');
  box.querySelectorAll('button').forEach(b => b.onclick = () => {
    const c = CARD_BY_ID[b.dataset.id];
    if ((run.cards[c.id] || 0) >= c.max) { b.style.opacity = .4; return; }
    run.cards[c.id] = (run.cards[c.id] || 0) + 1; b.querySelector('b').textContent = ROMAN[run.cards[c.id]];
    log('[debug] Learned ' + c.n + '.', 'muted'); showStats(); drawTrack(); save();
  });
}
$('dbgClose').onclick = closeDebug;
