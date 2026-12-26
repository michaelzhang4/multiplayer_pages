// Hanabi table: partner's hand with the hint pad on top, the five fireworks in the middle, my hand face down below.
// The view only ever knows what view(state, seat) reveals. Every control stays where it is and one click is one move.
// With three or four every other hand has a row of its own, and a move is two clicks: a card, then one of two buttons that never move.
import { clamp, el, render } from '../../core/dom.js';
import { COPIES, FUSES, MAX_CLUES, RANKS, SUITS, legal, suitMax, touched } from './logic.js';
import { burstSVG, fuseSVG, lampSVG, lanternSVG, symbolSVG } from './art.js';
import { createFireworks } from './fireworks.js';

/** My controls wake up this long after the turn becomes mine: a click aimed at the moment before must not cost a card. */
const WAKE_MS = 300;

const capital = (s) => s[0].toUpperCase() + s.slice(1);
const cardName = (c) => `${c.suit} ${c.rank}`;

export function mount(root, api) {
  const me = api.seat, seats = clamp(api.players?.length ?? 2, 2, 4), many = seats > 2;
  const others = Array.from({ length: seats - 1 }, (_, i) => (me + 1 + i) % seats), [other] = others; // in the order in which they play after me
  let state = null;
  let chosen = null;  // with three or four: { seat, id } of the card my next move is about
  let awake = false;  // my controls take clicks
  let pressed = false; // they already did when the current press began
  let sent = false;   // an action of mine is on its way
  let alarm = 0;
  let shownResult = false, dead = false;
  const timers = new Set();
  const cards = new Map(); // id -> { node, front, told, play, discard, key }, with three or four { node, front, told, key }
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!dead) fn(); }, ms); timers.add(t); return t; };
  const name = (seat) => (seat === me ? 'You' : api.players?.[seat]?.name || (many ? `Player ${seat + 1}` : 'Partner'));
  const partner = () => name(other);

  // ------------------------------------------------------------ skeleton

  const control = (testid, cls, label, onclick, ...content) => el('button', { class: cls, type: 'button', 'data-testid': testid, 'aria-label': label, 'aria-disabled': 'true', onclick }, content);
  const hintButton = (kind, value, cls, content) => {
    const node = control(`clue-${kind}-${value}`, `hb-hint ${cls}`, `Hint ${value}`, (ev) => hint(ev, kind, value, node), content);
    return node;
  };

  /** A paper lantern hangs at each hand. The one of whoever is to move burns and says so. */
  const lamp = (whose, kind = whose) => {
    const words = el('span', { class: 'hb-turn' });
    return { words, node: el('div', { class: `hb-lamp hb-lamp--${kind}`, 'data-testid': `lantern-${whose}` }, el('span', { class: 'hb-lamp__art', html: lampSVG(`hb-lamp-${whose}`) }), words) };
  };
  const lampMine = lamp('mine'), lampPartner = lamp('partner'), light = () => el('i', { class: 'hb-light' });
  const whoPartner = el('span', { class: 'hb-who__name' });
  const handPartner = el('div', { class: 'hb-hand', role: 'group' });
  const handMine = el('div', { class: 'hb-hand', role: 'group', 'aria-label': 'Your hand' });
  const pad = el('div', { class: 'hb-pad', role: 'group', 'aria-label': 'Hints', 'data-testid': 'hint-pad' },
    SUITS.map((s) => hintButton('colour', s, `suit-${s}`, el('span', { html: symbolSVG(s) }))),
    RANKS.map((r) => hintButton('rank', r, 'hb-hint--rank', String(r))));
  const pass = control('pass', 'hb-act hb-act--play hb-pass', 'Pass', (ev) => send(ev, { type: 'pass' }), 'Pass');
  const stats = el('div', { class: 'hb-stats' });
  const sky = el('div', { class: 'hb-sky' });
  const news = el('p', { class: 'hb-news', role: 'status', 'aria-live': 'polite', 'data-testid': 'news' });
  const historyList = el('ol', { class: 'hb-log' });
  const history = el('aside', { class: 'hb-history', 'aria-label': 'History', 'data-testid': 'history-panel', hidden: true },
    el('header', {}, el('h2', {}, 'History'),
      el('button', { class: 'hb-close', type: 'button', 'aria-label': 'Close history', onclick: () => toggleHistory(false) }, '✕')),
    historyList);
  const historyButton = el('button', {
    class: 'hb-history-btn', type: 'button', 'data-testid': 'history', 'aria-expanded': 'false', onclick: () => toggleHistory(),
  }, 'History');
  const fx = el('div', { class: 'hb-fx', 'aria-hidden': 'true' });

  /** Three or four: the place of one of the others. Their name is on the lantern, below it stands what they did last. */
  const places = new Map(many ? others.map((seat) => {
    const { words: who, node: lantern } = lamp(seat, 'seat'), did = el('span', { class: 'hb-did', 'data-testid': `did-${seat}` }), hand = el('div', { class: 'hb-hand', role: 'group' });
    return [seat, { who, did, hand, lantern, node: el('section', { class: 'hb-zone hb-seat', 'data-testid': `seat-${seat}`, style: { '--who': `var(--p${seat})` } }, el('div', { class: 'hb-plate' }, lantern, did), hand, light()) }];
  }) : []);
  /** Three or four: what to do with the chosen card. A card of somebody else: tell them its colour or its number. One of mine: play or discard it. */
  const tell = ['colour', 'rank'].map((kind) => control(`tell-${kind}`, 'hb-act hb-tell', '', (ev) => chosen && send(ev, { type: 'clue', kind, value: hintOf(kind), to: chosen.seat })));
  const own = [['play', 'Play', 'hb-act hb-act--play'], ['discard', 'Discard', 'hb-act']].map(([type, label, cls]) => control(type, cls, label, (ev) => chosen && send(ev, { type, card: chosen.id }), label));
  const about = el('span', { class: 'hb-bar__about' });
  const bar = el('div', { class: 'hb-bar', role: 'group', 'aria-label': 'Your move', 'data-testid': 'bar' }, about, tell, own);

  const wrap = el('div', { class: 'g-hanabi hb', 'data-seats': many && seats },
    el('div', { class: 'hb-layout' },
      many ? el('div', { class: 'hb-others' }, [...places.values()].map((p) => p.node)) : el('section', { class: 'hb-zone hb-zone--partner' },
        el('header', { class: 'hb-head' }, el('span', { class: 'hb-who' }, el('i', { class: 'hb-dot hb-dot--partner' }), whoPartner, el('span', { class: 'hb-who__rest' }, "'s hand"))),
        light(), handPartner, pad, lampPartner.node),
      el('section', { class: 'hb-table', 'aria-label': 'Table' }, stats, sky),
      news,
      el('section', { class: 'hb-zone hb-zone--mine' },
        el('header', { class: 'hb-head' }, el('span', { class: 'hb-who' }, el('i', { class: 'hb-dot hb-dot--me' }), el('span', { class: 'hb-who__name' }, 'Your hand')), historyButton),
        handMine, many ? bar : pass, light(), lampMine.node),
      el('div', { class: 'hb-dock', 'data-result-dock': '' })), // at the end the result goes where the buttons were, so both hands stay in view
    history, fx);
  root.append(wrap);
  const works = createFireworks(fx, () => calm.matches);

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

  /** One event in as few words as possible. Names are untrusted, so this only ever ends up in text nodes. */
  function words(e) {
    const who = name(e.seat);
    switch (e.type) {
      case 'clue': return many ? `${who} told ${e.to === me ? 'you' : name(e.to)} ${e.value}` : `${who} hinted ${e.value}`;
      case 'play': return `${who} ${e.ok ? 'played' : 'misplayed'} ${cardName(e.card)}`;
      case 'discard': return `${who} discarded ${cardName(e.card)}`;
      case 'pass': return `${who} passed`;
      case 'away': return `${who} left`;
      case 'back': return `${who} ${e.seat === me ? 'are' : 'is'} back`;
      default: return '';
    }
  }

  // ------------------------------------------------------------ cards

  // The host's page sends what is shown here, and it could send anything: only known suits and plain numbers get into markup.
  const vetted = (c) => ({ suit: SUITS.includes(c?.suit) ? c.suit : null, rank: RANKS.includes(c?.rank) ? c.rank : null });
  function faceHTML(c) {
    const { suit, rank } = vetted(c);
    return suit && rank ? `<span class="hb-face suit-${suit}"><span class="hb-rank">${rank}</span>${symbolSVG(suit)}${burstSVG(suit, rank, rank)}</span>` : '';
  }

  /** My card, face down: exactly what I was told. Colour and number together are the card itself. */
  function backHTML(told) {
    const { suit, rank } = vetted(told);
    if (suit && rank) return faceHTML({ suit, rank });
    return `<span class="hb-face hb-back${suit ? ` is-suited suit-${suit}` : ''}">${suit ? symbolSVG(suit) : ''}${rank ? `<span class="hb-rank">${rank}</span>` : ''}</span>`;
  }

  function toldHTML(told) {
    const { suit, rank } = vetted(told);
    return (suit ? `<i class="suit-${suit}">${symbolSVG(suit)}</i>` : '') + (rank ? `<b>${rank}</b>` : '');
  }
  const toldWords = ({ suit, rank }) => [suit, rank].filter(Boolean).join(' ') || 'nothing';

  function newCard(seat, id) {
    const entry = { front: el('span', { class: 'hb-front' }), key: '' };
    if (many) {
      if (seat !== me) entry.told = el('span', { class: 'hb-told' });
      entry.node = el('button', { class: 'hb-card', type: 'button', 'data-testid': `card-${id}`, 'data-card-id': id, 'data-seat': seat, 'aria-pressed': 'false', onclick: (ev) => choose(ev, seat, id) }, entry.front, entry.told);
      cards.set(id, entry);
      return entry;
    }
    if (seat === me) {
      entry.play = control(`play-${id}`, 'hb-act hb-act--play', '', (ev) => send(ev, { type: 'play', card: id }), 'Play');
      entry.discard = control(`discard-${id}`, 'hb-act', '', (ev) => send(ev, { type: 'discard', card: id }), 'Discard');
    } else entry.told = el('span', { class: 'hb-told' });
    entry.node = el('div', { class: 'hb-card', role: seat === me ? 'group' : 'img', 'data-card-id': id, 'data-seat': seat },
      entry.front, seat === me ? el('div', { class: 'hb-acts' }, entry.play, entry.discard) : entry.told);
    cards.set(id, entry);
    return entry;
  }

  function paintHand(box, seat, animate) {
    const hand = state.hands[seat], open = seat !== me || !!state.over;
    const keep = new Set(hand.map((c) => c.id));
    const was = animate && !calm.matches ? [...box.children].map((node) => [node, node.getBoundingClientRect().left]) : [];
    for (const node of [...box.children]) {
      if (!keep.has(Number(node.dataset.cardId))) { cards.delete(Number(node.dataset.cardId)); node.remove(); }
    }
    const told = new Set(state.over ? [] : many ? toldSince(seat) : state.last.type === 'clue' ? state.last.cards : []);
    let after = null; // from the oldest card on the right to the newest on the left
    for (let slot = hand.length - 1; slot >= 0; slot--) {
      const c = hand[slot];
      const known = cards.has(c.id), entry = cards.get(c.id) ?? newCard(seat, c.id), { node } = entry;
      if (!known) { box.insertBefore(node, after); node.classList.toggle('is-drawn', animate); }
      after = node;
      node.dataset.slot = slot;
      node.classList.toggle('is-told', told.has(c.id));
      const key = JSON.stringify([open, c]);
      if (key !== entry.key) {
        if (entry.key && open && seat === me) node.classList.add('is-revealed');
        entry.key = key;
        entry.front.innerHTML = open ? faceHTML(c) : backHTML(c.know);
        if (entry.told) entry.told.innerHTML = toldHTML(c.know);
      }
      const where = `card ${slot + 1}`;
      if (seat === me) {
        node.setAttribute('aria-label', `Your ${where}: ${open ? cardName(c) : toldWords(c.know)}`);
        entry.play?.setAttribute('aria-label', `Play ${where}`);
        entry.discard?.setAttribute('aria-label', `Discard ${where}`);
      } else node.setAttribute('aria-label', `${name(seat)}'s ${where}: ${cardName(c)}. Told: ${toldWords(c.know)}`);
    }
    for (const [node, left] of was) {
      const by = node.isConnected ? left - node.getBoundingClientRect().left : 0;
      if (Math.abs(by) > 1) node.animate([{ transform: `translateX(${by}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  }

  /** Everything this person has been told since they last had a turn. With three or four that can be more than one hint, and it glows until they have moved. */
  function toldSince(seat) {
    const glowing = [];
    for (let i = state.log.length - 1; i >= 0; i--) {
      const e = state.log[i];
      if (e.type === 'clue' && e.to === seat) glowing.push(...e.cards);
      if (e.seat === seat && e.type !== 'away' && e.type !== 'back') break;
    }
    return glowing;
  }

  // ------------------------------------------------------------ table

  function paintStats() {
    const left = state.fuseLimit === null ? null : Math.max(0, state.fuseLimit - state.strikes);
    const label = (testid, value, word) => el('span', { class: 'hb-stat__label' }, el('b', { 'data-testid': testid }, String(value)), el('span', { class: 'hb-word' }, ` ${word}${value === 1 ? '' : 's'}`));
    render(stats,
      el('div', { class: 'hb-stat hb-stat--score' },
        el('span', { class: 'hb-score' }, el('b', { 'data-testid': 'score' }, String(state.score)), ' of ', el('b', { 'data-testid': 'max-score' }, String(state.max))),
        el('span', { class: 'hb-stat__label' }, el('span', { class: 'hb-word' }, 'score'))),
      el('div', { class: 'hb-stat' },
        el('span', { class: 'hb-lanterns', html: Array.from({ length: MAX_CLUES }, (_, i) => lanternSVG(i < state.clues)).join('') }),
        label('clues', state.clues, 'clue')),
      el('div', { class: 'hb-stat' },
        el('span', { class: 'hb-fuses', html: left === null ? fuseSVG(false) : Array.from({ length: FUSES }, (_, i) => fuseSVG(i < left)).join('') }),
        left === null ? label('misplays', state.strikes, 'misplay') : label('fuses', left, 'fuse')),
      el('div', { class: 'hb-stat' },
        el('span', { class: `hb-deck${state.deck ? '' : ' is-empty'}` }),
        state.final && !state.over ? el('span', { class: 'hb-stat__label' }, el('b', { 'data-testid': 'deck' }, '0'), el('span', { class: 'hb-word' }, ' · last round')) : label('deck', state.deck, 'card')));
  }

  /** @param {string|null} due  colour whose newest ring stays dark until its card has landed, see land() */
  function paintSky(due) {
    for (const suit of SUITS) {
      const upTo5 = (n) => clamp(Math.trunc(Number(n)) || 0, 0, 5); // goes into markup below, see vetted()
      const col = columns[suit], height = upTo5(state.fireworks[suit]), top = upTo5(suitMax(state, suit));
      const used = RANKS.map((r) => state.discard.filter((c) => c.suit === suit && c.rank === r).length + Number(r <= height));
      const key = JSON.stringify([height, top, used]);
      if (key === col.key) continue;
      col.key = key;
      col.node.classList.toggle('is-complete', height === 5);
      col.burst.innerHTML = burstSVG(suit, height, top);
      if (suit === due) col.burst.querySelectorAll('.hb-ring')[height - 1]?.classList.add('is-new');
      col.label.innerHTML = `${symbolSVG(suit)}<b>${height}</b>`;
      // One box per card. It fills when that card is played or discarded; the empty ones are still in the deck or in a hand.
      col.tally.innerHTML = RANKS.map((r, i) => `<span>${Array.from({ length: COPIES[r] }, (_, k) => `<i${k < used[i] ? ' class="is-used"' : ''}>${r}</i>`).join('')}</span>`).join('');
      col.node.setAttribute('aria-label', `${capital(suit)}: ${height} of ${top}. ${RANKS.map((r, i) => `${r}: ${used[i]} of ${COPIES[r]} used`).join(', ')}.`);
    }
  }

  function paintHistory() {
    render(historyList, state.log.filter((e) => e.type !== 'deal').reverse().map((e) => el('li', { class: e.ok === false ? 'is-bad' : '' },
      el('i', { class: `hb-dot hb-dot--${e.seat === me ? 'me' : 'partner'}`, style: many && others.includes(e.seat) ? { background: `var(--p${e.seat})` } : null }), el('span', {}, words(e)))));
  }

  /** What somebody did last, as short as it gets: a word, and the card or the hint it was about. */
  function lastMove(seat) {
    const e = state.log.findLast((x) => x.seat === seat && ['clue', 'play', 'discard'].includes(x.type));
    if (!e) return [];
    const { suit, rank } = vetted(e.type === 'clue' ? { [e.kind === 'colour' ? 'suit' : 'rank']: e.value } : e.card);
    return [el('span', { class: 'hb-did__word' }, e.type === 'clue' ? `told ${e.to === me ? 'you' : name(e.to)}` : e.type === 'discard' ? 'discarded' : e.ok ? 'played' : 'misplayed'),
      el('b', { class: `hb-chip${suit ? ` suit-${suit}` : ''}`, html: (suit ? symbolSVG(suit) : '') + (rank ?? '') })];
  }

  function paintPlaces() {
    for (const [seat, { who, did, hand, node, lantern }] of places) {
      const on = !state.over && state.turn === seat, gone = !!state.away?.[seat];
      node.classList.toggle('is-on', on); node.classList.toggle('is-gone', gone);
      who.textContent = name(seat);
      who.style.setProperty('--line', name(seat).length); // a longer name in smaller letters
      lantern.title = name(seat);
      hand.setAttribute('aria-label', `${name(seat)}'s hand`);
      render(did, gone ? el('span', { class: 'hb-did__word' }, 'away') : on ? el('span', { class: 'hb-did__word' }, state.final ? 'last turn' : 'their turn') : lastMove(seat));
    }
  }

  function paintTurns() {
    const mine = state.turn === me && !state.over;
    wrap.dataset.turn = state.over ? 'over' : mine ? 'me' : 'partner';
    whoPartner.textContent = partner();
    handPartner.setAttribute('aria-label', `${partner()}'s hand`);
    for (let seat = 0; seat < seats; seat++) {
      const on = !state.over && state.turn === seat;
      root.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark: on ? 'turn' : null, label: on ? (seat === me ? 'your turn' : 'their turn') : '' } }));
    }
    lampMine.words.textContent = mine ? (state.final ? 'Last turn' : 'Your turn') : '';
    const theirs = `${partner().length > 8 ? 'Their' : `${partner()}'s`} turn`;
    lampPartner.words.textContent = state.over || mine ? '' : theirs;
    lampPartner.words.style.cssText = `--line:${theirs.length};--word:${theirs.length - 5}`; // so that it fits on the paper
    paintPlaces();
    news.textContent = words(state.last) + (state.final?.length === seats && !state.over ? ' · last round' : '');
    news.dataset.kind = state.last.type === 'play' && !state.last.ok ? 'bad' : state.last.type === 'play' ? 'good' : state.last.type;
  }

  // ------------------------------------------------------------ my moves

  /** Controls stop taking clicks: for `ms`, or until the next turn. */
  function rest(ms) {
    awake = false;
    clearTimeout(alarm); timers.delete(alarm);
    if (ms !== undefined) alarm = later(() => { awake = true; sent = false; paintControls(); }, ms);
  }

  /** Three or four: the first click of a move. It costs nothing, so it is open at any time; a second click on the same card takes it back. */
  function choose(ev, seat, id) {
    if (state.over) return;
    chosen = chosen?.id === id ? null : { seat, id };
    paintChoice();
    if (chosen && !ev.detail) bar.querySelector('button:not([hidden])').focus({ preventScroll: true }); // from the keyboard the next key is the move
  }
  const chosenCard = () => state.hands[chosen.seat].find((c) => c.id === chosen.id);
  const hintOf = (kind) => vetted(chosenCard())[kind === 'colour' ? 'suit' : 'rank'];

  function paintChoice() {
    if (chosen && (state.over || !chosenCard())) chosen = null; // it has left that hand
    const theirs = !!chosen && chosen.seat !== me, held = bar.contains(document.activeElement);
    for (const [id, { node }] of cards) { node.setAttribute('aria-pressed', String(id === chosen?.id)); delete node.dataset.match; }
    bar.dataset.about = !chosen ? 'nothing' : theirs ? 'theirs' : 'mine';
    about.textContent = !chosen ? 'Choose a card: theirs to hint, yours to play or discard' : theirs ? `Tell ${name(chosen.seat)}` : 'Your card';
    for (const button of own) button.hidden = !chosen || theirs;
    tell.forEach((button, i) => {
      const kind = ['colour', 'rank'][i], value = theirs ? hintOf(kind) : null;
      button.hidden = !value;
      if (!value) return;
      const hand = state.hands[chosen.seat], marked = touched(hand, kind, value);
      for (const id of marked) cards.get(id).node.dataset.match = `${cards.get(id).node.dataset.match ?? ''} ${kind}`.trim();
      button.className = `hb-act hb-tell${kind === 'colour' ? ` suit-${value}` : ''}`;
      // Beside it their hand in small, with the cards that this hint would mark.
      button.innerHTML = `${kind === 'colour' ? `${symbolSVG(value)}<span class="hb-tell__word">${capital(value)}</span>` : `<b>${value}</b>`}<span class="hb-mini">${hand.map((c) => `<i${marked.includes(c.id) ? ' class="is-marked"' : ''}></i>`).join('')}</span>`;
      button.setAttribute('aria-label', `Tell ${name(chosen.seat)}: ${value}, ${marked.length} card${marked.length === 1 ? '' : 's'}`);
    });
    if (held && !chosen) (handMine.firstElementChild ?? historyButton).focus({ preventScroll: true });
  }

  /** Nothing appears, moves or goes away between turns: controls only dim. */
  function paintControls() {
    const can = legal(state, me), on = awake && !state.over;
    const dim = (node, off) => node.setAttribute('aria-disabled', String(off));
    if (many) {
      for (const button of tell) dim(button, !(on && can.clue));
      dim(own[0], !(on && can.play)); dim(own[1], !(on && can.discard));
      for (const { node } of cards.values()) dim(node, !!state.over);
      return;
    }
    dim(pad, !(on && can.clue));
    for (const node of pad.children) dim(node, !(on && can.clue));
    for (const c of state.hands[me]) { const { play, discard } = cards.get(c.id); dim(play, !(on && can.play)); dim(discard, !(on && can.discard)); }
    pass.hidden = state.turn !== me || !!state.over || !can.pass;
    dim(pass, !on);
  }

  const taken = (ev) => awake && (!ev.detail || pressed); // detail is 0 for a key press
  function send(ev, action) {
    const can = legal(state, me);
    if (!taken(ev) || !can[action.type]) return;
    sent = true;
    rest(4000); // only matters if no answer ever comes
    paintControls();
    api.dispatch(action);
  }

  function hint(ev, kind, value, node) {
    if (!taken(ev) || !legal(state, me).clue) return;
    if (touched(state.hands[other], kind, value).length) return send(ev, { type: 'clue', kind, value });
    api.sound();
    node.classList.remove('is-no'); void node.offsetWidth; node.classList.add('is-no'); // no such card: a shake of the head
    later(() => node.classList.remove('is-no'), 420);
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

  /** A card that fits has landed: its bell rings and its ring of the firework lights up. */
  function land(suit, rank) {
    const col = columns[suit], ring = col.burst.querySelector('.hb-ring.is-new');
    ring?.classList.remove('is-new');
    api.sound(`ding${rank}`);
    col.node.classList.remove('is-pop'); void col.node.offsetWidth; col.node.classList.add('is-pop');
    const r = rectOf(col.burst), [x, y] = centre(r);
    works.sparkle(suit, { x, y }, Math.max(90, Math.min(r.width, r.height) * 1.5), rank);
  }

  /** A finished colour: a rocket climbs from its column and opens over the table. `spot` is one of the smaller places of the finale. */
  function launch(suit, spot = -1) {
    const box = rectOf(fx), col = rectOf(columns[suit].node), size = Math.min(box.width * 0.92, box.height * 0.72) * (spot < 0 ? 1 : 0.6);
    const x = col.left + col.width / 2 - box.left, middle = box.width / 2, high = spot < 0 ? 0.38 : [0.28, 0.47][spot % 2];
    const started = works.launch(suit, { x, y: col.bottom - box.top }, { x: clamp(x + (middle - x) * (spot < 0 ? 0.45 : 0.1), size / 2, box.width - size / 2), y: Math.max(size * 0.52, box.height * high) }, size);
    started.then(() => dead || api.sound(`burst${capital(suit)}`)); // both begin at the same moment, however busy the browser is
    return started;
  }

  /** After a perfect show the other colours go up once more, two a second. Each waits for the one before it: a browser that falls behind must not flash them all at once. */
  const finale = ([suit, ...rest], i = 0) => suit && launch(suit, i).then(() => later(() => finale(rest, i + 1), 450));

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
    const node = el('div', { class: 'hb-fly', html: faceHTML(card), style: { left: `${from.left - b.left}px`, top: `${from.top - b.top}px`, width: `${from.width}px`, height: `${from.height}px`, '--cw': `${from.width}px`, ...(many && { '--ch': `${from.height}px` }) } });
    fx.append(node);
    const dx = to.left + to.width / 2 - from.left - from.width / 2, dy = to.top + to.height / 2 - from.top - from.height / 2;
    node.animate([
      { transform: 'none', opacity: 1 },
      { transform: `translate(${dx * 0.7}px, ${dy * 0.7}px) scale(.85)`, opacity: 1, offset: 0.7 },
      { transform: `translate(${dx}px, ${dy}px) scale(.3)`, opacity: 0.2 },
    ], { duration: 460, easing: 'cubic-bezier(.4,.1,.3,1)', fill: 'both' }).onfinish = () => { node.remove(); if (!dead) done(); };
  }

  /** Three or four: a light goes from whoever gives a hint to each card it is about, so that one sees who told whom. */
  function point({ seat, cards: ids }) {
    if (calm.matches) return;
    const [x, y] = centre(rectOf(places.get(seat)?.lantern ?? lampMine.node));
    for (const card of ids.map((id) => cards.get(id)).filter(Boolean)) {
      const [u, v] = centre(rectOf(card.front)), there = `translate(calc(-50% + ${u - x}px), calc(-50% + ${v - y}px))`;
      spark(x, y, 'is-hint', [{ transform: 'translate(-50%,-50%) scale(.5)', opacity: 0 }, { opacity: 1, offset: 0.2 }, { transform: `${there} scale(1)`, opacity: 1, offset: 0.85 }, { transform: `${there} scale(2.4)`, opacity: 0 }], { duration: 560, easing: 'cubic-bezier(.4,.1,.4,1)' }, 11);
    }
  }

  function effects(e, from) {
    const { suit, rank } = vetted(e.card), col = columns[suit];
    if (e.type === 'clue') { api.sound('clue'); if (many) point(e); }
    if (!col || !rank) return;
    if (e.type === 'discard') { api.sound('card'); fly(from, e.card, col.tally, () => {}); }
    if (e.type === 'play' && !e.ok) fly(from, e.card, col.burst, () => { api.sound('error'); fizzle(suit); });
    if (e.type === 'play' && e.ok) {
      fly(from, e.card, col.burst, () => {
        land(suit, rank);
        if (rank === 5) later(() => launch(suit).then(() => { if (state.over?.reason === 'perfect') later(() => finale(SUITS.filter((s) => s !== suit)), 1280); }), 170);
      });
    }
  }

  function result(aloud) {
    if (shownResult) return;
    shownResult = true;
    const { reason, score, max } = state.over;
    if (aloud) api.sound(reason === 'fuses' ? 'lose' : 'win');
    if (reason === 'perfect') api.result({ tone: 'win', title: 'Perfect show', subtitle: '25 of 25' });
    else if (reason === 'maximum') api.result({ tone: 'neutral', title: `${score} of ${max}`, subtitle: 'The most this deal still allowed' });
    else if (reason === 'last') api.result({ tone: 'neutral', title: `${score} of ${max}`, subtitle: 'The last round is over' });
    else api.result({ tone: 'lose', title: 'Out of fuses', subtitle: `${score} of ${max}` });
  }

  // ------------------------------------------------------------ lifecycle

  function paintHands(fresh) {
    if (many) for (const [seat, { hand }] of places) paintHand(hand, seat, fresh); else paintHand(handPartner, other, fresh);
    paintHand(handMine, me, fresh);
  }

  function update(next, info = {}) {
    const before = state;
    const moved = !before || next.last.n !== before.last.n;
    const fresh = !info.initial && !!before && next.last.n > before.last.n;
    const e = next.last;
    const from = fresh && e.card ? rectOf(cards.get(e.card.id)?.front) : null;
    state = next;
    if (moved) { sent = false; rest(state.turn === me && !state.over ? WAKE_MS : undefined); }
    else if (sent) rest(info.pending ? undefined : 0);
    paintTurns(); paintStats(); paintSky(from && !calm.matches && e.type === 'play' && e.ok ? e.card.suit : null);
    paintHands(fresh);
    if (many) { if (moved && e.seat === me) chosen = null; paintChoice(); }
    paintHistory(); paintControls();
    if (fresh) effects(e, from);
    if (state.over) later(() => result(fresh), !fresh ? 0 : state.over.reason === 'perfect' ? 4300 : e.type === 'play' && e.ok && e.complete ? 3000 : 1700); // after the last firework
  }

  const onKey = (ev) => {
    if (ev.key !== 'Escape' || ev.defaultPrevented) return;
    if (!history.hidden) toggleHistory(false); else if (chosen) { chosen = null; paintChoice(); }
  };
  document.addEventListener('keydown', onKey);
  wrap.addEventListener('pointerdown', () => { pressed = awake; }, true);
  const offPlayers = api.onPlayers(() => { if (state) { paintTurns(); if (many) paintHands(false); else paintHand(handPartner, other, false); if (many) paintChoice(); paintHistory(); } });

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
