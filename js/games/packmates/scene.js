// Everything in the camp that has a name: pets, wild ones, eggs, food and relics. Each is one element from the moment it appears until it is gone. It
// moves from place to place, so you can always follow what goes where. How it looks in a place (shop, line, strip) is up to style.css.
import { arrange, el, render } from '../../core/dom.js';
import { FOOD, RELIC, TYPE, nameOf } from './about.js';
import { CREATURES, creature, fit, isDrawn, loadCreature } from './art/creatures.js';
import { figure } from './art/picture.js';
import { MORE_SIGNS, PILLOW } from './art/more.js';
import { SIGNS, THINGS, egg, tierBadge, typeBadge } from './art/things.js';
import { CHILI, PETS, STEPS, formOf, isPet, typeOf } from './roster.js';
import { plate } from './versus.js';

let drawings = 0;

/** Writes a text unless it stands there already: the same one again would be laid out once more. */
export const write = (node, text) => { if (node.textContent !== String(text)) node.textContent = text; };

/** Attack and health: the largest thing about everybody. The shapes say which is which, not the colours. */
export function numbers(atk, hp) {
  const a = el('span', {}, atk), h = el('span', {}, hp), attack = el('b', { class: 'pm-num is-atk' }, el('i', { html: SIGNS.attack }), a), health = el('b', { class: 'pm-num is-hp' }, el('i', { html: SIGNS.health }), h);
  const show = (x, y) => { write(a, x); write(h, y); attack.classList.toggle('is-long', x > 99); health.classList.toggle('is-long', y > 99); };
  show(atk, hp);
  return { node: el('span', { class: 'pm-nums' }, attack, health), attack, health, show };
}

/**
 * @param {object} o
 * @param {ReturnType<import('./pace.js').createPace>} o.pace
 * @param {string} o.prefix          for ids inside the drawings, different for every view on the page
 * @param {(u: string, ev: Event) => void} o.onPress
 * @param {() => DOMRect} o.room      the part of the page they move in. Whoever flies stays inside
 */
