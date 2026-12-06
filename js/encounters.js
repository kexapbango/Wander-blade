// ===== Step 3.9: encounter variety =====
// Talking roles (NPC_H), places with nobody talking (PLACE_H), callbacks (run.cb), no-repeat (run.recent), choice flags (run.flags).
// Text pools live in data.js (LINES, LORE, RIDDLES, FORTUNE, HINTS, PLACE). Loaded after adventure.js; everything here runs on demand.
const lastPick = new Map();                                   // one array -> the last line picked from it
function pickNR(a) { if (a.length < 2) return a[0]; let x, n = 0; do { x = pick(a); } while (x === lastPick.get(a) && ++n < 20); lastPick.set(a, x); return x; }
const ln = (role, key) => pickNR(LINES[role][key]);
const ri = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const noteSeen = id => { run.recent = (run.recent || []).concat(id).slice(-T.RECENT_N); };   // the same role/place never shows twice within the last few
const addCb = (id, fx, a, b, extra) => { run.cb = run.cb || []; run.cb.push(Object.assign({ id, fx, day: run.day + ri(a, b) }, extra)); };   // something comes back a few days later
const nextNode = () => run.plan[run.node + 1];
const CB_ROLES = ['fedReturn', 'faithAgain', 'valkTeaser'];                 // roles that only come back as callbacks
const POOL_ROLES = ['ambush', 'sleeper', 'challenger'];       // these can fight, so the creature comes from the arc's pool
const QUIET = ['sleeper', 'stare'];                            // no greeting wave
const ROLE_OK = {                                              // roles that can only be rolled when they make sense
  swapper: () => S.bag.length > 0,
  fortune: () => { const n = nextNode(); return !!n && !n.seen && n.t === '?'; },
};
function rollRole() {
  const bad = run.recent || [], ok = NPC_ROLES.filter(([id]) => !bad.includes(id) && (!ROLE_OK[id] || ROLE_OK[id]()));
  const tot = ok.reduce((s, r) => s + r[1], 0); let x = Math.random() * tot;
  for (const [id, w] of ok) if ((x -= w) < 0) return id;
  return ok[0][0];
}

// ---------- rewards ----------
function payCoins(base) {                                      // a coin reward with some spread; 3% of the time it is Lucky (x3)
  const p = stats(), lk = Math.random() < T.LUCKY;
  let c = base * rnd(.8, 1.3) * T.COIN_MUL * (1 + .5 * S.arc) * p.coinMul; if (lk) c *= 3;
  c = Math.max(1, Math.round(c)); gain(c, 0); Scene.float('+' + c, '#ffd23f', 'hero', lk); if (lk) Scene.float('Lucky!', '#ffd23f', 'hero', true); GSFX('coin');
  return { c, lk };
}
async function giveReward(big, noFood) {                       // a random thank-you: coins / fruit / a short buff / (big) a skill pick
  const r = Math.random(), f = noFood ? 0 : .3;
  if (r < .45) { const { c, lk } = payCoins(big ? 24 : 12); log(`+${c} coins${lk ? '. Lucky!' : '.'}`, 'good'); }
  else if (r < .45 + f) { log(findFood(big ? 2 : 1) || 'Nothing fits in your fruit bag.', 'good'); }
  else if (r < (big ? .9 : 1)) { const b = Math.random() < .5 ? ['atk', 1.15, '+15% ATK'] : ['def', 1.2, '+20% DEF']; buff(b[0], b[1], 3, `A boost: ${b[2]} for the next 3 fights.`, 'Thank-you gift'); }
  else await sc(chooseCard());
}
function takeFruit(s) { if (--s.n <= 0) S.bag.splice(S.bag.indexOf(s), 1); renderBag(); save(); }
const aOf = n => (/^[AEIOU]/.test(n) ? 'an ' : 'a ') + n;
const enemyFor = (x, intro) => { const e = makeEnemy(x.key, 'fight'); e.intro = intro; return e; };

