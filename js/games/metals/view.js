// Metal Market table: my partner above, six columns of light and the market between us, my jellyfish and metals below.
// Every control stays where it is. One click is one move. Only an exchange takes more: it happens once both sides match.
import { clamp, el, render } from '../../core/dom.js';
import { BONUSES, HAND_LIMIT, JELLY, LOG_LIMIT, METALS, PRECIOUS, PRICES, SLOTS, canGather, canSell, canSwap, canTake } from './logic.js';
import { SIGN, bubbleSVG, citySVG, jellyHTML, metalSVG, netSVG, sheetSVG, shellSVG } from './art.js';
import { createHistory } from './history.js';
import { minis, several, sum, words } from './words.js';

/** My controls wake up this long after the turn becomes mine: a click aimed at the moment before must not make a move. */
const WAKE_MS = 300;
/** How my jellyfish float on wide screens: in loose rows, in percent of their water. The fewer, the larger. */
const ROWS = [[1], [2], [1, 2], [2, 2], [3, 2], [3, 3], [2, 3, 2], [3, 2, 3], [3, 3, 3], [3, 4, 3], [4, 3, 4]];
const LOOSE = [[0, 0], [1, 5], [-2, -2], [2, 1], [-1, -3], [0, 3], [1, -2], [2, 2], [-2, 1], [1, 3], [0, -2]];
const swarmSize = (n) => (n > 7 ? 's' : n > 4 ? 'm' : 'l');
function swarm(n) {
  const rows = ROWS[clamp(n, 1, ROWS.length) - 1], gap = { l: 42, m: 30, s: 24 }[swarmSize(n)], tops = [[46], [30, 64], [21, 48, 75]][rows.length - 1];
  return rows.flatMap((k, r) => Array.from({ length: k }, (_, i) => [50 + (i - (k - 1) / 2) * gap + (rows[r - 1] === k || rows[r + 1] === k ? (r % 2 ? 5 : -5) : 0), tops[r]])).map(([x, y], i) => [x + LOOSE[i][0], y + LOOSE[i][1]]);
}

// ---------------------------------------------------------------- the only door for what the host sends
// Its page could send anything. Known names and small whole numbers get through, everything else turns into something
// harmless, and nothing further down ever sees the raw state.

const int = (v, max) => clamp(Math.trunc(Number(v)) || 0, 0, max);
const list = (v, max, fn) => (Array.isArray(v) ? v.slice(0, max).map(fn) : []);
const cardOf = (v) => (v === JELLY || METALS.includes(v) ? v : null);
const cardsOf = (v, max) => list(v, max, cardOf).filter(Boolean);
const seatOf = (v) => (v === 0 || v === 1 ? v : null);
const oneOf = (v, all) => (all.includes(v) ? v : all[0]);
const chipsOf = (v) => Object.fromEntries(METALS.map((m) => [m, list(v?.[m], 9, (n) => int(n, 9))]));
const bonusOf = (v) => ({ size: clamp(int(v?.size, 5), 3, 5), value: Number.isInteger(v?.value) ? int(v.value, 10) : null });
const moveOf = (v) => ({
  type: oneOf(v?.type, ['deal', 'take', 'gather', 'swap', 'sell']), seat: v?.seat === 1 ? 1 : 0, metal: oneOf(v?.metal, METALS), count: int(v?.count, HAND_LIMIT),
  took: cardsOf(v?.took, SLOTS), gave: cardsOf(v?.gave, SLOTS), coins: list(v?.coins, HAND_LIMIT, (n) => int(n, 9)), bonus: v?.bonus ? bonusOf(v.bonus) : null,
});

export function vet(s) {
  const last = s?.last ?? {}, tally = s?.tally;
  return {
    turn: s?.turn === 1 ? 1 : 0,
    best: s?.best === 1 ? 1 : 3,
    wins: [0, 1].map((k) => int(s?.wins?.[k], 2)),
    market: Array.from({ length: SLOTS }, (_, i) => cardOf(s?.market?.[i])),
    deck: int(s?.deck, 52),
    prices: chipsOf(s?.prices),
    bonuses: Object.fromEntries([3, 4, 5].map((k) => [k, int(s?.bonuses?.[k], 7)])),
    hand: cardsOf(s?.hand, HAND_LIMIT).filter((c) => c !== JELLY),
    jellies: int(s?.jellies, 11),
    coins: chipsOf(s?.coins),
    extras: list(s?.extras, 18, bonusOf),
    credits: int(s?.credits, 999),
    theirs: { cards: int(s?.theirs?.cards, HAND_LIMIT), chips: int(s?.theirs?.chips, 38), extras: int(s?.theirs?.extras, 18) },
    tally: tally ? {
      bloom: seatOf(tally.bloom), winner: seatOf(tally.winner), by: oneOf(tally.by, ['credits', 'bonuses', 'chips']), totals: [0, 1].map((k) => int(tally.totals?.[k], 999)),
      books: [0, 1].map((k) => ({ coins: chipsOf(tally.books?.[k]?.coins), extras: list(tally.books?.[k]?.extras, 18, bonusOf), jellies: int(tally.books?.[k]?.jellies, 11) })),
    } : null,
    over: s?.over ? { winner: seatOf(s.over.winner) } : null,
    log: list(s?.log, LOG_LIMIT, moveOf).filter((move) => move.type !== 'deal'),
    last: { ...moveOf(last), n: Number.isInteger(last.n) ? last.n : 0, slot: int(last.slot, SLOTS - 1), slots: [...new Set(list(last.slots, SLOTS, (i) => int(i, SLOTS - 1)))] },
  };
}

// ---------------------------------------------------------------- pictures

