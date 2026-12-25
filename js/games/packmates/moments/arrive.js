// A new floor. First the land and what it gives, then the wave (or the ash, or the clouds) rolls over it, and in the dark there is somebody: a shape and two
// eyes. Then its own light goes on, the lamp of one, the moon of another, and shows who rules here, and with which rule.
import { el } from '../../../core/dom.js';
import { landPicture } from '../art/lands.js';
import { padOf, painted, sharp, smaller, tinted } from '../art/picture.js';
import { landSign, ruleSign } from '../art/things.js';
import { bump, chances, clamp, EMBLEMS, inn, lerp, once, out, PALETTE, warm } from './light.js';
import { backdrop, glance } from './sprite.js';
import { colors, figures, lettered, rise } from './text.js';

const TAU = Math.PI * 2;
const MORE = 24; // px that the wave and the bank go beyond the page on both sides, because everything shakes
/** Where each of them carries its light, in parts of the drawing. They look to the left here, as in a fight. */
const LIGHTS = { beamouth: [0.21, 0.15], nautilstrom: [0.67, 0.5], tortoracle: [0.57, 0.21], ashcendant: [0.3, 0.55], obscuram: [0.28, 0.28], rockabilla: [0.46, 0.61], rocumulus: [0.5, 0.37], thunderhart: [0.36, 0.31], moonarch: [0.55, 0.55] };

