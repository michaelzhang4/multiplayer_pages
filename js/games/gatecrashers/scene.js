// The monsters on screen. Each of them is one element from the day it appears until it leaves. It moves from place to place, so you can always
// follow who goes where. How a place looks (a row in a list, a card, big in the gate) is up to style.css.
import { arrange, el, render } from '../../core/dom.js';
import { formsOf, isLoaded, loadMonster } from '../monsters/art.js';
import { abilityLine, byHealth, nameOf, shownAttack, signOf } from './about.js';
import { SIGNS } from './art.js';

let drawings = 0;

/**
 * @param {object} o
 * @param {ReturnType<import('./pace.js').createPace>} o.pace
 * @param {string} o.prefix          for ids inside the drawings, different for every view on the page
 * @param {(u: number, ev: Event) => void} o.onPress
 * @param {() => DOMRect} o.room      the part of the page they move in. Whoever flies stays inside
 */
export function createScene({ pace, prefix, onPress, room }) {
  const tokens = new Map(); // u -> token
  let dead = false;

  /** The drawing of a monster. It is redrawn once the file has arrived. */
  function portrait(id, evolved, cls = '') {
    const node = el('span', { class: `gc-art ${cls}`, 'data-monster': id });
    const draw = (now) => {
      node.dataset.form = now ? 'evolved' : 'base';
      node.innerHTML = formsOf(id)[node.dataset.form](`${prefix}-${++drawings}`);
      node.firstElementChild?.setAttribute('preserveAspectRatio', 'xMidYMax meet'); // feet on the ground, whatever shape the box has
    };
    draw(evolved);
    if (!isLoaded(id)) loadMonster(id).then(() => { if (!dead && isLoaded(id)) draw(node.dataset.form === 'evolved'); });
    return Object.assign(node, { draw });
  }

  /** @param {0 | 1} side  0: in a line, 1: in a crowd */
  function create(m, side) {
    const art = portrait(m.id, m.evolved), name = el('span', { class: 'gc-mon__name' }), words = el('span', { class: 'gc-mon__words' });
    const atk = el('span', {}), plus = el('small', {}), hp = el('span', {}), sign = el('i', { class: 'gc-mon__sign' }), flag = el('span', { class: 'gc-mon__flag' });
    const attack = el('b', { class: 'gc-atk' }, el('i', { html: SIGNS.sword }), atk, plus), health = el('b', { class: 'gc-hp' }, el('i', { html: SIGNS.heart }), hp);
    const node = el('button', { type: 'button', class: 'gc-mon', 'data-u': m.u, onclick: (ev) => onPress(m.u, ev) },
      el('span', { class: 'gc-mon__stand' }, art), name, el('span', { class: 'gc-mon__nums' }, attack, health), sign, words, flag);
    const t = {
      u: m.u, id: m.id, node, art, attack, health, words, flag, evolved: !!m.evolved, side: -1, key: '',
      /** Its numbers. `more`: what a drummer behind it adds. True if one of them went up. */
      show(now, { more = 0, text = null } = {}) {
        const was = { atk: Number(atk.textContent), hp: Number(hp.textContent) }, a = shownAttack(now);
        atk.textContent = a; hp.textContent = now.hp; plus.textContent = more ? `+${more}` : '';
        if (t.evolved !== !!now.evolved) { t.evolved = !!now.evolved; art.draw(t.evolved); }
        const said = text ?? abilityLine(now), key = `${nameOf(now)}|${said}`;
        if (t.key !== key) { t.key = key; name.textContent = nameOf(now); render(words, said); const s = signOf(now); sign.innerHTML = s ? SIGNS[s] : ''; }
        node.setAttribute('aria-label', `${nameOf(now)}, ${a}${more ? ` plus ${more}` : ''} attack, ${now.hp} health. ${said}`);
        return { atk: byHealth(now) ? 0 : a - was.atk, hp: now.hp - was.hp };
      },
      onSide(next) { if (t.side !== next) { t.side = next; node.classList.toggle('is-crowd', next === 1); node.classList.toggle('is-line', next === 0); } },
    };
    t.onSide(side);
    t.show(m);
    return t;
  }

  const get = (u) => tokens.get(u);
  /** The one with this number, made on the spot if it is new. */
  function ensure(m, side) {
    let t = tokens.get(m.u);
    if (t && t.id !== m.id) { t.node.remove(); t = null; } // cannot happen, unless somebody sends nonsense
    if (!t) { t = create(m, side); tokens.set(m.u, t); }
    t.onSide(side);
    return t;
  }

  const middle = (node) => { const r = node.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: Math.max(1, Math.min(r.width, r.height)) }; };

  /**
   * Everybody goes where they belong now: `plan` is a list of [box, [u or element, …]]. Whoever is in none of them is gone.
   * @param {number} o.ms    0: at once
   * @param {Set<number>} o.high  these go in a high curve, or in a low one where there is no room above
   * @param {() => void} o.layout  changes the places themselves, after everybody's old one has been noted
   */
  function settle(plan, { ms = 420, high = new Set(), layout = null, easing = 'cubic-bezier(.35,.75,.25,1)' } = {}) {
    const moving = ms > 0 && !pace.calm, before = new Map(), focus = document.activeElement, keep = new Set(plan.flatMap(([, list]) => list).filter((x) => typeof x === 'number'));
    if (moving) for (const [u, t] of tokens) if (keep.has(u) && t.node.isConnected) before.set(u, middle(t.art));
    layout?.();
    for (const [box, list] of plan) {
      arrange(box, list.map((x) => (typeof x === 'number' ? tokens.get(x)?.node : x)).filter(Boolean));
    }
    for (const [u, t] of tokens) if (!keep.has(u)) { t.node.remove(); tokens.delete(u); }
    if (focus && focus !== document.activeElement && focus.isConnected) focus.focus({ preventScroll: true }); // moving an element takes the focus away from it
    const here = moving ? [...before].map(([u, from]) => [tokens.get(u), from, middle(tokens.get(u).art), high.has(u)]) : [];
    for (const [t, from, to, up] of here) {
      const dx = from.x - to.x, dy = from.y - to.y, k = from.w / to.w;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(k - 1) < 0.02) continue;
      const box = t.node.getBoundingClientRect(), origin = `${to.x - box.left}px ${to.y - box.top}px`, half = ((k + 1) / 2) * 1.15, arc = up ? Math.min(110, Math.hypot(dx, dy) * 0.4) : 0;
      const rise = arc && to.y + dy / 2 - arc - (to.y - box.top) * half < room().top ? -arc : arc;
      t.node.style.transformOrigin = origin;
      const frames = [{ transform: `translate(${dx}px, ${dy}px) scale(${k})` }, ...(up ? [{ transform: `translate(${dx / 2}px, ${dy / 2 - rise}px) scale(${half})`, offset: 0.5, easing: 'ease-in' }] : []), { transform: 'none' }];
      t.node.classList.add('is-moving');
      const a = pace.run(t.node, frames, { duration: ms, easing: up ? 'ease-out' : easing }), done = () => t.node.classList.remove('is-moving');
      if (a) a.finished.then(done, done); else done();
    }
    return ms;
  }

  return { tokens, get, ensure, settle, portrait, middle, stop() { dead = true; } };
}