// ---------- talking roles ----------
// each handler gets x = { N (name), c (creature), a (arc), key (pool creature id), bye(line, cls, quiet), cb (the callback that brought it, if any) }
const NPC_H = {
  async hungry(x) {
    Scene.say(ln('hungry', 'say'), 'enemy', 3);
    const fruit = S.bag.slice().sort((a, b) => FOODS[a.id].hunger - FOODS[b.id].hunger)[0];       // you give the least filling fruit you carry
    const i = await sc(talk(x.N, ln('hungry', 'ask'), fruit ? [{ label: `Give a fruit (${FOODS[fruit.id].name})` }, { label: 'Sorry, no', cls: 'grey' }] : [{ label: 'Sorry, I have nothing', cls: 'grey' }]));
    if (fruit && i === 0) {
      takeFruit(fruit); Scene.say(ln('hungry', 'thanks'), 'enemy', 2.5); log(`You give them ${aOf(FOODS[fruit.id].name)}.`);
      if (Math.random() >= .5) await giveReward(false, true);                      // half the time it is just thanks
      if (Math.random() < .5) addCb('fedReturn', x.c.fx, 2, 4);                   // and they may find you again later
      await x.bye('', '', true);
    } else await x.bye(ln('hungry', 'refuse'), 'muted', true);                     // refusing is neutral, and they never come back
  },
  async fedReturn(x) {
    Scene.say(ln('fedReturn', 'say'), 'enemy', 3);
    await sc(talk(x.N, ln('fedReturn', 'ask'), [{ label: 'Accept the gift' }]));
    await giveReward(true); await x.bye('', '', true);
  },
  async faith(x) {
    Scene.say(ln('faith', 'say'), 'enemy', 3);
    const i = await sc(talk(x.N, ln('faith', 'ask'), [{ label: 'Yes, I do' }, { label: "No, I don't" }])), ans = i === 0 ? 'yes' : 'no';
    run.flags.faith = ans; const r = ln('faith', 'react'); Scene.say(r, 'enemy', 2.6);
    await x.bye(`You answer: "${ans === 'yes' ? 'Yes.' : 'No.'}" They say ${r}`, 'muted', true);       // neither answer gives anything
    if (Math.random() < .4) addCb('faithAgain', x.c.fx, 3, 5, { ans });
  },
  async faithAgain(x) {
    const was = (x.cb && x.cb.ans) || run.flags.faith || 'yes';
    Scene.say(ln('faith', 'say'), 'enemy', 3);
    const i = await sc(talk(x.N, ln('faith', was === 'yes' ? 'againYes' : 'againNo'), [{ label: 'Yes, I do' }, { label: "No, I don't" }])), now = i === 0 ? 'yes' : 'no';
    run.flags.faith = now; const r = ln('faith', now === was ? 'same' : 'changed'); Scene.say(r, 'enemy', 2.6);
    await x.bye(`You answer: "${now === 'yes' ? 'Yes.' : 'No.'}" They say ${r}`, 'muted', true);
  },
  async storyteller(x) {
    Scene.say(ln('storyteller', 'say'), 'enemy', 3);
    const i = await sc(talk(x.N, ln('storyteller', 'ask'), [{ label: 'Listen' }, { label: 'Move on', cls: 'grey' }]));
    if (i === 0) { const s = pickNR(LORE); Scene.say('...', 'enemy', 2); log('"' + s + '"'); await wait(900); await x.bye('You thank them for the story.', 'muted'); }
    else await x.bye('You walk on.', 'muted');
  },
  async sleeper(x) {
    Scene.say(ln('sleeper', 'say'), 'enemy', 4);
    const i = await sc(talk(x.N, ln('sleeper', 'ask'), [{ label: 'Wake it up' }, { label: 'Sneak past', cls: 'grey' }]));
    if (i !== 0) return x.bye(ln('sleeper', 'sneak'), 'muted', true);
    const r = Math.random();
    if (r < .45) { Scene.say('Oh! Thanks for waking me!', 'enemy', 2.5); log(ln('sleeper', 'gift')); await giveReward(false); await x.bye('', '', true); }
    else if (r < .8) { Scene.say('GRRR!', 'enemy', 2); Scene.hurt('enemy', false); await wait(600); return fight(enemyFor(x, ln('sleeper', 'mad')), true); }
    else await x.bye(ln('sleeper', 'roll'), 'muted', true);
  },
  async thief(x) {
    Scene.say(ln('thief', 'say'), 'enemy', 3);
    const i = await sc(talk(x.N, ln('thief', 'ask'), [{ label: 'Chat a while' }, { label: 'Keep walking', cls: 'grey' }]));
    if (i !== 0) return x.bye('You keep walking.', 'muted');
    await wait(500);
    if (Math.random() < .7) {                                                      // something is missing: a few coins, or a fruit
      const cmax = Math.round(rnd(6, 12) * T.COIN_MUL * (1 + .5 * x.a)), coins = Math.min(S.coins, cmax);
      if (coins > 0 && (Math.random() < .6 || !S.bag.length)) { spend(coins); Scene.float('-' + coins, '#ff6b6b', 'hero'); GSFX('hurt'); Scene.say('Bye now!', 'enemy', 2); await x.bye(`You say goodbye... and feel a little lighter. ${coins} coins are gone!`, 'warn', true); }
      else if (S.bag.length) { const s = pick(S.bag), n = FOODS[s.id].name; takeFruit(s); GSFX('hurt'); Scene.say('Bye now!', 'enemy', 2); await x.bye(`You say goodbye... and feel a little lighter. Your ${n} is gone!`, 'warn', true); }
      else await x.bye(ln('thief', 'empty'), 'muted', true);
    } else await x.bye(ln('thief', 'clean'), 'muted', true);
  },
  async swapper(x) {
    Scene.say(ln('swapper', 'say'), 'enemy', 3);
    if (!S.bag.length) { await sc(talk(x.N, ln('swapper', 'none'), [{ label: 'Never mind', cls: 'grey' }])); return x.bye('', '', true); }
    const i = await sc(talk(x.N, ln('swapper', 'ask'), [{ label: 'Swap a random fruit' }, { label: 'No thanks', cls: 'grey' }]));
    if (i !== 0) return x.bye('You decline.', 'muted');
    const units = []; S.bag.forEach(s => { for (let k = 0; k < s.n; k++) units.push(s); });
    const s = pick(units), old = s.id; let nw = rollFood(); if (nw === old) nw = rollFood();
    takeFruit(s); addFood(nw, 1); GSFX('magic'); Scene.float('Swap!', '#7be07b', 'hero'); save();
    await x.bye(`You hand over ${aOf(FOODS[old].name)} and get ${aOf(FOODS[nw].name)} back.` + (FOODS[nw].hunger > FOODS[old].hunger ? ' A good deal!' : FOODS[nw].hunger < FOODS[old].hunger ? ' Hmm, a worse one.' : ''), 'good');
  },
  async fortune(x) {
    Scene.say(ln('fortune', 'say'), 'enemy', 3);
    const i = await sc(talk(x.N, ln('fortune', 'ask'), [{ label: 'Look ahead' }, { label: 'No thanks', cls: 'grey' }]));
    if (i !== 0) return x.bye('You prefer surprises.', 'muted');
    const n = nextNode();
    if (n && n.t === '?') { n.seen = true; drawTrack(); GSFX('magic'); await x.bye('Your fortune: next, ' + FORTUNE[n.real === 'boss' && S.arc === 0 ? 'boss0' : n.real], 'good', true); }
    else await x.bye(pickNR(LINES.fortune.none), 'muted', true);
  },
  async challenger(x) {
    Scene.say(ln('challenger', 'say'), 'enemy', 3);
    const i = await sc(talk(x.N, ln('challenger', 'ask'), [{ label: 'Accept the duel' }, { label: 'Decline', cls: 'grey' }]));
    if (i !== 0) return x.bye(ln('challenger', 'decline'), 'muted', true);
    Scene.say('Come on!', 'enemy', 2); Scene.hurt('enemy', false); await wait(600);
    if (!await fight(enemyFor(x, `The ${x.c.name} draws a weapon. The duel begins!`), true)) return false;
    const { c, lk } = payCoins(18); log(`They hand over the purse as promised. +${c} coins${lk ? '. Lucky!' : '.'}`, 'good'); await wait(600); return true;
  },
  async riddler(x) {
    Scene.say(ln('riddler', 'say'), 'enemy', 3);
    const r = pickNR(RIDDLES), opts = [r.a].concat(r.w).sort(() => Math.random() - .5);
    const i = await sc(talk(x.N, r.q, opts.map(o => ({ label: o }))));
    if (opts[i] === r.a) { Scene.say(ln('riddler', 'right'), 'enemy', 2.5); await giveReward(false); await x.bye('', '', true); }
    else { Scene.say(ln('riddler', 'wrong'), 'enemy', 2.5); await x.bye(`Wrong! The answer was: ${r.a}.`, 'muted', true); }
  },
  async lost(x) {
    Scene.say(ln('lost', 'say'), 'enemy', 3);
    const i = await sc(talk(x.N, ln('lost', 'ask'), [{ label: 'Left' }, { label: 'Right' }, { label: "I'm not sure", cls: 'grey' }]));
    if (i === 2) return x.bye(ln('lost', 'unsure'), 'muted', true);
    if (Math.random() < .5) { Scene.say(ln('lost', 'right'), 'enemy', 2.5); await giveReward(false); await x.bye('', '', true); }
    else await x.bye(ln('lost', 'wrong'), 'muted', true);
  },
  async stare(x) {                                                                 // no choices, no reward: it looks at you and leaves
    Scene.say(ln('stare', 'say'), 'enemy', 2.4); log(ln('stare', 'act'), 'muted'); await wait(2400);
    return x.bye('', '', true);
  },
};

