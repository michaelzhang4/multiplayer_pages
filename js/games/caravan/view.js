// Spice Caravan table. From top to bottom: the others with their animals, the orders on a rope, the traders under their awnings, my animal with the
// turn sign, and my cards. Everything keeps its place between turns, only the light moves: what is bright can be done now.
// A card that works one way is played by one click. Where there is something to choose, the choice stands in the place of the turn sign, my animal shows
// at once what would come of it, and only the whole action is sent.
import { arrange, clamp, el, render } from '../../core/dom.js';
import { CARDS, ORDERS, SPICES, minus, pieces, plus, tally } from './cards.js';
import { ROOM, canDeliver, canUse, coinAt, raised, times, totals } from './logic.js';
import { CAMP, UP, cardHTML, coinSVG, duneSVG, orderHTML, sheetSVG, skySVG, spiceSVG } from './art.js';
import { STARRED, animalSVG } from './animals.js';
import { createTips } from './tip.js';
import { vet } from './vet.js';
import { cardWords, coinWords, eventWords, goodsWords, orderWords, several } from './words.js';

/** My controls wake up this long after the turn becomes mine: a click aimed at the moment before must not make a move. */
const WAKE_MS = 300;
/** Three ways to lay out the table: the size each was drawn for, and how much one of its units shows. The one that shows most is taken. */
const SHAPES = { tall: [360, 592, 1], wide: [1280, 672, 1.75], flat: [640, 312, 0.9] };
const FLAT = 480; // px: a phone on its side is not higher than this
/** My cards keep their size and their places until I hold more than this. */
const HAND = { tall: 10, wide: 8, flat: 8 };
const KINDS = [0, 1, 2, 3];

