// Lantern Rush table. Everybody looks at the same cards and clicks at the same time, so nothing may depend on whose page is
// quicker: cards are turned up at an agreed moment, a click counts from when the finger came down, and a trio that is taken
// leaves underneath the cards that stay. With three or four there is a box for each instead of the two sides, and one garland for all.
// Alone you have the garland for yourself: a lantern for every trio there can be.
import { clamp, el, render } from '../../core/dom.js';
import { flagSVG } from '../../core/flags.js';
import { names as listed } from '../../core/shell/words.js';
import { CARDS, PAUSE_MS, PLACES, START_MS, TABLE, TURN_MS, face, isTrio } from './logic.js';
import { cardSVG, lampSVG } from './art.js';
import { createRace } from './race.js';
import { describe, list, mismatch } from './words.js';
import { vetted } from './vet.js';

const LOCK_MS = 200;               // a click this soon after a card was turned up was meant for the one before it
const BACK_MS = 240;               // it lies there face down for a moment first
const GROW_MS = 450;               // the table makes room before cards come that have no place yet
const GLOW_MS = 380, FLY_MS = 320; // a trio shines, then it leaves
const NOTE_MS = 2200;
const SLIDE_MS = 300, GATHER_MS = 650;
const BACK_AGAIN_MS = 600;         // the other page needs a moment to show the cards as well
const LONGEST_MS = 4000;           // no honest state asks for a longer wait
const OLD_MS = 3000;               // what happened while this page was asleep is not shown any more, only what came of it
const KEYS = 'QAZWSXEDCRFVTGBYHNUJM'; // by place: three rows of letters for three rows of cards
const ROPE = 14;                   // unlit lanterns on each cord. Every trio lights one, and more are added if they are not enough
const PLACE = ['first', 'second', 'third', 'last'];

