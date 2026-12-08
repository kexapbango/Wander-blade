// Live Spriter (.scml) rig player. Data: js/rigs_heroes.js + js/rigs_creatures.js (made by tools/pack_rigs.py), parts: assets/heroes|creatures/<id>/.
// Rig.draw(ctx, id, anim, t, loop, x, feet, turn, u, flash, ov, wp) draws the pose at time t (seconds) with its feet origin at (x, feet).
//   u = pixels per design unit, turn = face the other way than the rig's normal facing, flash = 0..1 white-ish hit flash.
// Anim names: idle, blink, walk, run, attack, throw, hurt, die, taunt, jump (a rig may lack some; run falls back to walk, then idle).
// wp = optional weapon (last argument): { name: the weapon part it replaces, at: the part it hangs on (default: name; a hand is better, its origin is the hand's corner), hide: [part names to skip], img, sx, sy, sw, sh (the picture cell), gx, gy, ang, len, flip, x, y (the fit, see js/weapons.js),
//   swap: 1 draws the weapon picture in the part's own box with the part's own place, pivot and alpha (the sheet cell must have the part's size; no fit numbers used),
//   dx (swap only): moves the picture along the weapon (design units) so the hand holds the grip's middle,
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
      if (sw) ctx.drawImage(src, wp.sx, wp.sy, wp.sw, wp.sh, -px * pt.w + (wp.dx || 0), -(1 - py) * pt.h, pt.w, pt.h);     // dx: the hold shift, the picture moved along the weapon so the hand grips the middle of the grip
      else ctx.drawImage(src, -px * pt.w, -(1 - py) * pt.h, pt.w, pt.h);
      ctx.restore();
    }
    if (wo) paintWeapon(ctx, wo, wp, x, feet, face, S, alpha);
  }
  return {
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