// ---------- places: encounters with nobody talking ----------
const PLACE_H = {
  crossroads: { w: 3, async f() {                                                  // three blind paths with different outcomes
    const outs = ['coins', 'fruit', 'quiet', 'fight', 'trap'].sort(() => Math.random() - .5).slice(0, 3);
    const i = await sc(talk('', pickNR(PLACE.crossroads.ask), PLACE.crossroads.paths.map(l => ({ label: l }))));
    const o = outs[i];
    if (o === 'coins') { await event('treasure'); return true; }
    if (o === 'fruit') { await event('berries'); return true; }
    if (o === 'trap') { await event('trap'); return true; }
    if (o === 'fight') { log(PLACE.crossroads.fight, 'warn'); return fight(makeEnemy(pick(stage(S.arc).pool), 'fight')); }
    log(pickNR(PLACE.crossroads.quiet), 'muted'); await wait(700); return true;
  } },
  bridge: { w: 3, async f() {                                                      // detour costs hunger, pushing through costs HP
    const v = pick(PLACE.bridge), p = stats(), hp = Math.max(1, Math.round(p.maxhp * .1));
    const i = await sc(talk('', v.ask, [{ label: 'Take the long way (-12 hunger)' }, { label: `Push through (-${hp} HP)`, off: S.hp <= hp + 1 }]));
    if (i === 0) { S.hunger = Math.max(0, S.hunger - 12); Scene.float('-12 hunger', '#ffb27f', 'hero'); log(v.detour, 'muted'); }
    else { S.hp = Math.max(1, S.hp - hp); Scene.hurt('hero', false); Scene.float('-' + hp, '#ff6b6b', 'hero'); GSFX('hurt'); log(v.push, 'warn'); }
    showStats(); await wait(700); return true;
  } },
  camp: { w: 2, async f() {
    const i = await sc(talk('', pickNR(PLACE.camp.ask), [{ label: 'Search it' }, { label: 'Leave it', cls: 'grey' }]));
    if (i !== 0) { log('You leave it alone.', 'muted'); await wait(600); return true; }
    const r = Math.random();
    if (r < .5) { await event('treasure'); return true; }
    if (r < .75) { log(pickNR(PLACE.camp.none), 'muted'); await wait(700); return true; }
    log(PLACE.camp.fight, 'warn'); return fight(makeEnemy(pick(stage(S.arc).pool), 'fight'));
  } },
  well: { w: 2, async f() {                                                        // a coin for nothing, a blessing or a curse
    const cost = Math.round(3 * (1 + .5 * S.arc));
    const i = await sc(talk('', pickNR(PLACE.well.ask), [{ label: `Throw in ${cost} coins`, off: S.coins < cost }, { label: 'Walk on', cls: 'grey' }]));
    if (i !== 0) { log('You leave the well alone.', 'muted'); await wait(600); return true; }
    spend(cost); GSFX('coin'); const r = Math.random();
    if (r < .5) log(pickNR(PLACE.well.nothing), 'muted');
    else if (r < .8) { const b = pick([['atk', 1.2, '+20% ATK'], ['def', 1.25, '+25% DEF']]); log(pickNR(PLACE.well.good)); buff(b[0], b[1], 3, `${b[2]} for the next 3 fights.`, 'Well'); }
    else { run.effects.push({ stat: 'def', mult: .85, fights: 2, src: 'Well' }); GSFX('hurt'); log(pickNR(PLACE.well.bad) + ' -15% DEF for the next 2 fights.', 'warn'); }
    showStats(); await wait(700); return true;
  } },
  weather: { w: 2, async f() {                                                     // no choice: a small effect on the next fights
    const w = pick(PLACE.weather); run.effects.push({ stat: w.stat, mult: w.mult, fights: w.fights, src: 'Weather' }); log(w.t, w.good ? 'good' : 'warn'); GSFX(w.good ? 'magic' : 'bump');
    showStats(); await wait(900); return true;
  } },
  altar: { w: 0, ok: () => false, async f() {      // the Mythic altar: planned by mythPlan (never a random place). Pay a price, choose 1 of 3 Mythic gifts. Walking away leaves it waiting further down the road
    const m = run.myth || (run.myth = { day: run.day, n: 0 });
    if (!CARDS_ALL.some(c => c.slot === 'mythic' && cardOk(c))) { log('The altar is silent.', 'muted'); await wait(600); m.due = false; m.end = true; return true; }
    const k = 1 + .5 * m.n, p = stats(), hp = Math.round(p.maxhp * .3 * k), co = Math.round(25 * (1 + .5 * S.arc) * k), hu = Math.round(30 * k);      // [placeholder] each Mythic you already hold makes the next price 50% higher
    const i = await sc(talk('', m.n ? 'The black altar hums again. It remembers what you took, and it wants more.' : 'A black altar hums in the quiet. It wants something from you, and it gives back something strange.', [
      { label: `Give blood (-${hp} HP)`, off: S.hp <= hp + 1 }, { label: `Give coins (-${co})`, off: S.coins < co }, { label: `Give your hunger (-${hu})`, off: S.hunger <= hu }, { label: 'Walk away', cls: 'grey' }]));
    if (i < 0 || i > 2) {
      if (run.plan[run.node] && run.plan[run.node].real === 'altar') run.plan[run.node].real = 'nothing';      // this node is spent; the altar moves on
      m.due = mythPlace(run.node + 1) || run.day < daysInArc();
      log(m.due ? 'You leave the altar alone. It will wait for you down the road.' : 'You leave the altar alone. It fades behind you.', 'muted'); await wait(600); return true;
    }
    if (i === 0) { S.hp = Math.max(1, S.hp - hp); Scene.hurt('hero', false); Scene.float('-' + hp, '#ff6b6b', 'hero'); GSFX('hurt'); }
    else if (i === 1) { spend(co); GSFX('coin'); Scene.float('-' + co, '#ffd23f', 'hero'); }
    else { S.hunger = Math.max(0, S.hunger - hu); Scene.float('-' + hu + ' hunger', '#ffb27f', 'hero'); }
    showStats(); await wait(400); await sc(chooseCard({ mythic: true })); m.n++; m.due = false; return true;
  } },
  footprints: { w: 2, ok: () => !!nextNode(), async f() {                          // a vague hint about the next node (it stays a '?')
    const n = nextNode(); log(pickNR(PLACE.footprints)); await wait(500); log(pickNR(HINTS[n.real === 'boss' && S.arc === 0 ? 'boss0' : n.real] || HINTS.nothing), 'muted'); await wait(900); return true;
  } },
};
async function place(force) {
  const bad = run.recent || [], ids = Object.keys(PLACE_H).filter(id => !bad.includes(id) && (!PLACE_H[id].ok || PLACE_H[id].ok()));
  const tot = ids.reduce((s, id) => s + PLACE_H[id].w, 0); let x = Math.random() * tot, id = ids[0];
  for (const k of ids) if ((x -= PLACE_H[k].w) < 0) { id = k; break; }
  if (force) id = force;
  noteSeen(id); Scene.setWalking(false); await wait(250);
  if (stats().trailblazer && !run.flags['pl_' + id]) { run.flags['pl_' + id] = 1; log('Trailblazer: a first visit pays off.', 'good'); await sc(giveReward(false, false)); }       // Trailblazer: a small reward the first time you enter each kind of place
  return (await PLACE_H[id].f()) !== false;
}

