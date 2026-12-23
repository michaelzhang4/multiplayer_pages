// Hanabi table: partner's hand with the hint pad on top, the five fireworks in the middle, my hand face down below.
// The view only ever knows what view(state, seat) reveals. Every control stays where it is and one click is one move.
import { clamp, el, render } from '../../core/dom.js';
import { COPIES, FUSES, MAX_CLUES, RANKS, SUITS, legal, suitMax, touched } from './logic.js';
import { burstSVG, fuseSVG, lanternSVG, symbolSVG } from './art.js';

/** My controls wake up this long after the turn becomes mine: a click aimed at the moment before must not cost a card. */
const WAKE_MS = 300;

const capital = (s) => s[0].toUpperCase() + s.slice(1);
const cardName = (c) => `${c.suit} ${c.rank}`;

export function mount(root, api) {
  const me = api.seat, other = api.other;
  let state = null;
  let awake = false;  // my controls take clicks
  let pressed = false; // they already did when the current press began
  let sent = false;   // an action of mine is on its way
  let alarm = 0;
  let shownResult = false, dead = false;
  const timers = new Set();
  const cards = new Map(); // id -> { node, front, told, play, discard, key }
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!dead) fn(); }, ms); timers.add(t); return t; };
  const name = (seat) => (seat === me ? 'You' : api.players?.[seat]?.name || 'Partner');
  const partner = () => name(other);

  // ------------------------------------------------------------ skeleton

  const control = (testid, cls, label, onclick, ...content) => el('button', { class: cls, type: 'button', 'data-testid': testid, 'aria-label': label, 'aria-disabled': 'true', onclick }, content);
  const hintButton = (kind, value, cls, content) => {
    const node = control(`clue-${kind}-${value}`, `hb-hint ${cls}`, `Hint ${value}`, (ev) => hint(ev, kind, value, node), content);
    return node;
  };

  const whoPartner = el('span', { class: 'hb-who__name' }), turnPartner = el('span', { class: 'hb-turn' });
  const turnMine = el('span', { class: 'hb-turn' });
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

  const wrap = el('div', { class: 'g-hanabi hb' },
    el('div', { class: 'hb-layout' },
      el('section', { class: 'hb-zone hb-zone--partner' },
        el('header', { class: 'hb-head' }, el('span', { class: 'hb-who' }, el('i', { class: 'hb-dot hb-dot--partner' }), whoPartner), turnPartner),
        handPartner, pad),
      el('section', { class: 'hb-table', 'aria-label': 'Table' }, stats, sky),
      news,
      el('section', { class: 'hb-zone hb-zone--mine' },
        el('header', { class: 'hb-head' }, el('span', { class: 'hb-who' }, el('i', { class: 'hb-dot hb-dot--me' }), el('span', { class: 'hb-who__name' }, 'Your hand')), turnMine, historyButton),
        handMine, pass),
      el('div', { class: 'hb-dock', 'data-result-dock': '' })), // at the end the result goes where the buttons were, so both hands stay in view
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

  /** One event in as few words as possible. Names are untrusted, so this only ever ends up in text nodes. */
  function words(e) {
    const who = name(e.seat);
    switch (e.type) {
      case 'clue': return `${who} hinted ${e.value}`;
      case 'play': return `${who} ${e.ok ? 'played' : 'misplayed'} ${cardName(e.card)}`;
      case 'discard': return `${who} discarded ${cardName(e.card)}`;
      case 'pass': return `${who} passed`;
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
    const told = new Set(state.last.type === 'clue' && !state.over ? state.last.cards : []);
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
        entry.play.setAttribute('aria-label', `Play ${where}`);
        entry.discard.setAttribute('aria-label', `Discard ${where}`);
      } else node.setAttribute('aria-label', `${partner()}'s ${where}: ${cardName(c)}. Told: ${toldWords(c.know)}`);
    }
    for (const [node, left] of was) {
      const by = node.isConnected ? left - node.getBoundingClientRect().left : 0;
      if (Math.abs(by) > 1) node.animate([{ transform: `translateX(${by}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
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
        label('deck', state.deck, 'card')));
  }

  function paintSky() {
    for (const suit of SUITS) {
      const upTo5 = (n) => clamp(Math.trunc(Number(n)) || 0, 0, 5); // goes into markup below, see vetted()
      const col = columns[suit], height = upTo5(state.fireworks[suit]), top = upTo5(suitMax(state, suit));
      const gone = RANKS.map((r) => state.discard.filter((c) => c.suit === suit && c.rank === r).length);
      const key = JSON.stringify([height, top, gone]);
      if (key === col.key) continue;
      col.key = key;
      col.node.dataset.height = height;
      col.node.classList.toggle('is-complete', height === 5);
      col.node.classList.toggle('is-capped', top < 5);
      col.burst.innerHTML = burstSVG(suit, height, top);
      col.label.innerHTML = `${symbolSVG(suit)}<b>${height}</b>`;
      col.tally.innerHTML = RANKS.map((r, i) => {
        // One cell per copy: filled = discarded, outlined = played, plain = still around.
        const cells = Array.from({ length: COPIES[r] }, (_, k) => (k < gone[i] ? `<i class="is-gone">${r}</i>`
          : k === gone[i] && r <= height ? `<i class="is-played">${r}</i>` : `<i class="is-left">${k ? '' : r}</i>`)).join('');
        return `<span class="${gone[i] === COPIES[r] ? 'is-dead' : ''}">${cells}</span>`;
      }).join('');
      const lost = RANKS.flatMap((r, i) => (gone[i] ? [`${gone[i]} of ${COPIES[r]} ${r}s`] : []));
      col.node.setAttribute('aria-label', `${capital(suit)}: ${height} of ${top}. Discarded: ${lost.length ? lost.join(', ') : 'none'}.`);
    }
  }

  function paintHistory() {
    render(historyList, state.log.filter((e) => e.type !== 'deal').reverse().map((e) => el('li', { class: e.ok === false ? 'is-bad' : '' },
      el('i', { class: `hb-dot hb-dot--${e.seat === me ? 'me' : 'partner'}` }), el('span', {}, words(e)))));
  }

  function paintTurns() {
    const mine = state.turn === me && !state.over;
    wrap.dataset.turn = state.over ? 'over' : mine ? 'me' : 'partner';
    whoPartner.textContent = `${partner()}'s hand`;
    handPartner.setAttribute('aria-label', `${partner()}'s hand`);
    for (const seat of [0, 1]) {
      const on = !state.over && state.turn === seat;
      root.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark: on ? 'turn' : null, label: on ? (seat === me ? 'your turn' : 'their turn') : '' } }));
    }
    turnMine.textContent = mine ? 'Your turn' : '';
    turnPartner.textContent = state.over || mine ? '' : partner().length > 10 ? 'Their turn' : `${partner()}'s turn`;
    news.textContent = words(state.last);
    news.dataset.kind = state.last.type === 'play' && !state.last.ok ? 'bad' : state.last.type === 'play' ? 'good' : state.last.type;
  }

  // ------------------------------------------------------------ my moves

  /** Controls stop taking clicks: for `ms`, or until the next turn. */
  function rest(ms) {
    awake = false;
    clearTimeout(alarm); timers.delete(alarm);
    if (ms !== undefined) alarm = later(() => { awake = true; sent = false; paintControls(); }, ms);
  }

  /** Nothing appears, moves or goes away between turns: controls only dim. */
  function paintControls() {
    const can = legal(state, me), on = awake && !state.over;
    const dim = (node, off) => node.setAttribute('aria-disabled', String(off));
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
    if (reason === 'perfect') api.result({ tone: 'win', title: 'Perfect show', subtitle: '25 of 25' });
    else if (reason === 'maximum') api.result({ tone: 'neutral', title: `${score} of ${max}`, subtitle: 'The most this deal still allowed' });
    else api.result({ tone: 'lose', title: 'Out of fuses', subtitle: `${score} of ${max}` });
  }

  // ------------------------------------------------------------ lifecycle

  function update(next, info = {}) {
    const before = state;
    const moved = !before || next.last.n !== before.last.n;
    const fresh = !info.initial && !!before && next.last.n > before.last.n;
    const e = next.last;
    const from = fresh && e.card ? rectOf(cards.get(e.card.id)?.front) : null;
    state = next;
    if (moved) { sent = false; rest(state.turn === me && !state.over ? WAKE_MS : undefined); }
    else if (sent) rest(info.pending ? undefined : 0);
    paintTurns(); paintStats(); paintSky();
    paintHand(handPartner, other, fresh); paintHand(handMine, me, fresh);
    paintHistory(); paintControls();
    if (fresh) effects(e, from);
    if (state.over) {
      if (fresh) finale();
      later(() => result(fresh), fresh ? (state.over.reason === 'perfect' ? 2600 : 1700) : 0);
    }
  }

  const onKey = (ev) => { if (ev.key === 'Escape' && !ev.defaultPrevented && !history.hidden) toggleHistory(false); };
  document.addEventListener('keydown', onKey);
  wrap.addEventListener('pointerdown', () => { pressed = awake; }, true);
  const offPlayers = api.onPlayers(() => { if (state) { paintTurns(); paintHand(handPartner, other, false); paintHistory(); } });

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
