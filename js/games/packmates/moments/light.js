// The paint box of the big moments: a canvas that only runs while something moves on it. Everything is drawn like the creatures, flat and with a dark
// outline. Only light itself is soft.
const TAU = Math.PI * 2;
export const lerp = (a, b, k) => a + (b - a) * k;
export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const out = (k) => 1 - (1 - clamp(k)) ** 3;
export const inn = (k) => clamp(k) ** 3;
/** Shoots a little past its goal and comes back. */
export const over = (k, by = 1.7) => { const x = clamp(k) - 1; return 1 + (by + 1) * x ** 3 + by * x ** 2; };
/** There and back again. */
export const bump = (k) => Math.sin(clamp(k) * Math.PI);
/** The same row of chances every time it is asked for, so that a picture can be drawn anew in every frame. */
export const chances = (seed) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

/** Light, main, dark, the night around it, and its outline. */
export const PALETTE = {
  fire: { light: '#ffd27a', main: '#ff6a3a', dark: '#c4283c', deep: '#3b0a22', ink: '#2a0818', glow: '#ff9a4a' },
  water: { light: '#b8edff', main: '#3f9dff', dark: '#2453c9', deep: '#0a1b52', ink: '#0a1236', glow: '#6cc6ff' },
  leaf: { light: '#c9f58c', main: '#4fc562', dark: '#1d7f58', deep: '#062c26', ink: '#08201c', glow: '#8df07c' },
  spark: { light: '#fff6b8', main: '#ffd23f', dark: '#e08a1c', deep: '#2c1650', ink: '#1f0f3a', glow: '#ffe36a' },
  stone: { light: '#efe2cf', main: '#b5a9a6', dark: '#6a6684', deep: '#231f38', ink: '#171428', glow: '#ffd9a0' },
  sky: { light: '#ffffff', main: '#a9dcff', dark: '#6c9be0', deep: '#24498f', ink: '#132a5c', glow: '#dff4ff' },
  dark: { light: '#e6ccff', main: '#8a63ea', dark: '#4a2fb0', deep: '#120a38', ink: '#0b0526', glow: '#b48cff' },
};

/** Little things of about radius 1 that fly about. */
const SHAPES = {
  flame: 'M.05-1.25C.3-.6.9-.25.85.4C.8 1.1-.75 1.1-.85.4C-.9-.1-.45-.3-.4-.7C-.2-.55-.1-.45-.05-.3C.1-.6.15-.9.05-1.25Z',
  drop: 'M0-1.15C.5-.4.8 0 .8.4C.8.9.4 1.1 0 1.1S-.8.9-.8.4C-.8 0-.5-.4 0-1.15Z',
  leaf: 'M0-1.25C.95-.5.9.55 0 1.2C-.9.55-.95-.5 0-1.25Z',
  petal: 'M0-1.1C1-.95.95.55 0 1.1C-.95.55-1-.95 0-1.1Z',
  bolt: 'M.25-1.25L-.75.15H-.05L-.35 1.25L.8-.3H.12L.55-1.25Z',
  rock: 'M-.95.1L-.5-.8L.4-.95L.98-.1L.6.8L-.4.92Z',
  gem: 'M0-1.2L.75-.3L.45 1.05L-.45 1.05L-.75-.3Z',
  feather: 'M0-1.35C.75-.8.72.25.18.85L.1 1.4L-.1 1.4L-.12.85C-.72.25-.6-.8 0-1.35Z',
  puff: 'M-.75.6A.5.5 0 0 1-.85-.35A.62.62 0 0 1 .1-.85A.6.6 0 0 1 .95-.2A.48.48 0 0 1 .7.6Z',
  star: 'M0-1.25C.16-.3.3-.16 1.25 0C.3.16.16.3 0 1.25C-.16.3-.3.16-1.25 0C-.3-.16-.16-.3 0-1.25Z',
  five: 'M0-1.15L.34-.42L1.1-.35L.52.17L.7.95L0 .53L-.7.95L-.52.17L-1.1-.35L-.34-.42Z',
  dot: 'M0-1A1 1 0 1 1 0 1A1 1 0 1 1 0-1Z',
  paper: 'M-.95-.6L.9-.7L.95.6L-.9.7Z', splinter: 'M-.42-1.02L.36-1.2L.48.6L-.18 1.2Z',
};
const paths = new Map();
const pathOf = (d) => { if (!paths.has(d)) paths.set(d, new Path2D(d)); return paths.get(d); };

