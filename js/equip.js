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
