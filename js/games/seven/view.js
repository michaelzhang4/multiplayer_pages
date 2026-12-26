// Seven or Bust on the screen: a pile, the card that has just been turned up, and one row of cards for everybody. The host says what is, and the steps of its
// last event say how it came about: `table` is what is shown, and it follows them one by one, with the same function the rules use. A card is turned up at a
// moment by the host's clock, so everybody sees it at once. The big moments are large words at the row of whoever it happens to, and nobody waits for them.
import { clamp, el } from '../../core/dom.js';
import { flagSVG } from '../../core/flags.js';
import { BONUS, COPIES, FLIP_THREE, FREEZE, SECOND_CHANCE, SEVEN, apply, canStay, points } from './logic.js';
import { TONE, backSVG, cardSVG, extraText, signSVG } from './art.js';
import { SEVENTH, SHOUT, about, breakable, cardName, formula, news, question, standing } from './words.js';
import { HOLD_MS } from './pace.js';
import { createTips } from './tip.js';
import { vetted } from './vet.js';

const FLIP_MS = 120;                  // so long before it can be read a card begins to turn
const LOOK_MS = 240, FLY_MS = 300;    // then it lies open on the pile for a moment, and flies to whoever has it
const GUARD_MS = 260;                 // a click this soon after a card was meant for the moment before it: so long my buttons wait
const LATE_MS = 900;                  // what is longer ago than this is only shown, without any fuss
const GIVE_UP_MS = 2500;              // no answer: my buttons work again
const DEAL_MS = 250, JOY_MS = 1300;
/** A large word stands so long in a row, see style.css. Bust and seven begin really large over the middle, and then land there. */
const WORD_MS = { bust: 1000, seven: 1000, freeze: 1200, three: 1300, chance: 1300 }, LOUD_MS = { bust: 560, seven: 800 }, LAND_MS = 260, COUNT_MS = 36;