export function mount(root, api) {
  const me = api.seat, seats = clamp(api.players?.length ?? 2, 2, 4);
  const others = Array.from({ length: seats - 1 }, (_, i) => (me + 1 + i) % seats); // in the order in which they play after me
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), quick = () => calm.matches;
  const timers = new Set(), air = new Set(); // air: everything that is flying right now
  let state = null, dead = false;
  let awake = false;   // my moves are accepted
  let pressed = false; // they already were when the current press began
  let finger = false;  // it was a finger or a pen that pressed last
  let sent = false, sentAt = -Infinity, alarm = 0;
  /**
   * What I am about to do, not sent yet: { type: 'take' | 'trade' | 'raise' | 'buy' | 'deliver', id, slot, times, ups, pay, drop }
   * `drop` is there as soon as there are too many spices: the kinds of those that stay behind.
   */
  let draft = null;
  let purse = [];      // spices I want to pay with, chosen on my animal: the first is for the first trader, and so on
  let ended = null;    // the open scores

  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!dead) fn(); }, ms); timers.add(t); return t; };
  const name = (seat) => (seat === me ? 'You' : api.players?.[seat]?.name || `Player ${seat + 1}`);
  const mine = () => state.players[me];
  const myTurn = () => !!state && !state.over && state.turn === me && !state.away[me];

  // ------------------------------------------------------------ skeleton

  const tips = createTips({ root, id: `cv-tip-${me}` });

  /** An animal and what it carries. The load lies in a rack of ten: two rows of five. */
  function beast(seat) {
    const picture = el('span', { class: 'cv-picture' }), rack = el('span', { class: 'cv-rack' }, Array.from({ length: ROOM }, () => el('i')));
    return { seat, node: el('span', { class: 'cv-beast' }, picture, rack), picture, rack, load: [], drawn: '' };
  }
  const beasts = Object.fromEntries(Array.from({ length: seats }, (_, seat) => [seat, beast(seat)]));

  const plates = Object.fromEntries(others.map((seat) => {
    const who = el('b', { class: 'cv-name' }), sum = el('span', { class: 'cv-sum', 'data-testid': `points-${seat}` }, '0'), did = el('span', { class: 'cv-did', 'data-testid': `did-${seat}` }), minis = el('span', { class: 'cv-minis' });
    const node = el('button', { class: 'cv-other', type: 'button', 'data-testid': `player-${seat}`, style: { '--c': `var(--p${seat})` }, onclick: () => tips.open(node) },
      el('span', { class: 'cv-who' }, who, sum), el('span', { class: 'cv-walk' }, beasts[seat].node, did), minis);
    tips.set(node, () => aboutPlayer(seat), 'others');
    return [seat, { node, who, sum, did, minis, ids: '' }];
  }));

  const orderRow = el('div', { class: 'cv-orders', role: 'group', 'aria-label': 'Orders' });
  const market = el('div', { class: 'cv-market', role: 'group', 'aria-label': 'Traders' });
  const handBox = el('div', { class: 'cv-hand', role: 'group', 'aria-label': 'Your cards', 'data-testid': 'hand' });
  const verb = (text) => el('span', { class: 'cv-verb', 'aria-hidden': 'true' }, text);
  const verbs = { deliver: verb('Deliver'), buy: verb('Take'), play: verb('Play') };
  const tags = new Map(), stalls = new Map(), hand = new Map(); // by the name of the card: { id, node, … }

  const signText = el('b'), sign = el('div', { class: 'cv-sign', 'data-testid': 'turn' }, signText), mySum = el('span', { class: 'cv-sum', 'data-testid': `points-${me}` }, '0');
  const less = el('button', { class: 'cv-key', type: 'button', 'data-testid': 'less', 'aria-label': 'Once less', onclick: () => step(-1) }, '−');
  const more = el('button', { class: 'cv-key', type: 'button', 'data-testid': 'more', 'aria-label': 'Once more', onclick: () => step(1) }, '+');
  const count = el('b', { class: 'cv-times', 'data-testid': 'times' });
  const picks = KINDS.map((k) => { // one spice and how many of it, or one step up from it
    const many = el('b'), node = el('button', { class: 'cv-key cv-pick', type: 'button', 'data-testid': `pick-${k}`, onclick: () => pick(k) }, el('i', { html: spiceSVG(k) }), el('i', { class: 'cv-up', html: UP + spiceSVG(k + 1) }), many);
    return { node, many };
  });
  const ask = el('div', { class: 'cv-ask', hidden: true, 'data-testid': 'ask' }, less, count, more, picks.map((p) => p.node));
  const back = el('button', { class: 'cv-key cv-back', type: 'button', 'data-testid': 'back', onclick: onBack });
  const go = el('button', { class: 'cv-key cv-go', type: 'button', 'data-testid': 'go', onclick: onGo });
  const myBeast = el('button', { class: 'cv-mine', type: 'button', 'data-testid': `player-${me}`, onclick: onRack }, beasts[me].node);
  tips.set(myBeast, () => aboutPlayer(me), 'me');

  const news = el('p', { class: 'cv-news', role: 'status', 'aria-live': 'polite', 'data-testid': 'news' });
  const dock = el('div', { class: 'cv-dock', 'data-result-dock': '' });
  const book = el('section', { class: 'cv-end', 'aria-label': 'Points', 'data-testid': 'scores', hidden: true });
  const fx = el('div', { class: 'cv-fx', 'aria-hidden': 'true' });
  const table = el('div', { class: 'cv-table' },
    el('section', { class: 'cv-zone cv-others' }, others.map((seat) => plates[seat].node)),
    el('section', { class: 'cv-zone cv-rope' }, verbs.deliver, orderRow),
    el('section', { class: 'cv-zone cv-street' }, verbs.buy, market),
    el('section', { class: 'cv-zone cv-me' }, myBeast, el('div', { class: 'cv-side' }, el('div', { class: 'cv-turn' }, sign, mySum, ask), el('div', { class: 'cv-buttons' }, back, go))),
    el('section', { class: 'cv-zone cv-cards' }, verbs.play, handBox));
  const wrap = el('div', { class: 'g-caravan', 'data-seats': String(seats), 'data-turn': 'none', style: { '--c': `var(--p${me})` } },
    el('div', { class: 'cv-sky', 'aria-hidden': 'true', html: skySVG() }), el('div', { class: 'cv-sand', 'aria-hidden': 'true', html: duneSVG() }), el('div', { class: 'cv-sheet', html: sheetSVG() }), table, book, tips.node, fx, news);
  root.append(wrap);

  // ------------------------------------------------------------ size

  let shape = '';
  function fit() {
    const { width: w, height: h } = wrap.getBoundingClientRect();
    if (!w || !h) return;
    let best = 0, unit = 1;
    for (const [key, [dw, dh, worth]] of Object.entries(SHAPES)) { if (key === 'flat' && h > FLAT) continue; const u = Math.min(w / dw, h / dh); if (u * worth > best) { best = u * worth; shape = key; unit = u; } }
    wrap.dataset.shape = shape;
    wrap.style.setProperty('--u', `${unit}px`);
    fitSign();
    deal();
  }
  /** Long names make the letters on the sign smaller. */
  function fitSign() {
    signText.style.setProperty('--fit', '1');
    const { clientWidth: room, scrollWidth: long } = signText;
    if (room && long > room) signText.style.setProperty('--fit', String(Math.floor((room / long) * 100) / 100));
  }
  /** As many rows as make my cards largest. */
  function deal() {
    const { width: w, height: h } = handBox.getBoundingClientRect(), n = Math.max(HAND[shape] ?? 12, hand.size), style = getComputedStyle(handBox), gapX = parseFloat(style.columnGap) || 0, gapY = parseFloat(style.rowGap) || 0;
    if (!w || !h) return;
    const ways = [1, 2, 3, 4, 5, 6].map((rows) => { const cols = Math.ceil(n / rows); return { cols, cw: (w - gapX * (cols - 1)) / cols, ch: (h - gapY * (rows - 1)) / rows }; });
    let best = { size: 0 };
    for (const { cols, cw, ch } of ways) { const size = Math.min(cw / 57, ch / 82); if (size > best.size) best = { size, cols, cw: Math.min(cw, ch * 0.9), ch: Math.min(ch, cw * 1.55) }; }
    // With very many cards they may be slim, as long as a finger can hit them. Then only two spices lie side by side (see style.css), and stay large enough to be told apart.
    if (best.size < 0.95) for (const { cols, cw, ch } of ways) { const size = cw >= 34 && ch > cw * 2 ? Math.min(cw / 39, ch / 110) : 0; if (size > best.size) best = { size, cols, cw, ch: Math.min(ch, cw * 2.8) }; }
    handBox.style.setProperty('--cols', String(best.cols));
    handBox.style.setProperty('--cw', `${Math.floor(best.cw * 10) / 10}px`);
    handBox.style.setProperty('--ch', `${Math.floor(best.ch * 10) / 10}px`);
  }
  const watch = new ResizeObserver(fit);
  watch.observe(wrap);
  document.fonts?.ready.then(() => { if (!dead) fitSign(); }); // the letters may come after the table

  // ------------------------------------------------------------ the card with the full text

  const line = (text, cls = '') => el('p', { class: cls }, text);
  const face = (cls, html) => el('span', { class: `cv-card ${cls}`, 'aria-hidden': 'true', html });
  const faceOf = (id, cls = '') => face(`is-${CARDS[id].kind} ${cls}`, cardHTML(id));

  function aboutCard(id, extra = []) {
    const card = CARDS[id];
    return [el('div', { class: 'cv-big' }, faceOf(id)), el('div', { class: 'cv-text' }, line(`${cardWords(id)}.`, 'cv-lead'),
      card.kind === 'raise' && el('p', { class: 'cv-chain' }, KINDS.map((k) => [k > 0 && el('i', { html: UP }), el('span', { html: spiceSVG(k) })])), extra)];
  }
  function aboutTrader(id) {
    const slot = state.row.findIndex((c) => c.id === id);
    if (slot < 0) return null;
    const { on } = state.row[slot];
    const { spices } = mine(), choice = myTurn() && slot > 0 && pieces(spices) >= slot && spices.filter(Boolean).length > 1;
    return aboutCard(id, [line(slot ? `Costs ${several(slot, 'spice')}, one on each trader before it.` : 'Costs nothing.'), choice && line(finger ? 'Tap a spice to change it.' : 'Click your spices to choose them.'),
      pieces(on) > 0 && line(`With it you get ${goodsWords(on)}.`)]);
  }
  function aboutOrder(id) {
    const slot = state.orders.indexOf(id);
    if (slot < 0) return null;
    const coin = coinAt(state.coins, slot), left = state.coins[coin === 3 ? 0 : 1], { need, points } = ORDERS[id], lack = need.map((n, k) => Math.max(0, n - mine().spices[k]));
    return [el('div', { class: 'cv-big' }, face('cv-paper', orderHTML(id))), el('div', { class: 'cv-text' },
      line(`${several(points, 'point')} for ${goodsWords(need)}.`, 'cv-lead'),
      coin > 0 && el('p', { class: 'cv-with' }, el('span', { html: coinSVG(coin) }), `With a ${coinWords(coin)}. ${left} left.`),
      line(pieces(lack) ? `You need ${goodsWords(lack)} more.` : 'You have all of it.'))];
  }
  function aboutPlayer(seat) {
    const p = state.players[seat], t = totals(p), has = p.done.length;
    return [el('div', { class: 'cv-text' },
      el('p', { class: 'cv-lead' }, el('b', { class: 'cv-name' }, name(seat)), `: ${several(t.orders + t.coins, 'point')}`),
      line(`${has} of ${state.goal} orders${has ? `, ${several(t.orders, 'point')}` : ''}. ${t.coins ? `${several(t.coins, 'point')} in coins. ` : ''}${t.spices ? `${several(t.spices, 'more point', 'more points')} for spices at the end.` : ''}`),
      seat !== me && el('div', { class: 'cv-all' }, p.cards.map((c) => faceOf(c.id, c.used ? 'is-used' : ''))), // mine lie on the table
      has > 0 && el('div', { class: 'cv-all cv-papers' }, p.done.map((o) => el('span', { class: 'cv-card cv-paper', 'aria-hidden': 'true' }, el('span', { html: orderHTML(o.id), class: 'cv-fill' }), o.coin ? el('span', { class: 'cv-coins', html: coinSVG(o.coin) }) : null))))];
  }

  // ------------------------------------------------------------ painting

  const rect = (node) => node.getBoundingClientRect();
  const lit = (node, on) => { node.classList.toggle('is-lit', on); node.setAttribute('aria-disabled', String(!on)); };

  function paintSign() {
    const { over, turn, away, finale } = state, on = !over && !away[turn], last = finale !== null ? 'last ' : '', who = name(turn);
    wrap.dataset.turn = !on ? 'none' : turn === me ? 'me' : 'other';
    sign.style.setProperty('--c', `var(--p${turn})`);
    const text = over ? '' : !on ? 'Nobody is here' : turn === me ? `Your ${last}turn` : [...who].length > 12 ? who : `${who}'s ${last}turn`; // a very long name stands alone
    if (signText.textContent !== text) { signText.textContent = text; fitSign(); }
    for (let seat = 0; seat < seats; seat++) root.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark: on && seat === turn ? 'turn' : null, label: on && seat === turn ? (seat === me ? 'your turn' : 'their turn') : '' } }));
  }

  /** The animal with its cloth: a star for every order, as many places as begin the end. */
  function paintBeast(seat, done) {
    const b = beasts[seat], key = `${state.goal}:${done}`;
    if (b.drawn !== key) { b.drawn = key; b.picture.innerHTML = animalSVG(seat, { goal: state.goal, done }); }
  }
  const points = (seat) => { const t = totals(state.players[seat]); return t.orders + t.coins; };
  const didHTML = (e) => (!e ? '' : e.type === 'rest' ? `<span class="cv-card is-camp">${CAMP}</span>` : e.type === 'deliver' ? `<span class="cv-card cv-paper">${orderHTML(e.order)}</span>` : e.card ? `<span class="cv-card is-${CARDS[e.card].kind}${e.type === 'buy' ? ' is-bought' : ''}">${cardHTML(e.card)}</span>` : '');

  function paintOthers() {
    for (const seat of others) {
      const p = state.players[seat], { node, who, did, minis } = plates[seat], gone = state.away[seat], ids = p.cards.map((c) => c.id + (c.used ? '*' : '')).join();
      who.textContent = name(seat);
      node.classList.toggle('is-on', !state.over && state.turn === seat && !gone);
      node.classList.toggle('is-away', gone);
      node.setAttribute('aria-label', `${name(seat)}${gone ? ', away' : ''}. ${several(points(seat), 'point')}, ${p.done.length} of ${state.goal} orders. ${pieces(p.spices) ? `Carries ${goodsWords(p.spices)}` : 'Carries nothing'}`);
      const html = didHTML(p.did);
      if (did.dataset.html !== html) { did.dataset.html = html; did.innerHTML = html; }
      if (plates[seat].ids !== ids) { plates[seat].ids = ids; render(minis, p.cards.map((c) => faceOf(c.id, c.used ? 'is-used' : ''))); minis.style.setProperty('--many', String(p.cards.length)); minis.style.setProperty('--half', String(Math.ceil(p.cards.length / 2))); }
    }
  }

  function paintOrders() {
    const open = myTurn(), have = mine().spices;
    for (const [id, t] of tags) if (!state.orders.includes(id)) { t.node.remove(); tags.delete(id); }
    state.orders.forEach((id, slot) => {
      let t = tags.get(id);
      if (!t) {
        const coin = el('span', { class: 'cv-coins' }), paper = el('span', { class: 'cv-fill', html: orderHTML(id) });
        const node = el('button', { class: 'cv-card cv-paper cv-tag', type: 'button', onclick: (ev) => onOrder(ev, id) }, paper, coin);
        tips.set(node, () => aboutOrder(id), 'orders');
        t = { id, node, coin, spices: [...paper.querySelectorAll('.cv-spice')] };
        tags.set(id, t);
      }
      const worth = coinAt(state.coins, slot);
      if (t.worth !== worth) { t.worth = worth; t.coin.innerHTML = coinSVG(worth); }
      t.node.dataset.testid = `order-${slot}`;
      const can = canDeliver(have, id);
      lit(t.node, open && can);
      t.node.classList.toggle('is-ready', can);
      t.node.setAttribute('aria-label', `${can ? 'Deliver' : 'Order'}: ${orderWords(id, worth)}`);
      // What I already have of it is there in full, the rest is pale.
      const left = [...have];
      ORDERS[id].need.flatMap((n, k) => Array(n).fill(k)).forEach((k, i) => t.spices[i]?.classList.toggle('is-lacking', left[k]-- <= 0));
    });
    arrange(orderRow, state.orders.map((id) => tags.get(id).node));
    verbs.deliver.classList.toggle('is-lit', open && state.orders.some((id) => canDeliver(have, id)));
  }

  function paintMarket() {
    const open = myTurn(), rich = pieces(mine().spices), ids = state.row.map((c) => c.id);
    for (const [id, t] of stalls) if (!ids.includes(id)) { t.node.remove(); stalls.delete(id); }
    state.row.forEach((c, slot) => {
      let t = stalls.get(c.id);
      if (!t) {
        const awning = el('span', { class: 'cv-awning' }), on = el('span', { class: 'cv-on' }), token = el('span', { class: 'cv-token', hidden: true });
        const node = el('button', { class: 'cv-stall', type: 'button', onclick: (ev) => onTrader(ev, c.id), onpointerenter: (ev) => { if (ev.pointerType === 'mouse') preview(c.id); }, onpointerleave: () => preview(null), onfocus: () => preview(c.id), onblur: () => preview(null) }, awning, faceOf(c.id), on, token);
        tips.set(node, () => aboutTrader(c.id), 'traders');
        t = { id: c.id, node, awning, on, token, pays: null, lies: '' };
        stalls.set(c.id, t);
      }
      if (t.slot !== slot) { t.slot = slot; render(t.awning, slot ? Array.from({ length: slot }, () => el('i')) : 'Free'); }
      const lies = c.on.join();
      if (t.lies !== lies) { // one by one as long as they can be told apart, then each kind with its number
        t.lies = lies;
        const many = pieces(c.on), few = many <= 4;
        t.on.innerHTML = c.on.map((n, k) => (few ? spiceSVG(k).repeat(n) : n ? `<i>${spiceSVG(k)}<b>${n}</b></i>` : '')).join('');
        t.on.dataset.look = few ? `n${many}` : `k${c.on.filter((n) => n).length}`;
      }
      t.node.dataset.testid = `trader-${slot}`;
      t.node.dataset.card = c.id;
      lit(t.node, open && rich >= slot);
      t.node.setAttribute('aria-label', `${slot ? `Take for ${several(slot, 'spice')}` : 'Take, free'}: ${cardWords(c.id)}${pieces(c.on) ? `. With ${goodsWords(c.on)}` : ''}`);
    });
    arrange(market, ids.map((id) => stalls.get(id).node));
    verbs.buy.classList.toggle('is-lit', open && ids.length > 0);
  }

  function paintHand() {
    const { cards, spices } = mine(), open = myTurn(), before = hand.size;
    for (const [id, c] of hand) if (!cards.some((x) => x.id === id)) { c.node.remove(); hand.delete(id); }
    cards.forEach(({ id, used }, i) => {
      let c = hand.get(id);
      if (!c) {
        const node = el('button', { class: `cv-card is-${CARDS[id].kind}`, type: 'button', html: cardHTML(id), onclick: (ev) => onCard(ev, id) });
        tips.set(node, () => aboutCard(id, hand.get(id)?.used ? [line('Used. It comes back when you rest.')] : []), 'hand');
        c = { id, node };
        hand.set(id, c);
      }
      c.used = used;
      c.node.dataset.testid = `card-${i}`;
      c.node.dataset.card = id;
      c.node.classList.toggle('is-used', used);
      c.node.classList.toggle('is-drafted', draft?.id === id && !draft.type.startsWith('b'));
      lit(c.node, open && !used && canUse(spices, id));
      c.node.setAttribute('aria-label', `${used ? 'Used' : 'Play'}: ${cardWords(id)}`);
    });
    arrange(handBox, cards.map((c) => hand.get(c.id).node));
    if (hand.size !== before) deal();
    verbs.play.classList.toggle('is-lit', open && cards.some((c) => !c.used && canUse(spices, c.id)));
  }

  function paintButtons() {
    const { type } = draft ?? {}, waits = !!draft?.sent, open = myTurn() && !sent;
    back.textContent = draft && !waits ? 'Back' : 'Take back';
    lit(back, draft ? !waits : state.undo && !sent);
    const dropping = draft?.drop?.length;
    go.textContent = !draft || waits ? 'Rest' : dropping ? `Leave ${dropping}` : { trade: 'Trade', raise: 'Raise', buy: 'Take', deliver: 'Deliver' }[type];
    go.classList.toggle('is-now', !!draft && !waits);
    lit(go, draft ? !waits && (type !== 'raise' || !!dropping || draft.ups.length > 0) : open && mine().cards.some((c) => c.used));
  }

  /** The choice that belongs to what I am doing stands where the turn sign was. */
  function paintAsk() {
    const type = !draft || draft.sent ? null : draft.drop?.length ? 'drop' : draft.type === 'buy' && draft.pay.length ? 'pay' : draft.type === 'trade' || draft.type === 'raise' ? draft.type : null;
    ask.hidden = !type;
    wrap.dataset.ask = type ?? 'none';
    for (const node of [less, count, more]) node.hidden = type !== 'trade';
    if (type === 'trade') { count.textContent = `×${draft.times}`; lit(less, draft.times > 1); lit(more, draft.times < draft.most); }
    const load = type === 'raise' ? raised(mine().spices, draft.ups) : type === 'drop' ? afterwards() : mine().spices, chosen = tally(type === 'drop' ? draft.drop : type === 'pay' ? draft.pay : []);
    picks.forEach(({ node, many }, k) => {
      node.hidden = !type || type === 'trade' || (type === 'raise' ? k > 2 : !load[k]);
      if (node.hidden) return;
      many.textContent = chosen[k] ? String(chosen[k]) : '';
      node.classList.toggle('is-chosen', chosen[k] > 0);
      lit(node, type === 'raise' ? load[k] > 0 && draft.ups.length < CARDS[draft.id].steps : load[k] > chosen[k] && chosen[k] < pieces(chosen));
      node.setAttribute('aria-label', type === 'raise' ? `Raise ${SPICES[k]} to ${SPICES[k + 1]}` : `${type === 'pay' ? 'Pay with' : 'Leave'} ${SPICES[k]}, ${chosen[k]} so far`);
    });
  }

  // ------------------------------------------------------------ what lies on an animal

  const WIDE = 5; // places side by side. With more than ten spices, for the moment in which I have too many, they move together
  const wideOf = (n) => Math.max(WIDE, Math.ceil(n / 2));
  function placeOf(b, i) {
    const box = rect(b.rack), wide = wideOf(b.load.length), w = box.width / wide, h = box.height / 2;
    return { left: box.left + (i % wide) * w, top: box.top + Math.floor(i / wide) * h, width: w, height: h };
  }
  /**
   * Changes what an animal carries. `to`: where the spices fly that leave, `from`: where the new ones come from, both get (kind, number, all that leave).
   * Without them they go and appear on the spot. `after`: how long the new ones wait. `still`: nothing has happened, the table is only shown.
   */
  function carry(seat, next, { to = null, from = null, at = 0, after = 0, gap = 60, ms = 560, still = false } = {}) {
    const b = beasts[seat], gone = [], came = [];
    for (const k of KINDS) {
      const have = b.load.filter((p) => p.kind === k);
      for (const p of have.slice(next[k])) { gone.push({ kind: k, box: rect(p.node) }); p.node.remove(); }
      b.load = b.load.filter((p) => p.kind !== k || p.node.isConnected);
      for (let i = have.length; i < next[k]; i++) { const p = { kind: k, node: el('span', { class: 'cv-piece', html: spiceSVG(k), 'data-kind': k }) }; came.push(p); b.load.push(p); }
    }
    b.load.sort((x, y) => x.kind - y.kind);
    const wide = wideOf(b.load.length);
    b.rack.style.setProperty('--wide', String(wide));
    b.load.forEach((p, i) => { p.node.style.setProperty('--x', String(i % wide)); p.node.style.setProperty('--y', String(Math.floor(i / wide))); });
    b.rack.append(...came.map((p) => p.node));
    if (still) return;
    if (quick()) { for (const p of came) flash(p.node); return; }
    if (to) gone.forEach((g, i) => fly({ html: spiceSVG(g.kind), from: g.box, to: to(g.kind, i), delay: at + i * gap, ms, fade: 0.2 }));
    came.forEach((p, i) => {
      const start = from?.(p.kind, i, gone);
      if (!start) return void p.node.animate([{ scale: 0.4, opacity: 0 }, { scale: 1.12, opacity: 1, offset: 0.7 }, { scale: 1 }], { duration: 260, delay: after, fill: 'backwards', easing: 'ease-out' });
      fly({ html: spiceSVG(p.kind), from: start, to: placeOf(b, b.load.indexOf(p)), delay: after + i * gap, ms, hide: true, land: awaited(p.node) });
    });
  }

  /** What I would have after my draft, before anything stays behind. */
  function afterwards() {
    const { spices } = mine();
    if (!draft) return spices;
    const { type, id, slot } = draft, card = CARDS[id];
    if (type === 'take') return plus(spices, card.get);
    if (type === 'trade') return plus(minus(spices, card.give, draft.times), card.get, draft.times);
    if (type === 'raise') return raised(spices, draft.ups);
    if (type === 'buy' && draft.drop) return plus(minus(spices, tally(draft.pay)), state.row[slot].on);
    return spices;
  }
  /** My animal shows my draft: what I would carry, and which of it I would pay or leave behind. */
  function paintLoad(how) {
    carry(me, afterwards(), how);
    const dropping = !!draft?.drop?.length, out = tally(dropping ? draft.drop : draft?.type === 'buy' ? draft.pay : draft ? [] : purse);
    const seen = [0, 0, 0, 0], of = tally(beasts[me].load.map((p) => p.kind));
    for (const p of beasts[me].load) { const chosen = of[p.kind] - seen[p.kind]++ <= out[p.kind]; p.node.classList.toggle('is-out', chosen && dropping); p.node.classList.toggle('is-paid', chosen && !dropping); }
    paintTokens();
  }
  /** What I pay lies on the traders it is for: everything once I have chosen one, and before that what I have chosen on my animal. */
  function paintTokens() {
    const pay = !draft ? purse : draft.type === 'buy' ? draft.pay : [];
    state.row.forEach(({ id }, slot) => {
      const t = stalls.get(id), k = pay[slot] ?? null;
      if (t.pays === k) return;
      t.pays = k;
      t.token.hidden = k === null;
      t.token.innerHTML = k === null ? '' : spiceSVG(k);
      if (k !== null && !quick()) t.token.animate([{ scale: 0.5 }, { scale: 1.18, offset: 0.6 }, { scale: 1 }], { duration: 240, easing: 'ease-out' });
    });
  }
  /** While the mouse rests on a trader, the spices it would cost me stand out. */
  function preview(id) {
    if (draft || !state) return;
    const slot = id === null ? -1 : state.row.findIndex((c) => c.id === id), out = tally(slot > 0 && myTurn() ? payment(slot) : purse), of = tally(beasts[me].load.map((p) => p.kind)), seen = [0, 0, 0, 0];
    for (const p of beasts[me].load) p.node.classList.toggle('is-paid', of[p.kind] - seen[p.kind]++ <= out[p.kind]);
  }

  // ------------------------------------------------------------ my moves

  /** Moves are refused: for `ms`, or until the next turn. */
  function rest(ms) {
    awake = false;
    clearTimeout(alarm); timers.delete(alarm);
    if (ms !== undefined) alarm = later(() => { awake = true; if (sent) { sent = false; if (draft?.sent) cancel(); else repaint(); } }, ms);
  }
  /** Does this click count? In the moments when the turn changes it passes unnoticed. `detail` is 0 for a key press. */
  const counts = (ev) => awake && !sent && (!ev.detail || pressed);

  function send(action) {
    sent = true;
    sentAt = performance.now();
    rest(4000); // only matters if no answer ever comes
    api.dispatch({ ...action, n: state.last.n });
    paintButtons();
  }
  function shake(node) {
    api.sound();
    node.classList.remove('is-no'); void node.offsetWidth; node.classList.add('is-no');
    later(() => node.classList.remove('is-no'), 420);
  }
  /** Something that cannot be used now. A finger gets the full text, a mouse has it already. */
  const refuse = (node) => { if (finger) tips.open(node); else if (performance.now() - sentAt > 700) shake(node); };

  /** Cheapest first, but before that whatever I have chosen myself. */
  function payment(slot) {
    const left = [...mine().spices], out = [];
    for (const k of purse) if (out.length < slot && left[k]) { left[k]--; out.push(k); }
    for (const k of KINDS) while (out.length < slot && left[k]) { left[k]--; out.push(k); }
    return out;
  }

  function begin(next, how) {
    draft = next;
    purse = [];
    paintHand(); paintLoad(how); paintAsk(); paintButtons();
    for (const t of stalls.values()) t.node.classList.toggle('is-drafted', draft?.type === 'buy' && draft.id === t.id);
    for (const t of tags.values()) t.node.classList.toggle('is-drafted', draft?.type === 'deliver' && draft.id === t.id);
  }
  const cancel = () => { if (draft) begin(null); };

  /** The draft is complete. If there are too many spices now, I still have to say which stay behind. */
  function finish() {
    const { type, id, slot } = draft;
    if (!draft.drop) {
      if (type === 'buy') draft.drop = []; // from here on my animal shows what I have after paying
      const now = afterwards(), over = pieces(now) - ROOM;
      if (over > 0) { draft.drop = KINDS.flatMap((k) => Array(now[k]).fill(k)).slice(0, over); paintLoad(type === 'buy' ? { from: () => rect(stalls.get(id).node) } : undefined); paintAsk(); return paintButtons(); }
    }
    const drop = draft.drop?.length ? { drop: tally(draft.drop) } : {};
    draft.sent = true;
    paintAsk();
    if (type === 'buy') send({ type: 'buy', slot, pay: draft.pay, ...drop });
    else if (type === 'deliver') send({ type: 'deliver', slot });
    else send({ type: 'play', card: id, ...(type === 'trade' ? { times: draft.times } : type === 'raise' ? { ups: draft.ups } : {}), ...drop });
  }

  /** From the card to my animal and back, quickly: it happens under my finger. */
  const between = (id) => { const box = () => { const node = hand.get(id)?.node; return node ? middleBox(rect(node), 0.42) : null; }; return { to: box, from: box, after: 90, gap: 34, ms: 340 }; };

  function onCard(ev, id) {
    const c = hand.get(id), card = CARDS[id];
    if (draft && draft.id === id && !draft.sent && !draft.drop) { if (card.kind === 'trade') return step(1); return cancel(); } // once more, or never mind
    if (!myTurn() || c.used || !canUse(mine().spices, id)) return refuse(c.node);
    if (!counts(ev)) return;
    if (card.kind === 'take') { begin({ type: 'take', id }, between(id)); api.sound('spice'); return finish(); }
    if (card.kind === 'raise') return begin({ type: 'raise', id, ups: [] });
    const most = times(mine().spices, card);
    begin({ type: 'trade', id, times: 1, most }, between(id));
    api.sound('spice');
    if (most === 1) finish();
  }

  /** One trade more or less. The last one that is possible finishes the turn by itself: there is nothing more to say. */
  function step(by) {
    if (draft?.type !== 'trade' || draft.sent || draft.drop) return;
    const next = draft.times + by;
    if (next < 1 || next > draft.most) return;
    draft.times = next;
    paintLoad(between(draft.id)); paintAsk(); paintButtons();
    api.sound('spice');
    if (next === draft.most && by > 0) finish();
  }

  /** A kind of spice, chosen on my animal or on the buttons beside it. */
  function pick(k) {
    if (!draft || draft.sent) return;
    if (draft.drop?.length) return swap('drop', k, afterwards());
    if (draft.type === 'buy' && draft.pay.length) return swap('pay', k, mine().spices);
    if (draft.type !== 'raise' || k > 2) return;
    const now = raised(mine().spices, [...draft.ups, k]);
    if (!now) return;
    draft.ups = [...draft.ups, k];
    paintLoad({ from: (_, __, gone) => gone[0]?.box, ms: 260 }); paintAsk(); paintButtons();
    api.sound('grind');
    if (draft.ups.length === CARDS[draft.id].steps || pieces(now) === now[3]) finish();
  }
  /** One of this kind instead of the one I chose first. The number stays the same. */
  function swap(what, k, have) {
    const list = draft[what], first = list.findIndex((x) => x !== k);
    if (first < 0 || list.filter((x) => x === k).length >= have[k]) return;
    draft[what] = [...list.slice(0, first), ...list.slice(first + 1), k];
    paintLoad(); paintAsk(); paintButtons();
  }

  /** Is this press meant for my spice on a trader, and not for the trader? A finger may be a little lower. */
  function onToken(ev, { token }) {
    const r = rect(token), y = ev.clientY - r.top - r.height / 2;
    return r.width > 0 && ev.detail > 0 && (finger ? y < 28 : Math.hypot(ev.clientX - r.left - r.width / 2, y) < r.width / 2);
  }
  /** Another spice for that trader: the next kind that I carry. If all of it lies on other traders already, the two change places. */
  function another(slot) {
    const { spices } = mine(), list = draft ? draft.pay : purse, left = minus(spices, tally(list)), now = list[slot], next = [1, 2, 3].map((i) => (now + i) % 4).find((k) => spices[k] > 0);
    if (next === undefined) return shake(stalls.get(state.row[slot].id).node); // I have nothing else
    if (!left[next]) list[list.map((_, i) => (slot + i) % list.length).find((i) => list[i] === next)] = now;
    list[slot] = next;
    if (draft) { delete draft.drop; if (finger) tips.open(stalls.get(draft.id).node); }
    paintLoad(); paintAsk(); paintButtons();
    api.sound('spice');
  }

  function onRack(ev) {
    const kind = ev.target.closest?.('.cv-piece')?.dataset.kind;
    if (draft && !draft.sent) { if (kind !== undefined) pick(Number(kind)); return; }
    if (finger || !ev.detail || kind === undefined || !myTurn()) return tips.open(myBeast);
    // With a mouse I can say beforehand what to pay with. The same spice again takes it back.
    const k = Number(kind), marked = ev.target.closest('.is-paid');
    if (marked) purse.splice(purse.indexOf(k), 1); else if (purse.length < 5) purse.push(k);
    paintLoad();
  }

  function onTrader(ev, id) {
    const t = stalls.get(id), slot = state.row.findIndex((c) => c.id === id);
    if (!draft?.sent && onToken(ev, t)) return another(slot);
    if (draft?.type === 'buy' && draft.id === id && !draft.sent) return draft.drop?.length ? undefined : finish();
    if (!myTurn() || pieces(mine().spices) < slot) return refuse(t.node);
    if (!counts(ev)) return;
    const pay = payment(slot);
    begin({ type: 'buy', id, slot, pay });
    // It brings a new card to light, so it can never be taken back: a finger is asked once more.
    if (finger && ev.detail) tips.open(t.node); else finish();
  }

  function onOrder(ev, id) {
    const t = tags.get(id), slot = state.orders.indexOf(id);
    if (draft?.type === 'deliver' && draft.id === id && !draft.sent) return finish();
    if (!myTurn() || !canDeliver(mine().spices, id)) return refuse(t.node);
    if (!counts(ev)) return;
    begin({ type: 'deliver', id, slot });
    if (finger && ev.detail) tips.open(t.node); else finish();
  }

  function onBack() {
    if (draft) { if (!draft.sent) { tips.close(); cancel(); } return; }
    if (state?.undo && !sent) send({ type: 'undo' }); else shake(back);
  }
  function onGo(ev) {
    if (draft) { if (draft.sent) return; tips.close(); return draft.type === 'raise' && !draft.ups.length ? shake(go) : finish(); }
    if (!myTurn() || !mine().cards.some((c) => c.used)) return shake(go);
    if (counts(ev)) send({ type: 'rest' });
  }

  // ------------------------------------------------------------ movement

  const middleBox = (r, part) => ({ left: r.left + (r.width * (1 - part)) / 2, top: r.top + (r.height - r.width * part) / 2, width: r.width * part, height: r.width * part });
  const flash = (node) => { node.classList.add('is-new'); later(() => node.classList.remove('is-new'), 1500); };
  /** Something that is still on its way: its place is kept, but it cannot be seen yet. */
  const awaited = (node) => { node.classList.add('is-coming'); return () => node.classList.remove('is-coming'); };

  /** Carries a picture from one box to another on a soft curve. */
  function fly({ html, cls = '', from, to, delay = 0, ms = 640, bend = 0.12, fade = 1, hide = false, land = () => {} }) {
    if (!from?.width || !to?.width) return land();
    const base = rect(fx), big = to.width > from.width ? to : from, x0 = from.left + from.width / 2, y0 = from.top + from.height / 2, dx = to.left + to.width / 2 - x0, dy = to.top + to.height / 2 - y0, side = dx < 0 ? 1 : -1;
    const node = el('span', { class: `cv-fly ${cls}`, html, style: { left: `${x0 - big.width / 2 - base.left}px`, top: `${y0 - big.height / 2 - base.top}px`, width: `${big.width}px`, height: `${big.height}px`, ...(hide && { opacity: 0 }) } });
    const frames = Array.from({ length: 13 }, (_, i) => {
      const t = i / 12, e = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2, arc = 4 * e * (1 - e) * bend * side, scale = (from.width + (to.width - from.width) * e) / big.width;
      return { transform: `translate(${dx * e - dy * arc}px, ${dy * e + dx * arc}px) scale(${scale})`, opacity: e < 0.75 ? 1 : 1 + ((fade - 1) * (e - 0.75)) / 0.25 };
    });
    fx.append(node);
    const a = node.animate(frames, { duration: ms, delay, fill: hide ? 'forwards' : 'both' });
    const flight = (gone) => { air.delete(flight); a.onfinish = null; a.cancel(); node.remove(); if (gone !== true) land(); };
    a.onfinish = () => flight();
    air.add(flight);
  }
  const landAll = () => { for (const flight of [...air]) flight(); };

  /** A row closes up: everything glides from where it was. What is new comes in from the right. */
  function glide(map, was, wait) {
    for (const t of map.values()) {
      const now = rect(t.node), then = was.get(t.id), dx = then ? then.left - now.left : now.width * 1.1;
      if (Math.abs(dx) < 1 && then) continue;
      t.node.animate([{ translate: `${dx}px 0`, ...(!then && { opacity: 0 }) }, { translate: '0 0', opacity: 1 }], { duration: then ? 460 : 560, delay: wait + (then ? 0 : 160), easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'backwards' });
    }
  }
  const boxes = (map) => new Map([...map.values()].map((t) => [t.id, rect(t.node)]));

  const showSum = (seat, n) => { const node = seat === me ? mySum : plates[seat].sum; node.textContent = String(n); };
  const pop = (node) => { if (!quick()) node.animate([{ scale: 1 }, { scale: 1.45, offset: 0.35 }, { scale: 1 }], { duration: 420, easing: 'ease-out' }); };

  /** What just happened, told by movement. `was` holds the places things had before the table changed. Returns how long it takes. */
  function effects(e, was) {
    const own = e.seat === me, p = state.players[e.seat], plate = plates[e.seat];
    const place = () => (own ? hand.get(e.card)?.node : plate.did.firstElementChild ?? plate.did), box = () => (place() ? middleBox(rect(place()), 0.5) : null);
    const falls = () => { for (const k of KINDS) for (let i = 0; i < e.drop[k]; i++) { const r = placeOf(beasts[e.seat], 7 + (i % 3)); fly({ html: spiceSVG(k), from: r, to: { ...r, left: r.left + 14 + 9 * i, top: r.top + 64 }, delay: 520 + i * 70, ms: 520, bend: -0.5, fade: 0, hide: true }); } };
    if (!own && plate && !quick() && ['play', 'buy', 'deliver', 'rest'].includes(e.type)) plate.did.firstElementChild?.animate([{ scale: 0.6, opacity: 0 }, { scale: 1.15, opacity: 1, offset: 0.6 }, { scale: 1 }], { duration: 360, easing: 'ease-out' });
    if (e.type === 'play') {
      const { kind } = CARDS[e.card];
      if (kind === 'raise') { carry(e.seat, p.spices, { from: (k, i, gone) => gone[Math.min(i, gone.length - 1)]?.box, after: own ? 0 : 200, ms: 380 }); if (!own) api.sound('grind'); return 700; }
      if (!own) api.sound('spice');
      carry(e.seat, p.spices, own ? between(e.card) : { to: box, from: box, at: 180, after: kind === 'trade' ? 520 : 180 });
      falls();
      return kind === 'trade' ? 1300 : 900;
    }
    if (e.type === 'buy') {
      const from = was.row.get(e.card);
      api.sound('cloth');
      // Paid spices go to the traders before it, what lay on it comes along, and the card itself goes to whoever took it.
      const paid = e.pay.map((k, i) => ({ k, id: was.order[i] }));
      carry(e.seat, p.spices, { to: (k) => { const at = paid.findIndex((x) => x.k === k), one = at < 0 ? null : paid.splice(at, 1)[0], node = one && stalls.get(one.id)?.on; return node ? middleBox(rect(node), 0.3) : null; }, from: () => from && middleBox(from, 0.3), after: 240 });
      falls();
      if (from && !quick()) { const node = place(); if (node) fly({ html: `<span class="cv-card is-${CARDS[e.card].kind}">${cardHTML(e.card)}</span>`, cls: 'is-card', from, to: rect(node), ms: 720, bend: 0.06, land: awaited(node) }); }
      else if (own && place()) flash(place());
      if (!quick()) glide(stalls, was.row, 260);
      return 1100;
    }
    if (e.type === 'deliver') {
      const from = was.orders.get(e.order), goal = () => { const r = rect(beasts[e.seat].picture); return { left: r.left + r.width * 0.3, top: r.top + r.height * 0.55, width: r.width * 0.2, height: r.width * 0.2 }; };
      const before = p.done.length - 1, total = points(e.seat);
      const arrive = () => { paintBeast(e.seat, p.done.length); showSum(e.seat, total); pop(own ? mySum : plate.sum); api.sound('bells'); if (e.coin) api.sound('coin'); };
      if (quick() || !from) { carry(e.seat, p.spices); arrive(); return 500; }
      paintBeast(e.seat, before); showSum(e.seat, total - ORDERS[e.order].points - e.coin);
      carry(e.seat, p.spices, { to: () => middleBox(from, 0.4), ms: 480, gap: 50 });
      api.sound('spice');
      fly({ html: `<span class="cv-card cv-paper"><span class="cv-fill">${orderHTML(e.order)}</span></span>`, cls: 'is-card', from, to: goal(), delay: 620, ms: 760, bend: 0.14, fade: 0.3, land: arrive });
      if (e.coin) fly({ html: coinSVG(e.coin), from: { left: from.left + from.width * 0.6, top: from.top - 4, width: from.width * 0.4, height: from.width * 0.4 }, to: middleBox(rect(own ? mySum : plate.sum), 0.8), delay: 700, ms: 760, bend: 0.2, fade: 0.3 });
      glide(tags, was.orders, 640);
      return 1500;
    }
    carry(e.seat, p.spices);
    if (e.type === 'rest') {
      api.sound('camp');
      if (own && !quick()) { let i = 0; for (const c of hand.values()) if (was.used.has(c.id)) c.node.animate([{ filter: 'brightness(.42) saturate(.6)', scale: 1 }, { filter: 'brightness(1.3)', scale: 1.05, offset: 0.6 }, { filter: 'none', scale: 1 }], { duration: 420, delay: 45 * i++, fill: 'backwards' }); }
      return 600;
    }
    if (e.type === 'undo') api.sound('cloth');
    return 300;
  }

  // ------------------------------------------------------------ the end

  function openScores(aloud) {
    if (ended === state.last.n) return;
    ended = state.last.n;
    const { ranking, winner } = state.over, still = quick() || !aloud, all = state.players.map(totals), PARTS = ['orders', 'coins', 'spices'];
    const head = el('div', { class: 'cv-row cv-row--head' }, el('span'), PARTS.map((k, i) => el('span', { class: i ? '' : 'cv-card cv-paper', role: 'img', 'aria-label': k, html: [STARRED, coinSVG(3), spiceSVG(3)][i] })), el('span'));
    const rows = ranking.map((seat, i) => {
      const cells = PARTS.map((k) => el('span', {}, String(all[seat][k]))), total = el('b', { class: 'cv-total', 'data-testid': `total-${seat}` }, String(all[seat].sum));
      return { seat, cells, total, node: el('div', { class: `cv-row${seat === winner ? ' is-first' : ''}${seat === me ? ' is-me' : ''}`, style: { '--c': `var(--p${seat})`, '--i': i } }, el('span', { class: 'cv-whose' }, el('span', { class: 'cv-picture', html: animalSVG(seat, { goal: state.goal, done: state.players[seat].done.length }) }), el('b', { class: 'cv-name' }, name(seat))), cells, total) };
    });
    render(book, el('div', { class: 'cv-book' }, head, rows.map((r) => r.node), dock));
    book.hidden = false;
    book.classList.toggle('is-still', still);
    wrap.dataset.turn = 'none';
    // Orders, coins, spices, then the sum: one column after the other.
    const show = (n) => { for (const r of rows) { r.cells.forEach((c, i) => c.classList.toggle('is-shown', i < n)); r.total.textContent = String(PARTS.slice(0, n).reduce((s, k) => s + all[r.seat][k], 0)); } };
    const settle = () => {
      show(3);
      book.classList.add('is-settled');
      if (aloud) api.sound(winner === me ? 'win' : 'lose');
      const second = all[ranking[1]].sum, first = all[winner].sum;
      api.result({ tone: winner === me ? 'win' : 'lose', title: winner === me ? 'You win' : `${name(winner)} wins`, subtitle: first === second ? `${first} points each. The later turn wins` : `${first} points, ${first - second} ahead` });
    };
    show(still ? 3 : 0);
    if (still) return settle();
    for (const n of [1, 2, 3]) later(() => { if (ended !== null) { show(n); api.sound('coin'); } }, 250 + n * 420);
    later(() => { if (ended !== null) settle(); }, 250 + 4 * 420);
  }
  function closeScores() { ended = null; book.hidden = true; book.classList.remove('is-settled'); }

  // ------------------------------------------------------------ lifecycle

  /** Is what I am choosing still there? It always is, unless the page of the host tells lies. */
  const within = ({ type, id }) => (type === 'buy' ? state.row.some((c) => c.id === id) : type === 'deliver' ? state.orders.includes(id) : mine().cards.some((c) => c.id === id));
  const repaint = () => { paintSign(); paintOthers(); paintOrders(); paintMarket(); paintHand(); paintAsk(); paintButtons(); tips.refresh(); };

  function update(raw, info = {}) {
    const before = state, next = vet(raw, seats), e = next.last;
    const moved = !before || e.n !== before.last.n, fresh = !info.initial && !!before && e.n > before.last.n;
    if (moved) landAll();
    const was = fresh ? { row: boxes(stalls), order: before.row.map((c) => c.id), orders: boxes(tags), used: new Set([...hand.values()].filter((c) => c.used).map((c) => c.id)) } : null;
    const focus = document.activeElement, spot = focus && wrap.contains(focus) ? [market, orderRow].find((box) => box.contains(focus)) : null, index = spot ? [...spot.children].indexOf(focus) : -1;
    state = next;
    if (moved) {
      // Somebody going or coming back changes nothing about what I am just choosing.
      if (!(fresh && (e.type === 'away' || e.type === 'back') && myTurn() && draft && !draft.sent)) { draft = null; purse = []; }
      sent = false;
      rest(myTurn() ? (before && before.turn === me && awake ? 0 : WAKE_MS) : undefined);
      if (!state.over) closeScores();
    } else if (sent) { if (!info.pending) { sent = false; draft = null; rest(0); } }
    if (draft && !within(draft)) draft = null;
    for (let seat = 0; seat < seats; seat++) { paintBeast(seat, state.players[seat].done.length); showSum(seat, points(seat)); }
    for (const t of [...stalls.values(), ...tags.values()]) t.node.classList.remove('is-drafted');
    repaint();
    if (index >= 0 && !focus.isConnected) spot.children[Math.min(index, spot.children.length - 1)]?.focus({ preventScroll: true });
    if (moved) news.textContent = e.type === 'deal' ? '' : `${name(e.seat)} ${eventWords(e)}`.replace(/^You is/, 'You are');
    let ms = 0;
    for (let seat = 0; seat < seats; seat++) if (!fresh || seat !== e.seat) { if (seat === me && draft) paintLoad(); else carry(seat, state.players[seat].spices, { still: !fresh }); }
    if (fresh) ms = effects(e, was);
    if (!draft) paintLoad();
    if (state.over && moved) later(() => { if (state.over) openScores(fresh); }, fresh ? ms + 400 : 0);
  }

  /** Escape closes one thing at a time: the card with the text, then what I am choosing. */
  const onKey = (ev) => {
    if (ev.key !== 'Escape' || ev.defaultPrevented) return;
    if (draft && !draft.sent) { tips.close(); cancel(); } else if (tips.shown) tips.close(); else if (purse.length) { purse = []; paintLoad(); }
  };
  const onDown = (ev) => {
    pressed = awake;
    finger = ev.pointerType !== 'mouse';
  };
  document.addEventListener('keydown', onKey);
  wrap.addEventListener('pointerdown', onDown, true);
  // A click on the empty desert: never mind.
  wrap.addEventListener('click', (ev) => { if (draft && !draft.sent && !ev.composedPath().some((n) => n.tagName === 'BUTTON')) { tips.close(); cancel(); } });
  const offPlayers = api.onPlayers?.(() => { if (state) { paintSign(); paintOthers(); if (ended !== null) for (const [i, node] of [...book.querySelectorAll('.cv-whose .cv-name')].entries()) node.textContent = name(state.over.ranking[i]); } });

  return {
    update,
    destroy() {
      dead = true;
      offPlayers?.();
      watch.disconnect();
      document.removeEventListener('keydown', onKey);
      timers.forEach(clearTimeout);
      tips.stop();
      for (const flight of [...air]) flight(true);
      wrap.remove();
    },
  };
}
