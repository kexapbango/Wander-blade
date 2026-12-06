// Stat modifier layer: every change to ATK / Magic Power / DEF / MDEF during a fight, from any source, goes through one list.
// Classic script, loaded after js/abilities.js and before js/adventure.js; the functions run only when a fight starts or a stat is read, so it shares the globals of adventure.js (S, run, curP, curSt, stats, ...).
//
// A modifier is { stats: ['atk', 'def', ...], pct: 0.25 | more: 1.5 | add: 5, src: 'Underdog', when?: (p, st) => bool }.
//   add  = flat, or borrowed from another stat (Shield Bash): added to the base first.
//   pct  = a "+X%" bonus (0.25 = +25%): every pct of a stat is summed, then applied once; a nerf is a negative pct.
//   more = an "X% more" multiplier (1.5): each one multiplies on its own, after the pct total.
//   pct / more / add can also be a function (p, st) => number, for a value that moves (Iron Resolve stacks, Shield Bash).
//   convert = { from: ['def', 'mdef'], to: 'atk', rate: 2, share: 1 }: turns the `from` stats into the `to` stat. The target gains rate x share x (the sources after their own percent buffs) in its flat part, so the target's
//     percent buffs scale it; each source then loses `share` of itself (1 = all, down to 0). rate and share can be functions too. A card picks 'atk' or 'mp' for `to` from p.atype, like Shield Bash.
//   when = is it active right now (HP below 50%, the first 2 rounds); checked every time the stat is read.
//   fightOnly: true = ignored by `viewStats` (the pills and the Stats window outside a fight).
// The fight's own copy of your stats (`p`, also `curP`) has ATK / Magic Power / DEF / MDEF as live properties: reading p.atk gives the fight's
// base value with every active modifier applied: (base + flat) x (1 + sum of pct) x each more. The order modifiers were added in does not matter.
// So combat, the ATK / DEF / MDEF pills and the Stats window always read the same number, and a new buff is one addMod line.
// The temporary run effects (events, weather, Glutton, Campfire Tales) come in through addRunMods, and the card stats that say "+X% ATK / DEF" through cardMod / addCardMods, both as "+X%" entries.
// Effects that only change the damage of a hit (Eagle Eye, Momentum, Third Strike, Echo, Archmage...) are not stat changes: they stay in the attack code.
const MOD_STATS = ['atk', 'mp', 'def', 'mdef'];
function modValue(p, st, stat, pre) {       // one stat with every active modifier applied; pre = true: before the conversions take their share away (what a conversion reads)
  let flat = 0, pct = 0, more = 1, keep = 1;
  const val = (x) => typeof x === 'function' ? x(p, st) : x;
  const busy = st.busy || (st.busy = {});      // stats whose conversion gain is being worked out right now (two conversions that feed each other cannot loop)
  for (const m of st.mods) {
    if ((m.when && !m.when(p, st)) || (st.out && m.fightOnly)) continue;
    if (m.stats && m.stats.includes(stat)) {
      if (m.add != null) flat += val(m.add);
      if (m.pct != null) pct += val(m.pct);
      if (m.more != null) more *= val(m.more);
    }
    const c = m.convert; if (!c) continue;
    const share = c.share == null ? 1 : val(c.share);
    if (c.to === stat && !busy[stat]) { busy[stat] = true; for (const f of c.from) flat += val(c.rate) * share * modValue(p, st, f, true); busy[stat] = false; }      // the target gains rate x the source as it was (after the source's own percent buffs), in its flat part
    if (!pre && c.from.includes(stat)) keep *= 1 - share;      // the source loses its share (all of it by default), after everything else
  }
  return Math.max(0, st.base[stat] + flat) * Math.max(0, 1 + pct) * more * Math.max(0, keep);      // never below 0, and never below 0% from nerfs
}
function addMod(p, st, m) {
  if (!st.base) {        // first modifier: remember the starting stats and turn p's four stats into live properties
    st.base = {}; st.mods = [];
    for (const s of MOD_STATS) { st.base[s] = p[s]; Object.defineProperty(p, s, { get: () => modValue(p, st, s), set: v => { st.base[s] = v; }, enumerable: true, configurable: true }); }
  }
  st.mods.push(m); return m;
}
// The buffs of your cards that act on a stat. Called when a fight starts (after Underdog and Coin Toss); viewStats calls it for the display outside a fight.
// The temporary run effects (events, weather, Glutton, Campfire Tales): run.effects = [{ stat: 'atk' | 'def', mult: 1.2, fights: 3, src }]. mult stays the saved format; here it is a "+X%" entry (1.2 = +20%, .85 = -15%), so it adds with every other percent bonus.
// An 'atk' effect raises the attack stat (ATK or Magic Power), a 'def' effect raises both DEFs. They count outside a fight too (the effects last N fights). Other stats (max HP, speed) stay in `stats()`.
const RUN_STATS = { atk: ['atk', 'mp'], def: ['def', 'mdef'] };
function addRunMods(p, st) {
  for (const e of (typeof run !== 'undefined' && run && run.effects) || []) { const s = RUN_STATS[e.stat]; if (s) addMod(p, st, { stats: s, pct: Math.round((e.mult - 1) * 1e6) / 1e6, src: e.src || 'Event' }); }
}
// A card's "+X% ATK / DEF": stats() calls cardMod while it replays the cards (first pass only), addHeroMods turns the list into "+X%" entries.
// stat: 'atk' = the attack stat (ATK and Magic Power), 'mp' = Magic Power only (Might on a mage), 'def' = both DEFs; pct 0.15 = +15%, negative = a nerf.
function cardMod(p, stat, pct, src) { if (!p._m) (p.cm || (p.cm = [])).push({ stat, pct, src }); }
function addCardMods(p, st) {
  for (const m of p.cm || []) addMod(p, st, { stats: m.stat === 'def' ? ['def', 'mdef'] : m.stat === 'mp' ? ['mp'] : ['atk', 'mp'], pct: m.pct, src: m.src });
}
function addHeroMods(p, st) {
  addRunMods(p, st); addCardMods(p, st);
  const A = ['atk', 'mp'];       // the attack stat: ATK, or Magic Power for a mage
  if (p.berserk) addMod(p, st, { stats: A, pct: p.berserk, src: 'Berserk', when: p => !!run && S.hp < p.maxhp * .5 });      // Berserk: +ATK below 50% HP
  if (p.sbash) addMod(p, st, { stats: [p.atype === 'mag' ? 'mp' : 'atk'], add: (p, st) => p.sbash * (modValue(p, st, 'def') + modValue(p, st, 'mdef')), src: 'Shield Bash', fightOnly: true });      // Shield Bash: 5% / 10% of EACH defense (Physical and Magical) is added to ATK (sbash = that share); added before the percent bonuses, so they scale it
  if (p.fresh) addMod(p, st, { stats: A, pct: p.fresh, src: 'Fresh Legs', when: (p, st) => st.t < 2, fightOnly: true });      // Fresh Legs: the first 2 rounds
}
function viewStats(p) {        // your stats as they are shown outside a fight: a copy with the modifiers that count outside a fight (Berserk)
  const q = Object.assign({}, p), st = { out: true, t: 99 }; addHeroMods(q, st); return q;
}
const fightStatsNow = () => curP && curSt && run ? curP : viewStats(stats());      // what the fight uses now (outside a fight: your stats with Berserk)
