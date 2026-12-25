// The small moments. They happen at their place, take no tap away from anybody, and are over in a second.
import { el } from '../../../core/dom.js';
import { face, FOOT, padOf, painted, sharp, stood } from '../art/picture.js';
import { typeBadge } from '../art/things.js';
import { CRACK, eggSVG } from './egg.js';
import { bump, clamp, lerp, out, over, PALETTE, ray } from './light.js';
import { STAR } from './text.js';

let eggs = 0;
const point = (s, at) => (at && typeof at.x === 'number' && !('left' in at) ? at : s.place(at));
/** A square on the sheet around a point. */
const square = (cls, p, size, props = {}) => el('div', { class: cls, style: { left: `${p.x - size / 2}px`, top: `${p.y - size / 2}px`, width: `${size}px`, height: `${size}px` }, ...props });

/** Of these places ([left, top]) the one where something of this size covers least of what is `taken` ([{ left, top, right, bottom }]). Nothing hangs over the edge of the page. */
function free(s, w, h, places, taken) {
  let best = null, least = Infinity;
  for (const [x, y] of places) {
    const left = clamp(x, 6, Math.max(6, s.w - w - 6)), top = clamp(y, 4, Math.max(4, s.h - h - 4)); // pushed away from where it belongs is a little worse, too
    const cost = taken.reduce((n, r) => n + Math.max(0, Math.min(left + w, r.right) - Math.max(left, r.left)) * Math.max(0, Math.min(top + h, r.bottom) - Math.max(top, r.top)), 6 * (Math.abs(left - x) + Math.abs(top - y)));
    if (cost < least) { least = cost; best = { left, top }; }
  }
  return best;
}
const around = (p, k = 0.5) => ({ left: p.x - p.w * k, top: p.y - p.w * k, right: p.x + p.w * k, bottom: p.y + p.w * k });

