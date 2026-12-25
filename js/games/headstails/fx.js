// What moves between the pieces: wires from who wakes to who is woken, signs that travel along them, numbers that pop up.
import { el } from '../../core/dom.js';
import { sign, toneOf } from './signs.js';

const NS = 'http://www.w3.org/2000/svg';
const n = (v) => Math.round(v * 10) / 10;

/**
 * @param {object} o
 * @param {HTMLElement} o.wrap   the whole game; every position is measured in it
 * @param {SVGElement} o.back    wires, behind the animals
 * @param {HTMLElement} o.front  signs and numbers, above everything
 * @param {() => boolean} o.rows the four animals stand below each other, not side by side
 */
export function createFx({ wrap, back, front, pace, rows }) {
  /** A point of an element; 0 to 1 from its left and its top. */
  function at(node, x = 0.5, y = 0.5) {
    const r = node.getBoundingClientRect(), w = wrap.getBoundingClientRect();
    return { x: r.left - w.left + r.width * x, y: r.top - w.top + r.height * y };
  }
  /** The same for a spot() of an animal. */
  function on({ box, x, y }) { const p = at(box, 0, 0); return { x: p.x + x, y: p.y + y }; }

  /** Side by side the wire goes over the animals, below each other it swings past them. */
  function course(a, b) {
    const dy = b.y - a.y;
    if (rows()) {
      const swing = Math.min(64, 18 + Math.abs(dy) * 0.22);
      return `M${n(a.x)} ${n(a.y)}C${n(a.x + swing)} ${n(a.y + dy * 0.42)} ${n(b.x - swing)} ${n(b.y - dy * 0.42)} ${n(b.x)} ${n(b.y)}`;
    }
    // the middle of the wire runs in the gap above the animals, so it stays clear of the bars; the further it goes, the higher
    const u = Math.min(wrap.clientWidth / 1280, wrap.clientHeight / 752), level = Math.abs(dy) > 45 * u ? Math.max(a.y, b.y) - 50 * u : Math.min(a.y, b.y) - 30 * u - Math.abs(b.x - a.x) * 0.032, top = (level - (a.y + b.y) / 8) / 0.75;
    return `M${n(a.x)} ${n(a.y)}C${n(a.x)} ${n(top)} ${n(b.x)} ${n(top)} ${n(b.x)} ${n(b.y)}`;
  }

  /** @param {string} name  the sign of what wakes it, which also gives the colour */
  function wire(a, b, name, cls = '') {
    const g = document.createElementNS(NS, 'g'), d = course(a, b);
    g.setAttribute('class', `ht-wire is-${toneOf(name)} ${cls}`);
    for (const kind of ['rim', 'core']) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('class', `ht-wire-${kind}`);
      p.setAttribute('pathLength', '1');
      g.append(p);
    }
    const end = document.createElementNS(NS, 'circle');
    end.setAttribute('cx', n(b.x));
    end.setAttribute('cy', n(b.y));
    end.setAttribute('class', 'ht-wire-end');
    g.append(end);
    back.append(g);
    return g;
  }

  /** A sign flies from a to b, along the wire if there is one. */
  function travel(a, b, name, { duration = 260, along = null } = {}) {
    if (pace.calm) return;
    const node = el('span', { class: `ht-fly is-${toneOf(name)}`, html: sign(name) }), path = along?.querySelector('path'), all = path?.getTotalLength() ?? 0, frames = [];
    front.append(node);
    for (let i = 0; i <= 10; i++) {
      const t = i / 10, hop = Math.sin(t * Math.PI), p = path ? path.getPointAtLength(all * t) : { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t - hop * 14 };
      frames.push({ transform: `translate(${n(p.x)}px,${n(p.y)}px) translate(-50%,-50%) scale(${n(0.7 + 0.5 * hop)})` });
    }
    const run = pace.run(node, frames, { duration, easing: 'ease-in' });
    if (run) run.onfinish = () => node.remove(); else node.remove();
  }

  const shown = new Map(); // the numbers that can be seen right now, and the room each of them takes

  /** Numbers that follow each other quickly stand side by side, to the right or to the left. With no room for that, the older ones go. */
  function room(label, { x, y }) {
    const w = label.offsetWidth * 0.58 + 2, h = label.offsetHeight; // half of it, at its largest
    for (const other of shown.keys()) if (!other.isConnected) shown.delete(other);
    const near = [...shown].filter(([, o]) => Math.abs(o.y - y) < (o.h + h) / 2).sort(([, a], [, b]) => a.x - b.x);
    const beside = (list, way) => list.reduce((to, [, o]) => (Math.abs(o.x - to) < o.w + w ? o.x + way * (o.w + w) : to), x);
    let to = beside(near, 1);
    if (to + w > wrap.clientWidth) to = beside(near.reverse(), -1);
    if (to < w) { near.forEach(([other]) => other.remove()); to = x; }
    shown.set(label, { x: to, y, w, h });
    return to;
  }

  /** A number rises from an element and fades. */
  function pop(node, text, tone, { x = 0.5, y = 0.4, big = false } = {}) {
    if (!node?.isConnected) return;
    const p = at(node, x, y), label = el('span', { class: `ht-pop is-${tone}${big ? ' is-big' : ''}`, style: { left: `${n(p.x)}px`, top: `${n(p.y)}px` } }, text);
    front.append(label);
    label.style.left = `${n(room(label, p))}px`;
    const run = pace.run(label, [
      { opacity: 0, transform: 'translate(-50%,-20%) scale(.5)' }, { opacity: 1, transform: 'translate(-50%,-60%) scale(1.15)', offset: 0.18 },
      { opacity: 1, transform: 'translate(-50%,-70%) scale(1)', offset: 0.7 }, { opacity: 0, transform: 'translate(-50%,-120%) scale(1)' },
    ], { duration: 900 });
    if (run) run.onfinish = () => label.remove(); else setTimeout(() => label.remove(), 700);
  }

  return {
    at, on, wire, travel, pop,
    size() { back.setAttribute('viewBox', `0 0 ${wrap.clientWidth} ${wrap.clientHeight}`); },
    clearWires() { back.replaceChildren(); },
    clear() { back.replaceChildren(); front.replaceChildren(); },
  };
}
