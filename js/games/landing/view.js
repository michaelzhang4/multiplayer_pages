// The cockpit: windscreen on top, the shared panel below it, my dice at the bottom. Pilot's slots on the left, co-pilot's on the right,
// on both screens. The view only ever knows what view(state, seat) reveals. One gesture places a die.
import { clamp, el, render } from '../../core/dom.js';
import {
  DICE, FLIGHTS, HELD, LAST_ROUND, MAX_COFFEE, MAX_TILT, ROUND_MS, SLOTS, accepts, airportSpace, altitude, canUse, hasBoard, holdUpTo, oneUpTo, roleOf, spaceOf, starterOf, stopUpTo, stuck,
} from './logic.js';
import {
  TILT_STEP, airportSVG, axisDialSVG, charmSVG, crackSVG, cupSVG, curveSVG, fanSVG, gearSVG, leverSVG, pipsSVG, planeTopSVG, rerollSVG, skyDieSVG, speedDialSVG, speedMarks, wavesSVG, wingSVG, yokeSVG,
} from './art.js';
import { createBoards } from './boards.js';
import { USES, createHand, createTable } from './cards.js';
import { createDie, digit } from './dice.js';
import { ENDINGS, touchdown } from './endings.js';
import { logLanding } from './log.js';
import { BANK, createScene } from './scene.js';
import { createTips } from './tip.js';
import { vet } from './vet.js';
import { ABOUT, CARD_TEXTS, positions, signed } from './words.js';

/** The panel wakes up this long after the turn becomes mine: a click aimed at the moment before must not cost a die. */
const WAKE_MS = 300;
const FLIGHT_MS = 300; // a die on its way to its slot
const DRAG_PX = 6;

const ROLE = { pilot: 'Pilot', copilot: 'Co-pilot' };
const GROUPS = { axis: 'Axis', engine: 'Engines', gear: 'Gear', brakes: 'Brakes', flaps: 'Flaps', radio: 'Radio', coffee: 'Coffee', ice: 'Ice brakes', fuel: 'Fuel', intern: 'Intern' };
/** What an instrument says when a die works it. Axis and engines leave it at the shell's click. */
const SOUNDS = { gear: 'toggle', flaps: 'toggle', brakes: 'toggle', ice: 'ice', radio: 'radio', coffee: 'pour', fuel: 'pour', intern: 'pop' };
/** What somebody holds besides their dice looks like this. */
const PIECE = { intern: 'is-token', traffic: 'is-sky' };
const feet = (thousands) => (thousands ? `${thousands}000` : '0');
const minus = (n) => (n < 0 ? signed(n) : String(n));