export function mount(root, api) {
  const { seat: me } = api, count = api.players.length, many = count > 2, solo = count === 1, seats = Array.from({ length: count }, (_, seat) => seat), others = seats.filter((seat) => seat !== me);
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), race = createRace(api);
  const name = (seat) => api.players[seat]?.name ?? 'Your partner', who = (seat) => (seat === me ? 'You' : name(seat));
  const names = (list) => listed([...list].sort((a, b) => (b === me) - (a === me)).map(who));
  const flag = (seat) => { const { flag, color } = api.players[seat] ?? {}; return el('i', { class: 'lr-flag', 'aria-hidden': 'true', html: flagSVG(flag, color) }); };
  /** Nobody else is there. Three or four go on without somebody, but one alone only if they want to. */
  const alone = () => !solo && others.every((seat) => api.players[seat]?.connected === false) && !(many && others.every((seat) => state?.away[seat]));

  let state = null, seen = null;       // seen: number of the last event that was shown
  let picked = [];                     // cards I have clicked, two at most
  let note = null, why = '';           // what the line above the table says
  let quiet = 0;                       // clicks do not count before this: the cards are sliding
  let gone = alone(), away = gone;     // nobody else is there / and the cards are covered
  let ended = false, tired = false, alarm = 0, lamps = 0, groups = 0;
  const pause = seats.map(() => 0), told = [...pause]; // until when each seat rests after a wrong three, and what the state said about it
  const flights = seats.map(() => 0);  // trios on their way to each seat
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

  // ---------------------------------------------------------------- what is on the screen

  const sides = seats.map((seat) => {
    const label = el('span'), score = el('b', { class: 'lr-score', 'data-testid': `score-${seat}` });
    const pile = el('div', { class: 'lr-pile', role: 'img', 'data-testid': `pile-${seat}` }, [0, 1, 2].map(() => el('span', { class: 'lr-mini' })));
    const sign = many ? el('span', { class: 'lr-flag' }) : el('i');
    const node = el('section', { class: `lr-side ${many ? 'lr-box' : `lr-side--${seat}`}${seat === me ? ' is-mine' : ''}`, style: many ? { '--by': `var(--p${seat})` } : {}, 'data-testid': `seat-${seat}` },
      el('p', { class: 'lr-name' }, sign, label), score, many ? el('small', { class: 'lr-off' }, 'away') : null, pile);
    if (many) node.setAttribute('role', 'group');
    return { node, sign, label, score, pile, shown: null };
  });
  /** For two a cord each, which begins on their side. Three or four share both: every trio lights the next lantern in the colour of whoever took it. */
  const cords = [0, 1].map((k) => ({
    node: el('div', { class: `lr-cord lr-cord--${k}`, 'aria-hidden': 'true', html: '<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M0 4Q50 44 100 4"/></svg>' }), lamps: [],
  }));
  const left = el('b', { 'data-testid': 'deck' }), stack = el('i', { class: 'lr-stack' });
  const deck = el('div', { class: 'lr-deck' }, stack, el('span', {}, left, el('small', {}, ' left')));
  const say = el('p', { class: 'lr-say', 'data-testid': 'say' }), live = el('p', { class: 'lr-live', role: 'status' });
  const wells = el('div', { class: 'lr-wells lr-places', 'aria-hidden': 'true' }), fly = el('div', { class: 'lr-fly', 'aria-hidden': 'true' });
  const grid = el('div', { class: 'lr-grid lr-places', role: 'group', 'aria-label': 'Cards on the table' });
  const sky = el('div', { class: 'lr-sky', 'aria-hidden': 'true' });
  const layout = el('div', { class: 'lr-layout' }, sky,
    many ? [el('div', { class: 'lr-seats' }, sides.map((side) => side.node), deck), el('div', { class: 'lr-ropes' }, cords.map((cord) => cord.node))]
      : [sides[0].node, cords[0].node, deck, cords[1].node, sides[1]?.node],
    say, el('div', { class: 'lr-table' }, wells, fly, grid), el('div', { class: 'lr-dock', 'data-result-dock': '' }));
  const wrap = el('div', { class: `g-lanterns lr${many ? ' is-many' : solo ? ' is-solo' : ''}`, style: many ? { '--seats': count } : {} }, layout, live);

  const cells = Array.from({ length: PLACES }, (_, i) => {
    const front = el('span', { class: 'lr-card' }), well = el('i');
    const node = el('button', { type: 'button', class: 'lr-place', 'data-testid': `place-${i}`, tabindex: i ? -1 : 0 }, front, el('kbd', { 'aria-hidden': 'true' }, KEYS[i]));
    for (const place of [node, well]) place.style.setProperty('--row', Math.floor(i / 3));
    wells.append(well);
    grid.append(node);
    return { node, well, front, card: null, due: 0, look: '', drawn: null };
  });
  root.append(wrap);

  const looks = (card) => { const { count, colour, light } = face(card); return `is-face of-${colour} is-${light} n${count}`; };

  /** Show a place as empty, as a card lying face down, or as the card itself. Says whether a card was turned up. */
  function draw(cell, look) {
    if (cell.look === look && cell.drawn === cell.card) return false;
    const turned = look === 'face' && (cell.look !== 'face' || cell.drawn !== cell.card);
    Object.assign(cell, { look, drawn: cell.card });
    cell.front.className = `lr-card ${look === 'face' ? looks(cell.card) : `is-${look}`}`;
    cell.front.innerHTML = look === 'face' ? cardSVG(cell.card) : look === 'back' ? lampSVG() : '';
    cell.node.dataset.look = look;
    cell.node.dataset.card = look === 'face' ? cell.card : '';
    cell.node.setAttribute('aria-label', look === 'face' ? describe(cell.card) : look === 'back' ? 'Face down' : 'Empty place');
    return turned;
  }

  /** Bring every place up to date, and come back when the next thing is due. */
  function paint() {
    clearTimeout(alarm);
    if (!state) return;
    const now = api.now(), { held } = race; let next = Infinity;
    const come = (t) => t <= now || ((next = Math.min(next, t)), false);
    cells.forEach((cell, i) => {
      const card = state.table[i] ?? null;
      if (card !== cell.card) Object.assign(cell, { card, due: card === null ? 0 : Math.min(state.up[i], now + LONGEST_MS) });
    });
    const opening = state.phase === 'ready' || (state.last.n === 0 && !come(cells[0].due));
    wrap.toggleAttribute('data-opening', opening);
    room(opening, come);
    let turned = 0;
    for (const [i, cell] of cells.entries()) {
      const look = opening ? (i < state.table.length ? 'back' : 'none') : cell.card === null ? 'none'
        : !come(cell.due) ? (come(cell.due - BACK_MS) ? 'back' : 'none') : away && state.phase !== 'over' ? 'back' : 'face';
      if (draw(cell, look)) { turned++; if (!calm.matches && now - cell.due < 400) cell.front.classList.add('is-turned'); }
      const mine = cell.card !== null && !!held?.cards.includes(cell.card), on = mine || (cell.card !== null && picked.includes(cell.card));
      cell.node.classList.toggle('is-on', on);
      cell.node.classList.toggle('is-held', mine); // it shines before anybody has answered
      cell.node.setAttribute('aria-pressed', on);
      cell.node.setAttribute('aria-disabled', look !== 'face');
    }
    if (turned && now - Math.max(...cells.map((c) => (c.due <= now ? c.due : 0))) < 400) api.sound(turned >= TABLE ? 'whoosh' : 'card');
    const resting = seats.map((seat) => state.phase === 'play' && !come(pause[seat]));
    if (tired && !resting[me] && state.phase === 'play') api.sound('flame');
    tired = resting[me];
    wrap.toggleAttribute('data-paused', tired);
    sides.forEach((side, seat) => side.node.toggleAttribute('data-out', resting[seat]));
    speak(now, come, opening, tired);
    if (next < Infinity) alarm = setTimeout(paint, next - now + 1);
  }

  /** As many groups of three places as there are cards for. They only become more while there is no trio, so no good click can miss. */
  function room(opening, come) {
    let n = Math.max(groups, TABLE / 3);
    while (n * 3 < state.table.length && (opening || come(cells[n * 3].due - GROW_MS))) n++;
    if (n === groups) return;
    slide(() => {
      groups = n;
      layout.style.setProperty('--n', n);
      cells.forEach((cell, i) => { cell.node.hidden = cell.well.hidden = i >= n * 3; });
    });
  }

  /** Change the layout and let the cards slide to their new places. */
  function slide(change, ms = SLIDE_MS) {
    const shown = calm.matches ? [] : cells.slice(0, groups * 3), from = shown.map((cell) => cell.node.getBoundingClientRect());
    change();
    shown.forEach(({ node, well }, i) => {
      const a = from[i], b = node.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
      if (!a.width || !b.width || Math.abs(dx) + Math.abs(dy) + Math.abs(a.width - b.width) < 1) return;
      quiet = api.now() + ms;
      const was = { transformOrigin: '0 0', transform: `translate(${dx}px, ${dy}px) scale(${a.width / b.width}, ${a.height / b.height})` };
      for (const part of [node, well]) part.animate([was, { transformOrigin: '0 0', transform: 'none' }], { duration: ms, easing: 'cubic-bezier(.2,.8,.2,1)' });
    });
  }

  // ---------------------------------------------------------------- the line above the table

  function speak(now, come, opening, resting) {
    let text = '', tone = '', by = null, on = 0;
    if (state.phase === 'over') { /* the result says it */ }
    else if (away) text = `The cards wait for ${many ? 'the others' : name(others[0])}`;
    else if (state.phase === 'ready') text = !solo && come(waitingSince + 900) ? `Waiting for ${many && state.missing.length ? names(state.missing) : name(others[0])}` : '';
    else if (opening) on = [START_MS, (START_MS * 2) / 3, START_MS / 3].filter((ms) => come(cells[0].due - ms)).length;
    else if (resting) { text = why ? `Not a trio: ${why}` : 'Not a trio'; tone = 'bad'; }
    else if (note && come(note.from) && !come(note.until)) ({ text, tone, by } = note);
    const key = `${on}|${tone}|${by}|${text}`;
    if (say.dataset.key === key) return;
    Object.assign(say.dataset, { key, tone });
    render(say, on ? el('span', { class: 'lr-count' }, [1, 2, 3].map((k) => el('i', { class: `lr-lamp${k <= on ? ' is-on' : ''}`, html: lampSVG() }))) : [by === null ? null : flag(by), text]);
    if (resting) say.style.setProperty('--left', `${Math.round(pause[me] - now)}ms`);
    if (on > lamps) { lamps = on; if (now < cells[0].due) api.sound(`gem${on - 1}`); }
  }
  let waitingSince = Infinity;
  /** `by`: whom it is about. With three or four their flag stands in front of it. */
  const tell = (text, tone = '', by = null, from = api.now()) => { note = { text, tone, by: many ? by : null, from, until: from + NOTE_MS }; };
  const seconds = (ms) => `${Math.max(.01, ms / 1000).toFixed(2)} s`;

  // ---------------------------------------------------------------- the seats

  function paintSide(seat, { score, won, taken } = { score: state.score[seat], won: state.won[seat], taken: state.taken }, landed = false) {
    const side = sides[seat], key = `${score}|${won}`;
    dress(seat);
    if (side.shown === key) return;
    side.shown = key;
    side.score.textContent = score;
    wrap.style.setProperty(`--lit${seat}`, `${Math.min(score, ROPE) * 1.4}%`);
    [...side.pile.children].forEach((mini, k) => { mini.className = won ? `lr-mini ${looks(won[k])}` : 'lr-mini'; mini.innerHTML = won ? cardSVG(won[k]) : ''; });
    side.pile.setAttribute('aria-label', won ? `Last trio of ${seat === me ? 'yours' : name(seat)}: ${list(won)}` : 'No trio yet');
    const lamp = count === 2 ? light(cords[seat], score, seat === 1) : hang(taken);
    if (landed && !calm.matches) {
      side.score.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.28)' }, { transform: 'scale(1)' }], { duration: 340, easing: 'ease-out' });
      lamp?.animate([{ scale: 1 }, { scale: 1.7 }, { scale: 1 }], { duration: 460, easing: 'ease-out' });
    }
  }
  /** Name and flag, and whether they are there. */
  function dress(seat) {
    const { label, sign, node } = sides[seat], { flag: id, color, connected } = api.players[seat] ?? {};
    label.textContent = solo ? 'Trios' : who(seat);
    if (!many) return;
    if (sign.dataset.flag !== `${id} ${color}`) { sign.dataset.flag = `${id} ${color}`; sign.innerHTML = flagSVG(id, color); }
    node.title = name(seat);
    node.setAttribute('aria-label', `${who(seat)}${connected === false ? ', away' : ''}`);
    node.toggleAttribute('data-away', connected === false);
  }

  /** So many lanterns of a cord are lit. Returns the last of them. */
  function light({ node, lamps }, lit, back = false, least = ROPE, by = null) {
    while (lamps.length < Math.max(least, lit)) { const lamp = el('i', { class: 'lr-lamp', html: lampSVG() }); lamps.push(lamp); node.append(lamp); }
    lamps.forEach((lamp, k) => {
      const t = (k + .5) / lamps.length;
      lamp.classList.toggle('is-on', k < lit);
      Object.assign(lamp.style, { left: `${(back ? 1 - t : t) * 100}%`, top: `${4 + 80 * t * (1 - t)}%` });
      if (by && k < lit) lamp.style.setProperty('--by', `var(--p${by[k]})`);
    });
    return lamps[lit - 1];
  }
  /** One garland for all, or for me alone: a lantern for every trio there can be. */
  function hang(taken) {
    const [first, second] = cords, rest = taken.slice(ROPE), one = light(first, Math.min(taken.length, ROPE), false, ROPE, taken), two = light(second, rest.length, false, CARDS / 3 - ROPE, rest);
    return rest.length ? two : one;
  }

  function paintDeck() {
    left.textContent = state.deck;
    stack.classList.toggle('is-empty', state.deck === 0);
  }

  /** Where the k-th card of a trio goes: to the last trio of its new owner, or into their box if there is no room for that. */
  function goal(seat, k) {
    const mini = sides[seat].pile.children[k].getBoundingClientRect();
    if (mini.width) return mini;
    const box = sides[seat].node.getBoundingClientRect(), width = 22, height = 18;
    return { left: box.left + box.width / 2 - width / 2 + (k - 1) * 12, top: box.top + box.height / 2 - height / 2, width, height };
  }
  /** A trio is taken: the three cards shine where they are, in the colour of whoever has them, then slide away under the others. `held`: it is the one that shone already. */
  function taken({ seat, cards, places, more }, held) {
    const now = api.now();
    const next = Math.min(...places.map((p) => (state.table[p] === null || state.table[p] === undefined ? Infinity : state.up[p])));
    const pace = clamp((next - now - 80) / (GLOW_MS + FLY_MS), .5, 1); // over a slow connection there is less time until the new cards
    const glow = Math.max(120, GLOW_MS * pace - (held ? performance.now() - held.since : 0)), box = fly.getBoundingClientRect();
    places.forEach((p, k) => {
      const from = cells[p].node.getBoundingClientRect(), to = goal(seat, k);
      const ghost = el('span', { class: `lr-card ${looks(cards[k])}`, html: cardSVG(cards[k]), style: { '--by': `var(--p${seat})`, left: `${from.left - box.left}px`, top: `${from.top - box.top}px`, width: `${from.width}px`, height: `${from.height}px` } },
        el('b', { class: `lr-tag${many ? ' lr-tag--flag' : ''}` }, many ? [flag(seat), el('span', {}, who(seat))] : who(seat)));
      fly.append(ghost);
      later(() => ghost.remove(), glow + (calm.matches ? 300 : FLY_MS * pace));
      if (calm.matches) return;
      ghost.animate([{ transform: 'none' }, { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width}, ${to.height / from.height})` }],
        { delay: glow, duration: FLY_MS * pace, easing: 'cubic-bezier(.45,0,.3,1)', fill: 'forwards' });
      ghost.lastChild.animate([{ opacity: 1 }, { opacity: 0 }], { delay: glow, duration: 90, fill: 'forwards' });
    });
    const got = { score: state.score[seat], won: state.won[seat], taken: state.taken };
    flights[seat]++;
    later(() => { flights[seat]--; paintSide(seat, flights[seat] ? got : undefined, true); }, glow + (calm.matches ? 0 : FLY_MS * pace));
    live.textContent = `${who(seat)} took ${list(cards)}. ${count === 2 ? `${state.score[0]} to ${state.score[1]}` : seats.map((s) => `${who(s)} ${state.score[s]}`).join(', ')}.${more ? ` No trio was left, so ${more} more cards come.` : ''}`;
  }

  // ---------------------------------------------------------------- my clicks

  /** The finger came down on a place. `event` says when: the browser may have been busy since. */
  function press(i, event) {
    const cell = cells[i], now = api.now(), at = now - (clamp(performance.now() - event.timeStamp, 0, 400) || 0);
    if (state?.phase !== 'play' || gone || cell.look !== 'face' || at < Math.max(cell.due + LOCK_MS, quiet, pause[me])) return;
    const { card } = cell, { held } = race;
    if (held && (held.cards.includes(card) || picked.length > 1)) return; // one trio at a time
    if (picked.includes(card)) { picked = picked.filter((c) => c !== card); api.sound('unflag'); return paint(); }
    if (picked.length < 2) { picked.push(card); api.sound(`gem${picked.length - 1}`); return paint(); }
    const cards = [...picked, card];
    picked = [];
    if (isTrio(cards)) api.sound('lamp');
    else {
      why = mismatch(cards);
      pause[me] = at + PAUSE_MS;
      api.sound('error');
      live.textContent = `Not a trio: ${why}.`;
      for (const c of cards) {
        const { front } = cells[cells.findIndex((x) => x.card === c)];
        front.classList.remove('is-wrong'); void front.offsetWidth; front.classList.add('is-wrong');
        later(() => front.classList.remove('is-wrong'), 700);
      }
    }
    race.claim(cards, at);
    paint();
  }

  const placeOf = (target) => cells.findIndex((cell) => cell.node === target.closest?.('.lr-place'));
  grid.addEventListener('pointerdown', (e) => {
    delete wrap.dataset.keys;
    const i = e.button === 0 ? placeOf(e.target) : -1;
    if (i >= 0) press(i, e);
  });
  grid.addEventListener('click', (e) => {
    api.sound(); // the finger has already been answered
    const i = e.detail === 0 ? placeOf(e.target) : -1; // Enter, the space bar or a screen reader
    if (i >= 0) press(i, e);
  });
  grid.addEventListener('focusin', (e) => { const i = placeOf(e.target); if (i >= 0) cells.forEach((cell, k) => { cell.node.tabIndex = k === i ? 0 : -1; }); });

  const wide = () => getComputedStyle(layout).getPropertyValue('--wide').trim() === '1';
  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  function onKey(e) {
    if (state?.phase !== 'play' || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || document.querySelector('dialog[open]') || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    if (e.key === 'Escape' && picked.length) { picked = []; return paint(); }
    const letter = /^Key[A-Z]$/.test(e.code) && wide() ? KEYS.indexOf(e.code[3]) : -1;
    if (letter >= 0 && letter < groups * 3) {
      wrap.dataset.keys = '';
      if (!e.repeat) press(letter, e);
      return e.preventDefault();
    }
    if (!ARROWS[e.key]) return;
    const [dx, dy] = ARROWS[e.key], [across, along] = wide() ? [dy, dx] : [dx, -dy], i = cells.findIndex((cell) => cell.node === document.activeElement);
    const to = i < 0 ? 0 : clamp((i % 3) + across, 0, 2) + 3 * clamp(Math.floor(i / 3) + along, 0, groups - 1);
    wrap.dataset.keys = '';
    cells[to].node.focus({ preventScroll: true });
    e.preventDefault();
  }
  document.addEventListener('keydown', onKey);
  // A keyboard may have other letters on these keys.
  navigator.keyboard?.getLayoutMap?.().then((map) => cells.forEach((cell, i) => { cell.node.lastChild.textContent = map.get(`Key${KEYS[i]}`)?.toUpperCase() ?? KEYS[i]; }), () => {});

  // ---------------------------------------------------------------- the end

  /** ' in 6:12'. After an hour there was a break, and the time says nothing. */
  const took = ({ began, last }) => { const s = Math.round((last.when - began) / 1000); return began !== null && s > 0 && s < 3600 ? ` in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : ''; };

  function finish(initial) {
    if (ended) return;
    ended = true;
    const show = () => {
      const { score, winner } = state, rest = state.table.filter((c) => c !== null).length + state.deck, end = rest ? `The last ${rest} cards hold no trio.` : 'Not a single card is left.';
      const best = Math.max(...score), first = seats.filter((seat) => score[seat] === best), tone = many || solo ? (first.includes(me) ? 'win' : 'lose') : winner === null ? 'neutral' : winner === me ? 'win' : 'lose';
      const rows = rest > 6 ? 2 : 1, gather = () => { // what is left moves together below, and the night above it belongs to the lanterns
        wrap.dataset.over = '';
        for (const [name, value] of Object.entries({ '--flat': rest / rows, '--flat-rows': rows, '--tall': rest / (rows + 1), '--tall-rows': rows + 1 })) layout.style.setProperty(name, Math.max(1, Math.ceil(value)));
      };
      if (initial) gather(); else slide(gather, GATHER_MS);
      if (solo) api.result({ tone: 'win', title: `${score[me]} trios${took(state)}`, subtitle: end });
      else if (many) api.result({
        tone, title: first.length > 1 ? `${names(first)} win with ${best} each` : first[0] === me ? `You win with ${best}` : `${name(first[0])} wins with ${best}`,
        subtitle: first.includes(me) ? end : `You are ${PLACE[score.filter((n) => n > score[me]).length]} with ${score[me]}. ${end}`,
      });
      else {
        const [mine, theirs] = [score[me], score[others[0]]];
        api.result({ tone, title: tone === 'win' ? `You win, ${mine} to ${theirs}` : tone === 'lose' ? `${name(others[0])} wins, ${theirs} to ${mine}` : `A draw, ${mine} each`, subtitle: end });
      }
      release(initial);
      if (!initial) api.sound(tone === 'lose' ? 'lose' : 'win');
    };
    if (initial) show(); else later(show, 1200);
  }

  /** Every trio lets its lantern go: they rise into the night, as many in each colour as were won. */
  function release(initial) {
    const order = seats.flatMap((seat) => Array.from({ length: state.score[seat] }, (_, k) => ({ seat, at: (k + .5) / state.score[seat] }))).sort((a, b) => a.at - b.at);
    render(sky, order.map(({ seat }, k) => el('i', { class: 'lr-lamp is-on', html: lampSVG(), style: {
      '--by': `var(--p${seat})`, '--size': .8 + ((k * 7) % 5) * .14, '--wait': `${initial ? -9 : k * .11}s`, left: `${3 + ((k * 61.8 + 9) % 90)}%`, top: `${1 + ((k * 38.2 + 17) % 84)}%`,
    } })));
  }

  // ---------------------------------------------------------------- who is there

  function check() {
    const lost = alone();
    if (lost !== gone) later(() => { if (gone === lost) { away = lost; paint(); } }, lost ? 400 : BACK_AGAIN_MS); // not for a hiccup
    gone = lost;
  }
  const offPlayers = api.onPlayers(() => {
    check();
    race.look();
    if (state) { seats.forEach(dress); paint(); }
  });

  return {
    update(raw, info) {
      const now = api.now(), { held } = race;
      state = vetted(raw, count);
      if (state.phase === 'ready' && waitingSince === Infinity) waitingSince = now;
      if (many) check(); // the others may have gone on without somebody
      const fate = race.update(state, info), mine = fate === 'mine', beaten = fate === 'beaten';

      for (const seat of seats) if (state.rest[seat] !== told[seat]) { told[seat] = state.rest[seat]; pause[seat] = Math.min(told[seat], now + PAUSE_MS); }
      if (info.pending === 0 && pause[me] > told[me]) pause[me] = told[me]; // all my clicks have arrived, and that one was not counted: a card was already gone

      const { last } = state, fresh = !info.initial && seen !== null && last.n > seen && now - last.when < OLD_MS;
      seen = last.n;
      if (fresh && last.type === 'take') {
        const { seat, second } = last, lead = many ? (seat === me ? last.lead : beaten ? held.at - last.at : null) : last.lead ?? (beaten ? held.at - last.at : null);
        taken(last, mine ? held : null);
        if (seat !== me && !beaten) api.sound('passer');
        if (beaten) api.sound('drain');
        if (lead !== null && lead >= 0 && lead < 3000) tell(`${seat === me ? 'You were' : `${name(seat)} was`} ${seconds(lead)} faster${many && seat === me && second !== null ? ` than ${name(second)}` : ''}`, seat === me ? 'good' : '', seat);
        else if (!solo) tell(`${who(seat)} took a trio`, seat === me ? 'good' : '', seat);
        if (last.more) later(() => { tell(`No trio here: ${last.more === 3 ? 'three' : last.more} more cards`); paint(); }, TURN_MS);
      }
      if (fresh && last.type === 'miss' && last.seat !== me) tell(`${name(last.seat)} picked a wrong three`, '', last.seat);
      picked = picked.filter((c) => state.table.includes(c));

      for (const seat of seats) if (!flights[seat]) paintSide(seat);
      paintDeck();
      paint();
      for (const seat of seats) root.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark: state.phase === 'over' ? null : 'turn', label: state.phase === 'over' ? '' : 'playing' } }));
      if (state.phase === 'over') finish(info.initial);
    },
    destroy() {
      offPlayers?.();
      race.stop();
      document.removeEventListener('keydown', onKey);
      timers.forEach(clearTimeout);
      clearTimeout(alarm);
      wrap.remove();
    },
  };
}