/** An edge from one side to the other, breaking waves or round puffs, and everything below it. `y(q)`: how high it is at q, from 0 on the left to 1 on the right. */
function edge(kind, w, floor, size, seed, y) {
  const r = chances(seed), from = -size * (0.3 + r() * 0.5), n = (v) => v.toFixed(1);
  let x = from, d = `M${n(x)} ${n(y(x / w))}`;
  while (x < w + size * 0.3) {
    const q = kind === 'sea' ? size : size * (0.7 + r() * 0.7), a = y(x / w), b = y((x + q) / w), up = 0.42 + r() * 0.14;
    d += kind === 'sea' ? `C${n(x + q * 0.3)} ${n(a - q * 0.05)} ${n(x + q * 0.52)} ${n(a - q * up)} ${n(x + q * 0.86)} ${n(a - q * 0.4)}C${n(x + q * 0.72)} ${n(a - q * 0.3)} ${n(x + q * 0.8)} ${n(b - q * 0.02)} ${n(x + q)} ${n(b)}` : `A${n(q * 0.56)} ${n(q * (kind === 'rocks' ? 0.42 : 0.6))} 0 0 1 ${n(x + q)} ${n(b)}`;
    x += q;
  }
  return `${d}V${n(floor)}H${n(from)}Z`;
}
/** `back`: what is behind it in the dark, from above to below. `rims`: the edges of what rolls over the land. `near`: the bank before it, `flying`: what drifts about there. */
const SETS = {
  sea: { back: ['#2b7cc9', '#154596', '#081a50'], rims: ['#f1fdff', '#8fdcff', '#3f9dff'], near: ['#123c88', '#0c2c6e', '#071d52'], flying: { shapes: ['dot'], colors: ['#8fd0ff', '#5aa6ee', '#d6f1ff'], fall: -90, drag: 0.5, ink: '#1b4fa0' } },
  volcano: { back: ['#2b0d1d', '#5c1b28', '#c2452b'], rims: ['#8d4a48', '#6a2f38', '#45192a'], near: ['#7a2f30', '#56202b', '#361322'], flying: { shapes: ['flame', 'dot'], colors: ['#ff8a3a', '#ffd27a', '#ff5a3a'], fall: -130, drag: 0.5, ink: '#3b0a22' } },
  sky: { back: ['#1b1f5c', '#3b3f98', '#7f78cf'], rims: ['#dfe4ff', '#a7b0f2', '#7c87dd'], near: ['#6f7ad2', '#929cea', '#c3caff'], flying: { shapes: ['star', 'dot'], colors: ['#ffffff', '#fff0b8', '#cdd6ff'], fall: 0, drag: 0.5, ink: 'none' } },
};
/** What rolls over the land. In the end its edge is just below the upper end of the page: we are under water, in the smoke, in the clouds. */
function sheet(region, u, w, h) {
  const { back, rims } = SETS[region], H = h * 1.16, size = Math.min(w, h) * (region === 'sea' ? 0.2 : 0.3) + 24;
  return `<svg viewBox="${-MORE} 0 ${w + 2 * MORE} ${H}" aria-hidden="true"><defs><linearGradient id="${u}" x1="0" x2="0" y1="0" y2="1">${back.map((c, i) => `<stop offset="${i / 2}" stop-color="${c}"/>`).join('')}</linearGradient></defs>${rims.map((c, i) => `<path d="${edge(region, w, H, size, 3 + i * 4, () => h * (0.13 + i * 0.026))}" fill="${c}"/>`).join('')}<path d="${edge(region, w, H, size, 23, () => h * 0.222)}" fill="url(#${u})"/></svg>`;
}
/** The bank before the ruler: higher at the sides than in the middle, like a valley. */
function bank(region, w, h) {
  const H = h * 0.5, size = Math.min(w, h) * (region === 'sea' ? 0.26 : 0.24) + 20, wide = w > h, low = wide && h < 560, r = chances(77);
  const layers = SETS[region].near.map((c, i) => `<path d="${edge(region === 'sea' ? 'rocks' : region, w, H * 1.6, size, 31 + i * 5, (q) => H * ((low ? 0.82 : 0.66) + i * 0.13) - H * (low ? 0.16 : wide ? 0.62 : region === 'sea' ? 0.24 : 0.4) * Math.min(1.3, Math.abs(q * 2 - 1)) ** 2.4 * (1 - i * 0.16))}" fill="${c}"/>`);
  if (region === 'sea') { // weed grows at both ends, between the rocks
    const weed = (x, top, thick, c) => { let d = `M${x.toFixed(1)} ${H * 1.2}`; const step = H * 0.13; for (let y = H * 1.2, k = 0; y > top; y -= step, k++) d += `q${((k % 2 ? 0.5 : -0.5) * step).toFixed(1)} ${(-step / 2).toFixed(1)} 0 ${(-step).toFixed(1)}`; return `<path d="${d}" fill="none" stroke="${c}" stroke-width="${thick.toFixed(1)}" stroke-linecap="round"/>`; };
    for (const side of [0, 1]) for (let i = 0; i < (wide ? 4 : 3); i++) { const x = (0.01 + i * (wide ? 0.035 : 0.05) + r() * 0.015); layers.splice(1 + (i % 2), 0, weed(w * (side ? 1 - x : x), -H * (0.42 - i * 0.2) + r() * H * 0.2, Math.min(w, h) * 0.034, i % 2 ? '#0c2c6e' : '#0f3680')); }
  }
  return `<svg viewBox="${-MORE} ${-H / 2} ${w + 2 * MORE} ${H * 2.1}" aria-hidden="true">${layers.join('')}</svg>`; // weed grows out of it, and below there is more, because it comes up from there
}

/** One or two rulers, each with its place for the picture and for the words. */
function places(w, h, n) {
  if (w > h * 1.15 && h < 560) return n === 1 ? [{ cx: w * 0.29, cy: h * 0.52, S: Math.min(h * 0.94, w * 0.46), x: w * 0.53, y: h * 0.4, room: w * 0.45, high: h * 0.21, left: true }]
    : [0.27, 0.73].map((x) => ({ cx: w * x, cy: h * 0.42, S: Math.min(h * 0.54, w * 0.36), y: h * 0.66, room: w * 0.46, high: h * 0.12 }));
  if (w > h) return n === 1 ? [{ cx: w / 2, cy: h * 0.46, S: h * 0.52, y: h * 0.725, room: w * 0.8, high: h * 0.125 }] : [0.28, 0.72].map((x) => ({ cx: w * x, cy: h * 0.46, S: Math.min(h * 0.46, w * 0.36), y: h * 0.7, room: w * 0.42, high: h * 0.09 }));
  return n === 1 ? [{ cx: w / 2, cy: h * 0.48, S: Math.min(w * 0.92, h * 0.46), y: h * 0.735, room: w * 0.95, high: h * 0.1 }] : [0.36, 0.72].map((y) => ({ cx: w / 2, cy: h * (y - 0.03), S: Math.min(w * 0.62, h * 0.25), y: h * (y + 0.095), room: w * 0.95, high: h * 0.05 }));
}

