// Debug menu: 5 quick taps on the top bar.
// Classic script, loaded after js/adventure.js: shares its globals (S, T, run, $, Scene, ...). Everything here runs after the core file has loaded.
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
  ['+10000 coins', false, () => { S.coins += 10000; }],
  ['Empty coins', false, () => { S.coins = 0; }],
  ['Give gear (3 of each, Common)', false, () => { for (const id in GEAR) gearAdd(id, 0, 3); renderGear(); }],
  ['Give gear (1 of each, Rare)', false, () => { for (const id in GEAR) gearAdd(id, 1, 1); renderGear(); }],
  ['Gear into the loot bag (1 of each)', false, () => { for (const id in GEAR) addLoot(gearLootId(id, 0), 1); }],
  ['Gear drop (into the loot bag)', false, () => { log(findGear(1) || 'No gear (Boss Challenge).', 'good'); }],
  ['Expedition: finish now', false, () => { if (S.exp) S.exp.end = Date.now() - 1; }],
  ['Clear all gear', false, () => { S.gear = { bag: [], eq: {} }; S.loot = S.loot.filter(s => !(LOOT[s.id] && LOOT[s.id].kind === 'gear')); renderLoot(); renderGear(); }],
  ['+50 scrap', false, () => { S.junk += 50; }],
  ['Reveal all cards', false, () => { CARDS_ALL.forEach(c => { S.book[c.id] = 1; }); }],
  ['Clear card book', false, () => { S.book = {}; }],
  ['Give loot (1 of each)', false, () => { Object.keys(LOOT).forEach(k => addLoot(k, 1)); }],
  ['Give 10 junk', false, () => { addLoot('rust_nail', 10); }],
  ['Ally joins next fight', true, () => { DBG.ally = 'valkyrie'; log('[debug] The Valkyrie will join your next fight.', 'muted'); }],
  ['Valkyrie flag: cycle', true, () => { const o = [undefined, 'helped', 'ignored'], v = o[(o.indexOf(run.flags.valk) + 1) % 3]; if (v) run.flags.valk = v; else delete run.flags.valk; log('[debug] run.flags.valk = ' + (v || 'unset'), 'muted'); }],
  ['Next encounter: pack fight', true, () => { if (run && run.plan[run.node]) { run.plan[run.node].real = 'pack'; log('[debug] The next encounter is a pack fight.', 'muted'); } }],
  ['Altar on the next node', true, () => { if (run && run.myth) { run.myth.due = true; run.myth.end = false; if (run.plan.some(n => n.real === 'altar')) run.plan.forEach(n => { if (n.real === 'altar') n.real = 'nothing'; }); mythPlace(run.node); log('[debug] The altar waits on a later node.', 'muted'); } }],
  ['Win this fight', true, () => { DBG.win = true; }],
  ['Grant all arc skills', false, () => { S.asks.own = Object.keys(ARCSK); if (!S.asks.eq) S.asks.eq = 'ward'; save(); renderArcSkills(); log('[debug] All arc skills granted (Verdant Ward equipped).', 'muted'); }],
  ['Reset arc skills', false, () => { S.asks = { own: [], eq: null, v: {} }; save(); renderArcSkills(); log('[debug] Arc skills reset.', 'muted'); }],
  ['Speed x1.25 (3 fights)', true, () => { run.effects.push({ stat: 'spd', mult: 1.25, fights: 3, src: 'Debug' }); showStats(); log('[debug] Speed x1.25.', 'muted'); }],
  ['Stun me (next round)', true, () => { DBG.cc = 'stun'; }],
  ['Freeze me (next round)', true, () => { DBG.cc = 'frozen'; }],
  ['Suppress me (next round)', true, () => { DBG.cc = 'suppress'; }],
  ['Jump to boss', true, () => { run.day = daysInArc(); planDay(); run.node = T.NODES_PER_DAY - 1; log('[debug] Jumped to the boss.', 'muted'); }],
  ['Rest 1 hour', true, () => { const h0 = S.hunger, ev = restFor(3600, T.OFFLINE_EVENT_SEC); log(`[debug] Rested 1h: +${Math.round(S.hunger - h0)} hunger, ${ev.length} events.`, 'muted'); }],
  ['Next arc', false, () => { run = S.run = null; S.arc++; Scene.clearEnemy(); setBusy(false); paused = false; frozen = false; syncPause(); setMode('idle'); }],
  ['Previous arc', false, () => { run = S.run = null; S.arc = Math.max(0, S.arc - 1); Scene.clearEnemy(); setBusy(false); paused = false; frozen = false; syncPause(); setMode('idle'); }],
  ['Weapon fit screen', false, () => { openFit(); return 'stay'; }],
  ['Reset save', false, async () => { if (await ask('Reset save?', 'Deletes all progress (coins, scrap, arcs, current run).', 'Reset')) { resetting = true; localStorage.removeItem(SAVE_KEY); location.reload(); } }, 'danger'],
];
function openDebug() {
  dbgWasPaused = paused; paused = true; syncPause();
  $('dbgBtns').innerHTML = DEBUG.map(([l, needRun, , cls], i) => `<button data-i="${i}" class="${cls || ''}" ${needRun && !run ? 'disabled' : ''}>${l}</button>`).join('');
  $('dbgCards').classList.remove('on'); $('dbgOv').classList.add('on');
  $('dbgBtns').querySelectorAll('button').forEach(b => b.onclick = async () => {
    const [, , fn] = DEBUG[+b.dataset.i];
    if (!b.textContent.endsWith('…')) closeDebug();
    const r = await fn(); if (r !== 'stay' && !resetting) { showStats(); drawTrack(); save(); }
  });
}
function closeDebug() { $('dbgOv').classList.remove('on'); paused = dbgWasPaused; syncPause(); }
function showDebugCards() {                      // every card (80), forced into the run: ignores slots. * = effect not built yet
  const box = $('dbgCards');
  const TO = { skill: 0, unique: 1, stat: 2 }, list = CARDS_ALL.filter(c => !c.instant).sort((a, b) => RANK[a.r] - RANK[b.r] || (TO[a.type] ?? 3) - (TO[b.type] ?? 3) || a.n.localeCompare(b.n));
  box.innerHTML = list.map((c, i) => (i && list[i - 1].r === c.r ? '' : `<div class="dh" style="color:${RARITY[c.r].color}">${RARITY[c.r].name}</div>`) +
    `<button data-id="${c.id}" style="--rc:${RARITY[c.r].color}">${c.live ? '' : '* '}${c.n} <b>${owned(c.id) ? ROMAN[owned(c.id)] : ''}</b><em>${TYPE_NAME[c.slot === 'mythic' ? 'mythic' : c.type]}</em><i class="dmin" style="float:right;margin-left:6px;padding:0 7px;border:1px solid #888;border-radius:6px">-</i></button>`).join('');
  box.classList.add('on');
  const mark = b => { const c = CARD_BY_ID[b.dataset.id], n = owned(c.id); b.querySelector('b').textContent = n ? ROMAN[n] : ''; b.style.opacity = n >= c.max ? .4 : ''; };      // a card at its top level is dimmed
  const after = () => { showStats(); drawTrack(); save(); updateCardsBtn(); };
  box.querySelectorAll('button').forEach(b => { mark(b); b.onclick = e => {
    const c = CARD_BY_ID[b.dataset.id];
    if (e.target.classList.contains('dmin')) {      // the - button: one level off; at level 0 the card leaves the run
      if (!owned(c.id)) return;
      if (owned(c.id) > 1) run.cards[c.id]--; else delete run.cards[c.id];
      mark(b); log('[debug] Removed ' + c.n + (owned(c.id) ? ' (one level).' : '.'), 'muted'); after(); return;
    }
    if (owned(c.id) >= c.max) return;
    run.cards[c.id] = owned(c.id) + 1; mark(b);
    log('[debug] Learned ' + c.n + '.', 'muted'); after();
  }; });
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
