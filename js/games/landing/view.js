// The cockpit: windscreen on top, the shared panel below it, my dice at the bottom. Pilot's slots on the left, co-pilot's on the right,
// on both screens. The view only ever knows what view(state, seat) reveals. One gesture places a die.
import { clamp, el, render } from '../../core/dom.js';
import {
  AIRPORTS, DICE, LAST_ROUND, MAX_COFFEE, MAX_TILT, SLOTS, accepts, airportSpace, altitude, brakePower, holdUpTo, oneUpTo, roleOf, starterOf,
} from './logic.js';
import {
  TILT_STEP, airportSVG, axisDialSVG, charmSVG, crackSVG, cupSVG, fanSVG, gearSVG, leverSVG, planeTopSVG, rerollSVG, speedDialSVG, speedMarks, wavesSVG, wingSVG, yokeSVG,
} from './art.js';
import { createDie } from './dice.js';
import { ENDINGS, touchdown } from './endings.js';
import { BANK, createScene } from './scene.js';
import { vet } from './vet.js';

/** The panel wakes up this long after the turn becomes mine: a click aimed at the moment before must not cost a die. */
const WAKE_MS = 300;
const FLIGHT_MS = 300; // a die on its way to its slot
const DRAG_PX = 6;

const ROLE = { pilot: 'Pilot', copilot: 'Co-pilot' };
const GROUPS = { axis: 'Axis', engine: 'Engines', gear: 'Gear', brakes: 'Brakes', flaps: 'Flaps', radio: 'Radio', coffee: 'Coffee' };
/** What an instrument says when a die works it. Axis and engines leave it at the shell's click. */
const SOUNDS = { gear: 'toggle', flaps: 'toggle', brakes: 'toggle', radio: 'radio', coffee: 'pour' };
const feet = (thousands) => (thousands ? `${thousands}000` : '0');

