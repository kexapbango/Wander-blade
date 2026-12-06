// ===== Step 3: PLACEHOLDER run cards (real content comes in Step 4) =====
// Picked on level-up. Picking a card you already have raises its level (max = how many times it can stack).
// f(p) is applied once per card level to the hero's run stats p.
// kind: stat | trigger | adventure | mythic  (icon only for now)
const RARITY = {
  common:    { name:'Common',    color:'#8a97a6', w:55 },
  rare:      { name:'Rare',      color:'#3f8ff0', w:28 },
  epic:      { name:'Epic',      color:'#a55df0', w:12 },
  legendary: { name:'Legendary', color:'#f0a020', w:5 },
  mythic:    { name:'Mythic',    color:'#e8434f', w:0 },   // never rolled in level-up offers: Mythics come only from the black altar (encounters.js, mythPlan)
};
const CARD_POOL = [
  // common: plain stats
  { id:'forager', n:'Light Eater',    r:'common', kind:'adventure', max:3, d:'Steps use 12% less hunger', f:p => p.hungerMul *= .88 },
  { id:'lucky',   n:'Lucky Pouch',    r:'common', kind:'adventure', max:3, d:'+15% coins',       f:p => p.coinMul *= 1.15 },
  // rare: simple effects
  { id:'snack',   n:'Victory Snack',  r:'rare', kind:'trigger', max:3, d:'Heal 6% max HP after each win', f:p => p.killHeal += .06 },
  { id:'scrap',   n:'Scavenger',      r:'rare', kind:'adventure', max:1, d:'+30% scrap from every source', f:p => p.junkMul *= 1.3 },
  // epic: conditions
  { id:'triple',  n:'Third Strike',   r:'epic', kind:'trigger', max:2, d:'Every 3rd attack deals +100% damage', f:p => p.triple += 1 },
  { id:'iron',    n:'Iron Skin',      r:'epic', kind:'trigger', max:2, d:'Damage Reduction: 50% in the first round, 20% for the rest of the fight', at:['Damage Reduction: 50% in the first round, 20% for the rest of the fight', 'Damage Reduction: 75% in the first round, 36% for the rest of the fight'], f:p => { p.isk1 = 1 - (1 - (p.isk1 || 0)) * .5; p.isk2 = 1 - (1 - (p.isk2 || 0)) * .8; } },
  { id:'thorns',  n:'Thorns',         r:'epic', kind:'trigger', max:2, d:'Reflect 40% of damage taken', at:['Reflect 40% of damage taken', 'Reflect 80% of damage taken'],    f:p => p.thorns += .4 },
  { id:'scout',   n:'Scout',          r:'epic', kind:'adventure', max:1, d:'Reveal what ? encounters are', f:p => p.scout = true },
  // legendary: build makers
  { id:'berserk', n:'Berserk',        r:'legendary', kind:'trigger', max:2, d:'+80% ATK while below 50% HP', f:p => p.berserk += .8 },
  { id:'fort',    n:'Fortify',        r:'legendary', kind:'stat',    max:2, d:'+50% hybrid DEF and +30% max HP',  f:p => { cardMod(p, 'def', .5, 'Fortify'); p.maxhp *= 1.3; } },
  { id:'chain',   n:'Chain Combo',    r:'legendary', kind:'trigger', max:2, d:'A combo hit has a 30% chance to hit once more, for 50% damage', at:['A combo hit has a 30% chance to hit once more, for 50% damage', 'A combo hit has a 60% chance to hit once more, for 50% damage'], f:p => { p.chain = (p.chain || 0) + .3; } },
  // mythic: rule changers with a trade-off (once per run)
  { id:'twin',    n:'Twin Blades',    r:'mythic', kind:'mythic', max:1, d:'Attack twice every turn, but take 30% more damage', f:p => { p.hits = 2; p.dmgTaken *= 1.3; } },       // each of the two attacks rolls its own combo
  { id:'glass',   n:'Glass Cannon',   r:'mythic', kind:'mythic', max:1, d:'+120% ATK, but -20% max HP and -10% physical and magical damage blocked', f:p => { cardMod(p, 'atk', 1.2, 'Glass Cannon'); p.maxhp *= .8; blk(p, -.1); } },       // blk runs on both the Physical and the Magical DEF pass
  { id:'bulwark', n:'Bulwark',        r:'mythic', kind:'mythic', max:1, d:'+50% hybrid damage blocked, but you deal 20% less damage', f:p => { blk(p, .5); p.dealMul *= .8; } },
  { id:'endless', n:'Endless Combo',  r:'mythic', kind:'mythic', max:1, d:'+50% combo chance and every combo hit strikes once more for 50% damage, but -30% ATK', f:p => { p.combo += .5; p.comboPlus = .5; cardMod(p, 'atk', -.3, 'Endless Combo'); } },
  { id:'vamp',    n:'Vampire',        r:'mythic', kind:'mythic', max:1, d:'Heal 8% of damage dealt, but -30 Speed', f:p => { p.steal += .08; p.spd -= 30; } },
];
// Damage Reduction (dr) and Resilience (resil) stack MULTIPLICATIVELY (diminishing returns): every source calls stackDR / stackRes; stats() caps each at 80%.
// Evasion and Penetration also stack diminishing (C2c): upgrades first, then every card multiplies in.
const stackDodge = (p, x) => { p.dodge = 1 - (1 - (p.dodge || 0)) * (1 - x); }, stackPen = (p, k, x) => { p[k] = 1 - (1 - (p[k] || 0)) * (1 - x); };
const stackDR = (p, x) => { p.dr = 1 - (1 - (p.dr || 0)) * (1 - x); }, stackRes = (p, x) => { p.resil = 1 - (1 - (p.resil || 0)) * (1 - x); };
const HERO_BASE = { spd:100, threat:1.5, guard:0, maxhp:120, atk:15, def:5, mdef:5, atype:'phys', crit:.05, critDmg:2.0, chpen:0, combo:0, comboMax:1, ppen:0, mpen:0, acc:0, mp:0, vamp:0, resil:0, dr:0, steal:0, killHeal:0, dodge:0, thorns:0, triple:0,
  berserk:0, opening:0, block:0, lastStand:0, swChance:0, swHeal:.5, hits:1, dmgTaken:1, coinMul:1, junkMul:1, chain:0, deadEye:0, parryCtr:0, counterBoost:0, isk1:0, isk2:0, hungerMul:1, scout:false,
  fresh:0, counterStance:0, momentum:0, execute:0, parry:0, overdrive:0, drain:0,
  xpMul:1, feast:0, bounty:0, dawn:0, wayfarer:0, fruitluck:0,
  dealMul:1, comboPlus:0, stepDrain:0, starHalf:0, overclock:0, hourglass:0 };      // Mythic hooks: damage dealt x, extra combo hit, HP lost per step, Starfall's halved rounds, Overclock HP cost, Hourglass   // Step 4 prep: unique-card hooks (0 = off)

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
  wisp:     { n:'Wisp',           r:'common',    trig:{round:1}, mul:.12,       fx:'arcane/arcane-missiles', d:'Every round start: arcane for 12% ATK' },
  rockfall: { n:'Rockfall',       r:'common',    trig:{fight:1}, mul:1,         fx:'earth/rockfall',         d:'Once per fight, in the first round: earth for 100% ATK' },
  siphon:   { n:'Siphon',         r:'common',    trig:{cd:4},  mul:.4, drain:1,  fx:'shadow/soul-drain',      d:'Every 4 rounds: shadow for 40% ATK, healing what it deals' },
  thunderclap:{ n:'Thunderclap',  r:'rare',      trig:{crit:1}, mul:1.2,         fx:'lightning/zap-hit',      d:'On a crit: lightning for 120% ATK' },
  ashwave:  { n:'Ashen Wave',     r:'rare',      trig:{fight:1}, mul:1.5, dot:{pct:.015, n:3}, fx:'fire/fire-ring', d:'Once per fight, in the first round: fire for 150% ATK, then burns for 1.5% of its max HP per round (3 rounds, stacks up to 5)' },
  lastspark:{ n:'Last Spark',     r:'rare',      trig:{low:.5}, mul:1.5, heal:.08, fx:'holy/heal',            d:'Once per fight, below 50% HP: light for 150% ATK, healing 8% of your max HP' },
  starfall: { n:'Starfall',       r:'mythic',    trig:{cd:3},  mul:6, max:1, fx:'arcane/star-fall',      d:'Every 3 rounds: 600% ATK. Your other skills deal half damage in the first 3 rounds of a fight. -10% Spellvamp', extra:p => { p.vamp -= .1; p.starHalf = 3; } },
};
const CARD_NEW = Object.entries(SKILLS).map(([id, s]) => ({ id, n:s.n, r:s.r, kind:'skill', max:s.max || 3, d:s.d,
  f:p => { p.sk = p.sk || {}; p.sk[id] = (p.sk[id] || 0) + 1; if (s.extra) s.extra(p); } })).concat([
  { id:'fresh',   n:'Fresh Legs',     r:'epic',    kind:'stat', max:3, d:'+50% ATK in the first 2 rounds of a fight', at:['+50% ATK in the first 2 rounds of a fight', '+75% ATK in the first 2 rounds of a fight', '+100% ATK in the first 2 rounds of a fight'], fl:(p, lv) => { p.fresh = [.5, .75, 1][lv - 1]; }, f:p => {} },
  { id:'counter', n:'Counter Stance', r:'epic',      kind:'stat', max:1, d:'After a counterattack, your next attack deals +50% damage, and your counterattacks deal 30% more', f:p => { p.counterStance = .5; p.counterBoost = .3; } },
  { id:'momentum',n:'Momentum',       r:'epic',      kind:'stat', max:2, d:'Each attack in a fight deals 9% more than the last (max +90%)', f:p => p.momentum += .09 },
  { id:'execute', n:'Finisher',       r:'epic',      kind:'stat', max:2, d:'+40% damage to an enemy below half HP (Elite 20%, Boss 10%)', at:['+40% damage to an enemy below half HP (Elite 20%, Boss 10%)', '+80% damage to an enemy below half HP (Elite 40%, Boss 20%)'], f:p => p.execute += .4 },
  { id:'parry',   n:'Parry',          r:'epic',      kind:'stat', max:2, d:'+15% evasion; a dodge counterattacks for 50% of your attack', at:['+15% evasion; a dodge counterattacks for 50% of your attack', '+30% evasion; a dodge counterattacks for 50% of your attack'], fl:(p, lv) => { stackDodge(p, .15 * lv); p.parryCtr = .5; }, f:p => {} },
  { id:'dawn',    n:'Fresh Start',    r:'common',  kind:'unique', max:3, d:'At the start of each day, heal 10% max HP', at:['At the start of each day, heal 10% max HP', 'At the start of each day, heal 15% max HP', 'At the start of each day, heal 20% max HP'], fl:(p, lv) => { p.dawn = [.10, .15, .20][lv - 1]; }, f:p => {} },
  { id:'study',   n:'Quick Study',    r:'common',  kind:'unique', max:3, d:'+15% EXP from fights', at:['+15% EXP from fights', '+25% EXP from fights', '+35% EXP from fights'], fl:(p, lv) => { p.xpMul = 1 + [.15, .25, .35][lv - 1]; }, f:p => {} },
  { id:'seconds', n:'Second Helping', r:'common',  kind:'unique', max:3, d:'Eating fruit restores 50% more hunger', at:['Eating fruit restores 50% more hunger', 'Eating fruit restores 75% more hunger', 'Eating fruit restores 100% more hunger'], fl:(p, lv) => { p.feast = [.5, .75, 1][lv - 1]; }, f:p => {} },
  { id:'bounty',  n:'Bounty Hunter',  r:'rare',    kind:'unique', max:3, d:'Elites and bosses pay +50% coins and +50% scrap', at:['Elites and bosses pay +50% coins and +50% scrap', 'Elites and bosses pay +75% coins and +75% scrap', 'Elites and bosses pay +100% coins and +100% scrap'], fl:(p, lv) => { p.bounty = [.5, .75, 1][lv - 1]; }, f:p => {} },
  { id:'wayfarer',n:"Wayfarer's Rhythm", r:'rare', kind:'unique', max:3, d:'Every 5th step costs no hunger', at:['Every 5th step costs no hunger', 'Every 4th step costs no hunger', 'Every 3rd step costs no hunger'], fl:(p, lv) => { p.wayfarer = [5, 4, 3][lv - 1]; }, f:p => {} },
  { id:'fruitluck',n:"Forager's Luck", r:'rare',   kind:'unique', max:3, d:'After a win, 10% chance to find a fruit', at:['After a win, 10% chance to find a fruit', 'After a win, 15% chance to find a fruit', 'After a win, 20% chance to find a fruit'], fl:(p, lv) => { p.fruitluck = [.10, .15, .20][lv - 1]; }, f:p => {} },
  { id:'dtrouble',n:'Double Trouble', r:'mythic',  kind:'unique', max:1, d:'Fights happen twice as often', f:p => {} },                                    // read by planDay() (owned('dtrouble'))
  { id:'brutal',  n:'Brutal Expedition', r:'mythic', kind:'unique', max:1, d:'Fights happen half as often. Enemies have 1.5x stats (Elites 1.2x, bosses unchanged)', f:p => {} },   // read by planDay() and makeEnemy()
  { id:'finaldest',n:'Final Destination', r:'mythic', kind:'unique', max:1, d:'Skip ahead to the first adventure of the final day', f:p => {} },                // read by nextStep(): it jumps, then the card is spent
  { id:'overdrive',n:'Overdrive',     r:'legendary', kind:'unique', max:1, d:'Every 2nd round you get a free extra turn',         f:p => p.overdrive = 2 },
  { id:'borrowed',n:'Borrowed Power', r:'mythic',    kind:'unique', max:1, d:'+200% ATK, but you lose 1% max HP every round and 0.2% with every step. It can kill you', f:p => { cardMod(p, 'atk', 2, 'Borrowed Power'); p.drain += .01; p.stepDrain = .002; } },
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
  { id:'mending',   n:'Mending Light',   r:'common',    kind:'unique', max:3, fx:'holy/heal',         spec:{ trig:{cd:4}, heal:.06 },                      d:'Every 4 rounds: heal 6% max HP', needs:['skill heal'] },
  { id:'chainlight', n:'Chain Lightning', r:'rare',      kind:'skill', max:3, fx:'chain-lightning',   spec:{ trig:{cast:1}, mul:.35 },                     d:'Whenever a skill is cast: lightning for 35% ATK', needs:['trigger: any skill cast (a triggered cast does not count as a cast)'] },
  { id:'vine',      n:'Vine Lash',       r:'rare',      kind:'skill', max:3, fx:'vine-whip',         spec:{ trig:{avoid:1}, mul:.6 },                     d:'On a dodge or block: nature for 60% ATK', needs:['trigger: on dodge or block'] },
  { id:'blizzard',  n:'Blizzard',        r:'epic',      kind:'skill', max:3, fx:'blizzard-vortex',   spec:{ trig:{cd:4}, mul:.8, slow:{k:.06, n:2} },     d:'Every 4 rounds: ice for 80% ATK, slows the boss and its minions', needs:['area hit on boss and minions'] },
  { id:'dshield',   n:'Divine Shield',   r:'epic',      kind:'stat', max:3, fx:'divine-shield',     spec:{ trig:{low:.4}, shield:.25, once:1 },          d:'Once, below 40% HP: shield worth 25% max HP', needs:['shield', 'trigger: HP threshold, once'] },
  { id:'storm',     n:'Storm Caller',    r:'legendary', kind:'skill', max:2, fx:'lightning-strike',  spec:{ trig:{cast:1}, chance:.5, mul:.5 },           d:'Whenever a skill is cast: 50% chance of a free lightning for 50% ATK', needs:['trigger: any skill cast', 'chance on trigger'] },
  { id:'tempest',   n:'Tempest',         r:'legendary', kind:'skill', max:2, fx:'thunderclap',       spec:{ trig:{cd:3}, mul:1.5, resetCd:1 },            d:'Every 3rd round: storm for 150% ATK, resets all cooldowns', needs:['reset cooldowns'] },
  { id:'inferno',   n:'Inferno Ground',  r:'legendary', kind:'skill', max:2, fx:'fire-ring',         spec:{ trig:{round:1}, mul:.4, fireUp:.5 },          d:'Every round start: fire for 40% ATK; your fire damage +50%', needs:['trigger: round start', 'damage school bonus'] },
  { id:'phoenix',   n:'Phoenix Rebirth', r:'legendary', kind:'unique', max:1, fx:'resurrection',      spec:{ trig:{death:1}, once:1, revive:.5, mul:2.5 }, d:'When you would die, revive at 50% HP and blast for 250% ATK. Vanishes after saving you', cons:{ on:'save' }, needs:['revive', 'trigger: on death'] },
  { id:'timestop',  n:'Time Stop',       r:'mythic',    kind:'skill', max:1, fx:'arcane/time-stop',  spec:{ trig:{fight:1}, stun:2, once:1, stunAll:1, zeroSpd:1 }, d:'Once per fight: enemies lose their first 2 turns and have 0 Speed during them. -20% Accuracy' },
  { id:'echo',      n:'Echo',            r:'mythic',    kind:'skill', max:1, fx:'magic-circle-cast', spec:{ passive:1, castTwice:1 },                     d:'The first time each skill is cast in a fight, it casts twice. Basic attacks deal 50% damage in the first 3 rounds' },
  { id:'archmage',  n:'Archmage',        r:'mythic',    kind:'skill', max:1, fx:'mana-burst',        spec:{ passive:1, skillMul:2.5, atkMul:.5 },         d:'Skill damage x2.5, normal attacks -50%', needs:['skill damage multiplier'] },
  { id:'overclock', n:'Overclock',       r:'mythic',    kind:'skill', max:1, fx:'spell-charge',      spec:{ passive:1 },                                  d:'Every turn, a random skill of yours is cast without waiting for its trigger. Each cast costs 2% of your current HP' },
  // ---- unique ----
  { id:'veteran',   n:'Veteran',         r:'epic',    kind:'stat', max:3, d:'+1% ATK per fight won this run (max 100%)', at:['+1% ATK per fight won this run (max 100%)', '+2% ATK per fight won this run (max 100%)', '+3% ATK per fight won this run (max 100%)'],                    needs:['state: fights won this run'] },
  { id:'wellfed',   n:'Well Fed',        r:'rare',      kind:'stat', max:3, d:'+15% ATK above 70 hunger, -15% below 30',                     needs:['state: hunger in the fight'] },
  { id:'pockets',   n:'Heavy Pockets',   r:'rare',      kind:'stat', max:3, d:'+2% ATK and max HP per fruit in the bag (up to 8 fruit)', at:['+2% ATK and max HP per fruit in the bag (up to 8 fruit)', '+3% ATK and max HP per fruit in the bag (up to 8 fruit)', '+4% ATK and max HP per fruit in the bag (up to 8 fruit)'],             needs:['state: fruit in the bag'] },
  { id:'stray',     n:'Stray Companion', r:'rare',      kind:'unique', max:1, d:'A small ally with 25% of your stats joins each fight',               needs:['summon ally from a card'] },
  { id:'underdog',  n:'Underdog',        r:'epic',      kind:'stat', max:3, d:'+25% ATK and DEF against bosses and elites',                  needs:['state: boss/elite flag'] },
  { id:'dice',      n:'Loaded Dice',     r:'epic',      kind:'unique', max:3, d:'Each attack rolls 1-6: a 6 deals triple damage, a 1 misses' },
  { id:'spellblade',n:'Spellblade',      r:'epic',      kind:'stat', max:3, d:'After a skill cast, your next attack deals +50%',             needs:['skills'] },
  { id:'wideoffer', n:'Wide Offer',      r:'legendary', kind:'unique', max:1, d:'Card offers show 4 cards' },
  { id:'slotscroll',n:'Slot Scroll',     r:'legendary', kind:'unique', max:1, instant:1, d:'Choose a card type: it gets 1 more slot for this adventure', cons:{ on:'use' } },
  { id:'fward',     n:'First-Round Ward',r:'epic',      kind:'unique', max:1, d:'You take no damage in the first round of every fight' },
  { id:'fortune',   n:"Fortune's Favourite", r:'legendary', kind:'unique', max:2, d:'+50% coins, 10% of wins give a free card pick',           needs:['free pick after a win'] },
  { id:'clone',     n:'Shadow Clone',    r:'legendary', kind:'unique', max:1, d:'A copy of you with 75% of your stats fights beside you',                             needs:['summon ally from a card'] },
  { id:'deadeye',   n:'Dead Eye',        r:'legendary', kind:'unique', max:1, d:'+50% crit damage and +30% charged arrow damage',                  note:'user: hero-only cards must be BIG; rebuild' },
  { id:'shadowdancer', n:'Shadow Dancer',r:'legendary', kind:'unique', max:1, d:'+20% crit chance; Shadow Step throws more knives and they deal 5% more',                          note:'user: hero-only cards must be BIG; rebuild' },
  { id:'unbreakable', n:'Unbreakable',   r:'legendary', kind:'unique', max:1, d:'+30% max HP and 5 more Iron Resolve stacks',          note:'user: hero-only cards must be BIG; rebuild' },
  // ---- idea pool (the user liked the direction; written by Claude, NOT in the earlier conversation; all unmeasured) ----
  { id:'cointoss',  n:'Coin Toss',       r:'rare',      kind:'stat', max:3, src:'idea', d:'At the start of each fight: heads +50% ATK, tails +50% DEF', needs:['state: fight start roll'] },
  { id:'shieldbash',n:'Shield Bash',     r:'epic',      kind:'stat', max:2, src:'idea', d:'Adds 5% of your Physical DEF and 5% of your Magical DEF to your ATK (10% each at level 2); +30% DEF', needs:[] },
  { id:'lastword',  n:'Last Word',       r:'epic',      kind:'unique', max:3, src:'idea', d:'Once per fight, if you would die: survive at 1 HP and deal all the damage you took this fight', needs:['state: damage taken this fight', 'trigger: on death, once'] },
  { id:'glutton',   n:'Glutton',         r:'rare',      kind:'stat', max:3, src:'idea', d:'Eating fruit also heals 5% of your lost HP and gives +15% ATK for your next 2 fights', needs:['hook: on eat'] },
  { id:'hoarder',   n:'Hoarder',         r:'epic',      kind:'stat', max:3, src:'idea', d:'+1% ATK per 10 coins held (max 30%) and +20% coins from fights', at:['+1% ATK per 10 coins held (max 30%) and +20% coins from fights', '+1% ATK per 10 coins held (max 45%) and +20% coins from fights', '+1% ATK per 10 coins held (max 60%) and +20% coins from fights'], needs:['state: coins held'] },
  { id:'haggler',   n:'Haggler',         r:'common',    kind:'unique', max:3, src:'idea', d:'Shop prices -15%, and merchants give a little extra', needs:['hook: shop and merchant prices'] },
  { id:'trailblazer',n:'Trailblazer',    r:'rare',      kind:'unique', max:3, src:'idea', d:'? nodes are revealed, and a place gives a free reward the first time you enter it', needs:['hook: place node'], note:'overlaps Scout: merge or cut one' },
  { id:'campfire',  n:'Campfire Tales',  r:'rare',      kind:'unique', max:3, src:'idea', d:'Resting heals 30% more and gives +15% ATK for the next fight', needs:['hook: rest'] },
  { id:'reaper',    n:"Reaper's Mark",   r:'mythic',    kind:'unique', max:1, d:'Normal enemies under 25% HP die instantly. Elites and bosses under 25% HP take 50% more damage. Enemies strike first. You take 30% more damage' },
  { id:'hourglass', n:'Hourglass',       r:'mythic',    kind:'unique', max:1, d:"A 3-second hourglass runs in every fight. Sand falls: deal 50% of an enemy's max HP (Elite 30%, boss 20%). Sand sticks: lose 50% of your current HP. Even odds" },
];

// Provisional type for the OLD CARD_POOL cards under the 3-type system (Skill / Unique / Stat; Mythic = event-only). Not read by the game yet.
// Open: Fortify is a pure-stat Legendary, but Stat has no Legendary rarity (give it a twist, or make it an Epic stat). Same question for
// Glass Cannon, Bulwark and Vampire (stat-only mythics).
const CARD_SORT = {
  forager:'unique', lucky:'unique', snack:'unique', scrap:'unique', scout:'unique',
  triple:'skill', iron:'stat', thorns:'stat', berserk:'stat', chain:'stat', fort:'stat',
  twin:'mythic', glass:'mythic', bulwark:'mythic', endless:'mythic', vamp:'mythic',
};


// =====================================================================
// Step 4b, Stage A: CARD FRAMEWORK registry (handoff 9.2). Slots + offers live in adventure.js; this is just the data.
// CARDS_ALL = every card in one list, each with: type (skill/unique/stat), slot (type, or 'mythic' for Mythic rarity), live (does its effect run in the real game yet?).
// Old 23 cards are live. CARD_NEW / CARD_DRAFT are data only until the skill engine (Stage B) and the rest (Stage C) are built, so their f is a no-op here.
// All numbers below are PLACEHOLDERS: balance happens at the end.
// =====================================================================
const SLOT_MAX = { skill: 3, unique: 3, stat: 3 };                 // Mythic has no slot limit (slotMax in adventure.js)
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
const SK_FIRE = new Set(['ember', 'fireball', 'meteor', 'inferno', 'ashwave']);           // fire school (Inferno Ground +50% fire damage)
const skf = (id, fn) => p => { p.sk = p.sk || {}; p.sk[id] = (p.sk[id] || 0) + 1; if (fn) fn(p); };
const sumon = id => p => { (p.summons = p.summons || []).push(id); p.summonLv = p.summonLv || {}; p.summonLv[id] = (p.summonLv[id] || 0) + 1; };
const bagN = () => ((typeof S !== 'undefined' && S && S.bag) || []).reduce((t, s) => t + s.n, 0);
const CARD_FX = {
  ember: skf('ember'), mending: skf('mending'), chainlight: skf('chainlight'), vine: skf('vine'), blizzard: skf('blizzard'), dshield: skf('dshield'),
  storm: skf('storm'), tempest: skf('tempest'), inferno: skf('inferno', p => { p.fireUp = (p.fireUp || 0) + .5; }), phoenix: skf('phoenix'),
  timestop: skf('timestop', p => { p.acc -= .2; }), echo: skf('echo', p => { p.echo = 1; }),
  archmage: skf('archmage', p => { p.skillMul = 2.5; p.atkMul = .5; }), overclock: skf('overclock', p => { p.overclock = .02; }),
  wellfed: p => { const h = S.hunger; if (h > 70) cardMod(p, 'atk', .15, 'Well Fed'); else if (h < 30) cardMod(p, 'atk', -.15, 'Well Fed'); },
  stray: sumon('stray'), clone: sumon('clone'),
  underdog: p => { p.underdog = (p.underdog || 0) + .25; },
  dice: p => { p.dice = 1; },
  spellblade: p => { p.spellblade = (p.spellblade || 0) + .5; },
  wideoffer: () => {},                                                         // 4 cards per offer: read by buildOffer()
  slotscroll: () => {},                                                        // instant card: never stored (see chooseCard)
  fward: p => { p.fward = 1; },                                                // round 1 immunity: read in enemyAttack()
  fortune: p => { p.coinMul *= 1.5; p.freePick = (p.freePick || 0) + .1; },
  cointoss: p => { p.coinToss = (p.coinToss || 0) + 1; },
  lastword: p => { p.lastWord = (p.lastWord || 0) + 1; },
  glutton: p => { p.glutton = (p.glutton || 0) + 1; },
  haggler: p => { p.haggle = (p.haggle || 0) + 1; },
  trailblazer: p => { p.scout = true; p.trailblazer = 1; },
  campfire: p => { p.campfire = (p.campfire || 0) + 1; },
  reaper: p => { p.reaper = 1; p.dmgTaken *= 1.3; },
  hourglass: p => { p.hourglass = 1; },                                       // a 3-second sand countdown every fight: hgStart / hgCheck in adventure.js
  deadeye: p => { p.critDmg += .5; p.deadEye = (p.deadEye || 0) + .3; },                              // Forest Archer: crit damage, charged arrows hit harder
  shadowdancer: p => { p.crit += .2; if (p.shadow) { const s = p.shadow; p.shadow = { lo: s.lo >= 2 ? 3 : 2, hi: 4, mul: s.mul * 1.05 }; } },      // Knife Scout: more Shadow Step knives (a new object: the shared one is never changed)
  unbreakable: p => { p.maxhp *= 1.3; if (p.resolve) p.resolve = Object.assign({}, p.resolve, { max: p.resolve.max + 5 }); },       // Blade Warden
};
// effects that depend on the card's level (called once per card with the level, like the stat families)
const CARD_FL = {
  veteran: (p, lv) => { cardMod(p, 'atk', Math.min(1, ((typeof run !== 'undefined' && run && run.vetWins) || 0) * [.01, .02, .03][lv - 1]), 'Veteran'); },      // run.vetWins = fights won with the card; a higher level re-counts them at the new rate
  pockets: (p, lv) => { const k = 1 + [.02, .03, .04][lv - 1] * Math.min(8, bagN()); cardMod(p, 'atk', k - 1, 'Heavy Pockets'); p.maxhp *= k; },
  hoarder: (p, lv) => { cardMod(p, 'atk', Math.min([.30, .45, .60][lv - 1], Math.floor(((typeof S !== 'undefined' && S && S.coins) || 0) / 10) * .01), 'Hoarder'); p.coinMul *= 1.2; },
  shieldbash: (p, lv) => { p.sbash = .05 * lv; cardMod(p, 'def', .3, 'Shield Bash'); },      // sbash = share of EACH DEF added to ATK as bonus damage
};

// ---- Step 4d-9: PLAIN STAT FAMILIES (common / rare cards, 3 levels each; one card per family, so owning the common one hides the rare one) ----
// Each card reads its level from `fl(p, lv)` (called once per card, not once per level). Values are the share at level 1 / 2 / 3.
// DEF cards add 'damage blocked': total = 1 - (1 - upgrades) x (1 - cards). stats() replays cards twice (p._m = true on the Magical DEF pass).
const blk = (p, x) => { const B = p.def / (p.def + 60), B2 = Math.max(0, 1 - (1 - B) * (1 - x)); p.def = 60 * B2 / (1 - B2); };      // x < 0 lowers the blocked share (never below 0)
const STAT_FAMS = [
  { f:'hp',    n:'Vitality',     c:[5,10,15],  r:[10,20,30], t:v => `+${v}% max HP`,                     ap:(p, v) => p.maxhp *= 1 + v / 100 },
  { f:'atk',   n:'Might',        c:[5,10,15],  r:[10,20,30], t:v => `+${v}% to your highest attack`,     ap:(p, v) => cardMod(p, p.mp > p.atk ? 'mp' : 'atk', v / 100, 'Might') },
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
  CARD_DRAFT.map(c => CARD_FX[c.id] || CARD_FL[c.id] ? Object.assign({}, c, { type: c.kind, live: true, f: CARD_FX[c.id] || (() => {}), fl: CARD_FL[c.id] }) : Object.assign({}, c, { type: c.kind, live: false, f() {} }))
);
CARDS_ALL.forEach(c => { c.slot = c.r === 'mythic' ? 'mythic' : c.type; });