const CLOSED = `<span class="mm-tile mm-tile--closed">${shellSVG()}</span>`;
const tile = (metal) => `<span class="mm-tile mt-${metal}"><b class="mm-sign">${SIGN[metal]}</b>${metalSVG(metal)}</span>`;
const picture = (card) => (card === JELLY ? jellyHTML() : card ? tile(card) : '');

export function mount(root, api) {
  const me = api.seat, other = api.other;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const timers = new Set(), air = new Set(); // air: everything that is flying right now
  let state = null, dead = false;
  let awake = false;   // my moves are accepted
  let pressed = false; // they already were when the current press began
  let sent = false;    // a move of mine is on its way
  let sentAt = -Infinity;
  let alarm = 0;
  let hand = [], bloom = []; // my metals and my jellyfish: { card, node, up }
  let marked = [];           // market places I picked for an exchange, in that order
  let purse = 0;             // credits on display; they arrive chip by chip
  let book = null;           // the open ledger: { n, rename }
  let noted = null, finger = false; // the bonus whose note is open, and whether a finger opened it

  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!dead) fn(); }, ms); timers.add(t); return t; };
  const name = (seat) => (seat === me ? 'You' : api.players?.[seat]?.name || 'Partner');
  const quick = () => calm.matches;

  // ------------------------------------------------------------ skeleton

  function plate(seat) {
    const mine = seat === me, who = el('span', { class: 'mm-name' }), turn = el('span', { class: 'mm-turn', 'data-testid': mine ? 'turn-me' : 'turn-partner' }), chips = el('span', { class: 'mm-chips' });
    const lamps = el('span', { class: 'mm-lamps', role: 'img', 'data-testid': mine ? 'wins-me' : 'wins-partner' }, el('i'), el('i'));
    const credits = mine ? el('b', { 'data-testid': 'credits' }, '0') : null;
    const node = el('header', { class: `mm-plate mm-plate--${mine ? 'me' : 'partner'}` },
      el('span', { class: 'mm-who' }, el('i', { class: 'mm-dot' }), who, lamps), turn, chips,
      credits && el('span', { class: 'mm-credits' }, credits, el('span', { class: 'mm-word' }, 'credits')));
    return { node, who, turn, chips, lamps, credits };
  }
  const plates = { [me]: plate(me), [other]: plate(other) };

  const tubes = Object.fromEntries(METALS.map((metal) => {
    // Every price is there from the start and only goes dark when it is sold, so nothing ever shifts.
    const whole = sum(PRICES[metal].map((v) => v + 2)), cells = PRICES[metal].map((v) => el('i', { class: 'mm-cell', style: { height: `${(100 * (v + 2)) / whole}%` } }, String(v)));
    const node = el('button', { class: `mm-tube mt-${metal}`, type: 'button', 'data-testid': `sell-${metal}`, onclick: (ev) => onTube(ev, metal), onpointerenter: () => preview(metal), onpointerleave: () => preview(null) },
      el('span', { class: 'mm-glass' }, el('span', { class: 'mm-light' }, cells)), el('span', { class: 'mm-base', html: metalSVG(metal) }, PRECIOUS.includes(metal) && el('b', { class: 'mm-least' }, '2+')), el('span', { class: 'mm-label' }, metal));
    return [metal, { node, cells, left: -1 }];
  }));

  const market = Array.from({ length: SLOTS }, (_, i) => {
    const front = el('span', { class: 'mm-front' });
    return { front, node: el('button', { class: 'mm-slot', type: 'button', 'data-testid': `market-${i}`, onclick: (ev) => onSlot(ev, i) }, front), card: undefined, busy: false };
  });
  const marketRow = el('div', { class: 'mm-market', role: 'group', 'aria-label': 'Market' }, market.map((s) => s.node));
  const deckCount = el('b', { 'data-testid': 'deck' });
  const deck = el('div', { class: 'mm-deck', role: 'img' }, el('span', { class: 'mm-pile', html: CLOSED }), deckCount);
  const note = el('div', { class: 'mm-note', 'aria-hidden': 'true', 'data-testid': 'bonus-note', hidden: true });
  const bubbles = Object.fromEntries([3, 4, 5].map((size) => [size, el('button', {
    class: 'mm-bonus', type: 'button', html: bubbleSVG(size), 'data-testid': `bonus-${size}`,
    onpointerenter: (ev) => { if (ev.pointerType === 'mouse') showNote(size); }, onpointerleave: (ev) => { if (ev.pointerType === 'mouse') showNote(null); },
    onpointerdown: (ev) => { finger = ev.pointerType !== 'mouse'; }, onclick: () => showNote(finger && noted === size ? null : size),
    onfocus: (ev) => { if (ev.target.matches(':focus-visible')) showNote(size); }, onblur: () => showNote(null),
  })]));
  const bonusRow = el('div', { class: 'mm-bonuses', role: 'group', 'aria-label': 'Bonuses' }, Object.values(bubbles), note);

  const haze = el('div', { class: 'mm-haze', 'aria-hidden': 'true', html: jellyHTML().repeat(5) }); // a swarm in the distance: how many they really have is their secret
  const closed = el('div', { class: 'mm-closed', role: 'img', 'data-testid': 'their-hand' });
  const bloomBox = el('div', { class: 'mm-bloom', role: 'group', 'aria-label': 'Your jellyfish', 'data-testid': 'bloom' });
  const handBox = el('div', { class: 'mm-hand', role: 'group', 'aria-label': 'Your metals', 'data-testid': 'hand' });
  const news = el('p', { class: 'mm-news', role: 'status', 'aria-live': 'polite', 'data-testid': 'news' });
  const ledger = el('section', { class: 'mm-ledger', 'aria-label': 'Round result', 'data-testid': 'ledger', hidden: true });
  const dock = el('div', { class: 'mm-dock', 'data-result-dock': '' });
  const past = createHistory({ me, nameOf: (seat) => api.players?.[seat]?.name || `Player ${seat + 1}`, onToggle: (open) => wrap.toggleAttribute('data-past', open) });
  const fx = el('div', { class: 'mm-fx', 'aria-hidden': 'true' });

  const city = el('div', { class: 'mm-ground', html: citySVG() });
  const table = el('div', { class: 'mm-layout' },
    el('section', { class: 'mm-row mm-row--partner' }, haze, closed, plates[other].node),
    el('section', { class: 'mm-columns', 'aria-label': 'Prices' }, city, el('div', { class: 'mm-tubes' }, METALS.map((m) => tubes[m].node))),
    el('section', { class: 'mm-row mm-row--market' }, el('div', { class: 'mm-stock' }, deck, past.button), marketRow, bonusRow),
    news,
    el('section', { class: 'mm-row mm-row--me' }, bloomBox, handBox, plates[me].node),
    past.panel);
  const wrap = el('div', { class: 'g-metals mm', 'data-phase': 'trade', onclick: (ev) => { if (!ev.target.closest('button, .mm-past')) lower(); } },
    el('div', { class: 'mm-sea', html: `<i></i><div class="mm-lamp mm-lamp--me"><i></i>${netSVG()}</div><div class="mm-lamp mm-lamp--partner"><i></i></div>` }), el('div', { class: 'mm-sheetbox', html: sheetSVG() }), table, ledger, fx);
  wrap.toggleAttribute('data-past', past.isOpen());
  root.append(wrap);

  // ------------------------------------------------------------ words

  /** One event in as few words as possible. An exchange shows its pieces: seven names in a row would say less. Names are untrusted: text nodes only. */
  function tell(e) {
    if (e.type === 'deal') return news.replaceChildren();
    const who = el('span', { class: 'mm-name' }, name(e.seat));
    if (e.type !== 'swap') return render(news, who, el('span', {}, words(e)));
    return render(news, el('span', { class: 'mm-spoken' }, `${name(e.seat)} ${words(e)}`), el('span', { class: 'mm-shown', 'aria-hidden': 'true' }, who, el('span', {}, 'swapped'), minis(e.gave), el('span', {}, 'for'), minis(e.took)));
  }

  // ------------------------------------------------------------ painting

  /** Both signs always carry their words. The light of `data-turn` decides which of them can be seen. */
  function paintPlates() {
    const mine = state.turn === me && !state.tally;
    wrap.dataset.turn = state.tally ? 'none' : mine ? 'me' : 'partner';
    for (const seat of [0, 1]) {
      const { who, turn, lamps } = plates[seat], on = !state.tally && state.turn === seat, open = state.tally && !state.over, label = name(seat);
      who.textContent = label;
      turn.textContent = seat === me ? 'Your turn' : label.length > 8 ? 'Their turn' : `${label}'s turn`;
      turn.style.setProperty('--n', turn.textContent.length);
      lamps.hidden = state.best === 1;
      [...lamps.children].forEach((lamp, i) => lamp.classList.toggle('is-lit', i < state.wins[seat]));
      lamps.setAttribute('aria-label', `Rounds won: ${state.wins[seat]}`);
      root.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark: on || open ? 'turn' : null, label: open ? 'next round' : on ? (seat === me ? 'your turn' : 'their turn') : '' } }));
    }
    tell(state.last);
  }

  /** Thin bars of light, one per chip: mine in the colours of what I sold, theirs only as many as lie there. */
  function paintChips(coming) {
    const bar = (cls) => el('i', { class: cls });
    const own = METALS.flatMap((m) => state.coins[m].map((_, i, all) => bar(`mt-${m}${coming?.seat === me && coming.metal === m && i >= all.length - coming.coins.length ? ' is-coming' : ''}`)));
    const beads = (n, seat) => Array.from({ length: n }, (_, i) => bar(`is-bead${coming?.seat === seat && coming.bonus && i === n - 1 ? ' is-coming' : ''}`));
    render(plates[me].chips, own, beads(state.extras.length, me));
    const { chips, extras } = state.theirs;
    render(plates[other].chips, Array.from({ length: chips }, (_, i) => bar(coming?.seat === other && i >= chips - coming.coins.length ? 'is-coming' : '')), beads(extras, other));
  }
  const showCredits = (n) => { purse = n; plates[me].credits.textContent = String(n); };

  function paintTubes(e) {
    for (const metal of METALS) {
      const { node, cells } = tubes[metal], left = Math.min(state.prices[metal].length, cells.length), sold = cells.length - left, before = tubes[metal].left;
      cells.forEach((cell, i) => {
        const wait = quick() || !e ? 0 : e.type === 'deal' ? (cells.length - i) * 60 : i < sold && e.type === 'sell' && e.metal === metal ? CHIP_AT + Math.max(0, i - (cells.length - before)) * CHIP_GAP : 0;
        cell.style.transitionDelay = wait ? `${wait}ms` : '';
        cell.classList.toggle('is-gone', i < sold);
        cell.style.setProperty('--deep', String(i - sold));
      });
      tubes[metal].left = left;
      // The next price only lights up once the ones above it have left.
      const crown = () => cells.forEach((cell, i) => cell.classList.toggle('is-next', i === cells.length - tubes[metal].left));
      if (e?.type === 'sell' && e.metal === metal && !quick()) later(crown, CHIP_AT + e.coins.length * CHIP_GAP);
      else crown();
      node.classList.toggle('is-dark', !left);
      node.setAttribute('aria-label', `Sell ${metal}${PRECIOUS.includes(metal) ? ', two or more at a time' : ''}. ${left ? `Prices ${state.prices[metal].join(', ')}` : 'No prices left'}`);
    }
  }

  function paintMarket() {
    market.forEach((s, i) => {
      const card = state.market[i];
      if (s.card !== card) { s.card = card; s.front.innerHTML = picture(card); s.node.dataset.card = card ?? ''; }
      const all = state.market.filter((c) => c === JELLY).length;
      s.node.setAttribute('aria-label', card === JELLY ? `Take ${several(all, JELLY)}` : card ? `Take ${card}` : 'Empty');
    });
    marketRow.dataset.jellies = String(state.market.includes(JELLY));
    deckCount.textContent = String(state.deck);
    deck.classList.toggle('is-empty', !state.deck);
    deck.setAttribute('aria-label', `Deck: ${state.deck} cards`);
    for (const size of [3, 4, 5]) {
      bubbles[size].classList.toggle('is-gone', !state.bonuses[size]);
      bubbles[size].dataset.left = Math.min(3, state.bonuses[size]);
      bubbles[size].setAttribute('aria-label', bonusText(size).join(', '));
    }
    if (noted) showNote(noted);
  }

  /** What a bonus is for, what it can bring, and how many are left. Its value is drawn by chance, so this never depends on what I got. */
  function bonusText(size) {
    const pays = BONUSES[size], left = state.bonuses[size];
    return [`Sell ${size === 5 ? '5 or more' : size} at once`, `+${Math.min(...pays)} to ${Math.max(...pays)}`, left ? `${left} left` : 'None left'];
  }
  function showNote(size) {
    noted = state ? size : null;
    note.hidden = noted === null;
    for (const k of [3, 4, 5]) bubbles[k].classList.toggle('is-noted', k === noted);
    if (noted === null) return;
    note.classList.toggle('is-gone', !state.bonuses[noted]);
    const [what, pays, left] = bonusText(noted);
    render(note, el('span', {}, what), el('b', {}, pays), el('span', { class: 'mm-left' }, left));
  }

  /** `gone`: how many of the cards that were there have left, even if as many new ones took their place. */
  function paintTheirs(gone = 0) {
    const n = state.theirs.cards, stay = clamp(closed.children.length - gone, 0, n), left = [], came = [];
    while (closed.children.length > stay) { left.push(rect(closed.lastChild)); closed.lastChild.remove(); }
    while (closed.children.length < n) { const node = el('span', { class: 'mm-back', html: CLOSED }); closed.append(node); came.push(node); }
    closed.setAttribute('aria-label', `${name(other)} holds ${n} ${n === 1 ? 'metal' : 'metals'}`);
    return { left, came };
  }

  /** Keeps the pieces that stay. Raised ones leave first, because they are the ones I chose. */
  function match(entries, cards, make) {
    const left = [], came = [], next = [];
    for (const kind of [...METALS, JELLY]) {
      const have = entries.filter((c) => c.card === kind), want = cards.filter((c) => c === kind).length;
      const leave = new Set([...have].sort((a, b) => b.up - a.up).slice(0, Math.max(0, have.length - want)));
      for (const c of leave) { left.push({ card: kind, from: rect(c.node.firstElementChild) }); c.node.remove(); }
      next.push(...have.filter((c) => !leave.has(c)));
      for (let k = have.length; k < want; k++) { const c = make(kind, next); came.push(c); next.push(c); }
    }
    return { left, came, next };
  }

  function paintHand(slide) {
    const was = slide ? hand.map((c) => [c.node, rect(c.node).left]) : [];
    const { left, came, next } = match(hand, state.hand, (card) => {
      const entry = { card, up: false, node: el('button', { class: 'mm-card', type: 'button', html: tile(card), onclick: () => onOwn(entry) }) };
      return entry;
    });
    hand = next;
    hand.forEach((c, i) => {
      if (handBox.children[i] !== c.node) handBox.insertBefore(c.node, handBox.children[i] ?? null);
      c.node.dataset.testid = `hand-${i}`;
      c.node.dataset.card = c.card;
    });
    for (const [node, x] of was) {
      const by = node.isConnected ? x - rect(node).left : 0;
      if (Math.abs(by) > 1) node.animate([{ translate: `${by}px 0` }, { translate: '0 0' }], { duration: 560, easing: 'cubic-bezier(.4,.05,.2,1)' });
    }
    return { left, came };
  }

  function paintBloom(slide) {
    const was = slide ? bloom.map((c) => [c.node, rect(c.node)]) : [];
    const { left, came, next } = match(bloom, Array(state.jellies).fill(JELLY), (card, all) => {
      const entry = { card, up: false, node: el('button', { class: 'mm-pet', type: 'button', html: jellyHTML(), onclick: () => onOwn(entry), style: { '--i': all.length } }) };
      return entry;
    });
    bloom = next;
    // The swarm closes up or makes room: everybody drifts to a new place. On narrow screens they float in one line.
    const places = swarm(bloom.length);
    bloom.forEach((c, i) => {
      if (!c.node.isConnected) bloomBox.append(c.node);
      c.node.dataset.testid = `jelly-${i}`;
      const put = (k, v) => c.node.style.setProperty(k, v);
      put('--x', `${places[i][0]}%`); put('--y', `${places[i][1]}%`); put('--line', `${43 + (i - (bloom.length - 1) / 2) * Math.min(15, 86 / Math.max(1, bloom.length - 1))}%`); put('--wave', String([0, -5, 3, -3, 5][i % 5]));
    });
    bloomBox.dataset.size = swarmSize(bloom.length);
    for (const [node, from] of was) {
      if (!node.isConnected) continue;
      const to = rect(node), [dx, dy] = [0, 1].map((k) => middle(from)[k] - middle(to)[k]);
      if (Math.abs(dx) + Math.abs(dy) > 1 && to.width) node.animate([{ translate: `${dx}px ${dy}px`, scale: from.width / to.width }, { translate: '0 0', scale: 1 }], { duration: 1500, easing: 'cubic-bezier(.45,.05,.3,1)' });
    }
    return { left, came };
  }

  function paintPicks() {
    for (const c of [...hand, ...bloom]) {
      c.node.classList.toggle('is-up', c.up);
      c.node.setAttribute('aria-pressed', String(c.up));
      c.node.setAttribute('aria-label', `Your ${c.card === JELLY ? 'jellyfish' : c.card}`);
    }
    market.forEach((s, i) => s.node.classList.toggle('is-up', marked.includes(i)));
  }

  /** While the pointer rests on a column, the metals it would sell light up. */
  function preview(metal) {
    const own = hand.filter((c) => c.card === metal), some = own.some((c) => c.up);
    for (const c of hand) c.node.classList.toggle('is-meant', c.card === metal && (!some || c.up));
  }

  // ------------------------------------------------------------ my moves

  /** Moves are refused: for `ms`, or until the next turn. */
  function rest(ms) {
    awake = false;
    clearTimeout(alarm); timers.delete(alarm);
    if (ms !== undefined) alarm = later(() => { awake = true; sent = false; }, ms);
  }
  /** Does this click count? Out of turn it is refused. In the moments when the turn changes it passes unnoticed. */
  function counts(ev, node) {
    if (awake && (!ev.detail || pressed)) return true; // detail is 0 for a key press
    if (state && !state.tally && state.turn !== me && performance.now() - sentAt > 700) shake(node);
    return false;
  }

  function send(action) {
    sent = true;
    sentAt = performance.now();
    rest(4000); // only matters if no answer ever comes
    api.dispatch({ ...action, n: state.last.n });
  }

  function shake(node) {
    api.sound();
    node.classList.remove('is-no'); void node.offsetWidth; node.classList.add('is-no');
    later(() => node.classList.remove('is-no'), 420);
  }

  const raised = () => [...hand, ...bloom].filter((c) => c.up).map((c) => c.card);
  function lower() {
    if (sent) return;
    for (const c of [...hand, ...bloom]) c.up = false;
    marked = [];
    paintPicks();
  }

  /** Both sides match: the exchange happens. */
  function trade() {
    const give = raised();
    paintPicks();
    if (awake && marked.length > 1 && give.length === marked.length) send({ type: 'swap', slots: marked, give });
  }
  /** Could this many of these ever become an exchange? Refused at once, so a wrong pick never lingers. */
  const fits = (slots, give) => !slots.some((s) => give.includes(state.market[s])) && (slots.length !== give.length || slots.length < 2 || canSwap(state, slots, give));

  function onSlot(ev, i) {
    const s = market[i], give = raised();
    if (!counts(ev, s.node) || s.busy) return;
    if (!give.length) {
      if (s.card === JELLY && canGather(state)) return send({ type: 'gather' });
      if (canTake(state, i)) return send({ type: 'take', slot: i });
      return shake(s.node);
    }
    if (marked.includes(i)) marked = marked.filter((k) => k !== i);
    else if (METALS.includes(s.card) && fits([...marked, i], give)) marked = [...marked, i];
    else return shake(s.node);
    trade();
  }

  function onOwn(entry) {
    if (!state || sent || state.tally) return;
    if (!entry.up && marked.length && !fits(marked, [...raised(), entry.card])) return shake(entry.node);
    entry.up = !entry.up;
    if (!raised().length) marked = [];
    trade();
  }

  function onTube(ev, metal) {
    if (!counts(ev, tubes[metal].node)) return;
    const own = hand.filter((c) => c.card === metal), some = own.filter((c) => c.up).length, count = some || own.length;
    if (canSell(state, metal, count)) send({ type: 'sell', metal, count });
    else shake(tubes[metal].node);
  }

  // ------------------------------------------------------------ movement

  const CHIP_AT = 560, CHIP_GAP = 120; // the metals reach their column, then the light leaves it chip by chip
  const rect = (node) => node.getBoundingClientRect();
  const middle = (r) => [r.left + r.width / 2, r.top + r.height / 2];
  const around = ([x, y], w, h = w) => ({ left: x - w / 2, top: y - h / 2, width: w, height: h });

  /**
   * Carries a picture from one box to another on a soft curve. `cover` lays a closed card over it: 'close' on arrival,
   * 'open' as it leaves, 'late' just before it lands. With `from` still occupied, `hide` keeps it unseen until it leaves.
   */
  function fly({ html, cls = '', from, to, delay = 0, ms = 820, bend = 0.1, tilt = 0, fade = 1, cover = null, hide = false, land = () => {} }) {
    if (!from?.width || !to?.width) return land();
    const base = rect(fx), big = to.width > from.width ? to : from, [x0, y0] = middle(from), dx = middle(to)[0] - x0, dy = middle(to)[1] - y0, side = dx < 0 ? -1 : 1;
    const node = el('span', { class: `mm-fly ${cls}`, html: html + (cover ? CLOSED : ''), style: { left: `${x0 - big.width / 2 - base.left}px`, top: `${y0 - big.height / 2 - base.top}px`, width: `${big.width}px`, height: `${big.height}px`, '--w': `${big.width}px`, ...(hide && { opacity: 0 }) } });
    const frames = Array.from({ length: 17 }, (_, i) => {
      const t = i / 16, e = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2, arc = 4 * e * (1 - e) * bend * side, scale = (from.width + (to.width - from.width) * e) / big.width;
      return { transform: `translate(${dx * e + dy * arc}px, ${dy * e - dx * arc}px) rotate(${tilt * Math.sin(Math.PI * e)}deg) scale(${scale})`, opacity: e < 0.75 ? 1 : 1 + ((fade - 1) * (e - 0.75)) / 0.25 };
    });
    fx.append(node);
    if (cover) node.lastElementChild.animate({ opacity: cover === 'close' ? [0, 0, 1, 1] : cover === 'open' ? [1, 0, 0, 0] : [1, 1, 0, 0], offset: cover === 'late' ? [0, 0.55, 0.9, 1] : [0, 0.45, 0.8, 1] }, { duration: ms, delay, fill: 'both' });
    const a = node.animate(frames, { duration: ms, delay, fill: hide ? 'forwards' : 'both' });
    const flight = () => { air.delete(flight); a.onfinish = null; a.cancel(); node.remove(); land(); };
    a.onfinish = flight;
    air.add(flight);
  }
  const landAll = () => { for (const flight of [...air]) flight(); };

  /** A ring that spreads on the water. */
  function ripple([x, y], cls, size = 90) {
    const b = rect(fx), node = el('i', { class: `mm-ripple ${cls}`, style: { left: `${x - b.left}px`, top: `${y - b.top}px`, width: `${size}px`, height: `${size * 0.36}px` } });
    fx.append(node);
    node.animate([{ transform: 'translate(-50%,-50%) scale(.2)', opacity: 0.9 }, { transform: 'translate(-50%,-50%) scale(1.5)', opacity: 0 }], { duration: 1100, easing: 'cubic-bezier(.1,.6,.4,1)', fill: 'both' }).onfinish = () => node.remove();
  }

  /** Specks of light that rise from a column and go out. */
  function motes([x, y], cls, width) {
    const b = rect(fx);
    for (let i = 0; i < 9; i++) {
      const node = el('i', { class: `mm-mote ${cls}`, style: { left: `${x - b.left + (Math.random() - 0.5) * width}px`, top: `${y - b.top}px` } }), rise = 40 + Math.random() * 70, drift = (Math.random() - 0.5) * 34;
      fx.append(node);
      node.animate([{ transform: 'translate(0,0) scale(.4)', opacity: 0 }, { transform: `translate(${drift * 0.4}px,${-rise * 0.4}px) scale(1)`, opacity: 0.95, offset: 0.3 }, { transform: `translate(${drift}px,${-rise}px) scale(.3)`, opacity: 0 }], { duration: 1300 + Math.random() * 700, delay: Math.random() * 260, easing: 'ease-out', fill: 'both' }).onfinish = () => node.remove();
    }
  }

  /** Something that is still on its way: its place is kept, but it cannot be seen or clicked yet. */
  const awaited = (node, slot = null) => { node.classList.add('is-coming'); if (slot) slot.busy = true; return () => { node.classList.remove('is-coming'); if (slot) slot.busy = false; }; };
  const face = (slot) => rect(slot.front.firstElementChild ?? slot.front);

  function refill(slots, from) {
    slots.filter((i) => market[i].card).forEach((i, k) => {
      const s = market[i], show = awaited(s.front, s), to = face(s);
      fly({ html: picture(s.card), from: rect(deck.firstElementChild), to, delay: from + k * 130, ms: 760, bend: 0.06, cover: 'late', land: () => { show(); api.sound('card'); ripple([middle(to)[0], to.top + to.height * 1.02], s.card === JELLY ? 'mt-jelly' : `mt-${s.card}`, to.width); } });
    });
  }

  /** What just happened, told by movement alone. `was` holds the places things had before the table changed. */
  function effects(e, was, own, pets, theirs) {
    const mine = e.seat === me;
    if (quick()) { // no travel: whatever changed keeps an outline for a moment
      const changed = [...own.came, ...pets.came].map((c) => c.node).concat(theirs.came, e.type === 'take' ? market[e.slot].node : e.type === 'sell' ? tubes[e.metal].node : e.slots.map((i) => market[i].node));
      for (const node of changed) { node.classList.add('is-new'); later(() => node.classList.remove('is-new'), 1400); }
      api.sound({ sell: 'coin', gather: 'jelly', deal: 'card' }[e.type] ?? 'clink');
      return 700;
    }
    /** Where metals and jellyfish go when a player takes them, and where they come from when they are given. */
    const home = (card) => {
      if (!mine && card === JELLY) return { to: rect(haze), show: () => {} };
      const node = !mine ? theirs.came.shift() : (card === JELLY ? pets : own).came.find((c) => c.card === card && !c.node.classList.contains('is-coming'))?.node;
      return node ? { to: rect(node.firstElementChild), show: awaited(node) } : { to: around(middle(rect(closed)), 40, 52), show: () => {} };
    };
    const leaving = [...own.left, ...pets.left];
    const origin = (card) => {
      if (!mine) return card === JELLY ? rect(haze) : theirs.left.shift() ?? around(middle(rect(closed)), 40, 52);
      const at = leaving.findIndex((c) => c.card === card);
      return at < 0 ? null : leaving.splice(at, 1)[0].from;
    };
    const carry = (card, from, delay) => {
      const { to, show } = home(card), soft = card === JELLY;
      fly({ html: picture(card), cls: soft ? 'is-swimming' : '', from, to, delay, ms: soft ? 1250 : 860, bend: soft ? 0.2 : 0.1, tilt: soft ? 9 : 3, cover: mine || soft ? null : 'close', fade: !mine && soft ? 0 : 1, land: show });
    };

    if (e.type === 'deal') {
      api.sound('card');
      refill([0, 1, 2, 3, 4], 250);
      const from = rect(deck.firstElementChild);
      own.came.forEach((c, i) => fly({ html: tile(c.card), from, to: rect(c.node.firstElementChild), delay: 500 + i * 110, cover: 'late', land: awaited(c.node) }));
      theirs.came.forEach((node, i) => fly({ html: CLOSED, from, to: rect(node.firstElementChild), delay: 500 + i * 110, land: awaited(node) }));
      pets.came.forEach((c, i) => fly({ html: jellyHTML(), cls: 'is-swimming', from, to: rect(c.node.firstElementChild), delay: 900 + i * 140, ms: 1200, bend: 0.2, hide: true, land: awaited(c.node) }));
      return 1800;
    }
    if (e.type === 'take') {
      api.sound('clink');
      carry(e.metal, was.market[e.slot], 0);
      refill([e.slot], 420);
      return 1500;
    }
    if (e.type === 'gather') {
      api.sound('jelly');
      e.slots.forEach((i, k) => carry(JELLY, was.market[i], k * 150));
      refill(e.slots, 520);
      return 1900;
    }
    if (e.type === 'swap') {
      api.sound('clink');
      if (e.gave.includes(JELLY)) later(() => api.sound('jelly'), 330);
      e.took.forEach((card, k) => { if (k) later(() => api.sound('clink'), k * 130); carry(card, was.market[e.slots[k]], k * 130); });
      e.gave.forEach((card, k) => {
        const s = market[e.slots[k]], show = awaited(s.front, s), to = face(s), soft = card === JELLY;
        fly({ html: picture(card), cls: soft ? 'is-swimming' : '', from: origin(card), to, delay: 330 + k * 130, ms: soft ? 1150 : 860, bend: soft ? 0.2 : 0.1, tilt: soft ? -9 : -3, cover: mine || soft ? null : 'open', hide: !mine && soft, land: () => { show(); if (!soft) api.sound('clink'); ripple([middle(to)[0], to.top + to.height * 1.02], `mt-${card}`, to.width); } });
      });
      return 1900;
    }

    // A sale: the metals melt into the top of their column, and as many lights leave it for the seller.
    const { cells } = tubes[e.metal], first = cells.length - state.prices[e.metal].length - e.coins.length, top = rect(cells[clamp(first, 0, cells.length - 1)]), surface = [middle(top)[0], e.coins.length ? top.top + 6 : rect(tubes[e.metal].node.firstElementChild).bottom - 12];
    const bank = plates[e.seat].chips, tone = `mt-${e.metal}`, goal = around(middle(rect(mine ? plates[me].credits : bank)), 30);
    api.sound('clink');
    for (let k = 0; k < e.count; k++) fly({ html: tile(e.metal), from: origin(e.metal), to: around(surface, top.width * 0.5, top.width * 0.62), delay: k * 80, ms: 640, bend: 0.05, cover: mine ? null : 'open', fade: 0 });
    later(() => { ripple(surface, tone, top.width * 1.3); motes(surface, tone, top.width * 0.8); }, 600);
    if (mine) showCredits(state.credits - sum(e.coins) - (e.bonus?.value ?? 0));
    const lights = [...bank.querySelectorAll('.is-coming:not(.is-bead)')];
    e.coins.forEach((value, k) => {
      const cell = rect(cells[clamp(first + k, 0, cells.length - 1)]);
      fly({ html: `<span class="mm-chip">${value}</span>`, cls: tone, from: around(middle(cell), 46), to: goal, delay: CHIP_AT + k * CHIP_GAP, ms: 900, bend: 0.16, fade: 0.2, hide: true, land: () => { api.sound('coin'); lights[k]?.classList.remove('is-coming'); if (mine) showCredits(purse + value); } });
    });
    let end = CHIP_AT + e.coins.length * CHIP_GAP + 900;
    if (e.bonus) {
      const { size, value } = e.bonus;
      fly({ html: bubbleSVG(size, value), from: rect(bubbles[size].firstElementChild), to: goal, delay: end - 700, ms: 1100, bend: 0.2, fade: 0.3, hide: true, land: () => { api.sound('coin'); bank.querySelector('.is-bead.is-coming')?.classList.remove('is-coming'); if (mine) showCredits(purse + (value ?? 0)); } });
      end += 500;
    }
    return end + 200;
  }

  // ------------------------------------------------------------ the end of a round

  function openLedger(aloud) {
    if (book?.n === state.last.n) return;
    const { tally, over } = state, seats = [me, other], still = quick() || !aloud, STEP = 230;
    book = { n: state.last.n };
    const chip = (value, metal) => el('i', { class: `mm-cell is-next mt-${metal}`, style: { '--v': value } }, String(value));
    const rows = [
      ...METALS.map((m) => ({ icon: metalSVG(m), label: m, cells: (s) => tally.books[s].coins[m].map((v) => chip(v, m)), worth: (s) => sum(tally.books[s].coins[m]) })),
      { icon: bubbleSVG(5), label: 'bonus', cells: (s) => tally.books[s].extras.map((b) => el('span', { class: 'mm-bonus', html: bubbleSVG(b.size, b.value ?? 0) })), worth: (s) => sum(tally.books[s].extras.map((b) => b.value ?? 0)) },
      { icon: jellyHTML(), label: 'jellyfish', cells: (s) => [el('span', { class: 'mm-many' }, String(tally.books[s].jellies)), tally.bloom === s ? chip(5, JELLY) : null], worth: (s) => (tally.bloom === s ? 5 : 0) },
    ];
    const totals = seats.map((s) => el('b', { 'data-testid': s === me ? 'total-me' : 'total-partner' }));
    const names = seats.map((s) => el('span', { class: 'mm-name' }, name(s)));
    const title = el('h2', { 'data-testid': 'round-result' });
    const next = el('button', { class: 'btn btn--primary', type: 'button', 'data-testid': 'next-round', onclick: () => { if (!sent) send({ type: 'next' }); } }, 'Next round');
    render(ledger,
      el('div', { class: 'mm-book' },
        el('header', { class: 'mm-totals' }, seats.map((s, k) => el('div', { class: `mm-total mm-total--${s === me ? 'me' : 'partner'}` }, names[k], totals[k]))),
        el('div', { class: 'mm-lines' }, rows.map((r, i) => el('div', { class: 'mm-line', style: { '--i': i } },
          seats.map((s) => el('span', { class: 'mm-part' }, el('span', { class: 'mm-cells' }, r.cells(s)), el('b', { class: 'mm-worth' }, r.worth(s) ? String(r.worth(s)) : ''))),
          el('span', { class: 'mm-icon', role: 'img', 'aria-label': r.label, html: r.icon })))),
        el('footer', { class: 'mm-verdict' }, title, over ? dock : next)));
    book.rename = () => { names[1].textContent = name(other); };

    // The totals grow line by line, then the round has a winner.
    const upTo = (n) => seats.forEach((s, k) => { totals[k].textContent = String(sum(rows.slice(0, n).map((r) => r.worth(s)))); });
    const finish = () => {
      upTo(rows.length);
      ledger.classList.add('is-settled');
      if (tally.winner !== null) ledger.dataset.winner = tally.winner === me ? 'me' : 'partner';
      const count = { bonuses: (s) => tally.books[s].extras.length, chips: (s) => sum(METALS.map((m) => tally.books[s].coins[m].length)) }[tally.by];
      const by = tally.winner !== null && count ? `, ${count(tally.winner)} ${tally.by} to ${count(1 - tally.winner)}` : '';
      title.textContent = tally.winner === null ? 'Nobody wins this round' : `${tally.winner === me ? 'You win' : `${name(tally.winner)} wins`} the round${by}`;
      title.hidden = state.best === 1 && !by; // the panel below says the same
      if (aloud) api.sound(tally.winner === other ? 'lose' : 'win');
      if (over) later(() => settle(over.winner), still ? 0 : 900);
    };
    ledger.classList.toggle('is-still', still);
    ledger.classList.remove('is-settled');
    delete ledger.dataset.winner;
    ledger.hidden = false;
    if (wrap.dataset.phase !== 'tally') wrap.style.setProperty('--sink', `${Math.round(rect(wrap).bottom - rect(city).bottom)}px`);
    wrap.dataset.phase = 'tally';
    upTo(0);
    if (still) return finish();
    rows.forEach((_, i) => later(() => { if (!book) return; upTo(i + 1); if (seats.some((s) => rows[i].worth(s))) api.sound('coin'); }, 420 + i * STEP));
    return later(() => { if (book) finish(); }, 420 + rows.length * STEP + 250);
  }

  function settle(winner) {
    const score = state.best === 3 ? `${state.wins[me]} to ${state.wins[other]}` : `${state.tally.totals[me]} to ${state.tally.totals[other]}`;
    api.result({ tone: winner === null ? 'neutral' : winner === me ? 'win' : 'lose', title: winner === null ? 'A draw' : winner === me ? 'You win' : `${name(winner)} wins`, subtitle: score });
  }

  function closeLedger() {
    book = null;
    ledger.hidden = true;
    wrap.dataset.phase = 'trade';
  }

  // ------------------------------------------------------------ lifecycle

  function update(raw, info = {}) {
    const before = state, next = vet(raw), e = next.last;
    const moved = !before || e.n !== before.last.n, fresh = !info.initial && !!before && e.n > before.last.n;
    if (moved) landAll();
    const was = fresh ? { market: market.map(face) } : null;
    state = next;
    if (moved) {
      if (!fresh || e.seat === me || e.type === 'deal') { for (const c of [...hand, ...bloom]) c.up = c.up && fresh && e.type !== 'deal'; marked = []; }
      sent = false;
      rest(state.turn === me && !state.tally ? WAKE_MS : undefined);
    } else if (sent) rest(info.pending ? undefined : 0);
    if (!state.tally && book) closeLedger();
    const selling = fresh && e.type === 'sell' && !quick() ? e : null;
    paintPlates(); paintTubes(fresh ? e : null); paintMarket(); paintChips(selling);
    if (moved || !fresh) showCredits(state.credits);
    if (fresh && e.type === 'deal') { for (const c of [...hand, ...bloom]) c.node.remove(); hand = []; bloom = []; }
    const given = !fresh ? 0 : e.type === 'deal' ? HAND_LIMIT : e.seat !== other ? 0 : e.type === 'sell' ? e.count : e.type === 'swap' ? e.gave.filter((c) => c !== JELLY).length : 0;
    const theirs = paintTheirs(given), own = paintHand(fresh && !quick()), pets = paintBloom(fresh && !quick());
    if (fresh && e.seat === me) for (const c of [...hand, ...bloom]) c.up = false;
    paintPicks();
    past.paint(state.log, fresh);
    const ms = fresh ? effects(e, was, own, pets, theirs) : 0;
    if (state.tally && moved) later(() => { if (state.tally) openLedger(fresh); }, ms);
  }

  /** Escape closes one thing at a time: a note, then what is raised, then the past trades. */
  const onKey = (ev) => {
    if (ev.key !== 'Escape' || ev.defaultPrevented) return;
    if (noted) showNote(null);
    else if (raised().length || !past.isOpen()) lower();
    else past.close();
  };
  document.addEventListener('keydown', onKey);
  wrap.addEventListener('pointerdown', (ev) => { pressed = awake; if (noted && !ev.target.closest('.mm-bonuses')) showNote(null); }, true);
  const offPlayers = api.onPlayers(() => { if (!state) return; paintPlates(); closed.setAttribute('aria-label', `${name(other)} holds ${state.theirs.cards} metals`); book?.rename(); past.rename(); });

  return {
    update,
    destroy() {
      dead = true;
      offPlayers?.();
      document.removeEventListener('keydown', onKey);
      timers.forEach(clearTimeout);
      air.clear();
      wrap.remove();
    },
  };
}
