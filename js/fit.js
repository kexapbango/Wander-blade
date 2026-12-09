// Debug weapon-fit screen (Debug menu -> "Weapon fit screen"): puts a weapon of the pack into a hero's hand and exports the numbers.
// Classic script, loaded after js/debug.js; reads js/weapons.js (data and resolver) and Rig.draw's weapon argument (js/rig.js). It builds its own overlay #fitOv.
// Numbers made here are kept in this browser (localStorage 'wanderblade_wfit') and take effect in the game at once; "Export" prints them as text to paste into js/weapons.js.
(() => {
  const FS = { hero: 'ranger3', fam: 'sword', d: 1, img: 0, anim: 'idle', real: false, wm: false, t: .3, play: false, scope: 'fam', orig: false, zoom: 1 };
  const LAYERS = ['fam', 'des', 'rig', 'rigdes'];
  const LNAME = { fam: 'Family default', des: 'This design', rig: 'This hero', rigdes: 'Hero + design' };
  const SL = [['gx', 'Grip X', 0, 1, .01], ['gy', 'Grip Y', 0, 1, .01], ['ang', 'Angle', -180, 180, 1], ['len', 'Size', 40, 800, 5], ['x', 'Nudge X', -200, 200, 1], ['y', 'Nudge Y', -200, 200, 1], ['dx', 'Hold shift (swap)', -100, 100, 1]];
  const ANIMS = ['idle', 'attack', 'slash', 'draw', 'thrust', 'cast', 'throw', 'walk'];
  let el, cv, ctx, raf = 0, last = 0;
  const realAnim = id => (HEROES.find(h => h.spr === id) || {}).atkAnim || 'attack';       // the attack the game plays for this rig (hero data; creatures use 'attack')
  const heroName = id => (HEROES.find(h => h.id === id) || {}).name || id;
  const scopeKey = (sc = FS.scope) => ({ fam: FS.fam, des: FS.fam + ':' + FS.d, rig: FS.hero + ':' + FS.fam, rigdes: FS.hero + ':' + FS.fam + ':' + FS.d })[sc];
  const has = sc => !!WFIT[sc][scopeKey(sc)];
  const fit = () => weaponFit(FS.hero, FS.fam, FS.d);
  const r2 = v => Math.round(v * 100) / 100;

  function build() {
    const st = document.createElement('style');
    st.textContent = `#fitOv{z-index:60} #fitBox{width:96%;max-height:96%;overflow-y:auto;background:#f9ebcb;border:.2em solid #2b1d14;border-radius:1em;padding:.6em;font-size:.8em;text-align:left;user-select:text;-webkit-user-select:text}
#fitBox h3{margin:0 0 .3em;font-size:1.2em} #fitCv{width:100%;display:block;border-radius:.6em;background:linear-gradient(#cfe8f5,#e8f2d8)}
.fchips{display:flex;flex-wrap:wrap;gap:.3em;margin:.25em 0;align-items:center} .fchips>span{font-size:.8em;opacity:.7;width:100%}
.fchip{font:inherit;color:#2b1d14;padding:.3em .6em;border:.15em solid #2b1d14;border-radius:.6em;background:#fff6dc;cursor:pointer} .fchip.on{background:#ffa62b} .fchip.dot::after{content:' \\2022';color:#d33}
.fdes{display:flex;flex-wrap:wrap;gap:.3em;margin:.25em 0} .fdes canvas{width:calc(25% - .3em);height:3.6em;border:.15em solid #2b1d14;border-radius:.5em;background:#fff6dc;cursor:pointer} .fdes canvas.on{background:#ffa62b} .fdes canvas.use{border-color:#d33}
.frow{display:flex;align-items:center;gap:.3em;margin:.15em 0} .frow label{width:5em;flex:none} .frow input[type=range]{flex:1;min-width:0} .frow b{width:3.3em;text-align:right;flex:none}
#fitSrc{font-size:.85em;margin:.2em 0} #fitOut{width:100%;height:9em;font:.75em monospace;user-select:text;-webkit-user-select:text} #fitBox select{font:inherit;padding:.2em}`;
    document.head.appendChild(st);
    el = document.createElement('div'); el.className = 'ov'; el.id = 'fitOv';
    el.innerHTML = `<div id="fitBox"><h3>Weapon fit</h3><canvas id="fitCv" width="540" height="400"></canvas>
<div class="fchips" id="fHero"></div><div class="fchips" id="fAnim"></div>
<div class="fchips" id="fFam"></div><div class="fdes" id="fDes"></div><div class="fchips" id="fUse"></div>
<div class="fchips" id="fScope"></div><div id="fitSrc"></div><div id="fSl"></div><div class="fchips" id="fAct"></div>
<div class="fchips" id="fTag"></div>
<div class="fchips"><button class="fchip" id="fExp">Export numbers</button><button class="fchip" id="fCopy">Copy</button><button class="fchip" id="fReset">Forget my numbers</button><button class="fchip" id="fClose">Close</button></div>
<textarea id="fitOut" readonly placeholder="Export prints the numbers here"></textarea></div>`;
    $('wrap').appendChild(el); cv = $('fitCv'); ctx = cv.getContext('2d');
    $('fSl').innerHTML = SL.map(([k, n, lo, hi, s]) => `<div class="frow"><label>${n}</label><button class="fchip" data-m="${k}" data-s="${-s}">-</button><input type="range" id="sl_${k}" min="${lo}" max="${hi}" step="${s}"><button class="fchip" data-m="${k}" data-s="${s}">+</button><b id="sv_${k}"></b></div>`).join('') +
      `<div class="frow"><label>Time</label><input type="range" id="sl_t" min="0" max="1" step=".01"><button class="fchip" id="fPlay">Play</button></div>`;
    SL.forEach(([k]) => $('sl_' + k).oninput = e => edit(k, +e.target.value));
    $('fSl').onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; const k = b.dataset.m, d = SL.find(s => s[0] === k); edit(k, Math.min(d[3], Math.max(d[2], r2(fit()[k] + +b.dataset.s)))); };
    $('sl_t').oninput = e => { FS.t = +e.target.value; FS.play = false; $('fPlay').textContent = 'Play'; };
    $('fPlay').onclick = () => { FS.play = !FS.play; $('fPlay').textContent = FS.play ? 'Stop' : 'Play'; };
    $('fClose').onclick = closeFit;
    $('fExp').onclick = () => { $('fitOut').value = exportText(); $('fitOut').scrollIntoView({ block: 'nearest' }); };
    $('fCopy').onclick = () => { const t = $('fitOut'); if (!t.value) t.value = exportText(); t.select(); try { navigator.clipboard.writeText(t.value).catch(() => document.execCommand('copy')); } catch (e) { try { document.execCommand('copy'); } catch (e2) {} } };
    $('fReset').onclick = async () => { if (await ask('Forget your numbers?', 'Deletes the fit numbers, chosen designs and tags saved in this browser, and reloads.', 'Forget')) { wLocalClear(); location.reload(); } };
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, v = b.dataset.v;
      if (a === 'hero') { FS.hero = v; if (FS.real) FS.anim = realAnim(v); } else if (a === 'anim') { FS.anim = v; FS.real = FS.wm = false; } else if (a === 'real') { FS.real = true; FS.wm = false; FS.anim = realAnim(FS.hero); } else if (a === 'wm') { FS.wm = true; FS.real = false; FS.anim = WMOTION[FS.fam]; } else if (a === 'fam') { FS.fam = v; FS.d = WDESIGN[v]; FS.img = 0; if (FS.wm) { if (WMOTION[v]) FS.anim = WMOTION[v]; else FS.wm = false; } }
      else if (a === 'img') FS.img = +v; else if (a === 'scope') FS.scope = v; else if (a === 'zoom') FS.zoom = +v;
      else if (a === 'orig') FS.orig = !FS.orig;
      else if (a === 'flip') edit('flip', fit().flip ? 0 : 1); else if (a === 'top') edit('top', fit().top ? 0 : 1); else if (a === 'hand') { edit('hand', fit().hand ? 0 : 1); renderAll(); }
      else if (a === 'use') { WDESIGN[FS.fam] = FS.d; wSave(); }
      else if (a === 'clear') { delete WFIT[FS.scope][scopeKey()]; wSave(); }
      renderAll();
    });
    $('fDes').onclick = e => { const c = e.target.closest('canvas'); if (c) { FS.d = +c.dataset.d; renderAll(); } };
    $('fTag').onchange = e => { WRIG[FS.hero].tag = e.target.value; wSave(); renderAll(); };
  }

  function edit(field, v) {
    const k = scopeKey(), e = WFIT[FS.scope][k] || (WFIT[FS.scope][k] = {});
    e[field] = r2(v); wSave(); syncSliders(); renderSrc(); chipsScope();
  }
  const chip = (a, v, label, on, extra = '') => `<button class="fchip ${on ? 'on' : ''} ${extra}" data-a="${a}" data-v="${v}">${label}</button>`;
  function chipsScope() {
    $('fScope').innerHTML = '<span>Save changes as</span>' + LAYERS.map(l => chip('scope', l, LNAME[l], FS.scope === l, has(l) ? 'dot' : '')).join('');
  }
  function renderSrc() {
    const win = ['rigdes', 'rig', 'des', 'fam'].find(has);
    const sp = weaponSpec(FS.hero, FS.fam, FS.d, FS.img);
    $('fitSrc').textContent = (sp && sp.swap ? 'Plain swap: the picture replaces the rig\'s own weapon part, the numbers below do not apply (tap Hand fit to use them). ' : 'Hung on the hand: the numbers below apply. ') +
      'In use here: ' + (win ? LNAME[win] + ' exception' : 'the family default') + (win && LAYERS.indexOf(win) > LAYERS.indexOf(FS.scope) ? ' (it overrides the scope you are editing)' : '');
  }
  function syncSliders() {
    const f = fit();
    for (const [k] of SL) { $('sl_' + k).value = f[k]; $('sv_' + k).textContent = r2(f[k]); }
    const fl = el.querySelector('[data-a="flip"]'); if (fl) fl.classList.toggle('on', !!f.flip);
  }
  function drawThumbs() {
    const p = WPACK[FS.fam], sh = weaponSheet(FS.fam);
    $('fDes').innerHTML = Array.from({ length: p.rows }, (_, i) => `<canvas width="120" height="80" data-d="${i + 1}" class="${FS.d === i + 1 ? 'on' : ''} ${WDESIGN[FS.fam] === i + 1 ? 'use' : ''}"></canvas>`).join('');
    const paint = () => $('fDes').querySelectorAll('canvas').forEach(c => { const d = +c.dataset.d, cell = weaponCell(FS.fam, d, FS.img), g = c.getContext('2d'), k = Math.min(112 / cell.sw, 72 / cell.sh);
      g.clearRect(0, 0, 120, 80); g.drawImage(cell.img, cell.sx, cell.sy, cell.sw, cell.sh, (120 - cell.sw * k) / 2, (80 - cell.sh * k) / 2, cell.sw * k, cell.sh * k); });
    if (sh.complete) paint(); else sh.addEventListener('load', paint, { once: true });
  }
  function renderAll() {
    $('fHero').innerHTML = '<span>Hero</span>' + Object.keys(WRIG).map(h => chip('hero', h, heroName(h), FS.hero === h)).join('') + chip('orig', 1, 'Original part', FS.orig, '') + [1, 1.6].map(z => chip('zoom', z, 'Zoom ' + z, FS.zoom === z)).join('');
    const ra = realAnim(FS.hero), wm = WMOTION[FS.fam];
    $('fAnim').innerHTML = '<span>Pose</span>' + (Rig.has(FS.hero, ra) ? chip('real', 1, 'In-game attack (' + ra + ')', FS.real) : '') + (wm && Rig.has(FS.hero, wm) ? chip('wm', 1, 'Weapon motion (' + wm + ')', FS.wm) : '') + ANIMS.filter(a => Rig.has(FS.hero, a)).map(a => chip('anim', a, a, FS.anim === a && !FS.real && !FS.wm)).join('');
    $('fFam').innerHTML = '<span>Weapon family (the game uses the red-framed design)</span>' + WFAMS.map(f => chip('fam', f, WPACK[f].name, FS.fam === f)).join('');
    $('fUse').innerHTML = chip('use', 1, WDESIGN[FS.fam] === FS.d ? 'Design ' + FS.d + ' is used in the game' : 'Use design ' + FS.d + ' in the game', WDESIGN[FS.fam] === FS.d) +
      Array.from({ length: WPACK[FS.fam].cols }, (_, i) => chip('img', i, 'Look ' + (i + 1) + ' (' + ['Common', 'Rare', 'Epic', 'Legendary'][i] + ')', FS.img === i)).join('');
    $('fAct').innerHTML = chip('flip', 1, 'Flip', !!fit().flip) + chip('top', 1, 'In front', !!fit().top) + chip('hand', 1, 'Hand fit (exception)', !!fit().hand) + chip('clear', 1, 'Clear this exception', false);
    $('fTag').innerHTML = `<span>What ${heroName(FS.hero)}'s own weapon part really is (rig part "${WRIG[FS.hero].part}")</span><select>${WFAMS.map(f => `<option value="${f}" ${WRIG[FS.hero].tag === f ? 'selected' : ''}>${WPACK[f].name}</option>`).join('')}</select>`;
    drawThumbs(); chipsScope(); renderSrc(); syncSliders();
  }
  function exportText() {
    const j = JSON.stringify, lay = l => '{' + Object.keys(WFIT[l]).map(k => `\n  ${j(k)}: ${j(WFIT[l][k])}`).join(',') + (Object.keys(WFIT[l]).length ? '\n' : '') + '}';
    return 'const WFIT = {\n fam: ' + lay('fam') + ',\n des: ' + lay('des') + ',\n rig: ' + lay('rig') + ',\n rigdes: ' + lay('rigdes') + '\n};\n' +
      'const WDESIGN = ' + j(WDESIGN) + ';\n' + 'WRIG tags: ' + j(Object.fromEntries(Object.keys(WRIG).map(k => [k, WRIG[k].tag])));
  }
  function frame(ts) {
    if (!el.classList.contains('on')) { raf = 0; return; }
    const dt = Math.min(.1, (ts - last) / 1000); last = ts;
    const dur = Rig.dur(FS.hero, FS.anim); if (FS.play) { FS.t = (FS.t + dt / dur) % 1; $('sl_t').value = FS.t; }
    ctx.clearRect(0, 0, cv.width, cv.height);
    const feet = cv.height - 44; ctx.fillStyle = '#7a5a3a'; ctx.fillRect(0, feet, cv.width, 44);
    const wp = FS.orig ? null : weaponSpec(FS.hero, FS.fam, FS.d, FS.img, { always: true, mark: true });
    Rig.draw(ctx, FS.hero, FS.anim, FS.t * dur, true, cv.width * .36, feet, false, FS.zoom, 0, null, wp);
    raf = requestAnimationFrame(frame);
  }
  window.openFit = function openFit() {
    if (!el) build();
    el.classList.add('on'); renderAll(); last = performance.now(); if (!raf) raf = requestAnimationFrame(frame);
  };
  function closeFit() { el.classList.remove('on'); }
})();
