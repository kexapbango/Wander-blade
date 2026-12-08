// EXP, card offers, the Cards window and the Card Book. Classic script, shared globals; loaded before adventure.js.

// ---------- EXP + card picks ----------
async function gainXp(x) {
  run.xp += x;
  while (run.xp >= xpNeed(run.lv)) {
    run.xp -= xpNeed(run.lv); run.lv++; GSFX('magic'); Scene.float('LEVEL UP!', '#ffd23f', 'hero', true);
    log('Level ' + run.lv + '!', 'good'); showStats(); await wait(500);
    await chooseCard();
    const p = stats(); heal(p.maxhp * .1, p);
  }
  showStats(); save();
}
// ---------- card framework (Step 4b, Stage A) ----------
// 3 Skill + 3 Unique + 3 Stat slots (Mythic has no limit and comes only from the black altar, see mythPlan in encounters.js). Picking a new card of a full type = Swap.
// Cards are never offered twice: an owned card only gets stronger through an Upgrade card. Skip = a few coins. All numbers are PLACEHOLDERS (balance comes last).
const TYPE_NAME = { skill: 'Skill', unique: 'Unique', stat: 'Stat', mythic: 'Mythic', upgrade: 'Upgrade' };
const cardHero = id => HEROES.find(h => (h.cards || []).includes(id));      // the hero a hero-only card belongs to (HEROES[].cards), or undefined
const owned = id => (run.cards[id] || 0);
const slotCards = s => CARDS_ALL.filter(c => c.slot === s && owned(c.id) > 0);
const slotMax = s => s === 'mythic' ? Infinity : (SLOT_MAX[s] || 0) + ((run.slots || {})[s] || 0);       // Mythic has no slot limit      // Slot Scroll: +1 slot of the type you chose
const SCROLL_TYPES = ['skill', 'unique', 'stat'], scrollFree = () => SCROLL_TYPES.filter(t => !((run.slots || {})[t]));       // [placeholder] at most +1 per type
// Consumables (4d-10): a card with `cons: {on, n}` removes itself when its rule fires. on: 'save' (it saved you), 'use' (picked: instant), 'hit' (you take a hit), 'fight' (n fights won).
// A spent card leaves its slot and cannot be found again this adventure (run.spent).
function consume(id, why) { const c = CARD_BY_ID[id]; if (!c || !owned(id)) return; delete run.cards[id]; (run.spent = run.spent || {})[id] = 1; if (run.cons) delete run.cons[id]; log(`${c.n} is spent${why ? ' (' + why + ')' : ''}.`, 'warn'); updateCardsBtn(); }
function consTick(on) { if (!run) return; for (const id in run.cards) { const c = CARD_BY_ID[id]; if (!c || !c.cons || c.cons.on !== on) continue; if (on === 'fight') { run.cons = run.cons || {}; run.cons[id] = (run.cons[id] == null ? c.cons.n : run.cons[id]) - 1; if (run.cons[id] > 0) continue; } consume(id); } }
const slotFull = s => slotCards(s).length >= slotMax(s);
const upGain = (u, c) => Math.min((UP_TABLE[u] || {})[c.r] || 0, c.max - owned(c.id));
const upTargets = u => CARDS_ALL.filter(c => c.slot !== 'mythic' && !c.cons && owned(c.id) > 0 && upGain(u, c) > 0);
const ALLY_CARDS = ['stray', 'clone'];       // cards that add an ally to summon slot 1: hidden while the Companion holds it (hero + 2 allies at most)
const cardOk = c => !owned(c.id) && !(run.spent || {})[c.id] && !(c.id === 'slotscroll' && !scrollFree().length) && !(run && run.comp && ALLY_CARDS.includes(c.id)) && !(c.id === 'finaldest' && run.day >= daysInArc()) && (c.id !== 'counter' || (S.hero && hero().counters) || owned('parry')) && (c.live || OFFER_INACTIVE) && (!cardHero(c.id) || cardHero(c.id).id === S.hero);
const slotBar = () => ['skill', 'unique', 'stat'].map(s => `${TYPE_NAME[s]} ${slotCards(s).length}/${slotMax(s)}`).join(' · ');
const skipCoins = () => Math.round(6 * (1 + .5 * S.arc));                        // [placeholder] Skip reward
function wpick(list, w) {                                                         // weighted pick, removes the item from list
  const tot = list.reduce((s, c) => s + w(c), 0); let r = Math.random() * tot;
  const i = list.findIndex(c => (r -= w(c)) < 0); return list.splice(i < 0 ? 0 : i, 1)[0];
}
const LEG_PITY = .6, LEG_GUARANTEE = 6;                                            // [placeholder, unmeasured] Legendary pity strength per missed offer; after this many misses the next offer is forced to contain one
function buildOffer(mythicOnly) {
  if (mythicOnly) return CARDS_ALL.filter(c => c.slot === 'mythic' && cardOk(c)).sort(() => Math.random() - .5).slice(0, 3);
  const pity = run.pity || 0, luck = 1 + (run.luck || 0);                         // hidden: pity grows each offer without a Rare+; luck has no source yet
  const pool = CARDS_ALL.filter(c => c.slot !== 'mythic' && cardOk(c));
  const types = ['skill', 'unique', 'stat'].filter(t => pool.some(c => c.slot === t)), allFull = types.every(slotFull);
  const lp = run.lpity || 0;                                                      // Legendary pity: offers in a row without a Legendary
  const rw = r => RARITY[r].w * (RANK[r] >= 1 ? (1 + .25 * pity) * luck : 1) * (r === 'legendary' ? 1 + LEG_PITY * lp : 1);     // [placeholder] Rare+ pity +25% per miss; Legendary pity +60% per miss
  const wt = c => allFull ? 1 : slotFull(c.slot) ? .5 : 1.6;                       // types with free slots show more, full ones less (all full = equal)
  const pickCard = (forceLeg, notType) => {                                        // rarity first (so the number of cards in a rarity does not change its odds), then a card of that rarity; notType = skip that card type
    const P = notType ? pool.filter(c => c.slot !== notType) : pool;
    let rs = ['common', 'rare', 'epic', 'legendary'].filter(r => P.some(c => c.r === r)); if (!rs.length) return null;
    if (forceLeg && rs.includes('legendary')) rs = ['legendary'];
    const r = wpick(rs.map(x => ({ r: x })), o => rw(o.r)).r, own = P.filter(c => c.r === r);
    return pool.splice(pool.indexOf(wpick(own, wt)), 1)[0];
  };
  let up = null;
  const nOwned = CARDS_ALL.filter(c => c.slot !== 'mythic' && owned(c.id)).length, ups = ['common', 'rare', 'epic', 'legendary'].filter(u => upTargets(u).length);
  if (ups.length && Math.random() < Math.min(.45, .04 * nOwned + (['skill', 'unique', 'stat'].some(slotFull) ? .12 : 0))) {   // [placeholder] more often as you own more / a type fills
    const u = wpick(ups.map(r => ({ r })), c => rw(c.r)).r;
    up = { id: 'up_' + u, n: 'Upgrade', r: u, type: 'upgrade', d: 'Choose one of your cards to level up. Stronger rarity upgrades more levels.' };
  }
  const out = [], forceLeg = lp >= LEG_GUARANTEE && !(up && up.r === 'legendary');            // soft guarantee after LEG_GUARANTEE offers without a Legendary
  const nOff = 3 + (owned('wideoffer') ? 1 : 0);                                  // Wide Offer: 4 cards
  while (out.length < (up ? nOff - 1 : nOff) && pool.length) { const c = pickCard(forceLeg && !out.length); if (!c) break; out.push(c); }
  if (!up && out.length >= 2 && out.every(c => c.slot === out[0].slot)) { const o = pickCard(false, out[0].slot); if (o) out[out.length - 1] = o; }      // an offer never holds only one card type
  if (up) out.splice(Math.floor(Math.random() * (out.length + 1)), 0, up);
  run.pity = out.some(c => RANK[c.r] >= 1) ? 0 : pity + 1;
  run.lpity = out.some(c => c.r === 'legendary') ? 0 : lp + 1;
  return out;
}
const CICON = {
  stat: '<svg viewBox="0 0 20 20"><path d="M15 2h3v3L8 15l-3-3zM3 13l4 4-2 1-3-3z"/></svg>',
  skill: '<svg viewBox="0 0 20 20"><path d="M11 1L3 11h6l-1 8 8-10h-6z"/></svg>',
  unique: '<svg viewBox="0 0 20 20"><path d="M10 2c4 3 6 6 6 9a6 6 0 01-12 0c0-3 2-6 6-9z"/></svg>',
  upgrade: '<svg viewBox="0 0 20 20"><path d="M10 2l7 8h-4v8H7v-8H3z"/></svg>',
  mythic: '<svg viewBox="0 0 20 20"><path d="M10 1l2.6 6 6.4.6-4.9 4.3 1.5 6.3L10 15l-5.6 3.2 1.5-6.3L1 7.6 7.4 7z"/></svg>',
};
// ---- card strip: one text strip fixed at the bottom of the screen; tap it to close (Card Book, Your cards, upgrade / replace screens)
function tipShow(ov, html) { const t = $('tipStrip'); t.innerHTML = html + '<small>Tap here to close</small>'; t.scrollTop = 0; t.classList.add('on'); ov.classList.add('tipOn'); }
function tipHide() { $('tipStrip').classList.remove('on'); document.querySelectorAll('.ov.tipOn').forEach(o => o.classList.remove('tipOn')); document.querySelectorAll('.ccard.sel').forEach(x => x.classList.remove('sel')); }
$('tipStrip').onclick = tipHide;
const ROMAN = ['', 'I', 'II', 'III', 'IV'];
// Card text with the level highlight (C2): numbers that change between levels are highlighted like an upgrading stat; c.at = one text per level. from > 0 shows "old → new" for those numbers.
const NUM_RE = /\d+(?:\.\d+)?%?/g;
function cardTxt(c, lv, from) {
  const L = c.at || [c.d], tk = s => String(s).match(NUM_RE) || [], cur = L[Math.min(Math.max(lv, 1), L.length) - 1], old = from && from !== lv ? tk(L[Math.min(Math.max(from, 1), L.length) - 1]) : null;
  const mine = tk(cur), diff = mine.map((x, k) => L.some(o => tk(o)[k] !== x)); let k = 0;
  return kw(String(cur).replace(NUM_RE, m => { const d = diff[k], o = old && old[k]; k++; return d ? uv(o && o !== m ? o + ' → ' + m : m) : m; }));
}
const cardBtn = (c, i, tag, to, from) => {
  const R = RARITY[c.r], t = c.slot === 'mythic' ? 'mythic' : c.type;
  return `<button class="card" data-i="${i}" style="--rc:${R.color}"><span class="cic"><span class="rt">${R.name}</span>${CICON[t]}</span>
    <span class="ctx"><b>${c.n}${tag ? ` <i>${tag}</i>` : ''}</b><span>${c.type === 'upgrade' ? c.d : cardTxt(c, to || 1, from)}</span><em class="ty">${TYPE_NAME[t]}${c.live === false ? ' · effect not built yet' : ''}</em></span></button>`;
};
function chooseCard(opts = {}) {                 // level-up offer (3 cards, maybe one is an Upgrade). opts.mythic = the altar's three Mythic gifts
  const mythic = !!opts.mythic, offer = opts.legUp ? [{ id: 'up_legendary', n: 'Upgrade', r: 'legendary', type: 'upgrade' }] : buildOffer(mythic);       // opts.legUp = a Boss Challenge pick: Legendary Upgrade only if (!offer.length) return Promise.resolve();
  $('cardOv').classList.toggle('mythic', mythic); $('cardOv').classList.add('on'); SFX('open_001');
  return new Promise(res => {
    const done = () => { tipHide(); $('cardOv').classList.remove('on'); showStats(); drawTrack(); save(); res(); };
    const useScroll = () => {         // Slot Scroll: pick a type, +1 slot, the card is never stored
      const f = scrollFree(); $('cardGo').style.display = 'none'; $('cardList').className = ''; $('cardSub').textContent = 'Which type gets a new slot?'; $('cardSkip').style.display = 'none'; $('cardBack').style.display = ''; $('cardBack').onclick = showOffer;
      $('cardList').innerHTML = f.map((t, i) => `<button class="card" data-i="${i}" style="--rc:${RARITY.legendary.color}"><span class="cic">${CICON[t]}</span><span class="ctx"><b>${TYPE_NAME[t]} slot</b><span>${slotCards(t).length}/${slotMax(t)} now</span></span></button>`).join('');
      listen(i => { const t = f[i]; (run.slots = run.slots || {})[t] = 1; GSFX('select'); log(`Slot Scroll: +1 ${TYPE_NAME[t]} slot.`, 'good'); done(); });
    };
    const learn = c => { run.cards[c.id] = 1; GSFX('select'); log('Learned ' + c.n + '.', 'good'); done(); };
    const listen = fn => $('cardList').querySelectorAll('.card').forEach(b => b.onclick = () => fn(+b.dataset.i));
    const showOffer = () => {
      $('cardSub').textContent = mythic ? 'The altar grants a gift. Choose one.' : 'Level ' + run.lv + '! Pick a card.';
      $('cardSlots').textContent = slotBar();
      tipHide(); $('cardGo').style.display = 'none'; $('cardList').className = '';
      $('cardList').innerHTML = offer.map((c, i) => cardBtn(c, i, c.type === 'upgrade' ? '' : c.instant ? 'use' : slotFull(c.slot) ? 'swap' : c.max > 1 ? 'Lv 1/' + c.max : '')).join('');
      $('cardBack').style.display = 'none';
      $('cardSkip').style.display = mythic ? 'none' : ''; $('cardSkip').textContent = `Skip (+${skipCoins()} coins)`;
      $('cardSkip').onclick = () => { gain(skipCoins(), 0); GSFX('coin'); log(`You skip the pick. +${skipCoins()} coins.`, 'muted'); done(); };
      listen(i => { const c = offer[i]; c.type === 'upgrade' ? showTargets(c) : c.instant ? useScroll() : slotFull(c.slot) ? showSwap(c) : learn(c); });
    };
    const sub = (txt, list, tags, fn, ups, extra) => {          // second screen (choose an upgrade target / a card to replace): tiles like Your cards, tap = select + strip, then the button
      tipHide(); $('cardSub').textContent = txt; $('cardSkip').style.display = 'none'; $('cardBack').style.display = ''; $('cardBack').onclick = () => { tipHide(); showOffer(); }; $('cardGo').style.display = ''; $('cardGo').disabled = true; $('cardGo').textContent = ups ? 'Upgrade' : 'Replace';
      const tn = c => TYPE_NAME[c.slot === 'mythic' ? 'mythic' : c.type]; let h = '', last = '', sel = -1;
      list.forEach((c, i) => { if (c.slot !== last) { last = c.slot; h += `<h4>${tn(c)}</h4>`; } h += `<button class="ccard" data-i="${i}" style="--rc:${RARITY[c.r].color}"><b>${c.n}</b><i>${RARITY[c.r].name} · ${tags[i]}</i></button>`; });
      $('cardList').className = 'grid'; $('cardList').innerHTML = h;
      $('cardList').querySelectorAll('.ccard').forEach(b => b.onclick = () => {
        sel = +b.dataset.i; $('cardList').querySelectorAll('.ccard.sel').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); $('cardGo').disabled = false; const c = list[sel];
        tipShow($('cardOv'), `<b>${c.n}</b> · ${RARITY[c.r].name} ${tn(c)}${c.max > 1 ? ` · level ${owned(c.id)}/${c.max}` : ''}<br>${cardTxt(c, ups ? owned(c.id) + upGain(ups, c) : owned(c.id) || 1, ups ? owned(c.id) : 0)}${extra ? `<br><br><b>Replace with:</b> ${extra}` : ''}`);
      });
      $('cardGo').onclick = () => { if (sel >= 0) { tipHide(); fn(list[sel]); } };
    };
    const showTargets = u => {
      const t = upTargets(u.r);
      sub(`Upgrade (${RARITY[u.r].name}): pick a card`, t, t.map(c => `${ROMAN[owned(c.id)]} → ${ROMAN[owned(c.id) + upGain(u.r, c)]}`), c => {
        run.cards[c.id] = owned(c.id) + upGain(u.r, c); GSFX('select'); log(`${c.n} upgraded to ${ROMAN[run.cards[c.id]]}.`, 'good'); done();
      }, u.r);
    };
    const showSwap = n => {
      const old = slotCards(n.slot);
      sub(`${TYPE_NAME[n.slot === 'mythic' ? 'mythic' : n.type]} slots are full. Replace one with ${n.n}:`, old, old.map(c => 'Lv ' + owned(c.id)), async c => {
        if (RANK[c.r] >= 2 && !S.noSwapWarn && !await ask('Replace ' + c.n + '?', `${RARITY[c.r].name} card, level ${owned(c.id)}. It is lost for the rest of this run.`, 'Replace')) return;
        delete run.cards[c.id]; log(c.n + ' replaced.', 'warn'); learn(n);
      }, 0, `<b>${n.n}</b> · ${RARITY[n.r].name}<br>${cardTxt(n, 1)}`);
    };
    if (opts.legUp) { showTargets(offer[0]); $('cardSub').textContent = `Legendary Upgrade ${opts.n || 1}/3: pick a card`; $('cardBack').style.display = 'none'; } else showOffer();
  });
}
// ---- the Cards window (button under the backpack): Stat | Unique | Skill columns, Mythic underneath. Cards past a type's slot count (debug) get a dashed border and the header turns red.
const bySlotRank = (a, b) => RANK[b.r] - RANK[a.r] || a.n.localeCompare(b.n);
const cardTip = c => `<b>${c.n}</b> · ${RARITY[c.r].name} ${TYPE_NAME[c.slot === 'mythic' ? 'mythic' : c.type]}${c.max > 1 ? ` · level ${owned(c.id)}/${c.max}` : ''}<br>${cardTxt(c, owned(c.id) || 1)}${c.at && owned(c.id) && owned(c.id) < c.max ? `<br>Next level: ${cardTxt(c, owned(c.id) + 1)}` : ''}`;
function updateCardsBtn() { $('cardsN').textContent = run ? CARDS_ALL.filter(c => owned(c.id)).length : 0; }
function renderCards() {
  const cols = $('cardsCols'), my = $('cardsMyth'); tipHide();
  if (!run) { cols.innerHTML = ''; my.innerHTML = ''; $('cardsNote').textContent = 'Start a run to collect cards. They only last for one run.'; return; }
  $('cardsNote').textContent = 'Cards last for this run only.';
  const tile = (c, extra) => `<button class="ccard${extra ? ' extra' : ''}" data-id="${c.id}" style="--rc:${RARITY[c.r].color}"><b>${c.n}</b><i>${RARITY[c.r].name}${c.max > 1 ? ' · ' + ROMAN[owned(c.id)] : ''}</i><i class="tl">${TYPE_NAME[c.slot === 'mythic' ? 'mythic' : c.type]}</i></button>`;
  cols.innerHTML = [['stat', 'Stats'], ['unique', 'Unique'], ['skill', 'Skills']].map(([s, nm]) => {
    const l = slotCards(s).sort(bySlotRank), mx = slotMax(s);
    return `<div class="ccol"><h4 class="${l.length > mx ? 'over' : ''}">${nm} ${l.length}/${mx}</h4>${l.map((c, i) => tile(c, i >= mx)).join('') || '<div class="none">empty</div>'}</div>`;
  }).join('');
  my.innerHTML = slotCards('mythic').map(c => tile(c)).join('');
  $('cardsOv').querySelectorAll('.ccard').forEach(b => b.onclick = () => {
    $('cardsOv').querySelectorAll('.ccard.sel').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); tipShow($('cardsOv'), cardTip(CARD_BY_ID[b.dataset.id]));
  });
}
$('cardsBtn').onclick = () => { renderCards(); $('cardsOv').classList.add('on'); SFX('open_001'); };      // a window like the backpack: the run is not paused
$('cardsClose').onclick = () => { tipHide(); $('cardsOv').classList.remove('on'); SFX('close_001'); };

