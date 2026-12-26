// A pet grows. The second form is quick and cheerful and happens inside a round frame. The last form is the great event of a run: the same frame, but it goes
// dark, a heart beats three times, everything falls into one point, it is silent, and then the frame bursts and somebody stands there who would not fit in it.
//
// One clock tells everything: every position follows from the time `t`, for the creature as for the light around it, so they never part. The creatures are
// sheets of pixels. The browser itself moves them, so they go on smoothly when the page has something else to do.
import { el } from '../../../core/dom.js';
import { fit, isDrawn } from '../art/creatures.js';
import { face, figure, FOOT, padOf, picture, sharp, sheetOf, stood } from '../art/picture.js';
import { typeBadge } from '../art/things.js';
import { eggSVG } from './egg.js';
import { chances, clamp, EMBLEMS, inn, lerp, out, over, bump, PALETTE, warm } from './light.js';
import { aura, between, blank, pixels, shapeFor, trace } from './shape.js';
import { eggFlight, nest, opens, tag } from './small.js';
import { banner, colors, fade, figures, lettered, night, rise, STAR } from './text.js';

const TAU = Math.PI * 2;
// From `name` to `leave` it stands there, with its name: so long that both can say it aloud and laugh about it. Whoever is in a hurry taps.
const QUICK = { in: 240, white: 200, melt: 390, pop: 720, name: 770, words: 930, leave: 2400, home: 2660 };
const GREAT = { in: 300, beats: [430, 770, 1060], fall: 1250, silence: 1370, pop: 1520, name: 1700, words: 1980, leave: 3960, home: 4260 };

/** Where everything stands, on a phone held upright, on its side, and on a wide screen. `R`: radius of the frame. */
export function layout(w, h, big) {
  if (w > h * 1.15 && h < 560) { const R = Math.min(h * (big ? 0.27 : 0.33), w * 0.16); return { how: 'low', cx: w * 0.29, cy: h * (big ? 0.52 : 0.5), R, room: w * 0.5, x: w * 0.29 + R * (big ? 1.75 : 1.35), high: h * 0.24 }; }
  const wide = w > h, R = Math.min(w * (big ? 0.3 : 0.37), h * (wide ? (big ? 0.175 : 0.225) : big ? 0.165 : 0.21)), cy = h * (big ? 0.45 : 0.4);
  return { how: wide ? 'wide' : 'tall', cx: w / 2, cy, R, room: Math.min(w * 0.94, 1100), y: cy + R * (big ? 1.08 : 1.26), high: h * 0.13 };
}

/** How large the old one and the new one are, before a frame of the radius R. */
const sizes = (R, big) => [R * (big ? 1.5 : 1.42), R * (big ? 2.95 : 1.8)];

/** A light edge around it, as on a sticker: so it can be read before anything. */
const edges = (shape, c) => (g) => { for (const [far, color] of [[0.05, c.ink], [0.034, '#fff']]) { const p = new Path2D(); trace(p, shape, { x: 0, y: 0, size: 1 }, far); g.fillStyle = color; g.fill(p); } };

const ready = new Map(), KEPT = 8, soon = globalThis.requestIdleCallback ?? ((fn) => setTimeout(fn, 60));
const read = (svg, px, pad) => picture(svg, px * (1 + 2 * pad), px * (1 + 2 * pad), pad);
/**
 * What has to be read for an evolution. That takes a slow phone half a second, so `prepare` in moments.js asks for it while nobody waits, and then the page
 * may breathe after every step. `now`: somebody waits, and will use it up. Only images are kept: a sheet of pixels is made quickly, but it is ten megabytes,
 * and a phone has room for few of them. `old(px)`, `young(px)`: make one, so many pixels wide. `shell`: it comes out of an egg, not out of its last form.
 * What stands in for a drawing that has not come is used this once and not kept.
 */