// ---------- the Mythic flow ----------
// run.myth = { day, n, due, rd, end }: `day` = the day of the guaranteed first Mythic (rolled in newRun), `n` = Mythics won this run, `due` = an altar still has to be placed or played,
// `rd` = the last day a chain roll was made, `end` = the chain failed. After each Mythic the next day starts with a roll of 50% / 25% / 12.5%... (halving per Mythic held); a failed roll ends the chain.
// Everything is saved in the run, so closing the app cannot reroll it. Mythics have no slot limit.
function mythPlan() {                           // called by planDay at the start of every day (also after Final Destination)
  const m = run.myth; if (!m || run.chal) return;
  if (!CARDS_ALL.some(c => c.slot === 'mythic' && cardOk(c))) { m.due = false; m.end = true; return; }
  if (m.n === 0) { if (run.day >= m.day) m.due = true; }                       // the guaranteed one: on its day (or the first day planned after it, if days were skipped)
  else if (!m.due && !m.end && m.rd !== run.day) { m.rd = run.day; if (Math.random() < Math.pow(.5, m.n)) m.due = true; else m.end = true; }
  if (m.due) mythPlace(0);
}
function mythPlace(from) {                      // turns one hidden '?' node (index >= from) into the altar: quiet nodes first, never a fight, the Valkyrie or the boss
  if (!run.plan.length || run.plan.some((n, i) => n.real === 'altar' && i >= from)) return false;
  const ids = run.plan.map((n, i) => i).filter(i => i >= from && run.plan[i].t === '?'), by = ks => ids.filter(i => ks.includes(run.plan[i].real));
  const npcN = run.plan.filter(n => n.real === 'npc').length;
  const pool = by(['nothing', 'place', 'loot', 'berries', 'trap']).length ? by(['nothing', 'place', 'loot', 'berries', 'trap']) : npcN > 1 && by(['npc']).length ? by(['npc']) : by(['npc', 'fight', 'pack', 'elite']);
  if (!pool.length) return false; run.plan[pick(pool)].real = 'altar'; return true;
}

