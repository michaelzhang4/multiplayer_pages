// Where everybody stands. The two front animals face each other in the middle. Whoever waits behind them stands in a column at the side, the
// next one on top. On a wide screen the columns are beside the front pair, on a narrow one below it. Planning, the fight, the stop and the
// look back all use the same places.
import { arrange, clamp, el } from '../../core/dom.js';
import { isChick } from './fight.js';
import { createBeast } from './pieces.js';

export const RATIO = 300 / 520; // the box in which an animal is drawn
const DRAWN = 520;
const LOW = 0.6, TAP = 40; // a chick that waits has no text, so its row is lower than the others, but a thumb can still hit it
const EASE = 'cubic-bezier(.2,.8,.2,1)';
const px = (n) => `${Math.round(n * 10) / 10}px`;
const svg = (tag, props) => { const node = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(props)) node.setAttribute(k, v); return node; };

/**
 * @param {object} o
 * @param {() => [number, number]} o.seats       who owns heads and who owns bodies
 * @param {(beast: object, ev: Event) => void} o.onTap
 * @param {(beast: object) => void} o.onAdd      somebody new is on the table
 * @param {() => HTMLElement} o.frame            gets the measures that the rest of the page needs
 */
export function createTable({ pace, seats, onTap, onAdd, frame }) {
  const wires = svg('svg', { class: 'hv-wires', 'aria-hidden': 'true' }), box = el('div', { class: 'hv-table' });
  box.append(wires);
  const beasts = new Map(); // by their number `u`
  const order = [[], []];   // the two lines, from the front

  // ---------------------------------------------------------------- places

  /** How high the rows of those who wait can be if they share `room`: an animal's, and a chick's. */
  function rows(waits, room, most) {
    const fit = waits.map(({ chicks, others }) => {
      const h = Math.min(most, room / Math.max(3, others + LOW * chicks)), low = Math.max(LOW * h, Math.min(TAP, room / (others + chicks || 1)));
      return { h: others ? Math.min(h, (room - low * chicks) / others) : h, low };
    });
    return { h: Math.min(fit[0].h, fit[1].h), low: Math.min(fit[0].low, fit[1].low) };
  }

  function measure() {
    const waits = order.map((line) => { const chicks = line.slice(1).filter((u) => isChick(beasts.get(u).x)).length; return { chicks, others: Math.max(0, line.length - 1) - chicks }; });
    const tall = ({ h, low }) => Math.max(...waits.map((x) => x.others * h + x.chicks * low)); // the longer column
    const stage = box.parentElement, wide = stage.clientWidth >= 860 && stage.clientWidth > stage.clientHeight * 1.1, W = box.clientWidth || stage.clientWidth, H = box.clientHeight || stage.clientHeight;
    // How large the writing is. On a narrow screen it changes how much room is left for the table, so there it goes by the height of the whole game.
    const k = wide ? clamp(Math.min(W / 1280, H / 560), 0.86, 1.8) : clamp(Math.min(W / 360, frame().clientHeight / 592), 1, 1.7);
    if (wide) {
      const w = clamp(W * 0.27, 232, 700), row = rows(waits, H - 16, w * 0.4), { h } = row, f = Math.min(W / 2 - w - 26, H * 0.32 / RATIO), y = Math.max(6, H * 0.13);
      const rf = Math.min((h - 10) / RATIO, w * 0.41);
      return { W, H, wide, k, front: { f, w: f, y, gap: 5 }, row: { ...row, f: rf, w, x: 12, y: Math.max(8, Math.min((H - Math.max(3 * h, tall(row))) / 2, y - 12)) }, small: w - rf < 150 * k || h < 84 * k, tight: h < 46 * k };
    }
    // With four waiting there is less room for the front pair, and its text is the short one, unless the long one fits on one line. With chicks
    // behind those there is even less. Rows too low for two lines have the text on one line if they are wide enough, and otherwise none.
    const four = waits.some((x) => x.others + LOW * x.chicks > 3), more = waits.some((x) => x.others + x.chicks > 4), w = (W - 14) / 2, f = Math.min(w, H * 0.34 / RATIO) * (more ? 0.72 : four ? 0.86 : 1), top = 2 + f * RATIO + (four ? 48 : 76) * k, row = rows(waits, H - top, 74 * k), { h } = row, rf = Math.min((h - 5) / RATIO, w * 0.43);
    return { W, H, wide, k, front: { f, w, y: 2, gap: 3, small: four && w < 300 * k }, row: { ...row, f: rf, w, x: 4, y: top }, small: w - rf < 150 * k || h < 62 * k, tight: h < 45 * k && w - rf < 220 * k, flat: h < 45 * k && w - rf >= 220 * k };
  }

  /** Puts everybody in their place. With `ms` they walk there. */
  function layout(ms = 0) {
    const g = measure(), root = frame();
    if (!g.W || !g.H) return;
    table.geo = g;
    root.dataset.wide = String(g.wide);
    root.style.setProperty('--k', g.k.toFixed(3));
    root.style.setProperty('--middle', px(g.W - 2 * (g.row.w + g.row.x) - 24));
    root.style.setProperty('--below', px(g.front.y + g.front.f * RATIO)); // where the front pair stands
    const down = [g.row.y, g.row.y]; // where the next row begins
    order.forEach((line, side) => line.forEach((u, i) => {
      const b = beasts.get(u), front = i === 0, { f, w } = front ? g.front : g.row, h = front ? f * RATIO : isChick(b.x) ? g.row.low : g.row.h, from = b.at;
      const x = front ? g.W / 2 + (side ? g.front.gap : -g.front.gap - w) : side ? g.W - g.row.x - w : g.row.x, y = front ? g.front.y : down[side];
      const to = { x, y, f, front, cx: front ? x + w / 2 : side ? x + f / 2 : x + w - f / 2, cy: y + h / 2 };
      b.at = to;
      if (!front) down[side] += h;
      const small = front ? !!g.front.small : g.small;
      if (b.small !== small) { b.small = small; b.say(); }
      b.node.classList.toggle('is-front', front);
      b.node.classList.toggle('is-tight', !front && g.tight);
      b.node.classList.toggle('is-flat', !front && !!g.flat);
      Object.assign(b.node.style, { left: px(x), top: px(y), width: px(w), height: front ? '' : px(h) });
      b.node.style.setProperty('--f', px(f));
      if (!ms || !from || (from.cx === to.cx && from.cy === to.cy && from.f === to.f)) return;
      pace.run(b.node, [{ transformOrigin: `${px(to.cx - x)} ${px(to.cy - y)}`, transform: `translate(${px(from.cx - to.cx)}, ${px(from.cy - to.cy)}) scale(${(from.f / to.f).toFixed(3)})` }, { transformOrigin: `${px(to.cx - x)} ${px(to.cy - y)}`, transform: 'none' }], { duration: ms, easing: EASE });
    }));
    wires.setAttribute('viewBox', `0 0 ${Math.round(g.W)} ${Math.round(g.H)}`);
  }

  // ---------------------------------------------------------------- who is there

  function add(side, x, place) {
    const b = createBeast(side, side ? null : seats());
    b.node.addEventListener('click', (ev) => onTap(b, ev));
    b.set(x);
    onAdd(b);
    beasts.set(x.u, b);
    if (place === 0) order[side].unshift(x.u); else order[side].push(x.u);
    box.append(b.node);
    return b;
  }

  function drop(u) {
    const b = beasts.get(u);
    if (!b) return;
    beasts.delete(u);
    for (const line of order) if (line.includes(u)) line.splice(line.indexOf(u), 1);
    b.node.remove();
  }

  /**
   * Shows these two lines and nobody else. `extra(x, side, i)`: `{ deeds, owners }` of an animal for the look back, see createBeast.
   * The keyboard goes along our line from the front, then along theirs.
   */
  function show(lines, { extra = null, ms = 0 } = {}) {
    const keep = new Set(lines.flat().map((x) => x.u)), focus = document.activeElement;
    for (const u of [...beasts.keys()]) if (!keep.has(u)) drop(u);
    lines.forEach((line, side) => {
      for (const x of line) { if (beasts.get(x.u)?.side !== side) drop(x.u); if (!beasts.has(x.u)) add(side, x); }
      order[side] = line.map((x) => x.u);
      line.forEach((x, i) => { const b = beasts.get(x.u); b.woken = null; b.set(x, extra?.(x, side, i) ?? {}); b.node.classList.remove('is-ghost', 'is-acting', 'is-woken'); });
    });
    arrange(box, [...[...box.children].filter((n) => !n.classList.contains('hv-beast')), ...order.flat().map((u) => beasts.get(u).node)]);
    if (focus !== document.activeElement && box.contains(focus)) focus.focus({ preventScroll: true }); // moving an element takes the focus away from it
    layout(ms);
    label();
  }
  /** The names for screen readers. They say the place, so they change when the line does. */
  const label = () => order.forEach((line) => line.forEach((u, i) => { const b = beasts.get(u); b.node.setAttribute('aria-label', b.name(i + 1)); }));

  // ---------------------------------------------------------------- signs of what happens

  /** A line from one animal to another: dotted for what woke it, an arrow for what it does. */
  function wire(a, b, kind) {
    if (!a?.at || !b?.at || a === b || pace.hurried) return;
    const A = a.at, B = b.at, d = Math.hypot(B.cx - A.cx, B.cy - A.cy) || 1, dx = (B.cx - A.cx) / d, dy = (B.cy - A.cy) / d, r = (v) => Math.round(v * 10) / 10;
    const x1 = A.cx + dx * A.f * 0.26, y1 = A.cy + dy * A.f * 0.2, x2 = B.cx - dx * B.f * 0.34, y2 = B.cy - dy * B.f * 0.26, bend = Math.min(70, d * 0.2) * (dx < 0 ? 1 : -1);
    const mx = (x1 + x2) / 2 - dy * bend, my = (y1 + y2) / 2 + dx * bend, turn = Math.atan2(y2 - my, x2 - mx), barb = (t) => `${r(x2 + Math.cos(turn + t) * 15 * table.geo.k)} ${r(y2 + Math.sin(turn + t) * 15 * table.geo.k)}`;
    const curve = `M${r(x1)} ${r(y1)}Q${r(mx)} ${r(my)} ${r(x2)} ${r(y2)}`, g = svg('g', { class: `hv-wire is-${kind}` });
    for (const cls of ['is-rim', 'is-line']) {
      g.append(svg('path', { class: cls, d: curve, ...(kind === 'does' ? { pathLength: 1 } : {}) }));
      if (kind === 'does') g.append(svg('path', { class: `${cls} is-tip`, d: `M${barb(2.6)}L${r(x2)} ${r(y2)}L${barb(-2.6)}` }));
    }
    wires.append(g);
    if (kind === 'does') for (const p of g.querySelectorAll('path:not(.is-tip)')) pace.run(p, [{ strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDasharray: 1, strokeDashoffset: 0 }], { duration: 170, easing: 'ease-out' });
    else pace.run(g, [{ opacity: 0 }, { opacity: 1 }], { duration: 130 });
  }
  const unwire = () => wires.replaceChildren();

  /** A number that rises from an animal: what it has just lost or gained. */
  function pop(b, text, kind) {
    if (!b || pace.hurried) return;
    const { cx, y, front, f } = b.at, node = el('b', { class: `hv-pop is-${kind}`, 'aria-hidden': 'true', style: { left: px(cx), top: px(front ? y + f * RATIO * 0.42 : b.at.cy), '--f': px(f) } }, text), badge = kind === 'none' ? null : b.node.querySelector(kind === 'atk' ? '.is-atk' : '.is-hp');
    box.append(node);
    const life = pace.run(node, [{ transform: 'translate(-50%, 30%) scale(.5)', opacity: 0 }, { transform: 'translate(-50%, -10%) scale(1.15)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%, -30%) scale(1)', opacity: 1, offset: 0.75 }, { transform: 'translate(-50%, -80%) scale(1)', opacity: 0 }], { duration: 900, easing: 'ease-out' });
    if (life) life.finished.catch(() => {}).then(() => node.remove()); else pace.wait(700).then(() => node.remove());
    if (badge) pace.run(badge, [{ scale: 1 }, { scale: 1.45, offset: 0.3 }, { scale: 1 }], { duration: 300 });
  }

  /** A half comes flying from another place (`from`: { cx, cy } on the table) to the animal that has it now. */
  function land(b, kind, from) {
    const part = b.art.querySelector(kind === 'heads' ? '[data-half="head"]' : '[data-half="tail"]'), k = b.at.f / DRAWN, x = ((from.cx - b.at.cx) / k) * (b.side ? 1 : -1), y = (from.cy - b.at.cy) / k;
    b.node.classList.add('is-landing');
    const flight = pace.run(part, [{ transform: `translate(${px(x)}, ${px(y)})` }, { transform: `translate(${px(x * 0.12)}, ${px(y * 0.12 - 34)})`, offset: 0.72 }, { transform: 'translate(0px, 0px)' }], { duration: 380, easing: 'ease-in-out' });
    (flight ? flight.finished.catch(() => {}) : Promise.resolve()).then(() => b.node.classList.remove('is-landing'));
  }

  const table = { node: box, beasts, order, geo: null, layout, show, add, drop, label, wire, unwire, pop, land, beast: (u) => beasts.get(u) };
  return table;
}
