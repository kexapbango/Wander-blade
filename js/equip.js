// My Equipment drawer on the Equip tab (#inv, #invHandle): layout, tap and drag.
// Classic script, loaded after js/adventure.js: shares its globals (S, T, run, $, Scene, ...). Everything here runs after the core file has loaded.
// ---------- Equip tab: the My Equipment panel is a drawer over the stats. Tap its title bar to flip it, or drag it up (stats hidden) or down (stats shown); it snaps and remembers (S.eqUp) ----------
let invRange = { up: 0, down: 0 };
function layoutInv() {
  const pg = $('p-equip'), inv = $('inv'); if (!pg.offsetHeight) return;
  const up = $('hero').offsetHeight, em = parseFloat(getComputedStyle(inv).fontSize) || 16, st = $('stats');
  invRange = { up, down: Math.max(up, Math.min(st.offsetTop + st.offsetHeight + 8, pg.clientHeight - 9 * em)) };
  inv.style.top = (S.eqUp ? invRange.up : invRange.down) + 'px'; inv.classList.toggle('isUp', !!S.eqUp);
}
(function () {
  const inv = $('inv'), hd = $('invHandle'); let d = null;
  hd.addEventListener('contextmenu', e => e.preventDefault());
  hd.addEventListener('pointerdown', e => {
    d = { y0: e.clientY, top0: inv.offsetTop, on: false };
    try { hd.setPointerCapture(e.pointerId); } catch (x) {}
  });
  hd.addEventListener('pointermove', e => {
    if (!d) return;
    if (!d.on) { if (Math.abs(e.clientY - d.y0) <= 6) return; d.on = true; inv.classList.add('drag'); }      // more than a tiny move = a drag, no hold needed
    e.preventDefault(); inv.style.top = Math.max(invRange.up, Math.min(invRange.down, d.top0 + e.clientY - d.y0)) + 'px';
  });
  const end = e => {
    if (!d) return; const was = d; d = null; inv.classList.remove('drag');
    if (!was.on) { S.eqUp = !S.eqUp; layoutInv(); SFX('click_001'); save(); return; }      // a tap flips the drawer
    const dy = e.clientY - was.y0; S.eqUp = Math.abs(dy) > 25 ? dy < 0 : S.eqUp;      // a clear drag goes that way, a short one stays
    layoutInv(); SFX('click_001'); save();
  };
  hd.addEventListener('pointerup', end); hd.addEventListener('pointercancel', () => { d = null; inv.classList.remove('drag'); layoutInv(); });
  document.querySelector('.tab[data-p="equip"]').addEventListener('click', () => requestAnimationFrame(layoutInv));
  window.addEventListener('resize', () => requestAnimationFrame(layoutInv));
})();

// ---------- gear on the Equip tab: the six slots around the hero, the equipment bag in the drawer, the item window (#gearOv). Rules and numbers are in js/gear.js ----------
function renderGear() {
  const h = hero(), eq = S.gear.eq[h.id] || {}, bag = S.gear.bag;
  document.querySelectorAll('#hero .slot[data-slot]').forEach(el => {
    const sl = el.dataset.slot, it = eq[sl];
    el.innerHTML = `<img src="assets/items/gear/${it ? GEAR[it.id].ic : GSLOT_IC[sl]}.svg?v=${VER}" alt=""${it ? '' : ' class="gh"'}>`;
    el.style.borderColor = it ? gearRar(it.r).color : '';
    el.onclick = () => openGear({ slot: sl });
  });
  const mine = bag.map((s, i) => i).filter(i => gearUse(h, bag[i].id));      // only what this hero can use
  $('grid').innerHTML = mine.map(i => { const s = bag[i];
    return `<div class="gc" data-i="${i}" style="border-color:${gearRar(s.r).color}"><img src="assets/items/gear/${GEAR[s.id].ic}.svg?v=${VER}" alt="">${s.n > 1 ? `<b>${s.n}</b>` : ''}</div>`; }).join('') + '<div></div>'.repeat(Math.max(0, T.EQUIP_SLOTS - bag.length));
  $('invHandle').textContent = 'My Equipment ' + bag.length + '/' + T.EQUIP_SLOTS;
}
let gSel = null, gNote = '';       // gSel = { slot } (a worn item) or { i } (a bag stack)
function openGear(sel) { gSel = sel; gNote = ''; drawGear(); $('gearOv').classList.add('on'); SFX('open_001'); }
function closeGear() { $('gearOv').classList.remove('on'); gSel = null; }
function drawGear() {
  const h = hero(); let it = null, n = 0, slot;
  if (gSel.slot) { it = (S.gear.eq[h.id] || {})[gSel.slot]; slot = gSel.slot; }
  else { const s = S.gear.bag[gSel.i]; if (!s) return closeGear(); it = { id: s.id, r: s.r }; n = s.n; slot = GEAR[s.id].slot; }
  const worn = !!gSel.slot, can = !run, merge = !worn && it && GMERGE[it.r] != null;
  $('gTitle').textContent = it ? GEAR[it.id].name : GSLOT_NAME[slot];
  $('gTitle').style.color = it ? gearRar(it.r).color : '';
  $('gInfo').innerHTML = it ? `<b style="color:${gearRar(it.r).color}">${gearRar(it.r).name}</b> · ${GSLOT_NAME[slot]}${GEAR[it.id].fam ? ' · ' + GEAR[it.id].fam : ''}<br>${gearLines(it.id, it.r).join('<br>')}` + (n ? `<br>You have ×${n}` : '') + (run ? '<br><small>' + GEAR_LOCK + '</small>' : '') : 'Nothing equipped. Tap an item in My Equipment to equip it.';
  $('gErr').textContent = gNote;
  $('gMain').style.display = it ? '' : 'none'; $('gMain').textContent = worn ? 'Unequip' : 'Equip'; $('gMain').disabled = !can || (!worn && !gearUse(h, it.id));
  $('gMerge').style.display = merge ? '' : 'none';
  if (merge) { $('gMerge').textContent = `Merge ${GMERGE[it.r]} → ${gearRar(it.r + 1).name}`; $('gMerge').disabled = !can || n < GMERGE[it.r]; }
}
function gearDone(msg) {          // an action's result: text = it did not work (stay open and say why), '' = done
  if (msg) { gNote = msg; drawGear(); SFX('back_001'); return; }
  closeGear(); renderGear(); showStats(); save(); SFX('click_001');
}
$('gMain').onclick = () => gearDone(gSel.slot ? gearUnequip(hero(), gSel.slot) : gearEquip(hero(), gSel.i));
$('gMerge').onclick = () => gearDone(gearMerge(gSel.i));
$('gClose').onclick = closeGear;
$('gearOv').onclick = e => { if (e.target === $('gearOv')) closeGear(); };
$('grid').onclick = e => { const c = e.target.closest('.gc'); if (c) openGear({ i: +c.dataset.i }); };
document.querySelector('.tab[data-p="equip"]').addEventListener('click', renderGear);
renderGear();