export function artFor({ w, h, load, draw }, id, form, type, now = false, shell = false) {
  const key = `${id}.${form}${shell ? '.egg' : ''}`, big = form > 2, { R } = layout(w, h, big), [S1, S2] = sizes(R, big), pads = [shell ? 0.16 : padOf(id, form - 1), padOf(id, form)];
  let it = ready.get(key);
  if (!it) {
    it = { now, go: null };
    const breathe = () => (it.now ? null : new Promise((ok) => { it.go = ok; soon(ok); })), before = () => (shell ? eggSVG(type, 'pmm-in') : draw(id, form - 1)), after = () => draw(id, form);
    it.art = Promise.all([shell || load(id, form - 1), load(id, form)]).then(async () => {
      const had = shell || isDrawn(id, form - 1), has = isDrawn(id, form);
      if (!had || !has) ready.delete(key);
      const a = await shapeFor(shell ? `egg.${type}` : `${id}.${form - 1}`, before, had); await breathe();
      const b = await shapeFor(`${id}.${form}`, after, has); await breathe();
      const first = await read(before(), sharp(S1), pads[0]); await breathe();
      const next = await read(after(), sharp(S2), pads[1]); await breathe();
      warm(type);
      return { a, b, pads, window: await pixels(frame(type), Math.round(3.6 * R)), old: (px) => sheetOf(first, px, pads[0]), young: (px) => sheetOf(next, px, pads[1], { under: edges(b, PALETTE[type]) }) };
    });
    it.art.catch(() => ready.delete(key));
    ready.set(key, it);
    if (ready.size > KEPT) ready.delete(ready.keys().next().value);
  }
  if (now) { ready.delete(key); it.now = true; it.go?.(); }
  return it.art;
}

/** The round window in the colours of a type. */
function frame(type) {
  const { light, main, dark, deep, ink } = PALETTE[type], rays = Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * TAU, b = a + TAU / 24; return `M0 0L${(100 * Math.sin(a)).toFixed(1)} ${(-100 * Math.cos(a)).toFixed(1)}L${(100 * Math.sin(b)).toFixed(1)} ${(-100 * Math.cos(b)).toFixed(1)}Z`; }).join('');
  return `<svg viewBox="-120 -120 240 240" xmlns="http://www.w3.org/2000/svg"><circle r="104" fill="${dark}"/><path d="${rays}" fill="${main}" opacity=".55"/><circle r="58" fill="${main}"/><circle r="36" fill="${light}" opacity=".6"/><path d="M-104 0A104 104 0 0 0 104 0A150 150 0 0 1 -104 0Z" fill="${deep}" opacity=".35"/><circle r="105" fill="none" stroke="${ink}" stroke-width="24"/><circle r="105" fill="none" stroke="${main}" stroke-width="13"/><path d="M-96 -43A105 105 0 0 1 -20 -103M4 -105A105 105 0 0 1 26 -101.700" fill="none" stroke="${light}" stroke-width="6" stroke-linecap="round"/></svg>`;
}

/** The name, letter by letter, as many stars as its form, and what it can do now. `more` puts the sentence in, a step of its own, because to set all of it at once takes a slow phone more than a frame. */
function caption(s, L, { type, name, words, form }) {
  const big = form > 2, word = lettered(s, name, { room: L.room, high: L.high * (big ? 1 : 0.8), slam: big }), stars = Array.from({ length: form }, () => el('i', { html: STAR }));
  const rank = el('div', { class: 'pmm-rank', style: { fontSize: `${word.size * (big ? 0.44 : 0.4)}px` } }, stars), line = words ? el('p', { class: 'pmm-words is-hidden' }, el('i', { html: typeBadge(type) }), el('span', {}, figures(words))) : null;
  const node = el('div', { class: `pmm-caption is-${L.how} is-hidden`, style: { ...colors(type), left: L.x ? `${L.x}px` : 0, right: 0, top: L.y ? `${L.y}px` : '50%' } }, rank, word.node), more = () => { if (line && !line.parentNode) node.append(line); };
  return {
    node, more,
    name() {
      more(); node.classList.remove('is-hidden'); word.play();
      stars.forEach((n, i) => s.run(n, [{ transform: 'scale(0) rotate(-120deg)' }, { transform: 'scale(1.5) rotate(14deg)', offset: 0.6 }, { transform: 'none' }], { duration: 340, delay: (big ? 260 : 90) + i * 110, fill: 'backwards', easing: 'ease-out' }));
    },
    words() { if (line) { line.classList.remove('is-hidden'); rise(s, line); } },
    away() { fade(s, node); },
  };
}

