// Better Halves on screen. One table for everything: planning, the fight, the stop and the look back. Tapping an animal takes hold of my half
// of it, tapping another one exchanges the two. This file builds the page, keeps it in step with the state and takes clicks. What a fight
// looks like is in play.js, where everybody stands is in table.js.
import { arrange, el, render } from '../../core/dom.js';
import { flagSVG } from '../../core/flags.js';
import { aboutAnimal, aboutHalf, deeds, nameOf, whatWords, whenWords } from './about.js';
import { LIMIT, animal, isChick } from './fight.js';
import { BODIES, HEADS } from './halves.js';
import { FIGHTS, HEARTS, enemyOf, firstPicker, kindOf, lineOf, reduce, roundOf, seatOf, swapped } from './logic.js';
import { createPace } from './pace.js';
import { BOSSES } from './packs.js';
import { SIGNS, createBeast, createHalf, halfSVG } from './pieces.js';
import { createPlayer } from './play.js';
import { SCENE_SVG } from './scene.js';
import { RATIO, createTable } from './table.js';
import { createTips } from './tip.js';
import { vetted } from './vet.js';

const BOSS_FACE = { sharks: 'shark', oysters: 'oyster', hedgehogs: 'hedgehog' };
const PARTNER_LATE_MS = 600; // the guest calls the end of the stop only if the host has not done so by then
const DRAG = 8;
let mounts = 0;

