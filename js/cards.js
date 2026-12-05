// ===== Step 3: PLACEHOLDER run cards (real content comes in Step 4) =====
// Picked on level-up. Picking a card you already have raises its level (max = how many times it can stack).
// f(p) is applied once per card level to the hero's run stats p.
// kind: stat | trigger | adventure | mythic  (icon only for now)
const RARITY = {
  common:    { name:'Common',    color:'#8a97a6', w:55 },
  rare:      { name:'Rare',      color:'#3f8ff0', w:28 },
  epic:      { name:'Epic',      color:'#a55df0', w:12 },
  legendary: { name:'Legendary', color:'#f0a020', w:5 },
  mythic:    { name:'Mythic',    color:'#e8434f', w:0 },   // CURRENT code: offered every 5 levels (all 3 choices). PLAN: event-only, see the handoff card spec
};
const CARD_POOL = [
  // common: plain stats
  { id:'forager', n:'Light Eater',    r:'common', kind:'adventure', max:3, d:'Steps use 12% less hunger', f:p => p.hungerMul *= .88 },
  { id:'lucky',   n:'Lucky Pouch',    r:'common', kind:'adventure', max:3, d:'+15% coins',       f:p => p.coinMul *= 1.15 },
  // rare: simple effects
  { id:'snack',   n:'Victory Snack',  r:'rare', kind:'trigger', max:3, d:'Heal 6% max HP after each win', f:p => p.killHeal += .06 },
  { id:'scrap',   n:'Scavenger',      r:'rare', kind:'adventure', max:2, d:'+30% chance of scrap from fights', f:p => p.junkChance += .3 },
  // epic: conditions
  { id:'triple',  n:'Third Strike',   r:'epic', kind:'trigger', max:2, d:'Every 3rd attack deals +100% damage', f:p => p.triple += 1 },
  { id:'iron',    n:'Iron Skin',      r:'epic', kind:'trigger', max:2, d:'First hit you take each fight: -50%, and all damage you take -15%', f:p => { p.ironSkin += .5; stackDR(p, .15); } },
  { id:'thorns',  n:'Thorns',         r:'epic', kind:'trigger', max:2, d:'Reflect 40% of damage taken', at:['Reflect 40% of damage taken', 'Reflect 80% of damage taken'],    f:p => p.thorns += .4 },
  { id:'scout',   n:'Scout',          r:'epic', kind:'adventure', max:1, d:'Reveal what ? encounters are', f:p => p.scout = true },
  // legendary: build makers
  { id:'berserk', n:'Berserk',        r:'legendary', kind:'trigger', max:2, d:'+80% ATK while below 50% HP', f:p => p.berserk += .8 },
  { id:'fort',    n:'Fortify',        r:'legendary', kind:'stat',    max:2, d:'+50% hybrid DEF and +30% max HP',  f:p => { p.def *= 1.5; p.maxhp *= 1.3; } },
  { id:'chain',   n:'Chain Combo',    r:'legendary', kind:'trigger', max:2, d:'Combos can chain 1 more time, +30% combo', f:p => { p.comboMax += 1; p.combo += .3; } },
  // mythic: rule changers with a trade-off (once per run)
  { id:'twin',    n:'Twin Blades',    r:'mythic', kind:'mythic', max:1, d:'Attack twice every turn, but take 10% more damage', f:p => { p.hits = 2; p.dmgTaken *= 1.1; } },
  { id:'glass',   n:'Glass Cannon',   r:'mythic', kind:'mythic', max:1, d:'+140% ATK, but -30% max HP',             f:p => { p.atk *= 2.4; p.maxhp *= .7; } },
  { id:'bulwark', n:'Bulwark',        r:'mythic', kind:'mythic', max:1, d:'Hybrid DEF x5, but -10% ATK',                 f:p => { p.def *= 5; p.atk *= .9; } },
  { id:'endless', n:'Endless Combo',  r:'mythic', kind:'mythic', max:1, d:'+50% combo, combos never stop chaining, but -10% ATK', f:p => { p.combo += .5; p.comboMax = 99; p.atk *= .9; } },
  { id:'vamp',    n:'Vampire',        r:'mythic', kind:'mythic', max:1, d:'Heal 8% of damage dealt, but -20% max HP', f:p => { p.steal += .08; p.maxhp *= .8; } },
];
// Damage Reduction (dr) and Resilience (resil) stack MULTIPLICATIVELY (diminishing returns): every source calls stackDR / stackRes; stats() caps each at 80%.
// Evasion and Penetration also stack diminishing (C2c): upgrades first, then every card multiplies in.
const stackDodge = (p, x) => { p.dodge = 1 - (1 - (p.dodge || 0)) * (1 - x); }, stackPen = (p, k, x) => { p[k] = 1 - (1 - (p[k] || 0)) * (1 - x); };
const stackDR = (p, x) => { p.dr = 1 - (1 - (p.dr || 0)) * (1 - x); }, stackRes = (p, x) => { p.resil = 1 - (1 - (p.resil || 0)) * (1 - x); };
const HERO_BASE = { spd:100, threat:1.5, guard:0, maxhp:120, atk:15, def:5, mdef:5, atype:'phys', crit:.05, critDmg:2.0, chpen:0, combo:0, comboMax:1, ppen:0, mpen:0, acc:0, mp:0, vamp:0, resil:0, dr:0, steal:0, killHeal:0, dodge:0, thorns:0, triple:0,
  ironSkin:0, berserk:0, opening:0, block:0, lastStand:0, swChance:0, swHeal:.5, hits:1, dmgTaken:1, coinMul:1, junkChance:.25, hungerMul:1, scout:false,
  fresh:0, counterStance:0, momentum:0, execute:0, parry:0, overdrive:0, drain:0 };   // Step 4 prep: unique-card hooks (0 = off)

