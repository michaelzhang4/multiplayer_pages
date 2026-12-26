// Minesweeper on screen, for one alone or for up to four: DOM grid, HUD and effects. Rules live in logic.js, pointer and key handling in input.js.
import { clamp, el } from '../../core/dom.js';
import { flagSVG } from '../../core/flags.js';
import { createOverlay } from '../../core/overlay.js';
import { are, names as listed } from '../../core/shell/words.js';
import { createAim } from './aim.js';
import { CLOCK_SVG, CROSS_SVG, GHOST_SVG, HEART_SVG, MINE_SVG, TAP_SVG } from './art.js';
import { bindInput } from './input.js';
import { HIDDEN, MINE, isBoom, isFlag, isOpen, isOver, minesLeft, neighbours, seatOf } from './logic.js';
import { vetted } from './vet.js';

const MAX_CELL = 60, MIN_CELL = 15, MIN_TAP_CELL = 36;
const STATES = { hidden: 'hidden', open: 'open', flag: 'flag', auto: 'flag', wrong: 'flag', mine: 'mine', boom: 'boom' };
const NEWS_MS = 3000;            // so long the line says who has just hit a mine
const MOVED_MS = 350;            // with three or four: nobody stops a click that they have already decided on when the board jumps
const EASE = 'cubic-bezier(.2,.8,.2,1)';
const SVG = 'http://www.w3.org/2000/svg';

/** What cell i should look like: a kind plus one digit (the number, or the seat it belongs to). */
function lookOf(s, i) {
  const c = s.cells[i], mine = s.field?.[i] === MINE;
  if (isOpen(c)) return `open${s.field[i]}`;
  if (isBoom(c)) return `boom${seatOf(c)}`;
  if (isFlag(c)) return `${s.phase === 'lost' && !mine ? 'wrong' : 'flag'}${seatOf(c)}`;
  if (s.phase === 'won') return `auto${s.last.seat}`; // every tile still covered is a mine
  return s.phase === 'lost' && mine ? 'mine' : 'hidden';
}

const kindOf = (look) => look.replace(/\d$/, '');