export function createScene({ pace, prefix, onPress, room }) {
  const tokens = new Map(); // u -> token
  let dead = false;

  /** A creature: a picture of its drawing, because that costs a phone nothing when it moves. Its size, its glow and the way it looks are in it. `draw(form)`: another form. */
  function portrait(id, form = 1, cls = '') {
    const { kind, type } = CREATURES[id], node = figure(id, form, 0, { cls: `pm-art ${cls}` });
    Object.assign(node.dataset, { kind, type });
    return node;
  }
  /** The drawing itself, for the page with the starters: there it is copied, and a shadow is made of it. It is redrawn once the file has arrived. */
  function drawing(id, form = 1, cls = '') {
    const { kind, type } = CREATURES[id], node = el('span', { class: `pm-art ${cls}`, 'data-creature': id, 'data-kind': kind, 'data-type': type });
    const draw = (now) => {
      node.dataset.form = now;
      node.style.setProperty('--fit', fit(id, now).toFixed(3));
      node.innerHTML = creature(id, now, `${prefix}-${++drawings}`);
      node.firstElementChild?.setAttribute('preserveAspectRatio', 'xMidYMax meet'); // feet on the ground, whatever shape the box has
      if (!isDrawn(id, now)) loadCreature(id, now).then(() => { if (!dead && isDrawn(id, now) && Number(node.dataset.form) === now) draw(now); });
    };
    draw(form);
    return Object.assign(node, { draw });
  }
  /** A picture of anything else. */
  const thing = (html, cls = '') => el('span', { class: `pm-art is-thing ${cls}`, html });

  /** @param {{ u, kind: 'pet' | 'wild' | 'egg' | 'food' | 'relic', id, steps?, atk?, hp?, chili?, nut?, as? }} x */
  function create(x) {
    const lives = x.kind === 'pet' || x.kind === 'wild', pet = x.kind === 'pet', known = isPet(x.id), form = pet ? formOf(x.steps) : 1, type = lives || x.kind === 'egg' ? typeOf(x) : null;
    const art = lives ? portrait(x.id, form) : thing(x.kind === 'egg' ? egg(type, 'whole', `${prefix}-${++drawings}`) : THINGS[x.id]);
    const nums = lives ? numbers(x.atk, x.hp) : null, slot = (name) => el('span', { class: `pm-one__${name}` });
    const kinds = type && el('span', { class: 'pm-one__type' }, el('i', { html: typeBadge(type) }), known && PETS[x.id].tier > 0 && el('i', { class: 'is-tier', html: tierBadge(PETS[x.id].tier) }));
    const steps = slot('steps'), held = slot('held'), tag = slot('tag'), pin = slot('pin'), vs = slot('vs'), flag = slot('flag'), twin = slot('match'), moon = slot('moon'), gift = slot('gift'), came = slot('came'), deal = slot('deal'), pillow = slot('pillow');
    const node = el('button', { type: 'button', class: `pm-one is-${x.kind}`, 'data-u': x.u, onclick: (ev) => onPress(x.u, ev) },
      pet && pillow, el('span', { class: 'pm-one__stand' }, art), kinds, nums?.node, pet && steps, held, tag, pin, twin, came, moon, vs, gift, flag, deal);
    const hot = nums && el('i', { class: 'pm-num__more' }), hard = nums && el('i', { class: 'pm-num__more' }); // what it has eaten for tonight lies at the number that it changes
    nums?.attack.append(hot);
    nums?.health.append(hard);
    const words = (box, key, inside) => { if (box.dataset.key !== String(key)) { box.dataset.key = key; render(box, key && inside()); } }; // made only when it is something else than before
    const t = {
      u: x.u, id: x.id, kind: x.kind, type, node, art, nums, form, now: x, late: { atk: 0, hp: 0 }, hold: null, was: null,
      /** Both lines stand before the same big one, and this is the first pet of its line: 1 or 2, in this order they hit. Else 0. To be set before `show`. */
      turn: 0,
      /** What it is now. Numbers that somebody still has to see arriving are held back with `later`. */
      show(now) {
        t.now = now;
        if (!lives) { node.setAttribute('aria-label', x.kind === 'egg' ? `Egg, ${TYPE[type]}` : x.kind === 'food' ? FOOD[x.id][0] : RELIC[x.id][0]); return; }
        const chili = now.chili ?? 0, nut = now.nut ?? 0, a = Math.max(0, now.atk - t.late.atk) + CHILI * chili, h = Math.max(0, now.hp - t.late.hp);
        nums.show(a, h);
        nums.attack.classList.toggle('is-tonight', chili > 0);
        words(hot, chili || '', () => el('i', { html: THINGS.chili }));
        words(hard, nut || '', () => [el('i', { html: THINGS.nut }), nut > 1 && el('small', {}, nut)]);
        const climbed = t.hold ?? now.steps ?? 0, next = pet && known ? formOf(climbed) : t.form;
        if (next !== t.form) { t.form = next; art.draw(next); }
        node.dataset.form = next;
        if (pet && known) {
          const most = next < 3 ? STEPS[next] - STEPS[next - 1] : 0, done = climbed - STEPS[next - 1];
          words(steps, `${next}.${done}`, () => next < 3 ? Array.from({ length: most }, (_, i) => el('i', { class: i < done ? 'is-done' : '' })) : el('i', { class: 'is-star', html: SIGNS.star }));
          words(held, t.turn || now.as || now.shell ? `${t.turn}.${now.as ?? ''}.${now.shell ? 1 : 0}` : '', () => [t.turn > 0 && el('b', {}, t.turn), now.as && el('i', { html: typeBadge(now.as) }), now.shell && el('i', { html: SIGNS.shell })]);
        }
        node.setAttribute('aria-label', `${nameOf(x.id, t.form)}, ${TYPE[type]}, ${a} attack${chili ? ' tonight' : ''}, ${h} health${t.turn ? `, hits ${t.turn === 1 ? 'first' : 'second'}` : ''}`);
      },
      /** These numbers rise when `arrive` says so, not before. The same goes for its steps: `hold` is how many it still seems to have. */
      later(a, h) { t.late.atk += a; t.late.hp += h; },
      arrive(a, h) { t.late.atk = Math.max(0, t.late.atk - a); t.late.hp = Math.max(0, t.late.hp - h); t.show(t.now); },
      /** Small signs: what it costs, who asks for it, what the evening brings, what it would get. An empty text takes them away. */
      tag(text, sign = '') { words(tag, text && `${sign}${text}`, () => [sign && el('i', { html: SIGNS[sign] }), text]); },
      pinned(on) { words(pin, on ? 'on' : '', () => el('i', { html: SIGNS.pin })); node.classList.toggle('is-pinned', on); },
      /** It waits farther back, and it would be strong against the first wild one on its board. */
      ahead(on) { node.classList.toggle('is-ahead', on); },
      /** Compared with whoever is chosen or pointed at: [[type, 'in' | 'out', 'pet' | 'foe']]. in: it gets strong hits. out: it does them. Then who does them, a pet or a wild one. */
      versus(list) {
        const key = list.join(' ');
        if ((vs.dataset.key ?? '') === key) return;
        vs.dataset.key = key;
        render(vs, list.map(([type, way, by]) => el('span', { class: 'pm-vs', 'data-way': way, 'data-by': by }, plate(type))));
        node.classList.toggle('is-lit-up', !!key);
      },
      /** There is a match for it on this side. `letter`: the first one of the name over there. */
      twin(side, letter = '') { node.classList.toggle('has-twin', !!side); words(twin, side && side + letter, () => [el('i', { html: SIGNS.match }), letter && el('b', {}, letter)]); twin.dataset.side = side; },
      flag(side, text) { words(flag, side && `${side}${text}`, () => [el('i', { html: SIGNS.wish }), el('span', {}, text)]); flag.dataset.side = side; },
      moon(text) { words(moon, text, () => [el('i', { html: MORE_SIGNS.evening }), text]); },
      /** It rests, on a pillow. */
      rest(on) { node.classList.toggle('is-resting', on); words(pillow, on || '', () => el('i', { html: PILLOW })); },
      /** It has come over today, from this side. */
      came(side) { words(came, side, () => el('i', { html: SIGNS.over })); came.dataset.side = side; },
      /** This side offers that pet for it. */
      deal(side, pet) { words(deal, pet && `${side}.${pet.id}.${pet.steps}`, () => [portrait(pet.id, formOf(pet.steps)), el('i', { html: MORE_SIGNS.swap })]); deal.dataset.side = side; },
      /** At half-time there is room for its words beside it. */
      spell(title, line) { node.dataset.title = title; node.dataset.words = line; },
      /** What it would get: [text, sign], and food can bring a second one. */
      gift(...what) { const some = what.filter(([text]) => text); gift.classList.toggle('is-two', some.length > 1); words(gift, some.join(' '), () => some.map(([text, sign]) => el('span', {}, sign && el('i', { html: SIGNS[sign] }), text))); },
    };
    t.show(x);
    return t;
  }

  const get = (u) => tokens.get(u);
  const middle = (node) => { const r = node.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: Math.max(1, Math.min(r.width, r.height)), seen: r.width > 0 }; };
  /** The one with this name, made on the spot if it is new. An egg that becomes a pet starts where the egg lay. */
  function ensure(x) {
    let t = tokens.get(x.u), was = null;
    if (t && (t.id !== x.id || t.kind !== x.kind)) { if (t.node.isConnected) was = middle(t.art); t.node.remove(); t = null; }
    if (!t) { t = create(x); t.was = was; tokens.set(x.u, t); }
    return t;
  }

  /**
   * Everybody goes where they belong now: `plan` is a list of [box, [u or element, …]]. Whoever is in none of them is gone.
   * @param {number} o.ms    0: at once
   * @param {Set<string>} o.high  these go in a high curve, or in a low one where there is no room above
   * @param {() => void} o.layout  changes the places themselves, after everybody's old one has been noted
   * @param {() => void} o.dress   everything else that changes, before anybody asks for the new places: so the page is laid out once
   * @param {string | null} o.held   this one is under somebody's finger: it does not fly anywhere
   * @param {Set<string>} o.still    nor do these: they simply are there
   * @param {Set<string>} o.woken    these have rested until now: they jump up a moment later than the others, so that one sees it
   * @param {Map<string, object>} o.from   these do not start where they lay, but there: my partner has carried them that far already
   */
  function settle(plan, { ms = 420, high = new Set(), layout = null, dress = null, held = null, still = new Set(), woken = new Set(), from: carried = new Map(), easing = 'cubic-bezier(.35,.75,.25,1)' } = {}) {
    const moving = ms > 0 && !pace.calm, before = new Map(), focus = document.activeElement, keep = new Set(plan.flatMap(([, list]) => list).filter((x) => typeof x === 'string'));
    if (moving) for (const [u, t] of tokens) if (keep.has(u) && !still.has(u)) { if (carried.has(u)) before.set(u, carried.get(u)); else if (t.node.isConnected) before.set(u, middle(t.art)); else if (t.was) before.set(u, t.was); }
    layout?.();
    for (const t of tokens.values()) { t.was = null; if (t.node.style.translate && t.u !== held) t.node.style.translate = ''; } // whoever was dragged starts from where it was let go
    for (const [box, list] of plan) arrange(box, list.map((x) => (typeof x === 'string' ? tokens.get(x)?.node : x)).filter(Boolean));
    for (const [u, t] of tokens) if (!keep.has(u)) { t.node.remove(); tokens.delete(u); }
    dress?.();
    if (focus && focus !== document.activeElement && focus.isConnected) focus.focus({ preventScroll: true }); // moving an element takes the focus away from it
    const here = moving ? [...before].map(([u, from]) => [tokens.get(u), from, middle(tokens.get(u).art), high.has(u) || woken.has(u)]) : [], edge = room();
    for (const [t, from, to, up] of here) {
      if (!from.seen || !to.seen || t.u === held) continue; // its place is not on screen
      const dx = from.x - to.x, dy = from.y - to.y, k = from.w / to.w;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(k - 1) < 0.02) continue;
      const box = t.node.getBoundingClientRect(), half = ((k + 1) / 2) * 1.15, arc = up ? Math.min(110, Math.hypot(dx, dy) * 0.4) : 0;
      const rise = arc && to.y + dy / 2 - arc - (to.y - box.top) * half < edge.top ? -arc : arc;
      /** How far down it is with the middle of its picture at `y`. While it is larger than it will be, the whole of it still stays inside. */
      const down = (y, size) => Math.max(edge.top + (to.y - box.top) * size, Math.min(edge.bottom - (box.bottom - to.y) * size, y)) - to.y;
      t.node.style.transformOrigin = `${to.x - box.left}px ${to.y - box.top}px`;
      const frames = [{ transform: `translate(${dx}px, ${up ? down(from.y, k) : dy}px) scale(${k})` }, ...(up ? [{ transform: `translate(${dx / 2}px, ${down(to.y + dy / 2 - rise, half)}px) scale(${half})`, offset: 0.5, easing: 'ease-in' }] : []), { transform: 'none' }];
      t.node.classList.add('is-moving');
      const a = pace.run(t.node, frames, { duration: ms, easing: up ? 'ease-out' : easing, ...(woken.has(t.u) && { duration: Math.max(ms, 420) * 1.5, delay: 220, fill: 'backwards' }) }), done = () => t.node.classList.remove('is-moving');
      if (a) a.finished.then(done, done); else done();
    }
  }

  return { tokens, get, ensure, settle, portrait, drawing, thing, middle, stop() { dead = true; } };
}