/** Whatever comes many times is painted once and from then on only copied: that costs a phone next to nothing. */
const sheets = new Map();
export function once(key, w, h, paint) {
  let c = sheets.get(key);
  if (!c) { c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d')); sheets.set(key, c); }
  return c;
}
/** A little thing with its outline. */
const stampOf = (shape, color, ink) => once(`${shape}${color}${ink}`, 96, 96, (c) => {
  const p = pathOf(SHAPES[shape]);
  c.translate(48, 48); c.scale(30, 30); c.lineJoin = 'round';
  if (ink !== 'none') { c.lineWidth = 0.5; c.strokeStyle = ink; c.stroke(p); }
  c.fillStyle = color; c.fill(p);
});
const glowOf = (color) => once(color, 128, 128, (c) => {
  const light = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  light.addColorStop(0, color); light.addColorStop(0.35, `${color}99`); light.addColorStop(0.7, `${color}26`); light.addColorStop(1, `${color}00`);
  c.fillStyle = light; c.fillRect(0, 0, 128, 128);
});

/** What flies about when a type shows itself: shapes, colours, how it falls, and how much the air holds it. */
export const MOTES = {
  fire: { shapes: ['flame', 'flame', 'dot'], colors: ['#ff6a3a', '#ffb454', '#ffe27a'], fall: -260, drag: 2.1 },
  water: { shapes: ['drop', 'dot', 'drop'], colors: ['#3f9dff', '#9fe0ff', '#e4f8ff'], fall: 900, drag: 0.9, upright: true },
  leaf: { shapes: ['leaf', 'petal', 'leaf'], colors: ['#4fc562', '#ff8fc0', '#b7f28a'], fall: 130, drag: 2.6 },
  spark: { shapes: ['bolt', 'star', 'bolt'], colors: ['#ffd23f', '#fff3a8', '#ffffff'], fall: 0, drag: 3.4 },
  stone: { shapes: ['rock', 'gem', 'rock'], colors: ['#a39a9c', '#7fe6dc', '#d8cbb8'], fall: 1250, drag: 0.7 },
  sky: { shapes: ['feather', 'puff', 'feather'], colors: ['#ffffff', '#a9dcff', '#dff1ff'], fall: 90, drag: 3 },
  dark: { shapes: ['star', 'star', 'dot'], colors: ['#dcb8ff', '#8a63ea', '#ffffff'], fall: 0, drag: 2.8 },
};

export function createLight(canvas, pace) {
  const g = canvas.getContext('2d'), acts = new Set(), bits = [];
  let frame = 0, then = 0, width = 0, height = 0, left = 0, top = 0, scale = 1;

  function start() {
    if (frame) return;
    then = performance.now();
    frame = requestAnimationFrame(tick);
  }
  /** As large as what it lies on, or only a part of it at (x, y): everything is still measured from the corner of the whole. Sharper than this costs a phone more than it shows. */
  function fit(w, h, x = 0, y = 0) {
    width = w; height = h; left = x; top = y;
    scale = w * h > 1.6e6 ? 1 : Math.min(1.5, globalThis.devicePixelRatio || 1);
    canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
  }
  /** For good: some phones let a page have only so many pixels, and take back late what is no longer used. */
  function free() { stop(); canvas.width = canvas.height = 0; }
  function stop() { cancelAnimationFrame(frame); frame = 0; acts.clear(); bits.length = 0; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); }

  function tick(now) {
    const speed = pace.test ?? 1, gone = Math.max(0, now - then) * speed, dt = Math.min(120 * speed, gone);
    then = Math.max(then, now);
    g.setTransform(scale, 0, 0, scale, -left * scale, -top * scale);
    g.clearRect(left, top, width, height);
    for (const s of acts) {
      s.t += gone; // the real time, as for the waits and the animations of the page: a slow frame never parts them
      if (s.t < 0) continue;
      if (s.t >= s.ms) { acts.delete(s); continue; }
      g.save(); s.draw(g, s.t / s.ms, s.t); g.restore();
    }
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i];
      b.t += dt;
      if (b.t < 0) continue;
      if (b.t >= b.life) { bits[i] = bits[bits.length - 1]; bits.pop(); continue; }
      const s = dt / 1000, k = b.t / b.life;
      b.vx *= 1 - b.drag * s; b.vy = b.vy * (1 - b.drag * s) + b.fall * s;
      b.x += b.vx * s; b.y += b.vy * s; b.a = b.upright ? Math.atan2(b.vy, b.vx) - Math.PI / 2 : b.a + b.spin * s;
      stamp(b.shape, b.color, b.x, b.y, b.size * (k > 0.65 ? 1 - (k - 0.65) / 0.35 : Math.min(1, k * 9)), b.a, b.ink);
    }
    if (bits.length || acts.size) frame = requestAnimationFrame(tick); else stop();
  }

  function stamp(shape, color, x, y, size, turn = 0, ink = '#1b1030', alpha = 1) {
    if (size < 0.4) return;
    const r = size * 1.6;
    g.save(); g.globalAlpha *= alpha; g.translate(x, y); if (turn) g.rotate(turn); g.drawImage(stampOf(shape, color, ink), -r, -r, 2 * r, 2 * r); g.restore();
  }

  /** Soft light. */
  function glow(x, y, r, color, alpha = 1) {
    if (r < 1 || alpha <= 0) return;
    g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha *= clamp(alpha); g.drawImage(glowOf(color), x - r, y - r, 2 * r, 2 * r); g.restore();
  }

  /** A pillar of light, as high as the sheet. */
  function beam(x, wide, color, alpha) {
    const s = once(`beam${color}`, 128, 4, (c) => { const l = c.createLinearGradient(0, 0, 128, 0); for (const [at, a] of [[0, '00'], [0.25, '70'], [0.5, 'ff'], [0.75, '70'], [1, '00']]) l.addColorStop(at, color + a); c.fillStyle = l; c.fillRect(0, 0, 128, 4); });
    g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha *= clamp(alpha); g.drawImage(s, 0, 1, 128, 2, x - wide, top, 2 * wide, height); g.restore();
  }

  /** `draw(g, k, t)` for so many ms, k from 0 to 1. Returns a function that ends it. */
  function act(ms, draw, delay = 0) { const s = { t: -delay, ms, draw }; acts.add(s); start(); return () => acts.delete(s); }

  /** One picture that stays, for whoever wants no movement. */
  function still(draw) { g.setTransform(scale, 0, 0, scale, -left * scale, -top * scale); g.clearRect(left, top, width, height); g.save(); draw(g); g.restore(); }

  const any = (a, b) => a + Math.random() * (b - a), one = (list) => list[Math.floor(Math.random() * list.length)];
  /** A handful of little things, thrown from a place, or from the points of an outline ([x, y, x, y, …]) away from that place. */
  function toss(type, { x, y, from = null, n = 20, speed = [80, 320], size = [4, 9], life = [500, 1000], angle = [0, TAU], fall, drag, delay = 0, shapes, colors, ink = PALETTE[type].ink }) {
    const m = MOTES[type];
    for (let i = 0; i < n; i++) {
      let px = x, py = y, a = any(...angle);
      if (from?.length) { const at = Math.floor(Math.random() * (from.length / 2)) * 2; px = from[at]; py = from[at + 1]; a = Math.atan2(py - y, px - x) + any(-0.35, 0.35); }
      const v = any(...speed);
      bits.push({ x: px, y: py, vx: Math.cos(a) * v, vy: Math.sin(a) * v, a: any(0, TAU), spin: any(-7, 7), size: any(...size), life: any(...life), t: -delay - Math.random() * 40, shape: one(shapes ?? m.shapes), color: one(colors ?? m.colors), fall: fall ?? m.fall, drag: drag ?? m.drag, upright: m.upright && !shapes, ink });
    }
    start();
  }
  const ring = (x, y, r0, r1, color, { ms = 460, line = 10, delay = 0, flat = 1 } = {}) => act(ms, (c, k) => {
    const r = lerp(r0, r1, out(k));
    c.globalAlpha = 1 - k; c.strokeStyle = color; c.lineWidth = line * (1 - k) + 1; c.beginPath(); c.ellipse(x, y, r, r * flat, 0, 0, TAU); c.stroke();
  }, delay);

  return { g, fit, stop, free, act, still, toss, ring, glow, beam, stamp };
}

