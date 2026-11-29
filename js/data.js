// ===== EDIT ME: add stages, enemies, events and cards here =====
// fx = id of a live Spriter rig in js/rigs_creatures.js (add more with tools/pack_rigs.py)
// intro = line shown when you meet it
// def = damage reduction (DEF / (DEF + 60)), combo = chance to attack again in the same turn
const ENEMIES = {
  goblin:  { fx:'goblin', name:'Goblin Thief',  hp:30,  atk:7,  def:2,  combo:.25, xp:8,  coin:3, intro:['A goblin darts out of the bushes.','A sneaky goblin eyes your coin purse.'] },
  satyr:   { fx:'satyr1', name:'Satyr Scout',   hp:42,  atk:8,  def:3,  combo:.15, xp:10, coin:4, intro:['A satyr scout steps out of the bushes.','A horned satyr grins and raises his club.'] },
  satyr2:  { fx:'satyr2', name:'Satyr Raider',  hp:55,  atk:9,  def:4,  combo:.2,  xp:12, coin:5, intro:['A satyr raider charges down the road.','A satyr raider blocks your way.'] },
  satyr3:  { fx:'satyr3', name:'Satyr Brute',   hp:62,  atk:10, def:5,  combo:.15, xp:13, coin:5, intro:['A hulking satyr stomps onto the road.'] },
  orc:     { fx:'orc',    name:'Orc Warrior',   hp:70,  atk:11, def:6,  combo:.1,  xp:14, coin:6, intro:['An orc roars and swings his blade.','An orc warrior bars the road.'] },
  golem:   { fx:'golem1', name:'Stone Golem',   hp:95,  atk:10, def:12, combo:0,   xp:15, coin:7, intro:['The ground shakes. A stone golem!','A mossy golem lumbers into the road.'] },
  golem2:  { fx:'golem2', name:'Rock Golem',    hp:100, atk:11, def:13, combo:0,   xp:16, coin:7, intro:['A rock golem rumbles out of the hills.'] },
  golem3:  { fx:'golem3', name:'Ancient Golem', hp:105, atk:12, def:14, combo:0,   xp:17, coin:8, intro:['An ancient golem wakes up and glares at you.'] },
  ogre:    { fx:'ogre',   name:'Ogre',          hp:110, atk:13, def:8,  combo:.1,  xp:18, coin:8, intro:['An ogre looms over the road.','The ogre sniffs the air and grunts.'] },
};
// scenes = number of encounters in the stage (the last one is always the boss)
// theme = placeholder colours until the arc has its own art in assets/scene/arcN/ (tint recolours arc 1's art)
const STAGES = [
  { name:'Meadow Road', scenes:7, sky:['#8fd3ff','#e4f7ff'], theme:{}, pool:['goblin','satyr','satyr2','satyr3','orc','golem'],
    boss:{ name:'Boar King', fx:'boar', hp:260, atk:13, def:10, combo:.1, xp:120, coin:60 } },
  { name:'Bug Trail',   scenes:8, sky:['#ffc98f','#fff1dd'],
    theme:{ sky:['#ff9f6b','#ffd9a6'], cloud:'#ffe6cc', hills:['#f0bf96','#d9967a'], backTrees:'rgba(150,70,40,.55)', tint:'#ffb47a' }, pool:['goblin','orc','ogre','satyr3'],   // placeholder creatures until arc 2 gets its own
    boss:{ name:'Ogre Chief',      fx:'ogre', sc:1.35, hp:700, atk:20, def:15, combo:.1, xp:200, coin:100 } },
  { name:'Ember Path',  scenes:9, sky:['#c9a0ff','#f1e6ff'],
    theme:{ sky:['#3b1735','#b0405a'], cloud:'#c76078', hills:['#7a2f4c','#55203a'], backTrees:'rgba(80,10,40,.65)', tint:'#d9737f' }, pool:['golem2','golem3','orc','ogre'],   // placeholder creatures until arc 3 gets its own
    boss:{ name:'Stone Colossus',  fx:'golem3', sc:1.45, hp:1200, atk:28, def:20, combo:.15, xp:300, coin:150 } },
]; // after the last stage the list loops with tougher enemies (endless)

// Non-fight encounters: text shown when you reach them
const EVENTS = {
  treasure: ['You found a shiny pile of coins by the road.','Something glitters in the grass. Treasure!'],
  berries:  ['Very hungry, you eat some foraged berries. Delicious!','You rest under a tree and snack on sweet berries.'],
  trap:     ['A rope snaps overhead. Rocks are falling!','You trip a hidden wire. Ouch!'],
  nothing:  ['Just a squirrel. It stares at you, then runs off.','A quiet stretch of road. Birds sing.'],
};