// ---- Card Book (C2): every card; an entry unlocks once you used the card in an adventure (S.book)
function renderBook() {
  const ord = { stat: 0, unique: 1, skill: 2, mythic: 3 }, tl = t => ({ stat: 'Stat', unique: 'Unique', skill: 'Skill', mythic: 'Mythic' })[t];
  const all = CARDS_ALL.slice().sort((x, y) => ord[x.slot] - ord[y.slot] || RANK[x.r] - RANK[y.r] || x.n.localeCompare(y.n)); let last = '', h = '';
  for (const c of all) { if (c.slot !== last) { last = c.slot; h += `<h4>${tl(c.slot)}</h4>`; } const on = S.book[c.id]; h += `<button class="ccard${on ? '' : ' lock'}" data-id="${c.id}" style="--rc:${RARITY[c.r].color}"><b>${on ? c.n : '???'}</b><i>${RARITY[c.r].name}</i></button>`; }
  $('bookList').innerHTML = h; $('bookN').textContent = all.filter(c => S.book[c.id]).length + '/' + all.length; tipHide();
  $('bookList').querySelectorAll('.ccard').forEach(b => b.onclick = () => {
    $('bookList').querySelectorAll('.ccard.sel').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); const c = CARD_BY_ID[b.dataset.id];
    tipShow($('bookOv'), S.book[c.id] ? `<b>${c.n}</b> · ${RARITY[c.r].name} ${tl(c.slot)}${c.max > 1 ? ` · ${c.max} levels` : ''}${cardHero(c.id) ? ` · ${cardHero(c.id).name} only` : ''}<br>${c.at ? c.at.map((x, i) => `${c.at.length > 1 ? 'Level ' + (i + 1) + ': ' : ''}${cardTxt(c, i + 1)}`).join('<br>') : cardTxt(c, 1)}` : 'Not found yet. Use this card in an adventure to unlock it.');
  });
}
$('mBook').onclick = () => { menuClose(); renderBook(); $('bookOv').classList.add('on'); SFX('open_001'); };
$('bookOv').onclick = e => { if (e.target === $('bookOv')) { tipHide(); $('bookOv').classList.remove('on'); } };
$('bookClose').onclick = () => { tipHide(); $('bookOv').classList.remove('on'); SFX('close_001'); };