// ---------- Step 3.10d: the Valkyrie story, part 1: meeting her ----------
// run.story = { id:'valkyrie', day, done } is rolled in newRun (Arc 1 only). On that day one node becomes her (valkPlan, called by planDay). She lies wounded; three plain buttons, each help costs something real.
// Result goes to run.flags.valk: 'helped' | 'ignored'. A feather teaser (callback 'valkTeaser') follows 1-2 days after help. The boss entrance and the ending come in 3.10d-2.
function valkPlan() {
  const st = run.story; if (!st || st.done || run.day !== st.day) return;
  const idx = run.plan.map((n, i) => i).filter(i => ['npc', 'place', 'nothing'].includes(run.plan[i].real));
  const any = run.plan.map((n, i) => i).filter(i => !['boss', 'fight', 'elite', 'pack'].includes(run.plan[i].real));
  const pool = idx.length ? idx : any; if (pool.length) run.plan[pick(pool)].real = 'valk';
}
async function valkMeet() {
  const st = run.story = run.story || { id: 'valkyrie', day: run.day, done: false }, p = stats();
  Scene.showEnemy({ fx: 'valkyrie1', npc: true, maxhp: 1, lie: true, name: 'Valkyrie' });
  log(ln('valk', 'meet'));
  await sc(Scene.approach()); Scene.setWalking(false); await wait(500);
  Scene.say(ln('valk', 'say'), 'enemy', 3.5);
  const fruit = S.bag.slice().sort((a, b) => FOODS[a.id].hunger - FOODS[b.id].hunger)[0], drain = Math.floor(S.hp * .15);      // the drain is 15% of CURRENT HP, so it can never kill you
  const opts = []; if (fruit) opts.push({ k: 'fruit', label: `Share a fruit (${FOODS[fruit.id].name})` });
  opts.push({ k: 'drain', label: drain < 1 ? 'Let her draw your strength (you are too weak)' : `Let her draw your strength (-${drain} HP)`, off: drain < 1 }, { k: 'walk', label: 'Walk on', cls: 'grey' });
  const i = await sc(talk('Valkyrie', ln('valk', 'ask'), opts)), k = i >= 0 ? opts[i].k : 'walk';
  if (k === 'walk') { run.flags.valk = 'ignored'; st.done = true; log(ln('valk', 'leave'), 'muted'); await wait(900); return true; }
  if (k === 'fruit') { takeFruit(fruit); log(`You share ${aOf(FOODS[fruit.id].name)} with her.`); }
  else { S.hp = Math.max(1, S.hp - drain); Scene.float('-' + drain, '#ff6b6b', 'hero'); GSFX('magic'); log(`Her hand finds yours. You feel your strength drain away. -${drain} HP.`, 'warn'); }
  showStats(); run.flags.valk = 'helped'; st.done = true;
  await wait(500); Scene.rise(); GSFX('magic'); await wait(500); Scene.say(ln('valk', 'thanks'), 'enemy', 3); await wait(2600);
  await sc(Scene.walkOut(true)); Scene.clearEnemy();                           // she runs off
  addCb('valkTeaser', null, 1, 2); const cb = run.cb[run.cb.length - 1]; cb.day = Math.min(cb.day, daysInArc());     // the teaser comes before the boss day ends
  save(); return true;
}