function timeText(s, now) {
  const sec = s.startedAt == null ? 0 : Math.max(0, Math.floor(((s.endedAt ?? now) - s.startedAt) / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

export function mount(root, api) {
  const me = api.seat, seats = api.players.map((_, seat) => seat), others = seats.filter((seat) => seat !== me), alone = !others.length, many = others.length > 1;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = matchMedia('(pointer: coarse)');
  const cleanup = [], timers = new Set();

  let state = null;
  let cells = [], looks = [];
  let pressed = [];
  let cursor = -1;                 // keyboard cursor cell, -1 until used
  let tapMode = 'open';            // what a tap does: open | flag
  let zoomedOut = false;
  let where = '', movedAt = -Infinity; // the board on the screen. A note above it, the chat or a phone's address bar can move it at any moment
  const steady = () => !many || performance.now() - movedAt > MOVED_MS;
  const dead = seats.map(() => false);
  let resultTimer = null;
  const flagArt = seats.map(() => '');
  const aim = createAim(me, { dispatch: (action) => api.dispatch(action) });
  let news = null, newsTimer = null; // with three or four: who has just hit a mine

  const listen = (target, type, fn, opts) => {
    target.addEventListener(type, fn, opts);
    cleanup.push(() => target.removeEventListener(type, fn, opts));
  };
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; };
  const nameOf = (seat) => api.players[seat]?.name || `Player ${seat + 1}`;
  /** You, Ben and Cem. */
  const names = (list) => listed([...list].sort((a, b) => (b === me) - (a === me)).map((seat) => (seat === me ? 'You' : nameOf(seat))));
  /** The others who can still open a tile, and have not left. */
  const living = () => others.filter((seat) => state.alive[seat] && !state.away[seat]);
  const sound = (name) => later(() => api.sound(name), 20); // after the tiles have painted: the very first sound is slow to start

  // ---------------------------------------------------------------- elements

  // The top bar shows who is alive. This is the same list for screen readers.
  const lives = seats.map((seat) => el('li', { dataset: { testid: `ms-player-${seat}` } }));
  const mineCount = el('span', { class: 'ms-num', dataset: { testid: 'mines-left' } }, '0');
  const time = el('span', { class: 'ms-num', dataset: { testid: 'ms-time' } }, '0:00');
  const zoom = el('button', { type: 'button', class: 'btn ms-zoom', hidden: true, dataset: { testid: 'ms-zoom' }, onclick: () => showWhole(!zoomedOut) });
  const hud = el('div', { class: 'ms-hud' },
    !alone && el('ul', { class: 'ms-lives' }, lives),
    el('div', { class: 'ms-counters' },
      el('span', { class: 'ms-counter', title: 'Mines not flagged yet' }, el('span', { class: 'ms-icon', html: MINE_SVG }), mineCount),
      el('span', { class: 'ms-counter', title: 'Time' }, el('span', { class: 'ms-icon', html: CLOCK_SVG }), time)),
    zoom);

  const statusIcon = el('span', { class: 'ms-icon', 'aria-hidden': 'true' }), statusText = el('span');
  const status = el('p', { class: 'ms-status', role: 'status', dataset: { testid: 'ms-status' } }, statusIcon, statusText);

  // Where each of the others acted last. With more than one of them their flag says who it was.
  const marks = seats.map((seat) => (seat === me ? null : el('div', { class: 'ms-mark', style: { '--c': `var(--p${seat})` } }, many ? el('span', { class: 'ms-icon' }) : null)));
  const keyCursor = el('div', { class: 'ms-key-cursor', hidden: true });
  const fx = el('div', { class: 'ms-fx', 'aria-hidden': 'true' }, marks, keyCursor);
  const grid = el('div', { class: 'ms-board', role: 'grid', tabindex: '0', 'aria-label': 'Minesweeper board', dataset: { testid: 'board' } });
  const surface = el('div', { class: 'ms-surface', dataset: { testid: 'surface' } }, grid);
  const scroller = el('div', { class: 'ms-scroller' }, surface);

  const modeButtons = ['open', 'flag'].map((mode) => el('button', {
    type: 'button', class: 'ms-mode', dataset: { testid: `mode-${mode}` }, 'aria-pressed': String(mode === tapMode), onclick: () => setTapMode(mode),
  }, el('span', { class: 'ms-icon', html: mode === 'flag' ? '' : TAP_SVG }), mode === 'open' ? 'Open' : 'Flag'));
  const modeSwitch = el('div', { class: 'segmented ms-modes', role: 'group', 'aria-label': 'What a tap does' }, modeButtons);
  const dock = el('div', { class: 'ms-dock', dataset: { resultDock: '' }, hidden: true }); // the result panel goes here
  const toolbar = el('div', { class: 'ms-draw-tools' });
  const tools = el('div', { class: 'ms-tools' }, modeSwitch, !alone && toolbar);

  const frame = el('div', { class: `g-minesweeper${many ? ' is-many' : alone ? ' is-alone' : ''}`, dataset: { testid: 'minesweeper', phase: 'ready' } },
    el('div', { class: 'ms-layout' }, hud, status, el('div', { class: 'ms-play' }, scroller), tools, dock));
  root.append(frame);

  // Lines, cursors and ghosts are there to show somebody else something.
  const overlay = alone ? null : createOverlay({ api, board: grid, surface, toolbar, hotkey: 'd' });
  if (overlay) cleanup.push(() => overlay.destroy(), overlay.onMode((mode) => { frame.dataset.draw = mode; showStatus(); }));

  // ---------------------------------------------------------------- board

  function build() {
    neighbours(state.w, state.h); // it throws if there is no such board
    grid.style.setProperty('--w', state.w);
    grid.style.setProperty('--h', state.h);
    const rows = [];
    for (let y = 0; y < state.h; y++) {
      const row = el('div', { class: 'ms-row', role: 'row' });
      for (let x = 0; x < state.w; x++) {
        const i = y * state.w + x, node = document.createElement('div');
        node.className = (x + y) % 2 ? 'ms-cell ms-alt' : 'ms-cell';
        node.id = `ms-${i}`;
        node.setAttribute('role', 'gridcell');
        node.dataset.cell = i;
        cells.push(node);
        looks.push('');
        row.append(node);
      }
      rows.push(row);
    }
    grid.replaceChildren(...rows, fx);
    fit();
  }

  function paint(i, look) {
    const node = cells[i], kind = kindOf(look), n = look.slice(kind.length);
    node.dataset.state = STATES[kind];
    node.dataset.look = kind;
    if (kind === 'open') { node.dataset.n = n; node.textContent = n === '0' ? '' : n; } else delete node.dataset.n;
    if (kind === 'hidden') node.textContent = '';
    if (kind === 'mine' || kind === 'boom') node.innerHTML = MINE_SVG + (many && kind === 'boom' ? `<span class="ms-who">${flagArt[n]}</span>` : '');
    if (STATES[kind] === 'flag') node.innerHTML = flagArt[n] + (kind === 'wrong' ? `<span class="ms-cross">${CROSS_SVG}</span>` : '');
    const seat = kind === 'open' ? seatOf(state.cells[i]) : n;
    if (seat === '') delete node.dataset.by; else node.dataset.by = seat;
    const what = { hidden: 'covered', open: n === '0' ? 'empty' : n, flag: alone ? 'flagged' : `flag by ${nameOf(n)}`, auto: 'mine, flagged', wrong: 'wrong flag', mine: 'mine', boom: 'exploded mine' }[kind];
    node.setAttribute('aria-label', `${what}, row ${Math.floor(i / state.w) + 1}, column ${(i % state.w) + 1}`);
  }

  function cellAt(x, y) {
    if (!state) return -1;
    const r = grid.getBoundingClientRect();
    const cx = Math.floor(((x - r.left) / r.width) * state.w), cy = Math.floor(((y - r.top) / r.height) * state.h);
    return cx < 0 || cy < 0 || cx >= state.w || cy >= state.h ? -1 : cy * state.w + cx;
  }

  /** Largest whole-pixel cell that fits. Touch screens never go below a tappable size; the board pans instead. */
  function fit() {
    if (!state) return;
    const W = scroller.clientWidth, H = scroller.clientHeight;
    if (!W || !H) return;
    const pad = Math.min(W, H) < 520 ? 10 : 20;
    const whole = Math.floor(Math.min((W - pad * 2) / state.w, (H - pad * 2) / state.h));
    const least = coarse.matches ? MIN_TAP_CELL : MIN_CELL;
    const pans = whole < least;
    const size = pans && zoomedOut ? Math.max(whole, 6) : clamp(whole, least, MAX_CELL);
    const keep = scroller.scrollWidth > W || scroller.scrollHeight > H
      ? [(scroller.scrollLeft + W / 2) / scroller.scrollWidth, (scroller.scrollTop + H / 2) / scroller.scrollHeight] : [0.5, 0.5];
    surface.style.setProperty('--pad', `${pad}px`);
    grid.style.setProperty('--cell', `${size}px`);
    scroller.scrollTo(keep[0] * scroller.scrollWidth - W / 2, keep[1] * scroller.scrollHeight - H / 2);
    zoom.hidden = !pans;
    zoom.textContent = zoomedOut ? 'Zoom in' : 'Whole board';
    overlay?.refresh?.();
    const r = grid.getBoundingClientRect(), at = [r.left, r.top, size].map(Math.round).join(' ');
    if (at !== where) { if (where) movedAt = performance.now(); where = at; }
  }

  function showWhole(on) { zoomedOut = on; fit(); }

  function scrollTo(i, always = false) {
    const box = scroller.getBoundingClientRect(), r = cells[i].getBoundingClientRect(), edge = always ? 0 : r.width;
    if (r.left >= box.left + edge && r.right <= box.right - edge && r.top >= box.top + edge && r.bottom <= box.bottom - edge) return;
    scroller.scrollBy({
      left: r.left + r.width / 2 - box.left - box.width / 2, top: r.top + r.height / 2 - box.top - box.height / 2,
      behavior: calm.matches ? 'auto' : 'smooth',
    });
  }

  const place = (node, i) => { node.style.setProperty('--x', i % state.w); node.style.setProperty('--y', Math.floor(i / state.w)); };

  // ---------------------------------------------------------------- acting

  const canAct = () => !!state && !isOver(state) && state.alive[me];

  function flag(i, how, at) {
    if (!canAct() || i < 0) return;
    if (state.cells[i] !== HIDDEN && !isFlag(state.cells[i])) return;
    const action = aim.flag(state, i, at);
    if (!action) return wiggle(i);
    if (how === 'hold') { navigator.vibrate?.(18); bubble(i, action.on); }
  }
  const wiggle = (i) => { animate(cells[i], [{ transform: 'rotate(-9deg)' }, { transform: 'rotate(8deg)' }, { transform: 'none' }], { duration: 220 }); };
  function open(i, at) {
    if (!canAct() || i < 0) return;
    if (tapMode === 'flag') return flag(i, 'hold', at);
    if (isFlag(state.cells[i])) return wiggle(i);
    const covered = state.cells[i] === HIDDEN;
    if (!aim.open(state, i, at) && covered) wiggle(i); // it had a flag a moment ago
  }
  const chord = (i, at, sure) => { if (canAct() && i >= 0) aim.chord(state, i, at, sure); };

  function press(i, around) {
    const next = i < 0 || !canAct() ? [] : (around ? neighbours(state.w, state.h)[i] : [i]).filter((j) => state.cells[j] === HIDDEN);
    for (const j of pressed) if (!next.includes(j)) cells[j].classList.remove('is-down');
    for (const j of next) cells[j].classList.add('is-down');
    pressed = next;
  }

  let holding = -1;
  function touching(i) {
    if (holding >= 0) cells[holding].classList.remove('is-holding');
    holding = i;
    if (i >= 0) cells[i].classList.add('is-holding');
  }

  function moveCursor(dx, dy) {
    if (!state) return -1;
    if (cursor < 0) cursor = Math.floor(state.h / 2) * state.w + Math.floor(state.w / 2);
    else {
      const x = clamp((cursor % state.w) + dx, 0, state.w - 1), y = clamp(Math.floor(cursor / state.w) + dy, 0, state.h - 1);
      cursor = y * state.w + x;
    }
    keyCursor.hidden = false;
    place(keyCursor, cursor);
    grid.setAttribute('aria-activedescendant', cells[cursor].id);
    scrollTo(cursor, true);
    return cursor;
  }

  function setTapMode(mode) {
    tapMode = mode;
    modeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.testid === `mode-${mode}`)));
  }

  bindInput({ grid, surface, listen, cellAt, steady, isNumber: (i) => i >= 0 && isOpen(state.cells[i]), canAct, open, chord, flag, press, moveCursor, touching });
  listen(grid, 'pointerdown', () => { keyCursor.hidden = true; });

  // ---------------------------------------------------------------- effects

  /** Decoration only: skipped when the player prefers reduced motion, unless `always` (colour, no movement). */
  function animate(node, frames, options, always = false) {
    if (calm.matches && !always) return null;
    return node.animate(frames, { easing: EASE, ...options });
  }

  function sprite(i, className, html = '') {
    const node = el('div', { class: `ms-sprite ${className}`, html });
    place(node, i);
    fx.append(node);
    return node;
  }
  function flyAway(node, frames, options) {
    const run = animate(node, frames, options);
    if (run) run.onfinish = () => node.remove(); else node.remove();
  }

  const distance = (a, b) => Math.max(Math.abs((a % state.w) - (b % state.w)), Math.abs(Math.floor(a / state.w) - Math.floor(b / state.w)));

  /**
   * The ripple when an area opens, and the colour of whoever else has opened it. Tiles are grouped into rings around the
   * click, one path each: a few dozen animations however large the area is.
   */
  function openedFx(list, seat, from) {
    if (calm.matches && seat === me) return;
    const rings = new Map();
    for (const i of list) {
      const d = calm.matches ? 0 : Math.min(distance(from, i), 22);
      rings.set(d, `${rings.get(d) ?? ''}M${(i % state.w) + 0.04} ${Math.floor(i / state.w) + 0.04}h.92v.92h-.92z`);
    }
    const sheet = document.createElementNS(SVG, 'svg');
    sheet.setAttribute('class', 'ms-rings');
    sheet.setAttribute('viewBox', `0 0 ${state.w} ${state.h}`);
    fx.prepend(sheet);
    const ring = (d, className) => {
      const path = document.createElementNS(SVG, 'path');
      path.setAttribute('d', d);
      path.setAttribute('class', className);
      sheet.append(path);
      return path;
    };
    const stay = dead[me] ? 1700 : 1100, strong = list.length > 30 ? 0.34 : 0.52; // a large area needs less colour
    for (const [d, shape] of rings) {
      const delay = d * 16;
      if (seat !== me) animate(ring(shape, `ms-tint ms-tint-${seat}`), [{ opacity: 0 }, { opacity: strong, offset: 0.08 }, { opacity: strong * 0.7, offset: 0.5 }, { opacity: 0 }], { duration: stay, delay, easing: 'linear' }, true);
      animate(ring(shape, 'ms-cover'), [{ opacity: 1 }, { opacity: 0 }], { duration: 170, delay, fill: 'backwards' });
    }
    later(() => sheet.remove(), (seat === me ? 170 : stay) + 22 * 16 + 60);
  }

  function flaggedFx(i, seat) {
    const art = cells[i].firstElementChild;
    if (art) animate(art, [{ transform: 'translateY(-45%) scale(1.5)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 190 });
    if (seat !== me) animate(cells[i], [{ backgroundColor: `color-mix(in srgb, var(--p${seat}) 60%, var(--tile))` }, {}], { duration: 1200 }, true);
  }

  /** The finger hides the tile, so a long press also shows the flag above it. */
  function bubble(i, on) {
    const node = sprite(i, 'ms-bubble', on ? flagArt[me] : CROSS_SVG);
    flyAway(node, [{ transform: 'translateY(-60%) scale(.6)', opacity: 0 }, { transform: 'translateY(-135%) scale(1)', opacity: 1, offset: 0.35 }, { transform: 'translateY(-150%) scale(1)', opacity: 0 }], { duration: 750 });
  }

  function shake(node, px) {
    animate(node, [0, -1, 0.8, -0.6, 0.4, 0].map((k, n) => ({ transform: `translate(${k * px}px, ${(n % 2 ? 0.5 : -0.4) * k * px}px)` })), { duration: 340, easing: 'linear' });
  }

  function explode(i, seat) {
    flyAway(sprite(i, 'ms-blast'), [{ transform: 'scale(.4)', opacity: 1 }, { transform: 'scale(5)', opacity: 0 }], { duration: 620 });
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + (i % 7), far = 170 + ((i * 31 + k * 53) % 110);
      flyAway(sprite(i, 'ms-spark'), [{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * far}%, ${Math.sin(a) * far}%) scale(.2)`, opacity: 0 }], { duration: 560 + (k % 3) * 90 });
    }
    if (alone) return; // nobody stays as a ghost: the game is over
    const soul = sprite(i, 'ms-soul', GHOST_SVG);
    soul.style.color = `var(--p${seat})`;
    flyAway(soul, [
      { transform: 'translateY(0) scale(.5)', opacity: 0 }, { transform: 'translate(12%, -70%) scale(1.5)', opacity: 1, offset: 0.25 },
      { transform: 'translate(-12%, -150%) scale(1.6)', opacity: 0.9, offset: 0.6 }, { transform: 'translate(8%, -250%) scale(1.7)', opacity: 0 },
    ], { duration: 2000, delay: 160, fill: 'backwards', easing: 'ease-out' });
  }

  /** `flagged`: the flag on the tile says already who it was. */
  function follow(i, seat, flagged = false) {
    const mark = marks[seat];
    place(mark, i);
    if (many) mark.toggleAttribute('data-flagged', flagged);
    animate(mark, [{ opacity: 1, transform: 'var(--at) scale(1.5)' }, { opacity: 1, transform: 'var(--at)', offset: 0.12 }, { opacity: 1, offset: 0.7 }, {}], { duration: 2200 }, true);
    if (dead[me] && !zoom.hidden && living().length < 2) scrollTo(i); // with several the board would jump to and fro
  }

  function effects(diff, prev) {
    const { last } = state;
    const origin = (seat, list) => (last.seat === seat && Number.isInteger(last.i) ? last.i : list[0]);
    for (const seat of seats) {
      const opened = diff.open[seat], boom = diff.boom[seat];
      if (opened.length) {
        openedFx(opened, seat, origin(seat, opened));
        if (!boom.length) sound('click');
      }
      if (boom.length) {
        boom.forEach((i) => explode(i, seat));
        sound('boom');
        shake(grid, seat === me ? 9 : 4);
        if (seat === me) animate(scroller, [{ boxShadow: 'inset 0 0 0 400px rgb(255 90 70 / .28)' }, { boxShadow: 'inset 0 0 0 400px rgb(255 90 70 / 0)' }], { duration: 480 }, true);
      }
      if (seat !== me && (opened.length || boom.length)) follow(origin(seat, [...boom, ...opened]), seat);
    }
    for (const [i, seat] of diff.flag) { flaggedFx(i, seat); if (seat !== me) follow(i, seat, true); }
    if (diff.flag.length) sound('flag');
    if (diff.unflag.length) { sound('unflag'); if (last.type === 'flag' && last.seat !== me) follow(diff.unflag[0], last.seat); }

    for (const seat of seats) {
      if (!prev.alive[seat] || state.alive[seat] || isOver(state)) continue;
      later(() => sound('ghost'), 420);
      animate(status, [{ transform: 'scaleY(.2)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300 });
    }

    if (diff.end.length) {
      const from = Number.isInteger(last.i) ? last.i : 0, won = state.phase === 'won';
      for (const i of diff.end) {
        cells[i].style.setProperty('--d', `${260 + Math.min(distance(from, i) * (won ? 26 : 34), 900)}ms`);
        cells[i].classList.add('is-late');
      }
    }
  }

  // ---------------------------------------------------------------- HUD

  function showPlayers() {
    for (const seat of seats) {
      const p = api.players[seat], alive = !state || state.alive[seat], mark = alive ? 'alive' : 'ghost';
      const drawing = flagSVG(p?.flag, p?.color);
      if (flagArt[seat] !== drawing) {
        flagArt[seat] = drawing;
        if (seat === me) modeButtons[1].firstElementChild.innerHTML = drawing;
        else if (many) marks[seat].firstElementChild.innerHTML = drawing;
        looks.forEach((look, i) => { if ((STATES[kindOf(look)] === 'flag' || (many && kindOf(look) === 'boom')) && look.endsWith(String(seat))) paint(i, look); });
      }
      if (alone) continue; // nobody to tell, and the only life lasts as long as the game
      lives[seat].dataset.alive = String(alive);
      lives[seat].textContent = `${nameOf(seat)}: ${mark}`;
      root.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark, label: mark } }));
    }
  }

  function showStatus() {
    if (!state) return;
    const left = living(), [them] = others;
    let tone = 'info', icon = '', text;
    if (state.phase === 'won') { tone = 'good'; text = 'Cleared.'; }
    else if (state.phase === 'lost') { tone = 'bad'; icon = MINE_SVG; text = alone ? 'You\'re out.' : !many ? 'Both of you are out.' : state.alive.includes(true) ? 'Nobody is left.' : 'All of you are out.'; }
    else if (!state.alive[me]) { tone = 'ghost'; icon = GHOST_SVG; text = many && left.every((seat) => !api.players[seat]?.connected) ? `You're a ghost, waiting for ${left.length > 1 ? 'the others' : names(left)}` : 'You\'re a ghost'; }
    else if (overlay && overlay.mode !== 'off') { tone = 'draw'; text = overlay.mode === 'erase' ? 'Erasing' : 'Drawing'; }
    else if (!alone && !left.length) { tone = 'last'; icon = HEART_SVG; text = `${many || nameOf(them).length > 8 ? '' : `${nameOf(them)} is out. `}You're the last one alive.`; }
    else if (news !== null) { tone = 'news'; icon = flagArt[news]; text = `${nameOf(news)} hit a mine`; }
    else text = '';
    status.dataset.tone = tone;
    const of = tone === 'news' ? `news${news}` : tone;
    if (statusIcon.dataset.of !== of) { statusIcon.dataset.of = of; statusIcon.innerHTML = icon; }
    if (statusText.textContent !== text) statusText.textContent = text;
  }

  /** Somebody has hit a mine, and the others play on. */
  function tellOf(seat) {
    news = dead[seat] ? seat : null;
    clearTimeout(newsTimer);
    newsTimer = later(() => { news = null; showStatus(); }, NEWS_MS);
  }

  function showClock() {
    if (!state) return;
    const text = timeText(state, api.now());
    if (time.textContent !== text) time.textContent = text;
  }

  // ---------------------------------------------------------------- end of the game

  function outcome() {
    const took = `Time ${timeText(state, 0)}.`, out = seats.filter((seat) => !state.alive[seat]), left = seats.filter((seat) => state.alive[seat]);
    if (state.phase === 'lost') {
      const { safeLeft, last } = state, who = last.seat === me ? 'You were' : `${nameOf(last.seat)} was`, toGo = `${safeLeft} safe ${safeLeft === 1 ? 'tile' : 'tiles'} to go. ${took}`;
      if (alone) return { tone: 'lose', title: 'You hit a mine', subtitle: toGo };
      if (left.length) return { tone: 'lose', title: 'Nobody is left', subtitle: `${names(out)} hit a mine, and ${names(left)} ${are(left.length)} not here any more. ${safeLeft} safe ${safeLeft === 1 ? 'tile was' : 'tiles were'} left. ${took}` };
      return { tone: 'lose', title: many ? 'You all hit a mine' : 'You both hit a mine', subtitle: `${who} the last one out, with ${toGo}` };
    }
    if (!out.length) return { tone: 'win', title: alone ? 'You cleared it' : 'Cleared together', subtitle: took };
    if (many) {
      const here = left.filter((seat) => !state.away[seat]), done = here.length ? here : left;
      return { tone: 'win', title: `${names(done)} finished it${done.length > 1 ? '' : ' alone'}`, subtitle: `${names(out)} hit a mine. ${took}` };
    }
    const [them] = others;
    return state.alive[me]
      ? { tone: 'win', title: 'You finished it alone', subtitle: `${nameOf(them)} hit a mine, and you cleared the rest. ${took}` }
      : { tone: 'win', title: `${nameOf(them)} finished it alone`, subtitle: `You hit a mine, and ${nameOf(them)} cleared the rest. ${took}` };
  }

  /** Give the final board a moment before the panel. A prediction the host overrules takes it back. */
  function settle(quiet) {
    if (!isOver(state)) {
      if (resultTimer) { clearTimeout(resultTimer); resultTimer = null; }
      return;
    }
    if (resultTimer) return;
    const won = state.phase === 'won';
    if (!quiet) later(() => { if (isOver(state)) sound(won ? 'win' : 'lose'); }, won ? 250 : 750);
    later(() => { if (isOver(state)) showWhole(true); }, quiet ? 0 : 500);
    resultTimer = later(() => api.result(outcome()), quiet ? 50 : won ? 1700 : 1900);
  }

  // ---------------------------------------------------------------- lifecycle

  cleanup.push(api.onPlayers(() => { showPlayers(); showStatus(); }));
  const watcher = new ResizeObserver(fit);
  watcher.observe(scroller);
  const ticker = setInterval(showClock, 200);
  cleanup.push(() => watcher.disconnect(), () => clearInterval(ticker));
  listen(coarse, 'change', () => { fit(); showStatus(); });
  showPlayers();

  return {
    update(raw, info = {}) {
      const prev = state, quiet = !prev || info.initial === true, next = vetted(raw, seats.length);
      state = next;
      aim.update(next, prev);
      if (!cells.length) build();

      // Compare what is on screen with what should be. This also catches an action of somebody else that was merged under mine.
      const diff = { open: seats.map(() => []), boom: seats.map(() => []), flag: [], unflag: [], end: [] };
      for (let i = 0; i < cells.length; i++) {
        const look = lookOf(next, i), old = looks[i];
        if (look === old) continue;
        looks[i] = look;
        paint(i, look);
        const kind = kindOf(look), seat = Number(look.slice(kind.length));
        if (kind === 'open') { if (!old.startsWith('open')) diff.open[seatOf(next.cells[i])].push(i); }
        else if (kind === 'boom') diff.boom[seat].push(i);
        else if (kind === 'flag') diff.flag.push([i, seat]);
        else if (kind === 'hidden') { if (old.startsWith('flag')) diff.unflag.push(i); }
        else diff.end.push(i);
      }

      for (const seat of seats) {
        if (dead[seat] === !next.alive[seat]) continue;
        dead[seat] = !next.alive[seat];
        overlay?.setGhost(seat, dead[seat]);
        if (many && seat !== me && !quiet) tellOf(seat);
        // A ghost draws by dragging and cannot pan, so on a small screen it gets to see the whole board.
        if (seat === me && dead[me] && !alone) later(() => { if (dead[me]) showWhole(true); }, quiet ? 0 : 1500);
      }
      frame.dataset.phase = next.phase;
      frame.classList.toggle('is-ghost', dead[me] && !isOver(next));
      frame.classList.toggle('is-last', !alone && !living().length && !dead[me] && !isOver(next));
      if (pressed.length) press(-1);
      mineCount.textContent = next.phase === 'won' ? 0 : minesLeft(next);
      showPlayers();
      showStatus();
      showClock();
      if (!quiet) effects(diff, prev);
      settle(quiet);
    },
    destroy() {
      cleanup.forEach((fn) => fn());
      timers.forEach(clearTimeout);
      frame.remove();
    },
  };
}