/** The outline of a shape, further and further out, each of them traced only once. `size`: how large its frame is. */
function outlines(shape, size) {
  const had = new Map(), STEP = 0.04;
  return (path, far) => {
    const n = Math.round(far / STEP), at = Math.max(0.012, n * STEP), k = (size * (0.5 + far)) / (0.5 + at);
    if (!had.has(n)) { const p = new Path2D(); trace(p, shape, { x: -0.5, y: -0.5, size: 1 }, at); had.set(n, p); }
    path.addPath(had.get(n), new DOMMatrix([k, 0, 0, k, 0, (0.5 - FOOT) * size]));
  };
}
/** Three bands of light that run away from a creature, each still in its shape. */
function bands(g, outline, colors, k, wide, reach) {
  colors.forEach((color, i) => {
    const q = clamp(k * 1.35 - i * 0.16);
    if (q <= 0 || q >= 1) return;
    const far = reach * out(q) + 0.02, p = new Path2D();
    outline(p, far); outline(p, Math.max(0.012, far - wide * (1 - q)));
    g.globalAlpha = Math.min(1, (1 - q) * 1.8); g.fillStyle = color; g.fill(p, 'evenodd');
  });
  g.globalAlpha = 1;
}

/** The page has a picture of its own of every pet. That of the new form is painted before it is needed: until then the page would still show the old one. */
export async function paintThere(node, id, form) {
  const wide = node?.matches?.('.pm-figure') && Math.min(node.clientWidth, node.clientHeight);
  if (!wide) return;
  const next = figure(id, form, wide);
  await next.ready;
  next.drop();
}
/** The page has the new form now. Is its picture there, too? */
const arrived = async (s, at) => { const it = typeof at === 'function' ? at() : at; if (it?.ready) await s.until(it.ready, 500); };

/** On the page every form stands in a scale of its own: how much larger is the frame of this one there than that of the form before? */
const grown = (id, form) => fit(id, form) / fit(id, form - 1);