// ---------- Step 3.10d-2: the Boar King's intro cutscene ----------
// Called by fight() for the Arc 1 boss. Two versions: with the Valkyrie (you helped her: she bolts in, dust, he recognises her) and without (he does not know you).
// Camera: the boss starts far off to the right with raiders running about behind him, the camera runs up to a STANDOFF distance, black bars frame it, then it steps in to the fighting distance.
// A Skip button (#skipBtn, body.cut) jumps straight to the fight; when she has not arrived yet she then runs in the normal way (team[i].here stays false).
async function bossIntro(e, team) {
  const val = team.find(a => a.id === 'valkyrie'), STAND = 986;
  let skipped = false, release; const sp = new Promise(r => release = r), btn = $('skipBtn');
  btn.onclick = () => { skipped = true; release(); }; document.body.classList.add('cut'); Scene.setGround(.74);                            // all UI hides (CSS body.cut); the road moves down to centre the scene on the full screen
 
  const rid = run && run.id, rw = ms => new Promise((res, rej) => { let t = 0; const iv = setInterval(() => { if (!run || run.id !== rid) { clearInterval(iv); rej('abort'); return; } if (!paused && !frozen) t += 50; if (t >= ms) { clearInterval(iv); res(); } }, 50); });      // real-time wait (NOT scaled by the game speed: speech bubbles last real time); pausing still pauses it
  const W = async ms => { await Promise.race([rw(ms), sp]); if (skipped) throw 'skip'; };            // a wait that a Skip tap cuts short
  const P = async p => { await Promise.race([sc(p), sp]); if (skipped) throw 'skip'; };                // same for a Scene promise
  try {
    Scene.showEnemy({ fx: e.fx, sc: e.sc, boss: true, npc: true, maxhp: e.maxhp, name: e.name, far: 1750 });
    Scene.raiders(3, 'goblin'); Scene.bars(true);
    const ap = Scene.approach(STAND); await W(900); Scene.say(ln('boar', 'boast'), 'enemy', 3); await P(ap); Scene.setWalking(false); await W(1500);      // he is mid-boast, talking to nobody
    Scene.say(ln('boar', 'notice'), 'enemy', 2.6); await W(2800);                                      // he does not know who you are
    if (!val) {
      Scene.say(ln('boar', 'heroReply'), 'hero', 2.2); await W(2500);
      Scene.say(ln('boar', Math.random() < .4 ? 'mention' : 'generic'), 'enemy', 3.2); await W(3500);   // sometimes he brags about the winged woman, sometimes not
      Scene.say(ln('boar', 'call'), 'enemy', 2.2); await W(1800);
    } else {
      Scene.say(ln('boar', 'heroCut'), 'hero', 1.6); await W(1000);                                      // you start to speak... and are cut off
      val.here = true; await P(Scene.addAlly(val.slot, { fx: val.def.fx, sc: val.def.sc, off: val.def.off, hp: val.hp, max: val.max, arrive: true, bolt: true })); await W(1100);
      Scene.say(ln('boar', 'recognize'), 'enemy', 2.8); await W(3000);
      Scene.say(ln('boar', 'valk'), 'ally' + val.slot, 2.8); await W(3000);
      Scene.say(ln('boar', 'callTwo'), 'enemy', 2.2); await W(1800);
    }
    Scene.raidersLeave(); Scene.bars(false); await W(400); await P(Scene.approach()); Scene.setWalking(false);                    // step in to fighting distance
  } catch (x) { if (x !== 'skip') throw x; Scene.endIntro(true); }
  finally { document.body.classList.remove('cut'); Scene.setGround(T.GROUND_RUN); btn.onclick = null; Scene.endIntro(false); }
}