// ---------------------------------------------------------------- one emblem per type, which opens behind the creature

// Every piece points up from (0, 0) and is about 1 long.
const FLAME = 'M0 .06C-.2.02-.3-.2-.21-.42C-.18-.36-.14-.32-.1-.31C-.16-.56-.02-.76.06-1C.09-.78.27-.62.27-.36C.27-.12.17.03 0 .06Z';
const FLAME_IN = 'M.01.02C-.11 0-.15-.13-.09-.26C-.05-.22-.03-.21-.01-.21C-.03-.36.04-.47.07-.6C.09-.46.18-.36.17-.21C.16-.07.1.01.01.02Z';
const WAVE = 'M-.2.06C-.26-.3-.12-.72.2-.92C.42-1.02.62-.86.58-.68C.55-.55.4-.54.37-.64C.32-.56.36-.46.3-.4C.24-.44.2-.44.17-.4C.14-.24.16-.1.2.06Z';
const WAVE_FOAM = 'M.2-.92C.42-1.02.62-.86.58-.68C.55-.55.4-.54.37-.64C.38-.74.3-.8.2-.76C.08-.7-.02-.58-.06-.46C-.04-.66.04-.82.2-.92Z';
const WAVE_IN = 'M-.12.05C-.16-.22-.08-.5.1-.62C.04-.42.04-.14.09.05Z';
const LEAF = 'M0 .06C-.3-.16-.3-.62 0-1C.3-.62.3-.16 0 .06Z';
const LEAF_IN = 'M0 .03C.24-.17.25-.6 0-1Z';
const PETAL = 'M0 .06C-.34-.18-.4-.78-.12-.96C-.06-1-.02-.95 0-.88C.02-.95.06-1 .12-.96C.4-.78.34-.18 0 .06Z';
const BOLT = 'M-.1.06L-.15-.36L-.02-.32L-.14-.68L-.02-.64L.02-1L.16-.56L.05-.6L.17-.22L.06-.26L.1.06Z';
const BOLT_IN = 'M-.045 0L-.075-.27L.03-.23L-.06-.56L.03-.52L.04-.76L.09-.52L-.01-.56L.09-.17L.01-.2L.045 0Z';
const SPIKE = 'M-.17.06L-.2-.42L.02-1L.21-.5L.16.06Z';
const SPIKE_IN = 'M.02-1L.21-.5L.16.06L.02.06L.05-.44Z';
const SPIKE_LIT = 'M.02-1L-.2-.42L-.06-.38Z';
const PUFF = 'M-.34.06C-.52-.06-.5-.32-.3-.38C-.36-.62-.12-.8.06-.68C.2-.84.46-.7.42-.48C.58-.36.52-.06.34.06Z';
const PUFF_IN = 'M-.34.06C-.42.01-.46-.08-.45-.16C-.2 0 .26-.06.5-.26C.52-.12.45 0 .34.06Z';
const RAY = 'M-.05 0L-.12-1L.12-1L.05 0Z';

