// Looping side-scrolling adventure scene (canvas). Step 3.2: baked Spriter fighters, enemies planted in world space, dash/shoot/dodge staging.
// All sizes are in "design units": the screen is 1080 units wide, like the art.
const Scene = (() => {
  const VIEW = 1080, PATH_H = 366, SPEED = 190;        // units per second while walking
  const STREET_LEN = 12960;                            // 12 screens before the street repeats (~68s)
  const SRC = { path:'path.jpg', strip:'ground_strip.png', bottom:'bottom_ground.png', trees:'trees.png',
    houseA:'house_a.png', houseB:'house_b.png', fence:'fences.png', sign:'sign.png', grass:'grass.png',
    crates:'crates.png', barrels:'barrels.png' };
  // Arc art: arc 1 uses assets/scene/, arc N uses assets/scene/arcN/ (same file names); any missing file falls back to arc 1's.
  let IMG = {}, RAW = {}, ready = false, charLoaded = 0, arcIdx = -1, theme = {}, loadToken = 0, fxSpeed = 1;
  const CHAR = {};
  ['idle', 'walk_a', 'walk_b', 'hit'].forEach(f => { const i = new Image(); i.onload = () => charLoaded++; i.src = 'assets/chars/character_beige_' + f + '.png'; CHAR[f] = i; });
  function loadArc(a) {
    const set = {}, my = ++loadToken, keys = Object.keys(SRC); let n = 0;
    for (const key of keys) {
      const i = new Image(); let fell = false;
      const done = () => { if (++n === keys.length && my === loadToken) { RAW = set; build(); ready = true; } };
      i.onload = done;
      i.onerror = () => { if (!fell && a > 0) { fell = true; i.src = 'assets/scene/' + SRC[key]; } else done(); };
      i.src = (a > 0 ? 'assets/scene/arc' + (a + 1) + '/' : 'assets/scene/') + SRC[key]; set[key] = i;
    }
  }
  // recolour an image for an arc theme (multiply), keeping its transparency
  function tintImg(im, color) {
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d');
    g.filter = 'saturate(.3) brightness(1.15)'; g.drawImage(im, 0, 0); g.filter = 'none'; g.globalCompositeOperation = 'multiply'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(im, 0, 0); return c;
  }

  const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
  let W = 0, H = 0, k = 1, camX = 0, vel = 0, walking = false, paused = false, gb = .62, gbTarget = .62, animT = 0, last = 0;
  let street = [], backRow = [], backTint = null;
  // ---- fighters: baked from Spriter rigs (assets/fighters/<id>.png, frame data in js/fighters.js) ----
  const HERO_X = .3, ENEMY_X = .7, FEET = 232, RUN = 430, ACC = 1500;
  const SHEETS = {}; const sheet = id => SHEETS[id] || (SHEETS[id] = Object.assign(new Image(), { src: 'assets/fighters/' + id + '.png' }));
  const adur = (id, an) => { const m = FIGHTERS[id], a = m.anims[an]; return a ? a.n / m.fps : .4; };
  const ease = u => u * u * (3 - 2 * u);
  function drawF(id, an, t, loop, x, feet, flip, sc, flash) {      // baked frame, feet at (x, feet)
    const im = sheet(id); if (!im.complete || !im.naturalWidth) return;
    const m = FIGHTERS[id], a = m.anims[an] || m.anims.idle; let i = Math.floor(t * m.fps); i = loop ? i % a.n : Math.min(a.n - 1, i);
    const s = k * sc; ctx.save(); ctx.translate(x, feet); if (flip) ctx.scale(-1, 1);
    ctx.drawImage(im, i * m.w, a.row * m.h, m.w, m.h, -m.ax * s, -m.ay * s, m.w * s, m.h * s);
    if (flash > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= flash; ctx.drawImage(im, i * m.w, a.row * m.h, m.w, m.h, -m.ax * s, -m.ay * s, m.w * s, m.h * s); }
    ctx.restore();
  }
  const EIMG = {}; const eimg = n => EIMG[n] || (EIMG[n] = Object.assign(new Image(), { src: 'assets/enemies/' + n + '.png' }));
  const mkF = () => ({ x: 0, y: 0, kb: 0, flip: false, anim: 'idle', animT: 0, loop: true, hurtT: 0, hurtD: .3, dodgeT: 0, act: null });
  const hero = Object.assign(mkF(), { dead: false, deadT: 0 });
  let heroDef = { spr: 'ranger1', atkAnim: 'attack', ranged: true, proj: 'arrow' };
  let enemy = null, shake = 0, freeze = 0, appr = null; const floats = [], projs = [], pending = new Set();
  const heroHp = { hp: 0, max: 1, show: false };
  const eTop = e => e.fx ? FIGHTERS[e.fx].ay * e.sc : 128 * (e.boss ? 2.4 : 1.6) * .95;     // height of the sprite above its feet (units)
  const hTop = () => heroDef.legacy ? 250 : FIGHTERS[heroDef.spr].ay;
  const meleeDist = () => { const eu = enemy ? enemy.wx - camX : ENEMY_X * VIEW; return Math.max(0, eu - (165 + (enemy && enemy.boss ? 55 : 0)) - HERO_X * VIEW); };
  const mkPromise = fn => new Promise(res => { const r = () => { pending.delete(r); res(); }; pending.add(r); fn(r); });

  // one attack: melee = dash in, strike, run back (facing back); ranged = aim, release a projectile. Resolves at the moment of impact.
  function attack(who) {
    const f = who === 'hero' ? hero : enemy; if (!f) return Promise.resolve();
    const def = who === 'hero' ? heroDef : { ranged: false, atkAnim: 'attack' }, id = who === 'hero' ? heroDef.spr : f.fx;
    return mkPromise(res => {
      const dur = id && !(who === 'hero' && heroDef.legacy) ? adur(id, def.atkAnim || 'attack') : .3;
      f.act = { who, ranged: !!def.ranged, proj: def.proj, anim: def.atkAnim || 'attack', phase: def.ranged ? 'aim' : 'in', t: 0, dur, hitAt: dur * .5, fired: false, res,
        from: f.x, dist: def.ranged ? 0 : meleeDist() };
    });
  }
  function impact(a) { freeze = .06; a.res(); }
  function stepAct(f, dt) {
    const a = f.act; if (!a) return; a.t += dt; const sg = a.who === 'hero' ? 1 : -1, IN = .2, OUT = .24;
    if (a.phase === 'in') { const u = Math.min(1, a.t / IN); f.x = a.from + (sg * a.dist - a.from) * ease(u); f.flip = false; f.anim = 'run'; f.animT = a.t; f.loop = true; if (u >= 1) { a.phase = 'hit'; a.t = 0; } }
    else if (a.phase === 'hit') { f.x = sg * a.dist; f.anim = a.anim; f.animT = a.t; f.loop = false; if (!a.fired && a.t >= a.hitAt) { a.fired = true; impact(a); } if (a.t >= a.dur) { a.phase = 'out'; a.t = 0; } }
    else if (a.phase === 'out') { const u = Math.min(1, a.t / OUT); f.x = sg * a.dist * (1 - ease(u)); f.flip = true; f.anim = 'run'; f.animT = a.t; f.loop = true; if (u >= 1) { f.act = null; f.x = 0; f.flip = false; } }
    else if (a.phase === 'aim') {
      f.anim = a.anim; f.animT = a.t; f.loop = false;
      if (!a.fired && a.t >= a.hitAt) { a.fired = true; const eu = enemy ? enemy.wx - camX : ENEMY_X * VIEW;
        projs.push({ kind: a.proj || 'arrow', x0: HERO_X * VIEW + 70, y0: 120, x1: eu - 30, y1: enemy ? eTop(enemy) * .5 : 100, t: 0, dur: .2, onHit: () => impact(a) }); }
      if (a.t >= a.dur) f.act = null;
    }
  }
  function drawProj(p) {
    const u = Math.min(1, p.t / p.dur), x = (p.x0 + (p.x1 - p.x0) * u) * k, y = feetY - (p.y0 + (p.y1 - p.y0) * u + Math.sin(u * Math.PI) * 26) * k;
    const ang = Math.atan2(-(p.y1 - p.y0) * k + Math.cos(u * Math.PI) * -26 * Math.PI * k, (p.x1 - p.x0) * k);
    ctx.save(); ctx.translate(x, y);
    if (p.kind === 'knife') { ctx.rotate(p.t * 28); ctx.fillStyle = '#e6eef5'; ctx.strokeStyle = '#2b1d14'; ctx.lineWidth = 3 * k;
      ctx.beginPath(); ctx.moveTo(30 * k, 0); ctx.lineTo(-6 * k, -9 * k); ctx.lineTo(-18 * k, 0); ctx.lineTo(-6 * k, 9 * k); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    else { ctx.rotate(ang); ctx.strokeStyle = '#2b1d14'; ctx.lineWidth = 9 * k; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-46 * k, 0); ctx.lineTo(34 * k, 0); ctx.stroke();
      ctx.strokeStyle = '#c79b63'; ctx.lineWidth = 5 * k; ctx.beginPath(); ctx.moveTo(-44 * k, 0); ctx.lineTo(30 * k, 0); ctx.stroke();
      ctx.fillStyle = '#cfd8df'; ctx.strokeStyle = '#2b1d14'; ctx.lineWidth = 3 * k; ctx.beginPath(); ctx.moveTo(48 * k, 0); ctx.lineTo(28 * k, -9 * k); ctx.lineTo(28 * k, 9 * k); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#7fd36b'; ctx.beginPath(); ctx.moveTo(-46 * k, 0); ctx.lineTo(-58 * k, -9 * k); ctx.lineTo(-38 * k, -2 * k); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  }
  let feetY = 0;            // y of the fighters' feet on screen (set every frame)

  // ---- fixed street: generated once from a fixed seed, so it is the same every time ----
  function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  // base = how far above the path top the item's feet sit (units). layer: 0 trees, 1 houses, 2 small props
  const KIND = {
    trees:  { s:.66, base:58, layer:0 }, houseA:{ s:1.52, base:48, layer:1 }, houseB:{ s:1.52, base:48, layer:1 },
    fence:  { s:.86, base:20, layer:2 }, sign:  { s:.9,  base:34, layer:2 }, grass: { s:.6,  base:44, layer:2 },
    crates: { s:1,   base:40, layer:2 }, barrels:{ s:.9, base:40, layer:2 },
  };
  function build() {
    IMG = {}; for (const k in RAW) IMG[k] = theme.tint && RAW[k].width ? tintImg(RAW[k], theme.tint) : RAW[k];
    const r = rng(20261128); street = [];
    const put = (kind, x, opt = {}) => { const K = KIND[kind], im = IMG[kind];
      const s = K.s * (opt.sc || 1), w = im.width * s; street.push({ kind, im, x, w, h: im.height * s, base: K.base, layer: K.layer, flip: !!opt.flip }); return w; };
    let x = 160, prev = '';
    while (x < STREET_LEN - 900) {
      const pick = r(); let type = pick < .35 ? 'town' : pick < .75 ? 'forest' : 'meadow';
      if (type === prev) type = type === 'forest' ? 'town' : 'forest'; prev = type;
      if (type === 'town') {
        const w = put(r() < .5 ? 'houseA' : 'houseB', x);
        if (r() < .7) put(r() < .5 ? 'crates' : 'barrels', x + w - 40);
        if (r() < .5) put('crates', x + w + 70);
        x += w + 160 + r() * 140;
      } else if (type === 'forest') {
        const n = 1 + (r() < .5 ? 1 : 0); let fx = x;
        for (let i = 0; i < n; i++) fx += put('trees', fx, { sc: .85 + r() * .25, flip: r() < .5 }) * .62;
        put('grass', x + 120 + r() * 300);
        if (r() < .6) { put('fence', x + 380); put('sign', x + 520); put('fence', x + 640); }
        x = fx + 400 + r() * 120;
      } else {
        const n = 2 + Math.floor(r() * 3);
        for (let i = 0; i < n; i++) put('fence', x + i * 160);
        put('grass', x + n * 160 + 40, { flip: r() < .5 });
        if (r() < .6) put('barrels', x + n * 160 + 160);
        x += n * 160 + 380 + r() * 160;
      }
    }
    street.sort((a, b) => a.layer - b.layer || a.x - b.x);
    // back row of darker, smaller trees (moves slower)
    backRow = []; let bx = 0; while (bx < 5200) { const s = .36 + r() * .14; backRow.push({ x: bx, s, flip: r() < .5 }); bx += 1280 * s * (.45 + r() * .3); }
    const t = IMG.trees, c = document.createElement('canvas'); c.width = t.width / 2; c.height = t.height / 2;
    const g = c.getContext('2d'); g.drawImage(t, 0, 0, c.width, c.height);
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = theme.backTrees || 'rgba(28,110,150,.5)'; g.fillRect(0, 0, c.width, c.height);
    backTint = c;
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3), r = cv.getBoundingClientRect();
    if (!r.width) return; W = Math.round(r.width * dpr); H = Math.round(r.height * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    k = W / VIEW;
  }
  addEventListener('resize', resize);
  if (window.ResizeObserver) new ResizeObserver(resize).observe(cv);   // page grows when the tabs hide

  const mod = (a, n) => ((a % n) + n) % n;
  // draw something that repeats every `period` units, at world x `wx`, moving with parallax factor `p`
  function each(wx, w, period, p, fn) {
    const sx = mod(wx - camX * p, period);
    for (let x = sx - period; x < VIEW; x += period) if (x + w > 0) fn(x * k);
  }
  function img(im, x, y, w, h, flip) {
    if (!flip) return ctx.drawImage(im, x, y, w, h);
    ctx.save(); ctx.translate(x + w, y); ctx.scale(-1, 1); ctx.drawImage(im, 0, 0, w, h); ctx.restore();
  }
  function hills(base, amp, p, color, f1, f2) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, base);
    for (let sx = 0; sx <= W + 8; sx += 8) {
      const wx = sx / k + camX * p;
      ctx.lineTo(sx, base - k * amp * (1 + .55 * Math.sin(wx * f1) + .3 * Math.sin(wx * f2 + 1.7)));
    }
    ctx.lineTo(W, base); ctx.closePath(); ctx.fill();
  }

  // HP bar with numbers, drawn under a fighter's feet; bosses/elites also get a name tag
  function hpBar(x, feet, hp, max, color, name, gold) {
    const bw = 170 * k, bh = 26 * k, by = feet + 22 * k, r = Math.max(0, Math.min(1, hp / max));
    ctx.fillStyle = '#2b1d14'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - bw / 2 - 4 * k, by - 4 * k, bw + 8 * k, bh + 8 * k, 10 * k) : ctx.rect(x - bw / 2 - 4 * k, by - 4 * k, bw + 8 * k, bh + 8 * k); ctx.fill();
    ctx.fillStyle = '#5a3d27'; ctx.fillRect(x - bw / 2, by, bw, bh);
    ctx.fillStyle = color; ctx.fillRect(x - bw / 2, by, bw * r, bh);
    ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(x - bw / 2, by, bw * r, bh * .35);
    ctx.font = `${Math.round(30 * k)}px KF, sans-serif`; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 7 * k; ctx.strokeStyle = '#2b1d14';
    const t = Math.max(0, Math.ceil(hp)) + '/' + Math.round(max); ctx.strokeText(t, x, by + bh * .82); ctx.fillStyle = '#fff'; ctx.fillText(t, x, by + bh * .82);
    if (name) { ctx.font = `${Math.round(36 * k)}px KF, sans-serif`; ctx.lineWidth = 8 * k; ctx.strokeText(name, x, by + bh + 42 * k); ctx.fillStyle = gold ? '#ffd23f' : '#ffe9c9'; ctx.fillText(name, x, by + bh + 42 * k); }
  }
  function draw() {
    const pathBottom = H * gb, pathTop = pathBottom - PATH_H * k, stripTop = pathTop - 112 * k;
    // sky
    const sky = ctx.createLinearGradient(0, 0, 0, stripTop); const SK = theme.sky || ['#2fc6f7', '#6fdcfb']; sky.addColorStop(0, SK[0]); sky.addColorStop(1, SK[1]);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, stripTop + 2);
    if (!ready || charLoaded < 4) { ctx.fillStyle = '#86b97c'; ctx.fillRect(0, stripTop, W, H); return; }
    // far background (drawn in code): pale clouds + two hill layers
    ctx.fillStyle = theme.cloud || '#d9f5fb';
    each(0, 2200, 2200, .04, x => { for (const [cx, cy, cr] of [[120,-190,120],[260,-230,150],[420,-180,110],[1300,-210,140],[1460,-250,170],[1640,-190,120]])
      { ctx.beginPath(); ctx.arc(x + cx * k, stripTop + cy * k, cr * k, 0, 7); ctx.fill(); } });
    const HL = theme.hills || ['#b4ece9', '#86d3cf'];
    hills(stripTop + 40 * k, 120, .08, HL[0], .0021, .0057);
    hills(stripTop + 40 * k, 70, .16, HL[1], .0034, .0081);
    // back row of tinted trees
    for (const t of backRow) { const w = backTint.width * 2 * t.s, h = backTint.height * 2 * t.s;
      each(t.x, w, 5200, .38, x => img(backTint, x, stripTop + 40 * k - h * k, w * k, h * k, t.flip)); }
    // ground strip (+ solid fill so its wavy bottom edge never shows a gap)
    ctx.fillStyle = '#88bb7f'; ctx.fillRect(0, stripTop + 60 * k, W, pathTop - stripTop);
    each(0, VIEW, VIEW, 1, x => ctx.drawImage(IMG.strip, x, stripTop, VIEW * k + 1, IMG.strip.height * k));
    // street props
    for (const o of street) each(o.x, o.w, STREET_LEN, 1, x => img(o.im, x, pathTop - (o.base + o.h) * k, o.w * k, o.h * k, o.flip));
    // road + bottom grass
    each(0, VIEW, VIEW, 1, x => ctx.drawImage(IMG.path, x, pathTop, VIEW * k + 1, PATH_H * k));
    const bw = VIEW, bh = VIEW; // bottom tile stretched to one screen width
    each(0, bw, bw, 1, x => ctx.drawImage(IMG.bottom, x, pathBottom - 3 * k, bw * k + 1, bh * k));
    if (pathBottom + bh * k < H) { ctx.fillStyle = '#88b97c'; ctx.fillRect(0, pathBottom + bh * k - 2, W, H); }
    // fighters: hero, then enemy (planted in the world, so it scrolls with the street)
    const feet = pathTop + FEET * k; feetY = feet;
    const hbx = W * HERO_X, hx = hbx + (hero.x - hero.kb) * k;
    ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.beginPath(); ctx.ellipse(hbx + hero.x * k, feet, 70 * k, 14 * k, 0, 0, 7); ctx.fill();
    if (heroDef.legacy) {
      const fr = hero.dead ? CHAR.hit : hero.hurtT > 0 ? CHAR.hit : hero.anim === 'run' || hero.anim === 'walk' ? (Math.floor(hero.animT / .14) % 2 ? CHAR.walk_a : CHAR.walk_b) : CHAR.idle;
      const cs = 128 * 2 * k, bob = hero.anim === 'walk' || hero.anim === 'run' ? Math.abs(Math.sin(animT * 11)) * -6 * k : 0;
      ctx.save(); ctx.translate(hx, feet); if (hero.flip) ctx.scale(-1, 1); if (hero.dead) ctx.rotate(Math.min(1, hero.deadT / .4) * -1.3);
      ctx.drawImage(fr, -cs / 2, -cs * .97 + bob - hero.y * k, cs, cs); ctx.restore();
    } else drawF(heroDef.spr, hero.anim, hero.animT, hero.loop, hx, feet - hero.y * k, hero.flip, 1, 0);
    let ebx = 0;
    if (enemy) {
      const e = enemy; ebx = (e.wx - camX) * k; const ex = ebx + (e.x + e.kb) * k;
      if (ebx > -400 * k && ebx < W + 500 * k) {
        ctx.globalAlpha = e.alpha;
        ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.beginPath(); ctx.ellipse(ebx + e.x * k, feet, (e.fx ? 72 : 60) * e.sc * k * (e.boss ? 1.3 : 1), 14 * k, 0, 0, 7); ctx.fill();
        if (e.fx) {
          ctx.save(); ctx.translate(ex, feet); if (e.dying && FIGHTERS[e.fx].topple) ctx.rotate(Math.min(1, e.deadT / .45) * 1.35); ctx.translate(-ex, -feet);
          drawF(e.fx, e.anim, e.animT, e.loop, ex, feet, e.flip, e.sc, e.flash > 0 ? e.flash / .15 * .6 : 0); ctx.restore();
        } else {
          const es = 128 * (e.boss ? 2.4 : 1.6) * k, im = eimg(e.spr + (Math.floor(animT * 4) % 2 ? '_a' : '_b'));
          if (im.complete && im.naturalWidth) { ctx.drawImage(im, ex - es / 2, feet - es * .95 + e.drop * k, es, es);
            if (e.flash > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = e.alpha * e.flash / .15 * .6; ctx.drawImage(im, ex - es / 2, feet - es * .95, es, es); ctx.globalCompositeOperation = 'source-over'; } }
        }
        if (e.alpha > .5 && !e.dying) hpBar(ebx, feet, e.hpNow, e.hpMax, e.boss ? '#ff5a5a' : '#ff8a5a', e.boss || e.elite ? e.name : '', e.boss);
        ctx.globalAlpha = 1;
      }
    }
    if (heroHp.show) hpBar(hbx, feet, heroHp.hp, heroHp.max, '#6bd36b');
    for (const p of projs) drawProj(p);
    // floating numbers / texts
    ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    for (const f of floats) {
      const fx = f.who === 'hero' ? hbx : enemy ? ebx : W * ENEMY_X, top = f.who === 'hero' ? hTop() : enemy ? eTop(enemy) : 200, fy = feet - (top + 20) * k - f.t * 80 * k + f.dy * k;
      ctx.globalAlpha = Math.min(1, 2.2 - f.t * 2); ctx.font = `${Math.round((f.big ? 62 : 48) * k)}px KF, sans-serif`;
      ctx.lineWidth = 10 * k; ctx.strokeStyle = '#2b1d14'; ctx.strokeText(f.text, fx + f.dx * k, fy); ctx.fillStyle = f.color; ctx.fillText(f.text, fx + f.dx * k, fy);
    }
    ctx.globalAlpha = 1;
  }

  // ---- Equip page preview: the selected hero idling ----
  let prevCv = null;
  function drawPreview() {
    const c = prevCv; if (!c || !c.offsetParent) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3), w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d'); g.clearRect(0, 0, w, h); const t = performance.now() / 1000;
    if (heroDef.legacy) { const s = Math.min(w, h) * .95; g.drawImage(CHAR.idle, (w - s) / 2, h - s * 1.02, s, s); return; }
    const im = sheet(heroDef.spr); if (!im.complete || !im.naturalWidth) return;
    const m = FIGHTERS[heroDef.spr], a = m.anims.idle, i = Math.floor(t * m.fps) % a.n, sc = Math.min(h * .94 / m.ay, w * .98 / m.w);
    g.drawImage(im, i * m.w, a.row * m.h, m.w, m.h, (w - m.w * sc) / 2, h * .97 - m.ay * sc, m.w * sc, m.h * sc);
  }

  function tick(t) {
    const dt = Math.min(.05, (t - last) / 1000 || 0); last = t;
    drawPreview();
    if (cv.offsetParent) {                      // only work while the Adventure page is visible
      if (!W) resize();
      if (!paused) {
        const fz = freeze > 0; if (fz) freeze -= dt;
        const fdt = fz ? 0 : dt * fxSpeed;
        if (appr && enemy) {                    // run up to the planted enemy and stop at fighting distance
          const rem = enemy.wx - camX - ENEMY_X * VIEW, want = rem > 0 ? Math.min(RUN, Math.max(50, Math.sqrt(2 * ACC * rem))) : 0;
          vel = want > vel ? Math.min(want, vel + 900 * fdt) : want; const step = vel * fdt;
          if (step >= rem) { camX += Math.max(0, rem); vel = 0; const r = appr; appr = null; r(); } else camX += step;
        } else vel += ((walking ? SPEED : 0) - vel) * Math.min(1, dt * 4), camX += vel * dt;
        animT += dt;
        shake = Math.max(0, shake - fdt);
        // hero
        const h = hero; h.hurtT = Math.max(0, h.hurtT - fdt); h.dodgeT = Math.max(0, h.dodgeT - fdt); h.kb *= Math.exp(-fdt * 14);
        if (h.dead) { h.deadT += fdt; h.anim = 'die'; h.animT = h.deadT; h.loop = false; }
        else if (h.act) stepAct(h, fdt);
        else if (h.dodgeT > 0) { const u = 1 - h.dodgeT / .38; h.x = -70 * Math.sin(u * Math.PI); h.y = 34 * Math.sin(u * Math.PI); h.anim = 'idle'; h.animT = animT; h.loop = true; }
        else { h.x = 0; h.y = 0; h.flip = false;
          if (h.hurtT > 0) { h.anim = 'hurt'; h.animT = h.hurtD - h.hurtT; h.loop = false; }
          else if (appr && vel > 260 || vel > 330) { h.anim = 'run'; h.animT = animT; h.loop = true; }
          else if (vel > 5) { h.anim = 'walk'; h.animT = animT * 1.5; h.loop = true; }
          else { h.anim = 'idle'; h.animT = animT; h.loop = true; } }
        if (h.dodgeT <= 0 && !h.act) h.y = 0;
        // enemy
        if (enemy) { const e = enemy; e.hurtT = Math.max(0, e.hurtT - fdt); e.flash = Math.max(0, e.flash - fdt); e.kb *= Math.exp(-fdt * 14);
          if (e.dying) { e.deadT += fdt; e.act = null; e.anim = 'die'; e.animT = e.deadT; e.loop = false; const hold = e.fx ? adur(e.fx, 'die') + .35 : .3;
            if (!e.fx) e.drop += fdt * 60; if (e.deadT > hold) e.alpha = Math.max(0, 1 - (e.deadT - hold) / .5); if (!e.alpha) enemy = null; }
          else if (e.act) stepAct(e, fdt);
          else { e.x = 0; e.flip = false; if (e.hurtT > 0) { e.anim = 'hurt'; e.animT = e.hurtD - e.hurtT; e.loop = false; } else { e.anim = 'idle'; e.animT = animT; e.loop = true; } } }
        for (const p of projs) p.t += fdt; for (let i = projs.length - 1; i >= 0; i--) if (projs[i].t >= projs[i].dur) { const p = projs.splice(i, 1)[0]; p.onHit(); }
        for (const f of floats) f.t += fdt; while (floats.length && floats[0].t > 1.1) floats.shift();
      }
      gb += (gbTarget - gb) * Math.min(1, dt * 7);
      if (shake > 0) { ctx.save(); ctx.translate((Math.random() - .5) * 14 * k, (Math.random() - .5) * 14 * k); draw(); ctx.restore(); } else draw();
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  const flush = () => { for (const r of [...pending]) r(); appr = null; projs.length = 0; };
  return {
    setWalking(on) { walking = on; },
    setPaused(on) { paused = on; },
    setGround(frac) { gbTarget = frac; },          // where the bottom edge of the road sits (0..1 of the page height)
    get ground() { return gb; },
    // ---- fighters ----
    setHero(def) { heroDef = def; hero.act = null; hero.x = hero.y = hero.kb = 0; hero.dead = false; },
    preview(canvas) { prevCv = canvas; },
    // e = { fx | spr, boss, elite, maxhp, name }: planted far to the right in the world; approach() then runs the hero up to it
    showEnemy(e) { const sc = e.elite && e.fx ? 1.18 : 1;
      enemy = Object.assign(mkF(), { fx: e.fx, spr: e.spr, boss: !!e.boss, elite: !!e.elite, name: e.name || '', sc, wx: camX + 1300, hpNow: e.maxhp || 1, hpMax: e.maxhp || 1,
        alpha: 1, flash: 0, drop: 0, dying: false, deadT: 0 }); },
    approach() { return mkPromise(res => { if (!enemy) return res(); appr = res; }); },
    attack,                                         // resolves when the hit lands (dash+strike or projectile)
    enemyHp(hp, max) { if (enemy) { enemy.hpNow = hp; if (max) enemy.hpMax = max; } },
    heroHp(hp, max, show) { heroHp.hp = hp; heroHp.max = max; heroHp.show = show; },
    setSpeed(x) { fxSpeed = x; },
    setArc(a, th) { if (a === arcIdx) return; arcIdx = a; theme = th || {}; loadArc(a); },
    killEnemy() { if (enemy) { enemy.dying = true; enemy.deadT = 0; } },
    clearEnemy() { enemy = null; flush(); hero.act = null; hero.x = hero.y = hero.kb = 0; hero.dead = false; hero.hurtT = hero.dodgeT = 0; },
    heroDie() { hero.act = null; hero.dead = true; hero.deadT = 0; hero.x = hero.y = 0; },
    dodge(who) { if (who === 'hero' && !hero.act) hero.dodgeT = .38; },
    hurt(who, big) { const f = who === 'hero' ? hero : enemy; if (!f) return;
      const id = who === 'hero' ? (heroDef.legacy ? null : heroDef.spr) : f.fx; f.hurtD = id ? adur(id, 'hurt') : .25; f.hurtT = f.hurtD; f.kb = big ? 48 : 26; if (who === 'enemy') f.flash = .15; if (big) shake = .2; },
    float(text, color, who, big) { floats.push({ text, color, who, big, t: 0, dx: (Math.random() - .5) * 60, dy: -floats.filter(f => f.t < .3 && f.who === who).length * 36 }); },
    _skip(units) { camX += units; },                // testing helper: jump along the street
    resize,
  };
})();
