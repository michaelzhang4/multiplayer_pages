// Gatecrashers on screen: two gates side by side, the night with the crowds on one side of the wall and the lines on the other.
// This file builds the page, keeps it in step with the state and takes clicks. It is in one of three modes:
//   plan    hiring, or putting the lines in order. Both players see each other's choices at once
//   fight   the last battle is played back (play.js), for this screen only
//   after   everybody stands where they stood before it, with what they contributed. The next day waits for nobody's animation
import { el, render } from '../../core/dom.js';
import { loadMonster } from '../monsters/art.js';
import { bossCard, cardOf, dayCard, nameOf, tally, tallyWords } from './about.js';
import { INSIDE, OUTSIDE, SIGNS, WALL } from './art.js';
import { BOSS, DAYS, PLACES, calm, dressed, isBoss, reduce, twinOf, wanted, welcome } from './logic.js';
import { createPace } from './pace.js';
import { createPlayer } from './play.js';
import { abilityOf } from './roster.js';
import { createScene } from './scene.js';
import { createTips } from './tip.js';
import { vetted } from './vet.js';

/** My controls wake up this long after the step has changed: a click aimed at the moment before must not count. */
const WAKE_MS = 300;
const DRAG_PX = 8; // a finger that moves further than this drags
const ORDER = ['hire', 'arrange', 'over'];

let mounts = 0;