export function mount(root, api) {
  const me = api.seat, other = api.other;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let state = null;
  let picked = 0;      // id of my raised die
  let nudge = 0;       // coffee I am about to spend on it: minus or plus
  let marks = null;    // while I choose what to roll again: the ids of those dice. Nothing is spent before I roll
  let asking = null;   // the card I am about to use on the raised die. Nothing happens before I say so
  let awake = false;   // the panel takes my dice
  let pressed = false; // it already did when the current press began
  let sent = false;    // an action of mine is on its way
  let drag = null;     // { id, node, x, y, dx, dy, moved }
  let alarm = 0, shownResult = false, dead = false;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!dead) fn(); }, ms); timers.add(t); return t; };
  const name = (seat) => (seat === me ? 'You' : api.players?.[seat]?.name || 'Partner');
  const again = (node, cls, ms = 420) => { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); later(() => node.classList.remove(cls), ms); };

  // ------------------------------------------------------------ skeleton

  const slots = {}; // id -> { node, well, die }
  function makeSlot(id, back = '', sign = '') {
    const { kind, takes, role } = SLOTS[id], switchy = ['gear', 'flaps', 'brakes', 'ice'].includes(kind);
    const well = el('span', { class: 'lp-well' }, takes && el('span', { class: 'lp-print' }, takes.map((n) => el('b', {}, String(n)))), sign && el('span', { class: 'lp-sign', html: sign }), switchy && el('span', { class: 'lp-flip', html: leverSVG }));
    const node = el('button', { class: `lp-slot lp-slot--${kind}`, type: 'button', 'data-slot': id, 'data-testid': `slot-${id}`, 'data-role': role ?? 'both', onclick: (ev) => { if (!ev.detail || pressed) tryPlace(id); } },
      back && el('span', { class: 'lp-behind', html: back }), switchy && !id.startsWith('ice-b') && el('i', { class: 'lp-led' }), well);
    slots[id] = { node, well, die: null };
    return node;
  }
  const group = (kind, cls, ...content) => el('section', { class: `lp-group lp-group--${cls}`, 'aria-label': GROUPS[kind] }, el('h3', { class: 'lp-label' }, GROUPS[kind]), el('div', { class: 'lp-row' }, content));

  const world = el('div', { class: 'lp-outside' }), glass = el('div', { class: 'lp-glass', 'aria-hidden': 'true' });
  const rungs = Array.from({ length: LAST_ROUND + 1 }, (_, round) => el('li', { class: 'lp-rung', 'data-round': round }, el('b', {}, feet(LAST_ROUND - round)), el('i'), el('span', { class: 'lp-rung__again' })));
  const ladder = el('ol', { class: 'lp-ladder', 'data-testid': 'altitude', role: 'img' }, rungs);
  const news = el('p', { class: 'lp-news', role: 'status', 'aria-live': 'polite', 'data-testid': 'news' });

  const lane = el('div', { class: 'lp-lane' }), numbers = el('div', { class: 'lp-numbers', 'aria-hidden': 'true' });
  const strip = el('div', { class: 'lp-strip', role: 'img', 'data-testid': 'approach' }, numbers, lane);

  const plates = [0, 1].map((seat) => ({ name: el('span', { class: 'lp-plate__name' }), role: el('span', { class: 'lp-plate__role' }), dice: el('span', { class: 'lp-plate__dice' }), seat }));
  const bank = (role, ...rows) => el('div', { class: `lp-bank lp-bank--${role}` }, el('header', { class: 'lp-plate', 'data-testid': `plate-${role}` }), rows);
  const legs = el('span', { class: 'lp-status', html: gearSVG, 'aria-hidden': 'true' }), wing = el('span', { class: 'lp-status lp-status--wing', html: wingSVG, 'aria-hidden': 'true' });
  const banks = {
    pilot: bank('pilot', group('gear', 'gear', makeSlot('gear-1'), makeSlot('gear-2'), makeSlot('gear-3')), legs),
    copilot: bank('copilot', group('flaps', 'flaps', makeSlot('flaps-1'), makeSlot('flaps-2'), makeSlot('flaps-3'), makeSlot('flaps-4')),
      group('radio', 'radio-c', makeSlot('radio-c1', '', wavesSVG), makeSlot('radio-c2', '', wavesSVG)), wing),
  };
  const axisDial = el('span', { class: 'lp-gauge', role: 'img', 'data-testid': 'axis', html: axisDialSVG() });
  const speedDial = el('span', { class: 'lp-gauge', role: 'img', 'data-testid': 'speed', html: speedDialSVG() });
  const cups = el('span', { class: 'lp-cups', role: 'img', 'data-testid': 'coffee', html: cupSVG.repeat(MAX_COFFEE) });

  const legend = el('p', { class: 'lp-turn', 'data-testid': 'turn' }); // back-lit glass in the edge of the tray
  const places = Array.from({ length: DICE }, (_, id) => el('span', { class: 'lp-place', 'data-die': id }));
  const less = el('button', { class: 'lp-coffee', type: 'button', 'data-testid': 'less', 'aria-label': 'One less, for a coffee', onclick: () => sip(-1) }, '−');
  const more = el('button', { class: 'lp-coffee', type: 'button', 'data-testid': 'more', 'aria-label': 'One more, for a coffee', onclick: () => sip(1) }, '+');
  const stand = el('span', { class: 'lp-stand' }, less, more);
  const roll = el('button', { class: 'lp-roll', type: 'button', 'data-testid': 'roll', onclick: () => { if (awake && !sent) send({ type: 'roll' }); } }, 'Roll');
  const rerollCount = el('b');
  const reroll = el('button', { class: 'lp-reroll', type: 'button', 'data-testid': 'reroll', onclick: chooseAgain }, el('span', { html: rerollSVG }), rerollCount);
  const again_ = el('button', { class: 'lp-choose', type: 'button', 'data-testid': 'again', hidden: true, onclick: decide });
  const leave = el('button', { class: 'lp-choose', type: 'button', 'data-testid': 'leave', hidden: true, onclick: () => { if (awake && !sent) send({ type: 'leave', die: picked }); } });
  const clock = el('span', { class: 'lp-time', role: 'timer', 'data-testid': 'time', hidden: true });
  const tray = el('section', { class: 'lp-tray', 'aria-label': 'Your dice', 'data-testid': 'tray' }, legend, clock, el('div', { class: 'lp-dice' }, places, stand, again_, leave, roll), reroll);

  const panel = el('div', { class: 'lp-panel' }, strip, banks.pilot,
    el('div', { class: 'lp-centre' },
      el('div', { class: 'lp-gauges' }, group('axis', 'axis', makeSlot('axis-p', yokeSVG), axisDial, makeSlot('axis-c', yokeSVG)), group('engine', 'engine', makeSlot('engine-p', fanSVG), speedDial, makeSlot('engine-c', fanSVG))),
      el('div', { class: 'lp-console' }, tray, el('section', { class: 'lp-group lp-group--coffee', 'aria-label': GROUPS.coffee }, el('h3', { class: 'lp-label' }, GROUPS.coffee, cups), el('div', { class: 'lp-row' }, makeSlot('coffee-1', '', cupSVG), makeSlot('coffee-2', '', cupSVG), makeSlot('coffee-3', '', cupSVG))),
        el('div', { class: 'lp-dock', 'data-result-dock': '' }))), // at the end the result goes where the dice were, so the whole panel stays in view
    banks.copilot);
  const table = createTable({ me, partner: () => name(other), mark: (card) => { if (state?.phase === 'cards') api.dispatch({ type: 'card', card }); } });
  const shade = el('div', { class: 'lp-shade', 'aria-hidden': 'true', html: crackSVG }), fx = el('div', { class: 'lp-fx', 'aria-hidden': 'true' });
  const wrap = el('div', { class: 'g-landing lp' }, world, shade, glass, el('div', { class: 'lp-hud' }, ladder, news), table.node, panel, fx); // the table lies on the panel, but the keyboard comes to it first
  root.append(wrap);

  let scene = null; // needs the airport, so it comes with the first state

  // Pointing at a part of the cockpit, or tapping it, opens a card with its rule. On a slot that takes longer, because there a click puts a die down.
  const tips = createTips(wrap, 'lp-tip');
  wrap.append(tips.node);
  const about = (node, what, control) => tips.set(node, () => state && ABOUT[what](state), control);
  about(ladder, 'altitude'); about(axisDial, 'axis'); about(speedDial, 'engine'); about(legs, 'gear'); about(wing, 'flaps'); about(reroll, 'reroll', true); about(clock, 'clock');
  const hand = createHand({ me, tips, use: useCard });
  let boards = null;

  /** What this flight has besides: the usual brakes or those for ice, the extra boards, and a place for the cards. Everything is there from the first moment, so nothing ever moves. */
  function fitOut() {
    const row = (...ids) => ids.map((id) => makeSlot(id)), radio = group('radio', 'radio-p', makeSlot('radio-p', '', wavesSVG)), ice = hasBoard(state, 'ice');
    if (ice) {
      const both = group('ice', 'ice', row('ice-p1', 'ice-p2', 'ice-p3', 'ice-p4'));
      both.append(el('div', { class: 'lp-row' }, row('ice-b1', 'ice-b2', 'ice-b3', 'ice-b4')));
      banks.pilot.append(radio, both);
    } else banks.pilot.append(group('brakes', 'brakes', row('brakes-1', 'brakes-2', 'brakes-3')), radio);
    boards = createBoards(state, makeSlot);
    if (boards.nodes.length) panel.append(el('div', { class: 'lp-extra' }, boards.nodes));
    for (const [node, what] of boards.about) about(node, what);
    const sides = ['is-left', 'is-right'].map((cls) => boards.nodes.some((n) => n.classList.contains(cls)));
    for (const [cls, on] of Object.entries({ 'has-ice': ice, 'has-row': sides[0] || sides[1], 'has-left': sides[0], 'has-right': sides[1], 'has-cards': FLIGHTS[state.flight].cards > 0, 'has-clock': hasBoard(state, 'clock') })) panel.classList.toggle(cls, on);
    if (FLIGHTS[state.flight].cards) part(panel, '.lp-console').append(hand.node);
    for (const [id, { node }] of Object.entries(slots)) {
      about(node, SLOTS[id].kind, true);
      about(node.closest('.lp-group').querySelector('.lp-label'), SLOTS[id].kind);
    }
  }

  // ------------------------------------------------------------ sizes

  /** The frame around the windows: three panes on a wide screen, one with slivers beside it on a phone. */
  function paintGlass(W, H, low) {
    const wide = W > 760, top = wide ? 12 : 7, post = wide ? 24 : 11, a = wide ? .25 : .1, b = wide ? .165 : .035, slope = ((b - a) * W) / low;
    const at = (y) => a * W + slope * y, end = H + 60;
    const pane = (pts, r) => pts.map(([x, y], i) => {
      const [px, py] = pts[(i + pts.length - 1) % pts.length], [nx, ny] = pts[(i + 1) % pts.length], to = (u, v) => { const d = Math.hypot(u - x, v - y) || 1, k = Math.min(r, d / 2) / d; return `${Math.round(x + (u - x) * k)} ${Math.round(y + (v - y) * k)}`; };
      return `${i ? 'L' : 'M'}${to(px, py)}Q${Math.round(x)} ${Math.round(y)} ${to(nx, ny)}`;
    }).join('') + 'z';
    const mid = pane([[at(top), top], [W - at(top), top], [W - at(end), end], [at(end), end]], wide ? 30 : 16);
    const drop = wide ? 26 : 12, side = (m) => pane([[m(top), top + drop], [m(at(top + drop) - post), top + drop * .4], [m(at(end) - post), end], [m(top), end]], wide ? 26 : 9);
    const left = side((x) => x), right = side((x) => W - x), holes = at(low) - post > top + 6 ? mid + left + right : mid;
    render(glass, el('span', { html: `<svg viewBox="0 0 ${Math.round(W)} ${Math.round(H)}"><path class="frame" fill-rule="evenodd" d="M0 0H${Math.round(W)}V${Math.round(H)}H0z${holes}"/><path class="rim" d="${holes}"/></svg>` }),
      el('span', { class: 'lp-hang', style: { left: `${wide ? 68 : 82}%`, top: `${top - 2}px`, width: `${wide ? clamp(low * .16, 28, 74) : clamp(low * .17, 26, 40)}px` }, html: charmSVG }));
  }
  const FLAT = 21; // the height of the altimeter when it lies down
  let size = '';
  function resize() {
    const W = wrap.clientWidth, H = wrap.clientHeight, open = panel.offsetTop, rung = (open - 24) / rungs.length, flat = rung < 12.5; // where a column gets too low to be read, the altimeter lies on the strip as a row
    const low = open + (flat ? -FLAT : strip.offsetHeight * .4);
    if (!W || !H || !scene || size === `${W},${H},${low}`) return;
    size = `${W},${H},${low}`;
    scene.resize(W, H, low);
    paintGlass(W, H, low);
    paintLegend();
    ladder.classList.toggle('is-flat', flat); wrap.classList.toggle('is-narrow', open < 72); // then the line of news is a small one above it
    if (flat) ladder.style.top = `${open - FLAT}px`; else ladder.style.removeProperty('top');
    wrap.style.setProperty('--rung', `${clamp((open - ladder.offsetTop - 10) / rungs.length, 12, 29).toFixed(1)}px`); // the whole altimeter fits in the window
    swing(state?.tilt ?? 0);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(wrap); observer.observe(panel);

  // ------------------------------------------------------------ words

  const kindOf = (e) => (e.type === 'place' && e.slot ? SLOTS[e.slot].kind : '');

  /** The planes the traffic die has just brought, by the numbers above the strip. */
  function newcomers() {
    const at = state.arrivals.filter((a) => a.space !== null).map((a) => a.space - state.pos + 1).sort();
    return at.length ? `New plane${at.length > 1 ? 's' : ''} at ${at.length > 1 ? `${at.slice(0, -1).join(', ')} and ${at.at(-1)}` : at[0]}` : 'No planes left to come';
  }

  /** One event in as few words as possible; where it does not fit, the name gives way. Names are untrusted, so this only ever ends up in text nodes. */
  function words(e) {
    const kind = kindOf(e), did = (what) => [el('span', { class: 'lp-news__who' }, name(e.seat)), el('span', {}, ` ${what}`)];
    if (e.type === 'roll') return did('rolled');
    if (e.type === 'reroll') return did(e.count ? `rolled ${e.count} again` : e.used ? 'used a reroll' : 'kept all dice');
    if (e.type === 'again') return did('rolled one again');
    if (e.type === 'flip') return did('turned a die over');
    if (e.type === 'swap') return did(e.back ? `gave ${e.value} for ${e.back}` : `offered ${e.value}`);
    if (e.type === 'leave') return did(e.by === 'intern' ? 'left the number' : 'put a die aside');
    if (e.type === 'time') return 'Time is up';
    if (kind === 'axis') return did(`put ${e.value} on the axis${e.gain === 'coffee' ? ', a coffee' : ''}`);
    if (kind === 'engine') return e.speed !== null ? `Speed ${minus(e.speed)}${e.gain === 'reroll' ? ', and a reroll' : e.gain ? ', no reroll left' : ''}` : did(`put ${e.value} on the engines`);
    if (kind === 'radio') return did(`radioed ${e.value}`);
    if (kind === 'coffee') return did('made coffee');
    if (kind === 'fuel') return did(`burnt ${e.value}`);
    if (kind === 'intern') return did(`got ${e.token}`);
    if (kind === 'ice') return e.on ? `Ice brakes ${state.brakes} of 4` : did(`put ${e.value} on the ice`);
    return kind && `${GROUPS[kind]} ${kind === 'gear' ? state.gear.filter(Boolean).length : state[kind]} of ${kind === 'flaps' ? 4 : 3}`;
  }

  // ------------------------------------------------------------ the panel

  const part = (box, query) => box.querySelector(query);

  function paintPanel(fresh) {
    const { pilot, tilt, speed, flaps, brakes, gear } = state;
    wrap.style.setProperty('--pilot', `var(--p${pilot})`);
    wrap.style.setProperty('--copilot', `var(--p${1 - pilot})`);
    wrap.dataset.role = roleOf(state, me);
    const final = state.round === LAST_ROUND;
    wrap.classList.toggle('is-final', final);

    // switches and what they do
    for (const [id, s] of Object.entries(slots)) {
      const { kind, step } = SLOTS[id];
      const on = kind === 'gear' ? gear[step] : kind === 'flaps' ? step < flaps : kind === 'brakes' || kind === 'ice' ? step < brakes : false;
      s.node.classList.toggle('is-on', on);
      const d = state.placed[id], what = GROUPS[kind] + (SLOTS[id].takes ? ` ${SLOTS[id].takes.join(' or ')}` : '');
      s.node.setAttribute('aria-label', `${what}, ${SLOTS[id].role ? ROLE[SLOTS[id].role].toLowerCase() : 'both'}${on ? ', on' : ''}${d ? `, die ${d.value}` : ''}`);
    }
    legs.querySelectorAll('.leg').forEach((leg, i) => leg.classList.toggle('is-down', gear[i]));
    part(wing, '.flap').style.transform = `rotate(${flaps * 11}deg)`;
    wing.classList.toggle('is-out', flaps === 4);
    legs.classList.toggle('is-out', gear.every(Boolean));

    // axis
    part(axisDial, '.pointer').style.transform = `rotate(${tilt * TILT_STEP}deg)`;
    part(axisDial, '.ball').style.transform = `rotate(${-tilt * 11}deg)`;
    axisDial.dataset.tilt = tilt;
    const curve = final ? null : spaceOf(state).curve; // the plane does not fly on in the last round
    axisDial.querySelectorAll('.spot').forEach((spot) => { spot.dataset.sign = !curve ? 'line' : curve.includes(Number(spot.dataset.tilt)) ? 'go' : 'no'; });
    axisDial.setAttribute('aria-label', `${tilt ? `Tilted ${Math.abs(tilt)} to the ${tilt < 0 ? 'left' : 'right'}` : 'Level'}${curve ? `. To fly on: ${positions(curve)}` : ''}`);

    // speed
    const hold = holdUpTo(state), one = oneUpTo(state), stop = stopUpTo(state);
    const { zones, turns } = speedMarks({ hold, one, stop, speed });
    for (const [cls, dashes] of Object.entries(zones)) speedDial.querySelectorAll(`.${cls}`).forEach((z) => Object.assign(z.style, dashes));
    for (const [cls, deg] of Object.entries(turns)) part(speedDial, `.${cls}`).style.transform = `rotate(${deg}deg)`;
    speedDial.querySelectorAll('.dot').forEach((d) => d.classList.toggle('is-off', Number(d.dataset.speed) > hold));
    part(speedDial, '.readout').textContent = speed === null ? '' : minus(speed);
    speedDial.setAttribute('aria-label', `${speed === null ? 'No speed yet' : `Speed ${speed}`}. ${final ? (stop ? `The brakes stop up to ${stop}` : 'No brakes') : `Stays up to ${hold}, one space up to ${one}`}`);

    cups.querySelectorAll('.lp-cup').forEach((c, i) => c.classList.toggle('is-full', i < state.coffee));
    cups.setAttribute('aria-label', `${state.coffee} coffees`);
    boards.paint(state, fresh);
    reroll.classList.toggle('is-empty', !state.rerolls);
    rerollCount.textContent = state.rerolls;
    reroll.setAttribute('aria-label', `Reroll, ${state.rerolls} left`);
    ladder.setAttribute('aria-label', `${feet(altitude(state))} ft`);
    const gains = FLIGHTS[state.flight].rerolls;
    rungs.forEach((r, round) => {
      r.classList.toggle('is-now', round === state.round); r.classList.toggle('is-past', round < state.round);
      r.dataset.starter = starterOf(state, round) === pilot ? 'pilot' : 'copilot';
      const mark = r.lastChild; if (gains.includes(LAST_ROUND - round) !== !!mark.firstChild) mark.innerHTML = mark.firstChild ? '' : rerollSVG;
    });
  }

  let coming = [];  // spaces of the new planes that are still on their way from the traffic die to the strip
  let fallen = 0;   // how many traffic dice of this round have come to rest
  const planesAt = () => state.traffic.map((n, i) => n - coming.filter((space) => space === i).length);

  function paintStrip(fresh) {
    const counts = planesAt(), { pos, flight } = state, { spaces } = FLIGHTS[flight], end = airportSpace(state);
    if (!lane.childElementCount) { // the flight stays the same
      strip.style.setProperty('--n', spaces.length);
      panel.classList.toggle('has-curves', spaces.some((x) => x.curve)); panel.classList.toggle('has-dice', spaces.some((x) => x.dice));
      render(numbers, spaces.map((_, i) => el('span', {}, i < 6 ? String(i + 1) : '')));
      render(lane, spaces.map(({ dice, curve }, i) => tips.set(el('span', { class: `lp-space${dice > 2 ? ' is-busy' : ''}`, 'data-space': i, style: { '--dice': dice }, html: (i === end ? airportSVG : '') + (curve ? curveSVG(curve) : '') },
        el('span', { class: 'lp-flock' }, el('b', { class: 'lp-many' })), dice > 0 && el('span', { class: 'lp-falls' }, Array.from({ length: dice }, () => el('i', { class: 'lp-fall', html: skyDieSVG })))), () => state && ABOUT.space(state, i))));
    }
    [...numbers.children].forEach((n, i) => n.classList.toggle('is-beyond', i > end - pos)); // nothing to radio behind the airport
    lane.style.transform = `translateX(${(-100 * pos) / spaces.length}%)`;
    counts.forEach((n, i) => {
      const box = lane.children[i], flock = part(box, '.lp-flock'), many = part(flock, '.lp-many'), have = [...flock.querySelectorAll('.lp-plane:not(.is-leaving)')], was = Number(box.dataset.planes ?? n), icons = n > 3 ? 1 : n;
      box.classList.toggle('is-past', i < pos);
      many.textContent = n > 3 ? n : '';
      for (let k = have.length; k < icons; k++) { many.insertAdjacentHTML('beforebegin', planeTopSVG); if (fresh && n > was) many.previousElementSibling.classList.add('is-new'); }
      have.slice(icons).forEach((p) => { if (!fresh || calm.matches || n > was) return p.remove(); p.classList.add('is-leaving'); later(() => p.remove(), 900); });
      box.dataset.planes = n;
      // The dice of our space show what fell in this round, until the plane has moved on.
      const values = i === pos && (state.phase === 'roll' || state.speed === null) ? state.arrivals.slice(0, fallen).map((x) => x.value) : [];
      box.querySelectorAll('.lp-fall').forEach((die, k) => { const v = values[k] ?? 0; if (Number(die.dataset.value ?? 0) === v) return; die.dataset.value = v; die.innerHTML = v ? `<svg viewBox="0 0 100 100" aria-hidden="true">${pipsSVG(v)}</svg>` : skyDieSVG; });
    });
    const ahead = counts.slice(pos).flatMap((n, i) => (n ? [`${n} at ${i + 1}`] : [])), signs = (of) => spaces.slice(pos).flatMap((x, i) => (of(x) ? [`${of(x)} at ${i + 1}`] : []));
    const dice = signs((x) => x.dice), curves = signs((x) => x.curve && positions(x.curve));
    strip.setAttribute('aria-label', `Airport ${end - pos} spaces ahead. Planes: ${ahead.length ? ahead.join(', ') : 'none'}.${dice.length ? ` Traffic dice: ${dice.join(', ')}.` : ''}${curves.length ? ` Curves: ${curves.join('; ')}.` : ''}`);
  }

  /** The traffic dice of a new round: one after the other they fall in front of us, lie down on their sign, and send a plane to the space they name. */
  let falls = 0;
  function fall(delay) {
    const run = ++falls, { arrivals, pos } = state;
    const stale = () => run !== falls || !!state.over;
    arrivals.forEach(({ value, space }, k) => later(() => {
      if (stale()) return;
      const sign = lane.children[pos].querySelectorAll('.lp-fall')[k], die = createDie(0, 'lp-die--sky'), room = box(wrap);
      fx.append(die.node);
      const { offsetWidth: s } = die.node; // side by side, next to the altimeter
      const flat = ladder.classList.contains('is-flat');
      Object.assign(die.node.style, { left: `${flat ? s * (.5 + k * 1.2) : box(ladder).right - room.left + s * (.35 + k * 1.2)}px`, top: `${box(flat ? ladder : strip).top - room.top - s * (flat ? 1.05 : 1.3)}px` });
      die.show(value, 'roll');
      api.sound('dice');
      later(() => {
        const from = box(die.node), to = sign && box(sign);
        if (to) die.node.animate([{ transform: 'none' }, { transform: `translate(${to.left + to.width / 2 - from.left - from.width / 2}px, ${to.top + to.height / 2 - from.top - from.height / 2}px) scale(${to.width / from.width})` }], { duration: 340, easing: 'cubic-bezier(.5,0,.7,.4)', fill: 'forwards' }).onfinish = () => die.node.remove(); else die.node.remove();
        later(() => { if (stale()) return; fallen = Math.max(fallen, k + 1); paintStrip(false); paintNews(); }, 340);
        if (space === null || stale()) return; // all planes are in the air already
        const goal = box(lane.children[space]), comer = el('span', { class: 'lp-comer', html: planeTopSVG }), dx = goal.left + goal.width / 2 - from.left - from.width / 2, dy = goal.top + goal.height / 2 - from.top - from.height / 2;
        Object.assign(comer.style, { left: `${from.left + from.width / 2 - room.left}px`, top: `${from.top + from.height / 2 - room.top}px` });
        fx.append(comer);
        comer.animate([{ transform: 'translate(-50%,-50%) scale(.4)', opacity: 0 }, { transform: `translate(calc(-50% + ${dx * .45}px), calc(-50% + ${Math.min(-14, dy * .2)}px)) scale(1.5)`, opacity: 1, offset: .5 }, { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1)`, opacity: 1 }], { duration: 760, easing: 'cubic-bezier(.4,.1,.4,1)' });
        later(() => {
          comer.remove();
          if (stale()) return;
          const i = coming.indexOf(space);
          if (i >= 0) coming.splice(i, 1);
          paintStrip(true); paintNews();
          scene.traffic(planesAt(), true);
        }, 750);
      }, 1050);
    }, delay + k * 900));
  }

  // ------------------------------------------------------------ dice

  const mine = new Map();   // die id -> die in my tray
  const theirs = new Map(); // die id -> small closed die on the partner's plate
  const box = (node) => node?.getBoundingClientRect();
  const colour = (seat) => (seat === state.pilot ? 'is-pilot' : 'is-copilot');

  /** Moves a die from where it was, given as a box, to where it is now. */
  function travel(node, from, { ms = FLIGHT_MS, lift = 0, delay = 0 } = {}) {
    if (!from || calm.matches) return;
    const to = box(node), dx = from.left + from.width / 2 - to.left - to.width / 2, dy = from.top + from.height / 2 - to.top - to.height / 2, k = from.width / (to.width || 1);
    node.style.zIndex = 5;
    node.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${k})` }, { transform: `translate(${dx * .4}px, ${dy * .4 - lift}px) scale(${1 + (k - 1) * .4 + (lift ? .12 : 0)})`, offset: .55 }, { transform: 'none' }],
      { duration: ms, delay, easing: 'cubic-bezier(.3,.1,.2,1)', fill: 'backwards' }).onfinish = () => { node.style.zIndex = ''; };
  }

  /** Has my partner offered a die, so I have to answer with one of mine? */
  const answering = () => !!state.swap && state.swap.seat !== me;
  /** The piece I have to place before anything else, unless I am just busy with a card. */
  const bound = () => (state.held?.seat === me && !answering() && !asking ? state.held : null);
  /** The raised die is always one that I can use right now. */
  function settle() {
    if (bound() ? picked === HELD : picked !== HELD && mine.has(picked)) return;
    picked = bound() ? HELD : state.dice[me][0]?.id ?? 0; nudge = 0;
  }

  /** `lifted`: where the number of the intern was that somebody has just got. */
  function paintDice(fresh, e, from, lifted) {
    // on the panel
    for (const [id, s] of Object.entries(slots)) {
      const d = state.placed[id] ?? null, key = d && `${d.seat}:${d.die}:${d.value}:${d.by}`;
      if (s.key === key) continue;
      s.key = key;
      s.die?.node.remove(); s.die = null;
      if (!d) continue;
      s.die = createDie(0, `lp-die--set ${PIECE[d.by] ?? colour(d.seat)}`, d.by === 'intern' ? digit : undefined);
      s.well.append(s.die.node);
      const arrives = fresh && e.type === 'place' && e.slot === id;
      if (arrives && d.seat !== me && !calm.matches) { s.die.show(d.value, 'roll'); } else s.die.show(d.value);
      if (arrives) { travel(s.die.node, from, { lift: d.seat === me ? 0 : 26, ms: d.seat === me ? 190 : FLIGHT_MS + 120 }); again(s.node, 'is-hit', 700); }
    }
    // in my tray
    const { held } = state, pieceOf = (seat) => (held?.seat === seat ? [{ id: HELD, value: held.value, n: 0, kind: held.kind }] : []), all = [...state.dice[me], ...pieceOf(me)];
    for (const [id, die] of mine) { const d = all.find((x) => x.id === id); if (!d || (d.kind && die.key !== d.kind + d.value)) { die.node.remove(); mine.delete(id); } }
    for (const d of all) {
      let die = mine.get(d.id);
      const comes = !die, fell = fresh && (comes ? e.type === 'roll' || (d.kind && e.sky) : ['reroll', 'again'].includes(e.type) && die.n !== d.n);
      if (comes) {
        die = createDie(0, `lp-die--mine ${PIECE[d.kind] ?? colour(me)}`, d.kind === 'intern' ? digit : undefined);
        die.key = d.kind && d.kind + d.value;
        die.at = d.kind ? Math.max(0, places.findIndex((_, i) => !state.dice[me].some((x) => x.id === i))) : d.id; // another piece lies where a die has gone from
        die.node.setAttribute('role', 'button'); die.node.tabIndex = 0; die.node.dataset.testid = `die-${d.id}`; die.node.dataset.id = d.id;
        mine.set(d.id, die);
        places[die.at].append(die.node);
        if (d.kind && fresh && e.token) { die.show(d.value); travel(die.node, lifted); }
      }
      die.mark ??= el('span', { class: 'lp-mark', html: rerollSVG });
      if (!die.mark.isConnected) die.node.append(die.mark);
      die.face = d.value; die.n = d.n;
      if (fell && !calm.matches) die.show(d.value, 'roll', e.type === 'roll' ? d.id * 60 : 0);
    }
    settle();
    if (fresh && e.type !== 'place' && e.seat === me) nudge = 0;
    // on the partner's plate: how many are left, and nothing else, but for a piece that lies open anyway and a die on offer
    const left = new Set(state.dice[other].map((d) => d.id)), plate = plates[other].dice;
    if (!plate.childElementCount) render(plate, Array.from({ length: DICE }, () => el('span', { class: 'lp-nest' })));
    for (const [id, die] of theirs) if (!left.has(id)) { die.node.remove(); theirs.delete(id); }
    const made = [...left].filter((id) => !theirs.has(id));
    for (const id of made) { const die = createDie(0, `lp-die--closed ${colour(other)}`); theirs.set(id, die); plate.children[id].append(die.node); }
    for (const id of left) { const die = theirs.get(id), open = state.swap?.seat === other && state.swap.die === id ? state.swap.value : 0; if (die.value !== open) die.show(open, fresh && !calm.matches ? 'turn' : null); }
    for (const d of pieceOf(other)) {
      const die = createDie(0, `lp-die--open ${PIECE[d.kind]}`, d.kind === 'intern' ? digit : undefined);
      theirs.set(HELD, die); [...plate.children].find((nest) => !nest.firstChild)?.append(die.node);
      die.show(d.value, fresh && e.sky && !calm.matches ? 'roll' : null);
      if (fresh && e.token) travel(die.node, lifted);
    }
    // How many they rolled again is no secret, which ones is.
    if (fresh && !calm.matches) (e.type === 'roll' ? made : e.seat === other ? [...left].slice(0, e.type === 'reroll' ? e.count : e.type === 'again' ? 1 : 0) : []).forEach((id, i) => theirs.get(id).show(0, 'roll', i * 60));
    paintPicked();
  }

  /** The raised die, with the number it would be placed as. While I choose what to roll again, the marked ones are up instead. */
  function paintPicked() {
    const cupsFor = marks ? 0 : Math.abs(nudge);
    for (const [id, die] of mine) {
      const up = marks ? marks.has(id) : id === picked, shown = up && !marks ? clamp(die.face + nudge, 1, 6) : die.face;
      if (die.value !== shown) die.show(shown, die.value && !calm.matches ? 'turn' : null);
      die.node.classList.toggle('is-picked', up);
      die.node.setAttribute('aria-pressed', String(up));
      die.node.setAttribute('aria-label', `Die ${shown}`);
      die.node.dataset.cups = up ? cupsFor : 0;
    }
    const mayLeave = !marks && !asking && !state.swap && state.asked === null && state.phase === 'place' && waitsFor(state, me) && (state.held ? state.held.kind === 'intern' || stuck(state, me) : stuck(state, me));
    stand.style.setProperty('--at', mine.get(picked)?.at ?? 0);
    stand.hidden = !!marks || !!asking || answering() || mayLeave || !mine.has(picked);
    leave.hidden = !mayLeave;
    leave.textContent = state.held?.kind === 'intern' ? 'Leave it' : 'Put it aside';
    wrap.dataset.held = !!bound();
    cups.querySelectorAll('.lp-cup').forEach((c, i) => c.classList.toggle('is-used', i < state.coffee && i >= state.coffee - cupsFor));
  }

  function pick(id) {
    if (!mine.has(id)) return;
    if (marks) { if (id !== HELD && !marks.delete(id)) marks.add(id); paintChoice(); return; }
    if (picked === id) return;
    if (!!bound() !== (id === HELD)) return no(mine.get(id).node); // first the piece, then my dice again
    picked = id; nudge = 0; paintChoice();
  }

  /** One coffee more or less on the raised die. It is only drunk when the die is placed. */
  function sip(by) {
    const die = mine.get(picked), next = nudge + by;
    if (!die) return;
    if (Math.abs(next) > state.coffee || die.face + next < 1 || die.face + next > 6) return no(by < 0 ? less : more);
    nudge = next;
    paintPicked();
  }

  // ------------------------------------------------------------ my moves

  const no = (node) => { again(node, 'is-no'); api.sound(); };

  /** `aria-disabled` keeps the shell from answering a press with its click while nothing would come of it. */
  function wake(on) {
    awake = on;
    wrap.dataset.awake = on;
    arm();
  }
  function arm() { for (const node of [roll, ...Object.values(slots).map((s) => s.node)]) node.setAttribute('aria-disabled', String(!awake || !!marks || !!asking || (!!state && answering()))); }
  /** The panel stops taking dice: for `ms`, or until the next turn. */
  function rest(ms) {
    wake(false);
    clearTimeout(alarm); timers.delete(alarm);
    if (ms !== undefined) alarm = later(() => { sent = false; wake(true); paintTurn(); }, ms);
  }

  function send(action) {
    sent = true;
    if (action.type === 'place' || action.type === 'leave') rest(4000); else later(() => { sent = false; }, 700); // only matters if no answer ever comes
    api.dispatch(action);
  }

  /** @returns {boolean} whether the die went there */
  function tryPlace(id) {
    const die = mine.get(picked), node = slots[id]?.node;
    if (!node || state.over || sent) return false;
    if (waitsFor(state, me) && state.phase === 'place' && !awake) return false; // too soon after the partner's move: not meant for now
    const value = die ? die.face + nudge : 0;
    if (!die || marks || asking || state.swap || state.asked !== null || state.phase !== 'place' || !waitsFor(state, me) || Math.abs(nudge) > state.coffee || !accepts(state, me, id, value)) { no(node); return false; }
    send({ type: 'place', die: picked, slot: id, value });
    return true;
  }

  // A reroll is used by either of us at any time, and lets both roll again. So first I choose my dice, then my partner is asked for theirs.
  let opened = 0;
  function chooseAgain() {
    if (sent || state.asked === me) return; // whoever is asked answers with the button below the dice
    if (marks) { if (performance.now() - opened > 350) stopChoosing(); return; } // the second half of a double click must not close it again
    if (state.phase !== 'place' || state.over || state.asked !== null || state.swap || !state.rerolls || !state.dice.flat().length) return no(reroll);
    opened = performance.now();
    marks = new Set(); asking = null;
    paintChoice();
  }
  function stopChoosing() { marks = null; asking = null; paintChoice(); }

  /** A card works the same way: it opens the choice for the raised die, and the button says what would happen to it. */
  function useCard(card) {
    if (sent || !(card in USES)) return;
    if (asking === card) { if (performance.now() - opened > 350) stopChoosing(); return; }
    if (!canUse(state, me, card)) return no(hand.button(card));
    opened = performance.now();
    marks = null; asking = card; nudge = 0;
    paintChoice();
  }

  function decide() {
    const card = answering() ? 'together' : asking;
    if (sent || (!marks && !card) || ((state.asked === me || answering()) && !awake)) return;
    if (card) return mine.has(picked) && picked !== HELD ? send({ type: USES[card], die: picked }) : no(again_);
    if (state.asked !== me && !marks.size && !state.dice[other].length) return no(again_); // nobody would roll anything
    send({ type: 'reroll', dice: [...marks] });
  }

  /** The button under the dice says what it would do: roll those I marked, or none of them, or what a card does with the raised one. */
  function paintChoice() {
    settle();
    const card = answering() ? 'answer' : asking, value = mine.get(picked)?.face ?? 0;
    wrap.dataset.choosing = !!(marks || card); wrap.dataset.marking = !!marks;
    again_.hidden = !marks && !card;
    again_.classList.toggle('is-roll', !!(card || marks?.size));
    if (marks) again_.textContent = marks.size ? `Roll ${marks.size} again` : state.asked === me ? 'Keep all' : `Only ${api.players?.[other]?.name || 'my partner'}`;
    else if (card) again_.textContent = { anticipation: `Roll the ${value} again`, adaptation: `Turn ${value} into ${7 - value}`, together: `Offer the ${value}`, answer: `Give ${value} for ${state.swap?.value}` }[card];
    reroll.setAttribute('aria-pressed', String(!!marks));
    hand.paint(state, asking);
    arm(); paintPicked(); paintLegend();
  }

  // Dragging moves the die itself. It counts as dropped on the slot under the pointer, or else on the nearest one it covers.
  function slotAt(x, y, node) {
    const under = document.elementsFromPoint(x, y).map((n) => n.closest?.('.lp-slot')).find(Boolean);
    if (under) return under.dataset.slot;
    const b = box(node), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    const near = Object.entries(slots).map(([id, s]) => { const r = box(s.well); return [Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy) / r.width, id]; }).sort((a, b2) => a[0] - b2[0])[0];
    return near[0] < .8 ? near[1] : null;
  }
  function onDown(ev) {
    const node = ev.target.closest?.('.lp-die--mine');
    if (!node || ev.button > 0 || drag) return;
    pick(Number(node.dataset.id));
    if (marks || asking || answering() || Number(node.dataset.id) !== picked) return;
    drag = { id: Number(node.dataset.id), node, x: ev.clientX, y: ev.clientY, pointer: ev.pointerId, lift: ev.pointerType === 'touch' ? 34 : 0, moved: false, over: null };
    try { node.setPointerCapture(ev.pointerId); } catch { /* the pointer is gone already */ }
  }
  function onMove(ev) {
    if (!drag || ev.pointerId !== drag.pointer) return;
    const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_PX) return;
    if (!drag.moved) {
      drag.moved = true; drag.node.classList.add('is-dragged'); wrap.classList.add('is-dragging');
      try { wrap.setPointerCapture(ev.pointerId); } catch { /* the pointer is gone already */ } // so the end of a drag is no click on the die
    }
    drag.node.style.translate = `${dx}px ${dy - drag.lift}px`;
    const over = slotAt(ev.clientX, ev.clientY - drag.lift, drag.node);
    if (over !== drag.over) { slots[drag.over]?.node.classList.remove('is-over'); slots[over]?.node.classList.add('is-over'); drag.over = over; }
  }
  function onUp(ev) {
    if (!drag || ev.pointerId !== drag.pointer) return;
    const { node, moved, over } = drag;
    slots[over]?.node.classList.remove('is-over');
    drag = null;
    if (!moved) return;
    wrap.classList.remove('is-dragging');
    const free = !sent, { n } = state.last;
    if (ev.type === 'pointerup' && over) slots[over].node.click(); // a drop is a click on the slot, so the shell answers it like one
    const placed = free && (sent || state.last.n > n);
    if (placed && !calm.matches) { later(() => { node.classList.remove('is-dragged'); node.style.translate = ''; }, 1500); return; } // it stays there until the answer comes
    const was = node.style.translate;
    node.classList.remove('is-dragged'); node.style.translate = '';
    if (was && !calm.matches) node.animate([{ translate: was }, { translate: '0 0' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }

  // ------------------------------------------------------------ whose turn

  /** While the cards are chosen, everybody who has not marked enough of them, and both if they have marked different ones. */
  const chooses = (s, seat) => { const most = FLIGHTS[s.flight].cards; return s.marks[seat].length < most || s.marks[1 - seat].length === most; };
  const waitsFor = (s, seat) => !s.over && (s.phase === 'cards' ? chooses(s, seat) : s.phase === 'roll' ? !s.rolled[seat] : s.asked !== null ? s.asked === seat : s.swap ? s.swap.seat !== seat : (s.held?.seat ?? s.turn) === seat);

  function paintLegend() {
    if (!state || state.over) return;
    const who = api.players?.[other]?.name || 'Partner', what = state.phase === 'roll' ? 'roll' : state.asked !== null || state.swap ? 'choice' : 'turn';
    const say = (text, short = text) => { legend.textContent = text; if (legend.scrollWidth > legend.clientWidth) legend.textContent = short; }; // a long name on a narrow glass
    if (marks) say('Roll again?');
    else if (asking) say(CARD_TEXTS[asking][0]);
    else if (answering()) say(`${who} offers ${state.swap.value}`, `They offer ${state.swap.value}`);
    else if (waitsFor(state, me)) say('Your turn');
    else say(`${who}'s ${what}`, `Their ${what}`);
  }

  /** The minute of a round against the clock. It runs on the host's clock and never stands still; whoever sees it end first says so. */
  let rang = -1e9;
  function tick() {
    if (!state || !hasBoard(state, 'clock') || state.over) { clock.hidden = true; return; }
    const left = state.deadline === null ? ROUND_MS : clamp(state.deadline - api.now(), 0, ROUND_MS), seconds = Math.ceil(left / 1000), text = String(seconds);
    clock.hidden = false;
    clock.classList.toggle('is-late', seconds <= 10); clock.classList.toggle('is-still', state.deadline === null);
    if (clock.textContent !== text) { clock.textContent = text; if (state.deadline !== null && (seconds === 10 || (seconds < 4 && seconds > 0))) api.sound('tick'); }
    if (left <= 0 && performance.now() - rang > 390) { rang = performance.now(); api.dispatch({ type: 'time' }); }
  }
  const ticking = setInterval(tick, 200);

  /** The light of the cockpit goes to whoever has to act: legend and dice for me, and the panel on that player's side. */
  function paintTurn() {
    const rolling = state.phase === 'roll', over = !!state.over, wait = waitsFor(state, me);
    wrap.dataset.turn = over ? 'over' : wait ? 'me' : 'partner';
    wrap.dataset.phase = over ? 'over' : state.phase;
    roll.hidden = !rolling || !wait;
    paintLegend();
    for (const p of plates) {
      const role = roleOf(state, p.seat), plate = part(banks[role], '.lp-plate');
      if (p.name.parentElement !== plate) render(plate, p.name, p.role, p.seat === other ? p.dice : null);
      p.name.textContent = api.players?.[p.seat]?.name ?? '';
      p.role.textContent = ROLE[role];
      const on = waitsFor(state, p.seat);
      banks[role].classList.toggle('is-turn', on);
      root.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat: p.seat, mark: on ? 'turn' : null, label: on ? (rolling ? 'to roll' : state.phase === 'cards' || state.asked !== null || state.swap ? 'to choose' : p.seat === me ? 'your turn' : 'their turn') : '' } }));
    }
    paintNews();
  }

  function paintNews() {
    const came = state.phase === 'roll' && !state.rolled.some(Boolean) && state.arrivals.length && fallen >= state.arrivals.length && !coming.length;
    render(news, state.over?.won || state.phase === 'cards' ? null : (came ? newcomers() : words(state.last)) || null); // after a landing nothing hangs in front of the airport
  }

  // ------------------------------------------------------------ the world outside

  const swing = (tilt) => { const c = part(glass, '.lp-charm'); if (c) c.style.transform = `rotate(${-tilt * BANK}deg)`; };
  const where = (s) => scene.pose({ togo: airportSpace(s) - s.pos, alt: altitude(s), tilt: clamp(s.tilt, -MAX_TILT, MAX_TILT), space: s.pos });

  /** @returns {number} how long it takes until the plane is where it belongs, in ms */
  function look(before, e, fresh) {
    if (!fresh) { scene.traffic(planesAt()); scene.jump({ open: 0, ...where(state) }); swing(state.tilt); return 0; }
    const wait = e.type === 'place' ? FLIGHT_MS + 60 : 0, steps = [];
    if (kindOf(e) === 'radio') later(() => scene.traffic(planesAt(), true), wait);
    // First what the die did at this altitude, then the descent into the next round.
    const there = { ...state, round: before.round }, moved = state.pos - before.pos;
    if (state.tilt !== before.tilt) { steps.push({ to: where(there), ms: 950, ease: 'inOut' }); later(() => swing(state.tilt), wait); }
    else if (moved > 0) steps.push({ to: where(there), ms: 750 + 550 * moved, ease: 'inOut' });
    if (state.round !== before.round) steps.push({ to: where(state), ms: 1300, ease: 'inOut' });
    if (steps.length) later(() => scene.fly(steps), wait);
    return wait + steps.reduce((sum, step) => sum + step.ms, 0);
  }

  // ------------------------------------------------------------ sounds and sparks

  function effects(before, e) {
    const kind = kindOf(e), works = e.on || ['radio', 'fuel', 'intern'].includes(kind); // not if the switch was on already or the cups were full
    if ((e.type === 'roll' && (state.phase === 'place' || !hasBoard(state, 'clock'))) || (e.type === 'reroll' && e.count) || e.type === 'again') api.sound('dice');
    if (e.type === 'flip' || e.type === 'swap') api.sound('swap');
    if (e.type === 'time' && !state.over) api.sound('bell');
    const card = Object.keys(USES).find((c) => USES[c] === e.type) ?? (e.gain && (kind === 'axis' ? 'control' : 'mastery'));
    if (card) hand.flash(card);
    if (kind) later(() => {
      if (works && SOUNDS[kind]) api.sound(SOUNDS[kind]);
      if (e.gain === 'coffee' || e.gain === 'reroll') api.sound(e.gain === 'coffee' ? 'pour' : 'clink');
      if (e.gain === 'reroll') again(reroll, 'is-firing', 1300);
      if (e.sky) { api.sound('dice'); hand.flash('synchronisation'); }
      const { node } = slots[e.slot];
      if (kind === 'radio') again(node, 'is-calling', 1300);
      if (e.speed !== null) for (const id of ['engine-p', 'engine-c']) again(slots[id].node, 'is-spinning', 1500);
    }, FLIGHT_MS - 60);
  }

  function spark(x, y, cls, dx, dy, ms, delay = 0) {
    if (calm.matches) return;
    const node = el('i', { class: `lp-spark ${cls}`, style: { left: `${x}px`, top: `${y}px` } });
    fx.append(node);
    const a = node.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(${cls === 'is-smoke' ? 3.4 : .2})`, opacity: 0 }], { duration: ms, delay, easing: 'cubic-bezier(.15,.6,.4,1)', fill: 'both' });
    a.onfinish = a.oncancel = () => node.remove();
  }

  // ------------------------------------------------------------ the end

  const mark = (cls) => { shade.classList.add(cls); if (cls === 'is-hit') wrap.classList.add('was-hit'); };
  /** Panel down, the whole view free, then what happened. At the end the panel comes back with everything as it was. */
  function finale(before) {
    const { reason } = state.over, end = ENDINGS[reason];
    wrap.classList.add('is-cinema');
    wrap.dataset.ending = reason;
    const stage = {
      state, tilt: state.tilt, W: wrap.clientWidth, H: wrap.clientHeight, sound: api.sound,
      mark, swing,
      sparks(n, side = 0) { const { W, H } = stage; for (let i = 0; i < n; i++) spark(W * (.5 + side * .42 + (Math.random() - .5) * (side ? .2 : .9)), H * (.95 + Math.random() * .05), 'is-hot', (Math.random() - .5) * 260, -60 - Math.random() * H * .4, 500 + Math.random() * 500, Math.random() * 500); },
      smoke() { const { W, H } = stage; for (const s of [-1, 1]) for (let i = 0; i < 6; i++) spark(W * (.5 + s * (.3 + Math.random() * .2)), H * 1.01, 'is-smoke', s * (40 + Math.random() * 120), -30 - Math.random() * 90, 900 + Math.random() * 500, Math.random() * 240); },
    };
    const steps = end.steps(stage);
    if (state.pos !== before.pos) steps.unshift({ to: where({ ...state, round: before.round }), ms: 800, ease: 'in' }); // the plane still moved before it went wrong
    scene.fly([...steps, { to: {}, ms: 350, then: () => { wrap.classList.remove('is-cinema'); scene.fly([{ to: { open: 0 }, ms: 650 }]); result(true); } }]);
  }

  function still() {
    const { reason } = state.over;
    wrap.dataset.ending = reason;
    scene.traffic(state.traffic);
    scene.jump({ ...where(state), ...ENDINGS[reason].still({ state, tilt: state.tilt, mark }), open: 0 });
  }

  function result(aloud) {
    if (shownResult || !state.over) return;
    shownResult = true;
    const { title, line } = ENDINGS[state.over.reason];
    if (aloud) api.sound(state.over.won ? 'win' : 'lose');
    if (state.over.won) logLanding(state.flight);
    api.result({ tone: state.over.won ? 'win' : 'lose', title, subtitle: typeof line === 'function' ? line(state) : line });
  }

  // ------------------------------------------------------------ lifecycle

  function update(raw, info = {}) {
    const before = state, next = vet(raw), e = next.last, moved = !before || e.n !== before.last.n;
    if (before && next.flight !== before.flight) return; // a match is one flight, and this cockpit was built for it
    const fresh = !info.initial && !!before && e.n > before.last.n;
    let from = null, lifted = null;
    if (fresh && e.type === 'place') { from = box((e.seat === me ? mine : theirs).get(e.die)?.node); if (e.token) lifted = boards.token(e.token); }
    state = next;
    if (!scene) { scene = createScene(FLIGHTS[state.flight].code, calm); world.append(scene.node); fitOut(); }
    // The traffic dice of a new round are seen falling, also those of the very first one.
    const departs = fresh && before.phase === 'cards' && state.phase !== 'cards'; // both have marked the same cards
    const begins = !calm.matches && state.arrivals.length > 0 && !state.over && (fresh ? state.round !== before.round || departs : !before && e.type === 'setup');
    if (departs) api.sound('card');
    if (begins) { fallen = 0; coming = state.arrivals.flatMap((a) => (a.space === null ? [] : [a.space])); }
    else if (!fresh || state.round !== before.round || departs) { falls++; fallen = state.arrivals.length; coming = []; }
    if (moved) {
      sent = false;
      if (!waitsFor(state, me)) rest();
      else if (!awake || state.phase !== before.phase || state.asked !== before.asked || !state.swap !== !before.swap) rest(WAKE_MS); // a reroll or roll of the partner in my turn does not put me to sleep again
    } else if (sent && !info.pending) { sent = false; rest(0); }
    if (drag && (state.asked !== null || state.swap || !(drag.id === HELD ? state.held?.seat === me : state.dice[me].some((d) => d.id === drag.id)))) { drag.node.classList.remove('is-dragged'); drag.node.style.translate = ''; slots[drag.over]?.node.classList.remove('is-over'); drag = null; wrap.classList.remove('is-dragging'); }
    if (state.asked === me) marks ??= new Set(); // the dice I had marked myself just then stay marked
    else if (marks && (state.phase !== 'place' || state.asked !== null || !state.rerolls || (moved && e.type === 'reroll' && e.seat === me))) marks = null;
    if (asking && (marks || !canUse(state, me, asking) || (moved && e.seat === me))) asking = null;
    if (marks) marks = new Set([...marks].filter((id) => state.dice[me].some((d) => d.id === id)));
    wrap.classList.toggle('is-calm', !fresh);
    paintDice(fresh, e, from, lifted); paintPanel(fresh); paintStrip(fresh); table.paint(state); paintTurn(); paintChoice(); tick();
    resize(); // the strip is higher on a flight with curves
    if (fresh) effects(before, e);
    tips.refresh();
    if (!state.over) { const ms = look(before, e, fresh); if (begins) fall(fresh ? Math.max(ms - 350, 0) : 900); return; }
    if (!fresh || calm.matches) { look(before, e, false); still(); later(() => result(fresh), 0); return; }
    if (shownResult || wrap.classList.contains('is-cinema')) return;
    later(() => { if (state.over) finale(before); }, touchdown(state) ? 900 : 700);
  }

  const onKey = (ev) => {
    if (ev.key === 'Escape') { if (tips.isOpen) tips.close(); else if (asking || (marks && state.asked !== me)) stopChoosing(); return; }
    const node = ev.target.closest?.('.lp-die--mine');
    if (node && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); pick(Number(node.dataset.id)); node.click(); } // for the shell's answer
  };
  wrap.addEventListener('keydown', onKey);
  wrap.addEventListener('pointerdown', (ev) => { pressed = !(state?.phase === 'place' && waitsFor(state, me) && !awake); onDown(ev); }, true);
  wrap.addEventListener('pointermove', onMove);
  wrap.addEventListener('pointerup', onUp);
  wrap.addEventListener('pointercancel', onUp);
  const offPlayers = api.onPlayers(() => { if (state) paintTurn(); });

  return {
    update,
    destroy() {
      dead = true;
      offPlayers?.();
      observer.disconnect();
      tips.stop();
      scene?.destroy();
      timers.forEach(clearTimeout); clearInterval(ticking);
      wrap.remove();
    },
  };
}