// ===== Step 4 prep: FIRST SET of new cards (NOT in CARD_POOL, so the game does not offer them yet; the sim measures them) =====
// Skills: p.sk = {id: level}; SKILLS[id] says how each one fires. trig: {atk:N} every Nth attack | {cd:N} every N rounds | {crit:1} on a crit.
// mul = share of ATK (magic by default, hits a living minion first, no crit); times = hits per cast; ign = share of DEF/MDEF ignored; drain = share of the damage healed;
// dot = {mul, n}: burn/poison, mul x ATK per round for n rounds; slow = {k, n}: enemy ATK -k for n rounds; stun = enemy skips n turns; up = +share per extra level (default .2); fx = pixelfx id.
const SKILLS = {
  spark:    { n:'Spark',          r:'common',    trig:{atk:3}, mul:.5,            fx:'lightning/zap-hit',      d:'Every 3rd attack: lightning for 50% ATK' },
  frost:    { n:'Frost Shard',    r:'common',    trig:{cd:3},  mul:.4, slow:{k:.06, n:2}, fx:'ice/ice-lance', d:'Every 3 rounds: ice for 40% ATK, enemy ATK -6% for 2 rounds' },
  fireball: { n:'Fireball',       r:'rare',      trig:{atk:3}, mul:.7, dot:{pct:.015, n:3}, fx:'moves/fireball-throw', d:'Every 3rd attack: fire for 70% ATK, then burns for 1.5% of its max HP per round (3 rounds, stacks up to 5)' },
  venom:    { n:'Venom Bloom',    r:'rare',      trig:{cd:3},  dot:{pct:.01, n:4}, fx:'nature/poison-cloud',    d:'Every 3 rounds: poison, 1% of its max HP per round for 4 rounds (stacks up to 5)' },
  meteor:   { n:'Meteor',         r:'epic',      trig:{cd:5},  mul:1.6, stun:1,    fx:'fire/meteor',            d:'Every 5 rounds: 160% ATK fire, the enemy loses its next turn' },
  drain:    { n:'Soul Drain',     r:'epic',      trig:{crit:1}, mul:.5, drain:1,   fx:'shadow/soul-drain',      d:'On a crit: shadow for 50% ATK, healing what it deals' },
  barrage:  { n:'Arcane Barrage', r:'legendary', trig:{atk:2}, mul:.34, times:4,   fx:'arcane/arcane-missiles', d:'Every 2nd attack: 4 missiles for 34% ATK each' },
  starfall: { n:'Starfall',       r:'mythic',    trig:{cd:3},  mul:7, ign:.5, max:1, fx:'arcane/star-fall',      d:'Every 3 rounds: 700% ATK, ignores half of MDEF. -15% max HP', extra:p => { p.maxhp *= .85; } },
};
const CARD_NEW = Object.entries(SKILLS).map(([id, s]) => ({ id, n:s.n, r:s.r, kind:'skill', max:s.max || 3, d:s.d,
  f:p => { p.sk = p.sk || {}; p.sk[id] = (p.sk[id] || 0) + 1; if (s.extra) s.extra(p); } })).concat([
  { id:'fresh',   n:'Fresh Legs',     r:'epic',    kind:'stat', max:3, d:'+40% ATK for the first 2 rounds of a fight',      f:p => p.fresh += .4 },
  { id:'counter', n:'Counter Stance', r:'epic',      kind:'stat', max:3, d:'After you take a hit, your next attack deals +30% and ignores half of the enemy DEF', needs:['per-attack pierce (the sim measures only the +30% part)'], f:p => p.counterStance += .3 },
  { id:'momentum',n:'Momentum',       r:'epic',      kind:'stat', max:2, d:'Each attack in a fight deals 9% more than the last (max +90%)', f:p => p.momentum += .09 },
  { id:'execute', n:'Finisher',       r:'epic',      kind:'stat', max:2, d:'+120% damage to an enemy below half HP; a kill below 25% HP heals you 10% and drops extra coins', needs:['kill-below-25% bonus (the sim measures only the +120% part)'], f:p => p.execute += 1.2 },
  { id:'parry',   n:'Parry',          r:'epic',      kind:'stat', max:2, d:'14% chance to avoid a hit and counter for 100% ATK', f:p => p.parry += .14 },
  { id:'overdrive',n:'Overdrive',     r:'legendary', kind:'unique', max:1, d:'Every 2nd round you get a free extra turn',         f:p => p.overdrive = 2 },
  { id:'borrowed',n:'Borrowed Power', r:'mythic',    kind:'unique', max:1, d:'ATK x3.2, but you lose 4% max HP every round (never kills)', f:p => { p.atk *= 3.2; p.drain += .04; } },
]);

