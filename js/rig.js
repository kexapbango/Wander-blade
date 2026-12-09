// Live Spriter (.scml) rig player. Data: js/rigs_heroes.js + js/rigs_creatures.js (made by tools/pack_rigs.py), parts: assets/heroes|creatures/<id>/.
// Rig.draw(ctx, id, anim, t, loop, x, feet, turn, u, flash, ov, wp) draws the pose at time t (seconds) with its feet origin at (x, feet).
//   u = pixels per design unit, turn = face the other way than the rig's normal facing, flash = 0..1 white-ish hit flash.
// Anim names: idle, blink, walk, run, attack, throw, hurt, die, taunt, jump (a rig may lack some; run falls back to walk, then idle).
// wp = optional weapon (last argument): { name: the weapon part it replaces, at: the part it hangs on (default: name; a hand is better, its origin is the hand's corner), hide: [part names to skip], img, sx, sy, sw, sh (the picture cell), gx, gy, ang, len, flip, x, y (the fit, see js/weapons.js),
//   swap: 1 draws the weapon picture in the part's own box with the part's own place, pivot and alpha (the sheet cell must have the part's size; no fit numbers used),
//   dx (swap only): moves the picture along the weapon (design units) so the hand holds the grip's middle, ext (swap only): cell width / box width (a wider cell reaches past the part's tip side),
//   slash, slashAt: scale the rig's SlashFX part by `slash` about the rig point `slashAt` (the slash follows the weapon's length); name: null = an off-hand item that replaces no part (the shield),
//   top: 1 draws the weapon in front of every part (else in the weapon part's own place in the rig's order), always: draw even where the rig's own part is hidden, mark: draw the grip cross }. It is drawn in place of the part called `name`, with that part's position and angle.
// ov = optional pose overrides on top of the animation: { 'Left Arm': { ang, x, y }, ... }. The key is the name of a PART (as in the .scml);
//   the offset is added to the BONE that part hangs on, so the arm swings together with its hand. ang = degrees (counter-clockwise), x/y in Spriter units.
const RIGS = {};
const Rig = (() => {
  const IMGS = {};
  const T = 0, SP = 1, CV = 2, X = 3, Y = 4, AN = 5, SX = 6, SY = 7, AL = 8, PT = 9, PX = 10, PY = 11;   // key array fields
  const imgs = id => IMGS[id] || (IMGS[id] = RIGS[id].parts.map(p => Object.assign(new Image(), { onerror() { console.warn('Rig ' + id + ': missing part ' + RIGS[id].dir + p.f); }, src: RIGS[id].dir + p.f + '?v=' + VER })));
  const ready = id => imgs(id).every(i => i.complete);             // finished loading (ok OR failed); failed parts are skipped in paint
  const ok = i => i.complete && i.naturalWidth;
  const get = (id, an) => { const a = RIGS[id].anims; return a[an] || (an === 'run' && a.walk) || a.idle; };

  // local transform c (x,y,ang,sx,sy,a) inside parent p -> world
  function unmap(c, p) {
    if (!p) return c;
    if (p.sx * p.sy < 0) c.ang = -c.ang;
    c.ang += p.ang;
    const px = c.x * p.sx, py = c.y * p.sy, r = p.ang * Math.PI / 180, s = Math.sin(r), co = Math.cos(r);
    c.x = px * co - py * s + p.x; c.y = px * s + py * co + p.y;
    c.sx *= p.sx; c.sy *= p.sy; c.a *= p.a; return c;
  }
  // interpolated state of one timeline reference at time t
  function val(an, ref, t, looping) {
    const keys = an.tl[ref[2]], i = ref[3], a = keys[i]; let b = a, u = 0;
    if (keys.length > 1 && a[CV] !== 1) {
      let j = i + 1, wrap = 0;
      if (j >= keys.length) { if (looping) { j = 0; wrap = an.len; } else j = -1; }
      if (j >= 0) { b = keys[j]; const span = b[T] + wrap - a[T]; u = span <= 0 ? 0 : Math.min(1, Math.max(0, (t - a[T]) / span));
        if (a[CV] === 2) u *= u; else if (a[CV] === 3) u = u * u * u; }
    }
    let ab = b[AN]; const sp = a[SP];
    if (sp === 0) ab = a[AN]; else if (sp > 0 && ab < a[AN]) ab += 360; else if (sp < 0 && ab > a[AN]) ab -= 360;
    const L = (p, q) => p + (q - p) * u;
    return { x: L(a[X], b[X]), y: L(a[Y], b[Y]), ang: L(a[AN], ab), sx: L(a[SX], b[SX]), sy: L(a[SY], b[SY]), a: L(a[AL], b[AL]), k: a };
  }
  // list of drawable parts at time t (ms), sorted back to front
  function pose(an, t, loop, ov) {
    if (loop) t = ((t % an.len) + an.len) % an.len; else t = Math.min(t, an.len);
    let mk = an.ml[0]; for (const k of an.ml) if (k.t <= t) mk = k;
    let bAdd = null, oAdd = null;
    if (ov) { bAdd = {}; oAdd = {}; for (const o of mk.o) { const d = ov[an.tn[o[2]]]; if (d) { if (o[1] >= 0) bAdd[o[1]] = d; else oAdd[o[0]] = d; } } }
    const add = (w, d) => { if (d) { w.ang += d.ang || 0; w.x += d.x || 0; w.y += d.y || 0; } return w; };
    const bones = {};
    for (const b of mk.b) bones[b[0]] = unmap(add(val(an, b, t, loop), bAdd && bAdd[b[0]]), b[1] >= 0 ? bones[b[1]] : null);
    const out = [];
    for (const o of mk.o) { const w = unmap(add(val(an, o, t, loop), oAdd && oAdd[o[0]]), o[1] >= 0 ? bones[o[1]] : null); w.z = o[4]; w.n = an.tn[o[2]]; out.push(w); }
    return out.sort((p, q) => p.z - q.z);
  }
  function paintWeapon(ctx, o, wp, x, feet, face, S, alpha) {       // the weapon picture at the weapon part's pivot (the hand), turned and scaled by the fit
    const im = wp.img; if (!ok(im)) return;
    ctx.save(); ctx.globalAlpha = alpha * (wp.always ? 1 : o.a);
    ctx.translate(x + face * o.x * S, feet - o.y * S); ctx.scale(face, 1); ctx.rotate(-o.ang * Math.PI / 180); ctx.scale(o.sx * S, o.sy * S);
    ctx.translate(wp.x || 0, wp.y || 0); ctx.rotate(-(wp.ang || 0) * Math.PI / 180);
    const k = wp.len / Math.max(wp.sw, wp.sh); ctx.scale(wp.flip ? -k : k, k);
    ctx.drawImage(im, wp.sx, wp.sy, wp.sw, wp.sh, -wp.gx * wp.sw, -wp.gy * wp.sh, wp.sw, wp.sh);
    if (wp.mark) { const r = 9 / k; ctx.strokeStyle = '#ff2d55'; ctx.lineWidth = 2.2 / k; ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.moveTo(0, -r); ctx.lineTo(0, r); ctx.stroke(); }
    ctx.restore();
  }
  function slashed(o, wp) {        // the slash part scaled by wp.slash about the rig point wp.slashAt
    const k = wp.slash, c = wp.slashAt || [0, 0];
    return Object.assign({}, o, { x: c[0] + (o.x - c[0]) * k, y: c[1] + (o.y - c[1]) * k, sx: o.sx * k, sy: o.sy * k });
  }
  function paint(ctx, id, objs, x, feet, face, S, alpha, wp) {
    const m = RIGS[id], im = imgs(id), at = wp && (wp.at || wp.name); let wo = null;
    for (const o0 of objs) {
      const o = wp && wp.slash && o0.n === 'SlashFX' ? slashed(o0, wp) : o0;       // the slash follows the weapon's drawn length
      if (wp) {
        if (wp.hide && wp.hide.includes(o.n)) continue;
        if (!wp.swap) {                                                 // (a swapped weapon is drawn below, in the part's own box)
        if (o.n === wp.name && at !== wp.name) continue;                // the rig's own weapon part is replaced
        if (o.n === at) { if (wp.top) wo = o; else paintWeapon(ctx, o, wp, x, feet, face, S, alpha); if (at === wp.name) continue; }   // the weapon hangs on `at`, just under it
        }
      }
      const sw = wp && wp.swap && o.n === wp.name, src = sw ? wp.img : im[o.k[PT]];
      if (!ok(src)) continue;                                          // a missing part must not hide the whole creature
      const pt = m.parts[o.k[PT]], px = o.k[PX] == null ? pt.px : o.k[PX], py = o.k[PY] == null ? pt.py : o.k[PY];
      ctx.save(); ctx.globalAlpha = alpha * (sw && wp.always ? 1 : o.a);
      ctx.translate(x + face * o.x * S, feet - o.y * S); ctx.scale(face, 1); ctx.rotate(-o.ang * Math.PI / 180); ctx.scale(o.sx * S, o.sy * S);
      if (sw) ctx.drawImage(src, wp.sx, wp.sy, wp.sw, wp.sh, -px * pt.w + (wp.dx || 0), -(1 - py) * pt.h, pt.w * (wp.ext || 1), pt.h);     // dx: the hold shift, the picture moved along the weapon so the hand grips the middle of the grip
      else ctx.drawImage(src, -px * pt.w, -(1 - py) * pt.h, pt.w, pt.h);
      ctx.restore();
    }
    if (wo) paintWeapon(ctx, wo, wp, x, feet, face, S, alpha);
  }
  // a keyframed animation made from ONE pose of an existing animation plus per-part offsets (js/xanims.js); stored like a packed one, so Rig.has / dur / draw use it unchanged.
  // sp = { from: anim, at: ms of the pose, len: ms, hide: [part names drawn invisible], keys: [{ t: ms, p: { 'Part name': { x, y, ang } } }] }
  //   x, y = a move in SCREEN directions (rig units, x = forward, y = up), ang = degrees (counter-clockwise); a part's offset moves the bone it hangs on, with its children (as `ov` does).
  function derive(id, name, sp) {
    const m = RIGS[id], an = m && m.anims[sp.from]; if (!an) return;
    const at = sp.at || 0; let mk = an.ml[0]; for (const k of an.ml) if (k.t <= at) mk = k;
    const bw = {}; for (const b of mk.b) bw[b[0]] = unmap(val(an, b, at, false), b[1] >= 0 ? bw[b[1]] : null);    // the bones in the world at that pose
    const byBone = {}, own = {};
    for (const o of mk.o) { const n = an.tn[o[2]]; if (o[1] >= 0) { if (!(o[1] in byBone) && sp.keys.some(k => k.p && k.p[n])) byBone[o[1]] = n; } else own[o[0]] = n; }
    const tl = [], tn = [], hide = sp.hide || [];
    const track = (ref, parent, n, hidden) => {           // one timeline: the pose value + the offset of part n at every key
      const v = val(an, ref, at, false), pw = parent >= 0 ? bw[parent] : null, r = pw ? -pw.ang * Math.PI / 180 : 0, f = pw && pw.sx * pw.sy < 0 ? -1 : 1;
      const keys = sp.keys.map(k => { const d = (k.p && k.p[n]) || {}, wx = d.x || 0, wy = d.y || 0;
        const lx = pw ? (wx * Math.cos(r) - wy * Math.sin(r)) / pw.sx : wx, ly = pw ? (wx * Math.sin(r) + wy * Math.cos(r)) / pw.sy : wy;
        return [k.t, 1, k.c || 0, v.x + lx, v.y + ly, v.ang + f * (d.ang || 0), v.sx, v.sy, hidden ? 0 : v.a, v.k[PT], v.k[PX], v.k[PY]]; });
      for (let i = 0; i < keys.length - 1; i++) keys[i][SP] = keys[i + 1][AN] < keys[i][AN] ? -1 : 1;     // turn the short way between keys
      tl.push(keys); tn.push(an.tn[ref[2]]); return tl.length - 1;
    };
    const bt = mk.b.map(b => track(b, b[1], byBone[b[0]], false)), ot = mk.o.map(o => track(o, o[1], own[o[0]] || null, hide.includes(an.tn[o[2]])));
    const ml = sp.keys.map((k, i) => ({ t: k.t, b: mk.b.map((b, j) => [b[0], b[1], bt[j], i]), o: mk.o.map((o, j) => [o[0], o[1], ot[j], i, o[4]]) }));
    m.anims[name] = { len: sp.len, tn, ml, tl, der: 1 };       // der: built from the rig's own attack pose (js/xanims.js), not packed and not copied
  }
  // a motion COPIED from a master rig onto another rig of the same type (js/retarget.js). Matched by PART name (bone ids differ between rigs): every bone is named by the first of PRE that hangs on it.
  // Joint angles are the master's own (absolute); a bone's x / y = the target's own idle value + the master's move from its idle (x k, k = master scale / target scale), so each rig keeps its own proportions.
  // The weapon hand is turned so that the target's weapon points where the master's own weapon part (sp.weapon, e.g. the Warden's Sword) points: a target that has a part of that name uses it (swap, turn ~0 on the Warden's own family of rigs), any other target holds a HAND-FIT weapon (axis = the hand part's angle + sp.hold, W_BASE.ang).
  // Objects (the pictures) keep the target's idle values, except the opacity of a part the master also has (the Sword shows and hides as in the master); the parts named in sp.hide are drawn invisible. Sampled every sp.step ms (25) and at every master key. Stored like a packed animation under `name`.
  const PRE = ['Body', 'Head', 'Right Arm', 'Right Hand', 'Left Arm', 'Left Hand', 'Right Leg', 'Left Leg'];
  function retarget(srcId, srcAnim, dstId, name, sp) {
    const S = RIGS[srcId], D = RIGS[dstId], sa = S && S.anims[srcAnim], si = S && S.anims.idle, di = D && D.anims.idle; if (!sa || !si || !di) return;
    sp = sp || {}; const hide = sp.hide || [], step = sp.step || 25, k = S.s / D.s, objAng = (an, n) => { const o = an.ml[0].o.find(q => an.tn[q[2]] === n); return o ? val(an, o, 0, false).ang : null; };
    const wa = sp.weapon ? objAng(sa, sp.weapon) : null, ha = objAng(di, 'Left Hand'), wt = sp.weapon ? objAng(di, sp.weapon) : null, turn = wa != null && (wt != null || ha != null) ? wa - (wt != null ? wt : ha + (sp.hold == null ? -90 : sp.hold)) : 0;     // degrees added to the weapon hand
    const mkAt = (an, t) => { let mk = an.ml[0]; for (const q of an.ml) if (q.t <= t) mk = q; return mk; };
    const names = (an, mk) => { const m = {}; for (const o of mk.o) { if (o[1] < 0) continue; const n = an.tn[o[2]], r = PRE.indexOf(n); if (r >= 0 && (!(o[1] in m) || r < PRE.indexOf(m[o[1]]))) m[o[1]] = n; } return m; };
    const sn = names(sa, sa.ml[0]), dn = names(di, di.ml[0]), dm0 = di.ml[0], sref = {};
    { const mk = si.ml[0], nm = names(si, mk); for (const b of mk.b) if (nm[b[0]]) sref[nm[b[0]]] = val(si, b, 0, false); }
    const times = new Set([0, sa.len]); for (let t = step; t < sa.len; t += step) times.add(t); for (const tl of sa.tl) for (const q of tl) if (q[T] <= sa.len) times.add(q[T]);
    const ts = [...times].sort((p, q) => p - q), samp = ts.map(t => { const mk = mkAt(sa, t), o = {}; for (const b of mk.b) if (sn[b[0]]) o[sn[b[0]]] = val(sa, b, t, false); return o; });
    const tl = [], tn = [], prev = {};
    const bt = dm0.b.map(b => {
      const nm = dn[b[0]], v0 = val(di, b, 0, false), keys = ts.map((t, i) => {
        const s = nm && samp[i][nm], r = nm && sref[nm]; let x = v0.x, y = v0.y, ang = v0.ang;
        if (s && r) { x += k * (s.x - r.x); y += k * (s.y - r.y); ang = s.ang + (nm === 'Left Hand' ? turn : 0); while (nm in prev && ang - prev[nm] > 180) ang -= 360; while (nm in prev && ang - prev[nm] < -180) ang += 360; prev[nm] = ang; }
        return [t, 1, 0, x, y, ang, v0.sx, v0.sy, v0.a, v0.k[PT], v0.k[PX], v0.k[PY]]; });
      for (let i = 0; i < keys.length - 1; i++) keys[i][SP] = keys[i + 1][AN] < keys[i][AN] ? -1 : 1;
      tl.push(keys); tn.push(di.tn[b[2]]); return tl.length - 1; });
    const ot = dm0.o.map(o => {
      const v = val(di, o, 0, false), n = di.tn[o[2]], al = t => { if (hide.includes(n)) return 0; const q = mkAt(sa, t).o.find(z => sa.tn[z[2]] === n); return q ? val(sa, q, t, false).a : v.a; };
      tl.push(ts.map(t => [t, 1, 0, v.x, v.y, v.ang, v.sx, v.sy, al(t), v.k[PT], v.k[PX], v.k[PY]])); tn.push(n); return tl.length - 1; });
    D.anims[name] = { len: sa.len, tn, tl, from: srcId + ':' + srcAnim, ml: ts.map((t, i) => ({ t, b: dm0.b.map((b, j) => [b[0], b[1], bt[j], i]), o: dm0.o.map((o, j) => [o[0], o[1], ot[j], i, o[4]]) })) };
  }
  // the pose the hand-made motions (js/xanims.js) start from = the weapon arm held forward: the hold at the end of the rig's slash (75% of its attack), or the start of a bow rig's attack. null = the rig has no humanoid attack (Body, Left Arm, Left Hand), as the Boar and the NPCs
  function baseAt(id) {
    const an = RIGS[id] && RIGS[id].anims.attack; if (!an || !['Body', 'Left Arm', 'Left Hand'].every(n => an.tn.includes(n))) return null;
    return an.tn.includes('Bow') ? 0 : Math.round(an.len * .75);
  }
  return {
    derive, retarget, baseAt,
    part: (id, re) => (RIGS[id].anims.idle.tn.find(n => re.test(n)) || null),   // name of a part of this rig (for pose overrides), or null
    has: (id, an) => !!(RIGS[id] && RIGS[id].anims[an]),
    dur: (id, an) => get(id, an).len / 1000,                 // length of an animation in seconds
    top: id => RIGS[id].bb[2],                                // height of the idle pose above the feet (design units)
    box: id => RIGS[id].bb,                                   // [left, right, top] of the idle pose around the feet origin
    draw(ctx, id, an, t, loop, x, feet, turn, u, flash, ov, wp) {
      if (!ready(id)) return; const m = RIGS[id], a = get(id, an), face = (m.mir !== !!turn) ? -1 : 1, S = u * m.s;
      const objs = pose(a, t * 1000, loop, ov), base = ctx.globalAlpha;
      ctx.imageSmoothingQuality = 'high';
      paint(ctx, id, objs, x, feet, face, S, base, wp);
      if (flash > 0) { ctx.globalCompositeOperation = 'lighter'; paint(ctx, id, objs, x, feet, face, S, base * flash, wp); ctx.globalCompositeOperation = 'source-over'; }
    },
  };
})();
