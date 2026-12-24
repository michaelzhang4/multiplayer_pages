// Word Spies on screen: the city on top, the neon sign with the clue, the 25 words, and one row of controls that never moves.
// The view only knows what view(state, seat) reveals. One click is one move.
import { clamp, el, render } from '../../core/dom.js';
import { flagSVG } from '../../core/flags.js';
import { createRng } from '../../core/rng.js';
import { CAST, assassinSVG, passerSVG, spyColor, spySVG, symbolSVG } from './art.js';
import { SIZE, SPIES, canClue, canGuess, canMark, canPick, canStop, checkClue, parseClue, spies } from './logic.js';
import { WINDOWS, roomSVG, sceneSVG, starsSVG } from './scene.js';
import { vetted } from './vet.js';

/** Words take clicks this long after I may guess: a click aimed at the moment before must not cost the game. */
const WAKE_MS = 300;
const HOLD_MS = 380;   // long press
const PEEK_MS = 1150;  // how long a bystander shows their face before the word turns back
const NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0];
const DRAFT = 'mp:wordspies:draft'; // survives a refresh, not the match

const ruler = document.createElement('canvas').getContext('2d');
/** Width of a text in the display font, in em. */
function widthOf(text) {
  ruler.font = '760 100px "Bricolage Grotesque Variable", "Segoe UI", sans-serif';
  return Math.max(0.5, Math.ceil(ruler.measureText(text).width * 1.03) / 100);
}
const capsOf = (text) => widthOf(text.toUpperCase());
const hour = (left) => { const h = 6 - left; return h > 0 ? `${h} am` : h === 0 ? 'midnight' : `${12 + h} pm`; };