// ---------- Step 3.10d-3: the ending after the Boar King falls ----------
// Called by resolve() after an Arc 1 boss win. out.valk = 'friend' | 'knocked' when she fought beside you (fight() keeps her on screen for this), else run.flags.valk === 'ignored' = the feather,
// and if you never met her there is no ending. The one-word result is saved in the MAIN save (S.valk) so it survives the run reset. No reward, no choices; Skip jumps to the end.
function caption(t) { const c = $('capt'); if (!c) return; if (t) c.textContent = t; c.classList.toggle('on', !!t); }
async function bossEnding(out) {
  const res = out.valk || (run.flags && run.flags.valk === 'ignored' ? 'ignored' : null); if (!res) return;
  S.valk = res; save();
  let skipped = false, release; const sp = new Promise(r => release = r), btn = $('skipBtn');
  btn.onclick = () => { skipped = true; release(); }; document.body.classList.add('cut'); Scene.setGround(.74); Scene.setWalking(false);
  const rid = run && run.id, rw = ms => new Promise((rs, rj) => { let t = 0; const iv = setInterval(() => { if (!run || run.id !== rid) { clearInterval(iv); rj('abort'); return; } if (!paused && !frozen) t += 50; if (t >= ms) { clearInterval(iv); rs(); } }, 50); });   // real time, like bossIntro
  const W = async ms => { await Promise.race([rw(ms), sp]); if (skipped) throw 'skip'; };
  try {
    Scene.bars(true); await W(1500);                                                                 // the boss has fallen; let it settle
    if (res === 'ignored') {
      Scene.feather(280); await W(3600); caption(ln('valkEnd', 'feather')); await W(4200); caption('');       // you are alone: only a feather, nothing is said about her
      await W(600);
    } else {
      if (res === 'knocked') { Scene.allyUp(0); GSFX('magic'); await W(1100); }                       // she gets back up
      const say = async k => { Scene.say(ln('valkEnd', k), 'ally0', 3.4); await W(3800); };
      if (res === 'friend') { await say('friendA'); await say('friendB'); }
      else { await say('knockedA'); await say('knockedB'); await say('knockedC'); }
      Scene.removeAllies(); await W(1300);                                                            // she runs off
    }
    Scene.bars(false); await W(500);
  } catch (x) { if (x !== 'skip') throw x; }
  finally {
    caption(''); document.body.classList.remove('cut'); btn.onclick = null; Scene.setGround(T.GROUND_RUN); Scene.featherOff();
    for (const a of Object.values(Scene._allies())) if (a.down) Scene.allyUp(a.slot); Scene.removeAllies('now'); Scene.endIntro(false);
  }
}