export function mount(root, api) {
  const me = api.seat, other = api.other;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let state = null;
  let picked = 0;      // id of my raised die
  let nudge = 0;       // coffee I am about to spend on it: minus or plus
  let awake = false;   // the panel takes my dice
  let pressed = false; // it already did when the current press began
  let sent = false;    // an action of mine is on its way
  let drag = null;     // { id, node, x, y, dx, dy, moved }
  let alarm = 0, shownResult = false, dead = false;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!dead) fn(); }, ms); timers.add(t); return t; };
  const name = (seat) => { const full = api.players?.[seat]?.name || 'Partner'; return seat === me ? 'You' : full.length > 11 ? `${full.slice(0, 9)}…` : full; };
  const again = (node, cls, ms = 420) => { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); later(() => node.classList.remove(cls), ms); };

  // ------------------------------------------------------------ skeleton

  const slots = {}; // id -> { node, well, die }
  function makeSlot(id, back = '', sign = '') {
    const { kind, takes, role } = SLOTS[id], switchy = kind === 'gear' || kind === 'flaps' || kind === 'brakes';
    const well = el('span', { class: 'lp-well' }, takes && el('span', { class: 'lp-print' }, takes.map((n) => el('b', {}, String(n)))), sign && el('span', { class: 'lp-sign', html: sign }), switchy && el('span', { class: 'lp-flip', html: leverSVG }));
    const node = el('button', { class: `lp-slot lp-slot--${kind}`, type: 'button', 'data-slot': id, 'data-testid': `slot-${id}`, 'data-role': role ?? 'both', onclick: (ev) => { if (!ev.detail || pressed) tryPlace(id); } },
      back && el('span', { class: 'lp-behind', html: back }), switchy && el('i', { class: 'lp-led' }), well);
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
    pilot: bank('pilot', group('gear', 'gear', makeSlot('gear-1'), makeSlot('gear-2'), makeSlot('gear-3')), legs,
      group('brakes', 'brakes', makeSlot('brakes-1'), makeSlot('brakes-2'), makeSlot('brakes-3')), group('radio', 'radio-p', makeSlot('radio-p', '', wavesSVG))),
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
  const reroll = el('button', { class: 'lp-reroll', type: 'button', 'data-testid': 'reroll', onclick: rollAgain }, el('span', { html: rerollSVG }), rerollCount);
  const tray = el('section', { class: 'lp-tray', 'aria-label': 'Your dice', 'data-testid': 'tray' }, legend, el('div', { class: 'lp-dice' }, places, stand, roll), reroll);

  const panel = el('div', { class: 'lp-panel' }, strip, banks.pilot,
    el('div', { class: 'lp-centre' },
      el('div', { class: 'lp-gauges' }, group('axis', 'axis', makeSlot('axis-p', yokeSVG), axisDial, makeSlot('axis-c', yokeSVG)), group('engine', 'engine', makeSlot('engine-p', fanSVG), speedDial, makeSlot('engine-c', fanSVG))),
      el('div', { class: 'lp-console' }, tray, el('section', { class: 'lp-group lp-group--coffee', 'aria-label': GROUPS.coffee }, el('h3', { class: 'lp-label' }, GROUPS.coffee, cups), el('div', { class: 'lp-row' }, makeSlot('coffee-1', '', cupSVG), makeSlot('coffee-2', '', cupSVG), makeSlot('coffee-3', '', cupSVG))),
        el('div', { class: 'lp-dock', 'data-result-dock': '' }))), // at the end the result goes where the dice were, so the whole panel stays in view
    banks.copilot);
  const shade = el('div', { class: 'lp-shade', 'aria-hidden': 'true', html: crackSVG }), fx = el('div', { class: 'lp-fx', 'aria-hidden': 'true' });
  const wrap = el('div', { class: 'g-landing lp' }, world, shade, glass, el('div', { class: 'lp-hud' }, ladder, news), panel, fx);
  root.append(wrap);

  let scene = null; // needs the airport, so it comes with the first state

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
  let size = '';
  function resize() {
    const W = wrap.clientWidth, H = wrap.clientHeight, low = panel.offsetTop + strip.offsetHeight * .4;
    if (!W || !H || !scene || size === `${W},${H},${low}`) return;
    size = `${W},${H},${low}`;
    scene.resize(W, H, low);
    paintGlass(W, H, low);
    paintLegend();
    const rung = clamp((panel.offsetTop - ladder.offsetTop - 10) / rungs.length, 8, 29); // the whole altimeter fits in the window
    wrap.style.setProperty('--rung', `${rung.toFixed(1)}px`);
    ladder.classList.toggle('is-tight', rung < 15);
    swing(state?.tilt ?? 0);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(wrap); observer.observe(panel);

  // ------------------------------------------------------------ words

  const kindOf = (e) => (e.type === 'place' && e.slot ? SLOTS[e.slot].kind : '');

  /** One event in as few words as possible. Names are untrusted, so this only ever ends up in text nodes. */
  function words(e) {
    const who = name(e.seat);
    switch (e.type) {
      case 'roll': return `${who} rolled`;
      case 'reroll': return `${who} rolled a die again`;
      case 'place': {
        const kind = kindOf(e);
        if (kind === 'axis') return `${who} put ${e.value} on the axis`;
        if (kind === 'engine') return e.speed ? `Speed ${e.speed}` : `${who} put ${e.value} on the engines`;
        if (kind === 'radio') return `${who} radioed ${e.value}`;
        if (kind === 'coffee') return `${who} made coffee`;
        const done = kind === 'gear' ? state.gear.filter(Boolean).length : state[kind];
        return kind ? `${GROUPS[kind]} ${done} of ${kind === 'flaps' ? 4 : 3}` : '';
      }
      default: return '';
    }
  }

  // ------------------------------------------------------------ the panel

  const part = (box, query) => box.querySelector(query);

  function paintPanel() {
    const { pilot, tilt, speed, flaps, brakes, gear } = state;
    wrap.style.setProperty('--pilot', `var(--p${pilot})`);
    wrap.style.setProperty('--copilot', `var(--p${1 - pilot})`);
    wrap.dataset.role = roleOf(state, me);
    const final = state.round === LAST_ROUND;
    wrap.classList.toggle('is-final', final);

    // switches and what they do
    for (const [id, s] of Object.entries(slots)) {
      const { kind, step } = SLOTS[id];
      const on = kind === 'gear' ? gear[step] : kind === 'flaps' ? step < flaps : kind === 'brakes' ? step < brakes : false;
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
    axisDial.setAttribute('aria-label', tilt ? `Tilted ${Math.abs(tilt)} to the ${tilt < 0 ? 'left' : 'right'}` : 'Level');

    // speed
    const hold = holdUpTo(state), one = oneUpTo(state), stop = brakePower(state);
    const { zones, turns } = speedMarks({ hold, one, stop, speed });
    for (const [cls, dashes] of Object.entries(zones)) speedDial.querySelectorAll(`.${cls}`).forEach((z) => Object.assign(z.style, dashes));
    for (const [cls, deg] of Object.entries(turns)) part(speedDial, `.${cls}`).style.transform = `rotate(${deg}deg)`;
    speedDial.querySelectorAll('.dot').forEach((d) => d.classList.toggle('is-off', Number(d.dataset.speed) > hold));
    part(speedDial, '.readout').textContent = speed ?? '';
    speedDial.setAttribute('aria-label', `${speed === null ? 'No speed yet' : `Speed ${speed}`}. ${final ? `Has to be below ${stop}` : `Stays up to ${hold}, one space up to ${one}`}`);

    cups.querySelectorAll('.lp-cup').forEach((c, i) => c.classList.toggle('is-full', i < state.coffee));
    cups.setAttribute('aria-label', `${state.coffee} coffees`);
    reroll.classList.toggle('is-empty', !state.rerolls && !state.again[me].length);
    rerollCount.textContent = state.rerolls;
    reroll.setAttribute('aria-label', `Roll the raised die again, ${state.rerolls} left`);
    ladder.setAttribute('aria-label', `${feet(altitude(state))} ft`);
    const gains = AIRPORTS[state.airport].rerolls;
    rungs.forEach((r, round) => {
      r.classList.toggle('is-now', round === state.round); r.classList.toggle('is-past', round < state.round);
      r.dataset.starter = starterOf(state, round) === pilot ? 'pilot' : 'copilot';
      const mark = r.lastChild; if (gains.includes(LAST_ROUND - round) !== !!mark.firstChild) mark.innerHTML = mark.firstChild ? '' : rerollSVG;
    });
  }

  let stripKey = '';
  function paintStrip(fresh) {
    const { traffic: spaces, pos } = state, end = airportSpace(state);
    if (stripKey !== `${spaces.length}`) {
      stripKey = `${spaces.length}`;
      strip.style.setProperty('--n', spaces.length);
      render(numbers, spaces.map((_, i) => el('span', {}, i < 6 ? String(i + 1) : '')));
      render(lane, spaces.map((_, i) => el('span', { class: 'lp-space', 'data-space': i, html: i === end ? airportSVG : '' })));
    }
    [...numbers.children].forEach((n, i) => n.classList.toggle('is-beyond', i > end - pos)); // nothing to radio behind the airport
    lane.style.transform = `translateX(${(-100 * pos) / spaces.length}%)`;
    spaces.forEach((n, i) => {
      const box = lane.children[i], have = [...box.querySelectorAll('.lp-plane:not(.is-leaving)')];
      box.classList.toggle('is-past', i < pos);
      for (let k = have.length; k < n; k++) box.insertAdjacentHTML('beforeend', planeTopSVG);
      have.slice(n).forEach((p) => { if (!fresh || calm.matches) return p.remove(); p.classList.add('is-leaving'); later(() => p.remove(), 900); });
      box.dataset.planes = n;
    });
    const ahead = spaces.slice(pos).flatMap((n, i) => (n ? [`${n} at ${i + 1}`] : []));
    strip.setAttribute('aria-label', `Airport ${end - pos} spaces ahead. Planes: ${ahead.length ? ahead.join(', ') : 'none'}.`);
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

  function paintDice(fresh, e, from) {
    // on the panel
    for (const [id, s] of Object.entries(slots)) {
      const d = state.placed[id] ?? null, key = d && `${d.seat}:${d.die}:${d.value}`;
      if (s.key === key) continue;
      s.key = key;
      s.die?.node.remove(); s.die = null;
      if (!d) continue;
      s.die = createDie(0, `lp-die--set ${colour(d.seat)}`);
      s.well.append(s.die.node);
      const arrives = fresh && e.type === 'place' && e.slot === id;
      if (arrives && d.seat !== me && !calm.matches) { s.die.show(d.value, 'roll'); } else s.die.show(d.value);
      if (arrives) { travel(s.die.node, from, { lift: d.seat === me ? 0 : 26, ms: d.seat === me ? 190 : FLIGHT_MS + 120 }); again(s.node, 'is-hit', 700); }
    }
    // in my tray
    const hand = state.dice[me], keep = new Set(hand.map((d) => d.id));
    for (const [id, die] of mine) if (!keep.has(id)) { die.node.remove(); mine.delete(id); }
    for (const d of hand) {
      let die = mine.get(d.id);
      const fell = fresh && (e.type === 'roll' || (e.type === 'reroll' && e.die === d.id)) && e.seat === me;
      if (!die) {
        die = createDie(0, `lp-die--mine ${colour(me)}`);
        die.node.setAttribute('role', 'button'); die.node.tabIndex = 0; die.node.dataset.testid = `die-${d.id}`; die.node.dataset.id = d.id;
        mine.set(d.id, die);
        places[d.id].append(die.node);
      }
      die.again ??= el('span', { class: 'lp-free', html: rerollSVG });
      if (!die.again.isConnected) die.node.append(die.again);
      die.node.classList.toggle('is-free', state.again[me].includes(d.id));
      die.face = d.value;
      if (fell && !calm.matches) die.show(d.value, 'roll', e.type === 'roll' ? d.id * 60 : 0);
    }
    if (!keep.has(picked)) { picked = hand[0]?.id ?? 0; nudge = 0; }
    if (fresh && e.type === 'reroll' && e.seat === me) nudge = 0;
    // on the partner's plate: how many are left, nothing else
    const left = new Set(state.dice[other].map((d) => d.id)), plate = plates[other].dice;
    if (!plate.childElementCount) render(plate, Array.from({ length: DICE }, () => el('span', { class: 'lp-nest' })));
    for (const [id, die] of theirs) if (!left.has(id)) { die.node.remove(); theirs.delete(id); }
    for (const id of left) {
      if (!theirs.has(id)) { const die = createDie(0, `lp-die--closed ${colour(other)}`); theirs.set(id, die); plate.children[id].append(die.node); }
      if (fresh && e.seat === other && !calm.matches && (e.type === 'roll' || (e.type === 'reroll' && e.die === id))) theirs.get(id).show(0, 'roll', e.type === 'roll' ? id * 60 : 0);
    }
    paintPicked();
  }

  /** The raised die, with the number it would be placed as. */
  function paintPicked() {
    const cupsFor = Math.abs(nudge);
    for (const [id, die] of mine) {
      const up = id === picked, shown = up ? clamp(die.face + nudge, 1, 6) : die.face;
      if (die.value !== shown) die.show(shown, die.value && !calm.matches ? 'turn' : null);
      die.node.classList.toggle('is-picked', up);
      die.node.setAttribute('aria-pressed', String(up));
      die.node.setAttribute('aria-label', `Die ${shown}`);
      die.node.dataset.cups = up ? cupsFor : 0;
    }
    stand.style.setProperty('--at', picked);
    stand.hidden = !mine.has(picked);
    cups.querySelectorAll('.lp-cup').forEach((c, i) => c.classList.toggle('is-used', i < state.coffee && i >= state.coffee - cupsFor));
  }

  function pick(id) { if (picked === id || !mine.has(id)) return; picked = id; nudge = 0; paintPicked(); }

  /** One coffee more or less on the raised die. It is only drunk when the die is placed. */
  function sip(by) {
    const die = mine.get(picked), next = nudge + by;
    if (!die) return;
    if (Math.abs(next) > state.coffee || die.face + next < 1 || die.face + next > 6) return no(by < 0 ? less : more);
    nudge = next;
    paintPicked();
  }

  // ------------------------------------------------------------ my moves

  const no = (node) => { again(node, 'is-no'); api.sound('error'); };

  /** `aria-disabled` keeps the shell from answering a press with its click while nothing would come of it. */
  function wake(on) {
    awake = on;
    wrap.dataset.awake = on;
    for (const node of [roll, ...Object.values(slots).map((s) => s.node)]) node.setAttribute('aria-disabled', String(!on));
  }
  /** The panel stops taking dice: for `ms`, or until the next turn. */
  function rest(ms) {
    wake(false);
    clearTimeout(alarm); timers.delete(alarm);
    if (ms !== undefined) alarm = later(() => { sent = false; wake(true); paintTurn(); }, ms);
  }

  function send(action) {
    sent = true;
    if (action.type === 'place') rest(4000); else later(() => { sent = false; }, 700); // only matters if no answer ever comes
    api.dispatch(action);
  }

  /** @returns {boolean} whether the die went there */
  function tryPlace(id) {
    const die = mine.get(picked), node = slots[id]?.node;
    if (!node || state.over || sent) return false;
    if (state.turn === me && state.phase === 'place' && !awake) return false; // too soon after the partner's move: not meant for now
    const value = die ? die.face + nudge : 0;
    if (!die || state.phase !== 'place' || state.turn !== me || Math.abs(nudge) > state.coffee || !accepts(state, me, id, value)) { no(node); return false; }
    send({ type: 'place', die: picked, slot: id, value });
    return true;
  }

  function rollAgain() {
    const die = mine.get(picked);
    if (sent || performance.now() < die?.rolling) return; // the second half of a double click must not cost a second reroll
    if (!die || state.phase !== 'place' || state.over || !(state.rerolls || state.again[me].includes(picked))) return no(reroll);
    die.rolling = performance.now() + 700;
    send({ type: 'reroll', die: picked });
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

  const waitsFor = (s, seat) => !s.over && (s.phase === 'roll' ? !s.rolled[seat] : s.turn === seat);

  function paintLegend() {
    if (!state || state.over) return;
    const what = state.phase === 'roll' ? 'roll' : 'turn';
    if (waitsFor(state, me)) { legend.textContent = 'Your turn'; return; }
    legend.textContent = `${api.players?.[other]?.name || 'Partner'}'s ${what}`;
    if (legend.scrollWidth > legend.clientWidth) legend.textContent = `Their ${what}`; // a long name on a narrow glass
  }

  /** The light of the cockpit goes to whoever has to act: legend and dice for me, and the panel on that player's side. */
  function paintTurn() {
    const rolling = state.phase === 'roll', over = !!state.over, wait = waitsFor(state, me);
    wrap.dataset.turn = over ? 'over' : wait ? 'me' : 'partner';
    wrap.dataset.phase = over ? 'over' : rolling ? 'roll' : 'place';
    roll.hidden = !rolling || !wait;
    paintLegend();
    for (const p of plates) {
      const role = roleOf(state, p.seat), plate = part(banks[role], '.lp-plate');
      if (p.name.parentElement !== plate) render(plate, p.name, p.role, p.seat === other ? p.dice : null);
      p.name.textContent = api.players?.[p.seat]?.name ?? '';
      p.role.textContent = ROLE[role];
      const on = waitsFor(state, p.seat);
      banks[role].classList.toggle('is-turn', on);
      root.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat: p.seat, mark: on ? 'turn' : null, label: on ? (rolling ? 'to roll' : p.seat === me ? 'your turn' : 'their turn') : '' } }));
    }
    news.textContent = state.over?.won ? '' : words(state.last); // after a landing nothing hangs in front of the airport
  }

  // ------------------------------------------------------------ the world outside

  const swing = (tilt) => { const c = part(glass, '.lp-charm'); if (c) c.style.transform = `rotate(${-tilt * BANK}deg)`; };
  const where = (s) => scene.pose({ togo: airportSpace(s) - s.pos, alt: altitude(s), tilt: clamp(s.tilt, -MAX_TILT, MAX_TILT), space: s.pos });

  function look(before, e, fresh) {
    if (!fresh) { scene.traffic(state.traffic); scene.jump({ open: 0, ...where(state) }); swing(state.tilt); return; }
    const wait = e.type === 'place' ? FLIGHT_MS + 60 : 0, steps = [];
    if (kindOf(e) === 'radio') later(() => scene.traffic(state.traffic, true), wait);
    // First what the die did at this altitude, then the descent into the next round.
    const there = { ...state, round: before.round }, moved = state.pos - before.pos;
    if (state.tilt !== before.tilt) { steps.push({ to: where(there), ms: 950, ease: 'inOut' }); later(() => swing(state.tilt), wait); }
    else if (moved > 0) steps.push({ to: where(there), ms: 750 + 550 * moved, ease: 'inOut' });
    if (state.round !== before.round) steps.push({ to: where(state), ms: 1300, ease: 'inOut' });
    if (steps.length) later(() => scene.fly(steps), wait);
  }

  // ------------------------------------------------------------ sounds and sparks

  function effects(before, e) {
    const kind = kindOf(e), works = e.on || kind === 'radio'; // not if the switch was on already or the cups were full
    if (e.type === 'roll' || e.type === 'reroll') api.sound('dice');
    if (kind) later(() => {
      if (works && SOUNDS[kind]) api.sound(SOUNDS[kind]);
      const { node } = slots[e.slot];
      if (kind === 'radio') again(node, 'is-calling', 1300);
      if (e.speed) for (const id of ['engine-p', 'engine-c']) again(slots[id].node, 'is-spinning', 1500);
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
    api.result({ tone: state.over.won ? 'win' : 'lose', title, subtitle: typeof line === 'function' ? line(state) : line });
  }

  // ------------------------------------------------------------ lifecycle

  function update(raw, info = {}) {
    const before = state, next = vet(raw), e = next.last, moved = !before || e.n !== before.last.n;
    const fresh = !info.initial && !!before && e.n > before.last.n;
    let from = null;
    if (fresh && e.type === 'place') from = box((e.seat === me ? mine : theirs).get(e.die)?.node);
    state = next;
    if (!scene) { scene = createScene(state.airport, calm); world.append(scene.node); resize(); }
    if (moved) {
      sent = false;
      if (!waitsFor(state, me)) rest();
      else if (!awake || state.phase !== before.phase) rest(WAKE_MS); // a reroll or roll of the partner in my turn does not put me to sleep again
    } else if (sent && !info.pending) { sent = false; rest(0); }
    if (drag && !state.dice[me].some((d) => d.id === drag.id)) { drag = null; wrap.classList.remove('is-dragging'); }
    wrap.classList.toggle('is-calm', !fresh);
    paintDice(fresh, e, from); paintPanel(); paintStrip(fresh); paintTurn();
    if (fresh) effects(before, e);
    if (!state.over) return look(before, e, fresh);
    if (!fresh || calm.matches) { look(before, e, false); still(); later(() => result(fresh), 0); return; }
    if (shownResult || wrap.classList.contains('is-cinema')) return;
    later(() => { if (state.over) finale(before); }, touchdown(state) ? 900 : 700);
  }

  const onKey = (ev) => {
    const node = ev.target.closest?.('.lp-die--mine');
    if (node && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); pick(Number(node.dataset.id)); node.click(); } // for the shell's answer
  };
  wrap.addEventListener('keydown', onKey);
  wrap.addEventListener('pointerdown', (ev) => { pressed = !(state?.phase === 'place' && state.turn === me && !awake); onDown(ev); }, true);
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
      scene?.destroy();
      timers.forEach(clearTimeout);
      wrap.remove();
    },
  };
}
