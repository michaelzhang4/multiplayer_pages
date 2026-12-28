// The gem board on screen: gems that slide, burst and fall, and the gestures that swap them. Knows nothing about turns or monsters.
import { el } from '../../core/dom.js';
import { CELLS, GEM_NAMES, H, W, areNeighbours, canSwap, decode } from './board.js';
import { MARKS, gemSVG } from './art.js';

const ARROWS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -W, ArrowDown: W };
const FALL = 'cubic-bezier(.45,.05,.75,.6)';
const CLEAR = 0.6; // of a cell. Every swap counts, so only a clear move onto the neighbour is one
const TAP = 0.22;  // as little as this is a tap, not a drag
const GAP = '.';   // where no gem is, in the text of a board
const at = (i, dy = 0) => `translate(${(i % W) * 100}%, ${(Math.floor(i / W) + dy) * 100}%)`;
/** A gem of cell i, moved by so many cells, turned and scaled about its own middle. `scale` would do that about the corner of the board. */
const posed = (i, { x = 0, y = 0, turn = 0, size = 1, wide = size } = {}) => `${at(i)} translate(${x * 100}%, ${y * 100}%) rotate(${turn}deg) scale(${wide}, ${size})`;
const isIce = (char) => char !== char.toUpperCase();
/** What a letter of the board stands for: a gem, and what lies on it. A new kind of mark takes a line here and its drawing in MARKS, see art.js. */
const read = (char) => ({ gem: char.toUpperCase(), marks: isIce(char) ? ['ice'] : [] });
/** Frozen gems next to each other have grown together: the outline of all of it, in cells. */
function floes(text) {
  const ice = (x, y) => x < W && y < H && isIce(text[y * W + x]);
  let d = '', cracks = '';
  for (let i = 0; i < text.length; i++) {
    const x = i % W, y = Math.floor(i / W);
    if (!ice(x, y)) continue;
    const right = ice(x + 1, y), below = ice(x, y + 1), flaw = (i * 7) % 5;
    d += `M${x + 0.05} ${y + 0.05}h.9v.9h-.9Z`;
    if (right) d += `M${x + 0.5} ${y + 0.05}h1v.9h-1Z`;
    if (below) d += `M${x + 0.05} ${y + 0.5}h.9v1h-.9Z`;
    if (right && below && ice(x + 1, y + 1)) d += `M${x + 0.5} ${y + 0.5}h1v1h-1Z`;
    if (flaw < 3) cracks += `M${x + 0.12 + 0.2 * flaw} ${y + 0.1}l.16 .24l-.1 .16`;
    if (flaw > 1) cracks += `M${x + 0.9} ${y + 0.5 + 0.08 * flaw}l-.18 .16l.05 .16`;
  }
  return [d, cracks];
}
/** How a gem goes if nothing else is said, see burst(). */
const POP = { ms: 240, easing: 'ease-in', way: [{}, { size: 1.28, offset: 0.35 }, { size: 0.2, opacity: 0 }] };

/**
 * @param {object} o
 * @param {string} o.sheet                   prefix of the gem sheet, see art.js
 * @param {object} o.pace                    see pace.js: wait(ms), run(node, frames, options), calm
 * @param {() => boolean} o.canPlay          is the board mine to touch right now?
 * @param {(a: number, b: number) => boolean} o.onSwap   tries the swap; false if it is not allowed
 */