// ===== Step 4a-2: DRAFT cards = RAW DATA ONLY (no `f`, no FX wiring, not offered, not read by the game or the sim) =====
// Every card of the earlier card-design conversation that is not already in CARD_POOL or CARD_NEW. Numbers are the LAST drafted
// numbers and are UNMEASURED (tune with tools/card_sim.js once the engine can run them). Fields: kind 'skill'|'unique'; hero = only
// offered to that hero; max = upgrade levels (new ladder: Common 3, Rare 3, Epic 3, Legendary 2, rule-changers and Mythic 1);
// needs = engine pieces that do not exist yet (to build before the card can run); fx = pixelfx id as drafted (verify against
// pixelfx/docs/CATALOG.md); spec = SKILLS-style fields for skills. Superseded drafts (NOT included): Executioner and Cornered
// (barely trigger -> became Finisher and Parry), Second Helping (duplicate of Victory Snack), Pack Hunter / Pack Leader / Lone Wolf / Doppelganger (need allies or several enemies).
const CARD_DRAFT = [
  // ---- skills ----
  { id:'ember',     n:'Ember',           r:'common',    kind:'skill', max:3, fx:'fireball',          spec:{ trig:{atk:2}, mul:.25 },                      d:'Every 2nd attack: fire for 25% ATK' },
  { id:'mending',   n:'Mending Light',   r:'common',    kind:'skill', max:3, fx:'holy/heal',         spec:{ trig:{cd:4}, heal:.06 },                      d:'Every 4 rounds: heal 6% max HP', needs:['skill heal'] },
  { id:'chainlight', n:'Chain Lightning', r:'rare',      kind:'skill', max:3, fx:'chain-lightning',   spec:{ trig:{cast:1}, mul:.35 },                     d:'Whenever a skill is cast: lightning for 35% ATK', needs:['trigger: any skill cast (a triggered cast does not count as a cast)'] },
  { id:'vine',      n:'Vine Lash',       r:'rare',      kind:'skill', max:3, fx:'vine-whip',         spec:{ trig:{avoid:1}, mul:.6 },                     d:'On a dodge or block: nature for 60% ATK', needs:['trigger: on dodge or block'] },
  { id:'blizzard',  n:'Blizzard',        r:'epic',      kind:'skill', max:3, fx:'blizzard-vortex',   spec:{ trig:{cd:4}, mul:.8, slow:{k:.06, n:2} },     d:'Every 4 rounds: ice for 80% ATK, slows the boss and its minions', needs:['area hit on boss and minions'] },
  { id:'dshield',   n:'Divine Shield',   r:'epic',      kind:'skill', max:3, fx:'divine-shield',     spec:{ trig:{low:.4}, shield:.25, once:1 },          d:'Once, below 40% HP: shield worth 25% max HP', needs:['shield', 'trigger: HP threshold, once'] },
  { id:'storm',     n:'Storm Caller',    r:'legendary', kind:'skill', max:2, fx:'lightning-strike',  spec:{ trig:{cast:1}, chance:.5, mul:.5 },           d:'Whenever a skill is cast: 50% chance of a free lightning for 50% ATK', needs:['trigger: any skill cast', 'chance on trigger'] },
  { id:'tempest',   n:'Tempest',         r:'legendary', kind:'skill', max:2, fx:'thunderclap',       spec:{ trig:{cd:3}, mul:1.5, resetCd:1 },            d:'Every 3rd round: storm for 150% ATK, resets all cooldowns', needs:['reset cooldowns'] },
  { id:'inferno',   n:'Inferno Ground',  r:'legendary', kind:'skill', max:2, fx:'fire-ring',         spec:{ trig:{round:1}, mul:.4, fireUp:.5 },          d:'Every round start: fire for 40% ATK; your fire damage +50%', needs:['trigger: round start', 'damage school bonus'] },
  { id:'phoenix',   n:'Phoenix Rebirth', r:'legendary', kind:'skill', max:1, fx:'resurrection',      spec:{ trig:{death:1}, once:1, revive:.5, mul:2.5 }, d:'When you would die, revive at 50% HP and blast for 250% ATK. Vanishes after saving you', cons:{ on:'save' }, needs:['revive', 'trigger: on death'] },
  { id:'timestop',  n:'Time Stop',       r:'mythic',    kind:'skill', max:1, fx:'arcane/time-stop',  spec:{ trig:{fight:1}, stun:2, once:1 },             d:'Once per fight: the enemy skips 2 turns. Costs 20% max HP', needs:['stun 2 turns', 'trigger: once per fight'], cost:{ maxhp:.2 } },
  { id:'echo',      n:'Echo',            r:'mythic',    kind:'skill', max:1, fx:'magic-circle-cast', spec:{ passive:1, castTwice:1, cdPlus:1 },           d:'Every skill casts twice; cooldowns +1', needs:['double cast (second cast does not retrigger)'] },
  { id:'archmage',  n:'Archmage',        r:'mythic',    kind:'skill', max:1, fx:'mana-burst',        spec:{ passive:1, skillMul:2.5, atkMul:.5 },         d:'Skill damage x2.5, normal attacks -50%', needs:['skill damage multiplier'] },
  { id:'overclock', n:'Overclock',       r:'mythic',    kind:'skill', max:1, fx:'spell-charge',      spec:{ passive:1, cdMul:.5, castCostHp:.05 },        d:'Cooldowns halved; each cast costs 5% of current HP', needs:['cooldown scaling', 'HP cost per cast'] },
  // ---- unique ----
  { id:'veteran',   n:'Veteran',         r:'epic',    kind:'stat', max:3, d:'+1% ATK per fight won this run (max 15%)',                    needs:['state: fights won this run'] },
  { id:'wellfed',   n:'Well Fed',        r:'rare',      kind:'unique', max:3, d:'+15% ATK above 70 hunger, -15% below 30',                     needs:['state: hunger in the fight'] },
  { id:'pockets',   n:'Heavy Pockets',   r:'rare',      kind:'unique', max:3, d:'+2% ATK and max HP per fruit in the bag (max 8)',             needs:['state: fruit in the bag'] },
  { id:'stray',     n:'Stray Companion', r:'rare',      kind:'unique', max:3, d:'A small ally joins each fight (summon slot 1)',               needs:['summon ally from a card'] },
  { id:'underdog',  n:'Underdog',        r:'epic',      kind:'stat', max:3, d:'+25% ATK and DEF against bosses and elites',                  needs:['state: boss/elite flag'] },
  { id:'dice',      n:'Loaded Dice',     r:'epic',      kind:'unique', max:3, d:'Each attack rolls 1-6: a 6 deals triple damage, a 1 misses' },
  { id:'spellblade',n:'Spellblade',      r:'epic',      kind:'stat', max:3, d:'After a skill cast, your next attack deals +50%',             needs:['skills'] },
  { id:'squire',    n:'Squire',          r:'epic',      kind:'unique', max:3, d:'A stronger ally joins each fight (summon slot 1)',            needs:['summon ally from a card'] },
  { id:'wideoffer', n:'Wide Offer',      r:'legendary', kind:'unique', max:1, d:'Card offers show 4 cards' },
  { id:'slotscroll',n:'Slot Scroll',     r:'legendary', kind:'unique', max:1, instant:1, d:'Choose a card type: it gets 1 more slot for this adventure', cons:{ on:'use' } },
  { id:'fward',     n:'First-Round Ward',r:'epic',      kind:'unique', max:1, d:'You take no damage in the first round of every fight' },
  { id:'fortune',   n:"Fortune's Favourite", r:'legendary', kind:'unique', max:2, d:'+50% coins, 10% of wins give a free card pick',           needs:['free pick after a win'] },
  { id:'clone',     n:'Shadow Clone',    r:'legendary', kind:'unique', max:1, d:'A copy of you fights beside you',                             needs:['summon ally from a card'] },
  { id:'deadeye',   n:'Dead Eye',        r:'legendary', kind:'unique', max:2, hero:'archer', d:'Charged arrows also hit minions',                  note:'user: hero-only cards must be BIG; rebuild' },
  { id:'shadowdancer', n:'Shadow Dancer',r:'legendary', kind:'unique', max:2, hero:'scout',  d:'Counter knives can crit',                          note:'user: hero-only cards must be BIG; rebuild' },
  { id:'unbreakable', n:'Unbreakable',   r:'legendary', kind:'unique', max:2, hero:'warden', d:'Iron Resolve stacks last between fights',          note:'user: hero-only cards must be BIG; rebuild' },
  // ---- idea pool (the user liked the direction; written by Claude, NOT in the earlier conversation; all unmeasured) ----
  { id:'cointoss',  n:'Coin Toss',       r:'rare',      kind:'unique', max:3, src:'idea', d:'At the start of each fight: heads +50% ATK, tails +50% DEF', needs:['state: fight start roll'] },
  { id:'shieldbash',n:'Shield Bash',     r:'epic',      kind:'stat', max:3, src:'idea', d:'Adds 20% of your DEF and 20% of your MDEF to your ATK (30% each at level 2, 40% each at level 3); +30% DEF', needs:[], note:'bonus on top of ATK, never instead of it; check stacking with Bulwark / Fortify (DEF cards become damage cards)' },
  { id:'lastword',  n:'Last Word',       r:'epic',      kind:'unique', max:3, src:'idea', d:'Once per fight, if you would die: survive at 1 HP and deal all the damage you took this fight', needs:['state: damage taken this fight', 'trigger: on death, once'] },
  { id:'copycat',   n:'Copycat',         r:'epic',      kind:'unique', max:3, src:'idea', d:'After the boss lands its heavy blow, your next attack deals that blow back', needs:['boss heavy-blow event and damage'], note:'only matters at bosses: dead in normal fights; consider a normal-fight version' },
  { id:'bloodpact', n:'Blood Pact',      r:'legendary', kind:'unique', max:1, src:'idea', d:'Skills have no cooldown or trigger: each round you may cast one for 4% max HP', needs:['skills', 'cast choice rule'], note:'rule-changer, so no upgrades' },
  { id:'glutton',   n:'Glutton',         r:'rare',      kind:'unique', max:3, src:'idea', d:'Eating fruit also heals 10% max HP and gives +15% ATK for your next 2 fights', needs:['hook: on eat'] },
  { id:'hoarder',   n:'Hoarder',         r:'rare',      kind:'unique', max:3, src:'idea', d:'+1% ATK per 50 coins held (max +15%): spending costs you power', needs:['state: coins held'] },
  { id:'haggler',   n:'Haggler',         r:'common',    kind:'unique', max:3, src:'idea', d:'Shop prices -15%, and merchants give a little extra', needs:['hook: shop and merchant prices'] },
  { id:'trailblazer',n:'Trailblazer',    r:'rare',      kind:'unique', max:3, src:'idea', d:'? nodes are revealed, and a place gives a free reward the first time you enter it', needs:['hook: place node'], note:'overlaps Scout: merge or cut one' },
  { id:'campfire',  n:'Campfire Tales',  r:'rare',      kind:'unique', max:3, src:'idea', d:'Resting heals 30% more and gives +15% ATK for the next fight', needs:['hook: rest'] },
  { id:'reaper',    n:"Reaper's Mark",   r:'mythic',    kind:'unique', max:1, d:'Non-boss enemies under 25% HP die instantly; you take +30% damage', cost:{ dmgTaken:1.3 } },
  { id:'hourglass', n:'Hourglass',       r:'mythic',    kind:'unique', max:1, d:'An extra turn every 2nd round; you take +40% damage',         cost:{ dmgTaken:1.4 }, note:'near-duplicate of Overdrive (legendary): keep one, or make this the costly mythic version' },
];

