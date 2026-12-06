// Menu button, Stats window, Changelog, Settings, Glossary windows.
// Classic script, loaded after js/adventure.js: shares its globals (S, T, run, $, Scene, ...). Everything here runs after the core file has loaded.
// Glossary (Step 4d-4b)
function openGlossary() { $('gloList').innerHTML = GLOSSARY.map(([t, c, d]) => `<div class="gterm"><b class="${c}">${t}</b>: ${d}</div>`).join(''); $('gloOv').classList.add('on'); SFX('open_001'); }
document.querySelectorAll('.gloBtn').forEach(b => b.onclick = openGlossary); $('gloClose').onclick = () => { $('gloOv').classList.remove('on'); SFX('click_001'); };

// Menu + full stat view (Step 4d-8a)
const DT_NAME = { phys: 'Physical', mag: 'Magical', hyb: 'Hybrid' };
function abilLines(e) {
  const a = e.abil || {}, l = [], pc = x => Math.round(x * 100) + '%';
  if (a.heavy) l.push(`<b>Heavy blow</b>: every ${a.heavy.every}th round its first hit does ${a.heavy.mul}x damage.`);
  if (a.enrage) l.push(`<b>Enrage</b>: below ${pc(a.enrage.at)} HP its ATK rises by ${pc(a.enrage.atk)}.`);
  if (a.minions) l.push(`<b>Backup</b>: calls helpers at ${a.minions.at.map(x => pc(x)).join(' and ')} HP.`);
  if (e.pack) l.push('<b>Pack</b>: fights with helpers at its side.');
  return l;
}
function statViews() {       // [{tab, title, sub(), html(), extra}] for you, each ally and the enemy
  const v = [], p = stats(), h = hero(), r = run;
  v.push({ tab: 'You', title: h.name, sub: () => `HP ${Math.max(0, Math.ceil(S.hp == null ? p.maxhp : S.hp))}/${p.maxhp}${r ? ' · Level ' + r.lv : ''} · Threat ${r1(p.threat)}`, html: () => statSheet(fightStatsNow(), h, true), extra: [] });
  const al = curFoe ? curTeam : (r && r.comp && r.comp.hp > 0 ? [{ comp: true, def: ALLIES.meadow, hp: r.comp.hp, max: r.comp.max, atk: 0, df: viewStats(p).def, mdf: viewStats(p).mdef, v: r.comp.v }] : []);
  for (const a of al) {
    const vr = a.comp && ARCSK.meadow.vars[a.v || 0], vn = vr ? (typeof vr === 'string' ? vr : vr.n || vr.name || '') : '';
    v.push({ tab: a.def.name, title: a.def.name + (vn ? ' · ' + vn : ''), sub: () => `HP ${Math.max(0, Math.ceil(a.hp))}/${a.max}${a.down ? ' · down' : ''} · Threat ${r1(a.def.threat)}`,
      html: () => statSheet({ maxhp: a.max, atk: a.atk, mp: 0, def: a.df, mdef: a.mdf, spd: a.spd || 100 }, null, true), extra: a.comp ? ['<b>Companion</b>: no attack of his own; he takes hits for you.'] : [] });
  }
  if (curFoe) { const e = curFoe;
    v.push({ tab: e.name, title: e.name, sub: () => `HP ${Math.max(0, Math.ceil(e.hp))}/${e.maxhp} · ${DT_NAME[e.dtype] || 'Physical'} damage`,
      html: () => statSheet({ maxhp: e.maxhp, atk: e.dtype === 'mag' ? 0 : e.atk, mp: e.dtype === 'phys' || !e.dtype ? 0 : e.atk, def: e.def, mdef: e.mdef == null ? e.def : e.mdef, combo: e.combo || 0, spd: e.spd || 100 }, null, true), extra: abilLines(e) }); }
  return v;
}
let stView = 0;
function renderStatView(keep) {
  const vs = statViews(); stView = Math.min(stView, vs.length - 1); const v = vs[stView];
  $('stTabs').innerHTML = vs.map((x, i) => `<button class="stab${i === stView ? ' on' : ''}" data-i="${i}">${x.tab}</button>`).join('');
  $('stTitle').textContent = v.title; $('stSub').textContent = v.sub();
  if (!keep) { $('stBody').innerHTML = v.html(); $('stAbil').innerHTML = v.extra.map(x => `<p>${kw(x)}</p>`).join(''); }
  $('stTabs').querySelectorAll('.stab').forEach(b => b.onclick = () => { stView = +b.dataset.i; renderStatView(); });
}
function openStats(i) { stView = i || 0; renderStatView(); $('statOv').classList.add('on'); SFX('open_001'); }
$('stClose').onclick = () => { $('statOv').classList.remove('on'); SFX('close_001'); };
setInterval(() => { if ($('statOv').classList.contains('on')) { const open = document.querySelector('#stBody .stip'); renderStatView(!!open); } }, 500);
$('cv').addEventListener('click', e => {         // tap the enemy (right) or yourself / an ally (left) for the full stat view
  if (!run || document.body.classList.contains('cut') || (mode !== 'run' && !curFoe)) return; const r = $('cv').getBoundingClientRect(), x = (e.clientX - r.left) / r.width, vs = statViews();
  if (x > .5) { if (curFoe) openStats(vs.length - 1); } else openStats(x < .2 && vs.length > (curFoe ? 2 : 1) ? 1 : 0);
});
const menuClose = () => $('menuDd').classList.remove('on');
$('menuBtn').onclick = e => { e.stopPropagation(); $('mChal').classList.toggle('off', S.arc < 1 || !!run); $('menuDd').classList.toggle('on'); SFX('click_001'); };
document.addEventListener('click', e => { if (!e.target.closest('#menuDd, #menuBtn')) menuClose(); });
$('mBag').onclick = () => { menuClose(); bagSel = -1; renderBag(); $('bagOv').classList.add('on'); SFX('open_001'); };      // just a window: the run is not paused, but CONTINUE is covered
$('mGlo').onclick = () => { menuClose(); openGlossary(); };
$('mLog').onclick = () => { menuClose(); $('logList').innerHTML = CHANGELOG.map(r => `<div class="clog"><b>${r.v}</b><ul>${r.lines.map(l => `<li>${l}</li>`).join('')}</ul></div>`).join('');
  $('logList').querySelectorAll('.clog').forEach(d => d.onclick = () => { const was = d.classList.contains('open'); $('logList').querySelectorAll('.clog').forEach(x => x.classList.remove('open')); if (!was) d.classList.add('open'); SFX('click_001'); }); $('logOv').classList.add('on'); SFX('open_001'); };
$('logClose').onclick = () => { $('logOv').classList.remove('on'); SFX('click_001'); };
$('mSet').onclick = () => { menuClose(); $('setOv').classList.add('on'); SFX('open_001'); };
$('mStat').onclick = () => { menuClose(); openStats(0); };
$('setClose').onclick = () => { $('setOv').classList.remove('on'); SFX('close_001'); };