export function createTiles({ sheet, pace, canPlay, onSwap }) {
  const ground = el('div', { class: 'mm-floes', 'aria-hidden': 'true' }), rime = el('div', { class: 'mm-rime', 'aria-hidden': 'true' }, el('i', {}), el('i', {})); // ice under the gems, and on the frame
  const layer = el('div', { class: 'mm-gems' }, ground);
  const cursor = el('div', { class: 'mm-cursor', hidden: true });
  const says = el('p', { class: 'mm-sr', 'aria-live': 'polite' });
  const node = el('div', { class: 'mm-board', role: 'application', tabindex: '0', 'aria-label': 'Gem board', 'data-testid': 'board' }, el('div', { class: 'mm-well' }, layer, rime, cursor), says);
  let tiles = [];          // { node, gem } by cell
  let picked = -1;         // first of two clicked gems
  let focus = -1;          // keyboard cursor
  let shown = '';
  let thins = [];          // cells whose ice is about to melt
  const worn = new Map();  // mark -> the gem that carries it wherever it is, also those still to come

  function tile(char, i, dy = 0) {
    const { gem, marks } = read(char), all = [...marks, ...[...worn].filter(([, own]) => own === gem).map(([kind]) => kind)];
    const t = { gem, node: el('div', { class: 'mm-gem', 'data-gem': gem, html: gemSVG(sheet, gem) + all.map((kind) => MARKS[kind]).join('') }) };
    t.node.style.transform = at(i, dy);
    return t;
  }
  /** From now on every gem of one kind carries a mark, or none does any more. Gives back the cells that have changed. */
  function wear(kind, gem, on) {
    if (worn.has(kind) === on) return [];
    if (on) worn.set(kind, gem); else worn.delete(kind);
    const cells = tiles.flatMap((t, i) => (t?.gem === gem ? [i] : []));
    for (const i of cells) { const { node } = tiles[i]; if (on) node.insertAdjacentHTML('beforeend', MARKS[kind]); else node.querySelector(`.is-${kind}`)?.remove(); }
    return cells;
  }
  const place = (t, i) => { t.node.style.transform = at(i); t.node.dataset.cell = i; };

  /** The board as it is, at once. */
  function paint(text) {
    shown = text;
    tiles = [...text].map((char, i) => { const t = tile(char, i); t.node.dataset.cell = i; return t; });
    layer.replaceChildren(ground, ...tiles.map((t) => t.node));
    pick(-1);
    freeze();
  }

  let base = '';           // the board for which the ground is drawn
  /** Draws the ice under the gems. The more there is, the more of the frame freezes over as well. */
  function lay(text) {
    const cells = [...text].flatMap((char, i) => (isIce(char) ? [i] : [])), was = [...base].flatMap((char, i) => (isIce(char) ? [i] : []));
    base = text;
    if (cells.join() === was.join()) return;
    const [d, cracks] = floes(text), before = [...ground.children];
    node.style.setProperty('--ice', (cells.length / CELLS).toFixed(3));
    if (cells.length) ground.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path class="mm-floes__edge" d="${d}"/><path class="mm-floes__rim" d="${d}"/><path class="mm-floes__ice" d="${d}"/><path class="mm-floes__cracks" d="${cracks}"/></svg>`);
    const clean = () => before.forEach((x) => x.remove());
    if (cells.length > was.length && pace.run(ground.lastElementChild, [{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' })) pace.wait(320).then(clean); // the new one grows over the old one
    else clean();
  }
  /** The ground follows the gems as soon as they lie still, after so many ms. */
  function freeze(ms = 0) {
    const text = shown;
    if (ms > 0 && !pace.calm) pace.wait(ms).then(() => { if (shown === text) lay(text); }); else lay(text);
  }
  /** The ice breaks away from under some gems. */
  function part(cells) {
    const gone = new Set(cells.filter((i) => base[i] && isIce(base[i])));
    if (gone.size) lay([...base].map((char, i) => (gone.has(i) ? char.toUpperCase() : char)).join(''));
  }
  /** And from the gems as well: from now on they are gems like others, although the rules still count them. */
  function crack(cells) { mark(cells.filter((i) => shown[i] && isIce(shown[i])), 'cracked'); part(cells); }
  /** The ice on these gems melts as this turn ends, and it looks like that. */
  function thin(cells) { thins = cells; tiles.forEach((t, i) => t?.node.classList.toggle('is-thin', cells.includes(i))); }

  // ---------------------------------------------------------------- animations

  async function swap(a, b, text, slow = false) {
    if (!tiles[a] || !tiles[b]) return paint(text); // no rules have a gap there
    const pair = [tiles[a], tiles[b]], ms = slow ? 300 : pair.every((t) => t.node.style.translate) ? 60 : 170; // a drag has already put them there
    [tiles[a], tiles[b]] = [tiles[b], tiles[a]];
    shown = text;
    pick(-1);
    freeze(ms * 0.6);
    pair.forEach((t, k) => {
      const from = [a, b][k], to = [b, a][k];
      t.node.style.zIndex = k ? 1 : 2;
      t.slide?.cancel();
      pace.run(t.node, [{ transform: at(from), translate: t.node.style.translate || '0 0' }, { transform: at(to), translate: '0 0' }], { duration: ms, easing: 'cubic-bezier(.3,.8,.3,1)' });
      t.node.style.translate = '';
      place(t, to);
    });
    await pace.wait(ms);
    for (const t of pair) t.node.style.zIndex = '';
  }

  const shake = (cells) => { for (const i of cells) if (tiles[i]) pace.run(tiles[i].node, [0, -7, 7, -5, 4, 0].map((d) => ({ translate: `${d}% 0` })), { duration: 280 }); };

  /** Marks cells for a moment, so that everybody sees what is about to go. */
  const mark = (cells, kind, on = true) => { for (const i of cells) tiles[i]?.node.classList.toggle(`is-${kind}`, on); };

  /** These gems leave the board. `how(i)`: { ms, delay, easing, way }, where every step of the way is { x, y, turn, size, opacity, offset }. Until others fall there are gaps in `shown` as well. */
  function burst(cells, how = () => POP) {
    shown = [...shown].map((char, i) => (cells.includes(i) ? GAP : char)).join('');
    for (const i of cells) {
      const gone = tiles[i]?.node;
      if (!gone) continue;
      tiles[i] = null;
      delete gone.dataset.cell;
      const { ms, delay = 0, easing = 'linear', way } = how(i), frames = way.map(({ opacity = 1, offset = null, ...pose }) => ({ transform: posed(i, pose), opacity, offset }));
      gone.style.zIndex = 4; // what flies about does so in front of the others
      if (delay && !pace.calm) pace.wait(delay).then(() => part([i])); else part([i]);
      if (pace.run(gone, frames, { duration: ms, delay, easing, fill: 'both' })) pace.wait(ms + delay).then(() => gone.remove());
      else gone.remove();
    }
  }

  /** Something goes past, or off, beside these gems, and they give way for a moment: [[cell, x, y, after so many ms]] */
  function nudge(list) {
    for (const [i, x, y, delay = 0] of list) if (tiles[i]) pace.run(tiles[i].node, [[0, 0], [x, y], [-0.3 * x, -0.3 * y], [0, 0]].map(([a, b], k) => ({ translate: `${a * 100}% ${b * 100}%`, offset: [0, 0.3, 0.66, 1][k] })), { duration: 320, delay, easing: 'ease-out' });
  }

  /** These gems jump up where they are, each after so many ms. */
  function hop(cells, when = () => 0, high = 0.3) {
    for (const i of cells) if (tiles[i]) pace.run(tiles[i].node, [[0, 1, 1], [0, 1.1, 0.86], [-high, 0.94, 1.1], [0, 1.08, 0.9], [0, 1, 1]].map(([y, wide, size], k) => ({ transform: posed(i, { y, wide, size }), offset: [0, 0.18, 0.5, 0.82, 1][k] })), { duration: 380, delay: when(i), easing: 'ease-out' });
  }
  /** A wave through the whole board, from a place counted in cells: every gem is thrown up as it goes past. Gives back how long it takes. */
  function ripple(x, y, { ms = 46, high = 0.42, delay = 0 } = {}) {
    const far = (i) => Math.hypot((i % W) - x, Math.floor(i / W) - y), when = (i) => delay + far(i) * ms;
    hop(tiles.map((_, i) => i), when, high);
    return Math.max(...tiles.map((_, i) => when(i))) + 380;
  }

  /** Something pulls at the whole board for so many ms, from a place counted in cells. All gems lean towards it, the near ones most, and jump back when it lets go. */
  function lean(x, y, ms, much = 1) {
    const all = ms + 340, until = ms / all;
    tiles.forEach((t, i) => {
      const dx = x - (i % W), dy = y - Math.floor(i / W), far = Math.hypot(dx, dy) || 1, by = Math.min(far * 0.6, (2.5 * much) / (1 + far * 0.3)), pose = (k, size, turn = 0) => ({ transform: posed(i, { x: (dx / far) * by * k, y: (dy / far) * by * k, size, turn: turn * (i % 2 ? 1 : -1) }) });
      if (t) pace.run(t.node, [{ ...pose(0, 1), offset: 0 }, { ...pose(0.45, 0.95, 7), offset: until * 0.45, easing: 'ease-in' }, { ...pose(1, 0.84, 16), offset: until, easing: 'ease-out' }, { ...pose(-0.32, 1.05, -5), offset: until + (1 - until) * 0.4 }, { ...pose(0, 1), offset: 1 }], { duration: all, easing: 'ease-out' });
    });
  }

  /** Something hits the frame from inside: the whole board gives way by x px. */
  const bump = (x, delay = 0) => pace.run(node, [0, 1, -0.4, 0.15, 0].map((k) => ({ translate: `${k * x}px 0` })), { duration: 280, delay, easing: 'ease-out' });

  /** Ice grows on some gems, each after so many ms. Gives back how long it takes. The old ice of a gem may still be melting then: that goes its own way. */
  function frost(cells, text, when = () => 0) {
    shown = text;
    let longest = 0;
    for (const i of cells) {
      const { node: own } = tiles[i] ?? {};
      if (!own || own.querySelector('.is-ice:not(.is-melting)')) continue;
      own.classList.remove('is-cracked', 'is-thin');
      own.insertAdjacentHTML('beforeend', MARKS.ice);
      longest = Math.max(longest, when(i) + 260);
      pace.run(own.lastElementChild, [{ scale: 0.2, opacity: 0 }, { scale: 1.3, opacity: 1, offset: 0.6 }, { scale: 1, opacity: 1 }], { duration: 260, delay: when(i), easing: 'ease-out', fill: 'backwards' });
    }
    freeze(longest - 60);
    return longest;
  }
  /** And it is gone again. */
  function melt(cells, text) {
    shown = text;
    freeze(120);
    for (const i of cells) for (const ice of tiles[i]?.node.querySelectorAll('.is-ice') ?? []) {
      const ms = 300;
      ice.classList.add('is-melting');
      if (pace.run(ice, [{ scale: 1, translate: '0 0', opacity: 1 }, { scale: '1.06 .5', translate: '0 30%', opacity: 0 }], { duration: ms, easing: 'ease-in', fill: 'forwards' })) pace.wait(ms).then(() => ice.remove()); else ice.remove();
    }
    return pace.calm ? 0 : 300;
  }

  /** The gems above the gaps come down, new ones follow from the top. `late(x)`: how many ms a column waits. `quick`: how much of its usual time it takes. Gives back how long that is. */
  function fall(text, late = () => 0, quick = 1) {
    let longest = 0;
    for (let x = 0; x < W; x++) {
      const column = Array.from({ length: H }, (_, y) => y * W + x), kept = column.filter((i) => tiles[i]).map((i) => [tiles[i], Math.floor(i / W)]);
      const missing = H - kept.length;
      if (!missing) continue;
      const next = [...Array.from({ length: missing }, (_, y) => [null, y - missing]), ...kept];
      next.forEach(([t, from], y) => {
        const i = y * W + x, way = y - from;
        if (!t) { t = tile(text[i], i, -way); layer.append(t.node); }
        tiles[i] = t;
        place(t, i);
        if (!way) return;
        const ms = (120 + 95 * Math.sqrt(way)) * quick, delay = late(x) + (x * 8 + (H - 1 - y) * 14) * quick;
        longest = Math.max(longest, ms + delay);
        pace.run(t.node, [{ transform: at(i, -way), easing: FALL }, { transform: at(i), offset: 0.76 }, { transform: at(i, -0.07), offset: 0.88 }, { transform: at(i) }], { duration: ms * 1.3, delay, fill: 'backwards' });
      });
    }
    shown = text;
    freeze(longest * 0.8);
    return longest;
  }

  /** Some gems turn over and are others on their back. `when(i, k)`: after so many ms. Gives back how long it takes. */
  function change(cells, text, when = (i, k) => k * 45) {
    shown = text;
    freeze();
    let longest = 0;
    cells.forEach((i, k) => {
      const old = tiles[i]?.node, t = tile(text[i], i), delay = when(i, k);
      place(t, i);
      tiles[i] = t;
      layer.append(t.node);
      longest = Math.max(longest, delay + 300);
      if (old) delete old.dataset.cell;
      if (pace.run(old, [{ transform: at(i) }, { transform: posed(i, { wide: 0, size: 1.12 }) }], { duration: 100, delay, easing: 'ease-in', fill: 'forwards' })) pace.wait(delay + 100).then(() => old.remove()); else old?.remove();
      pace.run(t.node, [{ transform: posed(i, { wide: 0, size: 1.12 }) }, { transform: posed(i, { wide: 1.24, size: 1.24 }), offset: 0.5 }, { transform: at(i) }], { duration: 260, delay: delay + 100, easing: 'ease-out', fill: 'backwards' });
    });
    return longest;
  }

  /** Everything into the middle and out again as another board. */
  async function whirl(text) {
    const c = (W - 1) / 2, d = (H - 1) / 2, middle = `translate(${c * 100}%, ${d * 100}%)`;
    tiles.forEach((t, i) => { if (t) pace.run(t.node, [{ transform: at(i) }, { transform: `${middle} rotate(200deg) scale(.4)` }], { duration: 340, easing: 'cubic-bezier(.6,0,.8,.4)', fill: 'forwards' }); });
    await pace.wait(330);
    paint(text);
    tiles.forEach((t, i) => pace.run(t.node, [{ transform: `${middle} rotate(-160deg) scale(.4)` }, { transform: at(i) }], { duration: 420, easing: 'cubic-bezier(.2,.8,.3,1.1)' }));
    await pace.wait(400);
  }

  // ---------------------------------------------------------------- gestures: drag or swipe, or click two neighbours

  let held = null; // { id, i, x, y, moving, far, sideways, to, by, armed }

  const size = () => layer.getBoundingClientRect();
  const free = (a, b) => canSwap(decode(node.dataset.ice === 'mine' ? shown.toUpperCase() : shown), a, b); // my own ice does not hold me up
  function cellAt(x, y) {
    const r = size(), cx = Math.floor(((x - r.left) / r.width) * W), cy = Math.floor(((y - r.top) / r.height) * H);
    return cx < 0 || cy < 0 || cx >= W || cy >= H ? -1 : cy * W + cx;
  }
  function pick(i) {
    if (picked >= 0) tiles[picked]?.node.classList.remove('is-picked');
    picked = i;
    if (i >= 0) tiles[i]?.node.classList.add('is-picked');
  }
  /** Moves a gem off its place, or back onto it. */
  function slide(t, to = '') {
    if (!t) return;
    const from = t.node.style.translate || '0 0';
    t.slide?.cancel();
    t.node.style.translate = to;
    if (from !== (to || '0 0')) t.slide = pace.run(t.node, [{ translate: from }, { translate: to || '0 0' }], { duration: 110, easing: 'ease-out' });
  }
  function attempt(a, b) {
    pick(-1);
    if (onSwap(a, b)) return;
    slide(tiles[a]); slide(tiles[b]);
    const ice = [a, b].filter((i) => node.dataset.ice !== 'mine' && isIce(shown[i]));
    shake(ice.length ? ice : [a, b]);
  }

  /** The gem follows the finger, its neighbour makes room. Past CLEAR both click into place: letting go now is the swap, going back is not. */
  function follow(ev) {
    const { i } = held, cell = size().width / W, dx = ev.clientX - held.x, dy = ev.clientY - held.y, far = Math.hypot(dx, dy);
    if (!held.moving && far < 5) return;
    held.moving = true;
    held.far = Math.max(held.far, far / cell);
    const [along, across] = held.sideways ? [dx, dy] : [dy, dx];
    if (held.sideways === null || Math.abs(across) > 1.25 * Math.abs(along)) held.sideways = Math.abs(dx) > Math.abs(dy); // the other way only if that is what it clearly is
    const way = held.sideways ? dx : dy, next = i + Math.sign(way) * (held.sideways ? 1 : W), to = areNeighbours(i, next) && tiles[next] ? next : -1;
    if (held.to !== to) slide(tiles[held.to]);
    const open = to >= 0 && free(i, to), by = Math.min(1, Math.abs(way) / cell), armed = open && by > (held.armed && held.to === to ? CLEAR - 0.12 : CLEAR);
    const px = Math.sign(way) * cell * (armed ? 1 : open ? by : by * 0.12), put = (n) => (held.sideways ? `${n}px 0` : `0 ${n}px`);
    for (const [t, n] of [[tiles[i], px], [tiles[to], -px]]) {
      if (!t) continue;
      if (armed !== held.armed) slide(t, put(n)); else if (!armed) { t.slide?.cancel(); t.node.style.translate = put(n); }
    }
    tiles[i].node.classList.toggle('is-armed', armed);
    Object.assign(held, { to, by, armed });
  }
  function drop(ev) {
    if (ev) follow(ev);
    const { i, to, by, far, armed } = held;
    held = null;
    tiles[i]?.node.classList.remove('is-held', 'is-armed');
    if (armed && ev) return attempt(i, to);
    slide(tiles[i]); slide(tiles[to]);
    if (!ev) return;
    if (far < TAP) return tap(i);
    if (to >= 0 && by > CLEAR) attempt(i, to); // frozen, or twice the same: this only shakes
  }
  function tap(i) {
    if (picked < 0) return pick(i);
    if (picked === i) return pick(-1);
    if (areNeighbours(picked, i)) return attempt(picked, i);
    pick(i);
  }

  node.addEventListener('pointerdown', (ev) => {
    if (held || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    const i = cellAt(ev.clientX, ev.clientY);
    cursor.hidden = true;
    if (i < 0 || !tiles[i] || !canPlay()) return;
    held = { id: ev.pointerId, i, x: ev.clientX, y: ev.clientY, moving: false, far: 0, sideways: null, to: -1, by: 0, armed: false };
    try { node.setPointerCapture(ev.pointerId); } catch { /* a synthetic event */ }
    tiles[i].node.classList.add('is-held');
  });
  node.addEventListener('pointermove', (ev) => { if (held?.id === ev.pointerId) follow(ev); });
  node.addEventListener('pointerup', (ev) => { if (held?.id === ev.pointerId) drop(ev); });
  node.addEventListener('pointercancel', (ev) => { if (held?.id === ev.pointerId) drop(); });
  node.addEventListener('dragstart', (ev) => ev.preventDefault());

  /** Arrow keys walk, Enter or Space takes a gem, the next arrow swaps it. */
  node.addEventListener('keydown', (ev) => {
    const step = ARROWS[ev.key], take = ev.key === 'Enter' || ev.key === ' ';
    if ((!step && !take) || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    ev.preventDefault();
    if (focus < 0) focus = W * Math.floor(H / 2) + Math.floor(W / 2);
    else if (step) {
      const to = focus + step;
      if (to < 0 || to >= CELLS || !areNeighbours(focus, to)) return;
      if (picked === focus && canPlay()) { attempt(focus, to); focus = to; } else focus = to;
    }
    if (take && canPlay() && tiles[focus]) pick(picked === focus ? -1 : focus);
    cursor.hidden = false;
    cursor.style.transform = at(focus);
    says.textContent = `${GEM_NAMES[tiles[focus]?.gem] ?? 'gem'}${isIce(shown[focus]) ? ', frozen' : ''}${thins.includes(focus) ? ' until this turn ends' : ''}, row ${Math.floor(focus / W) + 1}, column ${(focus % W) + 1}`;
  });
  node.addEventListener('blur', () => { cursor.hidden = true; });

  return {
    node, paint, swap, burst, nudge, lean, bump, hop, ripple, fall, change, frost, melt, crack, thin, whirl, mark, wear,
    get shown() { return shown; },
    /** The cells that are frozen. */
    get frozen() { return [...shown].flatMap((char, i) => (isIce(char) ? [i] : [])); },
    /** Whose ice lies on the board: 'mine', which I can swap, 'theirs', or none. */
    ice(whose) { if (whose) node.dataset.ice = whose; else delete node.dataset.ice; },
    /** The middle of a cell on screen, and its size. */
    spot(i) { const r = size(), s = r.width / W; return { x: r.left + ((i % W) + 0.5) * s, y: r.top + (Math.floor(i / W) + 0.5) * s, r: s / 2 }; },
    box: size,
    release() { if (held) drop(); pick(-1); },
  };
}