// Provisional type for the OLD CARD_POOL cards under the 3-type system (Skill / Unique / Stat; Mythic = event-only). Not read by the game yet.
// Open: Fortify is a pure-stat Legendary, but Stat has no Legendary rarity (give it a twist, or make it an Epic stat). Same question for
// Glass Cannon, Bulwark and Vampire (stat-only mythics).
const CARD_SORT = {
  forager:'unique', lucky:'unique', snack:'unique', scrap:'unique', scout:'unique',
  triple:'stat', iron:'stat', thorns:'stat', berserk:'stat', chain:'stat', fort:'stat',
  twin:'mythic', glass:'mythic', bulwark:'mythic', endless:'mythic', vamp:'mythic',
};


// =====================================================================
// Step 4b, Stage A: CARD FRAMEWORK registry (handoff 9.2). Slots + offers live in adventure.js; this is just the data.
// CARDS_ALL = every card in one list, each with: type (skill/unique/stat), slot (type, or 'mythic' for Mythic rarity), live (does its effect run in the real game yet?).
// Old 23 cards are live. CARD_NEW / CARD_DRAFT are data only until the skill engine (Stage B) and the rest (Stage C) are built, so their f is a no-op here.
// All numbers below are PLACEHOLDERS: balance happens at the end.
// =====================================================================
const SLOT_MAX = { skill: 3, unique: 3, stat: 3, mythic: 1 };     // [OPEN] mythic slot count is 1 for now (maybe 2 later)
const OFFER_INACTIVE = false;                                      // true = level-up offers may also show cards whose effect isn't built yet (debug list always shows them)
const RANK = { common: 0, rare: 1, epic: 2, legendary: 3, mythic: 4 };
const UP_TABLE = {                                                 // Upgrade card rarity -> { target card rarity: levels gained } (handoff 9.2)
  common:    { common: 1 },
  rare:      { common: 2, rare: 1 },
  epic:      { common: 3, rare: 2, epic: 1 },
  legendary: { common: 3, rare: 3, epic: 2, legendary: 1 },
};
// ---- Step 4b Stage C: effects of the DRAFT cards (f runs once per card level; globals S / run are read when stats() is called) ----
const SK_ALL = Object.assign({}, SKILLS);                                      // every skill definition the engine can cast: the 8 first skills + the drafted skills (their `spec`)
CARD_DRAFT.filter(c => c.spec).forEach(c => { SK_ALL[c.id] = Object.assign({ n: c.n, r: c.r, max: c.max, d: c.d }, c.spec); });
SK_ALL.blizzard.area = true;                                                   // hits the boss and every minion
const SK_FIRE = new Set(['ember', 'fireball', 'meteor', 'inferno']);           // fire school (Inferno Ground +50% fire damage)
const skf = (id, fn) => p => { p.sk = p.sk || {}; p.sk[id] = (p.sk[id] || 0) + 1; if (fn) fn(p); };
const sumon = id => p => { (p.summons = p.summons || []).push(id); p.summonLv = p.summonLv || {}; p.summonLv[id] = (p.summonLv[id] || 0) + 1; };
const bagN = () => ((typeof S !== 'undefined' && S && S.bag) || []).reduce((t, s) => t + s.n, 0);
const CARD_FX = {
  ember: skf('ember'), mending: skf('mending'), chainlight: skf('chainlight'), vine: skf('vine'), blizzard: skf('blizzard'), dshield: skf('dshield'),
  storm: skf('storm'), tempest: skf('tempest'), inferno: skf('inferno', p => { p.fireUp = (p.fireUp || 0) + .5; }), phoenix: skf('phoenix'),
  timestop: skf('timestop', p => { p.maxhp *= .8; }), echo: skf('echo', p => { p.echo = 1; }),
  archmage: skf('archmage', p => { p.skillMul = 2.5; p.atkMul = .5; }), overclock: skf('overclock', p => { p.cdMul = .5; p.castCost = .05; }),
  veteran: p => { p.atk *= 1 + Math.min(.15, .01 * ((typeof run !== 'undefined' && run && run.wins) || 0)); },
  wellfed: p => { const h = S.hunger; if (h > 70) p.atk *= 1.15; else if (h < 30) p.atk *= .85; },
  pockets: p => { const k = 1 + .02 * Math.min(8, bagN()); p.atk *= k; p.maxhp *= k; },
  stray: sumon('stray'), squire: sumon('squire'), clone: sumon('clone'),
  underdog: p => { p.underdog = (p.underdog || 0) + .25; },
  dice: p => { p.dice = 1; },
  spellblade: p => { p.spellblade = (p.spellblade || 0) + .5; },
  wideoffer: () => {},                                                         // 4 cards per offer: read by buildOffer()
  slotscroll: () => {},                                                        // instant card: never stored (see chooseCard)
  fward: p => { p.fward = 1; },                                                // round 1 immunity: read in enemyAttack()
  fortune: p => { p.coinMul *= 1.5; p.freePick = (p.freePick || 0) + .1; },
  cointoss: p => { p.coinToss = (p.coinToss || 0) + 1; },
  shieldbash: p => { p.sbash = (p.sbash || 0) + 1; p.def *= 1.3; },      // sbash = level (share of DEF / MDEF added as bonus damage = .1 + .1 x level)
  lastword: p => { p.lastWord = (p.lastWord || 0) + 1; },
  copycat: p => { p.copycat = (p.copycat || 0) + 1; },
  bloodpact: p => { p.bloodPact = 1; },
  glutton: p => { p.glutton = (p.glutton || 0) + 1; },
  hoarder: p => { p.atk *= 1 + Math.min(.15, Math.floor(((typeof S !== 'undefined' && S && S.coins) || 0) / 50) * .01); },
  haggler: p => { p.haggle = (p.haggle || 0) + 1; },
  trailblazer: p => { p.scout = true; p.trailblazer = 1; },
  campfire: p => { p.campfire = (p.campfire || 0) + 1; },
  reaper: p => { p.reaper = 1; p.dmgTaken *= 1.3; },
  hourglass: p => { p.overdrive = 2; p.dmgTaken *= 1.4; },
};                                                                             // NOT built (stay data-only): deadeye, shadowdancer, unbreakable (the handoff says hero-only cards must be rebuilt BIG first)

