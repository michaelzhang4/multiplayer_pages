// Hanabi table: partner's hand on top, the five fireworks in the middle, my hand face down, one action panel below.
// The view only ever knows what view(state, seat) reveals. Nothing here costs a card or a token in a single tap:
// you pick a clue or a card first, then confirm.
import { el, render } from '../../core/dom.js';
import { COPIES, FUSES, MAX_CLUES, RANKS, SUITS, legal, possible, suitMax, touched } from './logic.js';
import { burstSVG, fuseSVG, lanternSVG, symbolSVG } from './art.js';

const THESE = ['', 'this one', 'these two', 'these three', 'these four', 'these five'];
const capital = (s) => s[0].toUpperCase() + s.slice(1);
const cardName = (c) => `${c.suit} ${c.rank}`;
const clueWords = (kind, value, n) => (kind === 'rank'
  ? (n === 1 ? `this one is a ${value}` : `${THESE[n]} are ${value}s`)
  : `${THESE[n]} ${n === 1 ? 'is' : 'are'} ${value}`);
const list = (items, word = 'and') => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${word} ${items.at(-1)}`);

export function mount(root, api) {
  const me = api.seat, other = api.other;
  let state = null;
  let pick = null;    // { mode: 'mine' | 'theirs', id } or { mode: 'clue', kind, value }
  let hover = null;   // clue being previewed without a commitment: { kind, value }
  let busy = false;   // an action of mine is on its way
  let shownResult = false, dead = false;
  const timers = new Set();
  const cards = new Map(); // id -> { node, paint }
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!dead) fn(); }, ms); timers.add(t); return t; };
  const name = (seat) => (seat === me ? 'You' : api.players?.[seat]?.name || 'Partner');
  const partner = () => name(other);

  // ------------------------------------------------------------ skeleton

  const whoPartner = el('span', { class: 'hb-who__name' }), turnPartner = el('span', { class: 'hb-turn' });
  const turnMine = el('span', { class: 'hb-turn' });
  const handPartner = el('div', { class: 'hb-hand', role: 'group' });
  const handMine = el('div', { class: 'hb-hand', role: 'group', 'aria-label': 'Your hand' });
  const legend = el('span', { class: 'hb-legend' });
  const stats = el('div', { class: 'hb-stats' });
  const sky = el('div', { class: 'hb-sky' });
  const key = el('p', { class: 'hb-key hb-tally suit-white', 'aria-hidden': 'true', html: '<i class="is-gone">1</i> discarded <i class="is-played">1</i> played <i class="is-left">1</i> still to come' });
  const note = el('p', { class: 'hb-note', 'data-testid': 'deck-empty', hidden: true });
  const news = el('p', { class: 'hb-news', role: 'status', 'aria-live': 'polite', 'data-testid': 'news' });
  const panel = el('section', { class: 'hb-panel', 'aria-label': 'Your actions' });
  const dock = el('div', { class: 'hb-dock', 'data-result-dock': '' }); // the result takes the place of the actions, so both hands stay in view
  const historyList = el('ol', { class: 'hb-log' });
  const history = el('aside', { class: 'hb-history', 'aria-label': 'History', 'data-testid': 'history-panel', hidden: true },
    el('header', {}, el('h2', {}, 'History'),
      el('button', { class: 'hb-close', type: 'button', 'aria-label': 'Close history', onclick: () => toggleHistory(false) }, '✕')),
    historyList);
  const historyButton = el('button', {
    class: 'hb-history-btn', type: 'button', 'data-testid': 'history', 'aria-expanded': 'false', onclick: () => toggleHistory(),
  }, 'History');
  const fx = el('div', { class: 'hb-fx', 'aria-hidden': 'true' });

  const wrap = el('div', { class: 'g-hanabi hb' },
    el('div', { class: 'hb-layout' },
      el('section', { class: 'hb-zone hb-zone--partner' },
        el('header', { class: 'hb-head' }, el('span', { class: 'hb-who' }, el('i', { class: 'hb-dot hb-dot--partner' }), whoPartner), turnPartner, legend),
        handPartner),
      el('section', { class: 'hb-table', 'aria-label': 'Table' }, stats, sky, key),
      el('div', {}, news, note),
      el('section', { class: 'hb-zone hb-zone--mine' },
        el('header', { class: 'hb-head' }, el('span', { class: 'hb-who' }, el('i', { class: 'hb-dot hb-dot--me' }), el('span', { class: 'hb-who__name' }, 'Your hand')), turnMine, historyButton),
        handMine),
      panel),
    history, fx);
  root.append(wrap);

  const columns = Object.fromEntries(SUITS.map((suit) => {
    const burst = el('div', { class: 'hb-fw__burst' }), label = el('div', { class: 'hb-fw__label' }), tally = el('div', { class: 'hb-tally' });
    const node = el('div', { class: `hb-fw suit-${suit}`, role: 'img', 'data-testid': `firework-${suit}` }, burst, label, tally);
    sky.append(node);
    return [suit, { node, burst, label, tally, key: '' }];
  }));

  function toggleHistory(open = history.hidden) {
    history.hidden = !open;
    historyButton.setAttribute('aria-expanded', String(open));
    (open ? history.querySelector('.hb-close') : historyButton).focus({ preventScroll: true });
  }

  // ------------------------------------------------------------ words

  /** One sentence for one event. Plain strings only: names are untrusted and end up in text nodes. */
  function sentence(e, inHistory = false) {
    const who = name(e.seat), to = e.seat === me ? partner() : 'you';
    switch (e.type) {
      case 'deal': return `${who} ${e.seat === me ? 'go' : 'goes'} first.`;
      case 'clue': {
        if (!inHistory) return `${who} told ${to}: ${clueWords(e.kind, e.value, e.cards.length)}.`;
        const where = e.slots.map((s) => s + 1);
        const what = e.kind === 'rank' ? (where.length > 1 ? `${e.value}s` : `a ${e.value}`) : e.value;
        return `${who} told ${to}: card${where.length > 1 ? 's' : ''} ${list(where)} ${where.length > 1 ? 'are' : 'is'} ${what}.`;
      }
      case 'play':
        if (!e.ok) return `${who} misplayed the ${cardName(e.card)}.`;
        return `${who} played the ${cardName(e.card)}.${e.complete ? ` ${capital(e.card.suit)} is complete${e.token ? ' and a clue token comes back' : ''}.` : ''}`;
      case 'discard': return `${who} discarded the ${cardName(e.card)}${inHistory ? '' : ' and got a clue token back'}.`;
      case 'pass': return `${who} had no move and passed.`;
      default: return '';
    }
  }

  function newsText() {
    const e = state.last;
    let text = sentence(e);
    if (e.type === 'play' && !e.ok) {
      const left = state.fuseLimit === null ? null : state.fuseLimit - state.strikes;
      text += left === null ? ` That makes ${state.strikes} misplay${state.strikes === 1 ? '' : 's'}.`
        : left > 0 ? ` One fuse burned, ${left} left.` : ' That was the last fuse.';
    }
    return text;
  }

  // ------------------------------------------------------------ cards

  const newestId = (hand) => (hand.length ? hand[hand.length - 1].id : -1);

  const faceHTML = (c, extra = '') => `<span class="hb-face suit-${c.suit}"><span class="hb-rank">${c.rank}</span>${symbolSVG(c.suit)}${burstSVG(c.suit, c.rank, c.rank)}${extra}</span>`;

  const suitPips = (suits, all) => (all ? SUITS : suits).map((s) => `<i class="hb-pip suit-${s}${suits.includes(s) ? '' : ' is-out'}">${symbolSVG(s)}</i>`).join('');
  const rankPips = (ranks, all) => (all ? RANKS : ranks).map((r) => `<i class="hb-pip${ranks.includes(r) ? '' : ' is-out'}">${r}</i>`).join('');

  /** What a player knows about a card of theirs, in one line: certain things big, leftovers small, nothing as a dash. */
  function knowledgeHTML(know) {
    const { suits, ranks } = possible(know);
    const part = (left, pips, cls) => (left.length === 5 ? '' : `<span class="${left.length === 1 ? 'is-sure' : 'is-maybe'} ${cls}">${pips(left)}</span>`);
    return part(suits, suitPips, 'is-suit') + part(ranks, rankPips, 'is-rank') || '<span class="is-none">no clue yet</span>';
  }

  const isBlank = (know) => { const { suits, ranks } = possible(know); return suits.length + ranks.length === 10; };
  function knowledgeWords(know) {
    if (isBlank(know)) return 'no clue yet';
    const { suits, ranks } = possible(know);
    return `${suits.length === 5 ? 'any colour' : list(suits, 'or')}, ${ranks.length === 5 ? 'any number' : list(ranks, 'or')}`;
  }

  function backHTML(know) {
    const { suits, ranks } = possible(know);
    const suit = suits.length === 1 ? suits[0] : null, rank = ranks.length === 1 ? ranks[0] : null;
    const hints = (suits.length > 1 && suits.length < 5 ? `<span class="hb-hint">${suitPips(suits)}</span>` : '')
      + (ranks.length > 1 && ranks.length < 5 ? `<span class="hb-hint">${rankPips(ranks)}</span>` : '');
    return `<span class="hb-face hb-back${suit ? ` is-suited suit-${suit}` : ''}">
      <span class="hb-shell">${suit ? symbolSVG(suit) : ''}</span>${rank ? `<span class="hb-rank">${rank}</span>` : ''}
      <span class="hb-hints">${hints}</span>
      <span class="hb-could"><b>${suitPips(suits, true)}</b><b>${rankPips(ranks, true)}</b></span></span>`;
  }

  function paintHand(box, seat) {
    const hand = state.hands[seat], open = seat !== me || !!state.over;
    const keep = new Set(hand.map((c) => c.id));
    for (const node of [...box.children]) {
      if (!keep.has(Number(node.dataset.cardId))) { cards.delete(Number(node.dataset.cardId)); node.remove(); }
    }
    const told = new Set(state.last.type === 'clue' && !state.over ? state.last.cards : []);
    hand.forEach((c, slot) => {
      let entry = cards.get(c.id);
      if (!entry) {
        const node = el('button', { class: 'hb-card', type: 'button', 'data-card-id': c.id, 'data-seat': seat, onclick: () => choose(seat, c.id) });
        entry = { node, key: '' };
        cards.set(c.id, entry);
        box.append(node); // hands only ever lose a card and gain one at the end
        if (state.last.n > 0 && !firstPaint) { node.classList.add('is-drawn'); later(() => node.classList.remove('is-drawn'), 700); }
      }
      const { node } = entry;
      node.dataset.slot = slot;
      node.classList.toggle('is-told', told.has(c.id));
      node.classList.toggle('is-newest', c.id === newestId(hand) && !state.over);
      const key = JSON.stringify([open, !!state.over, c]);
      if (key !== entry.key) {
        const flip = entry.key && open && seat === me;
        entry.key = key;
        node.innerHTML = open
          ? faceHTML(c, c.lastCopy && !state.over ? '<span class="hb-last">last one</span>' : '') + (seat === me ? '' : `<span class="hb-know">${knowledgeHTML(c.know)}</span>`)
          : backHTML(c.know);
        if (flip) node.classList.add('is-revealed');
      }
      const where = `${seat === me ? 'Your' : `${partner()}'s`} card ${slot + 1}${c.id === newestId(hand) ? ', newest' : ''}`;
      node.setAttribute('aria-label', seat === me
        ? (open ? `${where}: ${cardName(c)}` : `${where}: ${knowledgeWords(c.know)}`)
        : `${where}: ${cardName(c)}${c.lastCopy ? ', last copy' : ''}. They know: ${knowledgeWords(c.know)}`);
    });
  }

  // ------------------------------------------------------------ table

  function paintStats() {
    const left = state.fuseLimit === null ? null : Math.max(0, state.fuseLimit - state.strikes);
    render(stats,
      el('div', { class: 'hb-stat hb-stat--score' },
        el('span', { class: 'hb-score' }, el('b', { 'data-testid': 'score' }, String(state.score)), ' of ', el('b', { 'data-testid': 'max-score' }, String(state.max))),
        el('span', { class: 'hb-stat__label' }, state.max < 25 ? 'still possible' : 'score')),
      el('div', { class: 'hb-stat', title: 'Clue tokens' },
        el('span', { class: 'hb-lanterns', html: Array.from({ length: MAX_CLUES }, (_, i) => lanternSVG(i < state.clues)).join('') }),
        el('span', { class: 'hb-stat__label' }, el('b', { 'data-testid': 'clues' }, String(state.clues)), state.clues === 1 ? ' clue' : ' clues')),
      el('div', { class: 'hb-stat', title: 'Fuses' },
        left === null ? el('span', { class: 'hb-fuses', html: fuseSVG(false) })
          : el('span', { class: 'hb-fuses', html: Array.from({ length: FUSES }, (_, i) => fuseSVG(i < left)).join('') }),
        left === null
          ? el('span', { class: 'hb-stat__label', 'data-testid': 'fuses' }, el('b', { 'data-testid': 'misplays' }, String(state.strikes)), state.strikes === 1 ? ' misplay' : ' misplays')
          : el('span', { class: 'hb-stat__label' }, el('b', { 'data-testid': 'fuses' }, String(left)), left === 1 ? ' fuse' : ' fuses')),
      el('div', { class: 'hb-stat', title: 'Cards left in the deck' },
        el('span', { class: `hb-deck${state.deck ? '' : ' is-empty'}` }),
        el('span', { class: 'hb-stat__label' }, el('b', { 'data-testid': 'deck' }, String(state.deck)), state.deck === 1 ? ' card' : ' cards')));
    note.hidden = !!state.over || state.deck > 0;
    note.textContent = `Deck is empty. Keep going until you reach ${state.max}.`;
  }

  function paintSky() {
    for (const suit of SUITS) {
      const col = columns[suit], height = state.fireworks[suit], top = suitMax(state, suit);
      const gone = RANKS.map((r) => state.discard.filter((c) => c.suit === suit && c.rank === r).length);
      const key = JSON.stringify([height, top, gone]);
      if (key === col.key) continue;
      col.key = key;
      col.node.dataset.height = height;
      col.node.classList.toggle('is-complete', height === 5);
      col.node.classList.toggle('is-capped', top < 5);
      col.burst.innerHTML = burstSVG(suit, height, top);
      col.label.innerHTML = `${symbolSVG(suit)}<b>${height}</b>${top < 5 ? `<small>max ${top}</small>` : ''}`;
      col.tally.innerHTML = RANKS.map((r, i) => {
        // One cell per copy: filled = discarded, outlined = played, plain = still around.
        const cells = Array.from({ length: COPIES[r] }, (_, k) => (k < gone[i] ? `<i class="is-gone">${r}</i>`
          : k === gone[i] && r <= height ? `<i class="is-played">${r}</i>` : `<i class="is-left">${k ? '' : r}</i>`)).join('');
        return `<span class="${gone[i] === COPIES[r] ? 'is-dead' : ''}">${cells}</span>`;
      }).join('');
      const lost = RANKS.flatMap((r, i) => (gone[i] ? [`${gone[i]} of ${COPIES[r]} ${r}s`] : []));
      col.node.setAttribute('aria-label', `${capital(suit)}: ${height} of ${top}${top < 5 ? ' still possible' : ''}. Discarded: ${lost.length ? lost.join(', ') : 'none'}.`);
      col.node.title = `${capital(suit)}. Discarded: ${lost.length ? lost.join(', ') : 'none'}`;
    }
  }

  function paintHistory() {
    render(historyList, [...state.log].reverse().map((e) => el('li', { value: e.n, class: `is-${e.type}${e.ok === false ? ' is-bad' : ''}` },
      el('i', { class: `hb-dot hb-dot--${e.seat === me ? 'me' : 'partner'}` }), el('span', {}, sentence(e, true)))),
    state.over && state.undrawn?.length ? el('li', { class: 'is-rest' }, el('span', {}, `Still in the deck: ${state.undrawn.map(cardName).join(', ')}.`)) : null);
  }

  function paintTurns() {
    const mine = state.turn === me && !state.over;
    wrap.dataset.turn = state.over ? 'over' : mine ? 'me' : 'partner';
    whoPartner.textContent = `${partner()}'s hand`;
    handPartner.setAttribute('aria-label', `${partner()}'s hand`);
    legend.textContent = state.over ? '' : 'Below: what they know';
    for (const seat of [0, 1]) {
      const on = !state.over && state.turn === seat;
      root.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark: on ? 'turn' : null, label: on ? (seat === me ? 'your turn' : 'their turn') : '' } }));
    }
    turnMine.textContent = mine ? 'Your turn' : '';
    turnPartner.textContent = state.over || mine ? '' : partner().length > 10 ? 'Their turn' : `${partner()}'s turn`;
    news.textContent = newsText();
    news.dataset.kind = state.last.type === 'play' && !state.last.ok ? 'bad' : state.last.type === 'play' ? 'good' : state.last.type;
  }

  // ------------------------------------------------------------ choosing and confirming

  const myTurn = () => !!state && !state.over && state.turn === me && !busy;
  const same = (a, b) => !!a && !!b && a.kind === b.kind && a.value === b.value;

  function choose(seat, id) {
    if (!state || state.over) return;
    const mode = seat === me ? 'mine' : 'theirs';
    pick = pick?.mode === mode && pick.id === id ? null : { mode, id };
    hover = null;
    api.sound('click');
    paintChoice();
  }

  function arm(clue) {
    pick = pick?.mode === 'clue' && same(pick, clue) ? null : { mode: 'clue', ...clue };
    hover = null;
    api.sound('click');
    paintChoice();
    if (pick) panel.querySelector('[data-testid="clue-confirm"]')?.focus({ preventScroll: true });
  }

  function cancel() { if (pick || hover) { pick = hover = null; paintChoice(); } }

  function send(action) {
    if (!myTurn()) return;
    busy = true; pick = hover = null;
    paintChoice();
    later(() => { if (busy) { busy = false; paintChoice(); } }, 4000);
    api.dispatch(action);
  }

  /** Rings and dimming on the cards, for the current pick or hover. */
  function paintMarks() {
    const clue = hover ?? (pick?.mode === 'clue' ? pick : null);
    const hit = clue ? touched(state.hands[other], clue.kind, clue.value) : null;
    for (const c of state.hands[other]) {
      const cls = cards.get(c.id)?.node.classList;
      cls?.toggle('is-target', !!hit?.includes(c.id));
      cls?.toggle('is-dim', !!hit && !hit.includes(c.id));
      cls?.toggle('is-picked', pick?.mode === 'theirs' && pick.id === c.id);
    }
    for (const c of state.hands[me]) {
      const node = cards.get(c.id)?.node, on = pick?.mode === 'mine' && pick.id === c.id;
      node?.classList.toggle('is-picked', on);
      node?.setAttribute('aria-pressed', String(on));
    }
  }

  function paintChoice() {
    if (!state) return;
    if (pick?.id !== undefined && !state.hands[pick.mode === 'mine' ? me : other].some((c) => c.id === pick.id)) pick = null;
    if (pick?.mode === 'clue' && (!myTurn() || !touched(state.hands[other], pick.kind, pick.value).length)) pick = null;
    if (state.over) { if (!dock.isConnected) render(panel, dock); paintMarks(); return; }
    const focused = panel.contains(document.activeElement) ? document.activeElement.dataset.testid : null;
    render(panel, page());
    if (focused) panel.querySelector(`[data-testid="${focused}"]:not(:disabled)`)?.focus({ preventScroll: true });
    paintMarks();
  }

  const button = (testid, cls, onclick, disabled, ...content) => el('button', { class: `btn ${cls}`, type: 'button', 'data-testid': testid, disabled, onclick }, content);
  const cancelButton = () => button('cancel', 'btn--ghost hb-cancel', cancel, false, 'Cancel');
  const prompt = (...content) => el('div', { class: 'hb-prompt' }, content);

  function page() {
    const can = legal(state, me), mine = myTurn();
    if (mine && can.pass) {
      return [prompt(el('span', {}, 'You have no cards left and no clue to give.'), el('small', {}, `${partner()} carries on.`)),
        el('div', { class: 'hb-choice' }, button('pass', 'btn--primary', () => send({ type: 'pass' }), false, 'Pass'))];
    }
    if (pick?.mode === 'mine') return myCardPage(can, mine);
    if (pick?.mode === 'theirs') return theirCardPage(can, mine);
    return cluePage(can, mine);
  }

  /** Everything a card of mine can still be: what the clues allow, minus cards I can already see somewhere else. */
  function candidates(know) {
    const { suits, ranks } = possible(know), at = (suit, rank) => (c) => c.suit === suit && c.rank === rank;
    const seen = (suit, rank) => state.discard.filter(at(suit, rank)).length + state.hands[other].filter(at(suit, rank)).length + (rank <= state.fireworks[suit] ? 1 : 0);
    return suits.flatMap((suit) => ranks.filter((rank) => seen(suit, rank) < COPIES[rank]).map((rank) => ({ suit, rank })));
  }

  /** What follows from that for certain, or null. */
  function advice(know) {
    const all = candidates(know);
    if (!all.length) return null;
    if (all.every((c) => c.rank === state.fireworks[c.suit] + 1)) return 'It fits, whichever it is.';
    if (all.every((c) => c.rank <= state.fireworks[c.suit] || c.rank > suitMax(state, c.suit))) return 'No longer needed, so it is safe to discard.';
    return null;
  }

  function myCardPage(can, mine) {
    const slot = state.hands[me].findIndex((c) => c.id === pick.id), card = state.hands[me][slot];
    const why = [advice(card.know), !mine ? `Wait for ${partner()} to finish their turn.` : !can.discard ? 'Clue tokens are full, so you can\'t discard.' : 'A discard gives you one clue token back.'].filter(Boolean).slice(0, 1 + !can.discard).join(' ');
    return [
      prompt(el('span', {}, `Your card ${slot + 1}: ${knowledgeWords(card.know)}.`), el('small', { 'data-testid': 'why' }, why)),
      el('div', { class: 'hb-choice' },
        button('play', 'btn--primary', () => send({ type: 'play', card: card.id }), !mine || !can.play, 'Play it'),
        button('discard', '', () => send({ type: 'discard', card: card.id }), !mine || !can.discard, 'Discard it'),
        cancelButton()),
    ];
  }

  function theirCardPage(can, mine) {
    const card = state.hands[other].find((c) => c.id === pick.id);
    const why = !mine ? `Wait for ${partner()} to finish their turn.` : !can.clue ? 'No clue tokens left. Discard a card to get one back.' : isBlank(card.know) ? `${partner()} has no clue about it yet.` : `${partner()} knows: ${knowledgeWords(card.know)}.`;
    const offer = (kind, value, label, testid) => {
      const n = touched(state.hands[other], kind, value).length;
      const node = button(testid, `hb-offer suit-${card.suit}`, () => arm({ kind, value }), !mine || !can.clue, label, el('small', {}, n === 1 ? 'only this card' : `${n} cards`));
      return previewing(node, { kind, value });
    };
    return [
      prompt(el('span', {}, `Clue about the ${cardName(card)}?`), el('small', { 'data-testid': 'why' }, why)),
      el('div', { class: 'hb-choice' },
        offer('colour', card.suit, el('span', { class: 'hb-offer__name', html: `${symbolSVG(card.suit)} ${capital(card.suit)}` }), 'offer-colour'),
        offer('rank', card.rank, el('span', { class: 'hb-offer__name' }, `Number ${card.rank}`), 'offer-rank'),
        cancelButton()),
    ];
  }

  function cluePage(can, mine) {
    const armed = pick?.mode === 'clue' ? pick : null;
    const ready = mine && can.clue;
    const clueButton = (kind, value, content, cls, label) => {
      const hits = touched(state.hands[other], kind, value).length;
      const node = el('button', {
        class: `hb-clue ${cls}`, type: 'button', 'data-testid': `clue-${kind}-${value}`, disabled: !ready || !hits, 'aria-pressed': String(same(armed, { kind, value })),
        'aria-label': `${label}: ${hits ? `touches ${hits} card${hits === 1 ? '' : 's'}` : 'touches nothing'}`, onclick: () => arm({ kind, value }),
      }, content);
      return previewing(node, { kind, value });
    };
    let head;
    if (armed) {
      const n = touched(state.hands[other], armed.kind, armed.value).length;
      head = el('div', { class: 'hb-prompt hb-prompt--confirm' }, el('span', { 'data-testid': 'clue-preview' }, `Tell ${partner()}: ${clueWords(armed.kind, armed.value, n)}.`),
        el('span', { class: 'hb-confirm' }, cancelButton(), button('clue-confirm', 'btn--primary', () => send({ type: 'clue', kind: armed.kind, value: armed.value }), false, 'Give clue')));
    } else if (mine) {
      head = can.clue ? prompt(el('span', {}, `Give ${partner()} a clue, or pick one of your cards.`))
        : prompt(el('span', {}, 'Pick one of your cards.'), el('small', { 'data-testid': 'why' }, state.clues ? `${partner()} has no cards to clue.` : 'No clue tokens left. Discard a card to get one back.'));
    } else head = prompt(el('span', {}, busy ? 'One moment…' : `Waiting for ${partner()}.`), busy ? null : el('small', {}, 'Tap your cards to check what they could be.'));
    return [head, el('div', { class: 'hb-clues' },
      el('div', { class: 'hb-row', role: 'group', 'aria-label': 'Clue a colour' }, SUITS.map((s) => clueButton('colour', s, [el('span', { class: 'hb-clue__sym', html: symbolSVG(s) }), el('span', { class: 'hb-clue__name' }, capital(s))], `suit-${s}`, capital(s)))),
      el('div', { class: 'hb-row', role: 'group', 'aria-label': 'Clue a number' }, RANKS.map((r) => clueButton('rank', r, String(r), 'hb-clue--rank', `Number ${r}`))))];
  }

  /** Hovering or focusing a clue shows which cards it would touch, before anything is chosen. */
  function previewing(node, clue) {
    const on = () => { if (!node.disabled) { hover = clue; paintMarks(); } };
    const off = () => { if (same(hover, clue)) { hover = null; paintMarks(); } };
    node.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') on(); });
    node.addEventListener('pointerleave', off);
    node.addEventListener('focus', () => { if (node.matches(':focus-visible')) on(); });
    node.addEventListener('blur', off);
    return node;
  }

  // ------------------------------------------------------------ effects

  const rectOf = (node) => node?.getBoundingClientRect();
  const centre = (r) => { const b = rectOf(fx); return [r.left + r.width / 2 - b.left, r.top + r.height / 2 - b.top]; };

  function spark(x, y, cls, keyframes, options, size = 6) {
    const node = el('i', { class: `hb-spark ${cls}`, style: { left: `${x}px`, top: `${y}px`, width: `${size}px`, height: `${size}px` } });
    fx.append(node);
    const a = node.animate(keyframes, { fill: 'both', ...options });
    a.onfinish = a.oncancel = () => node.remove();
  }

  /** scale 1 for a card, about 2 for a finished suit. */
  function burst(suit, scale = 1) {
    const col = columns[suit];
    col.node.classList.remove('is-pop'); void col.node.offsetWidth; col.node.classList.add('is-pop');
    if (calm.matches) return;
    const r = rectOf(col.burst), [x, y] = centre(r), reach = Math.max(34, Math.min(r.width, r.height) * 0.62) * scale;
    for (let wave = 0; wave < Math.ceil(scale); wave++) {
      const count = 14 + wave * 10;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + wave * 0.2, d = reach * (1 - wave * 0.32) * (0.8 + Math.random() * 0.3);
        const dx = Math.cos(angle) * d, dy = Math.sin(angle) * d;
        spark(x, y, `suit-${suit}`, [
          { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.9)`, opacity: 1, offset: 0.55 },
          { transform: `translate(calc(-50% + ${dx * 1.08}px), calc(-50% + ${dy + 22 * scale}px)) scale(.1)`, opacity: 0 },
        ], { duration: 700 + 350 * scale, delay: wave * 140, easing: 'cubic-bezier(.1,.7,.3,1)' }, 5 + scale * 1.5);
      }
    }
  }

  function fizzle(suit) {
    const col = columns[suit];
    col.node.classList.remove('is-fizzle'); void col.node.offsetWidth; col.node.classList.add('is-fizzle');
    if (calm.matches) return;
    const [x, y] = centre(rectOf(col.burst));
    for (let i = 0; i < 9; i++) {
      const dx = (Math.random() - 0.5) * 46;
      spark(x + dx * 0.2, y, i % 3 ? 'is-ash' : 'is-ember', [
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
        { transform: `translate(${dx}px, ${26 + Math.random() * 34}px) scale(.3)`, opacity: 0 },
      ], { duration: 700 + Math.random() * 400, easing: 'cubic-bezier(.4,0,.9,.6)' });
    }
    spark(x, y, 'is-smoke', [{ transform: 'translate(-50%,-50%) scale(.4)', opacity: 0.6 }, { transform: 'translate(-50%,-110%) scale(2)', opacity: 0 }], { duration: 1100, easing: 'ease-out' }, 34);
  }

  function fly(from, card, target, done) {
    if (!from || calm.matches) return done();
    const b = rectOf(fx), to = rectOf(target);
    const node = el('div', { class: 'hb-fly', html: faceHTML(card), style: { left: `${from.left - b.left}px`, top: `${from.top - b.top}px`, width: `${from.width}px`, height: `${from.height}px`, '--cw': `${from.width}px` } });
    fx.append(node);
    const dx = to.left + to.width / 2 - from.left - from.width / 2, dy = to.top + to.height / 2 - from.top - from.height / 2;
    node.animate([
      { transform: 'none', opacity: 1 },
      { transform: `translate(${dx * 0.7}px, ${dy * 0.7}px) scale(.85)`, opacity: 1, offset: 0.7 },
      { transform: `translate(${dx}px, ${dy}px) scale(.3)`, opacity: 0.2 },
    ], { duration: 460, easing: 'cubic-bezier(.4,.1,.3,1)', fill: 'both' }).onfinish = () => { node.remove(); if (!dead) done(); };
  }

  function effects(e, from) {
    if (e.type === 'clue') api.sound('clue');
    if (e.type === 'discard') { api.sound('card'); fly(from, e.card, columns[e.card.suit].tally, () => {}); }
    if (e.type === 'play' && e.ok) fly(from, e.card, columns[e.card.suit].burst, () => { api.sound(e.complete ? 'win' : 'pop'); burst(e.card.suit, e.complete ? 2.2 : 1); });
    if (e.type === 'play' && !e.ok) fly(from, e.card, columns[e.card.suit].burst, () => { api.sound('error'); fizzle(e.card.suit); });
    if (state.turn === me && !state.over) later(() => api.sound('turn'), 650);
  }

  function finale() {
    const lit = SUITS.filter((s) => state.fireworks[s] > 0);
    if (!lit.length || state.over.reason === 'fuses') return;
    const shots = state.over.reason === 'perfect' ? 12 : 5;
    for (let i = 0; i < shots; i++) later(() => burst(lit[i % lit.length], 1.3 + (i % 3) * 0.5), 500 + i * 230);
  }

  function result(aloud) {
    if (shownResult) return;
    shownResult = true;
    const { reason, score, max } = state.over;
    if (aloud) api.sound(reason === 'fuses' ? 'lose' : 'win');
    const capped = [0, 1, 2, 3, 4].map((top) => [SUITS.filter((s) => suitMax(state, s) === top), top])
      .filter(([suits]) => suits.length).map(([suits, top]) => `${list(suits)} at ${top}`);
    if (reason === 'perfect') api.result({ tone: 'win', title: 'Perfect show', subtitle: '25 of 25. Every firework went up.' });
    else if (reason === 'maximum') api.result({ tone: 'neutral', title: `${score}, the most this deal still allowed`, subtitle: `Lost cards capped ${capped.join(', ')}.` });
    else api.result({ tone: 'lose', title: 'Out of fuses', subtitle: `Three misplays ended the show at ${score}. ${max} was still possible.` });
  }

  // ------------------------------------------------------------ lifecycle

  let firstPaint = true;
  function update(next, info = {}) {
    const before = state;
    const fresh = !info.initial && !!before && next.last.n > before.last.n;
    const e = next.last;
    const from = fresh && e.card ? rectOf(cards.get(e.card.id)?.node.querySelector('.hb-face')) : null;
    if (!before || next.last.n !== before.last.n || !info.pending) busy = false;
    state = next;
    if (fresh) { hover = null; if (e.seat === me) pick = null; }
    paintTurns(); paintStats(); paintSky();
    paintHand(handPartner, other); paintHand(handMine, me);
    paintHistory(); paintChoice();
    firstPaint = false;
    if (fresh) effects(e, from);
    if (state.over) {
      if (fresh) finale();
      later(() => result(fresh), fresh ? (state.over.reason === 'perfect' ? 2600 : 1700) : 0);
    }
  }

  const onKey = (ev) => {
    if (ev.key !== 'Escape' || ev.defaultPrevented) return;
    if (!history.hidden) toggleHistory(false); else cancel();
  };
  document.addEventListener('keydown', onKey);
  sky.addEventListener('click', cancel);
  const offPlayers = api.onPlayers(() => { if (state) { paintTurns(); for (const c of cards.values()) c.key = ''; paintHand(handPartner, other); paintHand(handMine, me); paintHistory(); paintChoice(); } });

  return {
    update,
    destroy() {
      dead = true;
      offPlayers?.();
      document.removeEventListener('keydown', onKey);
      timers.forEach(clearTimeout);
      wrap.remove();
    },
  };
}
