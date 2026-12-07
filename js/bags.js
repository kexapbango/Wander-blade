// Fruit bag and loot bag: S.bag / S.loot, adding and finding items, the bag windows (#bagOv, #lootOv).
// Classic script, loaded after js/adventure.js: shares its globals (S, T, run, $, Scene, ...). Everything here runs after the core file has loaded.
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
function findLoot(keepP) {                   // one junk item, plus a keepsake with chance keepP, into the loot bag; returns the log text
  const jk = Object.keys(LOOT).filter(k => LOOT[k].kind === 'junk'), kp = Object.keys(LOOT).filter(k => LOOT[k].kind === 'keep');
  let r = Math.random() * jk.reduce((s, k) => s + LOOT[k].w, 0), id = jk[jk.length - 1];
  for (const k of jk) { r -= LOOT[k].w; if (r < 0) { id = k; break; } }
  const ids = [id]; if (kp.length && Math.random() < keepP) ids.push(pick(kp));
  const got = []; let full = 0;
  ids.forEach(k => { if (addLoot(k, 1)) got.push(LOOT[k].name); else full++; });
  if (got.length) Scene.float('+' + got.length + ' loot', '#c9a36b', 'hero');
  return ((got.length ? 'You found ' + got.join(' and ') + '.' : '') + (full ? ' Your loot bag is full.' : '')).trim();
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
  $('lootSell').disabled = $('lootScrap').disabled = !f; $('lootDrop').disabled = !f || f.kind === 'gear';      // gear is never thrown away
  $('lootSell').textContent = f ? `Sell +${f.coins * n || 0}` : 'Sell';
  $('lootScrap').textContent = f ? `Scrap +${f.scrap * n || 0}` : 'Scrap';
  $('lootAll').textContent = lootAll ? 'Whole stack' : 'One at a time';
  $('lootN').textContent = S.loot.reduce((x, s) => x + s.n, 0);
}
function lootAct(kind) {                     // 'sell' | 'scrap' | 'drop' on the selected stack (one item or the whole stack)
  const s = S.loot[lootSel]; if (!s) return; const f = LOOT[s.id], n = lootAll ? s.n : 1; if (f.kind === 'gear') return;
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
  if (run) { const p = stats(); if (p.glutton) { heal((p.maxhp - S.hp) * .05 * p.glutton, p); run.effects.push({ stat: 'atk', mult: 1 + .15 * p.glutton, fights: 2, src: 'Glutton' }); log('Glutton: heals ' + 5 * p.glutton + '% of your lost HP and +' + 15 * p.glutton + '% ATK for 2 fights.', 'good'); } }       // Glutton
  showStats(); renderBag(); save();
}
$('bagOv').onclick = e => { if (e.target === $('bagOv')) $('bagOv').classList.remove('on'); };   // just a window: the run is not paused, but CONTINUE is covered
$('bagClose').onclick = () => { $('bagOv').classList.remove('on'); SFX('close_001'); };
$('bagEat').onclick = eatSel;
renderBag(); renderLoot();