// ---- Step 4d-9: PLAIN STAT FAMILIES (common / rare cards, 3 levels each; one card per family, so owning the common one hides the rare one) ----
// Each card reads its level from `fl(p, lv)` (called once per card, not once per level). Values are the share at level 1 / 2 / 3.
// DEF cards add 'damage blocked': total = 1 - (1 - upgrades) x (1 - cards). stats() replays cards twice (p._m = true on the Magical DEF pass).
const blk = (p, x) => { const B = p.def / (p.def + 60), B2 = 1 - (1 - B) * (1 - x); p.def = 60 * B2 / (1 - B2); };
const STAT_FAMS = [
  { f:'hp',    n:'Vitality',     c:[5,10,15],  r:[10,20,30], t:v => `+${v}% max HP`,                     ap:(p, v) => p.maxhp *= 1 + v / 100 },
  { f:'atk',   n:'Might',        c:[5,10,15],  r:[10,20,30], t:v => `+${v}% to your highest attack`,     ap:(p, v) => { if (p.mp > p.atk) p.mp *= 1 + v / 100; else p.atk *= 1 + v / 100; } },
  { f:'defp',  n:'Plating',      c:[3,7,10],   r:[6,13,20],  t:v => `+${v}% physical damage blocked`,    ap:(p, v) => { if (!p._m) blk(p, v / 100); } },
  { f:'defm',  n:'Warding',      c:[3,7,10],   r:[6,13,20],  t:v => `+${v}% magical damage blocked`,     ap:(p, v) => { if (p._m) blk(p, v / 100); } },
  { f:'defh',  n:'Toughness',    c:[2,5,7],    r:[4,9,13],   t:v => `+${v}% hybrid damage blocked`,      ap:(p, v) => blk(p, v / 100) },
  { f:'crit',  n:'Precision',    c:[3,7,10],   r:[6,13,20],  t:v => `+${v}% crit chance`,                ap:(p, v) => p.crit += v / 100 },
  { f:'cdmg',  n:'Brutality',    c:[10,20,30], r:[20,40,60], t:v => `+${v}% crit damage`,                ap:(p, v) => p.critDmg += v / 100 },
  { f:'dodge', n:'Nimble',       c:[3,7,10],   r:[6,13,20],  t:v => `+${v}% evasion`,                    ap:(p, v) => stackDodge(p, v / 100) },
  { f:'acc',   n:'Focus',        c:[3,7,10],   r:[6,13,20],  t:v => `+${v}% accuracy`,                   ap:(p, v) => p.acc += v / 100 },
  { f:'resil', n:'Steadfast',    c:[3,7,10],   r:[6,13,20],  t:v => `+${v}% resilience`,                 ap:(p, v) => stackRes(p, v / 100) },
  { f:'combo', n:'Flurry',       c:[3,7,10],   r:[6,13,20],  t:v => `+${v}% combo chance`,               ap:(p, v) => p.combo += v / 100 },
  { f:'ppen',  n:'Piercing',     c:[5,10,15],  r:[10,20,30], t:v => `+${v}% physical penetration`,       ap:(p, v) => stackPen(p, 'ppen', v / 100) },
  { f:'mpen',  n:'Spellpiercing',c:[5,10,15],  r:[10,20,30], t:v => `+${v}% magical penetration`,        ap:(p, v) => stackPen(p, 'mpen', v / 100) },
  { f:'block', n:'Shieldwall',   c:[5,10,15],  r:[10,20,30], t:v => `+${v}% block chance`,               ap:(p, v) => p.block += v / 100 },
  { f:'dr',    n:'Stoneskin',    c:[10],       r:[20],       t:v => `${v}% less damage taken`,           ap:(p, v) => stackDR(p, v / 100) },
  { f:'steal', n:'Lifesteal',    r:[1,2,3],                  t:v => `Heal ${v}% of basic attack damage`, ap:(p, v) => p.steal += v / 100 },
  { f:'vamp',  n:'Spellvamp',    r:[1,2,3],                  t:v => `Heal ${v}% of skill damage`,        ap:(p, v) => p.vamp += v / 100 },
];
const CARD_FAMS = [];
STAT_FAMS.forEach(F => [['c', 'common'], ['r', 'rare']].forEach(([k, r]) => { const v = F[k]; if (!v) return;
  CARD_FAMS.push({ id:`s_${F.f}_${k}`, n:F.n, r, kind:'stat', fam:F.f, max:v.length, d:F.t(v[0]), at:v.map(F.t), fl:(p, lv) => F.ap(p, v[Math.min(lv, v.length) - 1]) }); }));
const CARDS_ALL = [].concat(
  CARD_FAMS.map(c => Object.assign({}, c, { type: 'stat', live: true })),
  CARD_POOL.map(c => Object.assign({}, c, { type: CARD_SORT[c.id] === 'mythic' ? 'unique' : CARD_SORT[c.id], live: true })),
  CARD_NEW.map(c => Object.assign({}, c, { type: c.kind, live: true })),       // the 8 skills (Stage B) + Fresh Legs, Counter Stance, Momentum, Finisher, Parry, Overdrive, Borrowed Power (Stage C)
  CARD_DRAFT.map(c => CARD_FX[c.id] ? Object.assign({}, c, { type: c.kind, live: true, f: CARD_FX[c.id] }) : Object.assign({}, c, { type: c.kind, live: false, f() {} }))
);
CARDS_ALL.forEach(c => { c.slot = c.r === 'mythic' ? 'mythic' : c.type; });