/** What they are made of: [outline, its colour, its dark edge, and what lies on it: path, colour, …]. */
const INK = Object.fromEntries(Object.entries(PALETTE).map(([type, { ink }]) => [type, ink]));
const PIECES = {
  flame: [FLAME, PALETTE.fire.dark, INK.fire, FLAME_IN, '#ff6a3a'], blaze: [FLAME, '#ff8a3a', INK.fire, FLAME_IN, '#ffe27a'],
  swell: [WAVE, PALETTE.water.dark, INK.water, WAVE_FOAM, '#7cc4ff'], wave: [WAVE, PALETTE.water.main, INK.water, WAVE_IN, '#8fd6ff', WAVE_FOAM, '#f4fcff'],
  leaf: [LEAF, '#2f9e62', INK.leaf, LEAF_IN, PALETTE.leaf.dark], petal: [PETAL, '#ff8fc0', INK.leaf, LEAF_IN, '#e2508f'], rose: [PETAL, '#ff6fa8', INK.leaf, LEAF_IN, '#e2508f'],
  bolt: [BOLT, PALETTE.spark.main, INK.spark, BOLT_IN, '#fffbe0'], amber: [BOLT, '#ffb02e', INK.spark, BOLT_IN, '#fffbe0'],
  spike: [SPIKE, '#6a6684', INK.stone, SPIKE_IN, '#4b4768', SPIKE_LIT, '#9a96b4'], tooth: [SPIKE, '#c8bcaf', INK.stone, SPIKE_IN, '#8d8290', SPIKE_LIT, '#fff4e2'],
  ray: [RAY, '#ffffff', null], sun: [RAY, '#ffe9b0', null], cloud: [PUFF, '#cfe8ff', INK.sky, PUFF_IN, '#93bff2'], puff: [PUFF, '#ffffff', INK.sky, PUFF_IN, '#c9e4ff'],
};
const PART = [-0.7, -1.1, 1.4, 1.24], FINE = 240; // where a piece lies on its sheet, and how many pixels it is long
const pieceOf = (name) => once(name, PART[2] * FINE, PART[3] * FINE, (g) => {
  const [d, fill, ink, ...on] = PIECES[name];
  g.scale(FINE, FINE); g.translate(-PART[0], -PART[1]); g.lineJoin = g.lineCap = 'round';
  if (ink) { g.lineWidth = 0.1; g.strokeStyle = ink; g.stroke(pathOf(d)); }
  for (const [p, color] of [[d, fill], [on[0], on[1]], [on[2], on[3]]]) if (p) { g.fillStyle = color; g.fill(pathOf(p)); }
});