/** For `rehearse`: each land, wave and bank once, small. */
export const tries = () => Object.keys(SETS).flatMap((region) => [
  () => backdrop(landPicture({ region, step: 1, id: 'pmm-try' }), { w: 420, h: 420 }), () => backdrop(sheet(region, 'pmm-try', 420, 420), { w: 420, h: 420 }), () => backdrop(bank(region, 420, 420), { w: 420, h: 420 }),
]);

const ORDER = ['First land', 'Second land', 'Last land'];

export async function arrive(s, { floor, region, name, gift, rulers, covered = () => {} }) {
  const { w, h } = s, set = SETS[region], spots = places(w, h, rulers.length), low = w > h * 1.15 && h < 560, dots = Math.min(w * h < 5e5 ? 2 : 1.25, globalThis.devicePixelRatio || 1);
  const DARK = 860, EYES = 1180, SHOW = 1780, NEXT = 900, END = SHOW + (rulers.length - 1) * NEXT + 1700;
  const loaded = Promise.all(rulers.map((r) => s.load(r.id, 1)));
  // It rides by from the right to the left: so much more of it is there on this side
  const RIDE = 0.46 * h, scenery = async () => backdrop(landPicture({ region, step: 1, id: 'pmm-land' }), { w: w + 1.2 * h, h, dots: Math.min(1.25, dots), from: 0.6 * h - RIDE, to: 0.6 * h + w, left: `${-RIDE}px`, top: 0, transformOrigin: `${RIDE + w / 2}px 50%` });
  const title = lettered(s, name, { room: s.w * 0.9, high: s.h * (low ? 0.3 : 0.17), cls: 'pmm-name is-land' });
  const head = el('div', { class: `pmm-floor${low ? ' is-low' : ''}`, 'data-region': region }, el('span', { class: 'pmm-floor__n' }, ORDER[floor - 1] ?? `Land ${floor}`), title.node);
  const given = el('div', { class: `pmm-gift${low ? ' is-low' : ''}`, 'data-region': region }, el('i', { html: landSign(region) }), el('p', {}, el('b', {}, gift[0]), el('span', {}, figures(gift[1]))));
  const rolling = () => backdrop(sheet(region, 'pmm-deep', w, h), { w: w + 2 * MORE, h: h * 1.16, dots, left: `${-MORE}px`, bottom: 0 });
  const shore = () => backdrop(bank(region, w, h), { w: w + 2 * MORE, h: h * 1.05, dots: Math.min(1.5, dots), left: `${-MORE}px`, top: `${h * (rulers.length > 1 ? 0.35 : 0.25)}px` }); // of two rulers one stands lower
  const cards = rulers.map((r, i) => {
    const p = spots[i], [x, y] = LIGHTS[r.id] ?? [0.5, 0.4], node = el('div', { class: 'pmm-ruler', style: { left: `${p.cx - p.S / 2}px`, top: `${p.cy - p.S / 2}px`, width: `${p.S}px`, height: `${p.S}px` } });
    const word = lettered(s, r.name, { room: p.room, high: p.high, slam: true });
    const rule = el('p', { class: 'pmm-rule' }, el('i', { html: ruleSign(r.sign ?? r.rule.id ?? 'hunt') }), el('span', {}, el('b', {}, r.rule[0]), figures(r.rule[1])));
    const text = el('div', { class: `pmm-ruled is-hidden${p.left ? ' is-left' : ''}`, style: { ...colors(r.type), left: `${p.left ? p.x : p.cx - p.room / 2}px`, top: `${p.y}px`, width: `${p.room}px` } }, word.node, rule);
    return { ...r, ...p, node, word, rule, text, light: [x, y], lx: p.cx - p.S / 2 + x * p.S, ly: p.cy - p.S / 2 + y * p.S };
  });

  /** A long rule on a small phone: name and rule move up until all of it is on the page. */
  const fits = (r) => { const over = r.text.offsetTop + r.text.offsetHeight + 12 - h; if (over > 0) r.text.style.top = `${r.y - over}px`; };
  /** A ruler is three sheets: as it is, its dark shape over it, and its eyes. The dark shape is rubbed away when its light goes on. */
  async function paint(r, breathe) {
    const svg = s.draw(r.id, 1), pad = padOf(r.id), all = 1 + 2 * pad, few = sharp(r.S, 480, 1.5), put = (cls, c) => { c.className = cls; Object.assign(c.style, { left: `${-pad * 100}%`, top: `${-pad * 100}%`, width: `${all * 100}%`, height: `${all * 100}%` }); r.node.append(c); return c; };
    r.lit = put('is-lit', await painted(svg, sharp(r.S), pad, { flip: true })); r.pad = pad;
    if (!breathe) return;
    await breathe(); r.dark = put('is-dark', tinted(smaller(r.lit, few * all), '#04040f'));
    await breathe(); r.eyes = put('is-eyes', await glance(svg, few, pad, PALETTE[r.type].glow, true));
    await breathe(); warm(r.type);
  }
  const ground = s.add(el('div', { class: 'pmm-curtain is-full' })); // nobody sees the new board before its land, however long the pictures take
  covered();
  if (s.calm) {
    const [deep, near] = await s.until(Promise.all([rolling(), shore(), loaded.then(() => Promise.all(cards.map((r) => paint(r))))]), 2500) ?? [];
    if (!deep) return;
    s.add(deep); const shine = s.light(); s.add(...cards.map((r) => r.node), near, head, given, ...cards.map((r) => r.text)); s.node.classList.add('is-there', `has-${rulers.length}`);
    for (const r of cards) { r.node.classList.add('is-lit'); fits(r); r.text.classList.remove('is-hidden'); }
    shine.still((g) => { for (const r of cards) { g.save(); g.translate(r.cx, r.cy); g.scale(r.S * 0.37, r.S * 0.37); EMBLEMS[r.type](g, 5000, true); g.restore(); } });
    await s.wait(4200 + 1500 * (rulers.length - 1));
    return;
  }

  // ---- the land, its name, and what it gives. While it rides by, everything else is painted
  const land = await s.until(scenery().catch(() => null), 700) ?? el('div', { class: 'pmm-dim', style: { background: set.back[1] } }); // it is only what stands behind
  s.add(land, head);
  s.sound(`arrive${region[0].toUpperCase()}${region.slice(1)}`);
  for (const n of [land, head]) s.run(n, [{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
  s.pace.wait(170).then(() => ground.remove());
  s.run(land, [{ transform: `translateX(${h * 0.5}px) scale(1.12)` }, { transform: 'none' }], { duration: 1350, easing: 'cubic-bezier(.1, .75, .25, 1)' });
  const breathe = () => s.pace.wait(24), later = (async () => {
    await breathe(); const deep = await rolling(); await breathe(); const near = await shore(); await breathe();
    await loaded; for (const r of cards) await paint(r, breathe);
    return [deep, near];
  })();
  later.catch(() => {});
  s.run(head.firstChild, [{ transform: 'translateY(10px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 200, delay: 60, fill: 'backwards' });
  title.play(120);
  s.pace.wait(260).then(() => { if (s.node.isConnected) { head.after(given); rise(s, given, 120); } }); // a slow phone cannot set all these words at once
  await s.wait(DARK - 60);
  const [deep, near] = await s.until(later, 2500) ?? [];
  if (!deep) return;

  // ---- it rolls over everything
  s.node.insertBefore(deep, head);
  const back = s.light(); s.node.insertBefore(back.g.canvas, head);
  for (const r of cards) s.node.insertBefore(r.node, head);
  s.node.insertBefore(near, head);
  const front = s.light(); s.node.insertBefore(front.g.canvas, head);
  s.sound(region === 'sea' ? 'splash' : 'whoosh');
  s.run(deep, [{ transform: 'translateY(104%)' }, { transform: 'none' }], { duration: 430, easing: 'cubic-bezier(.3,.1,.3,1)' });
  const go = [head.firstChild, title.node, given], before = go.map((n) => n.getBoundingClientRect());
  s.node.classList.add('is-there', `has-${rulers.length}`); // the land's name makes room, and what it gives stays to be read
  go.forEach((n, i) => { if (i === 0) { s.run(n, [{ opacity: 0 }, { opacity: 0, offset: 0.7 }, { opacity: 1 }], { duration: 560 }); return; } const a = before[i], b = n.getBoundingClientRect(); s.run(n, [{ transformOrigin: '0 0', transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: 440, easing: 'cubic-bezier(.3,.1,.3,1)' }); });
  const RAISED = `translateY(${-0.16 * h}px)`;
  s.run(near, [{ transform: `translateY(${0.75 * h}px)` }, { transform: RAISED }], { duration: 700, easing: 'cubic-bezier(.2, .7, .3, 1)', delay: 160, fill: 'both' });
  for (const r of cards) {
    s.run(r.node, [{ transform: `translateY(${region === 'volcano' ? 9 : 14}%) scale(.84)`, opacity: 0 }, { opacity: 0, offset: 0.36 }, { opacity: 1, offset: 0.52 }, { transform: 'none', opacity: 1 }], { duration: SHOW - DARK, easing: 'ease-out' });
    s.run(r.eyes, [{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1, offset: 0.66 }, { opacity: 1, offset: 0.82 }, { opacity: 0, offset: 0.85 }, { opacity: 1, offset: 0.9 }, { opacity: 1 }], { duration: SHOW - DARK }); // it opens its eyes, and blinks once
  }
  const m = set.flying; // bubbles, embers, stars
  back.act(END - DARK + 300, () => { if (Math.random() < 0.34) back.toss('water', { x: Math.random() * s.w, y: region === 'sky' ? Math.random() * s.h * 0.7 : s.h + 10, n: 1, angle: [-1.9, -1.2], speed: region === 'sky' ? [0, 8] : [40, 160], size: [2, 6.5], life: region === 'sky' ? [500, 1100] : [1500, 2800], ...m }); });
  const lit = [];
  back.act(END - DARK + 300, (g, _, t) => { for (const [r, since] of lit) { const k = t - since; g.save(); g.translate(r.cx, r.cy); g.scale(r.S * 0.37, r.S * 0.37); g.globalAlpha = 0.95; EMBLEMS[r.type](g, k, true); g.restore(); } for (const r of cards) if (!lit.some(([x]) => x === r)) { const k = clamp((t - (EYES - DARK)) / (SHOW - EYES)); back.glow(r.lx, r.ly, r.S * (0.1 + 0.5 * k * k), PALETTE[r.type].glow, 0.75 * k); } });
  await s.wait(170);
  s.add(...cards.map((r) => r.text)); cards.forEach(fits); // out of sight, while nothing else is to be done: at the great moment they only have to be shown
  await s.wait(EYES - DARK - 170);

  // ---- and the light goes on
  for (const [i, r] of cards.entries()) {
    const c = PALETTE[r.type], { S, lx, ly } = r;
    if (i > 0) await s.wait(NEXT - (SHOW - EYES)); else s.sound('growl');
    for (const [at, how] of PRELUDE[r.id] ?? []) { front.act(200, () => {}, 0); s.pace.wait(at).then(() => { if (r.node.isConnected) how({ s, r, front, c }); }); }
    front.act(SHOW - EYES, (g, k) => { front.stamp('star', '#ffffff', lx, ly, S * 0.05 * inn(k) * (1 + 0.3 * Math.sin(k * 40)), k * 3, 'none'); front.glow(lx, ly, S * 0.22 * k, '#ffffff', k * 0.8); });
    await s.wait(SHOW - EYES);
    lit.push([r, SHOW - DARK + i * NEXT]);
    r.node.classList.add('is-lit');
    s.sound('roar');
    { // the light runs over it from there: the dark shape is rubbed away
      const g = r.dark.getContext('2d'), one = r.dark.width / (1 + 2 * r.pad), at = [(r.light[0] + r.pad) * one, (r.light[1] + r.pad) * one];
      g.globalCompositeOperation = 'destination-out';
      front.act(400, (_, k) => { g.beginPath(); g.arc(at[0], at[1], one * lerp(0.04, 1.5, 1 - (1 - k) ** 1.6), 0, TAU); g.fill(); });
      s.run(r.dark, [{ opacity: 1 }, { opacity: 1, offset: 0.98 }, { opacity: 0 }], { duration: 400, fill: 'forwards' });
    }
    s.run(r.node, [{ transform: 'none' }, { transform: 'scale(1.13, 1.09) rotate(-1.500deg)', offset: 0.3 }, { transform: 'scale(1.1) rotate(1.500deg)', offset: 0.5 }, { transform: 'scale(1.09) rotate(-1deg)', offset: 0.7 }, { transform: 'none' }], { duration: 560, easing: 'ease-out' });
    s.run(s.node, [0, 10, -9, 7, -5, 3, 0].map((v, j) => ({ transform: `translate(${j % 2 ? v : -v * 0.6}px, ${v * 0.7}px)` })), { duration: 460 });
    s.flash(c.light, 0.5, 260);
    for (const [d, color, line] of [[0, '#ffffff', 26], [90, c.light, 18], [190, c.main, 12]]) front.ring(lx, ly, S * 0.05, S * 1.25, color, { ms: 560, line, delay: d });
    const z = S / 380;
    front.toss(r.type, { x: lx, y: ly, n: 30, speed: [420 * z, 1250 * z], size: [6 * z, 15 * z], life: [500, 1100] });
    if (i === 0) s.run(near, [{ transform: RAISED }, { transform: 'none' }], { duration: 560, fill: 'forwards', easing: 'cubic-bezier(.3, 0, .3, 1)' });
    r.text.classList.remove('is-hidden');
    r.word.play(60); rise(s, r.rule, 330);
  }
  await s.wait(1500);
  s.run(s.node, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.05)' }], { duration: 240, fill: 'forwards', easing: 'ease-in' });
  await s.wait(230);
}

/** A crooked line of light from one point to another. */
function bolt(front, c, a, b, { ms = 220, wide = 12, delay = 0, seed = 1 } = {}) {
  front.act(ms, (g, k, t) => {
    const r = chances(seed + Math.floor(t / 55)), n = 9, p = new Path2D();
    p.moveTo(a[0], a[1]);
    for (let i = 1; i < n; i++) { const q = i / n, off = (r() - 0.5) * Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.16; p.lineTo(lerp(a[0], b[0], q) + off, lerp(a[1], b[1], q) + off * 0.2); }
    p.lineTo(b[0], b[1]);
    g.globalAlpha = 1 - inn(k); g.lineJoin = 'miter'; g.lineCap = 'round';
    for (const [color, w] of [[c.ink, wide * 1.9], [c.main, wide * 1.2], ['#ffffff', wide * 0.5]]) { g.strokeStyle = color; g.lineWidth = w; g.stroke(p); }
  }, delay);
}
const thump = ({ s, r, front, c }) => {
  s.sound('thump');
  s.run(s.node, [0, 9, -6, 3, 0].map((v) => ({ transform: `translateY(${v}px)` })), { duration: 170 });
  s.run(r.node, [{ transform: 'translateY(0)' }, { transform: 'translateY(-4%)', offset: 0.35 }, { transform: 'translateY(0)' }], { duration: 170 });
  front.ring(r.cx, r.cy + r.S * 0.44, r.S * 0.2, r.S * 0.8, c.light, { ms: 300, line: 9, flat: 0.22 });
  front.toss('stone', { x: r.cx, y: r.cy + r.S * 0.44, n: 7, speed: [120, 380], angle: [-2.8, -0.35], size: [4, 10], life: [350, 700] });
};
const flicker = ({ s, r }) => { for (const [n, a, b] of [[r.lit, 1, 0], [r.dark, 0, 1]]) s.run(n, [{ opacity: a }, { opacity: b }], { duration: 130, easing: 'steps(2, end)' }); };
/** A cone of light from (0, 0) to the right, 1 long. */
const cone = (g) => g.drawImage(once('cone', 256, 110, (c) => { const l = c.createLinearGradient(0, 0, 256, 0); l.addColorStop(0, '#fff3a8'); l.addColorStop(1, '#ffd23f00'); c.fillStyle = l; c.beginPath(); c.moveTo(0, 51); c.lineTo(256, 3); c.lineTo(256, 107); c.lineTo(0, 59); c.fill(); }), 0, -0.215, 1, 0.43);
/** What some of them do before their light goes on: [ms after the eyes, how]. */
const PRELUDE = {
  rockabilla: [[60, thump], [250, thump], [440, thump]],
  thunderhart: [[330, (o) => { bolt(o.front, o.c, [o.r.lx - o.r.S * 0.3, -20], [o.r.lx, o.r.ly], { wide: 13 }); flicker(o); }], [500, (o) => bolt(o.front, o.c, [o.r.lx + o.r.S * 0.2, -20], [o.r.lx, o.r.ly], { wide: 20, ms: 300, seed: 9 })]],
  rocumulus: [[120, (o) => { bolt(o.front, PALETTE.spark, [o.r.lx - o.r.S * 0.4, -20], [o.r.lx - o.r.S * 0.1, o.r.ly], { wide: 9 }); flicker(o); }], [420, (o) => { bolt(o.front, PALETTE.spark, [o.r.lx + o.r.S * 0.5, -20], [o.r.lx, o.r.ly], { wide: 13, seed: 4 }); flicker(o); }]],
  beamouth: [[80, ({ front, r }) => front.act(520, (g, k) => { // the beam of its lamp looks for us
    const a = lerp(2.75, 1.45, out(k)), far = r.S * 2.6; g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.6 * bump(k * 0.8 + 0.12); g.translate(r.lx, r.ly); g.rotate(a); g.scale(far, far); cone(g);
  })]],
  nautilstrom: [[40, ({ front, r, c }) => front.act(600, (g, k) => { g.translate(r.lx, r.ly); g.rotate(-k * 5); g.globalAlpha = 0.85 * bump(k); g.strokeStyle = c.light; g.lineCap = 'round'; for (let i = 0; i < 4; i++) { g.rotate(TAU / 4); g.beginPath(); for (let j = 0; j <= 56; j++) { const d = r.S * (0.06 + 0.014 * j) * (1.35 - 0.6 * k), a = j * 0.048; g.lineTo(Math.cos(a) * d, Math.sin(a) * d); } g.lineWidth = r.S * 0.018; g.stroke(); } })]],
  ashcendant: [[60, ({ front, r }) => { for (let i = 0; i < 34; i++) front.toss('fire', { x: r.cx + (Math.random() - 0.5) * r.S * 0.9, y: r.cy + r.S * 0.5, n: 1, speed: [r.S * 0.5, r.S * 1.7], angle: [-1.8, -1.3], size: [r.S * 0.015, r.S * 0.05], life: [450, 1000], delay: Math.random() * 460 }); }]],
  obscuram: [[360, ({ s, front, r }) => { s.sound('hush'); front.act(170, (g) => { g.fillStyle = '#05030f'; g.fillRect(0, 0, s.w, s.h); g.strokeStyle = '#ffdca0'; g.lineWidth = r.S * 0.012; g.beginPath(); g.arc(r.lx, r.ly, r.S * 0.15, 0, TAU); g.stroke(); }); }]],
};
