// Effect strip: your buffs and debuffs (#effRow) and the enemy's statuses (#foeEff), polled every 250 ms.
// Classic script, loaded after js/adventure.js: shares its globals (S, T, run, $, Scene, ...). Everything here runs after the core file has loaded.
// ---- Effect row (Step 4d-8b): your buffs / debuffs under the hunger row, the enemy's statuses on the enemy; tap one to read it ----
function heroEffs() {
  const o = [];
  if (run) {                                    // buffs of the same kind merge into one icon (the total is the sum of the percentages); the tap list names every source
    const g = {}, pc = m => Math.round(Math.abs(m - 1) * 100);
    for (const x of run.effects || []) { const b = { atk: 'atk', def: 'def', maxhp: 'hp' }[x.stat]; if (!b) continue; const id = b + (x.mult >= 1 ? 'Up' : 'Down'), r = g[id] || (g[id] = { id, mult: 1, n: 0, list: [] });
      r.mult += x.mult - 1; r.n++; r.list.push(`${x.src || 'Event'}: ${x.mult >= 1 ? '+' : '-'}${pc(x.mult)}%, ${x.fights} ${x.fights === 1 ? 'fight' : 'fights'}`); }
    for (const r of Object.values(g)) o.push({ id: r.id, n: r.n > 1 ? r.n : 0, list: r.list, d: (r.mult >= 1 ? '+' : '-') + pc(r.mult) + '%' + (r.n > 1 ? ' total' : ', ' + r.list[0].split(', ')[1]) });
  }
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
const effHtml = l => l.map(x => { const f = EFFECTS[x.id], n = x.n || effN(x.d); return `<span class="eff" data-id="${x.id}" data-d="${x.d}" data-l="${(x.list || []).join('|')}" style="--c:${f.col}"><svg viewBox="0 0 20 20"><path d="${EFF_IC[f.ic]}" fill-rule="evenodd"/></svg>${f.b ? `<i class="${f.b}"></i>` : ''}${n ? `<u>${n}</u>` : ''}</span>`; }).join('');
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
  tip.innerHTML = `<b>${f.n}</b>${el.dataset.d ? ' <em>' + el.dataset.d + '</em>' : ''}<br>${kw(f.t)}` + (el.dataset.l ? '<br>' + el.dataset.l.split('|').map(s => '· ' + s).join('<br>') : ''); box.appendChild(tip);
  const cx = el.offsetLeft + el.offsetWidth / 2, left = Math.max(0, Math.min(cx - tip.offsetWidth / 2, box.clientWidth - tip.offsetWidth)); tip.style.left = left + 'px'; tip.style.setProperty('--ax', (cx - left) + 'px');
  SFX('click_001');
});