// Cards: r = c(common) / u(rare) / e(epic, boss rewards only). f modifies the run's stats p.
const CARDS = [
  { n:'Sharpened Edge', d:'+20% attack',            r:'c', f:p=>p.atk*=1.2 },
  { n:'Quick Hands',    d:'+15% attack speed',      r:'c', f:p=>p.as*=1.15 },
  { n:'Thick Skin',     d:'+30 max HP and heal 30', r:'c', f:p=>{p.maxhp+=30;p.hp+=30} },
  { n:'Iron Will',      d:'+3 defense',             r:'c', f:p=>p.def+=3 },
  { n:'Lucky Coin',     d:'+25% coins',             r:'c', f:p=>p.coin*=1.25 },
  { n:'Keen Eye',       d:'+8% crit chance',        r:'c', f:p=>p.crit+=.08 },
  { n:'Leech',          d:'Heal 4% of damage dealt',r:'c', f:p=>p.steal+=.04 },
  { n:'Steady Guard',   d:'Perfect-block window +0.08s', r:'u', f:p=>p.perf+=.08 },
  { n:'Spiked Shield',  d:'Block counter +100% dmg',r:'u', f:p=>p.counter+=1 },
  { n:'Second Wind',    d:'Perfect block heals 6 HP', r:'u', f:p=>p.blockHeal+=6 },
  { n:'Skill Mastery',  d:'Skill cooldown -20%',    r:'u', f:p=>p.skCd*=.8 },
  { n:'Big Bang',       d:'Skill damage +50%',      r:'u', f:p=>p.skM*=1.5 },
  { n:'Regeneration',   d:'Regain 1.5 HP per second',r:'u', f:p=>p.regen+=1.5 },
  { n:'Titan Blow',     d:'+60% attack',            r:'e', f:p=>p.atk*=1.6 },
  { n:'Berserker',      d:'+40% attack speed, +15% crit', r:'e', f:p=>{p.as*=1.4;p.crit+=.15} },
  { n:'Fortress',       d:'+80 max HP, +5 defense', r:'e', f:p=>{p.maxhp+=80;p.hp+=80;p.def+=5} },
  { n:'Perfect Form',   d:'Perfect-block window +0.15s, counter x2', r:'e', f:p=>{p.perf+=.15;p.counter+=2} },
  { n:'Storm Skill',    d:'Skill hits 2x and recharges 35% faster', r:'e', f:p=>{p.skM*=2;p.skCd*=.65} },
];
const RAR = { c:['Common','#9aa7b5'], u:['Rare','#4da3ff'], e:['Epic','#c06bff'] };

// Playable heroes (swap them on the Equip tab). base = overrides on HERO_BASE. ranged heroes shoot, the others dash in and strike.
// camp = which camp pose set (CAMP_POSES in scene.js) the hero uses when sitting by the fire, atkAnim = which animation of the rig is the basic attack, proj = projectile look. legacy = the old Kenney hero (no further updates).
const HEROES = [
  { id:'ranger1',  name:'Forest Archer', spr:'ranger1', camp:'ranger', atkAnim:'attack', ranged:true,  proj:'arrow', info:'Ranged · bow',            base:{ maxhp:110, atk:17, def:3, crit:.10 } },
  { id:'ranger2',  name:'Knife Scout',   spr:'ranger2', camp:'ranger', atkAnim:'throw',  ranged:true,  proj:'knife', info:'Ranged · thrown knives', base:{ maxhp:100, atk:13, def:3, crit:.12, combo:.2, dodge:.10 } },
  { id:'ranger3',  name:'Blade Warden',  spr:'ranger3', camp:'ranger', atkAnim:'attack', ranged:false,                info:'Melee · sword',           base:{ maxhp:145, atk:15, def:8 } },
  { id:'wanderer', name:'Old Wanderer',  legacy:true,                    ranged:false,                info:'Melee · legacy hero',     base:{} },
];

// Creatures you can meet on the road or at camp without fighting. Their LOOK says nothing about what they want (that is the point).
// fx = rig id (js/rigs_creatures.js); name = how the log calls them. ENEMIES creatures can show up here too, and any ENEMIES creature can turn out to be an ambusher.
const NPCS = [
  { fx:'seer1',     name:'seer' },     { fx:'alchemist2', name:'alchemist' }, { fx:'oracle1', name:'oracle' }, { fx:'valkyrie1', name:'valkyrie' },
  { fx:'goblin',    name:'goblin' },   { fx:'orc',        name:'orc' },       { fx:'ogre',    name:'ogre' },    { fx:'satyr1',    name:'satyr' },
  { fx:'golem1',    name:'golem' },
];
