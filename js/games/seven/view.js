// Seven or Bust on the screen. The host says what is, and the steps of its last event say how it came about: `table` is what is shown, and it follows them one
// by one, with the same function the rules use. A card is turned up at a moment by the host's clock, so everybody holds their breath together.
import { clamp, el, render } from '../../core/dom.js';
import { COPIES, KNOT, PATCH, PUMP, SEVEN, apply, canStay, points } from './logic.js';
import { SHREDS, backSVG, balloonSVG, bangSVG, cardSVG, moodOf, shredSVG, stickerSVG, thingSVG } from './art.js';
import { SEVENTH, about, cardName, formula, news, question } from './words.js';
import { createTips } from './tip.js';
import { vetted } from './vet.js';

const SIZE = [.5, .62, .71, .79, .86, .92, .98, 1.04]; // of a balloon, by how many numbers are in it
const FLIP_MS = 120;                  // so long before it can be read a card begins to turn
const LOOK_MS = 240, FLY_MS = 300;    // then it lies open on the pile for a moment, and flies to whoever has it
const GUARD_MS = 260;                 // a click this soon after a card was meant for the moment before it
const LATE_MS = 900;                  // what is longer ago than this is only shown, without any fuss
const GIVE_UP_MS = 2500;              // no answer: my buttons work again
/** So long the next thing waits after each one, if it belongs to the same event. No click ever waits for this. */
const HOLD_MS = { new: 440, extra: 440, patch: 500, saved: 1000, double: 1050, special: 420, kept: 500, give: 560, drop: 440, stay: 340, shuffle: 60, round: 260 };
const DEAL_MS = 250, JOY_MS = 1300;