export function mount(root, api) {
  const me = api.seat, count = clamp(api.players.length, 2, 4), others = Array.from({ length: count - 1 }, (_, i) => (me + 1 + i) % count); // in the order of their turns
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const name = (seat) => api.players[seat]?.name || `Player ${seat + 1}`, who = (seat) => (seat === me ? 'You' : name(seat));

  let state = null, table = null;       // what the host says, and what is on the screen
  let lane = [], free = 0, alarm = 0;   // what has still to be shown, from when on the next thing may be, and the timer for it
  let live = false;                     // everything is shown, and nothing of mine is on its way
  let ready = false, ripe = 0;          // and that was long enough ago for a click to be meant: my buttons say so, and count from then on. The timer for it
  let lit = null;                       // whose row is in the light
  let open = null;                      // the special card that has just been turned up: { seat, card }
  let ended = false, mode = '';
  const soon = new Set();               // small things that follow in a moment. If something new happens, all of them happen at once
  const after = (ms, fn) => { const job = { fn, timer: setTimeout(() => { soon.delete(job); fn(); }, ms) }; soon.add(job); };
  const rush = () => { for (const job of soon) { clearTimeout(job.timer); soon.delete(job); job.fn(); } };

  // ---------------------------------------------------------------- what is on the screen

  const seats = Array.from({ length: count }, (_, seat) => {
    const flag = count > 2 ? el('i', { class: 'sb-flag', 'aria-hidden': 'true' }) : null, label = el('span', { class: 'sb-name' });
    const total = el('b', { class: 'sb-total', 'data-testid': `score-${seat}` }), goal = el('small'), bar = el('i');
    const slots = Array.from({ length: SEVEN }, () => el('span', { class: 'sb-slot' })), extras = el('div', { class: 'sb-extras' });
    const sum = el('b', { class: 'sb-sum', 'data-testid': `sum-${seat}` }), how = el('small', { class: 'sb-how' }), round = el('div', { class: 'sb-round' }, how, sum);
    const word = el('div', { class: 'sb-word', 'aria-hidden': 'true', 'data-testid': `word-${seat}` });
    const node = el('section', { class: `sb-seat${seat === me ? ' is-me' : count > 2 ? ' is-small' : ''}`, 'data-testid': `seat-${seat}`, style: { '--by': `var(--p${seat})` } },
      el('header', { class: 'sb-head' }, el('span', { class: 'sb-who' }, flag, label), el('span', { class: 'sb-points' }, total, goal), el('span', { class: 'sb-bar', 'aria-hidden': 'true' }, bar)),
      el('div', { class: 'sb-cards' }, slots), extras, round, word);
    node.addEventListener('click', (ev) => { if (mode === 'give' && table.ask?.to.includes(seat)) { ev.preventDefault(); act({ type: 'give', to: seat }); } }); // and no text opens
    const given = el('button', { type: 'button', class: 'sb-btn sb-btn--name', 'data-testid': `give-${seat}`, style: { '--by': `var(--p${seat})` }, onclick: () => act({ type: 'give', to: seat }) });
    return { node, flag, label, total, goal, bar, slots, extras, round, sum, how, word, given, saying: 0, short: 0 }; // short: points of the bonus that are still to be counted
  });
  const top = el('span', { class: 'sb-top', 'data-look': 'none' }, el('i', { class: 'sb-top__back', html: backSVG() }), el('i', { class: 'sb-top__front' }));
  const pile = el('button', { type: 'button', class: 'sb-pile', 'data-testid': 'pile' }, el('span', { class: 'sb-stack', html: backSVG() }), top), left = el('b', { 'data-testid': 'left' });
  const sign = el('p', { class: 'sb-sign', 'data-testid': 'sign' }), said = el('p', { class: 'sb-news', role: 'status', 'data-testid': 'news' }), many = el('p', { class: 'sb-count' }, left, ' cards in the pile');
  const button = (testid, cls, onclick, ...content) => el('button', { type: 'button', class: `sb-btn ${cls}`, 'data-testid': testid, onclick }, content);
  const worth = el('b'), more = button('more', 'sb-btn--more', () => act({ type: 'card' }), 'One more'), stay = button('stay', 'sb-btn--stay', () => act({ type: 'stay' }), 'Stay', worth);
  const next = button('next', 'sb-btn--more', () => act({ type: 'next' }), 'Next round');
  const names = el('div', { class: 'sb-names', role: 'group' }, [me, ...others].map((seat) => seats[seat].given));
  const acts = el('div', { class: 'sb-acts', 'data-testid': 'acts' }, more, stay, names, next), dock = el('div', { class: 'sb-dock', 'data-result-dock': '' }), fx = el('div', { class: 'sb-fx', 'aria-hidden': 'true' });
  const mid = el('div', { class: 'sb-mid' }, pile, el('div', { class: 'sb-text' }, sign, said, many));
  const wrap = el('div', { class: 'g-seven sb', 'data-n': count, style: Object.fromEntries(Object.entries(TONE).map(([kind, tone]) => [`--${kind}`, tone])) },
    el('div', { class: 'sb-layout' }, el('div', { class: 'sb-others' }, others.map((seat) => seats[seat].node)), mid, seats[me].node, acts, dock), fx);
  const tips = createTips(wrap, 'sb-tip');
  wrap.append(tips.node);
  root.append(wrap);

  // ---------------------------------------------------------------- the full texts

  const paper = (...texts) => texts.filter(Boolean).map(({ title, text }) => el('p', {}, el('b', {}, title), text));
  for (const [seat, s] of seats.entries()) {
    const hand = () => table.hands[seat];
    s.slots.forEach((slot, i) => tips.set(slot, () => { const card = hand().cards[i]; return card !== undefined ? paper(about(card, table.left[card])) : i === SEVEN - 1 && seat === me ? paper(SEVENTH) : null; }));
    tips.set(s.extras, () => paper(...extrasOf(hand()).map((card) => about(card, 0))));
    tips.set(s.round, () => paper({ title: `This round: ${points(hand())}`, text: formula(hand()) }));
  }
  const lying = () => (table.ask ? paper(about(table.ask.card, 0)) : null);
  tips.set(sign, lying);
  tips.set(pile, () => lying() ?? whatIsLeft());
  tips.set(many, () => whatIsLeft());

  /** How many of each card are still in the pile. What lies in front of me has a ring. */
  function whatIsLeft() {
    const mine = table.hands[me].cards, there = (card) => `${table.left[card]} of ${COPIES[card]}`;
    return [
      el('p', { class: 'sb-left__title' }, el('b', {}, `${sumOf(table.left)} cards in the pile`)),
      el('div', { class: 'sb-left' }, COPIES.slice(0, 13).map((all, card) => el('span', { class: `sb-left__col${mine.includes(card) ? ' is-mine' : ''}`, 'data-testid': `left-${card}`, 'aria-label': `${cardName(card)}: ${there(card)}` },
        el('i', { class: 'sb-left__dots', html: Array.from({ length: all }, (_, k) => `<i${k < table.left[card] ? '' : ' class="is-gone"'}></i>`).join('') }), el('i', { class: 'sb-left__card', html: cardSVG(card) }), el('b', {}, table.left[card])))),
      el('div', { class: 'sb-left__rest' }, COPIES.slice(13).map((_, k) => el('span', { class: table.left[k + 13] ? '' : 'is-gone', 'data-testid': `left-${k + 13}`, 'aria-label': `${cardName(k + 13)}: ${there(k + 13)}` },
        el('i', { html: chip(k + 13) }), el('b', {}, table.left[k + 13])))),
    ];
  }

  // ---------------------------------------------------------------- drawing what is

  const sumOf = (list) => list.reduce((a, b) => a + b, 0);
  /** What lies beside the numbers is small, and says the same as the card: +4, ×2, or the sign of a special one. */
  const chip = (card) => `<i class="sb-extra${card >= FREEZE ? ' is-sign' : ''}" data-card="${card}">${card >= FREEZE ? signSVG(card) : extraText(card)}</i>`;
  const extrasOf = ({ extras, chance, kept }) => [...extras, ...(chance ? [SECOND_CHANCE] : []), ...kept];
  /** Markup is only made again if it is another one: what is on its way or under a finger stays. */
  const put = (node, key, html) => { if (node.dataset.key === key) return false; node.dataset.key = key; node.innerHTML = html(); return true; };
  const pen = document.createElement('canvas').getContext('2d');
  pen.font = `800 100px ${getComputedStyle(wrap).getPropertyValue('--font-display') || 'sans-serif'}`;
  /** A text that is as large as it can be: style.css has to know how wide it is, and its longest word. */
  function fit(node, text) {
    const em = (part) => pen.measureText(part).width / 100, line = em(text);
    if (put(node, `${text} ${line}`, () => '')) node.append(el('span', { class: 'sb-fit' }, el('span', { style: { '--word': Math.max(...text.split(' ').map(em)), '--line': line } }, text)));
  }

  function paintSeat(seat) {
    const s = seats[seat], hand = table.hands[seat], { cards, out, double } = hand, over = table.phase !== 'play', sum = points(hand), row = double === null ? cards : [...cards, double];
    s.label.textContent = who(seat);
    if (s.flag) { const { flag, color } = api.players[seat] ?? {}; put(s.flag, `${flag}${color}`, () => flagSVG(flag, color)); } // the bar of the page shows only the flags on a phone
    s.total.textContent = table.score[seat];
    s.goal.textContent = ` of ${table.goal}`;
    s.bar.style.width = `${clamp(table.score[seat] / table.goal, 0, 1) * 100}%`;
    s.node.dataset.out = out ?? '';
    s.sum.textContent = out === 'bust' ? 'Bust' : `${over ? '+' : ''}${sum - s.short}`;
    s.how.textContent = standing(out);
    s.slots.forEach((slot, i) => {
      const card = row[i] ?? null;
      put(slot, String(card), () => (card === null ? (i === SEVEN - 1 ? `<b>+${BONUS}</b>` : '') : cardSVG(card)));
      slot.classList.toggle('is-empty', card === null);
      slot.classList.toggle('is-double', card !== null && card === double); // both of them
      slot.setAttribute('data-card', card ?? '');
    });
    const extras = extrasOf(hand), lies = table.ask?.seat === seat ? table.ask.card : open?.seat === seat ? open.card : null; // what lies open on the pile is not here as well
    if (lies !== null && extras.lastIndexOf(lies) >= 0) extras.splice(lies === SECOND_CHANCE ? extras.lastIndexOf(lies) : extras.indexOf(lies), 1);
    put(s.extras, extras.join(), () => extras.map(chip).join(''));
    s.node.style.setProperty('--chips', extras.length);
    s.node.setAttribute('aria-label', `${who(seat)}: ${table.score[seat]} points. ${standing(out)}: ${sum}. ${[...cards, ...extras].map(cardName).join(', ')}`);
    s.node.classList.toggle('is-lit', lit === seat);
    s.node.classList.toggle('is-target', mode === 'give' && !!table.ask?.to.includes(seat));
  }

  function paintPile() {
    const n = sumOf(table.left);
    left.textContent = n;
    pile.setAttribute('aria-label', `Pile: ${n} cards. What is in it`);
    pile.style.setProperty('--deep', clamp(Math.ceil(n / 24), 0, 4));
    many.lastChild.textContent = n === 1 ? ' card in the pile' : ' cards in the pile';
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
    fit(sign, table.phase === 'over' ? '' : table.phase === 'pause' ? 'Round over' : seat === null ? `Round ${table.round}` : seat !== me ? `${name(seat)}’s turn` : table.ask ? question(table.ask.card) : 'Your turn');
    wrap.classList.toggle('is-asked', seat === me && !!table.ask);
    sign.style.setProperty('--by', seat === null ? 'var(--text)' : `var(--p${seat})`);
    wrap.dataset.turn = dark ? 'dark' : seat === null ? 'none' : seat === me ? 'me' : 'other';
    wrap.dataset.lit = lit === null ? 'none' : lit === me ? 'me' : 'other';
    wrap.dataset.phase = table.phase;
  }

  /** What a button says is what it does: it is only there to be pressed when a press counts. */
  function paintActs() {
    const was = mode, focus = acts.contains(document.activeElement), mine = live && ready && actor(table) === me;
    mode = table.phase === 'over' ? 'over' : table.phase === 'pause' ? 'pause' : table.ask?.seat === me ? 'give' : 'turn';
    acts.dataset.mode = mode;
    more.hidden = stay.hidden = mode !== 'turn';
    next.hidden = mode !== 'pause';
    names.hidden = mode !== 'give';
    acts.hidden = mode === 'over';
    more.setAttribute('aria-disabled', !(mine && mode === 'turn'));
    stay.setAttribute('aria-disabled', !(mine && mode === 'turn' && canStay(table, me)));
    next.setAttribute('aria-disabled', !(live && mode === 'pause')); // nobody has to be kept from this one
    worth.textContent = table.hands[me].out === 'bust' || !canStay(table, me) ? '' : ` +${points(table.hands[me])}`;
    if (mode === 'give') names.setAttribute('aria-label', question(table.ask.card));
    seats.forEach((s, seat) => {
      s.given.hidden = !(mode === 'give' && table.ask.to.includes(seat));
      fit(s.given, breakable(who(seat)));
      s.given.setAttribute('aria-disabled', s.given.hidden || !mine);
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

  /** How long a card lies face down before it is turned: longer if it may be a double. Anybody could work that out, so it gives nothing away. */
  function breath({ hands, left }, seat) {
    const { cards, chance } = hands[seat], doubles = sumOf(cards.map((card) => left[card])) / (sumOf(left) || 1) / (chance ? 2 : 1);
    return doubles ? Math.round(clamp(260 + 340 * (cards.length === SEVEN - 1 ? 1 : doubles / .45), 260, 600)) : FLIP_MS + 10;
  }

  /** The steps of an event get their moments. What of the one before is still to come is shown quickly. */
  function follow({ type, at, steps }) {
    const now = api.now(), scratch = structuredClone(table);
    lane.forEach((beat, i) => { Object.assign(beat, { lift: now, flip: now, show: now + i * 110 }); apply(scratch, beat.step); });
    let t = Math.max(clamp(at, now - 5000, now + 400), lane.length ? lane.at(-1).show + 200 : free), dealing = type === 'deal';
    for (const step of steps) {
      const quick = dealing && ['new', 'extra', 'chance'].includes(step.as), ms = step.k === 'card' && !quick ? breath(scratch, step.seat) : 0;
      lane.push({ step, quick, lift: t, flip: t + ms - FLIP_MS, show: t + ms });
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
    if (turns && beat.lift <= now + 3) raise(step.seat);
    if (turns && beat.flip <= now + 3) reveal(step.card);
    const due = [beat.lift, beat.flip, beat.show].filter((t) => t > now + 3);
    alarm = setTimeout(tick, Math.max(4, Math.min(...due) - now));
  }

  /** The next card leaves the pile, face down. */
  function raise(seat) {
    if (top.dataset.look !== 'none') return;
    turnTop('back');
    lit = seat;
    paintSeat(seat);
    paintSign();
  }
  /** And is turned over. */
  function reveal(card) {
    if (top.dataset.look !== 'front') api.sound('card');
    turnTop('front', card);
  }

  function show({ step, quick }, late) {
    const { k, seat, card, as } = step;
    open = as === 'special' ? { seat, card } : null;
    if (k === 'give' || k === 'drop' || k === 'leave') table.ask = null;
    if (seat !== undefined && k !== 'leave' && k !== 'back' && k !== 'win') lit = seat;
    if (k === 'round' || k === 'end') lit = null;
    if (k === 'round') hush();
    apply(table, step);
    tell(step);
    paint();
    if (late) turnTop(as === 'special' ? 'front' : 'none', as === 'special' ? card : null); else effect(step, quick);
  }

  function tell(step) {
    const words = step.k === 'shuffle' ? '' : news(step, { name, me, sum: step.seat === undefined ? 0 : points(table.hands[step.seat]) });
    if (words || step.k === 'round') said.textContent = words; // that a round is over or begins stands on the sign. What has ended it is still there, and goes with it
  }

  /** Everything has been shown. The sign and the buttons are for whoever is next at once. The light and the pile stay with the last card for a moment.
      `same`: all of that was so before, and a press counts as it did. */
  function settle(step, same = false) {
    const changed = actor(table) !== actor(state), hold = HOLD_MS[step?.as ?? step?.k] ?? 0;
    live = true;
    if (!same) { ready = false; clearTimeout(ripe); ripe = setTimeout(() => { ready = true; paintActs(); }, GUARD_MS); }
    table = structuredClone(state);
    open = null;
    paint();
    if (changed && actor(table) !== null && !calm.matches) sign.querySelector('.sb-fit > span').animate([{ scale: 1 }, { scale: 1.07 }, { scale: 1 }], { duration: 420, easing: 'ease-out' });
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
    hush();
    table = structuredClone(state);
    turnTop('none');
    said.textContent = '';
    for (const step of table.last.steps) tell(step);
    settle();
  }

  // ---------------------------------------------------------------- what can be seen and heard of a step

  function effect({ k, seat, by, card, as }, quick) {
    const s = seats[seat], from = pile.firstChild.getBoundingClientRect(), chipOf = (hand) => [...hand.extras.querySelectorAll(`[data-card="${card}"]`)].at(-1);
    if (k === 'card') {
      const { cards } = table.hands[seat], into = as === 'new' ? s.slots[cards.length - 1] : as === 'double' ? s.slots[cards.length] : chipOf(s);
      if (quick) { api.sound('card'); return fly(card, from, into, 230); }
      reveal(card);
      if (as === 'special') return; // it stays there until somebody has it
      if (as === 'saved') { api.sound('special'); say(seat, 'chance'); pop(s.slots[cards.indexOf(card)], 1.2); return after(620, () => drop(card)); }
      if (as === 'double') { s.node.classList.add('is-saying'); pop(s.slots[cards.indexOf(card)], 1.2); after(LOOK_MS, () => shout(seat, 'bust')); }
      if (as === 'new' && cards.length === SEVEN) { s.short = BONUS; paintSeat(seat); after(LOOK_MS, () => shout(seat, 'seven')); }
      if (as === 'extra' || as === 'chance') api.sound('coin');
      into?.classList.add('is-coming');
      after(LOOK_MS, () => { turnTop('none'); fly(card, from, into, FLY_MS); });
    } else if (k === 'give') {
      const shown = top.dataset.look === 'front', start = shown || by === undefined ? from : seats[by].extras.getBoundingClientRect(), keeps = card === SECOND_CHANCE;
      turnTop('none');
      fly(card, start, keeps ? chipOf(s) : s.word, FLY_MS, keeps ? null : () => { api.sound('special'); say(seat, card === FREEZE ? 'freeze' : 'three'); });
      if (keeps) api.sound('coin');
    } else if (k === 'drop') drop(card);
    else if (k === 'stay') { api.sound('coin'); pop(s.sum, 1.18); } else if (k === 'end') for (const other of seats) pop(other.total, 1.2);
  }

  // ---------------------------------------------------------------- the large words

  /** Letter by letter, so that each of them can do what the word says. */
  function lettersOf(kind) {
    let i = 0;
    return el('span', { class: 'sb-big__word' }, SHOUT[kind].split(' ').map((part, k) => [k ? ' ' : '', el('span', {}, [...part].map((c) => el('i', { style: { '--i': i++ } }, c)))]));
  }
  /** A large word in the row of whoever it happens to. It goes away by itself, also when the game has long gone on. */
  function say(seat, kind) {
    const s = seats[seat], word = lettersOf(kind);
    clearTimeout(s.saying);
    s.word.replaceChildren(el('b', { class: `sb-big is-${kind}` }, word, kind === 'seven' && el('em', {}, `+${BONUS}`)));
    s.node.classList.add('is-saying');
    s.saying = setTimeout(() => { hush(s); if (kind === 'seven') count15(seat); }, WORD_MS[kind]);
    return word;
  }
  /** The two moments of this game begin really large over the middle, and land in the row. Whatever happens next, they are there at once. */
  function shout(seat, kind) {
    const word = lettersOf(kind), ghost = el('div', { class: 'sb-loud' }, el('b', { class: `sb-big is-${kind}` }, word)), here = mid.getBoundingClientRect();
    ghost.style.top = `${here.top + here.height / 2 - fx.getBoundingClientRect().top}px`;
    fx.append(ghost);
    api.sound(kind);
    wrap.classList.add('is-loud');
    after(LOUD_MS[kind], () => {
      const from = word.getBoundingClientRect(), to = say(seat, kind).getBoundingClientRect(), { word: row } = seats[seat], land = () => { ghost.remove(); say(seat, kind); };
      wrap.classList.remove('is-loud');
      if (calm.matches || !to.width || !from.width) return land();
      row.replaceChildren();
      ghost.animate([{ transform: 'none' }, { transform: `translate(${to.left + to.width / 2 - from.left - from.width / 2}px, ${to.top + to.height / 2 - from.top - from.height / 2}px) scale(${to.width / from.width})` }], { duration: LAND_MS, easing: 'cubic-bezier(.6,0,.4,1)', fill: 'both' });
      after(LAND_MS, land);
    });
  }
  /** The points of the bonus are counted up, one by one. */
  function count15(seat) {
    const s = seats[seat];
    if (calm.matches) s.short = 0; else if (s.short) { s.short--; s.saying = setTimeout(() => count15(seat), COUNT_MS); }
    paintSeat(seat);
  }
  function hush(only) {
    for (const s of only ? [only] : seats) { clearTimeout(s.saying); s.word.replaceChildren(); s.node.classList.remove('is-saying'); if (!only) s.short = 0; }
    if (!only) wrap.classList.remove('is-loud');
  }

  // ---------------------------------------------------------------- what moves

  const gone = (node, frames, options) => { const a = node.animate(frames, { fill: 'both', ...options }); a.onfinish = a.oncancel = () => node.remove(); };
  const place = ({ left, top, width, height }) => { const b = fx.getBoundingClientRect(); return { left: `${left - b.left}px`, top: `${top - b.top}px`, width: `${width}px`, height: `${height}px` }; };
  const pop = (node, to) => calm.matches || node.animate([{ transform: 'scale(1)' }, { transform: `scale(${to})` }, { transform: 'scale(1)' }], { duration: 360, easing: 'ease-out' });

  /** A card flies to where it belongs, and only there it can be seen from then on. `then`: it does not stay there, but something happens. */
  function fly(card, from, node, ms, then = null) {
    const to = node?.getBoundingClientRect();
    let ghost = null;
    const land = () => { node?.classList.remove('is-coming'); ghost?.remove(); then?.(); };
    if (calm.matches || !to?.width || !from.width) return land();
    if (!then) node.classList.add('is-coming');
    const scale = Math.min(1, to.width / from.width, to.height / from.height), dx = to.left + to.width / 2 - from.left - from.width / 2, dy = to.top + to.height / 2 - from.top - from.height / 2;
    ghost = el('i', { class: 'sb-ghost', html: cardSVG(card), style: place(from) });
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
    else if (live && (type === 'next' ? phase === 'pause' : ready && (type === 'give' ? ask?.seat === me && ask.to.includes(to) : phase === 'play' && !ask && turn === me && (type === 'card' || canStay(state, me))))) {
      const { n } = state.last;
      live = false;
      rush();
      paintActs();
      if (type === 'card') raise(me);
      setTimeout(() => { if (state?.last.n === n && !live && !lane.length) { live = true; turnTop(state.ask ? 'front' : 'none', state.ask?.card ?? null); paint(); } }, GIVE_UP_MS);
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

  const offPlayers = api.onPlayers?.(() => { if (table) paint(); });

  return {
    update(raw, info) {
      const known = state?.last.n;
      state = vetted(raw, count);
      if (state.last.n === known) { // the same as before: whatever is on its way goes on
        if (info?.initial && !lane.length) settle(null, live);
        return;
      }
      if (info?.initial || known === undefined || state.last.n !== known + 1) {
        if (state.last.n > 0 || known !== undefined) return snap();
        // The game begins: the cards are dealt
        table = structuredClone(state);
        Object.assign(table, { left: COPIES.slice(), phase: 'play', turn: null, ask: null, won: null, score: table.score.map(() => 0), hands: table.hands.map(() => ({ cards: [], extras: [], chance: false, kept: [], got: [], double: null, out: null })) });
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
      clearTimeout(ripe);
      for (const job of soon) clearTimeout(job.timer);
      soon.clear();
      hush();
      tips.stop();
      wrap.remove();
    },
  };
}