export function mount(root, api) {
  const me = api.seat, other = api.other;
  let state = null, cast = null;
  let openAt = Infinity;   // from when on the words take clicks
  let pressed = false;     // they already did when the current press began
  let waiting = 0;         // a move of mine is on its way
  let peek = -1;           // word that is showing its bystander right now
  let unlit = 0;           // finds whose light has not reached its window yet
  let theirs = -1, typing = false, typingTimer = 0;
  let shownResult = false, dead = false;
  const timers = new Set();
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), coarse = matchMedia('(pointer: coarse)');

  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!dead) fn(); }, ms); timers.add(t); return t; };
  const stop = (t) => { clearTimeout(t); timers.delete(t); };
  const name = (seat) => (seat === me ? 'You' : api.players?.[seat]?.name || 'Partner');
  const upper = (i) => state.words[i].toUpperCase();
  /** Not possible now. While my last move is on its way it may be the same press twice, so that stays silent. */
  const no = () => { if (state && !state.over && !waiting) api.sound('error'); };

  // ------------------------------------------------------------ skeleton

  const svg = (html, cls) => el('span', { class: cls, html });
  // Who found how many is on the table for both of us. What is left on my key is not: that number stays with me.
  const team = [0, 1].map((seat) => ({ flag: el('span', { class: 'ws-by__flag' }), n: el('b', { 'data-testid': `found-${seat}` }) }));
  const spyCount = el('b', { 'data-testid': 'spies' }), turnCount = el('b', { 'data-testid': 'turns' }), turnWord = el('span');
  const city = el('div', { class: 'ws-city', role: 'img', 'data-testid': 'city' },
    el('i', { class: 'ws-sky' }), el('i', { class: 'ws-sky ws-sky--dawn' }), el('i', { class: 'ws-sky ws-sky--blood' }), svg(starsSVG(), 'ws-stars'), svg(sceneSVG(), 'ws-art'),
    el('span', { class: 'ws-stat ws-stat--spies' }, el('span', { class: 'ws-stat__n' }, spyCount, ` of ${SPIES}`, svg(symbolSVG('agent'), 'ws-stat__sym')), el('span', { class: 'ws-stat__word' }, 'spies'),
      el('span', { class: 'ws-team' }, team.map(({ flag, n }, seat) => el('span', { class: `ws-by ws-by--${seat}` }, flag, n)))),
    el('span', { class: 'ws-stat ws-stat--turns' }, el('span', { class: 'ws-stat__n' }, turnCount), turnWord));
  const windows = WINDOWS.map((_, k) => city.querySelector(`[data-win="${k}"]`));
  const shines = [...city.querySelectorAll('.ws-shine')], tail = city.querySelector('.ws-cat .tail');
  const purr = setInterval(() => { if (!document.hidden && !calm.matches) tail.animate({ transform: ['none', 'rotate(24deg)', 'rotate(-6deg)', 'rotate(15deg)', 'none'] }, { duration: 1500, easing: 'ease-in-out' }); }, 7000);

  const turnSign = el('p', { class: 'ws-turn', 'data-testid': 'turn' });
  const clueWord = el('span', { class: 'ws-clue__word' }), clueCount = el('span', { class: 'ws-clue__n' });
  const clue = el('p', { class: 'ws-clue', 'data-testid': 'clue' }, clueWord, clueCount);
  const dots = el('span', { class: 'ws-dots', role: 'img', 'data-testid': 'typing', hidden: true }, el('i'), el('i'), el('i'));
  const news = el('p', { class: 'ws-news', role: 'status', 'aria-live': 'polite', 'data-testid': 'news' });
  const logButton = el('button', { class: 'ws-log-btn', type: 'button', 'data-testid': 'clues', 'aria-expanded': 'false', onclick: () => toggleLog() }, 'Clues');
  const emblem = svg(symbolSVG('agent'), 'ws-emblem'); // the sign before anybody has said anything: tubes without light
  const sign = el('div', { class: 'ws-sign' }, turnSign, el('div', { class: 'ws-say' }, emblem, clue, dots, news), logButton);

  const cards = Array.from({ length: SIZE }, (_, i) => {
    const key = el('span', { class: 'ws-key' }), key2 = el('span', { class: 'ws-key ws-key--theirs' }), word = el('span', { class: 'ws-word' }), tokens = el('span', { class: 'ws-tokens' });
    const back = el('span', { class: 'ws-face ws-back' }), mark = el('span', { class: 'ws-mark' });
    const node = el('button', { class: 'ws-card', type: 'button', 'data-testid': `word-${i}`, 'data-i': i },
      el('span', { class: 'ws-flip' }, el('span', { class: 'ws-face ws-front' }, key, word, tokens, key2), back), mark);
    return { node, key, key2, word, tokens, back, mark, face: '', look: '' };
  });
  const lens = el('div', { class: 'ws-lens', 'aria-hidden': 'true', 'data-testid': 'partner-pointer', hidden: true },
    svg('<svg viewBox="0 0 24 24"><path d="M14.500 14.500l6.500 6.500" fill="none" stroke="currentColor" stroke-width="4.400" stroke-linecap="round"/><circle cx="9.500" cy="9.500" r="6.800" fill="#fff" fill-opacity=".35" stroke="currentColor" stroke-width="3"/></svg>', 'ws-lens__glass'));
  const board = el('div', { class: 'ws-board', role: 'group', 'aria-label': 'Words', 'data-testid': 'board' }, cards.map((c) => c.node), lens);

  const input = el('input', {
    class: 'ws-input', type: 'text', placeholder: 'Clue', 'aria-label': 'Clue', 'data-testid': 'clue-input', maxlength: 32,
    autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'send', oninput: () => { hush(); keepDraft(); tellTyping(); },
  });
  const why = el('span', { class: 'ws-why', role: 'status', 'data-testid': 'refused' });
  const field = el('div', { class: 'ws-field' }, input, why);
  const keepFocus = (e) => e.preventDefault(); // pressing a button must not close a phone's keyboard under the finger
  const numbers = el('div', { class: 'ws-numbers', role: 'group', 'aria-label': 'Number', 'data-testid': 'numbers' }, NUMBERS.map((n) => el('button', {
    class: 'ws-number', type: 'button', 'data-testid': `number-${n}`, onmousedown: keepFocus, onclick: () => say(n),
  }, String(n))));
  const stopButton = el('button', { class: 'ws-stop', type: 'button', 'data-testid': 'stop', onmousedown: keepFocus, onclick: () => (canStop(state, me) && !waiting ? send({ type: 'stop' }) : no()) }, 'Stop');
  const desk = el('form', { class: 'ws-desk', onsubmit: (e) => {
    e.preventDefault();
    const { word, count } = parseClue(input.value);
    if (count !== null) say(count); else { no(); if (canClue(state, me)) shake(word ? numbers : field); }
  } }, field, numbers, stopButton);

  const logList = el('ol', { class: 'ws-list', 'data-testid': 'log' });
  const log = el('aside', { class: 'ws-log', 'aria-label': 'Clues' },
    el('header', {}, el('h2', {}, 'Clues'), el('button', { class: 'ws-close', type: 'button', 'aria-label': 'Close clues', onclick: () => toggleLog(false) }, '✕')), logList);
  const fx = el('div', { class: 'ws-fx', 'aria-hidden': 'true' });
  const wrap = el('div', { class: 'g-wordspies ws' }, el('div', { class: 'ws-layout' }, city, sign, board, desk, el('div', { class: 'ws-dock', 'data-result-dock': '' }), log), fx);
  root.append(wrap);

  function toggleLog(open = !wrap.classList.contains('has-log')) {
    wrap.classList.toggle('has-log', open);
    logButton.setAttribute('aria-expanded', String(open));
    (open ? log.querySelector('.ws-close') : logButton).focus({ preventScroll: true });
  }

  // ------------------------------------------------------------ painting

  const finds = () => state.log.filter((e) => e.kind === 'agent').map((e) => e.i);
  /** Who a word turns out to be. Dealt from the public words, so both players meet the same people. */
  const spyOf = (i) => cast.spies[finds().indexOf(i)] ?? 0;
  const passerOf = (i) => cast.passers[[...new Set(state.log.filter((e) => e.kind === 'bystander').map((e) => e.i))].indexOf(i) % CAST.passers] ?? 0;

  function paintCity() {
    const done = state.turns - state.left, t = done / state.turns, found = finds(), lit = found.length - unlit;
    const by = [0, 1].map((seat) => found.slice(0, lit).filter((i) => state.found[i] === seat).length);
    team.forEach(({ n }, seat) => { n.textContent = by[seat]; });
    city.style.setProperty('--t', t.toFixed(3));
    city.style.setProperty('--dawn', (clamp((t - 0.45) / 0.55, 0, 1) ** 1.7).toFixed(3));
    city.style.setProperty('--hour', `${(6 - state.left) * 30}deg`);
    city.style.setProperty('--min', `${done * 360}deg`);
    windows.forEach((win, k) => {
      const on = k < lit;
      if (on && !win.classList.contains('is-lit')) win.querySelector('.room').innerHTML = roomSVG(cast.spies[k]);
      win.classList.toggle('is-lit', on);
    });
    shines.forEach((node, h) => { node.style.opacity = WINDOWS.filter((w, k) => w.house === h && k < lit).length / 3; });
    spyCount.textContent = lit;
    turnCount.textContent = state.left;
    turnWord.textContent = state.left === 1 ? 'turn' : 'turns';
    city.setAttribute('aria-label', `${lit} of ${SPIES} spies found, ${by[me]} by you and ${by[other]} by ${name(other)}, ${state.left} turns left`);
    city.classList.toggle('is-won', !!state.over?.won && !unlit);
    city.classList.toggle('is-dark', state.over?.reason === 'assassin');
  }

  /** One event in as few words as possible: [who, what]. Names are untrusted, so this only ever ends up in text nodes. */
  function words(e) {
    const who = e && name(e.seat);
    switch (e?.type) {
      case 'clue': return e.seat === me ? ['', 'Your clue'] : [who, "'s clue"];
      case 'guess': return [who, e.kind === 'agent' ? ` found ${upper(e.i)}` : e.kind === 'assassin' ? ' met the assassin' : ` tried ${upper(e.i)}`];
      case 'stop': return [who, ' stopped'];
      default: return ['', ''];
    }
  }

  /** Tells the shell whose turn it is: lamps in the top bar, chime and tab title. */
  const turnOf = (seat, on) => root.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark: on ? 'turn' : null, label: on ? (seat === me ? 'your turn' : 'their turn') : '' } }));

  function paintSign() {
    const { phase, over } = state, mine = canClue(state, me) || canGuess(state, me), yours = canClue(state, other) || canGuess(state, other);
    turnOf(me, mine && !over);
    turnOf(other, yours && !over);
    wrap.dataset.phase = phase;
    wrap.dataset.lamp = canGuess(state, me) ? 'off' : 'on'; // my key glows unless I am the one who guesses
    const was = wrap.dataset.turn, turn = over ? 'over' : mine ? 'me' : 'partner', whose = mine ? 'Your' : name(other).length > 8 ? 'Their' : `${name(other)}'s`;
    wrap.dataset.turn = turn;
    if (turn === 'me' && was !== turn && (was || !state.last.n)) replay(sign, 'is-new'); // the tubes flicker on
    if (turnSign.dataset.whose !== (over ? '' : whose)) {
      turnSign.dataset.whose = over ? '' : whose;
      render(turnSign, !over && [el('span', {}, whose), ' ', el('span', {}, 'turn')]);
      turnSign.style.setProperty('--line', widthOf(`${whose} turn`));
      turnSign.style.setProperty('--word', Math.max(widthOf(whose), widthOf('turn')));
    }
    const now = state.clue;
    clue.hidden = !now && phase !== 'sudden';
    clue.dataset.by = now ? (now.seat === me ? 'me' : 'partner') : '';
    clueWord.textContent = now ? now.word : 'Sudden death';
    clueCount.textContent = now ? now.count : '';
    clue.style.setProperty('--r', capsOf(now ? `${now.word} ${now.count}` : 'Sudden death') + 0.3);
    dots.hidden = !(typing && !now && canClue(state, other) && !over);
    dots.setAttribute('aria-label', `${name(other)} is typing`);
    emblem.hidden = state.log.length > 0 || !dots.hidden;
    const [who, what] = words(state.log.at(-1));
    render(news, who && el('span', { class: 'ws-who' }, who), what && el('span', { class: 'ws-what' }, what));
    news.dataset.kind = state.log.at(-1)?.kind ?? '';
  }

  const keyWords = { agent: 'spy', bystander: 'passer-by', assassin: 'assassin' };
  function paintCard(i) {
    const card = cards[i], [a, b] = state.tried[i], fatal = state.over && !state.over.won && state.over.i === i;
    const face = fatal ? (state.over.reason === 'assassin' ? 'assassin' : 'passer') : state.found[i] !== null ? 'spy' : (a && b) || peek === i ? 'passer' : 'word';
    const pick = canPick(state, me, i), marked = isMarked(i), flat = face === 'word';
    if (card.word.textContent !== state.words[i]) { card.word.textContent = state.words[i]; card.node.style.setProperty('--r', capsOf(state.words[i])); }
    if (face !== card.face) {
      card.face = face;
      card.node.dataset.face = face;
      if (!flat) {
        card.back.dataset.who = face;
        card.back.style.setProperty('--bg', face === 'spy' ? spyColor(spyOf(i)) : '');
        render(card.back, svg(face === 'spy' ? spySVG(spyOf(i)) : face === 'passer' ? passerSVG(passerOf(i)) : assassinSVG(), 'ws-portrait'), el('span', { class: 'ws-name' }, state.words[i]));
      }
    }
    const mine = state.key[i], theirKey = state.keys?.[other][i], look = [mine, theirKey, a, b, marked, state.giver].join();
    // Once both keys are open, a card shows what it was for either of us. My symbol is on the left, my partner's on the right.
    card.node.dataset.key = ['agent', 'assassin'].find((k) => mine === k || theirKey === k) ?? 'bystander';
    card.node.dataset.pick = pick ? 'yes' : canGuess(state, me) && flat ? 'no' : '';
    card.node.setAttribute('aria-disabled', String(!pick));
    if (look !== card.look) {
      card.look = look;
      for (const [node, kind] of [[card.key, mine], [card.key2, theirKey]]) {
        node.dataset.kind = kind ?? '';
        node.innerHTML = kind && kind !== 'bystander' ? symbolSVG(kind) : '';
      }
      card.tokens.innerHTML = [me, other].filter((s) => state.tried[i][s]).map((s) => `<i class="ws-token ws-token--${s === me ? 'me' : 'partner'}">${symbolSVG('bystander')}</i>`).join('');
      const who = api.players[1 - state.giver];
      card.mark.innerHTML = marked && who ? flagSVG(who.flag, who.color) : '';
      card.mark.classList.toggle('is-on', marked);
    }
    card.node.setAttribute('aria-label', [upper(i),
      face === 'spy' ? 'spy, found' : face === 'passer' ? 'passer-by' : face === 'assassin' ? 'assassin' : `${keyWords[mine]} on your key`,
      theirKey && flat && `${keyWords[theirKey]} on ${name(other)}'s key`,
      flat && state.tried[i][me] && 'tried by you', flat && state.tried[i][other] && `tried by ${name(other)}`, marked && 'marked'].filter(Boolean).join(', '));
  }
  const paintBoard = () => cards.forEach((_, i) => paintCard(i));

  function paintDesk() {
    const clueing = canClue(state, me) && !waiting;
    for (const b of [...numbers.children]) b.setAttribute('aria-disabled', String(!clueing));
    stopButton.setAttribute('aria-disabled', String(!canStop(state, me) || !!waiting));
    input.disabled = !!state.over;
  }

  function paintLog() {
    const groups = [];
    for (const e of state.log) {
      if (e.type === 'clue') groups.push({ clue: e, guesses: [] });
      if (e.type === 'guess') {
        const last = groups.at(-1);
        // A turn ends with a stop, with a passer-by, or when that key has nothing left (then only its owner can go on).
        // Whatever follows without a new clue is sudden death.
        if (!last || (last.clue && (last.closed || last.clue.seat === e.seat))) groups.push({ clue: null, guesses: [] });
        groups.at(-1).guesses.push(e);
      }
      if (groups.length && (e.type === 'stop' || e.kind === 'bystander')) groups.at(-1).closed = true;
    }
    render(logList, groups.reverse().map(({ clue: said, guesses }) => el('li', { class: said ? `by-${said.seat === me ? 'me' : 'partner'}` : 'by-both' },
      el('p', { class: 'ws-said' }, said ? [el('span', {}, said.word), el('b', {}, String(said.count))] : 'Sudden death'),
      guesses.length ? el('p', { class: 'ws-guesses' }, guesses.map((g) => el('span', { 'data-kind': g.kind }, svg(symbolSVG(g.kind), 'ws-mini'), state.words[g.i]))) : null)));
  }

  function paintLens() {
    const on = theirs >= 0 && state?.phase === 'guess' && state.giver === me && canPick(state, other, theirs);
    if (on) {
      const { node } = cards[theirs], jump = lens.hidden;
      if (jump) lens.style.transition = 'none';
      Object.assign(lens.style, { transform: `translate(${node.offsetLeft}px, ${node.offsetTop}px)`, width: `${node.offsetWidth}px`, height: `${node.offsetHeight}px` });
      lens.dataset.at = theirs;
      if (jump) { lens.hidden = false; void lens.offsetWidth; lens.style.transition = ''; }
    }
    lens.hidden = !on;
  }

  const paintTeam = () => team.forEach(({ flag }, seat) => { const p = api.players[seat]; flag.innerHTML = p ? flagSVG(p.flag, p.color) : ''; });

  function paint() { paintCity(); paintSign(); paintBoard(); paintDesk(); paintLog(); paintLens(); }

  // ------------------------------------------------------------ giving a clue

  let hushTimer = 0;
  const hush = () => { stop(hushTimer); why.textContent = ''; field.classList.remove('is-no'); };
  function shake(node) {
    node.classList.remove('is-shaking'); void node.offsetWidth; node.classList.add('is-shaking');
    later(() => node.classList.remove('is-shaking'), 420);
    if (node === field && !coarse.matches) input.focus({ preventScroll: true });
  }
  function refuse({ error, at }) {
    hush();
    shake(field);
    api.sound('error');
    if (error === 'empty') return;
    field.classList.add('is-no');
    why.textContent = error === 'board' ? `${upper(at)} is on the board` : error === 'long' ? 'Too long' : 'One word only';
    hushTimer = later(hush, 2400);
  }

  function say(count) {
    if (!canClue(state, me) || waiting) return no(); // the draft stays where it is
    const { word, ...problem } = checkClue(state, parseClue(input.value).word);
    if (!word) return refuse(problem);
    hush();
    send({ type: 'clue', word, count });
    if (coarse.matches) input.blur(); // the keyboard has done its work
  }

  function send(action) {
    waiting = later(() => { waiting = 0; paintDesk(); }, 4000); // only matters if no answer ever comes
    paintDesk();
    api.dispatch(action);
  }

  const store = (fn) => { try { return fn(sessionStorage); } catch { return null; } };
  const keepDraft = () => store((s) => (input.value ? s.setItem(DRAFT, input.value) : s.removeItem(DRAFT)));
  input.value = store((s) => s.getItem(DRAFT)) ?? '';

  let toldAt = 0, quietTimer = 0;
  /** The partner sees that I am at it, never what. */
  function tellTyping(on = input.value.trim() !== '') {
    stop(quietTimer);
    if (!state || !canClue(state, me)) return;
    if (!on) { if (toldAt) api.send('ws.typing', false); toldAt = 0; return; }
    if (Date.now() - toldAt > 1200) { toldAt = Date.now(); api.send('ws.typing', true); }
    quietTimer = later(() => tellTyping(false), 2500);
  }
  const offTyping = api.on('ws.typing', (on) => {
    typing = on === true;
    stop(typingTimer);
    if (typing) typingTimer = later(() => { typing = false; if (state) paintSign(); }, 4000);
    if (state) paintSign();
  });

  // ------------------------------------------------------------ guessing

  const indexOf = (node) => { const card = node instanceof Element ? node.closest('.ws-card') : null; return card ? Number(card.dataset.i) : -1; };
  const hopes = new Map(); // flags I have just put or taken away, shown at once and dropped when the host has answered
  const isMarked = (i) => hopes.get(i) ?? state.marks.includes(i);
  function mark(i) {
    if (!state || !canMark(state, me, i)) return;
    const on = !isMarked(i);
    hopes.set(i, on);
    api.sound(on ? 'flag' : 'unflag');
    api.dispatch({ type: 'mark', i, on });
    paintCard(i);
  }
  function pick(i) {
    if (!state || !canPick(state, me, i)) return no();
    if (!waiting && performance.now() >= openAt) send({ type: 'guess', i });
  }

  let finger = null, wasHeld = false; // { id, i, x, y, timer }
  const dropFinger = () => { if (finger) stop(finger.timer); finger = null; };
  board.addEventListener('pointerdown', (e) => {
    pressed = performance.now() >= openAt;
    wasHeld = false;
    const i = indexOf(e.target);
    if (e.pointerType === 'mouse' || i < 0) return;
    point(i);
    dropFinger();
    finger = { id: e.pointerId, x: e.clientX, y: e.clientY, timer: later(() => { finger = null; wasHeld = true; mark(i); }, HOLD_MS) };
  });
  board.addEventListener('pointermove', (e) => { if (finger?.id === e.pointerId && Math.hypot(e.clientX - finger.x, e.clientY - finger.y) > 10) dropFinger(); });
  for (const type of ['pointerup', 'pointercancel']) board.addEventListener(type, (e) => { dropFinger(); if (e.pointerType !== 'mouse') point(-1); });
  board.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (finger || wasHeld || e.pointerType === 'touch') return; // the long press has already been counted
    mark(indexOf(e.target));
  });
  board.addEventListener('click', (e) => {
    const i = indexOf(e.target), early = e.detail && !pressed && state && canPick(state, me, i); // detail is 0 for a key press
    if (i >= 0 && !wasHeld && !early) pick(i);
    wasHeld = false;
  });
  board.addEventListener('keydown', (e) => {
    const i = indexOf(e.target), step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 }[e.key];
    if (i < 0 || e.ctrlKey || e.metaKey || e.altKey) return;
    if (step) { e.preventDefault(); if (Math.abs(step) === 5 || Math.floor((i + step) / 5) === Math.floor(i / 5)) cards[i + step]?.node.focus({ preventScroll: true }); }
    if (e.key === 'f' || e.key === 'F') mark(i);
  });

  // Where I point is sent only while I am the one who guesses. The giver's pointer would give the answer away: it never leaves this page.
  let pointed = -1, pointTimer = 0, under = -1; // under: the word below the mouse
  function point(i) {
    if (i === pointed) return;
    pointed = i;
    stop(pointTimer);
    if (!state || state.phase !== 'guess' || state.giver === me) return;
    api.send('ws.at', i, { volatile: true });
    pointTimer = later(() => { if (state.phase === 'guess' && state.giver !== me) api.send('ws.at', pointed); }, 200); // the last one has to arrive
  }
  board.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') point(under = indexOf(e.target)); });
  board.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') point(under = -1); });
  board.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) point(indexOf(e.target)); });
  board.addEventListener('focusout', () => point(under));
  const offPointer = api.on('ws.at', (i) => {
    theirs = Number.isInteger(i) && i >= 0 && i < SIZE ? i : -1;
    if (state) paintLens();
  });

  // ------------------------------------------------------------ effects

  const middle = (node) => { const r = node.getBoundingClientRect(), b = fx.getBoundingClientRect(); return [r.left + r.width / 2 - b.left, r.top + r.height / 2 - b.top]; };

  /** A found spy goes home: a light rises from the card and turns on in the next window. */
  function goHome(i, k, done) {
    const win = windows[k];
    if (!win || calm.matches || document.hidden || !city.clientHeight) return done();
    const [x, y] = middle(cards[i].node), [tx, ty] = middle(win), dx = tx - x, dy = ty - y;
    const node = el('i', { class: 'ws-spark', style: { left: `${x}px`, top: `${y}px` } });
    fx.append(node);
    const flight = node.animate([
      { transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 },
      { transform: 'translate(-50%,-50%) scale(1.5)', opacity: 1, offset: 0.14 },
      { transform: `translate(calc(-50% + ${dx * 0.42}px), calc(-50% + ${dy * 0.72}px)) scale(1)`, opacity: 1, offset: 0.6 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.6)`, opacity: 1 },
    ], { duration: 900, delay: 380, fill: 'both', easing: 'cubic-bezier(.45,.05,.35,1)' });
    flight.onfinish = flight.oncancel = () => { node.remove(); if (!dead) done(); };
  }

  const replay = (node, cls) => { node.classList.remove(cls); void node.getBoundingClientRect(); node.classList.add(cls); };

  function effects(e, before) {
    if (e.type === 'clue') {
      api.sound('morse');
      replay(clue, 'is-new');
      if (before.giver === null && e.seat === other) { turnOf(me, false); wrap.dataset.turn = 'partner'; } // either of us could have started; from now on it is really mine
    }
    if (e.type === 'guess') {
      api.sound('card');
      if (e.kind === 'agent') {
        const k = finds().length - 1;
        unlit++;
        goHome(e.i, k, () => { unlit = Math.max(0, unlit - 1); paintCity(); if (windows[k]) replay(windows[k], 'is-new'); api.sound(k === SPIES - 1 ? 'win' : 'lamp'); });
      }
      if (e.kind === 'bystander') {
        if (!state.over) { peek = e.i; later(() => { if (peek === e.i) peek = -1; paintCard(e.i); }, PEEK_MS); }
        later(() => api.sound('steps'), 260);
      }
      if (e.kind === 'assassin') later(() => api.sound('sting'), 260);
    }
    if (before.left !== state.left) later(() => api.sound('bell'), e.kind === 'bystander' ? 760 : 120);
  }

  function result(aloud) {
    if (shownResult || !state.over) return;
    shownResult = true;
    const { won, reason, spies: found } = state.over;
    if (aloud && !won) api.sound('lose');
    if (won) api.result({ tone: 'win', title: `All ${SPIES} spies found`, subtitle: state.left ? `At ${hour(state.left)}` : 'At dawn' });
    else api.result({ tone: 'lose', title: reason === 'assassin' ? 'The assassin' : 'Caught at dawn', subtitle: `${found} of ${SPIES} spies found` });
  }

  // ------------------------------------------------------------ lifecycle

  function update(raw, info = {}) {
    const before = state, next = vetted(raw), e = next.last;
    const moved = !before || e.n !== before.last.n, fresh = !info.initial && !!before && e.n > before.last.n;
    state = next;
    if (!cast) {
      const rng = createRng(`people:${next.words.join()}`);
      cast = { spies: rng.shuffle(Array.from({ length: CAST.spies }, (_, k) => k)), passers: rng.shuffle(Array.from({ length: CAST.passers }, (_, k) => k)) };
    }
    if (moved || !info.pending) { stop(waiting); waiting = 0; }
    for (const i of [...hopes.keys()]) if (!info.pending || !canMark(next, me, i)) hopes.delete(i);
    if (!canGuess(next, me)) openAt = Infinity;
    else if (!before || !canGuess(before, me) || before.phase !== next.phase) openAt = performance.now() + WAKE_MS;
    if (moved && e.type !== 'mark') typing = false;
    if (next.phase !== 'guess' || (before && before.giver !== next.giver)) theirs = -1;
    // My clue is out, so the field is free for the next one.
    if (next.clue?.seat === me && (!before?.clue || info.initial) && parseClue(input.value).word === next.clue.word) { input.value = ''; keepDraft(); toldAt = 0; stop(quietTimer); }
    if (!fresh) { unlit = 0; peek = -1; }
    if (fresh) effects(e, before);
    paint();
    if (state.over) later(() => result(fresh), fresh ? (state.over.won ? 2700 : 1900) : 0);
  }

  const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented && wrap.classList.contains('has-log')) toggleLog(false); };
  document.addEventListener('keydown', onKey);
  const size = new ResizeObserver(() => paintLens());
  size.observe(board);
  // Words are measured in the site's own font, which may still be on its way.
  document.fonts?.load?.('760 20px "Bricolage Grotesque Variable"').then(() => {
    if (dead || !state) return;
    cards.forEach((c, i) => c.node.style.setProperty('--r', capsOf(state.words[i])));
    turnSign.dataset.whose = '?'; // measure that once more, too
    paintSign();
  }, () => {});
  paintTeam();
  const offPlayers = api.onPlayers(() => { paintTeam(); if (state) { for (const c of cards) c.look = ''; paintCity(); paintSign(); paintBoard(); } });

  return {
    update,
    destroy() {
      dead = true;
      store((s) => s.removeItem(DRAFT));
      offPlayers?.(); offTyping?.(); offPointer?.();
      size.disconnect();
      clearInterval(purr);
      document.removeEventListener('keydown', onKey);
      timers.forEach(clearTimeout);
      wrap.remove();
    },
  };
}