/** Keyframes of a throw from `a` to `b`, seen from `b`: up in an arc, a little towards us, and turning. */
function thrown(a, b, { lift, turns = 1, small = 0.35, near = 0.55, steps = 16 }) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const k = i / steps, x = (a.x - b.x) * (1 - k), y = (a.y - b.y) * (1 - k) - lift * 4 * k * (1 - k);
    return { transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(turns * 360 * (k - 1)).toFixed(1)}deg) scale(${(lerp(small, 1, out(k * 1.8)) + near * bump(k)).toFixed(3)})` };
  });
}

/** An egg flies over to the partner, lands in the shop and wobbles. `to`: where it will lie. If it is on the page already, it stays out of sight until this one is there. */
export async function eggFlight(s, { type, from, to }) {
  const b = s.place(to), a = point(s, from) ?? (b && { x: b.x, y: b.y - 120 });
  if (!b || s.calm) { s.sound('egg'); return; }
  s.hide(to);
  const c = PALETTE[type], size = b.w, ms = 820, lift = Math.min(s.h * 0.24, 60 + Math.hypot(a.x - b.x, a.y - b.y) * 0.2), z = Math.max(0.6, size / 80);
  const far = size * 1.7, left = Math.min(a.x, b.x) - far, up = Math.min(a.y, b.y) - lift - far, light = s.light({ x: left, y: up, w: Math.max(a.x, b.x) + far - left, h: Math.max(a.y, b.y) + far - up }); // no larger than its way
  const egg = s.add(square('pmm-egg', b, size, { html: eggSVG(type, `pmm-egg${++eggs}`) }));
  s.sound('egg');
  s.run(egg, thrown(a, b, { lift, turns: b.x < a.x ? -1 : 1 }), { duration: ms });
  light.act(ms, (g, k) => { // it leaves a trail of what it is made of
    const x = lerp(a.x, b.x, k), y = lerp(a.y, b.y, k) - lift * 4 * k * (1 - k);
    light.glow(x, y, size * (0.8 + 0.5 * bump(k)), c.glow, 0.55 * bump(k * 0.9 + 0.1));
    if (Math.random() < 0.55) light.toss(type, { x, y, n: 1, speed: [10, 70], size: [3.5 * z, 7 * z], life: [260, 620] });
  });
  await s.wait(ms);
  s.sound('pop');
  light.ring(b.x, b.y + size * 0.4, size * 0.2, size * 0.95, c.light, { ms: 420, line: 6 * z, flat: 0.3 });
  light.toss(type, { x: b.x, y: b.y + size * 0.36, n: 9, speed: [60 * z, 190 * z], size: [3 * z, 6 * z], life: [280, 560], angle: [-Math.PI, 0] });
  s.run(egg, [{ transform: 'scale(1.26, .72)' }, { transform: 'translateY(-14%) scale(.92, 1.12)', offset: 0.24 }, { transform: 'scale(1.09, .92)', offset: 0.42 }, { transform: 'rotate(-11deg)', offset: 0.58 }, { transform: 'rotate(8deg)', offset: 0.73 }, { transform: 'rotate(-4deg)', offset: 0.87 }, { transform: 'none' }], { duration: 760, easing: 'ease-out' });
  await s.wait(760);
}

const EGG = 1.12, RIM = 0.515; // the egg is so much larger than the frame of the pet in it, and its lower half ends there
/** Where the egg is, for a pet that will stand at `p`. */
export const nest = (p) => ({ x: p.x, y: p.y - p.w * (EGG - 1) * 0.43, w: p.w * EGG });
/** An egg lies there until its scene begins. */
export function lying(s, { at, type }) {
  const p = s.place(at);
  if (p && !s.calm) s.add(square('pmm-egg', nest(p), p.w * EGG, { html: eggSVG(type, `pmm-egg${++eggs}`) }));
}

/**
 * An egg opens: three cracks, light, the top flies off, the pet looks out and jumps. `p`: where it will stand then, { x, y, w }, in any size.
 * `pet`: its sheet with this `pad`, `eyes`: where they are in its frame. `from`: the egg comes flying from there. `begun`: it lies there now. `open`: this is the moment.
 */
export async function opens(s, p, { type, pet, pad, eyes, from = null, begun = () => {}, open = () => {} }) {
  const spot = nest(p), S = spot.w, u = `pmm-hatch${++eggs}`, c = PALETTE[type], z = S / 90, far = S * 1.3;
  const box = { x: p.x - p.w * 0.95, y: p.y - p.w * 1.4 }, hole = s.add(el('div', { class: 'pmm-hole', style: { left: `${box.x}px`, top: `${box.y}px`, width: `${p.w * 1.9}px`, height: `${p.w * (0.97 + RIM)}px` } })), light = s.light({ x: p.x - far, y: p.y - far, w: 2 * far, h: 2 * far }), egg = s.add(square('pmm-egg', spot, S, { html: eggSVG(type, u, true) }));
  egg.insertAdjacentHTML('beforeend', `<svg class="pmm-crack" viewBox="0 0 240 240"><path d="${CRACK}" pathLength="1" stroke="${c.ink}" stroke-width="9"/><path d="${CRACK}" pathLength="1" stroke="${c.light}" stroke-width="3.500"/></svg>`);
  const lines = [...egg.querySelectorAll('.pmm-crack path')], [lid, cup] = ['lid', 'cup'].map((part) => egg.querySelector(`[data-part="${part}"]`));
  hole.append(stood(pet, { x: p.x - box.x, foot: p.y - box.y + p.w * (FOOT - 0.5), size: p.w, pad, cls: 'is-hidden' })); // below its lower edge the shell hides the rest of it
  const up = clamp(RIM - 0.215 - eyes.y, -0.6, 0.04), high = (part) => `translateY(${(part * p.w).toFixed(1)}px)`; // some carry their head low: it looks out as far as its eyes need
  begun();
  if (from) {
    const a = nest(from), dx = a.x - spot.x, dy = a.y - spot.y + 0.43 * (a.w - S), small = a.w / S; // it grows around its own foot, see .pmm-egg
    s.run(egg, Array.from({ length: 13 }, (_, i) => { const k = out(i / 12), b = 1 - k; return { transform: `translate(${(dx * b).toFixed(1)}px, ${(dy * b - s.h * 0.06 * bump(k)).toFixed(1)}px) rotate(${(14 * bump(k) * Math.sign(-dx || 1)).toFixed(1)}deg) scale(${lerp(small, 1, k).toFixed(3)})` }; }), { duration: 330 });
    await s.wait(330);
  }
  s.run(egg, [{ transform: 'scale(1.08, .9)' }, { transform: 'scale(.95, 1.07)', offset: 0.6 }, { transform: 'none' }], { duration: 170 });
  await s.wait(170);
  for (let i = 0; i < 3; i++) {
    const turn = (i % 2 ? -1 : 1) * (8 + i * 4);
    s.sound('crack');
    s.run(egg, [{ transform: 'none' }, { transform: `rotate(${turn}deg) scale(1.06, .95)`, offset: 0.3 }, { transform: `rotate(${-turn * 0.6}deg)`, offset: 0.65 }, { transform: 'none' }], { duration: 170 });
    for (const l of lines) l.style.strokeDashoffset = String(1 - (i + 1) / 3);
    await s.wait([170, 140, 110][i]);
  }
  s.sound('hatch');
  open();
  for (const l of lines) l.remove();
  light.act(520, (g, k) => { light.glow(p.x, p.y, S * (0.5 + 0.6 * out(k)), c.glow, 1 - k); light.glow(p.x, p.y, S * 0.5, '#ffffff', 0.8 * (1 - k * 2)); });
  light.toss(type, { x: p.x, y: p.y, n: 16, speed: [90 * z, 330 * z], size: [3.5 * z, 7.5 * z], life: [380, 800] });
  s.run(lid, [{ transform: 'none', opacity: 1 }, { transform: 'translate(40px, -140px) rotate(70deg)', opacity: 1, offset: 0.55, easing: 'ease-in' }, { transform: 'translate(84px, -40px) rotate(190deg)', opacity: 0 }], { duration: 560, easing: 'ease-out', fill: 'forwards' });
  pet.classList.remove('is-hidden');
  s.run(pet, [{ transform: `${high(0.6)} scale(.8)` }, { transform: `${high(up - 0.09)} scale(.94, 1.06)`, offset: 0.5 }, { transform: `${high(up + 0.04)} scale(1.02, .93)`, offset: 0.75 }, { transform: high(up) }], { duration: 300, easing: 'ease-out', fill: 'forwards' });
  s.run(egg, [{ transform: 'scale(1.1, .9)' }, { transform: 'scale(.97, 1.04)' }, { transform: 'none' }], { duration: 260 });
  await s.wait(560);
  hole.style.overflow = 'visible';
  s.sound('pop');
  s.run(cup, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(16px) scale(1.3, .45)', opacity: 0 }], { duration: 190, fill: 'forwards', easing: 'ease-in' });
  s.run(pet, [{ transform: high(up) }, { transform: `${high(up - 0.16)} scale(.92, 1.12)`, offset: 0.4, easing: 'ease-in' }, { transform: 'scale(1.14, .84)', offset: 0.76 }, { transform: 'none' }], { duration: 340, easing: 'ease-out', fill: 'forwards' });
}

/** Out of an egg, at its place. Then its name stays with it for a moment, and mine says what it can do. `swap`: from now on the pet stands there. */
export async function hatch(s, { type, id, form = 1, at, swap, name = '', words = '', mine = true, lie = () => {} }) {
  const p = s.place(at), called = () => { if (p && name) s.also(tag, { at, type, name, words: mine ? words : '' }); };
  if (!p || s.calm) { s.sound('hatch'); swap(); called(); return; }
  await s.until(s.load(id, form), 1200);
  const art = s.draw(id, form), pad = padOf(id, form), { eyes } = face(art);
  await s.wait(16);
  const pet = await s.until(painted(art, sharp(p.w), pad), 1200);
  if (!pet) return;
  s.hide(at);
  await opens(s, p, { type, pet, pad, eyes, begun: lie });
  await s.wait(340);
  called();
}

const ribbons = new Set(); // what belongs to each of the stars that fall right now: the words of one shall not lie on the other
/** The star of the fight: a star falls on whoever did the most, it hops for joy, and what it gains rises from it. */
export async function star(s, { at, gain, words = 'Star of the fight' }) {
  const p = s.place(at);
  if (!p) return;
  const S = p.w, z = Math.max(0.55, S / 90), size = Math.max(30, S * 0.5), spot = { x: p.x, y: Math.max(size * 0.6, p.y - S * 0.62) }, far = S * 1.2 + 30, light = s.light({ x: p.x - far, y: spot.y - far, w: 2 * far, h: 2 * far });
  const taken = [around({ ...spot, w: size }), around(p, 0.42)]; // what is mine: the star, the pet, and in a moment the words
  ribbons.add(taken);
  s.atEnd(() => ribbons.delete(taken));
  await s.wait(20); // now the other star has said, too, where it will fall
  const sign = s.add(square('pmm-star', spot, size, { html: STAR })), label = s.add(el('span', { class: 'pmm-star__said' }, words, gain && el('b', {}, gain)));
  const w = label.offsetWidth, h = label.offsetHeight, beside = size * 0.5 + 4;
  const place = free(s, w, h, [[spot.x + beside, spot.y - h / 2], [spot.x - beside - w, spot.y - h / 2], [p.x - w / 2, spot.y - size * 0.5 - h - 3], [p.x - w / 2, p.y + S * 0.52]], [...ribbons].flat());
  taken.push({ left: place.left, top: place.top - 2, right: place.left + w, bottom: place.top + h + 2 });
  Object.assign(label.style, { left: `${place.left}px`, top: `${place.top}px` });
  s.sound('star');
  if (s.calm) { await s.wait(1800); return; }
  s.run(sign, [{ transform: `translateY(${-S * 1.1}px) rotate(-280deg) scale(.4)`, opacity: 0 }, { transform: 'translateY(10%) rotate(10deg) scale(1.3, .8)', opacity: 1, offset: 0.5, easing: 'ease-out' }, { transform: 'translateY(-12%) rotate(-7deg) scale(.95, 1.14)', offset: 0.72 }, { transform: 'none' }], { duration: 460, easing: 'ease-in', fill: 'backwards' });
  s.run(label, [{ transform: 'scale(.3)', opacity: 0 }, { transform: 'scale(1.1)', opacity: 1, offset: 0.6 }, { transform: 'none' }], { duration: 240, delay: 230, fill: 'backwards', easing: 'ease-out' });
  s.run(label.lastElementChild, [{ transform: 'scale(.2)' }, { transform: 'scale(1.7) rotate(-6deg)', offset: 0.5 }, { transform: 'none' }], { duration: 340, delay: 400, fill: 'backwards', easing: 'ease-out' });
  await s.wait(230);
  light.act(900, (g, k) => { // rays around the star only, so that nobody is covered
    const open = over(k * 2.4) * (1 - clamp((k - 0.7) / 0.3)); g.translate(spot.x, spot.y); g.rotate(k * 0.8);
    for (let i = 0; i < 10; i++) { const long = size * (i % 2 ? 0.86 : 1.12) * open; g.save(); g.rotate((i * Math.PI) / 5); g.scale(size * 0.8, long); ray(g); g.restore(); }
  });
  light.toss('spark', { x: spot.x, y: spot.y, n: 12, speed: [110 * z, 300 * z], size: [3.5 * z, 7.5 * z], life: [380, 800], shapes: ['five', 'star'], colors: ['#ffd23f', '#fff3a8', '#ffffff'], fall: 420, drag: 1.6 });
  const it = typeof at === 'function' ? at() : at;
  if (it instanceof Element) s.run(it.querySelector('svg') ?? it, [{ transform: 'none' }, { transform: 'scale(1.16, .8)', offset: 0.16 }, { transform: 'translateY(-26%) scale(.92, 1.12) rotate(5deg)', offset: 0.42 }, { transform: 'scale(1.12, .86)', offset: 0.68 }, { transform: 'translateY(-7%) rotate(-3deg)', offset: 0.84 }, { transform: 'none' }].map((k) => ({ transformOrigin: '50% 93%', ...k })), { duration: 620, easing: 'ease-out' });
  await s.wait(1050);
  for (const [n, to] of [[sign, 'translateY(60%) scale(.2)'], [label, 'translateY(8px) scale(.8)']]) s.run(n, [{ opacity: 1 }, { transform: to, opacity: 0 }], { duration: 180, fill: 'forwards', easing: 'ease-in' });
  await s.wait(170);
}

/** A name stays with a pet for a moment, and what it can do. It covers neither the pet nor what the page has to say about a wild one. */
export async function tag(s, { at, type, name, words = '', big }) {
  const p = s.place(at);
  if (!p) return;
  const c = PALETTE[type], node = s.add(el('div', { class: 'pmm-tag', style: { '--light': c.light, '--main': c.main, '--dark': c.dark, '--ink': c.ink } }, el('b', {}, el('i', { html: typeBadge(type) }), name), words && el('span', {}, words)));
  const w = node.offsetWidth, h = node.offsetHeight, x = p.x - w / 2, said = [...(s.node.closest('.g-packmates')?.querySelectorAll('.pm-trick') ?? [])].map((n) => s.place(n)).filter(Boolean).map((r) => ({ left: r.x - r.w / 2, top: r.y - r.h / 2, right: r.x + r.w / 2, bottom: r.y + r.h / 2 }));
  const places = [[x, p.y - p.w / 2 - h - 2], ...said.flatMap((r) => [[x, r.bottom + 3], [x, r.top - h - 3]]).filter(([, y]) => Math.abs(y + h / 2 - p.y) < p.w * 1.4 + h / 2), [x, p.y + p.w / 2 + 4]];
  const place = free(s, w, h, places, [around(p, 0.44), ...said]);
  Object.assign(node.style, { left: `${place.left}px`, top: `${place.top}px` });
  s.run(node, [{ transform: 'translateY(8px) scale(.6)', opacity: 0 }, { transform: 'translateY(-3px) scale(1.06)', opacity: 1, offset: 0.6 }, { transform: 'none' }], { duration: 220, easing: 'ease-out' });
  const card = s.node.closest('.g-packmates')?.querySelector('.pm-tip'); // the card of the page says the same, and more: where it opens, this one goes
  const under = () => { if (!card || card.hidden) return false; const a = card.getBoundingClientRect(), b = node.getBoundingClientRect(); return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; };
  for (let left = words ? 1900 : big ? 1500 : 1200; left > 0 && !under(); left -= 100) await s.wait(100);
  s.run(node, [{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
  await s.wait(150);
}