export function mount(root, api) {
  const me = api.seat, other = api.other;
  const pace = createPace(matchMedia('(prefers-reduced-motion: reduce)')), prefix = `gc${++mounts}`; // ids inside the page have to be unique

  let real = null;        // the state as the session has it
  let state = null;       // the same, vetted
  let mode = 'plan', at = ''; // `at`: the day and phase that are on screen
  let watched = 0;        // the day whose battle has been played, or was over before this page came
  let battle = null;      // the one that is being played or looked back on
  let picked = 0;         // one of my line that is to change places
  let read = 0;           // whose card is in the panel
  let awake = false, pressed = false, alarm = 0, runs = 0, ended = false, newDay = false;

  const nameFor = (seat) => api.players?.[seat]?.name || `Player ${seat + 1}`;
  const sideOf = (seat) => (seat === me ? 'mine' : 'theirs');

  // ---------------------------------------------------------------- the page

  const scene = createScene({ pace, prefix, onPress: (u, ev) => press(u, ev), room: () => field.getBoundingClientRect() });

  function makeLane(gate) {
    const side = sideOf(gate), head = el('h3', { class: 'gc-head' }), out = el('div', { class: 'gc-row is-crowd' }), duel = el('div', { class: 'gc-duel' }), inn = el('div', { class: 'gc-row is-line' });
    const name = el('span', {}), banner = el('p', { class: 'gc-banner', 'data-testid': `banner-${side}` }, name, el('i', { html: SIGNS.tick }));
    const node = el('section', { class: `gc-lane is-${side}` }, el('div', { class: 'gc-zone is-out' }, head, out), el('div', { class: 'gc-gate' }, banner, duel), el('div', { class: 'gc-zone is-in' }, inn));
    return { gate, node, head, out, duel, inn, banner, name };
  }
  const lanes = [0, 1].map(makeLane); // by the seat whose gate it is

  const stops = Array.from({ length: DAYS }, (_, i) => {
    const day = i + 1, boss = isBoss(day), node = el('button', { type: 'button', class: `gc-stop${boss ? ' is-boss' : ''}`, 'data-testid': `day-${day}` }, boss && el('i', { html: SIGNS.crown }), el('b', {}, day));
    return { day, node };
  });
  const heartCount = el('b', { 'data-testid': 'hearts' }), hearts = el('p', { class: 'gc-hearts', role: 'img' }, el('i', { html: SIGNS.heart }), heartCount);
  const top = el('header', { class: 'gc-top' }, el('div', { class: 'gc-track' }, stops.map((s) => s.node)), hearts);

  const panel = el('div', { class: 'gc-panel', 'aria-live': 'polite', 'data-testid': 'panel' }), news = el('p', { class: 'gc-news', role: 'status', 'data-testid': 'news' });
  const button = (cls, testid, onclick, ...inside) => el('button', { type: 'button', class: `gc-btn ${cls}`, 'data-testid': testid, onclick }, ...inside);
  const friend = el('span', { class: 'gc-friend', 'data-testid': 'friend' });
  const readyButton = button('is-main', 'ready', (ev) => { if (taken(ev)) act({ type: 'ready', on: !state.ready[me], day: state.day, phase: state.phase }); }, el('i', { html: SIGNS.tick }), 'Ready');
  /** Shows my friend whom of the crowd at my gate I would like to see hired. */
  const askButton = button('is-small', 'ask', (ev) => { if (read && taken(ev)) act({ type: 'wish', u: read }); }, el('i', { html: SIGNS.ask }), el('span', {}));
  const nextButton = button('is-main', 'next-day', () => leave(), '');
  const againButton = button('', 'again', () => { if (battle) start(battle); }, 'Watch again');
  const fastButton = button('', 'fast', () => { pace.rate = pace.rate === 1 ? 2 : 1; paintBar(); }, el('i', { html: SIGNS.fast }), el('span', {}, '×2'));
  fastButton.setAttribute('aria-label', 'Double speed');
  const skipButton = button('', 'skip', () => { if (mode === 'fight') { player.cancel(); lookBack(); } }, el('i', { html: SIGNS.skip }), 'Skip');
  const dock = el('div', { class: 'gc-dock', 'data-result-dock': '', hidden: true });
  const bar = el('footer', { class: 'gc-bar' }, panel, news, el('div', { class: 'gc-buttons' }, friend, askButton, readyButton, fastButton, skipButton, againButton, nextButton), dock);

  const field = el('main', { class: 'gc-field' }, el('div', { class: 'gc-back is-out', 'aria-hidden': 'true', html: OUTSIDE }), el('div', { class: 'gc-back is-in', 'aria-hidden': 'true', html: INSIDE }), el('div', { class: 'gc-stone', 'aria-hidden': 'true' }), el('div', { class: 'gc-dark', 'aria-hidden': 'true' }), lanes[me].node, lanes[other].node);
  const pops = el('div', { class: 'gc-pops', 'aria-hidden': 'true' });
  const stage = el('div', { class: 'gc-stage' }, top, field, bar, pops);
  const cardNode = (c) => el('div', { class: 'gc-card' }, el('p', { class: 'gc-card__head' }, el('b', {}, c.title), c.hp != null && el('span', { class: 'gc-mon__nums' }, el('b', { class: 'gc-atk' }, el('i', { html: SIGNS.sword }), c.atk), el('b', { class: 'gc-hp' }, el('i', { html: SIGNS.heart }), c.hp))), c.lines.map((line) => el('p', {}, line)));
  const tips = createTips({ root: stage, id: `${prefix}-tip`, draw: cardNode });
  stage.append(tips.node);
  const wrap = el('div', { class: 'g-gatecrashers gc', 'data-testid': 'gatecrashers', style: { '--wall-across': WALL.across, '--wall-down': WALL.down } }, stage);
  root.append(wrap);
  for (const { day, node } of stops) {
    const about = () => (isBoss(day) ? bossCard(day, state.taken) : dayCard(day));
    tips.set(node, about);
    node.addEventListener('click', () => tips.open(node));
  }

  /** Room for ten cards beside the wall? Then the castle stands on its side, see style.css. Otherwise both gates are side by side, and the full text of whoever was tapped stands below. */
  const roomy = () => stage.clientWidth >= 900 && stage.clientWidth > stage.clientHeight * 1.05;

  // ---------------------------------------------------------------- who is where

  /** Where a monster stands in the state on screen. */
  function find(u) {
    for (const gate of [0, 1]) for (const [where, row] of [['crowd', rowsNow().crowds[gate]], ['line', rowsNow().lines[gate]]]) { const i = row.findIndex((m) => m.u === u); if (i >= 0) return { m: row[i], where, gate, i, row }; }
    return null;
  }
  /** While arranging, the lines are shown as they will fight today. */
  const rowsNow = () => (mode === 'plan' ? { crowds: state.crowds, lines: state.lines.map((line) => (state.phase === 'arrange' ? [...dressed(line, state.day), ...line.slice(PLACES)] : line)) } : battle);

  /** The card of a monster, with what it would mean for the line it could join. */
  function about(u) {
    if (mode === 'fight') { const m = player.look(u); return m && cardOf(m); }
    const f = find(u);
    if (!f) return null;
    const hirer = 1 - f.gate, joins = mode === 'plan' && state.phase === 'hire' && f.where === 'crowd';
    const c = cardOf(f.m, { line: joins ? state.lines[hirer] : null, mine: hirer === me });
    if (mode === 'after') c.lines.push(...[tallyWords(battle.sum[u] ?? {}).join(', ')].filter(Boolean).map((x) => `In this battle: ${x}.`));
    return c;
  }

  /** What stands on a monster: who hires it, who would like to see it gone, what becomes of it. */
  function flagOf(f) {
    const { m, where, gate, i } = f, hirer = 1 - gate, flag = (side, sign, text, said = text) => ({ side, sign, text, said });
    if (mode === 'after') return battle.standing.includes(m.u) ? flag('bad', 'heart', `-${abilityOf(m).hearts ?? 1}`, `It got in and cost ${abilityOf(m).hearts ? 'two hearts' : 'a heart'}`) : null;
    if (where === 'crowd') {
      if (state.hires[hirer] === m.u) return flag(sideOf(hirer), 'tick', hirer === me ? 'You' : nameFor(hirer), hirer === me ? 'You hire it' : `${nameFor(hirer)} hires it`);
      if (state.wishes[gate] === m.u) return flag(sideOf(gate), 'ask', 'Please', gate === me ? 'You ask for it to be hired' : `${nameFor(gate)} asks you to hire it`);
      return null;
    }
    if (state.phase === 'arrange') return i === PLACES ? flag('bad', 'leave', 'Leaves') : null;
    const chosen = state.crowds[hirer].find((x) => x.u === state.hires[gate]);
    if (!chosen) return null;
    if (chosen.id === m.id) return flag('good', 'grow', m.evolved ? 'Grows' : 'Evolves');
    if (!twinOf(state.lines[gate], chosen.id) && state.lines[gate].length === PLACES && welcome(state.lines[gate], chosen)[PLACES].u === m.u) return flag('bad', 'leave', 'Leaves');
    return null;
  }

  // ---------------------------------------------------------------- painting

  /** The one who is about to join, in the place it will have, with the numbers it will have there. */
  function ghost(seat) {
    const chosen = state.phase === 'hire' && state.crowds[1 - seat].find((m) => m.u === state.hires[seat]);
    if (!chosen || twinOf(state.lines[seat], chosen.id) || state.lines[seat].length >= PLACES) return null;
    const m = calm(chosen), c = cardOf(m);
    return el('div', { class: 'gc-mon is-line is-ghost', 'data-testid': `ghost-${sideOf(seat)}` }, el('span', { class: 'gc-mon__stand' }, scene.portrait(m.id, m.evolved)), el('span', { class: 'gc-mon__name' }, nameOf(m)),
      el('span', { class: 'gc-mon__nums' }, el('b', { class: 'gc-atk' }, el('i', { html: SIGNS.sword }), c.atk), el('b', { class: 'gc-hp' }, el('i', { html: SIGNS.heart }), c.hp)), el('span', { class: 'gc-mon__words' }, c.lines[0]));
  }
  const ghosts = [{ u: 0, node: null }, { u: 0, node: null }];

  function paintRows(ms = 420, high = new Set()) {
    const { crowds, lines } = rowsNow(), plan = [];
    for (const lane of lanes) {
      const { gate } = lane, g = ghosts[gate], u = mode === 'plan' && state.phase === 'hire' ? state.hires[gate] ?? 0 : 0;
      if (g.u !== u || !u) { g.u = u; g.node = u ? ghost(gate) : null; }
      for (const m of crowds[gate]) scene.ensure(m, 1);
      for (const m of lines[gate]) scene.ensure(m, 0);
      plan.push([lane.out, crowds[gate].map((m) => m.u)], [lane.duel, []], [lane.inn, [...lines[gate].map((m) => m.u), g.node]]);
    }
    scene.settle(plan, { ms, high, layout: paintLanes }); // everybody walks from where they stood before the page changed its shape
    for (const lane of lanes) for (const [where, row] of [['crowd', crowds[lane.gate]], ['line', lines[lane.gate]]]) row.forEach((m, i) => paintMonster({ m, where, gate: lane.gate, i, row }));
  }

  function paintMonster(f) {
    const { m, where, gate, i, row } = f, t = scene.get(m.u), side = sideOf(gate), after = mode === 'after', flag = flagOf(f);
    const drum = i < PLACES - 1 || where === 'crowd' ? row[i + 1] : null;
    const went = t.show(m, { more: (!after && drum && abilityOf(drum).drum) || 0, text: after ? tallyWords(battle.sum[m.u] ?? {}, true).slice(0, 2).join(', ') || 'Did not fight' : null });
    const { node } = t;
    node.dataset.testid = `${where}-${side}-${i}`;
    node.classList.remove('is-out', 'is-hurt', 'is-lit');
    node.classList.toggle('is-leaving', where === 'line' && i === PLACES);
    node.classList.toggle('is-picked', m.u === picked);
    node.classList.toggle('is-chosen', mode === 'plan' && where === 'crowd' && state.phase === 'hire' && state.hires[1 - gate] === m.u);
    node.classList.toggle('is-beaten', after && !battle.standing.includes(m.u) && where === 'crowd');
    node.classList.toggle('is-read', m.u === read && !roomy());
    const mine = mode === 'plan' && ((state.phase === 'hire' && where === 'crowd' && gate === other) || (state.phase === 'arrange' && where === 'line' && gate === me));
    node.classList.toggle('is-mine-to-move', mine);
    const key = flag ? `${flag.side}|${flag.sign}|${flag.text}` : '';
    if (t.flag.dataset.key !== key) { t.flag.dataset.key = key; t.flag.dataset.side = flag?.side ?? ''; render(t.flag, flag && el('i', { html: SIGNS[flag.sign] }), flag && el('span', {}, flag.text)); }
    if (flag) node.setAttribute('aria-label', `${node.getAttribute('aria-label')} ${flag.said}.`);
    tips.set(node, () => about(m.u));
    return went;
  }

  /** The way through the run, and the hearts. While a battle is played, both stay as they were before it. */
  function paintTop() {
    const back = mode !== 'plan' && battle, day = back ? battle.day : state.day, left = back ? battle.hearts[mode === 'fight' ? 0 : 1] : state.hearts;
    for (const s of stops) {
      s.node.classList.toggle('is-now', s.day === day);
      s.node.classList.toggle('is-done', s.day < day);
      if (s.day === day) s.node.setAttribute('aria-current', 'step'); else s.node.removeAttribute('aria-current');
      s.node.setAttribute('aria-label', `Day ${s.day}${BOSS[s.day] ? `: ${BOSS[s.day]} at one gate` : ''}`);
      if (mode === 'fight') continue; // how many come back would give away how it ends
      const back2 = isBoss(s.day) && (s.day > day || (s.day === day && !back)) ? wanted(state.taken).slice(0, BOSS[s.day]).length : 0;
      if (back2) s.node.dataset.back = back2; else delete s.node.dataset.back;
    }
    showHearts(left);
  }
  function showHearts(n) {
    if (heartCount.textContent === String(n)) return;
    const fewer = Number(heartCount.textContent) > n;
    heartCount.textContent = n;
    hearts.setAttribute('aria-label', `${n} hearts left`);
    if (fewer) pace.run(hearts, [{ scale: 1 }, { scale: 1.35, offset: 0.3 }, { scale: 1 }], { duration: 420 });
  }

  function paintLanes() {
    const boss = isBoss(mode === 'plan' ? state.day : battle.day), hiring = mode === 'plan' && state.phase === 'hire';
    Object.assign(wrap.dataset, { mode, phase: state.phase, boss: String(boss), over: String(state.phase === 'over') });
    field.style.setProperty('--crowd', rowsNow().lines.some((line) => line.length > PLACES) ? 3 : 4); // on a phone nine rows fit: a sixth in a line takes the one that a hire has left
    for (const { gate, node, head, banner, name } of lanes) {
      const mine = gate === me;
      node.classList.remove('is-quiet');
      node.classList.toggle('is-shop', hiring && !mine);
      node.setAttribute('aria-label', mine ? 'Your gate' : `${nameFor(gate)}'s gate`);
      head.textContent = hiring ? (mine ? `${nameFor(other)} hires here` : 'You hire here') : '';
      name.textContent = mine ? 'You' : nameFor(gate);
      const on = mode === 'plan' && state.ready[gate];
      banner.classList.toggle('is-ready', on);
      banner.setAttribute('aria-label', `${name.textContent}${on ? ', ready' : ''}`);
    }
  }

  /** What stands in the panel when no card does. */
  function title() {
    if (mode === 'after') {
      const lost = battle.hearts[0] - battle.hearts[1], inside = battle.standing.length;
      return [el('h2', {}, lost ? `${lost === 1 ? 'One heart' : `${lost} hearts`} lost` : battle.boss ? 'The gate held' : 'Both gates held'), el('p', {}, inside ? `${inside === 1 ? 'One' : inside} got in on day ${battle.day}.` : `Nobody got in on day ${battle.day}.`)];
    }
    const boss = isBoss(state.day);
    return [el('h2', {}, `Day ${state.day}: ${boss ? 'one gate for both' : state.phase === 'hire' ? 'hire one' : 'line up'}`),
      state.fight && button('is-small', 'look-back', () => { battle = { ...state.fight, sum: tally(state.fight) }; lookBack(false); }, 'Last battle')];
  }

  function paintPanel() {
    const f = read && find(read);
    if (!f) read = 0;
    const key = JSON.stringify([mode, read, f && about(read), state.phase, state.day, state.wishes[me], battle?.day]);
    if (panel.dataset.key === key) return;
    panel.dataset.key = key;
    render(panel, f ? cardNode(about(read)) : title());
  }

  function paintBar() {
    const planning = mode === 'plan' && state.phase !== 'over', done = state.phase === 'over' && mode !== 'fight', on = state.ready[me], may = state.phase !== 'hire' || state.hires[me] !== null;
    const f = planning && state.phase === 'hire' && read ? find(read) : null, mayAsk = !!f && f.where === 'crowd' && f.gate === me, asked = mayAsk && state.wishes[me] === read;
    readyButton.hidden = !planning; askButton.hidden = !mayAsk; friend.hidden = !planning || mayAsk;
    askButton.lastElementChild.textContent = asked ? 'Asked' : `Ask ${nameFor(other)}`; askButton.setAttribute('aria-pressed', String(asked)); askButton.classList.toggle('is-on', asked);
    readyButton.setAttribute('aria-pressed', String(on)); readyButton.setAttribute('aria-disabled', String(!may || !awake));
    readyButton.classList.toggle('is-on', on);
    friend.textContent = state.ready[other] ? `${nameFor(other)} is ready` : on ? `${nameFor(other)} is not ready yet` : '';
    for (const b of [fastButton, skipButton]) b.hidden = mode !== 'fight';
    fastButton.setAttribute('aria-pressed', String(pace.rate === 2)); fastButton.classList.toggle('is-on', pace.rate === 2);
    againButton.hidden = nextButton.hidden = mode !== 'after' || done;
    nextButton.textContent = `Day ${state.day}`;
    dock.hidden = !done;
    wrap.dataset.awake = String(planning && awake);
    panel.hidden = mode === 'fight' || done; news.hidden = mode !== 'fight';
    paintPanel();
  }

  function paint(ms, high) { paintTop(); paintRows(ms, high); paintBar(); tips.refresh(); }

  // ---------------------------------------------------------------- from one step to the next

  /** Somebody has joined, or a new morning has come: what changed shows on whoever it changed. */
  function welcomeAll(before) {
    const old = new Map([...before.lines.flat(), ...before.crowds.flat()].map((m) => [m.u, m])), high = new Set(), twins = [];
    for (const seat of [0, 1]) {
      const chosen = before.crowds[1 - seat].find((m) => m.u === before.hires[seat]);
      if (!chosen) continue;
      if (state.lines[seat].some((m) => m.u === chosen.u)) high.add(chosen.u);
      else { const twin = state.lines[seat].find((m) => m.id === chosen.id); if (twin) twins.push({ chosen, twin, first: !old.get(twin.u)?.evolved }); }
    }
    for (const { chosen, twin } of twins) meet(chosen, twin);
    api.sound(twins.length ? 'evolve' : 'swap');
    paint(640, high);
    for (const { twin, first } of twins) grown(twin.u, first);
  }
  /** A second one of a kind runs to the first, and both become one. */
  function meet(chosen, twin) {
    const a = scene.get(chosen.u), b = scene.get(twin.u);
    if (!a || !b || pace.calm) return;
    const from = scene.middle(a.art), to = scene.middle(b.art), box = stage.getBoundingClientRect(), copy = scene.portrait(chosen.id, false, 'is-runner');
    Object.assign(copy.style, { left: `${from.x - box.left}px`, top: `${from.y - box.top}px`, width: `${from.w}px`, height: `${from.w}px` });
    pops.append(copy);
    pace.run(copy, [{ transform: 'translate(-50%, -50%)' }, { transform: `translate(-50%, -50%) translate(${(to.x - from.x) / 2}px, ${(to.y - from.y) / 2 - 60}px) scale(1.2)`, offset: 0.55 }, { transform: `translate(-50%, -50%) translate(${to.x - from.x}px, ${to.y - from.y}px) scale(.8)`, opacity: 0.4 }], { duration: 520, easing: 'ease-in-out', fill: 'both' });
    pace.wait(520).then(() => copy.remove());
  }
  function grown(u, evolved) {
    const t = scene.get(u);
    if (!t) return;
    t.node.classList.add('is-new');
    pace.wait(900).then(() => t.node.classList.remove('is-new'));
    pace.run(t.art, [{ scale: 0.6, filter: 'brightness(4)' }, { scale: evolved ? 1.5 : 1.25, filter: 'brightness(2.2)', offset: 0.45 }, { scale: 1, filter: 'none' }], { duration: 760, delay: 380, easing: 'ease-out', fill: 'backwards' });
  }

  function wake(ms = WAKE_MS) {
    clearTimeout(alarm);
    awake = false;
    alarm = setTimeout(() => { awake = true; if (state) paintBar(); }, ms / pace.test);
  }

  /** Tells the shell who may act. Mine lights up when I am back from the battle. */
  function tellSeats() {
    for (const seat of [0, 1]) {
      const on = state.phase !== 'over' && !state.ready[seat] && (seat !== me || mode === 'plan');
      root.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark: on ? 'turn' : null, label: on ? 'choosing' : state.ready[seat] ? 'ready' : '' } }));
    }
  }

  function start(fight) {
    const mine = ++runs;
    battle = { ...fight, sum: tally(fight) };
    watched = fight.day;
    mode = 'fight'; picked = 0; read = 0;
    tips.close();
    for (const t of scene.tokens.values()) t.node.classList.remove('is-mine-to-move', 'is-chosen', 'is-picked', 'is-read', 'is-leaving', 'is-beaten');
    paintTop(); paintBar(); tellSeats();
    player.play(battle, paintLanes).then(() => { if (mine === runs && mode === 'fight') lookBack(); });
  }

  /** What everybody contributed. */
  function lookBack(fresh = true) {
    runs++;
    mode = 'after'; picked = 0; read = 0;
    newDay = fresh;
    tips.close();
    paint(fresh ? 520 : 0);
    tellSeats();
    if (state.phase === 'over') finish(fresh);
    else if (fresh) nextButton.focus({ preventScroll: true });
  }

  function leave() {
    if (mode !== 'after' || state.phase === 'over') return;
    const was = battle;
    mode = 'plan'; battle = null; read = 0;
    at = `${state.day}${state.phase}`;
    paint(newDay ? 420 : 0);
    if (newDay) dawn(was);
    wake();
    tellSeats();
  }
  /** What the night has done: whoever grows in the morning shows it. */
  function dawn(was) {
    if (was.day !== state.day - 1) return;
    let any = false;
    for (const gate of [0, 1]) state.lines[gate].forEach((m) => {
      const old = was.lines[gate].find((x) => x.u === m.u), base = old && m.hp - old.hp;
      const t = scene.get(m.u), row = state.lines[gate], i = row.indexOf(m), n = (abilityOf(m).grow ?? 0) + (row[i + 1] ? abilityOf(row[i + 1]).charge ?? 0 : 0);
      if (!old || !n || base == null) return;
      any = true;
      const p = el('b', { class: 'gc-pop is-more is-morning' }, `+${n}/+${n}`), r = scene.middle(t.art), b = stage.getBoundingClientRect();
      Object.assign(p.style, { left: `${r.x - b.left}px`, top: `${r.y - b.top}px` });
      pops.append(p);
      pace.run(p, [{ transform: 'translate(-50%, 0) scale(.5)', opacity: 0 }, { transform: 'translate(-50%, -70%) scale(1.15)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%, -80%) scale(1)', opacity: 1, offset: 0.8 }, { transform: 'translate(-50%, -130%)', opacity: 0 }], { duration: 1500, delay: 250, fill: 'both' });
      pace.wait(1750).then(() => p.remove());
    });
    if (any) api.sound('bloom');
  }

  function finish(aloud) {
    dock.hidden = false; // the shell looks for it
    const { won, day, hearts: left } = state;
    api.result({ tone: won ? 'win' : 'lose', title: won ? 'The party goes on' : 'The party is over', subtitle: won ? `You held the gates for all ${DAYS} days, with ${left === 1 ? 'one heart' : `${left} hearts`} left.` : `You held the gates until day ${day} of ${DAYS}.` });
    if (aloud && !ended) api.sound(won ? 'win' : 'lose');
    ended = true;
  }

  /** Straight to a state, without playing anything. What is playing now ends. */
  function jump() {
    runs++;
    player.cancel();
    watched = state.fight?.day ?? 0;
    mode = 'plan'; battle = null; picked = 0; read = 0;
    at = `${state.day}${state.phase}`;
    if (state.phase === 'over' && !state.fight) finish(false);
    if (state.phase === 'over' && state.fight) { battle = { ...state.fight, sum: tally(state.fight) }; return lookBack(false); }
    paint(0);
    wake();
    tellSeats();
  }

  // ---------------------------------------------------------------- my moves

  const taken = (ev) => awake && mode === 'plan' && (!ev.detail || pressed); // detail is 0 for a key press; a press that began too early does not count
  function act(action) {
    if (reduce(real, action, { seat: me, now: 0 }) === real) { api.sound(); return false; }
    api.dispatch(action);
    return true;
  }

  function press(u, ev) {
    if (dropped && ev.detail) return; // that was the end of a drag
    if (mode === 'fight') { if (ev.detail) tips.open(scene.get(u).node); return; }
    const f = find(u);
    if (mode === 'plan' && f && taken(ev)) {
      if (state.phase === 'hire' && f.where === 'crowd' && f.gate === other && state.hires[me] !== u) { read = u; if (act({ type: 'hire', u })) return api.sound('pop'); }
      if (state.phase === 'arrange' && f.where === 'line' && f.gate === me) {
        if (picked && picked !== u) { const a = picked; picked = 0; read = 0; if (act({ type: 'swap', a, b: u })) return api.sound('swap'); } else picked = picked ? 0 : u;
      }
    }
    read = read === u && !picked ? 0 : u;
    paintRows(0);
    paintBar();
    if (mode !== 'plan' || roomy()) { const t = scene.get(u); if (t && ev.detail) tips.open(t.node); }
  }

  // Dragging one of my line onto another does the same as clicking both.
  let drag = null, dropped = false;
  field.addEventListener('pointerdown', (ev) => {
    dropped = false;
    const node = ev.target.closest?.('.gc-mon'), u = Number(node?.dataset.u), f = u && mode === 'plan' && state.phase === 'arrange' && awake ? find(u) : null;
    drag = f && f.where === 'line' && f.gate === me && ev.button === 0 ? { u, node, id: ev.pointerId, x: ev.clientX, y: ev.clientY, on: false, over: 0 } : null;
  });
  const onMove = (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (!drag.on) { if (Math.hypot(dx, dy) < DRAG_PX) return; drag.on = true; tips.close(); drag.node.classList.add('is-dragged'); }
    drag.node.style.translate = `${dx}px ${dy}px`;
    const hit = state.lines[me].map((m) => m.u).filter((u) => u !== drag.u).find((u) => { const r = scene.get(u)?.node.getBoundingClientRect(); return r && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom; }) ?? 0;
    if (hit !== drag.over) { scene.get(drag.over)?.node.classList.remove('is-target'); scene.get(hit)?.node.classList.add('is-target'); drag.over = hit; }
  };
  const onUp = (ev) => {
    if (!drag || (ev.pointerId !== drag.id && ev.type !== 'blur')) return;
    const { u, node, on, over } = drag;
    drag = null;
    node.style.translate = ''; node.classList.remove('is-dragged');
    scene.get(over)?.node.classList.remove('is-target');
    if (!on) return;
    dropped = true; setTimeout(() => { dropped = false; }, 0); // the click that follows a drag does nothing
    picked = 0;
    if (ev.type === 'pointerup' && over && state.phase === 'arrange' && act({ type: 'swap', a: u, b: over })) api.sound('swap');
  };
  for (const [type, fn] of [['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp], ['blur', onUp]]) window.addEventListener(type, fn);

  // ---------------------------------------------------------------- lifecycle

  const player = createPlayer({ api, roomy, stage, field, scene, lanes, pace, pops, say: (text) => { news.textContent = text; }, hearts: showHearts });

  wrap.addEventListener('pointerdown', () => { pressed = awake; }, true);
  const onKey = (ev) => { if (ev.key !== 'Escape' || ev.defaultPrevented) return; if (tips.isOpen) tips.close(); else if (picked || read) { picked = 0; read = 0; if (mode === 'plan') paintRows(0); paintBar(); } };
  document.addEventListener('keydown', onKey);
  const offPlayers = api.onPlayers(() => { if (state && mode !== 'fight') paint(0); });
  let wide = null;
  const sizes = new ResizeObserver(() => {
    if (dock.offsetHeight) stage.style.setProperty('--dock', `${dock.offsetHeight + 12}px`); // the result says itself how much room it needs
    if (mode === 'fight') player.tiers();
    const now = roomy();
    if (wide === now) return;
    wide = now;
    wrap.classList.toggle('is-wide', now);
    tips.close();
  });
  sizes.observe(stage); sizes.observe(dock);

  return {
    update(next, info = {}) {
      const from = state;
      real = next;
      const clean = vetted(next);
      clean.kinds.forEach(loadMonster);
      if (info.pending && from && (clean.fight?.day ?? 0) !== (from.fight?.day ?? 0)) return; // I am ready, and so is my partner, as far as I know. The host has the last word before a battle begins
      state = clean;
      const now = `${state.day}${state.phase}`, fought = state.fight && state.fight.day !== watched;
      if (!from || (info.initial && JSON.stringify(state) !== JSON.stringify(from))) return jump();
      if (fought && state.fight.day === from.day && from.phase === 'arrange') return start(state.fight);
      if (fought || state.day < from.day || (state.day === from.day && ORDER.indexOf(state.phase) < ORDER.indexOf(from.phase))) return jump(); // it cannot have come out of what is here
      if (mode !== 'plan') return paintBar(), tellSeats(); // the next day has begun, and I am still looking at the last one
      if (at !== now) { at = now; picked = 0; read = 0; wake(); welcomeAll(from); } else paint();
      tellSeats();
    },
    destroy() {
      runs++;
      clearTimeout(alarm);
      pace.stop();
      scene.stop();
      sizes.disconnect();
      tips.stop();
      offPlayers?.();
      document.removeEventListener('keydown', onKey);
      for (const [type, fn] of [['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp], ['blur', onUp]]) window.removeEventListener(type, fn);
      wrap.remove();
    },
  };
}