/** It fills the page. `credit`: whose it is, and who gave the last piece, if that is worth a word. `shell`: a last form that comes out of an egg, `lie`: the one that waits there may go. */
export async function evolve(s, { id, form, type, name, words, at, egg, swap, credit = null, shell = false, lie = () => {} }) {
  const big = form > 2, T = big ? GREAT : QUICK, c = PALETTE[type], L = layout(s.w, s.h, big), { cx, cy, R } = L, foot = cy + R * (big ? 0.9 : 0.8);
  const [S1, S2] = sizes(R, big), place = s.place(at) ?? { x: cx, y: cy, w: S1 * 0.6 }, home = shell ? nest(place) : place, last = shell ? place.w : place.w * grown(id, form);
  const dim = s.add(night(c)), dark = s.add(el('div', { class: 'pmm-night' }));
  s.run(dim, [{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
  const back = s.light(), art = await s.until(artFor(s, id, form, type, true, shell), 2500);
  if (!art) return; // the drawings do not come: then the new one simply stands there
  const old = s.add(stood(art.old(sharp(S1)), { x: cx, foot, size: S1, pad: art.pads[0] })), front = s.light(), whose = credit && banner(s, credit, L.how === 'low' ? L.x : 0);
  let grownUp = null;
  /** The new one, a large sheet: painted when the start is over, and at the latest when it is needed. */
  const young = () => { if (!grownUp) { grownUp = stood(art.young(sharp(S2)), { x: cx, foot, size: S2, pad: art.pads[1], cls: 'is-hidden' }); s.node.insertBefore(grownUp, front.g.canvas); } return grownUp; };
  const local = (S) => ({ x: -S / 2, y: -FOOT * S, size: S }), rgb = [1, 3, 5].map((i) => parseInt(c.glow.slice(i, i + 2), 16));
  let text = null;
  const write = () => { if (!text) { text = caption(s, L, { type, name, words, form }); s.add(text.node); } };

  if (s.calm) {
    write();
    old.classList.add('is-hidden'); young().classList.remove('is-hidden');
    text.name(); text.words();
    back.still((g) => { g.save(); g.translate(cx, cy); g.scale(R, R); EMBLEMS[type](g, 5000, big); g.restore(); g.drawImage(art.window, cx - 1.2 * R, cy - 1.2 * R, 2.4 * R, 2.4 * R); });
    await s.wait(big ? 3000 : 2200);
    return;
  }
  s.hide(at); lie();
  s.pace.wait(T.in + 60).then(() => { if (s.node.isConnected) write(); });
  s.pace.wait(T.in + 105).then(() => { if (s.node.isConnected) text?.more(); });
  s.pace.wait(T.in + 150).then(() => { if (s.node.isConnected) young(); });
  s.pace.wait(T.in + 240).then(() => paintThere(typeof at === 'function' ? at() : at, id, form)); // out of sight, and not together with everything else at the start

  // ---- where the pet is at the time t, and how it is stretched
  const r = chances(3);
  const cracks = Array.from({ length: 9 }, (_, i) => { let a = (i / 9) * TAU + r() * 0.4, d = 1.02; const line = [[Math.cos(a) * d, Math.sin(a) * d]]; for (let k = 0; k < 4; k++) { a += (r() - 0.5) * 0.42; d -= 0.11 + r() * 0.12; line.push([Math.cos(a) * d, Math.sin(a) * d]); } return line; });
  const pulse = (t) => { let v = 0; T.beats.forEach((b, i) => { const k = t - b; if (k > 0) v = Math.max(v, Math.exp(-k / 150) * (0.55 + i * 0.22)); }); return v; };
  function stand(t) {
    const S = t < T.pop ? S1 : S2, fromFoot = home.y + home.w * (FOOT - 0.5), pose = { x: 0, y: 0, sx: 1, sy: 1, turn: 0 };
    if (t < T.in || t > T.leave) { // from its place in the line and back to it, in an arc
      const k = t < T.in ? out(t / T.in) : 1 - inn((t - T.leave) / (T.home - T.leave)) ** 0.6, z = lerp((t < T.in ? home.w : last) / S, 1, k);
      pose.x = (home.x - cx) * (1 - k); pose.y = (fromFoot - foot) * (1 - k) - s.h * 0.07 * bump(k); pose.sx = pose.sy = z; pose.turn = -0.22 * bump(k) * Math.sign(home.x - cx || 1);
    } else if (t < T.pop) {
      const wait = big ? clamp((t - T.in) / (T.fall - T.in)) : clamp((t - T.in) / (T.pop - T.in)), shake = R * (big ? 0.004 + 0.022 * wait ** 2 : 0.012 * wait);
      pose.x = Math.sin(t / 11) * shake; pose.y = Math.cos(t / 13) * shake * 0.6;
      const squash = big ? pulse(t) * 0.16 : 0.12 * bump((t - T.in) / 190);
      pose.sx = 1 + squash; pose.sy = 1 - squash * 0.9;
      if (big && t > T.fall) { const k = inn((t - T.fall) / (T.silence - T.fall)); pose.sx *= 1 - k; pose.sy *= 1 + 0.5 * bump(k) - k; pose.y -= R * 0.9 * k; pose.turn = k * 1.4; }
    } else {
      const k = t - T.pop, breath = 0.016 * clamp((k - 760) / 400) * Math.sin((k - 760) / 260); // it lives while it stands there
      if (big) { const slam = 1 + 0.9 * (1 - clamp(k / 130)) ** 2, ring = Math.exp(-k / 170) * Math.cos(k / 52); pose.sx = slam * (1 + (k > 100 ? 0.13 * ring : 0)); pose.sy = slam * (1 - (k > 100 ? 0.15 * ring : 0)); } else {
        const ring = Math.exp(-k / 150) * Math.cos(k / 46), hop = bump((k - 130) / 260) + 0.45 * bump((k - 400) / 200);
        pose.sx = 1 - 0.2 * ring; pose.sy = 1 + 0.24 * ring; pose.y = -R * 0.26 * hop; pose.turn = 0.07 * bump((k - 130) / 260) - 0.05 * bump((k - 400) / 200);
      }
      pose.sx -= 0.6 * breath; pose.sy += breath;
    }
    return pose;
  }
  const onto = (g, t) => { const { x, y, turn, sx, sy } = stand(t); g.translate(cx + x, foot + y); g.rotate(turn); g.scale(sx, sy); };
  /** The same for the creature itself, as one long animation. */
  const moves = (node, from, to) => {
    const n = Math.ceil((to - from) / 16);
    s.run(node, Array.from({ length: n + 1 }, (_, i) => { const { x, y, turn, sx, sy } = stand(Math.min(to - 0.01, from + ((to - from) * i) / n)); return { transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${turn.toFixed(4)}rad) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})` }; }), { duration: to - from, fill: 'forwards' });
  };

  // ---- behind it: the frame, the emblem of its type, the bands of light
  const mix = blank(), outline = outlines(art.b, S2), shards = Array.from({ length: 16 }, (_, i) => ({ a: ((i + 0.5) / 16) * TAU, v: 1.8 + r() * 2.6, spin: (r() - 0.5) * 14, up: r() * 1.2 }));
  back.act(T.home, (g, _, t) => {
    const gone = clamp((t - T.leave) / 200), open = over(t / 300, 1.6) * (1 - inn(gone)), after = t - T.pop;
    if (big && t > T.fall && t < T.pop) { // almost nothing is left
      const k = clamp((t - T.fall) / (T.silence - T.fall)); g.globalAlpha = 0.9 * (1 - k) + 0.1;
    }
    if (big && after < 0) { // light rises behind it, more with every beat
      const k = clamp((t - T.in) / (T.fall - T.in)) * (t < T.fall ? 1 : 1 - clamp((t - T.fall) / 90)), wide = R * (0.5 + 0.7 * k + 0.5 * pulse(t));
      if (k > 0) { g.globalAlpha = 1; back.beam(cx, wide, c.glow, 0.5 * k); }
    }
    if (after > 0 && gone < 1) { g.save(); g.globalAlpha = 1 - gone; g.translate(cx, cy); g.scale(R * (1 - 0.3 * gone), R * (1 - 0.3 * gone)); EMBLEMS[type](g, after, big); g.restore(); }
    if (open > 0.01 && (!big || after < 0)) {
      const size = R * open * (1 + 0.05 * (big ? pulse(t) : bump((t - T.pop) / 240)));
      g.drawImage(art.window, cx - 1.2 * size, cy - 1.2 * size, 2.4 * size, 2.4 * size);
      if (big && t > T.beats[0]) { // it does not hold much longer
        const far = clamp((t - T.beats[0]) / 700); g.save(); g.translate(cx, cy); g.scale(size, size); g.lineCap = g.lineJoin = 'round';
        cracks.forEach((line, i) => { const k = clamp(far * 1.7 - (i % 3) * 0.3); if (k <= 0) return; for (const [color, thick] of [[c.ink, 0.05], [c.light, 0.018]]) { g.beginPath(); g.moveTo(...line[0]); for (let j = 1; j < line.length; j++) { const q = clamp(k * (line.length - 1) - (j - 1)); if (q <= 0) break; g.lineTo(lerp(line[j - 1][0], line[j][0], q), lerp(line[j - 1][1], line[j][1], q)); } g.strokeStyle = color; g.lineWidth = thick; g.stroke(); } });
        g.restore();
      }
    }
    if (after > 0 && after < 620) { g.save(); onto(g, t); bands(g, outline, big ? ['#ffffff', c.light, c.main, c.dark] : ['#ffffff', c.light, c.main], after / (big ? 620 : 520), big ? 0.26 : 0.17, big ? 0.98 : 0.62); g.restore(); }
  });

  // ---- before it: the white shape that melts, sparks, splinters, the flash
  const white = big ? T.beats[0] : T.white;
  let swapped = false;
  front.act(T.home, (g, _, t) => {
    const after = t - T.pop, a = big ? clamp((t - white) / 200) : clamp((t - white) / 170);
    if (!swapped && (big ? t > white + 210 : t > T.melt)) { swapped = true; old.classList.add('is-hidden'); }
    if (after < (big ? 210 : 130) && a > 0 && !(big && t > T.silence && t < T.pop)) {
      let k = after >= 0 ? 1 : 0;
      if (after < 0) k = big ? Math.min(0.92, pulse(t) * 0.8 + 0.25 * clamp((t - white) / 800)) : over((t - T.melt) / (T.pop - T.melt - 30), 1.3);
      between(art.a, art.b, k, mix);
      const S = after >= 0 ? S2 : lerp(S1, big ? S1 * 1.12 : S2, clamp(k)), box = local(S), p = new Path2D();
      g.save(); g.globalAlpha = after > 0 ? 1 - after / (big ? 210 : 130) : a; onto(g, t);
      if (after < 0) { const light = aura(mix, rgb, 0.15 + (big ? 0.03 * pulse(t) : 0)); g.save(); g.globalCompositeOperation = 'lighter'; g.drawImage(light.image, box.x - light.pad * S, box.y - light.pad * S, S * (1 + 2 * light.pad), S * (1 + 2 * light.pad)); g.restore(); }
      trace(p, mix, box); g.fillStyle = '#fff'; g.fill(p);
      g.restore();
    }
    if (big && after < 0 && t > T.fall) { const k = (t - T.fall) / (T.pop - T.fall), y = foot - R * 0.9; front.glow(cx, y, R * (0.16 + 0.05 * Math.sin(t / 14)), '#ffffff', 0.9); front.stamp('star', '#ffffff', cx, y, 5 + 5 * bump(k) + 1.5 * Math.sin(t / 16), k * 2, 'none'); }
    if (big && after > 0 && after < 760) { // the frame flies apart
      const q = after / 760, sec = after / 1000;
      for (const p of shards) { const d = 1.02 + p.v * out(q) * 0.9; front.stamp('splinter', c.main, cx + Math.cos(p.a) * d * R, cy + Math.sin(p.a) * d * R + (sec * sec * 1.9 - p.up * sec) * R, 0.17 * R, p.a + p.spin * sec, c.ink, q > 0.7 ? (1 - q) / 0.3 : 1); }
    }
  });
  /** Light that is drawn in from all sides. */
  const gather = (n, far, ms, delay = 0) => { const y = foot - S1 * 0.45, from = chances(n * 7 + Math.round(delay)); for (let i = 0; i < n; i++) { const a = from() * TAU, d = R * far * (0.8 + from() * 0.5), late = from() * ms * 0.5, size = 3 + from() * 5, color = from() > 0.5 ? c.light : '#ffffff'; front.act(ms, (g, k) => { const q = inn(k), x = cx + Math.cos(a + k * 0.9) * d * (1 - q); front.stamp('star', color, x, y + Math.sin(a + k * 0.9) * d * (1 - q), size * bump(k * 0.9 + 0.08), k * 5, 'none'); }, delay + late); } };

  // ---- the script
  moves(old, 0, (big ? white : T.melt) + 220);
  s.sound(big ? 'gather' : 'grow');
  if (big) {
    gather(26, 3, 520, 260); gather(34, 3.4, 420, 620); gather(40, 3.8, 330, 900);
    s.run(dark, [{ opacity: 0 }, { opacity: 0.75 }], { duration: T.fall - T.in, delay: T.in, fill: 'forwards' });
    let then = 0;
    for (const b of T.beats) { await s.wait(b - then); then = b; s.sound('heartbeat'); }
    await s.wait(T.pop - then);
    dark.style.background = c.dark;
    s.run(dark, [{ opacity: 0.6 }, { opacity: 0 }], { duration: 500, fill: 'forwards' });
    s.sound('glory');
    s.run(s.node, [0, 14, -11, 8, -6, 4, -2, 0].map((v, i) => ({ transform: `translate(${v * (i % 2 ? 0.6 : 1)}px, ${v}px)` })), { duration: 420 });
  } else {
    gather(18, 1.5, 380, 160);
    await s.wait(T.pop);
    s.sound('grown');
  }
  s.flash('#fff', big ? 0.92 : 0.4, big ? 190 : 130);
  young().classList.remove('is-hidden'); moves(young(), T.pop, T.home);
  const spots = trace(new Path2D(), art.b, { x: cx - S2 / 2, y: foot - FOOT * S2, size: S2 }), y = foot - S2 * 0.45, z = R / 110;
  front.toss(type, { x: cx, y, from: spots, n: big ? 60 : 26, speed: big ? [260 * z, 980 * z] : [140 * z, 520 * z], size: big ? [7 * z, 19 * z] : [6 * z, 13 * z], life: big ? [700, 1700] : [450, 900] });
  if (big) { front.toss(type, { x: cx, y, from: spots, n: 26, speed: [90 * z, 420 * z], size: [6 * z, 14 * z], life: [900, 1900], delay: 260 }); back.ring(cx, foot, R * 0.6, R * 4, c.light, { ms: 620, line: 22, flat: 0.26 }); }
  await s.wait(T.name - T.pop);
  write(); text.name();
  await s.wait(T.words - T.name);
  text.words();
  await s.wait(T.leave - T.words);
  text.away(); fade(s, whose); fade(s, dim, T.home - T.leave);
  if (egg?.to) { egg.flying = true; s.also(eggFlight, { ...egg, from: { x: cx, y } }); }
  await s.wait(T.home - T.leave + 20); // its way ends with a frame, not with a timer
  if (shell) s.show();
  swap(); await arrived(s, at); s.show();
  fade(s, young(), 110); // the light edge goes, the pet of the page is there already
  await s.wait(110);
}

/**
 * An egg of mine in which somebody rare lies, or somebody who has grown already. It comes to the middle, opens in the same round frame, and what has jumped out
 * of it stands there with its name. `lie`: the egg that has been waiting at its place may go.
 */
export async function hatchGreat(s, { id, form = 1, type, name, words, at, swap, credit = null, lie = () => {} }) {
  const c = PALETTE[type], L = layout(s.w, s.h, false), { cx, cy, R } = L, S = R * 1.7, foot = cy + R * 0.8, stands = { x: cx, y: foot - S * (FOOT - 0.5), w: S }, home = s.place(at) ?? { ...stands, w: S * 0.4 };
  const dim = s.add(night(c));
  s.run(dim, [{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
  const back = s.light();
  await s.until(s.load(id, form), 1500);
  const pad = padOf(id, form), real = isDrawn(id, form), svg = s.draw(id, form), { eyes } = face(svg), breathe = () => s.wait(16);
  await breathe();
  const shape = await s.until(shapeFor(`${id}.${form}`, () => svg, real), 1500); await breathe();
  const read = shape && await s.until(picture(svg, sharp(S) * (1 + 2 * pad), sharp(S) * (1 + 2 * pad), pad), 1500); await breathe();
  if (!read) return; // the drawings do not come: then it simply stands there
  const pet = sheetOf(read, sharp(S), pad, { under: edges(shape, c) }), round = await pixels(frame(type), Math.round(3.6 * R)), text = caption(s, L, { type, name, words, form }), whose = credit && banner(s, credit, L.how === 'low' ? L.x : 0);
  warm(type);
  if (s.calm) {
    s.add(stood(pet, { x: cx, foot, size: S, pad }), text.node); text.name(); text.words();
    back.still((g) => { g.save(); g.translate(cx, cy); g.scale(R, R); EMBLEMS[type](g, 5000, false); g.restore(); g.drawImage(round, cx - 1.2 * R, cy - 1.2 * R, 2.4 * R, 2.4 * R); });
    await s.wait(2400);
    return;
  }
  s.hide(at);
  let now = 0, opened = Infinity, left = Infinity;
  back.act(9000, (g, _, t) => {
    now = t;
    const gone = clamp((t - left) / 200), size = R * over(t / 300, 1.6) * (1 - inn(gone)) * (1 + 0.06 * bump((t - opened) / 260)), after = t - opened;
    if (after > 0 && gone < 1) { g.save(); g.globalAlpha = 1 - gone; g.translate(cx, cy); g.scale(R * (1 - 0.3 * gone), R * (1 - 0.3 * gone)); EMBLEMS[type](g, after, false); g.restore(); }
    if (size > 1) g.drawImage(round, cx - 1.2 * size, cy - 1.2 * size, 2.4 * size, 2.4 * size);
  });
  s.sound('gather');
  s.pace.wait(420).then(() => { if (s.node.isConnected) { s.add(text.node); text.more(); } }); // it takes a slow phone more than one frame, so not at the start and not at the end
  await opens(s, stands, { type, pet, pad, eyes, from: home, begun: lie, open() { opened = now; s.flash('#fff', 0.35, 130); } });
  await s.wait(250);
  s.sound('grown');
  back.ring(cx, foot, R * 0.5, R * 2.4, c.light, { ms: 480, line: 13, flat: 0.26 });
  back.toss(type, { x: cx, y: foot, n: 18, speed: [160 * (R / 110), 460 * (R / 110)], size: [5 * (R / 110), 11 * (R / 110)], life: [450, 950], angle: [-Math.PI, 0] });
  text.name();
  s.run(pet, Array.from({ length: 41 }, (_, i) => { const t = i * 50, b = 0.016 * clamp((t - 300) / 400) * Math.sin((t - 300) / 260); return { transform: `scale(${(1 - 0.6 * b).toFixed(4)}, ${(1 + b).toFixed(4)})` }; }), { duration: 2000 });
  await s.wait(160);
  text.words();
  await s.wait(1540);
  left = now;
  text.away(); fade(s, whose); fade(s, dim, 260);
  const fromFoot = home.y + home.w * (FOOT - 0.5), turn = -0.22 * Math.sign(home.x - cx || 1);
  s.run(pet, Array.from({ length: 17 }, (_, i) => { const k = 1 - inn(i / 16) ** 0.6; return { transform: `translate(${((home.x - cx) * (1 - k)).toFixed(1)}px, ${((fromFoot - foot) * (1 - k) - s.h * 0.07 * bump(k)).toFixed(1)}px) rotate(${(turn * bump(k)).toFixed(3)}rad) scale(${lerp(home.w / S, 1, k).toFixed(4)})` }; }), { duration: 260, fill: 'forwards' });
  await s.wait(280);
  s.show(); swap(); await arrived(s, at);
  fade(s, pet, 110);
  await s.wait(110);
}

/** Small, at the place where that pet stands, so that nobody is thrown out of what they are doing. Its name stays there for a moment, and if it is mine, what it can do. */
export async function evolveThere(s, { id, form, type, name, words = '', mine = false, at, egg, swap }) {
  const place = s.place(at), big = form > 2, c = PALETTE[type], fly = () => { if (egg?.to) { egg.flying = true; s.also(eggFlight, { ...egg, from: place }); } };
  const said = { at, type, name, words: mine ? words : '', big };
  if (!place || s.calm) { swap(); if (place) s.also(tag, said); return; }
  const W = place.w, S = W * grown(id, form), { x: cx } = place, foot = place.y + W * (FOOT - 0.5), z = S / 90, // W, S: how wide it was, and how wide it is now
    boxed = (size) => ({ x: -size / 2, y: -FOOT * size, size }), T = big ? { melt: 330, pop: 720, end: 1500 } : { melt: 180, pop: 460, end: 1050 };
  const far = S * (big ? 1.7 : 1.2), room = { x: cx - far, y: place.y - far, w: 2 * far, h: 2 * far }, art = await s.until(artFor(s, id, form, type, true), 1500);
  if (!art) return;
  const back = s.light(room), outline = outlines(art.b, S), [old, young] = [[art.old, W], [art.young, S]].map(([sheet, size], i) => stood(sheet(sharp(size)), { x: cx, foot, size, pad: art.pads[i], cls: i ? 'is-hidden' : '' }));
  s.add(old, young); s.hide(at);
  paintThere(typeof at === 'function' ? at() : at, id, form);
  const front = s.light(room);
  const mix = blank(), stretch = (after, t) => { const ring = after > 0 ? Math.exp(-after / 130) * Math.cos(after / 45) : 0, beat = big && after < 0 ? 0.08 * Math.sin(t / 34) * clamp(t / 400) : 0; return [1 - 0.18 * ring + beat, 1 + 0.22 * ring - beat]; };
  s.sound(big ? 'grown' : 'pop');
  s.run(old, [{ opacity: 1 }, { opacity: 0 }], { duration: 60, delay: 120, fill: 'forwards' });
  back.act(T.end, (g, _, t) => {
    const after = t - T.pop, gone = 1 - clamp((t - T.end + 260) / 240);
    if (after < 0) { back.glow(cx, place.y, S * (0.5 + 0.5 * clamp(t / T.pop)), c.glow, 0.7 * clamp(t / 200)); return; }
    g.save(); g.translate(cx, place.y); g.scale(S * 0.36, S * 0.36); g.globalAlpha = gone; EMBLEMS[type](g, after * 1.3, big); g.restore();
    g.save(); g.translate(cx, foot); bands(g, outline, ['#ffffff', c.light, c.main], after / 460, 0.2, big ? 0.95 : 0.6); g.restore();
  });
  front.act(T.pop + 170, (g, _, t) => {
    const after = t - T.pop, a = after < 0 ? clamp(t / 150) : 1 - after / 160, p = new Path2D();
    if (a <= 0) return;
    const k = after < 0 ? clamp(over((t - T.melt) / (T.pop - T.melt), 1.6), 0, 1.1) : 1;
    between(art.a, art.b, k, mix);
    g.translate(cx, foot); g.scale(...stretch(after, t)); trace(p, mix, boxed(lerp(W, S, k)));
    g.globalAlpha = a; g.lineJoin = 'round'; g.lineWidth = S * 0.05; g.strokeStyle = c.glow; g.stroke(p); g.fillStyle = '#fff'; g.fill(p);
  });
  await s.wait(T.pop);
  young.classList.remove('is-hidden');
  s.run(young, Array.from({ length: 12 }, (_, i) => { const [x, y] = stretch(i * 40 + 1, 0); return { transform: i === 11 ? 'none' : `scale(${x}, ${y})` }; }), { duration: 440 });
  front.toss(type, { x: cx, y: place.y, from: trace(new Path2D(), art.b, { x: cx - S / 2, y: foot - FOOT * S, size: S }), n: big ? 22 : 12, speed: [70 * z, 260 * z], size: [3.5 * z, 7 * z], life: [350, 750] });
  s.also(tag, said);
  await s.wait(big ? 380 : 240);
  fly();
  await s.wait(T.end - T.pop - (big ? 380 : 240) - 130);
  swap(); await arrived(s, at); s.show();
  s.run(young, [{ opacity: 1 }, { opacity: 0 }], { duration: 110, fill: 'forwards' });
  await s.wait(110);
}