export function mount(root, api) {
  const me = api.seat, other = api.other, id = `hv${++mounts}`;
  const pace = createPace(matchMedia('(prefers-reduced-motion: reduce)'));
  let state = null;        // the latest state, vetted
  let playing = false;     // a fight is being shown. The state may be further already
  let played = 0;          // the last part of a fight that I have seen, or that was over when I came
  const tapes = [];        // parts of fights that still have to be shown
  let held = null;         // what I have taken hold of: a place in my list, or at the stop the number of an animal
  let theirs = null;       // the same for my partner
  let ended = false, dead = false, clock = 0, late = 0, painted = '', drawn = [];

  const seats = () => [state.first, 1 - state.first]; // who owns heads, who owns bodies
  const mine = () => kindOf(state, me);
  const nameFor = (seat) => (seat === me ? 'You' : api.players?.[seat]?.name || 'Partner');
  const flag = (seat) => el('i', { class: 'hv-flag', html: flagSVG(api.players?.[seat]?.flag, api.players?.[seat]?.color) });

  // ---------------------------------------------------------------- the page

  const wrap = el('div', { class: 'g-halves hv', 'data-testid': 'halves' });
  const table = createTable({ pace, seats, onTap: tapBeast, frame: () => wrap, onAdd: (b) => tips.set(b.node, () => ({ ...aboutAnimal(b.x, { mine: b.side === 0, fighting: playing || state.phase === 'stop' }), mine: b.side === 0 })) });
  const stops = el('ol', { class: 'hv-stops' }), hearts = el('span', { class: 'hv-hearts', role: 'img', 'data-testid': 'hearts' });
  const spare = el('div', { class: 'hv-spare', 'data-testid': 'spare' }), story = el('div', { class: 'hv-story', 'data-testid': 'story' }), note = el('div', { class: 'hv-note', id: `${id}-note`, 'data-testid': 'note' });
  const seconds = el('b', { class: 'hv-clock', role: 'timer', 'data-testid': 'clock' }), swaps = el('div', { class: 'hv-swaps' }), undo = el('button', { type: 'button', class: 'btn hv-undo', 'data-testid': 'undo', onclick: () => takeBack() }, 'Undo');
  const halt = el('div', { class: 'hv-halt', 'data-testid': 'halt' }, seconds, swaps, undo);
  const verdict = el('div', { class: 'hv-verdict', 'data-testid': 'verdict' }), dock = el('div', { class: 'hv-dock', 'data-result-dock': '', hidden: true });
  const foot = el('div', { class: 'hv-foot' }, story, note); // one place: the text of a piece, and in a fight what happens
  const desk = el('div', { class: 'hv-desk' }, spare, halt, verdict, dock, foot);
  const cards = el('div', { class: 'hv-cards' }), own = el('div', { class: 'hv-own' }), packs = el('section', { class: 'hv-packs', 'aria-label': 'Packs' }, cards, own);
  const stage = el('div', { class: 'hv-stage' }, table.node, desk, packs);
  const chips = [chip(me), chip(other)];
  const ready = el('button', { type: 'button', class: 'btn btn--primary hv-ready', 'data-testid': 'ready', onclick: pressReady }, 'Ready');
  const speeds = [1, 2].map((n) => el('button', { type: 'button', 'data-testid': `speed-${n}`, onclick: () => { pace.fast = n; paintSpeed(); } }, `${n}×`));
  const watch = el('div', { class: 'hv-watch' }, el('div', { class: 'segmented', role: 'group', 'aria-label': 'Speed' }, speeds), el('button', { type: 'button', class: 'btn', 'data-testid': 'skip', onclick: () => pace.hurry() }, 'Skip'));
  const bar = el('footer', { class: 'hv-bar' }, el('div', { class: 'hv-who' }, chips.map((c) => c.node)), watch, ready);
  const peek = el('div', { class: 'hv-peek', hidden: true, 'data-testid': 'peek', onclick: (ev) => { if (ev.target === peek) shut(); } });
  const news = el('p', { class: 'hv-news', 'aria-live': 'polite' });
  const peekNote = el('div', { class: 'hv-note', id: `${id}-peek`, 'data-testid': 'peek-note' });
  const tips = createTips({ root: wrap, id: `${id}-tip`, seats, noteFor: (node) => (peek.contains(node) ? peekNote : showing() === 'pick' ? null : note), keeps: () => !playing });
  const player = createPlayer({ table, pace, api, onClash: (n) => render(story, el('p', { class: 'hv-story__clash' }, `Clash ${n}`)), onReact: tellStory });
  const run = el('header', { class: 'hv-run' }, stops, hearts);
  wrap.append(el('div', { class: 'hv-scene', 'aria-hidden': 'true', html: SCENE_SVG }), run, stage, bar, peek, news, tips.node);
  root.append(wrap);

  /** One of us: flag, name, what we own, and a tick when ready. */
  function chip(seat) {
    const what = el('span', { class: 'hv-chip__what' }), name = el('b'), art = el('span', { class: 'hv-chip__flag' });
    return { seat, what, name, art, node: el('span', { class: 'hv-chip', 'data-testid': seat === me ? 'chip-me' : 'chip-other', style: { '--own': `var(--p${seat})` } }, art, el('span', { class: 'hv-chip__text' }, name, what), el('i', { class: 'hv-chip__tick', html: SIGNS.tick })) };
  }

  // ---------------------------------------------------------------- acting

  /** Sends an action if the rules allow it. False if they do not. */
  function act(action) {
    const full = { ...action, k: state.k };
    if (reduce(state, full, { seat: me, now: api.now() }) === state) return false;
    api.dispatch(full);
    return true;
  }
  const no = (node) => { api.sound(); node.classList.remove('is-no'); void node.offsetWidth; node.classList.add('is-no'); };

  function pressReady() {
    if (playing) return;
    if (!act({ type: 'ready', on: !state.ready[me] })) no(ready); else hold(null);
  }
  const takeBack = () => { const [a, b] = state.stop?.swaps[me] ?? []; if (a) act({ type: 'swap', a, b }); };

  /** Takes hold of my half in this place, lets it go, or exchanges it with the one I hold. */
  function choose(at) {
    if (held === at) return hold(null);
    if (held === null) return hold(at);
    const from = held;
    hold(null);
    act({ type: 'swap', a: from, b: at });
  }
  function hold(at) {
    if (held === at) return;
    held = at;
    wrap.classList.toggle('is-holding', at !== null);
    api.send('hold', { k: state.k, at });
    paintHeld();
  }
  const canSwap = () => !playing && (state.phase === 'plan' || (state.phase === 'stop' && !state.stop.swaps[me]));
  /** What an animal of ours stands for in a swap. */
  const placeOf = (b) => (state.phase === 'stop' ? b.x.u : b.x.u - 1);

  function tapBeast(b, ev) {
    if (playing) return;
    if (state.phase === 'loot' && b.side === 1) { const i = b.x.u - 11; if (state.fight.end === 'won' && act({ type: 'take', i })) api.sound('coin'); return; }
    if (b.side === 1 || isChick(b.x) || !canSwap() || ev.defaultPrevented) return;
    choose(placeOf(b));
  }

  /** A half can be dragged as well. */
  let grab = null, dragged = false;
  function onDown(ev) {
    dragged = false;
    const node = ev.target.closest?.('.can-grab');
    if (!node || ev.button || !canSwap()) return;
    grab = { node, at: Number(node.dataset.at), x: ev.clientX, y: ev.clientY, ghost: null };
  }
  function onMove(ev) {
    if (!grab) return;
    if (!grab.ghost) {
      if (Math.hypot(ev.clientX - grab.x, ev.clientY - grab.y) < DRAG || !canSwap()) return;
      const line = state.phase === 'stop' ? table.beast(grab.at)?.x : null, half = line ? { id: mine() === 'heads' ? line.head : line.body } : state[mine()][grab.at];
      if (!half) { grab = null; return; }
      hold(grab.at);
      grab.ghost = el('div', { class: 'hv-ghosthalf', html: halfSVG(mine(), half.id, me, true) });
      wrap.append(grab.ghost);
      tips.close();
    }
    const r = wrap.getBoundingClientRect();
    grab.ghost.style.translate = `${ev.clientX - r.left}px ${ev.clientY - r.top}px`;
    over(ev);
  }
  const over = (ev) => { const node = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('.can-grab') ?? null; for (const n of wrap.querySelectorAll('.is-under')) if (n !== node) n.classList.remove('is-under'); if (node && node !== grab?.node) node.classList.add('is-under'); return node; };
  function onUp(ev) {
    if (!grab) return;
    const { ghost, at } = grab, node = ghost && ev.type === 'pointerup' ? over(ev) : null;
    for (const n of wrap.querySelectorAll('.is-under')) n.classList.remove('is-under');
    grab = null;
    if (!ghost) return;
    ghost.remove();
    dragged = true;
    setTimeout(() => { dragged = false; }, 0); // the click that ends a drag comes before this. One by keyboard always counts, its detail is 0
    if (node && Number(node.dataset.at) !== at && canSwap()) choose(Number(node.dataset.at)); else hold(null);
  }
  wrap.addEventListener('pointerdown', onDown);
  wrap.addEventListener('pointermove', onMove);
  wrap.addEventListener('pointerup', onUp);
  wrap.addEventListener('pointercancel', onUp);
  wrap.addEventListener('click', (ev) => { if (dragged && ev.detail) { dragged = false; ev.stopPropagation(); ev.preventDefault(); } }, true);

  // ---------------------------------------------------------------- painting

  const asLine = (pack, first) => pack.map(({ head, hl, body, bl }, i) => ({ ...animal(head, body, { hl, bl }), u: first + i }));
  const showing = () => (playing ? 'fight' : state.phase);

  function paintRun() {
    const { results, boss, road, picks, offers, phase } = state, now = results.length, base = roundOf(state) * 2, order = road.length ? road : [firstPicker(state), 1 - firstPicker(state)].map((s) => picks[s]);
    const key = JSON.stringify([results, boss, order, picks, state.hearts, phase === 'over' && state.won]);
    if (key === painted) return;
    const lost = hearts.dataset.n !== undefined && Number(hearts.dataset.n) > state.hearts;
    if (!painted) drawn = []; // somebody has another colour now, or another game has begun
    painted = key;
    // My partner's pick changes one of them. The others stay the elements they are, so that a click on one is not lost.
    const stop = (i, key, make) => { const k = JSON.stringify(key); if (drawn[i]?.k !== k) drawn[i] = { k, node: el('li', i === FIGHTS - 1 ? { class: 'is-boss' } : {}, make()) }; return drawn[i].node; };
    arrange(stops, [...Array.from({ length: FIGHTS - 1 }, (_, i) => {
      const done = results[i], pack = i >= base && i < base + 2 && now < FIGHTS - 1 ? offers[order[i - base]] : null, seat = pack ? picks.indexOf(order[i - base]) : -1;
      const words = `Fight ${i + 1}${done ? `, ${done}` : i === now ? ', next' : ''}`, inside = [done ? el('i', { html: done === 'won' ? SIGNS.tick : SIGNS.cross }) : el('b', {}, i + 1), seat >= 0 && flag(seat)];
      const cls = `hv-stop${done ? ` is-${done}` : ''}${i === now ? ' is-now' : ''}`;
      return stop(i, [words, cls, seat, pack], () => (pack ? el('button', { type: 'button', class: cls, 'aria-label': `${words}. Show the pack`, 'data-testid': `stop-${i + 1}`, onclick: () => look(`Fight ${i + 1}`, pack) }, inside) : el('span', { class: cls, role: 'img', 'aria-label': words, 'data-testid': `stop-${i + 1}` }, inside)));
    }), stop(FIGHTS - 1, [boss, now >= FIGHTS - 1, phase === 'over' && state.won], () => el('button', { type: 'button', class: `hv-stop hv-boss${now >= FIGHTS - 1 ? ' is-now' : ''}${phase === 'over' && state.won ? ' is-won' : ''}`, 'data-testid': 'boss', 'aria-label': `Boss: ${BOSSES[boss].name}. Show the line`, onclick: () => look(BOSSES[boss].name, BOSSES[boss].line) },
      el('span', { class: 'hv-boss__face', html: halfSVG('heads', BOSS_FACE[boss], null) }), el('span', { class: 'hv-boss__name' }, BOSSES[boss].name)))]);
    render(hearts, Array.from({ length: HEARTS }, (_, i) => el('i', { class: i < state.hearts ? '' : `is-lost${lost && i === state.hearts ? ' is-breaking' : ''}`, html: i < state.hearts ? SIGNS.heart : SIGNS.lost })));
    hearts.dataset.n = state.hearts;
    hearts.setAttribute('aria-label', `${state.hearts} of ${HEARTS} hearts`);
  }

  function paintBar() {
    const screen = showing(), deciding = screen !== 'fight' && screen !== 'over';
    for (const c of chips) {
      const isReady = deciding && state.ready[c.seat];
      if (c.name.textContent !== nameFor(c.seat)) c.name.textContent = nameFor(c.seat);
      c.what.textContent = kindOf(state, c.seat) === 'heads' ? 'Heads' : 'Bodies';
      render(c.art, flag(c.seat));
      c.node.classList.toggle('is-ready', isReady);
      c.node.setAttribute('aria-label', `${nameFor(c.seat)}, ${c.what.textContent}${isReady ? ', ready' : ''}`);
    }
    watch.hidden = screen !== 'fight';
    ready.hidden = !deciding;
    const missing = (state.phase === 'pick' && state.picks[me] === null) || (state.phase === 'loot' && state.fight.end === 'won' && state.take[me] === null);
    ready.setAttribute('aria-disabled', String(missing));
    ready.setAttribute('aria-pressed', String(state.ready[me]));
    ready.textContent = state.ready[me] ? 'Take back' : 'Ready';
    ready.classList.toggle('btn--primary', !state.ready[me]);
  }
  const paintSpeed = () => speeds.forEach((b, i) => b.setAttribute('aria-pressed', String(pace.fast === i + 1)));

  /** Lifts the halves that somebody has taken hold of. */
  function paintHeld() {
    const kinds = { [me]: mine(), [other]: kindOf(state, other) };
    for (const node of wrap.querySelectorAll('[data-at]')) {
      const at = Number(node.dataset.at), half = node.classList.contains('hv-half') ? (node.classList.contains('is-heads') ? 'heads' : 'bodies') : null;
      for (const [seat, value] of [[me, held], [other, theirs]]) node.classList.toggle(`lift-${kinds[seat]}`, value === at && !playing && (!half || half === kinds[seat]));
      if (node.classList.contains('can-grab')) node.setAttribute('aria-pressed', String(held === at));
    }
  }

  /** Marks on the animals: who takes which half, and who reacts as soon as the fight goes on. */
  const mark = (b, ...marks) => { const key = marks.filter(Boolean).map((m) => m.key).join(); if (b.marks.dataset.key === key) return; b.marks.dataset.key = key; render(b.marks, marks.filter(Boolean).map((m) => m.node())); };

  function dress(lines, o = {}) {
    table.show(lines, o);
    lines.flat().forEach((x) => {
      const b = table.beast(x.u), grabs = b.side === 0 && !isChick(x) && canSwap();
      b.node.classList.toggle('can-grab', grabs);
      if (b.side === 0) b.node.dataset.at = placeOf(b); else delete b.node.dataset.at;
      b.node.dataset.testid = `${b.side ? 'theirs' : 'ours'}-${x.u - b.side * 10}`;
      if (!grabs) b.node.removeAttribute('aria-pressed');
      b.node.classList.remove('is-taken');
      render(b.taken);
      mark(b);
    });
  }

  function paintPlan() {
    dress([asLine(lineOf(state), 1), asLine(enemyOf(state) ?? [], 11)], { ms: 220 });
    const size = lineOf(state).length;
    spare.classList.toggle('is-many', state.heads.length + state.bodies.length - 2 * size > 2);
    render(spare, ['heads', 'bodies'].map((kind) => state[kind].slice(size).map((half, n) => {
      const i = size + n, seat = seatOf(state, kind), yes = seat === me && canSwap();
      const node = createHalf(kind, half, seat, { 'data-at': i, 'data-testid': `spare-${kind}-${i}`, onclick: () => { if (seat === me && canSwap()) choose(i); } });
      node.classList.toggle('can-grab', yes);
      return tips.set(node, () => { const a = aboutHalf(kind, half); return { title: `${a.name}${kind === 'heads' ? ' head' : ' body'}`, facts: a.facts, mine: true, halves: [a] }; });
    })));
  }

  function paintStop() {
    const { fight, stop } = state;
    dress([swapped(fight.lines[0], stop.swaps, state.first), fight.lines[1]]);
    for (const b of table.order[0].map((u) => table.beast(u))) { // where there is no room for a tag, the line that says when it reacts says so
      const fresh = !!b.x.fresh && b.x.n < LIMIT, wide = wrap.dataset.wide === 'true';
      b.woken = fresh && !wide ? (b.small ? 'at once' : 'Reacts at once') : null;
      b.node.classList.toggle('is-woken', !!b.woken);
      b.say();
      mark(b, fresh && wide && { key: 'fresh', node: () => el('b', { class: 'hv-tag is-fresh' }, 'Reacts at once') });
    }
    render(swaps, [me, other].map((seat) => el('p', { class: stop.swaps[seat] ? 'is-done' : '', 'data-testid': seat === me ? 'swap-me' : 'swap-other' }, flag(seat), el('span', {}, `${nameFor(seat)}: ${stop.swaps[seat] ? 'swapped' : '1 swap'}`))));
    undo.hidden = !stop.swaps[me];
  }

  function paintLook() {
    const { fight, take, phase } = state, won = fight?.end === 'won', pack = asLine(enemyOf(state) ?? [], 11), choosing = phase === 'loot' && won;
    if (!fight) return dress([asLine(lineOf(state), 1), pack]);
    const did = (side, i) => (side && choosing ? null : (size) => ({ head: deeds('heads', fight.tally[side].heads[i], size), body: deeds('bodies', fight.tally[side].bodies[i], size) }));
    const seen = (line, side) => line.map((x, i) => (side && choosing ? x : { ...x, n: Math.min(LIMIT, fight.tally[side].heads[i].n) }));
    const takes = (i, kind) => { const seat = seatOf(state, kind); return choosing && take[seat] === i ? seat : null; };
    dress([seen(asLine(lineOf(state), 1), 0), seen(pack, 1)], { extra: (x, side, i) => ({ deeds: did(side, i), owners: side ? [takes(i, 'heads'), takes(i, 'bodies')] : null }) });
    pack.forEach((x, i) => {
      const b = table.beast(x.u), halves = ['heads', 'bodies'].filter((kind) => takes(i, kind) !== null);
      b.node.classList.toggle('can-take', choosing);
      b.node.classList.toggle('is-taken', !!halves.length);
      // A flag on the half that somebody takes. The star: it merges with one that they have.
      render(b.taken, halves.map((kind) => { const seat = seatOf(state, kind), id = kind === 'heads' ? x.head : x.body; return el('b', { class: `hv-tag is-${kind}`, style: { '--own': `var(--p${seat})` } }, flag(seat), state[kind].some((h) => h.id === id && h.lv < 3) && el('i', { class: 'hv-stars' }, '★+')); }));
      if (halves.length) b.node.setAttribute('aria-label', `${b.name(i + 1)}. ${halves.map((kind) => `${nameFor(takes(i, kind))}: ${kind === 'heads' ? `${HEADS[x.head].name} head` : `${BODIES[x.body].name} body`}`).join('. ')}`);
    });
    if (phase === 'over') return;
    render(verdict, el('h2', {}, won ? 'Won' : 'Lost'), el('p', {}, won ? `Take a ${mine() === 'heads' ? 'head' : 'body'}` : `${state.hearts} ${state.hearts === 1 ? 'heart' : 'hearts'} left`));
    verdict.dataset.end = won ? 'won' : 'lost';
  }

  /** Three packs to choose from, and our line below them. */
  const stills = [];
  function paintPick() {
    const { offers, picks } = state, key = JSON.stringify([offers, state.heads, state.bodies]);
    if (cards.dataset.key !== key) {
      cards.dataset.key = key;
      stills.length = 0;
      const still = (x, side) => { const b = createBeast(side, side ? null : seats()); stills.push(b); b.set(x); b.node.setAttribute('aria-label', b.name(x.u - side * 10)); return tips.set(b.node, () => ({ ...aboutAnimal(x, { mine: !side }), mine: !side })); };
      render(cards, offers.map((pack, i) => el('section', { class: 'hv-pack', 'data-i': i, 'aria-label': `Pack ${i + 1}` }, el('div', { class: 'hv-pack__line' }, asLine(pack, 11).map((x) => still(x, 1))),
        el('button', { type: 'button', class: 'btn hv-pick', 'data-testid': `pick-${i}`, onclick: (ev) => { if (!act({ type: 'pick', i }) && state.picks[me] !== i) no(ev.currentTarget); } }))));
      render(own, el('div', { class: 'hv-pack__line' }, asLine(lineOf(state), 1).map((x) => still(x, 0))));
    }
    [...cards.children].forEach((card, i) => {
      const seat = picks.indexOf(i), button = card.lastElementChild, fight = state.results.length + 1 + (seat === firstPicker(state) ? 0 : 1);
      card.dataset.owner = seat < 0 ? 'nobody' : seat === me ? 'me' : 'other';
      card.style.setProperty('--own', seat < 0 ? 'transparent' : `var(--p${seat})`);
      button.setAttribute('aria-pressed', String(seat === me));
      button.setAttribute('aria-disabled', String(seat === other));
      render(button, seat < 0 ? 'Pick' : [flag(seat), el('span', {}, `Fight ${fight}`)]);
    });
    fitPacks();
  }
  /** The animals are as large as the longest pack allows. On a narrow screen their words stand below them, if there is room. */
  function fitPacks() {
    const line = cards.querySelector('.hv-pack__line');
    if (packs.hidden || !line?.clientHeight) return;
    const wide = wrap.dataset.wide === 'true', k = Number(getComputedStyle(wrap).getPropertyValue('--k')) || 1, ours = lineOf(state).length;
    own.style.setProperty('--f', `${(wide ? 104 * k : Math.min(76 * k, (own.clientWidth - 16) / ours - 10 * k)).toFixed(1)}px`); // first, because the cards get the height that this leaves
    const w = line.clientWidth, row = line.clientHeight / Math.max(3, ...state.offers.map((p) => p.length));
    const words = wide || row >= 58 * k, f = wide ? Math.min(160 * k, (row - 14) / RATIO, w * 0.44) : Math.min((row - (words ? 33 * k : 6)) / RATIO, w - 20 * k);
    cards.classList.toggle('is-bare', !words);
    cards.style.setProperty('--f', `${Math.max(40, f).toFixed(1)}px`);
    for (const b of stills) if (b.small !== !wide) { b.small = !wide; b.say(); }
  }

  function paint() {
    if (!state || dead) return;
    const screen = showing();
    wrap.dataset.phase = screen;
    wrap.dataset.mine = mine();
    wrap.style.setProperty('--heads', `var(--p${state.first})`);
    wrap.style.setProperty('--bodies', `var(--p${1 - state.first})`);
    packs.hidden = screen !== 'pick'; table.node.hidden = screen === 'pick'; desk.hidden = screen === 'pick';
    spare.hidden = screen !== 'plan'; story.hidden = screen !== 'fight'; halt.hidden = screen !== 'stop'; verdict.hidden = screen !== 'loot'; dock.hidden = screen !== 'over';
    paintBar();
    if (playing) return; // the row at the top would say how the fight ends
    paintRun();
    if (screen === 'pick') paintPick(); else if (screen === 'plan') paintPlan(); else if (screen === 'stop') paintStop(); else paintLook();
    paintHeld();
    tips.refresh();
    tellSeats();
  }

  // ---------------------------------------------------------------- what the fight says

  /** Whoever reacts says so in the words of its card, large enough to read while the fight goes on. */
  function tellStory(b, woken) {
    const { x, side } = b;
    render(story, el('p', { class: 'hv-story__name' }, nameOf(x)), el('p', { class: 'hv-story__words' }, el('span', { class: 'is-when' }, woken ?? whenWords(x.head, 'card', !side)), el('span', { class: 'is-what' }, whatWords(x.body, x.bl, 'card', !side))));
  }

  // ---------------------------------------------------------------- the boss, or a pack that comes later

  let before = null; // what had the focus
  const behind = [run, stage, bar];
  function look(title, pack) {
    before = document.activeElement;
    const line = asLine(pack, 11).map((x) => { const b = createBeast(1, null); b.set(x); b.node.setAttribute('aria-label', b.name(x.u - 10)); return tips.set(b.node, () => aboutAnimal(x, { mine: false })); });
    const close = el('button', { type: 'button', class: 'btn', 'data-testid': 'peek-close', onclick: () => shut() }, 'Close');
    render(peek, el('section', { class: 'hv-peek__card', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, el('h2', {}, title), el('div', { class: 'hv-pack__line' }, line), peekNote, close));
    peek.hidden = false;
    for (const node of behind) node.inert = true;
    tips.begin(line[0]);
    close.focus({ preventScroll: true });
  }
  function shut() {
    if (peek.hidden) return;
    peek.hidden = true;
    render(peek);
    for (const node of behind) node.inert = false;
    tips.begin(null);
    if (!playing && state.phase !== 'pick') greet();
    if (before?.isConnected) before.focus({ preventScroll: true });
  }
  /** The place for the text shows the animal in front until somebody asks for another one. After a win that is one of theirs, since we take halves from them. */
  const greet = () => tips.begin(state.phase === 'pick' ? null : table.beast(table.order[state.phase === 'loot' && state.fight.end === 'won' ? 1 : 0][0])?.node);

  // ---------------------------------------------------------------- time at the stop

  function tick() {
    if (dead || state?.phase !== 'stop' || playing) { clearInterval(clock); clock = 0; return; }
    const left = state.stop.until - api.now(), both = state.stop.here[0] && state.stop.here[1], n = Math.max(0, Math.ceil(left / 1000));
    const text = both ? String(Math.min(20, n)) : '20'; // until both have come here, nobody loses time
    if (seconds.textContent !== text) { seconds.textContent = text; seconds.classList.toggle('is-short', both && n <= 5); if (both && n <= 5 && n > 0) api.sound('tick'); }
    if (left <= (me === 0 ? 0 : -PARTNER_LATE_MS) && Date.now() - late > 400) { late = Date.now(); act({ type: 'time' }); }
  }

  // ---------------------------------------------------------------- keeping up with the state

  /** Tells the shell who may act: the lamps in the top bar, and its chime. */
  function tellSeats() {
    for (const seat of [0, 1]) {
      const may = state.phase !== 'over' && !state.ready[seat] && !(seat === me && playing);
      root.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark: may ? 'turn' : null, label: may ? (seat === me ? 'your turn' : 'their turn') : '' } }));
    }
  }

  async function watchFights() {
    playing = true;
    held = null; theirs = null; wrap.classList.remove('is-holding');
    shut();
    tellSeats();
    while (tapes.length) {
      const part = tapes.shift();
      render(story);
      paint();
      dressForFight();
      if (!await player.play(part) || dead) return;
      dressForFight();
    }
    playing = false;
    arrive(true);
  }
  /** During a fight every animal still explains itself, but nobody can take hold of one. */
  const dressForFight = () => { tips.begin(null); for (const b of table.beasts.values()) { b.node.classList.remove('can-grab', 'can-take', 'is-taken', 'lift-heads', 'lift-bodies'); render(b.taken); mark(b); } };

  /** The next decision is on the table. */
  function arrive(aloud) {
    paint();
    greet();
    if (state.phase === 'stop') {
      act({ type: 'here' });
      if (aloud) api.sound('bell');
      if (!clock) clock = setInterval(tick, 200);
      tick();
    }
    if (state.phase === 'over') finish(aloud);
  }

  function finish(aloud) {
    if (ended) return;
    ended = true;
    const { won, results, boss } = state, last = results.length >= FIGHTS - 1;
    dock.hidden = false;
    api.result({ tone: won ? 'win' : 'lose', title: won ? `You beat the ${BOSSES[boss].name}` : 'The run is over', subtitle: won ? `${state.hearts} of ${HEARTS} hearts left` : last ? `You got as far as the ${BOSSES[boss].name}` : `You got as far as fight ${Math.min(FIGHTS - 1, results.length + 1)} of ${FIGHTS}` });
    if (aloud) api.sound(won ? 'win' : 'lose');
  }

  /** Where a half was before the last change: on the table, or among those that wait. */
  function spot(at) {
    const b = table.beast(at + 1);
    if (b?.side === 0) return b.at;
    const node = spare.querySelector(`[data-at="${Number(at)}"]`), r = node?.getBoundingClientRect(), t = table.node.getBoundingClientRect();
    return r ? { cx: r.left + r.width / 2 - t.left, cy: r.top + r.height / 2 - t.top } : null;
  }

  /** Somebody has done something in the decision that is on the table. */
  function follow(from) {
    const { last, phase } = state, kind = kindOf(state, last.seat);
    if (last.type === 'swap' && phase === 'plan') {
      const moved = state[kind].map((x, i) => (x.id !== from[kind][i]?.id || x.lv !== from[kind][i]?.lv ? i : -1)).filter((i) => i >= 0), at = moved.map(spot);
      paint();
      if (moved.length === 2) moved.forEach((i, n) => { const b = table.beast(i + 1); if (b?.side === 0 && at[1 - n]) table.land(b, kind, at[1 - n]); });
      api.sound('card');
      if (last.seat === other) news.textContent = `${nameFor(other)} swapped two ${kind}`;
      return;
    }
    if (last.type === 'swap' && phase === 'stop') {
      const pair = state.stop.swaps[last.seat] ?? from.stop?.swaps[last.seat] ?? [], [a, b] = pair.map((u) => table.beast(u));
      paint();
      if (a?.at && b?.at) { table.land(a, kind, b.at); table.land(b, kind, a.at); }
      api.sound('card');
      return;
    }
    paint();
    if (last.type === 'ready' && last.seat === other && state.ready[other]) news.textContent = `${nameFor(other)} is ready`;
  }

  const onKey = (ev) => { if (ev.key !== 'Escape' || ev.defaultPrevented) return; if (tips.isOpen) tips.close(); else if (!peek.hidden) shut(); else if (held !== null) hold(null); };
  document.addEventListener('keydown', onKey);
  const offPlayers = api.onPlayers(() => { if (state) { painted = ''; cards.dataset.key = ''; paint(); } });
  const offHold = api.on('hold', (v) => { if (!state || v?.k !== state.k || !(v.at === null || Number.isInteger(v.at))) return; theirs = v.at; if (!playing) paintHeld(); });
  // The game can get wider or narrower at any moment, not only when the window does: a chat may open beside it.
  let wide = null;
  const sizes = new ResizeObserver(() => {
    table.layout();
    if (!state) return;
    if (!packs.hidden) fitPacks();
    if (tips.isOpen) tips.close();
    if (wide === wrap.dataset.wide) return;
    wide = wrap.dataset.wide;
    paint(); // some things are said in another place on a narrow screen
  });
  sizes.observe(stage);
  sizes.observe(table.node);
  paintSpeed();

  return {
    update(next, info = {}) {
      const from = state;
      state = vetted(next);
      const same = from && from.seed === state.seed && state.last.n >= from.last.n; // the same run, not further back than what I have seen
      if (from && from.k !== state.k) { held = null; theirs = null; wrap.classList.remove('is-holding'); grab?.ghost?.remove(); grab = null; }
      if (!same) { // straight to a state, without playing anything
        player.cancel();
        tapes.length = 0;
        playing = false;
        played = state.fight?.k ?? 0;
        painted = '';
        shut();
        table.layout(); // says whether the screen is wide or narrow
        return arrive(false);
      }
      if (state.fight && state.fight.k > played) {
        played = state.fight.k;
        tapes.push(state.fight);
        if (playing) paintBar(); else watchFights();
        return;
      }
      if (playing) return paintBar();
      if (from.k !== state.k) { if (from.phase === 'loot') api.sound(state.heads.length + state.bodies.length < from.heads.length + from.bodies.length + 2 && from.fight?.end === 'won' ? 'evolve' : 'coin'); return arrive(!info.initial); }
      if (state.last.n > from.last.n && !info.initial) follow(from); else paint();
    },
    destroy() {
      dead = true;
      clearInterval(clock);
      player.cancel();
      pace.stop();
      sizes.disconnect();
      tips.stop();
      offPlayers?.();
      offHold?.();
      document.removeEventListener('keydown', onKey);
      wrap.remove();
    },
  };
}
