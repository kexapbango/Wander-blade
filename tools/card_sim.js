// Measures what each card is worth. Run: node tools/card_sim.js [N] [LV=1] [card ids...]    (e.g. node tools/card_sim.js 1500 1 vamp spark)
// Method: mid-build hero (Archer / Scout / Warden, 3 scenarios), apply the card LV times, report how many points LESS avg HP the hero loses
// (a lost fight counts as 100%). Higher = better. Averaged over the 3 heroes. Noise is about +/-1 point at N=1500.
// Rarity bands are judged on the MEAN of the 3 fights (HP is permanent, so normal fights matter as much as the boss). Utility cards (food, coins, scout, snack) are not measurable here.
const fs = require('fs'), vm = require('vm');
const N = +process.argv[2] || 1500, LV = +process.argv[3] || 1, ONLY = process.argv.slice(4);
const full = fs.readFileSync(__dirname + '/balance_sim.js', 'utf8');
const cut = full.indexOf('arcTable(0, false);');
const mk = "'utf8') + `", i0 = full.indexOf(mk, full.indexOf('cards.js')) + mk.length;
const data = fs.readFileSync(__dirname + '/../js/data.js', 'utf8') + fs.readFileSync(__dirname + '/../js/cards.js', 'utf8');
const head = data + full.slice(i0, cut);
const tail = `
const SC = [['elite d5', () => rp(0, 5, 'elite')()], ['arc2 d6', () => rp(1, 6, 'n')()], ['arc1 boss', () => makeBoss(0)]];
const BAND = { common: [2.5, 4.5], rare: [4.5, 7], epic: [7.5, 10.5], legendary: [11.5, 16], mythic: [17, 30] };   // judged on the MEAN of the 3 fights
const SKIP = ['forager', 'lucky', 'scrap', 'scout', 'snack'];
function lost(h, card, mk) { const p = build(h, BUILDS.mid); if (card) for (let i = 0; i < LV; i++) card.f(p); p.maxhp = Math.round(p.maxhp); let l = 0;
  for (let i = 0; i < N; i++) { const s = { hp: p.maxhp }; l += fight(p, s, mk()) ? Math.max(0, p.maxhp - s.hp) / p.maxhp : 1; } return 100 * l / N; }
const base = {}; for (const h of HS) for (const [sn, mk] of SC) base[h.id + sn] = lost(h, null, mk);
const cards = CARD_POOL.filter(c => !SKIP.includes(c.id)).map(c => Object.assign({ old: true }, c)).concat(CARD_NEW);
console.log('N=' + N + ' LV=' + LV + ': points less HP lost (mid build, avg of 3 heroes)   elite d5 | arc2 d6 | arc1 boss | MEAN   band on MEAN');
for (const c of cards) { if (ONLY.length && !ONLY.includes(c.id)) continue; const row = [];
  for (const [sn, mk] of SC) { let d = 0; for (const h of HS) d += base[h.id + sn] - lost(h, c, mk); row.push(d / HS.length); }
  const b = BAND[c.r], v = (row[0] + row[1] + row[2]) / 3, flag = v < b[0] ? 'LOW ' : v > b[1] ? 'HIGH' : 'ok  ';
  console.log((c.n + (c.old ? '' : ' *')).padEnd(18) + c.r.padEnd(10) + row.map(x => x.toFixed(1).padStart(6)).join(' ') + v.toFixed(1).padStart(7) + '   ' + (b[0] + '-' + b[1]).padEnd(6) + flag); }
console.log('(* = new card, not in the game yet)');
`;
vm.runInNewContext(head + tail, { console, Math, N, LV, ONLY, TUNE: {} });
