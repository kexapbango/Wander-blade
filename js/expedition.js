// Gear expedition: send one hero out alone; after T.EXP_SEC he comes back with gear for the equipment bag (works while the app is closed: it runs on a timestamp).
// Classic script, loaded after js/bags.js: shares its globals (S, T, run, $, HEROES, GEAR, rollGear, gearAdd, ...). The window is #expOv, opened from the menu entry #mExp.
// S.exp = null | { hero: id, arc, end: ms timestamp, found: null | [{ id, r }] }. One trip at a time. found is rolled when he is first seen back, and what does not fit in the bag waits there.
if (S.exp === undefined) S.exp = null;
const expLeft = () => S.exp ? Math.max(0, S.exp.end - Date.now()) : 0;
const expBack = () => !!S.exp && expLeft() === 0;
const heroAway = (h = hero()) => !!S.exp && S.exp.hero === h.id && expLeft() > 0;      // an away hero cannot start a run or a Boss Challenge
function expFound() {              // the finds of a finished trip (rolled once)
  if (!S.exp.found) { S.exp.found = []; for (let i = 0; i < T.EXP_ROLLS; i++) if (Math.random() < T.EXP_P) S.exp.found.push(rollGear(S.exp.arc)); save(); }
  return S.exp.found;
}
function expSend(hid) {
  if (S.exp || (run && hid === S.hero)) return;      // one trip at a time; the hero on the road cannot leave
  S.exp = { hero: hid, arc: S.arc, end: Date.now() + T.EXP_SEC * 1000, found: null }; save();
}
function expCollect() {            // finds go into the equipment bag; what does not fit stays for later. Returns the note ('' = all taken)
  const f = expFound(); S.exp.found = f.filter(g => !gearAdd(g.id, g.r, 1)); const left = S.exp.found.length;
  if (!left) S.exp = null; save(); if (typeof renderGear === 'function') renderGear();
  return left ? left + ' gear is still waiting: your equipment bag is full.' : '';
}
const expName = g => GEAR[g.id].name + ' (' + gearRar(g.r).name + ')';
let expTimer = 0, expNote = '';
function drawExp() {
  const hs = HEROES.filter(h => !h.legacy), away = S.exp && HEROES.find(h => h.id === S.exp.hero);
  let info = '', btns = '', go = false;
  if (!S.exp) {
    info = `Send one hero out alone for ${Math.round(T.EXP_SEC / 60)} minutes. He comes back with gear, but cannot adventure while he is away.`;
    btns = hs.map(h => `<button class="cbtn yellow" data-h="${h.id}"${run && h.id === S.hero ? ' disabled' : ''}>Send ${h.name}${run && h.id === S.hero ? ' (on the road)' : ''}</button>`).join('');
  } else if (!expBack()) {
    const s = Math.ceil(expLeft() / 1000); info = `${away.name} is away. Back in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.`;
  } else {
    const f = expFound(); go = true;
    info = `${away.name} is back` + (f.length ? ' with:<br>' + f.map(expName).join('<br>') : ' with nothing this time.');
  }
  $('expInfo').innerHTML = info + (expNote ? `<br><b style="color:#c62828">${expNote}</b>` : ''); $('expBtns').innerHTML = btns; $('expGo').style.display = go ? '' : 'none';
  $('expBtns').querySelectorAll('button').forEach(b => b.onclick = () => { expSend(b.dataset.h); expNote = ''; SFX('click_001'); drawExp(); });
  $('expN').textContent = expBack() ? '!' : '';
}
function closeExp() { $('expOv').classList.remove('on'); clearInterval(expTimer); }
$('mExp').onclick = () => { menuClose(); expNote = ''; drawExp(); $('expOv').classList.add('on'); SFX('open_001'); clearInterval(expTimer); expTimer = setInterval(() => { if (S.exp && (expLeft() > 0 || $('expGo').style.display === 'none')) drawExp(); }, 1000); };      // redraw only while he is away (the countdown) and once when he gets back, so the buttons are not rebuilt under a tap
$('expGo').onclick = () => { expNote = expCollect(); SFX('click_001'); drawExp(); };
$('expClose').onclick = closeExp;
$('expOv').onclick = e => { if (e.target === $('expOv')) closeExp(); };
setInterval(() => { $('expN').textContent = expBack() ? '!' : ''; }, 5000); $('expN').textContent = expBack() ? '!' : '';