/** A wreath of pieces that open one after the other. `each(i)` says { piece, turn, long, wide, late, sway, flip }. */
function wreath(g, t, n, inner, each) {
  for (let i = 0; i < n; i++) {
    const { piece, turn, long, wide = long, late = 0, sway = 0, flip = false } = each(i), k = over((t - late) / 260, 1.9);
    if (t < late) continue;
    g.save(); g.rotate(turn + sway); g.translate(0, -inner * Math.min(1, k)); g.scale((flip ? -1 : 1) * wide * (0.6 + 0.4 * k), long * k); g.drawImage(pieceOf(piece), ...PART); g.restore();
  }
}
const around = (i, n) => (i / n) * TAU;

/** `g` stands in the middle of it, and 1 is the radius of the frame. `t`: ms since it began to open. `big`: the last form. */
export const EMBLEMS = {
  fire(g, t, big) {
    const n = big ? 15 : 12, r = chances(5);
    wreath(g, t, n, 0.8, (i) => { const w = r(); return { piece: 'flame', turn: around(i + 0.5, n), long: (big ? 1.7 : 0.95) * (0.85 + w * 0.3), wide: big ? 1.5 : 1.05, late: 20 + w * 90, sway: 0.05 * Math.sin(t / 150 + i * 2) }; });
    wreath(g, t, n, 0.76, (i) => { const w = r(); return { piece: 'blaze', turn: around(i, n), long: (big ? 1.25 : 0.78) * (0.85 + w * 0.3) * (1 + 0.08 * Math.sin(t / 95 + i * 1.7)), wide: big ? 1.35 : 1, late: 60 + w * 90, sway: 0.06 * Math.sin(t / 130 + i * 3) }; });
  },
  water(g, t, big) {
    const n = big ? 12 : 10, spin = t / 4600;
    if (big) wreath(g, t, n, 0.86, (i) => ({ piece: 'swell', flip: true, turn: around(i + 0.5, n) - spin, long: 1.45, wide: 1.3, late: i * 14 }));
    wreath(g, t, n, 0.78, (i) => ({ piece: 'wave', turn: around(i, n) + spin, long: (big ? 1.05 : 0.82) * (1 + 0.05 * Math.sin(t / 210 + i)), wide: big ? 1.15 : 0.95, late: i * 16 }));
  },
  leaf(g, t, big) {
    const n = big ? 14 : 10;
    wreath(g, t, n, 0.74, (i) => ({ piece: 'leaf', turn: around(i + 0.5, n), long: big ? 1.55 : 0.92, wide: big ? 1.2 : 0.98, late: i * 16, sway: 0.03 * Math.sin(t / 420 + i) }));
    wreath(g, t, n, 0.72, (i) => ({ piece: i % 2 ? 'petal' : 'rose', turn: around(i, n), long: big ? 1.15 : 0.7, wide: big ? 1.1 : 0.86, late: 70 + i * 16, sway: 0.035 * Math.sin(t / 380 + i * 2) }));
  },
  spark(g, t, big) {
    const n = big ? 16 : 12, r = chances(17 + (Math.floor(t / 90) % 4)); // it jumps from one shape to the next, like real sparks
    wreath(g, t, n, 0.8, (i) => { const w = r(), far = i % 2; return { piece: far ? 'bolt' : 'amber', flip: w <= 0.5, turn: around(i, n) + (w - 0.5) * 0.1, long: (big ? (far ? 2 : 1.25) : far ? 1.15 : 0.72) * (0.86 + w * 0.28), wide: big ? 1.5 : 1.15, late: (i % 4) * 18 }; });
  },
  stone(g, t, big) {
    const n = big ? 13 : 11, r = chances(9);
    /** Spikes that shoot out of the ground, the middle ones first and highest. */
    const row = (piece, count, span, inner, long, wide, late) => wreath(g, t, count, inner, (i) => { const at = (i / (count - 1)) * 2 - 1, w = r(); return { piece, turn: at * span, long: long * (1.12 - Math.abs(at) * 0.42) * (0.88 + w * 0.24), wide, late: late + Math.abs(at) * 110 }; });
    row('spike', n, 1.9, 0.62, big ? 2 : 1.25, big ? 1.5 : 1.15, 0);
    row('tooth', n - 2, 1.75, 0.6, big ? 1.35 : 0.88, big ? 1.35 : 1.02, 70);
  },
  sky(g, t, big) {
    const n = big ? 11 : 9, spin = t / 9000;
    g.save(); g.globalAlpha *= 0.55;
    wreath(g, t, 16, 0.5, (i) => ({ piece: i % 2 ? 'ray' : 'sun', turn: around(i, 16) - spin * 2, long: big ? 3.2 : 1.9, wide: big ? 2 : 1.4, late: 30 }));
    g.restore();
    wreath(g, t, n, big ? 1.12 : 0.74, (i) => ({ piece: 'cloud', turn: around(i + 0.5, n) + spin, long: big ? 1.05 : 0.66, wide: big ? 1.5 : 0.98, late: i * 18 }));
    wreath(g, t, n, big ? 0.8 : 0.66, (i) => ({ piece: 'puff', turn: around(i, n) - spin, long: big ? 0.8 : 0.52, wide: big ? 1.15 : 0.82, late: 80 + i * 18 }));
  },
  dark(g, t, big) {
    const { ink } = PALETTE.dark, k = over(t / 320, 1.4), R = (big ? 1.62 : 1.24) * k, r = chances(31), spin = t / 7000, n = big ? 26 : 14;
    g.save(); g.rotate(-0.5 + spin);
    g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fillStyle = ink; g.fill(); g.lineWidth = 0.09; g.strokeStyle = '#c9a2ff'; g.stroke();
    g.beginPath(); g.arc(0, 0, R * 0.97, 0.1, 3.5); g.arc(R * 0.24, -R * 0.1, R * 0.86, 3.35, 0.02, true); g.closePath(); g.fillStyle = '#f2e6ff'; g.fill(); // of the moon there is only a rim of light
    g.restore();
    for (let i = 0; i < n; i++) {
      const a = around(i, n) + r() * 0.3 + spin * (i % 2 ? 2 : -1), d = R * (1.08 + r() * (big ? 0.9 : 0.42)), s = 1.6 * (0.05 + r() * 0.09) * over((t - 60 - i * 9) / 240, 2.4) * (0.75 + 0.25 * Math.sin(t / 170 + i * 2.1));
      if (t < 60 + i * 9) continue;
      g.drawImage(stampOf('star', i % 3 ? '#e6ccff' : '#ffffff', ink), Math.cos(a) * d - s, Math.sin(a) * d - s, 2 * s, 2 * s);
    }
  },
};
/** One ray of light from (0, 0) upwards, for whoever turns and scales `g`. */
export const ray = (g) => g.drawImage(pieceOf('sun'), ...PART);

