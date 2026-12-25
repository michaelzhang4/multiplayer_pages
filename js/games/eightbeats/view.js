// The page: it cleans what the host sends, lays moves by tap, drag or key, and plays each round back before it shows the next decision.
import { el } from '../../core/dom.js';
import { SIGNS, TENT_SVG } from './art.js';
import { lengthOf, moveOf } from './beats.js';
import { createChoice } from './choice.js';
import { forecast, foeAt, isOver, laid } from './logic.js';
import { createFoe, createHand, createMate, createShelf, createTop } from './panels.js';
import { createPace, playRound } from './play.js';
import { BEATS, ENEMIES } from './roster.js';
import { createStrip } from './strip.js';
import { createTips } from './tip.js';
import { vetted } from './vet.js';
import { endLine, enemyName } from './words.js';

const DRAG_PX = 7;

export function mount(root, api) {
  const me = api.seat, other = api.other, gone = new AbortController(), { signal } = gone;
  const pace = createPace(matchMedia('(prefers-reduced-motion: reduce)'));
  const name = (seat) => api.players?.[seat]?.name || (seat === me ? 'You' : 'Partner');
  let s = null;        // the newest state, cleaned
  let held = null;     // the move in my hand: { m, k }
  let drag = null;     // a pointer that is down on a move: { m, k, id, x, y, moved, at }
  let playing = null;  // the round that is being played back
  let seen = 0;        // the last one that was
  let called = '';     // what the top bar knows about us
  let quiet = false;   // a drag has just ended

  root.classList.add('g-eightbeats', 'eb');
  const narrow = () => root.clientWidth < 1.2 * root.clientHeight; // as in style.css
  const tips = createTips({ root, dock: () => (narrow() && frame.dataset.screen === 'board' ? foe.node : null) });
  const top = createTop({ tips }), foe = createFoe({ tips, pace }), shelf = createShelf({ tips, pace });
  const strip = createStrip({ me, name, tips, onCell: (b) => put(b), onBlock: (m, ev) => { if (!tail(ev)) take(m); } });
  const hand = createHand({ tips, seat: me, name, onMove: (node, m, k) => grip(node, m, k, () => hold(m, k)) });
  const mate = createMate({ tips, seat: other, name });
  const choice = createChoice({ tips, me, name, onPick: (i) => act({ type: 'pick', i }, 'toggle') });

  const sign = (id) => el('i', { class: 'eb-ic', html: SIGNS[id] });
  const readyText = el('span'), ready = el('button', { type: 'button', class: 'eb-ready', 'data-testid': 'ready', 'aria-pressed': 'false', onclick: () => setReady() }, sign('tick'), readyText);
  const fast = el('button', { type: 'button', class: 'eb-tool', 'data-testid': 'fast', 'aria-label': 'Double speed', 'aria-pressed': 'false', onclick: () => hurry() }, sign('fast'), el('span', {}, '×2'));
  const skip = el('button', { type: 'button', class: 'eb-tool', 'data-testid': 'skip', onclick: () => pace.skip() }, sign('skip'), el('span', {}, 'Skip'));
  const foot = el('footer', { class: 'eb-foot' }, ready, el('div', { class: 'eb-tools' }, fast, skip));
  const news = el('p', { class: 'eb-sr', role: 'status', 'aria-live': 'polite', 'data-testid': 'news' });
  const dockspot = el('div', { class: 'eb-dock', 'data-result-dock': '', hidden: true });
  const frame = el('div', { class: 'eb-frame', dataset: { screen: 'board' } }, top.node, foe.node, shelf.node, strip.node, hand.node, choice.node, mate.node, foot, dockspot, news);
  const carried = el('div', { class: 'eb-carried', hidden: true, 'aria-hidden': 'true' });
  root.append(el('div', { class: 'eb-back', html: TENT_SVG, 'aria-hidden': 'true' }), frame, carried, tips.node);

  // ---------------------------------------------------------------- what I do

  const planning = () => s?.phase === 'plan' && !playing;
  function act(action, sound) { api.sound(sound); api.dispatch({ ...action, r: s.r }); }
  const mon = (m) => s.teams[me][m];
  const landing = (m, k, b) => Math.max(b, lengthOf(mon(m), k)); // too early means as early as it goes

  function hold(m, k) {
    if (!planning() || (k === 1 && mon(m).tired)) { api.sound(); return; }
    held = held?.m === m && held.k === k ? null : { m, k };
    aim();
    draw();
  }
  function put(b, from = held) {
    if (!planning() || !from) { api.sound(); return; }
    const { m, k } = from;
    held = null;
    aim();
    tips.close();
    act({ type: 'lay', m, k, at: landing(m, k, b) }, 'card');
    draw();
  }
  function take(m) {
    if (!planning()) { api.sound(); return; }
    held = null;
    aim();
    act({ type: 'take', m }, 'toggle');
  }
  function setReady() {
    if (playing || isOver(s) || ready.getAttribute('aria-disabled') === 'true') { api.sound(); return; }
    held = null;
    aim();
    act({ type: 'ready', on: !s.ready[me] }, s.ready[me] ? 'toggle' : 'clink');
  }
  function hurry() {
    pace.factor = pace.factor === 1 ? 2 : 1;
    frame.style.setProperty('--tempo', 1 / pace.factor);
    fast.setAttribute('aria-pressed', String(pace.factor === 2));
  }

  /** Shows on the strip where the move in my hand goes. `b` is the beat under the pointer. */
  function aim(b = 0) {
    const x = drag?.moved ? drag : held;
    if (!x || !planning()) { strip.aim({}); return; }
    strip.aim({ len: lengthOf(mon(x.m), x.k), at: b ? landing(x.m, x.k, b) : 0, mv: moveOf(mon(x.m), x.k) });
  }
  /** What the board would say with the move in my hand on beat b, or as it is. */
  function look(b = 0, x = held) {
    const row = b && x ? laid(s, me, x.m, x.k, landing(x.m, x.k, b)) : null, next = row ? { ...s, rows: s.rows.map((r, i) => (i === me ? row : r)) } : s;
    return { rows: next.rows, end: forecast(next) };
  }

  // ---- by mouse or finger: a tap takes the move into the hand, moving takes it along

  /** A click that was the end of a drag does nothing. The keyboard makes clicks as well, and they always count. */
  const tail = (ev) => quiet && ev.detail > 0;

  function grip(node, m, k, tap) {
    node.addEventListener('pointerdown', (ev) => { quiet = false; if (ev.button || !planning() || (k === 1 && mon(m).tired)) return; drag = { m, k, id: ev.pointerId, x: ev.clientX, y: ev.clientY, moved: false, at: 0, off: 0 }; });
    node.addEventListener('click', (ev) => { if (tail(ev)) quiet = false; else tap(); });
  }
  // A move that lies on the strip can be moved as well.
  strip.node.addEventListener('pointerdown', (ev) => {
    quiet = false;
    const node = ev.target.closest?.('.eb-block.is-mine');
    if (!node || ev.button || !planning()) return;
    const x = s.rows[me].find((y) => node.dataset.testid === `block-${me}-${y.m}`);
    if (x) drag = { m: x.m, k: x.k, id: ev.pointerId, x: ev.clientX, y: ev.clientY, moved: false, at: 0, off: x.at - (strip.beatAt(ev.clientX, ev.clientY) || x.at), was: x.at };
  }, { signal });
  addEventListener('pointermove', (ev) => {
    if (drag && ev.pointerId === drag.id) {
      if (!drag.moved) {
        if (Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < DRAG_PX) return;
        if (!planning()) { drag = null; return; }
        drag.moved = true; held = null; tips.close();
        carried.textContent = moveOf(mon(drag.m), drag.k).name; carried.hidden = false;
      }
      const r = root.getBoundingClientRect(), b = strip.beatAt(ev.clientX, ev.clientY, 24), at = b ? landing(drag.m, drag.k, Math.min(BEATS, Math.max(1, b + drag.off))) : 0;
      carried.style.translate = `${ev.clientX - r.left}px ${ev.clientY - r.top}px`;
      carried.dataset.over = at ? '1' : '';
      if (at !== drag.at) { drag.at = at; aim(at); draw(at, drag); }
    } else if (held && ev.pointerType === 'mouse' && planning()) {
      const b = strip.beatAt(ev.clientX, ev.clientY);
      if (b !== (held.at ?? 0)) { held.at = b; aim(b); draw(b, held); }
    }
  }, { signal });
  const drop = (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const x = drag;
    drag = null;
    if (!x.moved) return;
    quiet = true; // the click that follows belongs to the drag
    setTimeout(() => { quiet = false; });
    carried.hidden = true;
    aim();
    if (ev.type === 'pointerup' && planning()) { if (x.at && x.at !== x.was) put(x.at, x); else if (!x.at && x.was) take(x.m); }
    draw();
  };
  addEventListener('pointerup', drop, { signal });
  addEventListener('pointercancel', drop, { signal });

  root.addEventListener('keydown', (ev) => {
    if (ev.altKey || ev.ctrlKey || ev.metaKey || !held || !planning()) return;
    if (ev.key === 'Escape') { held = null; aim(); draw(); } else if (ev.key >= '1' && ev.key <= String(BEATS)) { ev.preventDefault(); put(Number(ev.key)); }
  }, { signal });
  strip.node.addEventListener('focusin', (ev) => { const b = strip.cells.indexOf(ev.target) + 1; if (b && held && ev.target.matches(':focus-visible')) { held.at = b; aim(b); draw(b, held); } }, { signal });

  // ---------------------------------------------------------------- what I see

  function screen(which) { if (frame.dataset.screen !== which) { frame.dataset.screen = which; tips.close(); } }

  /** The board while moves are laid. `b` and `x`: as if the move in my hand lay there. */
  function draw(b = 0, x = held) {
    if (!s || playing) return;
    top.draw(s, { won: s.won });
    shelf.draw(s.relics);
    const busy = s.phase === 'plan' ? 'Planning' : 'Choosing';
    mate.draw(s.teams[other], { ready: s.ready[other], busy: isOver(s) ? '' : busy });
    if (s.phase === 'plan') {
      const { foe: id, hp, round, carry } = s.fight, { rows, end } = look(b, x);
      screen('board');
      foe.draw(id); foe.rise();
      strip.draw({ foe: id, round, hp, health: s.health, carry, teams: s.teams, rows }, end.steps, { live: true, later: end.carry.later, enemy: ENEMIES[id] });
      foe.life(hp, end.hp);
      top.life(s.health, Math.max(0, s.health - end.loss));
      hand.draw(s.teams[me], { row: s.rows[me], held, live: true });
      aim(drag?.moved ? drag.at : held?.at ?? 0);
    } else { top.life(s.health); screen('choice'); choice.draw(s); }
    drawFoot();
    tips.refresh();
  }

  function drawFoot() {
    const live = !playing && !isOver(s), can = s.phase === 'plan' || s.picks[me] !== null;
    frame.dataset.playing = playing ? '1' : '';
    ready.hidden = !live;
    fast.parentElement.hidden = !playing;
    ready.setAttribute('aria-pressed', String(s.ready[me]));
    if (can) ready.removeAttribute('aria-disabled'); else ready.setAttribute('aria-disabled', 'true');
    readyText.textContent = 'Ready';
    dockspot.hidden = !(isOver(s) && !playing);
    frame.dataset.over = isOver(s) && !playing ? '1' : '';
    // Whoever may act has the turn, both at once mostly. While I am watching, it is not mine yet.
    const marks = [0, 1].map((seat) => !isOver(s) && !s.ready[seat] && !(seat === me && playing)), key = marks.join();
    if (key === called) return;
    called = key;
    for (const seat of [0, 1]) root.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark: marks[seat] ? 'turn' : null, label: marks[seat] ? (s.phase === 'plan' ? 'planning' : 'choosing') : '' } }));
  }

  function finish() {
    const { won } = s, id = foeAt(s, s.stop);
    api.result({ tone: won ? 'win' : 'lose', title: won ? `You beat ${enemyName(id)}` : `${enemyName(id)} beat you`, subtitle: endLine(s) });
  }

  // ---------------------------------------------------------------- rounds

  /** A tab in the background waits. */
  const visible = () => (document.hidden && !pace.rush ? new Promise((ok) => { const look = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', look); ok(); } }; document.addEventListener('visibilitychange', look, { signal }); }) : null);

  async function playback(shown) {
    const run = playing = { r: shown.r };
    held = null; drag = null; carried.hidden = true;
    aim();
    tips.close();
    pace.begin();
    screen('board');
    top.draw(s, { stop: shown.stop });
    shelf.draw(shown.relics);
    foe.draw(shown.foe); foe.rise();
    hand.draw(shown.teams[me], { row: shown.rows[me] });
    mate.draw(shown.teams[other], { ready: false, busy: '' });
    drawFoot();
    let health = shown.health;
    await playRound(shown, {
      strip, pace, enemy: ENEMIES[shown.foe], visible, sound: (id) => api.sound(id),
      shelf: { pop: (id, text) => { if (!pace.rush) shelf.pop(id, text); } }, stage: foe,
      show: (m) => { foe.life(m.hp); top.life(m.health); if (m.health < health && !pace.rush) top.hurt(pace); health = m.health; },
      wake: (seat, m) => (seat === me ? hand : mate).wake(m, pace),
    });
    if (playing !== run) return; // something else has taken the screen meanwhile
    playing = null;
    shelf.hush();
    settle(true);
  }

  /** The newest state is what counts, whatever was on the screen. */
  function settle(fresh) {
    if (fresh && s.shown) news.textContent = `${s.shown.won ? `${enemyName(s.shown.foe)} is beaten.` : `Round over. ${enemyName(s.shown.foe)} has ${s.fight?.hp ?? 0} health left.`} You have ${s.health}.`;
    if (isOver(s)) { if (fresh) api.sound(s.won ? 'win' : 'lose'); finish(); }
    draw();
    if (fresh && s.phase === 'plan') pace.run(strip.field, [{ transform: 'translateX(5%)', opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' });
    if (s.phase === 'plan' && s.since === null) api.dispatch({ type: 'look', r: s.r });
  }

  const observer = new ResizeObserver(() => tips.refresh());
  observer.observe(root);
  api.onPlayers(() => { strip.names(); if (s) draw(); });

  return {
    update(state, info) {
      const before = s;
      s = vetted(state);
      if (info.initial) { // what has happened is over: no playback
        playing = null; pace.drop(); seen = s.shown?.r ?? 0; strip.needle.hidden = true;
        if (before && before.r !== s.r) held = null;
        called = '';
        settle(false);
        return;
      }
      if (before && before.r !== s.r) { held = null; drag = null; carried.hidden = true; }
      if (playing) { if (s.shown?.r === playing.r) { drawFoot(); return; } playing = null; pace.drop(); } // the round I am watching has never happened: the host decided otherwise
      if (s.shown && s.shown.r > seen) { seen = s.shown.r; playback(s.shown); return; }
      if (!s.shown || s.shown.r < seen) seen = s.shown?.r ?? 0;
      settle(false);
    },
    destroy() { gone.abort(); observer.disconnect(); pace.stop(); tips.stop(); root.classList.remove('g-eightbeats', 'eb'); },
  };
}
