// Looping side-scrolling adventure scene (canvas). Fighters are live Spriter rigs (js/rig.js), enemies planted in world space, dash/shoot/dodge staging.
// Step 3.4: camp (hero sits by a campfire), visitors/NPCs that walk in and talk (speech bubbles), idle blinking, jump dodge.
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
  // sprite-sheet effects (made by tools/fx_sheet.py): fw/fh = frame size, ax/ay = anchor (where the effect touches the ground) in the frame, sc = design units per sheet pixel
  const FX = { campfire: { src: 'assets/fx/campfire.png', fw: 202, fh: 204, cols: 9, n: 45, fps: 15, ax: 101, ay: 181, sc: 1.6 } }, FXI = {};
  for (const id in FX) { const i = new Image(); i.src = FX[id].src + '?v=' + VER; FXI[id] = i; }
  ['idle', 'walk_a', 'walk_b', 'hit'].forEach(f => { const i = new Image(); i.onload = () => charLoaded++; i.src = 'assets/chars/character_beige_' + f + '.png?v=' + VER; CHAR[f] = i; });
  function loadArc(a) {
    const set = {}, my = ++loadToken, keys = Object.keys(SRC); let n = 0;
    for (const key of keys) {
      const i = new Image(); let fell = false;
      const done = () => { if (++n === keys.length && my === loadToken) { RAW = set; build(); ready = true; } };
      i.onload = done;
      i.onerror = () => { if (!fell && a > 0) { fell = true; i.src = 'assets/scene/' + SRC[key] + '?v=' + VER; } else done(); };
      i.src = (a > 0 ? 'assets/scene/arc' + (a + 1) + '/' : 'assets/scene/') + SRC[key] + '?v=' + VER; set[key] = i;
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
  // ---- fighters: live Spriter rigs (js/rig.js; data in js/rigs_heroes.js / js/rigs_creatures.js) ----
  const HERO_X = .3, ENEMY_X = .7, FEET = 232, RUN = 430, ACC = 1500;
  const adur = (id, an) => Rig.dur(id, an);
  const ease = u => u * u * (3 - 2 * u);
  const drawF = (id, an, t, loop, x, feet, flip, sc, flash, ov) => Rig.draw(ctx, id, an, t, loop, x, feet, flip, k * sc, flash, ov);   // feet at (x, feet)
  // idle with a blink every 4th cycle (rigs that have one); `seed` keeps several fighters from blinking in sync
  const idlePick = (id, t, seed) => { if (!id || !Rig.has(id, 'blink')) return ['idle', t, true]; const L = adur(id, 'idle'), c = Math.floor((t + seed) / L);
    return c % 4 === 3 ? ['blink', t + seed - c * L, false] : ['idle', t + seed, true]; };       // idle and blink are the same length: both use the SAME phase (t + seed), so the loop joins without a pop
  // camp: the hero sits by a fire and now and then holds his hands out to it. Poses are bone overrides (see rig.js) per body type; tune the numbers here.
  const camp = { on: false, sit: 0, fire: 0, t: 0, wx: null }, CAMP_FIRE_X = 250;
  const CAMP_POSES = { ranger: {
    sit:  { 'Body': { y: -38 }, 'Left Leg': { ang: 70, x: 30, y: -38 }, 'Right Leg': { ang: 76, x: 42, y: -38 }, 'Left Arm': { ang: 14 }, 'Right Arm': { ang: 22 } },
    warm: { 'Left Arm': { ang: 62 }, 'Right Arm': { ang: 72 } } } };
  const warmAmt = () => { const c = camp.t % 12; return c < 6 ? 0 : c < 6.6 ? ease((c - 6) / .6) : c < 10.4 ? 1 : c < 11 ? 1 - ease((c - 10.4) / .6) : 0; };
  function campOv() {
    const P = CAMP_POSES[heroDef.camp]; if (!P || camp.sit < .01) return null;
    const ov = {}, w = warmAmt(), sw = Math.sin(camp.t * 3) * 3 * w;
    for (const nm in P.sit) { const a = P.sit[nm], b = P.warm[nm]; ov[nm] = { ang: camp.sit * ((a.ang || 0) + (b ? (b.ang - (a.ang || 0)) * w + sw : 0)), x: camp.sit * (a.x || 0), y: camp.sit * (a.y || 0) }; }
    return ov;
  }
  const mkF = () => ({ x: 0, y: 0, kb: 0, flip: false, anim: 'idle', animT: 0, loop: true, hurtT: 0, hurtD: .3, dodgeT: 0, act: null });
  const hero = Object.assign(mkF(), { dead: false, deadT: 0 });
  let heroDef = { spr: 'ranger1', atkAnim: 'attack', ranged: true, proj: 'arrow' };
  // allies (Step 3.10a): stand behind the hero. Slot 0 = story ally, slot 1 = summon. off = units behind the hero, lead = extra offset while running in/out, who ids are 'ally0' / 'ally1'.
  const allies = {}, allyOf = who => { const m = /^ally(\d)$/.exec(who); return m ? allies[+m[1]] : null; };
  // minions (Step 3.10c): enemy-side helpers that stand next to the boss. Slot 0 stands behind it, slot 1 in front. off = units from the boss (+ right / - left); ids are 'min0' / 'min1'.
  let minions = {}; const minionOf = who => { const m = /^min(\d)$/.exec(who); return m ? minions[+m[1]] : null; };
  const fighter = who => who === 'hero' ? hero : who === 'enemy' ? enemy : minionOf(who) || allyOf(who);
  // gone = talking creatures left planted on the road when you walked on: they scroll out of the screen instead of vanishing
  let enemy = null, shake = 0, freeze = 0, appr = null, apprStop = null, bars = 0, barsT = 0, flashA = 0, raiders = [], gone = [], feather = null; const puffs = []; const floats = [], projs = [], bubbles = [], pending = new Set();
  const heroHp = { hp: 0, max: 1, show: false, sh: 0 };
  const eTop = e => Rig.top(e.fx) * e.sc;                                                    // height of the fighter above its feet (units)
  const hTop = () => heroDef.legacy ? 250 : Rig.top(heroDef.spr);
  const meleeDist = () => { const eu = enemy ? enemy.wx - camX : ENEMY_X * VIEW; return Math.max(0, eu - (165 + (enemy && enemy.boss ? 55 : 0)) - HERO_X * VIEW); };
  const mkPromise = fn => new Promise(res => { const r = () => { pending.delete(r); res(); }; pending.add(r); fn(r); });

  // one attack: melee = dash in, strike, run back (facing back); ranged = aim, release a projectile. Resolves at the moment of impact.
  function attack(who, reach) {         // reach = extra units to run (an enemy that attacks an ally standing behind the hero)
    const f = fighter(who); if (!f) return Promise.resolve();
    const def = who === 'hero' ? heroDef : { ranged: false, atkAnim: 'attack' }, id = who === 'hero' ? heroDef.spr : f.fx;
    return mkPromise(res => {
      const dur = id && !(who === 'hero' && heroDef.legacy) ? adur(id, def.atkAnim || 'attack') : .3;
      f.act = { who, ranged: !!def.ranged, proj: def.proj, anim: def.atkAnim || 'attack', phase: def.ranged ? 'aim' : 'in', t: 0, dur, hitAt: dur * .5, fired: false, res,
        from: f.x, dist: def.ranged ? 0 : meleeDist() + (reach || 0) + (f.off || 0) + (f.minion && enemy && enemy.boss ? 55 : 0) };
    });
  }
  function impact(a) { freeze = .06; a.res(); }
  function stepAct(f, dt) {
    const a = f.act; if (!a) return; a.t += dt; const sg = a.who === 'enemy' || /^min/.test(a.who) ? -1 : 1, IN = .2, OUT = .24;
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
  const allyX = (a, hbx) => hbx + (a.lead - a.off + a.x - a.kb) * k;     // screen x of an ally (hbx = the hero's base x)
  // ally lanes: even slots stand UPPER-left (drawn behind the hero), odd slots LOWER-left (drawn in front); each pair steps further left. The hero is always the furthest right.
  const LANE_DY = 58, laneOff = s => 170 + (s % 2) * 45 + Math.floor(s / 2) * 130, laneDy = s => (s % 2 ? LANE_DY : -LANE_DY);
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
  function hpBar(x, feet, hp, max, color, name, gold, w, sh) {
    const bw = (w || 170) * k, bh = 26 * k, by = feet + 22 * k, r = Math.max(0, Math.min(1, hp / max));
    ctx.fillStyle = '#2b1d14'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - bw / 2 - 4 * k, by - 4 * k, bw + 8 * k, bh + 8 * k, 10 * k) : ctx.rect(x - bw / 2 - 4 * k, by - 4 * k, bw + 8 * k, bh + 8 * k); ctx.fill();
    ctx.fillStyle = '#5a3d27'; ctx.fillRect(x - bw / 2, by, bw, bh);
    ctx.fillStyle = color; ctx.fillRect(x - bw / 2, by, bw * r, bh);
    ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(x - bw / 2, by, bw * r, bh * .35);
    if (sh > 0) { const sr = Math.min(1, sh / max); ctx.fillStyle = 'rgba(205,214,222,.82)'; ctx.fillRect(x - bw / 2, by, bw * sr, bh); ctx.strokeStyle = '#8f9aa5'; ctx.lineWidth = 2 * k; ctx.strokeRect(x - bw / 2, by, bw * sr, bh); }       // shield: a grey layer over the bar, as wide as the shield is next to max HP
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
  const drawFire = hbx => {
    if (camp.wx != null && !camp.on && (camp.wx - camX) * k < -300 * k) camp.wx = null;     // left behind and off-screen: gone
    if (camp.wx != null && FXI.campfire.complete && FXI.campfire.naturalWidth) {          // campfire planted in the world, in front of the hero
      const F = FX.campfire, fi = Math.floor(animT * F.fps) % F.n, fs = k * F.sc, fxp = (camp.wx - camX) * k, fyp = feet + 8 * k, fl = .8 + .2 * Math.sin(animT * 13);
      ctx.globalAlpha = 1; ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.ellipse(fxp, fyp, 100 * k, 15 * k, 0, 0, 7); ctx.fill();
      ctx.drawImage(FXI.campfire, (fi % F.cols) * F.fw, Math.floor(fi / F.cols) * F.fh, F.fw, F.fh, fxp - F.ax * fs, fyp - F.ay * fs, F.fw * fs, F.fh * fs);
      const gr = ctx.createRadialGradient(fxp, fyp - 45 * k, 8 * k, fxp, fyp - 45 * k, 300 * k); gr.addColorStop(0, 'rgba(255,170,70,' + (.3 * fl) + ')'); gr.addColorStop(1, 'rgba(255,140,40,0)');
      ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = gr; ctx.fillRect(fxp - 300 * k, fyp - 345 * k, 600 * k, 600 * k); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    }
  };
    if (!camp.on) drawFire(hbx);                                                        // left behind: the hero walks in front of it
    const drawAlly = a => {
      if (a.bolt && a.arrive) return;                                                                   // streaking in: only the streak is drawn (overlay)
      const ax = allyX(a, hbx), ay = feet + a.dy * k, mir = RIGS[a.fx] && RIGS[a.fx].mir; ctx.globalAlpha = a.fade != null ? a.fade : 1;
      ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.beginPath(); ctx.ellipse(ax - (a.x - a.kb) * k, ay, 60 * a.sc * k, 12 * k, 0, 0, 7); ctx.fill();
      drawF(a.fx, a.anim, a.animT, a.loop, ax, ay, mir ? !a.flip : a.flip, a.sc, a.flash > 0 ? a.flash / .15 * .6 : 0, null);
      ctx.globalAlpha = 1;
    };
    for (const a of Object.values(allies)) if (a.dy <= 0) drawAlly(a);                  // upper allies stand behind the hero
    ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.beginPath(); ctx.ellipse(hbx + hero.x * k, feet, 70 * k, 14 * k, 0, 0, 7); ctx.fill();
    if (heroDef.legacy) {
      const fr = hero.dead ? CHAR.hit : hero.hurtT > 0 ? CHAR.hit : hero.anim === 'run' || hero.anim === 'walk' ? (Math.floor(hero.animT / .14) % 2 ? CHAR.walk_a : CHAR.walk_b) : CHAR.idle;
      const cs = 128 * 2 * k, bob = hero.anim === 'walk' || hero.anim === 'run' ? Math.abs(Math.sin(animT * 11)) * -6 * k : 0;
      ctx.save(); ctx.translate(hx, feet); if (hero.flip) ctx.scale(-1, 1); if (hero.dead) ctx.rotate(Math.min(1, hero.deadT / .4) * -1.3);
      ctx.drawImage(fr, -cs / 2, -cs * .97 + bob - hero.y * k, cs, cs); ctx.restore();
    } else drawF(heroDef.spr, hero.anim, hero.animT, hero.loop, hx, feet - hero.y * k, hero.flip, 1, 0, campOv());
    for (const a of Object.values(allies)) if (a.dy > 0) drawAlly(a);                   // lower allies stand in front of him (but further left)
    for (const a of Object.values(allies)) if (a.showHp && !a.leave && !(a.bolt && a.arrive)) hpBar(hbx - a.off * k + a.lead * k, feet + a.dy * k, a.hpNow, a.hpMax, '#6bb7ff', '', false, 125);   // bars on top of everyone
    if (camp.on) drawFire(hbx);                                                         // camping: fire in front of the sitting hero
    for (const g of gone) { const gx = (g.wx - camX) * k; if (gx < -400 * k || gx > W + 500 * k) continue;
      ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.beginPath(); ctx.ellipse(gx, feet, 72 * g.sc * k, 14 * k, 0, 0, 7); ctx.fill(); drawF(g.fx, g.anim, g.animT, g.loop, gx, feet, g.flip, g.sc, 0, null); }
    let ebx = 0;
    if (enemy && raiders.length) { const bx = (enemy.wx - camX) * k;                                   // raiders (Step 3.10d-2): small goblins running about behind the boss
      for (const r of raiders) { const rx = bx + r.off * k, mir = RIGS[r.fx] && RIGS[r.fx].mir; if (rx < -200 * k || rx > W + 200 * k) continue;
        ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.beginPath(); ctx.ellipse(rx, feet - r.y * k, 40 * r.sc * k, 8 * k, 0, 0, 7); ctx.fill();
        drawF(r.fx, r.anim, animT * 1.4 + r.seed, true, rx, feet - r.y * k, r.flip, r.sc, 0, null); } }
    if (enemy) {
      const e = enemy; ebx = (e.wx - camX) * k; const ex = ebx + (e.x + e.kb) * k;
      if (ebx > -400 * k && ebx < W + 500 * k) {
        ctx.globalAlpha = e.alpha;
        ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.beginPath(); ctx.ellipse(ebx + e.x * k, feet, 72 * e.sc * k * (e.boss ? 1.3 : 1), 14 * k, 0, 0, 7); ctx.fill();
        drawF(e.fx, e.anim, e.animT, e.loop, ex, feet, e.flip, e.sc, e.flash > 0 ? e.flash / .15 * .6 : 0, e.ov);
        if (e.alpha > .5 && !e.dying && !e.fell && !e.npc) hpBar(ebx, feet, e.hpNow, e.hpMax, e.boss ? '#ff5a5a' : '#ff8a5a', e.boss || e.elite ? e.name : '', e.boss);
        ctx.globalAlpha = 1;
      }
    }
    if (enemy) for (const m of Object.values(minions)) {                                  // minions stand next to the boss
      const my = feet + (m.dy || 0) * k, mx = ebx + (m.off + m.x + m.kb) * k, mir = RIGS[m.fx] && RIGS[m.fx].mir; ctx.globalAlpha = m.alpha;
      ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.beginPath(); ctx.ellipse(ebx + (m.off + m.x) * k, my, 56 * m.sc * k, 11 * k, 0, 0, 7); ctx.fill();
      drawF(m.fx, m.anim, m.animT, m.loop, mx, my, m.flip, m.sc, m.flash > 0 ? m.flash / .15 * .6 : 0, null);
      if (m.alpha > .5 && !m.dying) hpBar(ebx + m.off * k, my, m.hpNow, m.hpMax, '#ff8a5a', '', false, 110);
      ctx.globalAlpha = 1;
    }
    if (heroHp.show) hpBar(hbx, feet, heroHp.hp, heroHp.max, '#6bd36b', '', false, 0, heroHp.sh);
    for (const p of projs) drawProj(p);
    // floating numbers / texts
    ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    const at = who => { const a = allyOf(who), mn = minionOf(who); return who === 'hero' ? [hbx, hTop()] : mn ? [ebx + mn.off * k, Rig.top(mn.fx) * mn.sc - (mn.dy || 0)] : a ? [allyX(a, hbx), Rig.top(a.fx) * a.sc - a.dy] : enemy ? [ebx, eTop(enemy)] : [W * ENEMY_X, 200]; };
    for (const f of floats) {
      const [fx, top] = at(f.who), fy = feet - (top + 20) * k - f.t * 80 * k + f.dy * k;
      ctx.globalAlpha = Math.min(1, 2.2 - f.t * 2); ctx.font = `${Math.round((f.big ? 62 : 48) * k)}px KF, sans-serif`;
      ctx.lineWidth = 10 * k; ctx.strokeStyle = '#2b1d14'; ctx.strokeText(f.text, fx + f.dx * k, fy); ctx.fillStyle = f.color; ctx.fillText(f.text, fx + f.dx * k, fy);
    }
    ctx.globalAlpha = 1;
    for (const b of bubbles) { if (b.who === 'enemy' && !enemy || b.who.startsWith('ally') && !allyOf(b.who) || b.who.startsWith('min') && !minionOf(b.who)) continue; const [bx, bt] = at(b.who); bubble(b, bx, feet - bt * k - 14 * k); }
    overlay(hbx, feet);
  }
  // cutscene effects (Step 3.10d-2): the bolt streak, dust puffs, a white flash and the black bars
  function overlay(hbx, feet) {
    for (const a of Object.values(allies)) if (a.bolt && a.arrive) {                       // the streak: a bright line racing in at her feet height
      const ax = allyX(a, hbx), y = feet + a.dy * k - 70 * k, x0 = Math.max(-20, ax - 900 * k), g = ctx.createLinearGradient(x0, 0, ax, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,.95)'); ctx.fillStyle = g;
      for (const [dy, th] of [[0, 16], [-26, 5], [24, 5], [-44, 3], [42, 3]]) ctx.fillRect(x0, y + dy * k - th * k / 2, ax - x0, th * k);
    }
    for (const p of puffs) { const a = allies[p.slot]; if (!a) continue; const u = p.t / .8, x = allyX(a, hbx) + (p.dx + p.vx * p.t) * k, y = feet + a.dy * k - (p.dy + 50 * u) * k;
      ctx.globalAlpha = Math.max(0, .75 * (1 - u)); ctx.fillStyle = '#e6d8bd'; ctx.beginPath(); ctx.arc(x, y, p.r * (1 + 1.4 * u) * k, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
    if (feather) {                                                                          // Step 3.10d-3: a white feather drifts down onto a fence post (the 'ignored' ending)
      const f = feather, u = Math.min(1, f.t / 3.4), e = u * u * (3 - 2 * u), px = hbx + f.dx * k, ly = feet - 84 * k, topY = H * .14, sway = Math.sin(f.t * 2.4) * 46 * k * (1 - u);
      ctx.globalAlpha = Math.max(0, f.a);
      ctx.globalAlpha *= Math.min(1, Math.max(0, (u - .45) * 3)); ctx.fillStyle = '#6e4a2c'; ctx.fillRect(px - 9 * k, ly + 4 * k, 18 * k, 80 * k); ctx.fillStyle = '#8a6038'; ctx.fillRect(px - 9 * k, ly + 4 * k, 18 * k, 7 * k);   // the post
      ctx.globalAlpha = Math.max(0, f.a); ctx.save(); ctx.translate(px + sway, topY + (ly - topY) * e - 6 * k); ctx.rotate(Math.sin(f.t * 2.4) * .9 * (1 - u) - .5 * u); ctx.scale(k, k);
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#b9c4d2'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, 0, 8, 30, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(0, 36); ctx.stroke(); ctx.restore(); ctx.globalAlpha = 1;
    }
    if (flashA > .01) { ctx.fillStyle = `rgba(255,255,255,${flashA})`; ctx.fillRect(0, 0, W, H); }
    if (bars > .01) { ctx.fillStyle = '#000'; const bh = H * .1 * bars; ctx.fillRect(0, 0, W, bh); ctx.fillRect(0, H - bh, W, bh); }
  }
  // speech bubble above a head: text wrapped to ~330 units, tail pointing down at (x, y)
  function bubble(b, x, y) {
    const fs = Math.round(32 * k), lh = fs * 1.2, pad = 18 * k, maxW = 330 * k; ctx.font = fs + 'px KF, sans-serif';
    const lines = []; let cur = ''; for (const w of b.text.split(' ')) { const t = cur ? cur + ' ' + w : w; if (cur && ctx.measureText(t).width > maxW) { lines.push(cur); cur = w; } else cur = t; } lines.push(cur);
    const tw = Math.max(...lines.map(l => ctx.measureText(l).width)), bw = tw + pad * 2, bh = lines.length * lh + pad * 1.5, bx = Math.max(8 * k, Math.min(W - bw - 8 * k, x - bw / 2)), by = Math.max(8 * k, y - bh - 16 * k);
    ctx.save(); ctx.globalAlpha = Math.min(1, b.t * 5, (b.dur - b.t) * 4); ctx.lineJoin = 'round'; ctx.lineWidth = 5 * k; ctx.strokeStyle = '#2b1d14'; ctx.fillStyle = '#fff8e6';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx, by, bw, bh, 16 * k) : ctx.rect(bx, by, bw, bh); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 12 * k, by + bh - 1); ctx.lineTo(x, by + bh + 16 * k); ctx.lineTo(x + 12 * k, by + bh - 1); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 10 * k, by + bh - 2); ctx.lineTo(x + 10 * k, by + bh - 2); ctx.strokeStyle = '#fff8e6'; ctx.lineWidth = 7 * k; ctx.stroke();
    ctx.fillStyle = '#3d2a1a'; ctx.textAlign = 'center'; lines.forEach((l, i) => ctx.fillText(l, bx + bw / 2, by + pad * .9 + lh * (i + .8))); ctx.restore();
  }

  // ---- Equip page preview: the selected hero idling ----
  let prevCv = null;
  function drawPreview() {
    const c = prevCv; if (!c || !c.offsetParent) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3), w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d'); g.clearRect(0, 0, w, h); const t = performance.now() / 1000;
    if (heroDef.legacy) { const s = Math.min(w, h) * .95; g.drawImage(CHAR.idle, (w - s) / 2, h - s * 1.02, s, s); return; }
    const bx = Rig.box(heroDef.spr), u = Math.min(h * .94 / bx[2], w * .98 / (bx[1] - bx[0]));
    Rig.draw(g, heroDef.spr, 'idle', t, true, w / 2 - (bx[0] + bx[1]) / 2 * u, h * .97, false, u, 0);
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
          const rem = enemy.wx - camX - (apprStop != null ? apprStop : ENEMY_X * VIEW), want = rem > 0 ? Math.min(RUN, Math.max(50, Math.sqrt(2 * ACC * rem))) : 0;
          vel = want > vel ? Math.min(want, vel + 900 * fdt) : want; const step = vel * fdt;
          if (step >= rem) { camX += Math.max(0, rem); vel = 0; const r = appr; appr = null; apprStop = null; r(); } else camX += step;
        } else vel += ((walking ? SPEED : 0) - vel) * Math.min(1, dt * 4), camX += vel * dt;
        animT += dt; camp.t += dt; camp.sit += ((camp.on ? 1 : 0) - camp.sit) * Math.min(1, dt * 4); camp.fire += ((camp.on ? 1 : 0) - camp.fire) * Math.min(1, dt * 2.5);
        for (const b of bubbles) b.t += dt; while (bubbles.length && bubbles[0].t > bubbles[0].dur) bubbles.shift();
        shake = Math.max(0, shake - fdt);
        bars += (barsT - bars) * Math.min(1, dt * 5); flashA = Math.max(0, flashA - dt * 2.2); if (feather) { feather.t += dt; if (feather.out) { feather.a -= dt * 1.5; if (feather.a <= 0) feather = null; } }
        for (const p of puffs) p.t += dt; for (let i = puffs.length - 1; i >= 0; i--) if (puffs[i].t > .8) puffs.splice(i, 1);
        for (let i = raiders.length - 1; i >= 0; i--) { const r = raiders[i];
          if (r.leave) { r.dir = 1; r.off += 460 * fdt; if (r.off > 1100) { raiders.splice(i, 1); continue; } }
          else { r.off += r.dir * r.sp * fdt; if (r.off > r.hi) r.dir = -1; else if (r.off < r.lo) r.dir = 1; }
          r.flip = r.dir > 0; r.anim = Rig.has(r.fx, 'run') ? 'run' : 'walk'; }
        // hero
        const h = hero; h.hurtT = Math.max(0, h.hurtT - fdt); h.dodgeT = Math.max(0, h.dodgeT - fdt); h.kb *= Math.exp(-fdt * 14);
        if (h.dead) { h.deadT += fdt; h.anim = 'die'; h.animT = h.deadT; h.loop = false; }
        else if (h.act) stepAct(h, fdt);
        else if (h.dodgeT > 0) { const u = 1 - h.dodgeT / .38, J = !heroDef.legacy && Rig.has(heroDef.spr, 'jump'); h.x = -70 * Math.sin(u * Math.PI); h.y = 34 * Math.sin(u * Math.PI); h.anim = J ? 'jump' : 'idle'; h.animT = J ? u * .38 : animT; h.loop = !J; }
        else { h.x = 0; h.y = 0; h.flip = false;
          if (h.hurtT > 0) { h.anim = 'hurt'; h.animT = h.hurtD - h.hurtT; h.loop = false; }
          else if (appr && vel > 260 || vel > 330) { h.anim = 'run'; h.animT = animT; h.loop = true; }
          else if (vel > 5) { h.anim = 'walk'; h.animT = animT * 1.5; h.loop = true; }
          else { [h.anim, h.animT, h.loop] = idlePick(heroDef.legacy ? null : heroDef.spr, animT, 0); } }
        if (h.dodgeT <= 0 && !h.act) h.y = 0;
        // allies
        for (const a of Object.values(allies)) { a.hurtT = Math.max(0, a.hurtT - fdt); a.flash = Math.max(0, a.flash - fdt); a.kb *= Math.exp(-fdt * 14); if (a.fade != null) { a.fade = Math.min(1, a.fade + fdt * 4); if (a.fade >= 1) a.fade = null; }
          if (a.leave) { a.lead -= 520 * fdt; a.x = 0; a.flip = true; a.anim = 'run'; a.animT = animT; a.loop = true; if (a.lead < -(a.off + 600)) { delete allies[a.slot]; a.leave(); } }
          else if (a.down) { a.downT += fdt; a.anim = 'die'; a.animT = a.downT; a.loop = false; a.x = 0; }
          else if (a.arrive) { a.lead = Math.min(0, a.lead + (a.bolt ? 2800 : 520) * fdt); a.x = 0; a.flip = false; a.anim = 'run'; a.animT = animT; a.loop = true;
            if (a.lead >= 0) { if (a.bolt) { a.fade = 0; shake = .5; freeze = .12; flashA = .9; for (let i = 0; i < 14; i++) puffs.push({ slot: a.slot, t: 0, dx: (Math.random() - .5) * 150, dy: Math.random() * 40, r: 24 + Math.random() * 34, vx: (Math.random() - .5) * 120 }); } const r = a.arrive; a.arrive = null; r(); } }
          else if (a.act) stepAct(a, fdt);
          else { a.x = 0; a.flip = false;
            if (a.hurtT > 0) { a.anim = 'hurt'; a.animT = a.hurtD - a.hurtT; a.loop = false; }
            else if (appr && vel > 260 || vel > 330) { a.anim = 'run'; a.animT = animT; a.loop = true; }
            else if (vel > 5) { a.anim = 'walk'; a.animT = animT * 1.5; a.loop = true; }
            else [a.anim, a.animT, a.loop] = idlePick(a.fx, animT, a.seed); } }
        // minions
        for (const m of Object.values(minions)) { m.hurtT = Math.max(0, m.hurtT - fdt); m.flash = Math.max(0, m.flash - fdt); m.kb *= Math.exp(-fdt * 14); if (!m.dying) m.alpha = Math.min(1, m.alpha + fdt * 3);
          if (m.dying) { m.deadT += fdt; m.act = null; m.anim = 'die'; m.animT = m.deadT; m.loop = false; const hold = adur(m.fx, 'die') + .2; if (m.deadT > hold) m.alpha = Math.max(0, 1 - (m.deadT - hold) / .4); if (!m.alpha) delete minions[m.slot]; }
          else if (m.act) stepAct(m, fdt);
          else { m.x = 0; m.flip = false; if (m.hurtT > 0) { m.anim = 'hurt'; m.animT = m.hurtD - m.hurtT; m.loop = false; } else [m.anim, m.animT, m.loop] = idlePick(m.fx, animT, m.seed); } }
        // enemy
        if (enemy) { const e = enemy; e.hurtT = Math.max(0, e.hurtT - fdt); e.flash = Math.max(0, e.flash - fdt); e.kb *= Math.exp(-fdt * 14);
          if (e.dying) { e.deadT += fdt; e.act = null; e.anim = 'die'; e.animT = e.deadT; e.loop = false; const hold = adur(e.fx, 'die') + .35;
            if (e.deadT > hold) e.alpha = Math.max(0, 1 - (e.deadT - hold) / .5); if (!e.alpha) { enemy = null; minions = {}; raiders = []; } }
          else if (e.fell) { e.deadT += fdt; e.act = null; e.anim = 'die'; e.animT = e.deadT; e.loop = false; }       // a pack leader that fell: lies there until the last helper is down
          else if (e.act) stepAct(e, fdt);
          else if (e.go) { const g = e.go; e.wx += g.dir * 150 * fdt; e.x = 0; e.flip = g.dir > 0; e.anim = Rig.has(e.fx, 'walk') ? 'walk' : 'idle'; e.animT = animT * 1.5; e.loop = true;   // walks in / out (visitors)
            if (g.fast) { e.wx += g.dir * 190 * fdt; if (Rig.has(e.fx, 'run')) e.anim = 'run'; }      // walkOut(true): runs away
            if (g.dir < 0 ? e.wx - camX <= g.to : e.wx - camX >= g.to) { e.go = null; g.res(); } }
          else if (e.emote) { const m = e.emote; m.t += fdt; e.x = 0; e.flip = false; e.loop = true; e.ov = null;                                                          // greeting: taunt anim, or a wave
            if (Rig.has(e.fx, 'taunt')) { e.anim = 'taunt'; e.animT = m.t; }
            else { e.anim = 'idle'; e.animT = animT; const arm = Rig.part(e.fx, /left arm/i), u = Math.min(1, m.t / .3, (m.len - m.t) / .3);
              if (arm) e.ov = { [arm]: { ang: 150 * ease(Math.max(0, u)) + Math.sin(m.t * 10) * 14 * Math.max(0, u) } }; }
            if (m.t >= m.len) { e.emote = null; e.ov = null; m.res(); } }
          else { e.x = 0; e.flip = false; if (e.hurtT > 0) { e.anim = 'hurt'; e.animT = e.hurtD - e.hurtT; e.loop = false; } else if (e.lie) { e.anim = 'die'; e.animT = adur(e.fx, 'die') + 1; e.loop = false; } else { [e.anim, e.animT, e.loop] = idlePick(e.fx, animT, e.seed); } }      // lie = lying on the ground (the last frame of the Dying animation, held)
          if (e.npc && !e.go && e.wx - camX < -700) enemy = null; }
        for (let i = gone.length - 1; i >= 0; i--) { const g = gone[i]; g.x = 0; g.flip = false; if (g.lie) { g.anim = 'die'; g.animT = adur(g.fx, 'die') + 1; g.loop = false; } else [g.anim, g.animT, g.loop] = idlePick(g.fx, animT, g.seed); if (g.wx - camX < -700) gone.splice(i, 1); }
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
    // e = { fx (rig id), sc, boss, elite, maxhp, name, npc (no HP bar: a creature you talk to) }: planted far to the right in the world; approach() then runs the hero up to it
    showEnemy(e) { const sc = (e.sc || 1) * (e.elite ? 1.18 : 1);
      if (enemy && enemy.npc && !enemy.dying && !enemy.go && enemy.alpha > .5) gone.push(enemy);           // the previous creature stays where it stands until it scrolls off
      enemy = Object.assign(mkF(), { fx: e.fx, npc: !!e.npc, lie: !!e.lie, seed: Math.random() * 6, ov: null, boss: !!e.boss, elite: !!e.elite, name: e.name || '', sc, wx: camX + (e.far || 1300), hpNow: e.maxhp || 1, hpMax: e.maxhp || 1,
        alpha: 1, flash: 0, dying: false, deadT: 0 }); },
    approach(stop) { return mkPromise(res => { if (!enemy) return res(); appr = res; apprStop = stop != null ? stop : null; }); },     // stop = screen units from the left to stop at (a standoff); default = fighting distance
    attack,                                         // resolves when the hit lands (dash+strike or projectile)
    enemyHp(hp, max) { if (enemy) { enemy.hpNow = hp; if (max) enemy.hpMax = max; } },
    heroShield(sh, max) {
      heroHp.sh = sh > 0 ? Math.min(sh, (max || 1) * 1) : 0;
      const b = document.getElementById('sShBar'); if (b) { b.style.width = (100 * heroHp.sh / (max || 1)) + '%'; b.style.display = heroHp.sh > 0 ? 'block' : 'none'; }      // the same grey shield layer on the red HP bar of the stat row
    },
    heroHp(hp, max, show) { heroHp.hp = hp; heroHp.max = max; heroHp.show = show; },
    setSpeed(x) { fxSpeed = x; },
    setArc(a, th) { if (a === arcIdx) return; arcIdx = a; theme = th || {}; loadArc(a); },
    // ---- camp, visitors, speech ----
    setCamp(on) { if (on && !camp.on && heroDef.fire !== false) camp.wx = camX + HERO_X * VIEW + CAMP_FIRE_X; camp.on = on; },                                                   // hero sits by a campfire
    walkIn(stand) { return mkPromise(res => { if (!enemy) return res(); enemy.wx = camX + 1350; enemy.go = { dir: -1, to: stand, res }; }); },   // the enemy/visitor walks in to screen unit `stand`
    walkOut(fast) { return mkPromise(res => { if (!enemy) return res(); enemy.lie = false; enemy.go = { dir: 1, to: 1500, res, fast: !!fast }; }); },     // fast = runs off (Step 3.10d)
    dismissNpc() { const e = enemy; if (e && e.npc && !e.go && !e.dying) { e.lie = false; e.go = { dir: 1, to: 1500, res: () => { if (enemy === e) enemy = null; }, fast: false }; } },     // a talking creature walks off (resting / hunger)
    rise() { if (enemy) enemy.lie = false; },                                                                                              // gets up from the ground (Step 3.10d)
    turnHostile(maxhp) { if (enemy) { enemy.npc = false; enemy.hpNow = enemy.hpMax = maxhp; } },     // a friendly-looking creature turns out to be an enemy
    greet(secs) { return mkPromise(res => { if (!enemy) return res(); enemy.emote = { t: 0, len: secs || 1.2, res }; }); },
    say(text, who, dur) { who = who || 'enemy'; for (let i = bubbles.length - 1; i >= 0; i--) if (bubbles[i].who === who) bubbles.splice(i, 1); bubbles.push({ text, who, t: 0, dur: dur || 3 }); },
    leaderDown() { if (enemy) { enemy.fell = true; enemy.deadT = 0; } },        // the leader of a pack falls (helpers keep fighting)
    killEnemy() { if (enemy) { enemy.dying = true; enemy.deadT = 0; } for (const m of Object.values(minions)) if (!m.dying) { m.dying = true; m.deadT = 0; } },
    // ---- minions (Step 3.10c). d = { fx, sc, off, hp, max }: appears next to the boss (fades in)
    addMinion(slot, d) { minions[slot] = Object.assign(mkF(), { slot, fx: d.fx, sc: d.sc || 1, off: d.off || 235, dy: d.dy || 0, seed: Math.random() * 6, flash: 0, alpha: 0, dying: false, deadT: 0, minion: true, hpNow: d.hp, hpMax: d.max }); },
    minionHp(slot, hp, max) { const m = minions[slot]; if (m) { m.hpNow = hp; if (max) m.hpMax = max; } },
    killMinion(slot) { const m = minions[slot]; if (m && !m.dying) { m.dying = true; m.deadT = 0; } },
    removeMinions() { minions = {}; },
    // ---- boss intro cutscene (Step 3.10d-2) ----
    bars(on) { barsT = on ? 1 : 0; },
    feather(dx) { feather = { t: 0, dx: dx || 280, a: 1, out: false }; },                                   // a feather drifts down onto a fence post, dx units right of the hero
    featherOff() { if (feather) feather.out = true; },                                                                  // black bars top and bottom
    raiders(n, fx) { raiders = []; for (let i = 0; i < n; i++) raiders.push({ fx, sc: .62, off: -150 + i * 120, y: 26 + (i % 3) * 14, lo: -330, hi: 240, sp: 150 + Math.random() * 90, dir: i % 2 ? 1 : -1, seed: Math.random() * 6, flip: false, anim: 'run', leave: false }); },   // small helpers running about behind the boss
    raidersLeave() { for (const r of raiders) r.leave = true; },
    endIntro(snap) { barsT = 0; if (!snap) return;                                                      // Skip: jump to the fighting position
      flashA = 0; puffs.length = 0; bubbles.length = 0; shake = 0; freeze = 0; raiders = [];
      for (const a of Object.values(allies)) if (a.arrive) { a.lead = 0; a.fade = null; const r = a.arrive; a.arrive = null; r(); }
      if (enemy) { camX = enemy.wx - ENEMY_X * VIEW; vel = 0; apprStop = null; if (appr) { const r = appr; appr = null; r(); } } },
    clearEnemy() { enemy = null; gone = []; minions = {}; raiders = []; feather = null; puffs.length = 0; bars = barsT = 0; flashA = 0; apprStop = null; bubbles.length = 0; flush(); hero.act = null; hero.x = hero.y = hero.kb = 0; hero.dead = false; hero.hurtT = hero.dodgeT = 0; },
    // ---- allies (Step 3.10a). d = { fx, sc, off, hp, max, arrive }: arrive = run in from the left (resolves when in place), else just appears
    addAlly(slot, d) { const a = allies[slot] = Object.assign(mkF(), { comp: !!d.comp, bolt: !!d.bolt, fade: null, slot, fx: d.fx, sc: d.sc || 1, off: laneOff(slot), dy: laneDy(slot), seed: Math.random() * 6, flash: 0, lead: 0, down: false, downT: 0, arrive: null, leave: null,
        showHp: true, hpNow: d.hp, hpMax: d.max });
      return mkPromise(res => { if (d.arrive) { a.lead = d.bolt ? -1700 : -700; a.arrive = res; } else res(); }); },
    laneOff, laneDy,                                                                                  // how far left of the hero a slot stands (the enemy runs this far past him to reach an ally)
    allyHp(slot, hp, max) { const a = allies[slot]; if (a) { a.hpNow = hp; if (max) a.hpMax = max; } },
    allyDown(slot) { const a = allies[slot]; if (a) { a.act = null; a.down = true; a.downT = 0; a.x = 0; } },
    allyUp(slot) { const a = allies[slot]; if (a) { a.down = false; a.hurtT = 0; } },
    removeComp() { for (const a of Object.values(allies)) if (a.comp) delete allies[a.slot]; },        // the Meadow Companion leaves the scene (run over or he fell)
    removeAllies(how) { return Promise.all(Object.values(allies).filter(a => !a.comp).map(a => how === 'now' ? (delete allies[a.slot], 0) : mkPromise(res => { a.leave = res; a.act = null; a.down = false; })));   // 'now' = gone instantly, else they run off to the left
    },
    heroDie() { hero.act = null; hero.dead = true; hero.deadT = 0; hero.x = hero.y = 0; },
    dodge(who) { if (who === 'hero' && !hero.act) hero.dodgeT = .38; },
    hurt(who, big) { const f = fighter(who); if (!f) return;
      const id = who === 'hero' ? (heroDef.legacy ? null : heroDef.spr) : f.fx; f.hurtD = id && Rig.has(id, 'hurt') ? adur(id, 'hurt') : .3; f.hurtT = f.hurtD; f.kb = big ? 48 : 26; if (who !== 'hero') f.flash = .15; if (big) shake = .2; },
    float(text, color, who, big) { floats.push({ text, color, who, big, t: 0, dx: (Math.random() - .5) * 60, dy: -floats.filter(f => f.t < .3 && f.who === who).length * 36 }); },
    _camp: CAMP_POSES, _camp_t: camp, _allies: allies, _minions: () => minions, _enemy: () => enemy, _allies: () => allies, _gone: () => gone,                // testing/tuning helpers
    _skip(units) { camX += units; },                // testing helper: jump along the street
    resize,
  };
})();