export function mount(root, api) {
  const me = api.seat, count = clamp(api.players.length, 2, 4), others = Array.from({ length: count - 1 }, (_, i) => (me + 1 + i) % count); // in the order of their turns
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const name = (seat) => api.players[seat]?.name || `Player ${seat + 1}`, who = (seat) => (seat === me ? 'You' : name(seat));

  let state = null, table = null;       // what the host says, and what is on the screen
  let lane = [], free = 0, alarm = 0;   // what has still to be shown, from when on the next thing may be, and the timer for it
  let live = false, since = 0;          // my buttons count, and since when they do
  let held = null, lit = null;          // whose card is about to be turned, and who is in the light
  let open = null;                      // the special card that has just been turned up: { seat, card }
  let ended = false, mode = '';
  const soon = new Set();               // small things that follow in a moment. If something new happens, all of them happen at once
  const after = (ms, fn) => { const job = { fn, timer: setTimeout(() => { soon.delete(job); fn(); }, ms) }; soon.add(job); };
  const rush = () => { for (const job of soon) { clearTimeout(job.timer); soon.delete(job); job.fn(); } };

  // ---------------------------------------------------------------- what is on the screen

  const seats = Array.from({ length: count }, (_, seat) => {
    const label = el('span', { class: 'sb-name' }), total = el('b', { class: 'sb-total', 'data-testid': `score-${seat}` }), goal = el('small'), bar = el('i');
    const air = el('div', { class: 'sb-air' }), sum = el('b', { class: 'sb-sum', 'data-testid': `sum-${seat}` }), base = el('span', { class: 'sb-base' }, sum), extras = el('div', { class: 'sb-extras' });
    const slots = Array.from({ length: SEVEN }, () => el('span', { class: 'sb-slot' })), fig = el('div', { class: 'sb-fig' }, air, base, extras);
    const node = el('section', { class: `sb-seat${seat === me ? ' is-me' : ''}`, 'data-testid': `seat-${seat}`, style: { '--by': `var(--p${seat})` } },
      el('header', { class: 'sb-head' }, label, el('span', { class: 'sb-points' }, total, goal), el('span', { class: 'sb-bar', 'aria-hidden': 'true' }, bar)), fig, el('div', { class: 'sb-cards' }, slots));
    (seat === me ? fig : node).addEventListener('click', () => { if (mode === 'give' && table.ask?.to.includes(seat)) act({ type: 'give', to: seat }); });
    return { node, fig, label, total, goal, bar, air, sum, base, extras, slots, given: el('button', { type: 'button', class: 'sb-btn sb-btn--name', 'data-testid': `give-${seat}`, style: { '--by': `var(--p${seat})` }, onclick: () => act({ type: 'give', to: seat }) }) };
  });
  const top = el('span', { class: 'sb-top', 'data-look': 'none' }, el('i', { class: 'sb-top__back', html: backSVG() }), el('i', { class: 'sb-top__front' }));
  const left = el('b', { 'data-testid': 'left' });
  const pile = el('button', { type: 'button', class: 'sb-pile', 'data-testid': 'pile' }, el('span', { class: 'sb-stack', html: backSVG() }), top, el('span', { class: 'sb-count' }, left, ' cards'));
  const said = el('p', { class: 'sb-news', role: 'status', 'data-testid': 'news' }), words = el('span', { class: 'sb-sign__words' }), sign = el('div', { class: 'sb-sign', 'data-testid': 'sign' }, words);
  const button = (testid, cls, onclick, ...content) => el('button', { type: 'button', class: `sb-btn ${cls}`, 'data-testid': testid, onclick }, content);
  const worth = el('b'), more = button('more', 'sb-btn--more', () => act({ type: 'card' }), 'One more'), stay = button('stay', 'sb-btn--stay', () => act({ type: 'stay' }), 'Stay', worth);
  const next = button('next', 'sb-btn--more', () => act({ type: 'next' }), 'Next round'), ask = el('p', { class: 'sb-ask', 'data-testid': 'ask' });
  const names = el('div', { class: 'sb-names', role: 'group' }, [me, ...others].map((seat) => seats[seat].given));
  const acts = el('div', { class: 'sb-acts', 'data-testid': 'acts' }, more, stay, ask, names, next), dock = el('div', { class: 'sb-dock', 'data-result-dock': '' }), fx = el('div', { class: 'sb-fx', 'aria-hidden': 'true' });
  const wrap = el('div', { class: 'g-seven sb', 'data-n': count },
    el('div', { class: 'sb-layout' }, el('div', { class: 'sb-ground', 'aria-hidden': 'true' }), el('div', { class: 'sb-others' }, others.map((seat) => seats[seat].node)), said, seats[me].node, pile, sign, acts, dock), fx);
  const tips = createTips(wrap, 'sb-tip');
  wrap.append(tips.node);
  root.append(wrap);

  // ---------------------------------------------------------------- the full texts

  const paper = (...texts) => texts.filter(Boolean).map(({ title, text }) => el('p', {}, el('b', {}, title), text));
  for (const [seat, s] of seats.entries()) {
    const hand = () => table.hands[seat];
    s.slots.forEach((slot, i) => tips.set(slot, () => { const card = hand().cards[i]; return card !== undefined ? paper(about(card, table.left[card])) : i === SEVEN - 1 && seat === me ? paper(SEVENTH) : null; }));
    tips.set(s.extras, () => paper(...extrasOf(hand()).map((card) => about(card, 0))));
    tips.set(s.base, () => paper({ title: `This round: ${points(hand())}`, text: formula(hand()) }));
  }
  tips.set(ask, () => (table.ask ? paper(about(table.ask.card, 0)) : null));
  tips.set(pile, () => (table.ask ? paper(about(table.ask.card, 0)) : whatIsLeft()));

  /** How many of each card are still in the pile. What lies in front of me has a ring. */
  function whatIsLeft() {
    const mine = table.hands[me].cards, there = (card) => `${table.left[card]} of ${COPIES[card]}`;
    return [
      el('p', { class: 'sb-left__title' }, el('b', {}, `${sumOf(table.left)} cards in the pile`)),
      el('div', { class: 'sb-left' }, COPIES.slice(0, 13).map((all, card) => el('span', { class: `sb-left__col${mine.includes(card) ? ' is-mine' : ''}`, 'data-testid': `left-${card}`, 'aria-label': `${cardName(card)}: ${there(card)}` },
        el('i', { class: 'sb-left__dots', html: Array.from({ length: all }, (_, k) => `<i${k < table.left[card] ? '' : ' class="is-gone"'}></i>`).join('') }), el('i', { class: 'sb-left__card', html: cardSVG(card) }), el('b', {}, table.left[card])))),
      el('div', { class: 'sb-left__rest' }, COPIES.slice(13).map((_, k) => el('span', { class: table.left[k + 13] ? '' : 'is-gone', 'data-testid': `left-${k + 13}`, 'aria-label': `${cardName(k + 13)}: ${there(k + 13)}` },
        el('i', { html: picture(k + 13) }), el('b', {}, table.left[k + 13])))),
    ];
  }

  // ---------------------------------------------------------------- drawing what is

  const sumOf = (list) => list.reduce((a, b) => a + b, 0);
  const picture = (card) => (card >= KNOT ? thingSVG(card) : stickerSVG(card));
  const extrasOf = ({ extras, patch, kept }) => [...extras, ...(patch ? [PATCH] : []), ...kept];
  /** Markup is only made again if it is another one: what is on its way or under a finger stays. */
  const put = (node, key, html) => { if (node.dataset.key === key) return false; node.dataset.key = key; node.innerHTML = html(); return true; };

  function paintSeat(seat) {
    const s = seats[seat], hand = table.hands[seat], { cards, out, double, saved } = hand, level = Math.min(SEVEN, cards.length), won = table.phase !== 'play', sum = points(hand);
    s.label.textContent = who(seat);
    s.total.textContent = table.score[seat];
    s.goal.textContent = ` of ${table.goal}`;
    s.bar.style.width = `${clamp(table.score[seat] / table.goal, 0, 1) * 100}%`;
    const shape = out === 'bust' ? 'rags' : level ? 'full' : 'limp', tied = level < SEVEN && (out === 'stay' || out === 'knot' || (out === 'away' && level > 0));
    const mood = out === 'bust' ? 'dizzy' : level === SEVEN ? 'stars' : out === 'knot' ? 'huh' : out === 'away' ? 'sleepy' : out || (won && level) ? 'calm' : held === seat ? 'brace' : moodOf(level);
    put(s.air, `${mood}${shape}${tied}${saved}`, () => balloonSVG(mood, { shape, tied, saved }));
    s.air.style.setProperty('--size', out === 'bust' ? .8 : SIZE[level]);
    Object.assign(s.node.dataset, { out: out ?? '', level });
    s.sum.textContent = out === 'bust' ? 'Bust' : out === 'away' && !sum ? 'Away' : `${won ? '+' : ''}${sum}`;
    s.slots.forEach((slot, i) => {
      const card = cards[i] ?? null, twin = card !== null && card === double;
      put(slot, `${card}${twin}`, () => (card === null ? (i === SEVEN - 1 ? '<b>+15</b>' : '') : cardSVG(card) + (twin ? `<i class="sb-twin">${cardSVG(card)}</i>` : '')));
      slot.classList.toggle('is-empty', card === null);
      slot.classList.toggle('is-double', twin);
      slot.setAttribute('data-card', card ?? '');
    });
    const extras = extrasOf(hand), lies = table.ask?.seat === seat ? table.ask.card : open?.seat === seat ? open.card : null; // what lies open on the pile is not here as well
    if (lies !== null && extras.lastIndexOf(lies) >= 0) extras.splice(lies === PATCH ? extras.lastIndexOf(lies) : extras.indexOf(lies), 1);
    put(s.extras, extras.join(), () => extras.map((card) => `<i class="sb-extra" data-card="${card}">${picture(card)}</i>`).join(''));
    s.extras.style.setProperty('--n', extras.length);
    const how = out === 'bust' ? 'bust' : out === 'away' ? 'away' : out ? 'stays' : 'still in';
    s.node.setAttribute('aria-label', `${who(seat)}: ${table.score[seat]} points. This round ${sum}, ${how}. ${[...cards, ...extras].map(cardName).join(', ')}`);
    s.node.classList.toggle('is-lit', lit === seat);
    s.node.classList.toggle('is-held', held === seat);
    const target = mode === 'give' && !!table.ask?.to.includes(seat);
    for (const node of [s.node, s.fig]) node.classList.toggle('is-target', target);
  }

  function paintPile() {
    const n = sumOf(table.left);
    left.textContent = n;
    pile.setAttribute('aria-label', `Pile: ${n} cards. What is in it`);
    pile.style.setProperty('--deep', clamp(Math.ceil(n / 24), 0, 4));
  }

  /** The card that is being turned lies on the pile, large, for everybody to see. */
  function turnTop(look, card = null) {
    if (card !== null) put(top.lastChild, String(card), () => cardSVG(card));
    if (look === 'none') top.lastChild.dataset.key = '';
    top.dataset.look = look;
  }

  const actor = ({ phase, ask, turn }) => (phase === 'play' ? ask?.seat ?? turn : null);

  function paintSign() {
    const seat = actor(table), dark = seat !== null && !table.ask && !!table.hands[seat].out; // whoever is out has no turn any more, even while the light is still on them
    render(words, table.phase === 'over' ? '' : table.phase === 'pause' ? 'Round over' : seat === null ? `Round ${table.round}` : seat === me ? 'Your turn' : [el('span', {}, name(seat)), '’s turn']);
    sign.style.setProperty('--by', seat === null ? 'var(--muted)' : `var(--p${seat})`);
    wrap.dataset.turn = dark ? 'dark' : seat === null ? 'none' : seat === me ? 'me' : 'other';
    wrap.dataset.lit = lit === null ? 'none' : lit === me ? 'me' : 'other';
    wrap.dataset.phase = table.phase;
  }

  function paintActs() {
    const was = mode, focus = acts.contains(document.activeElement), mine = live && actor(table) === me;
    mode = table.phase === 'over' ? 'over' : table.phase === 'pause' ? 'pause' : table.ask?.seat === me ? 'give' : 'turn';
    acts.dataset.mode = mode;
    more.hidden = stay.hidden = mode !== 'turn';
    next.hidden = mode !== 'pause';
    ask.hidden = names.hidden = mode !== 'give';
    acts.hidden = mode === 'over';
    more.setAttribute('aria-disabled', !(mine && mode === 'turn'));
    stay.setAttribute('aria-disabled', !(mine && mode === 'turn' && canStay(table, me)));
    next.setAttribute('aria-disabled', !live);
    worth.textContent = table.hands[me].out === 'bust' || !canStay(table, me) ? '' : ` +${points(table.hands[me])}`;
    if (mode === 'give') {
      ask.textContent = question(table.ask.card);
      names.setAttribute('aria-label', ask.textContent);
    }
    seats.forEach((s, seat) => {
      s.given.hidden = !(mode === 'give' && table.ask.to.includes(seat));
      if (!s.given.hidden && put(s.given, who(seat), () => balloonSVG('happy'))) s.given.append(el('span', {}, who(seat)));
      s.given.setAttribute('aria-disabled', !live);
    });
    if (was !== mode && focus) acts.querySelector(':scope > button:not([hidden]), .sb-names:not([hidden]) button:not([hidden])')?.focus({ preventScroll: true });
  }

  function paint() {
    paintActs();
    for (let seat = 0; seat < count; seat++) paintSeat(seat);
    paintPile();
    paintSign();
    tips.refresh();
  }

  // ---------------------------------------------------------------- showing what happens

  /** How long everybody holds their breath: the likelier a double, or with six numbers, the longer. Anybody could work it out, so it gives nothing away. */
  function breath({ hands, left }, seat) {
    const { cards, patch } = hands[seat], doubles = sumOf(cards.map((card) => left[card])) / (sumOf(left) || 1) / (patch ? 2 : 1);
    return { ms: doubles ? Math.round(clamp(300 + 500 * (cards.length === SEVEN - 1 ? 1 : doubles / .45), 300, 800)) : FLIP_MS + 10, risk: clamp(doubles / .45, 0, 1) };
  }

  /** The steps of an event get their moments. What of the one before is still to come is shown quickly. */
  function follow({ type, at, steps }) {
    const now = api.now(), scratch = structuredClone(table);
    lane.forEach((beat, i) => { Object.assign(beat, { lift: now, flip: now, show: now + i * 110 }); apply(scratch, beat.step); });
    let t = Math.max(clamp(at, now - 5000, now + 400), lane.length ? lane.at(-1).show + 200 : free), dealing = type === 'deal';
    for (const step of steps) {
      const quick = dealing && ['new', 'extra', 'patch'].includes(step.as), { ms, risk } = step.k === 'card' && !quick ? breath(scratch, step.seat) : { ms: 0, risk: 0 };
      lane.push({ step, quick, ms, risk, lift: t, flip: t + ms - FLIP_MS, show: t + ms });
      apply(scratch, step);
      if (step.k === 'give') dealing = false;
      t += ms + (quick ? DEAL_MS : step.as === 'new' && scratch.hands[step.seat].cards.length >= SEVEN ? JOY_MS : HOLD_MS[step.as ?? step.k] ?? 0);
    }
    tick();
  }

  function tick() {
    clearTimeout(alarm);
    const now = api.now();
    while (lane.length && lane[0].show <= now + 3) {
      const beat = lane.shift();
      free = Math.max(beat.show, now - 200) + 200;
      show(beat, now - beat.show > LATE_MS);
      if (!lane.length) settle(beat.step);
    }
    if (!lane.length) return;
    const [beat] = lane, { step, quick } = beat, turns = step.k === 'card' && !quick;
    if (turns && beat.lift <= now + 3) raise(step.seat, beat);
    if (turns && beat.flip <= now + 3) turnTop('front', step.card);
    const due = [beat.lift, beat.flip, beat.show].filter((t) => t > now + 3);
    alarm = setTimeout(tick, Math.max(4, Math.min(...due) - now));
  }

  /** The next card leaves the pile, face down. */
  function raise(seat, { ms, risk }) {
    if (top.dataset.look !== 'none') return;
    turnTop('back');
    top.style.setProperty('--risk', risk);
    lit = seat;
    held = risk > .22 ? seat : null;
    if (held !== null) api.sound(`creak${ms > 680 ? 3 : ms > 520 ? 2 : 1}`);
    paintSeat(seat);
    paintSign();
  }

  function show({ step, quick }, late) {
    const { k, seat, card, as } = step;
    held = null;
    open = as === 'special' ? { seat, card } : null;
    if (k === 'give' || k === 'drop' || k === 'leave') table.ask = null;
    if (seat !== undefined && k !== 'leave' && k !== 'back' && k !== 'win') lit = seat;
    if (k === 'round' || k === 'end') lit = null;
    apply(table, step);
    tell(step);
    paint();
    if (late) turnTop(as === 'special' ? 'front' : 'none', as === 'special' ? card : null); else effect(step, quick);
  }

  function tell(step) {
    const words = step.k === 'shuffle' ? '' : news(step, { name, me, sum: step.seat === undefined ? 0 : points(table.hands[step.seat]), round: table.round });
    if (words) said.textContent = words;
  }

  /** Everything has been shown. The sign and the buttons are for whoever is next at once. The light and the pile stay with the last card for a moment. */
  function settle(step) {
    const changed = actor(table) !== actor(state), hold = HOLD_MS[step?.as ?? step?.k] ?? 0;
    live = true;
    since = performance.now();
    table = structuredClone(state);
    open = null;
    paint();
    if (changed && actor(table) !== null && !calm.matches) sign.animate([{ scale: 1 }, { scale: 1.07 }, { scale: 1 }], { duration: 420, easing: 'ease-out' });
    mark();
    const pass = () => {
      lit = actor(table);
      turnTop(table.ask ? 'front' : 'none', table.ask?.card ?? null);
      paint();
      if (table.phase === 'over') finish(false);
    };
    if (hold) after(hold, pass); else pass();
  }

  /** The frame of the page wants to know whose turn it is. */
  function mark() {
    for (let seat = 0; seat < count; seat++) {
      const on = actor(table) === seat;
      root.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark: on ? 'turn' : null, label: on ? (seat === me ? 'your turn' : 'their turn') : '' } }));
    }
  }

  /** Everything at once, without a show. */
  function snap() {
    rush();
    lane = [];
    clearTimeout(alarm);
    fx.replaceChildren();
    for (const node of wrap.querySelectorAll('.is-coming')) node.classList.remove('is-coming');
    table = structuredClone(state);
    held = null;
    turnTop('none');
    said.textContent = '';
    for (const step of table.last.steps) tell(step);
    settle();
  }

  // ---------------------------------------------------------------- what can be seen and heard of a step

  function effect({ k, seat, by, card, as, seven }, quick) {
    const s = seats[seat], from = pile.firstChild.getBoundingClientRect();
    if (k === 'card') {
      const level = Math.min(SEVEN, table.hands[seat].cards.length), into = as === 'new' ? s.slots[level - 1] : as === 'double' ? s.slots.find((slot) => slot.classList.contains('is-double')) : s.extras.querySelector(`[data-card="${card}"]:last-child`) ?? s.extras.lastElementChild;
      if (quick) { api.sound('card'); return fly(cardSVG(card), from, into, 230); }
      turnTop('front', card);
      if (as === 'double') { api.sound('bust'); return bang(s, into, card); }
      if (as === 'saved') { api.sound('patched'); pop(s.air, 1.1); return after(620, () => drop(card)); }
      if (as === 'special') return api.sound('card');
      api.sound(as === 'new' ? (level === SEVEN ? 'liftoff' : `puff${level}`) : as === 'patch' ? 'patched' : 'coin');
      if (as === 'new' && level === SEVEN) party(s);
      into?.classList.add('is-coming');
      after(LOOK_MS, () => { turnTop('none'); fly(cardSVG(card), from, into, FLY_MS); });
    } else if (k === 'give') {
      const shown = top.dataset.look === 'front', start = shown || by === undefined ? from : seats[by].extras.getBoundingClientRect(), html = cardSVG(card);
      turnTop('none');
      fly(html, start, s.air, FLY_MS, () => { api.sound(card === KNOT ? 'knot' : card === PUMP ? 'pump' : 'patched'); pop(s.air, card === KNOT ? .9 : 1.12); });
    } else if (k === 'drop') drop(card);
    else if (k === 'stay') { api.sound('knot'); pop(s.air, .92); } else if (k === 'end') {
      if (seven === null) api.sound('card');
      for (const other of seats) pop(other.total, 1.2);
    }
  }

  const gone = (node, frames, options) => { const a = node.animate(frames, { fill: 'both', ...options }); a.onfinish = a.oncancel = () => node.remove(); };
  const place = ({ left, top, width, height }, extra) => { const b = fx.getBoundingClientRect(); return { left: `${left - b.left}px`, top: `${top - b.top}px`, width: `${width}px`, height: `${height}px`, ...extra }; };
  const pop = (node, to) => calm.matches || node.animate([{ transform: 'scale(1)' }, { transform: `scale(${to})` }, { transform: 'scale(1)' }], { duration: 360, easing: 'ease-out' });

  /** A card flies to where it belongs, and only there it can be seen from then on. */
  function fly(html, from, node, ms, then) {
    const to = node?.getBoundingClientRect();
    let ghost = null;
    const land = () => { node?.classList.remove('is-coming'); ghost?.remove(); then?.(); };
    if (calm.matches || !to?.width || !from.width) return land();
    if (!then) node.classList.add('is-coming');
    const scale = Math.min(to.width / from.width, to.height / from.height), dx = to.left + to.width / 2 - from.left - from.width / 2, dy = to.top + to.height / 2 - from.top - from.height / 2;
    ghost = el('i', { class: 'sb-ghost', html, style: place(from) });
    fx.append(ghost);
    ghost.animate([{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(${scale})` }], { duration: ms, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'both' });
    after(ms, land);
  }

  /** A card that nobody needs any more falls off the table. */
  function drop(card) {
    const from = pile.firstChild.getBoundingClientRect();
    turnTop('none');
    if (calm.matches || !from.width) return;
    const ghost = el('i', { class: 'sb-ghost', html: cardSVG(card), style: place(from) });
    fx.append(ghost);
    gone(ghost, [{ transform: 'none', opacity: 1 }, { transform: 'translate(12%, 60%) rotate(14deg)', opacity: 0 }], { duration: 360, easing: 'ease-in' });
  }

  function bang(s, slot, card) {
    const r = s.air.getBoundingClientRect(), size = Math.min(r.width, r.height) * 1.5, x = r.left + r.width / 2, y = r.top + r.height * .5;
    const star = el('i', { class: 'sb-ghost', html: bangSVG(), style: place({ left: x - size / 2, top: y - size / 2, width: size, height: size }) });
    fx.append(star);
    gone(star, calm.matches ? [{ opacity: 1 }, { opacity: 1, offset: .6 }, { opacity: 0 }]
      : [{ transform: 'scale(.35) rotate(-8deg)', opacity: 1 }, { transform: 'scale(1) rotate(0)', opacity: 1, offset: .32 }, { transform: 'scale(1.06) rotate(3deg)', opacity: 1, offset: .62 }, { transform: 'scale(1.16) rotate(5deg)', opacity: 0 }], { duration: 560, easing: 'ease-out' });
    slot?.classList.add('is-coming');
    after(LOOK_MS + 160, () => { turnTop('none'); fly(cardSVG(card), pile.firstChild.getBoundingClientRect(), slot, FLY_MS); });
    if (calm.matches) return;
    for (let i = 0; i < 10; i++) {
      const w = size * (.1 + (i % 3) * .035), a = (i / 10) * Math.PI * 2 + Math.random() * .5, far = size * (.5 + Math.random() * .4);
      const shred = el('i', { class: 'sb-ghost', html: shredSVG(i % SHREDS.length), style: place({ left: x - w / 2, top: y - w / 2, width: w, height: w * .88 }, { '--by': s.node.style.getPropertyValue('--by') }) });
      fx.append(shred);
      gone(shred, [{ transform: 'none', opacity: 1 }, { transform: `translate(${Math.cos(a) * far}px, ${Math.sin(a) * far * .8}px) rotate(${(Math.random() - .5) * 500}deg)`, opacity: 1, offset: .45 },
        { transform: `translate(${Math.cos(a) * far * 1.2}px, ${Math.sin(a) * far * .8 + size * .7}px) rotate(${(Math.random() - .5) * 900}deg)`, opacity: 0 }], { duration: 760 + Math.random() * 240, easing: 'cubic-bezier(.15,.6,.5,1)' });
    }
    const shake = s === seats[me] ? 5 : 2.5;
    wrap.firstChild.animate([0, -1, .8, -.5, .3, 0].map((k) => ({ transform: `translate(${k * shake}px, ${k * shake * -.6}px)` })), { duration: 300 });
  }

  /** Seven: the balloon wants to leave, and the paper flies. */
  function party(s) {
    const r = s.air.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, far = Math.max(r.width, r.height);
    if (calm.matches) return;
    s.air.animate([{ transform: 'none' }, { transform: 'translateY(-16%) rotate(-5deg)', offset: .3 }, { transform: 'translateY(-10%) rotate(5deg)', offset: .6 }, { transform: 'none' }], { duration: 1200, easing: 'ease-in-out' });
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2, d = far * (.55 + Math.random() * .6), w = 5 + Math.random() * 6;
      const bit = el('i', { class: `sb-ghost sb-bit is-${i % 4}`, style: place({ left: x, top: y, width: w, height: w * .55 }) });
      fx.append(bit);
      gone(bit, [{ transform: 'none', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px) rotate(${Math.random() * 400}deg)`, opacity: 1, offset: .5 },
        { transform: `translate(${Math.cos(a) * d * 1.1}px, ${Math.sin(a) * d + far * .8}px) rotate(${Math.random() * 900}deg)`, opacity: 0 }], { duration: 1100 + Math.random() * 500, easing: 'cubic-bezier(.1,.7,.4,1)' });
    }
  }

  // ---------------------------------------------------------------- my moves

  /** Whoever cannot wait turns the card at once, on their own screen. */
  function hurry() {
    if (!lane.length) return;
    const now = api.now();
    lane.forEach((beat, i) => Object.assign(beat, { lift: now, flip: now, show: now + i * 110 }));
    tick();
  }

  function act(action) {
    const { type, to } = action, { phase, turn, ask } = state;
    if (lane.length) hurry();
    else if (live && performance.now() - since >= GUARD_MS && (type === 'next' ? phase === 'pause' : type === 'give' ? ask?.seat === me && ask.to.includes(to) : phase === 'play' && !ask && turn === me && (type === 'card' || canStay(state, me)))) {
      const { n } = state.last;
      live = false;
      rush();
      paintActs();
      if (type === 'card') raise(me, breath(table, me));
      setTimeout(() => { if (state?.last.n === n && !live && !lane.length) { live = true; turnTop(state.ask ? 'front' : 'none', state.ask?.card ?? null); held = null; paint(); } }, GIVE_UP_MS);
      return api.dispatch({ ...action, n });
    }
    api.sound(); // nothing to hear either
  }

  acts.addEventListener('keydown', (e) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], all = [...acts.querySelectorAll('button')].filter((b) => b.getClientRects().length), i = all.indexOf(document.activeElement);
    if (!by || i < 0) return;
    all[(i + by + all.length) % all.length].focus({ preventScroll: true });
    e.preventDefault();
  });
  const onKey = (e) => { if (e.key === 'Escape' && tips.isOpen) tips.close(); };
  document.addEventListener('keydown', onKey);

  // ---------------------------------------------------------------- the end

  function finish(initial) {
    if (ended) return;
    ended = true;
    const { score, winner } = table, mine = winner === me, order = score.map((n, seat) => seat).sort((a, b) => score[b] - score[a]), place = ['first', 'second', 'third', 'last'];
    const second = order.find((seat) => seat !== winner), at = 1 + score.filter((n, seat) => seat !== me && n > score[me]).length;
    const reveal = () => {
      api.result({
        tone: mine ? 'win' : 'lose', title: mine ? `You win with ${score[me]}` : `${name(winner)} wins with ${score[winner]}`,
        subtitle: mine ? (count > 2 ? `${name(second)} is second with ${score[second]}.` : `${name(second)} has ${score[second]}.`) : count > 2 ? `You are ${at === count ? 'last' : place[at - 1]} with ${score[me]}.` : `You have ${score[me]}.`,
      });
      if (!initial) api.sound(mine ? 'win' : 'lose');
    };
    if (initial) reveal(); else setTimeout(() => { if (wrap.isConnected) reveal(); }, 700);
  }

  const offPlayers = api.onPlayers?.(() => { if (table) { for (const s of seats) s.given.dataset.key = ''; paint(); } });

  return {
    update(raw, info) {
      const known = state?.last.n;
      state = vetted(raw, count);
      if (state.last.n === known) { // the same as before: whatever is on its way goes on, and a press counts as it did
        const from = live ? since : Infinity;
        if (info?.initial && !lane.length) { settle(); since = Math.min(since, from); }
        return;
      }
      if (info?.initial || known === undefined || state.last.n !== known + 1) {
        if (state.last.n > 0 || known !== undefined) return snap();
        // The game begins: the cards are dealt
        table = structuredClone(state);
        Object.assign(table, { left: COPIES.slice(), phase: 'play', turn: null, ask: null, won: null, score: table.score.map(() => 0), hands: table.hands.map(() => ({ cards: [], extras: [], patch: false, saved: 0, kept: [], got: [], double: null, out: null })) });
        paint();
        return follow({ ...state.last, type: 'deal', at: api.now() + 200 });
      }
      rush();
      live = false;
      follow(state.last);
    },
    destroy() {
      offPlayers?.();
      document.removeEventListener('keydown', onKey);
      clearTimeout(alarm);
      for (const job of soon) clearTimeout(job.timer);
      soon.clear();
      tips.stop();
      wrap.remove();
    },
  };
}