/**
 * The first time that something is drawn in a new way, a graphics card stops to learn it, for up to a quarter of a second. So everything the scenes do is
 * done once out of sight, while nothing is happening: alone, and together with a shape, because that makes a difference to it. `breathe`: resolves when the
 * page has time for the next step. `more`: functions that paint a sheet.
 */
export async function rehearse(breathe, more = []) {
  const now = (sheet) => createImageBitmap(sheet, 0, 0, 8, 8).then((b) => b.close?.(), () => {}); // it is really painted only when somebody wants to see it
  const c = document.createElement('canvas'), g = c.getContext('2d'), s = document.createElement('canvas'), blob = new Path2D('M60 40C160-20 280 30 270 150S180 300 90 260S-20 90 60 40Z'), hole = new Path2D('M110 90C160 50 230 80 220 150S160 240 120 220S60 130 110 90Z');
  c.width = c.height = s.width = s.height = 320;
  s.getContext('2d').drawImage(pieceOf('puff'), 0, 0, 320, 320);
  hole.addPath(blob);
  const lit = () => { g.globalCompositeOperation = 'lighter'; }, weak = () => { g.globalAlpha = 0.5; }, flat = () => g.drawImage(s, 0, 0, 300, 300), turned = () => { g.translate(160, 160); g.rotate(0.3); g.scale(0.7, 0.8); g.drawImage(s, -160, -160); };
  const steps = [
    () => {}, flat, turned, () => { weak(); turned(); }, () => { weak(); flat(); }, () => { lit(); g.drawImage(glowOf('#ffffff'), 0, 0, 300, 300); }, () => { lit(); weak(); flat(); }, () => { lit(); weak(); turned(); },
    () => { weak(); g.fill(blob); }, () => g.fill(hole, 'evenodd'), () => { g.lineWidth = 12; g.beginPath(); g.ellipse(160, 160, 120, 60, 0, 0, TAU); g.stroke(); g.beginPath(); g.arc(160, 160, 90, 0, TAU); g.fill(); },
    () => { g.lineCap = g.lineJoin = 'round'; g.lineWidth = 7; g.beginPath(); g.moveTo(20, 20); g.lineTo(90, 60); g.lineTo(70, 140); g.stroke(); }, () => { g.shadowColor = '#fff'; g.shadowBlur = 14; g.drawImage(s, 40, 40, 200, 200); },
    () => { flat(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(160, 160, 70, 0, TAU); g.fill(); },
  ];
  for (const together of [false, true]) for (const step of steps) {
    await breathe();
    g.clearRect(0, 0, 320, 320); g.fillStyle = '#fff'; g.strokeStyle = '#fff';
    if (together) g.fill(blob);
    g.save(); step(); g.restore();
    await now(c);
  }
  c.width = s.width = 0;
  for (const name of Object.keys(PIECES)) { await breathe(); await now(pieceOf(name)); }
  for (const type of Object.keys(MOTES)) for (const [i, one] of motesOf(type).entries()) { if (i % 3 === 0) await breathe(); await now(one()); }
  for (const paint of more) { await breathe(); await now(await paint()); }
}

const motesOf = (type) => [() => glowOf(PALETTE[type].glow), ...[...new Set(MOTES[type].shapes)].flatMap((shape) => MOTES[type].colors.map((color) => () => stampOf(shape, color, PALETTE[type].ink)))];
/** Paints what a type needs before it is seen for the first time, if `rehearse` has not come to it yet. */
export function warm(type) {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  EMBLEMS[type](c.getContext('2d'), 5000, true);
  for (const one of motesOf(type)) one();
}
