// Hero abilities on hooks. An ability is one entry in ABIL: `key` = the field its rank sets on the stats (UP_ABILITY[..].f in data.js), plus a handler per moment.
// combat code in adventure.js calls abil(name, ctx) (sync) or abilA(name, ctx) (async, awaited) at each moment; only abilities whose key is set on `p` run.
// Moments (ctx always holds p, st, e unless noted):
//   fightStart                 once, before round 1
//   roundStart                 top of every round (ctx.turn)
//   beforeAttack               a normal shot, before damage: change ctx.atk / ctx.pen / ctx.charged (ctx.free = a counter shot, ctx.n = shots so far)
//   afterAttack                a shot has landed or missed (ctx.crit, ctx.free)
//   onHit                      after you took a hit
//   onDodge                    after a dodge (async: may counterattack with heroAttack)
//   thornsDealt                after Thorns hit the enemy: ctx.dmg = damage dealt; push healing into ctx.heal
const ABIL = [];
function abilReg(a) { ABIL.push(a); }
function abil(name, ctx) { const p = ctx.p; for (const a of ABIL) if (p[a.key] && a[name]) a[name](ctx); return ctx; }
async function abilA(name, ctx) { const p = ctx.p; for (const a of ABIL) if (p[a.key] && a[name]) await a[name](ctx); return ctx; }
const resolveStack = ctx => { const { p, st } = ctx; if (st.resolve < p.resolve.max) { st.resolve++; setTimeout(() => Scene.float('Resolve x' + st.resolve, '#ffb27f', 'hero'), 250); showAtk(); } };

// Eagle Eye (Forest Archer): every Nth shot is a charged arrow that always crits
abilReg({ key: 'eagle',
  beforeAttack(c) { const p = c.p; if (!c.free && c.n % p.eagle.n === 0) { c.charged = true; c.pen += p.chpen; c.atk *= (1 + p.eagle.mul) * (1 + p.deadEye); Scene.float('Eagle Eye!', '#ffd23f', 'hero'); } } });

// Shadow Step (Knife Scout): after every dodge, 1-4 free counter knives
abilReg({ key: 'shadow',
  async onDodge(c) { const { e, p, st } = c;
    await wait(250); Scene.float('Shadow Step!', '#c9a8ff', 'hero');
    const kn = p.shadow.lo + Math.floor(Math.random() * (p.shadow.hi - p.shadow.lo + 1));
    for (let i = 0; i < kn && alive(e); i++) { if (i) await wait(180); await heroAttack(e, p, st, { mul: p.shadow.mul, counter: true }); }
    st.counter = true; } });

// Iron Resolve (Blade Warden): every hit taken or dodged adds DEF this fight; rank 5 heals from Thorns damage
abilReg({ key: 'resolve',
  fightStart(c) { addMod(c.p, c.st, { stats: ['def', 'mdef'], pct: (p, st) => st.resolve * p.resolve.def, src: 'Iron Resolve' }); },      // each stack adds DEF (both); the stack count lives in st.resolve
  onHit: resolveStack,
  onDodge: resolveStack,
  thornsDealt(c) { if (c.p.resolve.heal) c.heal += Math.max(1, Math.round(c.dmg * c.p.resolve.heal)); } });
