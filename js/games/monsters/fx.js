// Effects on one canvas over the arena. It only runs while something is flying about; an idle game draws nothing.
// This is the engine and the paint box; what a move looks like is in moves.js, what an arena does in powers.js.
import { INK } from './art.js';
import { FIELDS, MOVES } from './moves.js';
import { OF_GEM, SHAPES, SURF, TAU, any, clamp, inn, lerp, one, out } from './shapes.js';

export function createFx(canvas, pace) {
  const g = canvas.getContext('2d');
  const bits = [], scenes = new Set(), glows = new Map();
  let frame = 0, then = 0, width = 0, height = 0, scale = 1;

  // ---------------------------------------------------------------- engine

  function start() {
    if (frame) return;
    const box = canvas.parentElement.getBoundingClientRect();
    width = box.width; height = box.height;
    scale = width * height > 2.4e6 ? 1 : Math.min(1.5, globalThis.devicePixelRatio || 1);
    canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
    canvas.hidden = false;
    then = performance.now();
    frame = requestAnimationFrame(tick);
  }
  function stop() { cancelAnimationFrame(frame); frame = 0; canvas.hidden = true; bits.length = 0; scenes.clear(); }

  function tick(now) {
    const dt = Math.min(50, now - then) * pace.speed;
    then = now;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.clearRect(0, 0, width, height);
    for (const s of scenes) {
      s.t += dt;
      const t = s.t - s.delay;
      if (t < 0) continue;
      if (t >= s.ms) { scenes.delete(s); continue; }
      g.save();
      try { s.draw(g, t / s.ms, t); } catch (err) { console.error('[monsters] could not show an effect', err); return stop(); } // the next one begins with a clean canvas
      g.restore();
    }
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i];
      b.t += dt;
      if (b.t < 0) continue;
      if (b.t >= b.life) { bits[i] = bits[bits.length - 1]; bits.pop(); continue; }
      const s = dt / 1000, k = b.t / b.life;
      b.vx *= 1 - b.drag * s; b.vy = b.vy * (1 - b.drag * s) + b.gravity * s;
      b.x += b.vx * s; b.y += b.vy * s; b.a += b.spin * s;
      const size = b.size * (b.grow ? lerp(1, b.grow, k) : 1) * (k > 0.6 ? 1 - (k - 0.6) / 0.4 : Math.min(1, k * 8));
      if (size <= 0.2) continue;
      if (b.shape === 'glow') { glow(b.x, b.y, size, b.color, b.alpha); continue; }
      g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.scale(size, size); g.globalAlpha = b.alpha;
      if (b.line) { g.strokeStyle = INK; g.lineWidth = 0.55; g.lineJoin = 'round'; g.stroke(SHAPES[b.shape]); }
      if (b.hollow) { g.strokeStyle = b.color; g.lineWidth = 0.3; g.stroke(SHAPES[b.shape]); } else { g.fillStyle = b.color; g.fill(SHAPES[b.shape]); }
      g.restore();
    }
    if (bits.length || scenes.size) frame = requestAnimationFrame(tick); else stop();
  }

  /** Soft light, drawn once per colour and then only copied. */
  function glow(x, y, r, color, alpha = 1) {
    let sprite = glows.get(color);
    if (!sprite) {
      sprite = document.createElement('canvas');
      sprite.width = sprite.height = 64;
      const c = sprite.getContext('2d'), light = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      light.addColorStop(0, '#ffffff'); light.addColorStop(0.25, color); light.addColorStop(1, `${color}00`);
      c.fillStyle = light; c.fillRect(0, 0, 64, 64);
      glows.set(color, sprite);
    }
    const mode = g.globalCompositeOperation, was = g.globalAlpha;
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = clamp(alpha);
    g.drawImage(sprite, x - r, y - r, 2 * r, 2 * r);
    g.globalCompositeOperation = mode; g.globalAlpha = was;
  }

  // ---------------------------------------------------------------- paint box

  /** Draws `draw(g, k, t)` for ms, k from 0 to 1. */
  const scene = (ms, draw, delay = 0) => { if (pace.calm) return; scenes.add({ t: 0, ms, delay, draw }); start(); };

  function burst(x, y, { n = 14, colors, shape = 'dot', speed = [80, 320], size = [4, 9], life = [350, 750], gravity = 0, drag = 2.4, angle = [0, TAU], spread = 0, spin = 6, line = true, hollow = false, grow = 0, alpha = 1, delay = 0, turn = false }) {
    if (pace.calm) return;
    for (let i = 0; i < n; i++) {
      const a = any(...angle), v = any(...speed), d = Math.random() * spread;
      bits.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: Math.cos(a) * v, vy: Math.sin(a) * v, a: turn ? a + Math.PI / 2 : any(0, TAU), spin: turn ? 0 : any(-spin, spin), size: any(...size), life: any(...life), t: -delay - Math.random() * 40, shape: Array.isArray(shape) ? one(shape) : shape, color: one(colors), gravity, drag, line, hollow, grow, alpha });
    }
    start();
  }
  const light = (x, y, r, color, ms = 420, delay = 0, alpha = 0.9) => scene(ms, (_, k) => glow(x, y, r * (0.55 + 0.45 * out(k * 2)), color, alpha * (1 - k) ** 1.4), delay);
  const ring = (x, y, r0, r1, color, ms = 420, line = 9, delay = 0) => scene(ms, (c, k) => {
    const r = lerp(r0, r1, out(k));
    c.globalAlpha = 1 - k; c.beginPath(); c.arc(x, y, r, 0, TAU);
    c.lineWidth = line * (1 - k) + 5; c.strokeStyle = INK; c.stroke(); c.lineWidth = line * (1 - k) + 1; c.strokeStyle = color; c.stroke();
  }, delay);

  /** Fill, dark contour, and optionally a light core: everything here is drawn like the monsters. */
  function ink(c, path, fill, line = 4) { c.lineJoin = c.lineCap = 'round'; c.lineWidth = line * 2; c.strokeStyle = INK; c.stroke(path); c.fillStyle = fill; c.fill(path); }

  /** A cut that opens along a slight curve and closes behind itself. */
  function slash(x, y, length, angle, tone, { delay = 0, width = 0.13, bend = 0.22, ms = 300 } = {}) {
    scene(ms, (c, k) => {
      const head = out(k * 1.9), tail = inn((k - 0.35) * 1.55), up = [], down = [];
      for (let i = 0; i <= 14; i++) {
        const u = lerp(tail, head, i / 14), w = Math.sin((i / 14) * Math.PI) * length * width * (1 - k * 0.4), px = (u - 0.5) * length * 2, py = (1 - (2 * u - 1) ** 2) * length * -bend;
        up.push([px, py - w]); down.unshift([px, py + w * 0.35]);
      }
      const shape = (s) => { const p = new Path2D(); [...up, ...down].forEach(([a, b], i) => (i ? p.lineTo(a * s, b * s) : p.moveTo(a * s, b * s))); p.closePath(); return p; };
      c.translate(x, y); c.rotate(angle);
      ink(c, shape(1), tone.main, Math.max(2.5, length * 0.03)); c.translate(0, -length * 0.004); c.scale(1, 0.62); c.fillStyle = '#fffbe9'; c.fill(shape(0.94));
    }, delay);
  }

  /** Two rows of teeth that snap shut. */
  function jaws(x, y, r, tone, { delay = 0, angle = 0, ms = 420 } = {}) {
    scene(ms, (c, k) => {
      const shut = k < 0.4 ? inn(k / 0.4) : 1, fade = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      c.globalAlpha = fade; c.translate(x, y); c.rotate(angle);
      for (const side of [-1, 1]) {
        c.save(); c.scale(1, side); c.translate(0, -r * 0.95 * (1 - shut) + r * 0.05);
        const p = new Path2D(); p.moveTo(-r, -r * 0.15); p.quadraticCurveTo(0, -r * 0.95, r, -r * 0.15);
        for (let i = 0; i < 5; i++) { const a = r - (i + 0.5) * r * 0.4, b = r - (i + 1) * r * 0.4; p.lineTo(a, r * (i % 2 ? 0.2 : 0.3)); p.lineTo(b, -r * (i === 4 ? 0.15 : 0.12)); }
        p.closePath(); ink(c, p, '#fff9ea', Math.max(3, r * 0.05));
        const gum = new Path2D(); gum.moveTo(-r, -r * 0.15); gum.quadraticCurveTo(0, -r * 0.95, r, -r * 0.15); gum.quadraticCurveTo(0, -r * 0.5, -r, -r * 0.15); gum.closePath(); c.fillStyle = tone.main; c.fill(gum);
        c.restore();
      }
    }, delay);
  }

  /** A bolt. `dark`: without the light where it strikes, for those of which there are many. */
  function zigzag(x0, y0, x1, y1, tone, { ms = 320, delay = 0, width = 9, forks = 2, rough = 0.16, dark = false } = {}) {
    const far = Math.hypot(x1 - x0, y1 - y0), steps = Math.max(5, Math.round(far / 34)), nx = -(y1 - y0) / far, ny = (x1 - x0) / far;
    const points = Array.from({ length: steps + 1 }, (_, i) => { const k = i / steps, off = i && i < steps ? any(-1, 1) * Math.min(46, far * rough) : 0; return [lerp(x0, x1, k) + nx * off, lerp(y0, y1, k) + ny * off]; });
    const arms = Array.from({ length: forks }, () => { const i = Math.floor(any(1, steps)), [a, b] = points[i]; return [[a, b], [a + any(-60, 60), b + any(-30, 50)], [a + any(-90, 90), b + any(10, 90)]]; });
    const trace = (c, list) => { c.beginPath(); list.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b))); c.stroke(); };
    scene(ms, (c, k) => {
      c.globalAlpha = k < 0.45 ? 1 : 1 - (k - 0.45) / 0.55; c.lineJoin = 'miter'; c.lineCap = 'round';
      const w = width * (1 - k * 0.6);
      for (const [color, line] of [[INK, w + 9], [tone.main, w + 2], ['#fffdf0', w * 0.45]]) { c.strokeStyle = color; c.lineWidth = line; trace(c, points); c.lineWidth = line * 0.55; for (const a of arms) trace(c, a); }
    }, delay);
    if (!dark) light(x1, y1, far * 0.12 + 60, tone.glow, ms, delay);
  }

  function beam(from, to, thick, colors, { ms = 420, delay = 0, past = 1.25 } = {}) {
    const far = Math.hypot(to.x - from.x, to.y - from.y) * past, a = Math.atan2(to.y - from.y, to.x - from.x);
    scene(ms, (c, k) => {
      const w = thick * (k < 0.15 ? k / 0.15 : k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1 + 0.08 * Math.sin(k * 40)), reach = far * out(k * 5);
      c.translate(from.x, from.y); c.rotate(a);
      [[INK, 1.22], ...colors.map((x, i) => [x, 1 - (i / colors.length) * 0.8]), ['#fffef4', 0.22]].forEach(([color, s]) => { c.fillStyle = color; c.beginPath(); c.roundRect(-w * 0.3 * s, (-w * s) / 2, reach, w * s, (w * s) / 2); c.fill(); });
    }, delay);
  }

  /** Something thrown. `draw(c, k)` gets the canvas at its place. */
  function throwIt(from, to, ms, draw, { delay = 0, lift = 0.25, trail = null } = {}) {
    const far = Math.hypot(to.x - from.x, to.y - from.y);
    let last = -99;
    scene(ms, (c, k, t) => {
      const x = lerp(from.x, to.x, k), y = lerp(from.y, to.y, k) - Math.sin(k * Math.PI) * far * lift;
      if (trail && t - last > 22) { last = t; trail(x, y); }
      c.translate(x, y); draw(c, k);
    }, delay);
  }
  const piece = (shape, size, color, spin = 0, angle = 0) => (c, k) => { c.rotate(angle + k * spin); c.scale(size, size); c.lineWidth = 0.42; c.lineJoin = 'round'; c.strokeStyle = INK; c.stroke(SHAPES[shape]); c.fillStyle = color; c.fill(SHAPES[shape]); };

  /** What every hit leaves behind. */
  function impact(at, tone, gem, strong = 1) {
    light(at.x, at.y, at.r * 1.5 * strong, tone.glow, 360);
    ring(at.x, at.y, at.r * 0.25, at.r * (0.9 + 0.35 * strong), '#fffbe9', 340, at.r * 0.13);
    burst(at.x, at.y, { n: Math.round(10 + 12 * strong), colors: [tone.main, tone.light, tone.dark], shape: OF_GEM[gem] ?? 'dot', speed: [at.r * 1.5, at.r * 5 * strong], size: [at.r * 0.05, at.r * 0.13], gravity: gem === 'C' ? 0 : at.r * 5, life: [350, 800] });
  }

  /** A comic explosion. */
  function boom(at, tone, delay = 0) {
    const { x, y, r: size } = at;
    light(x, y, size * 2.6, tone.glow, 700, delay);
    ring(x, y, size * 0.3, size * 2.1, '#fff3c9', 520, size * 0.24, delay);
    scene(560, (c, k) => {
      const n = 11, p = new Path2D(), R = size * 1.35 * out(k * 3);
      for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU, r = R * (i % 2 ? 0.62 : 1 + 0.14 * Math.sin(i * 5)); p[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
      p.closePath(); c.globalAlpha = k > 0.55 ? 1 - (k - 0.55) / 0.45 : 1; c.translate(x, y); c.rotate(k * 0.2); ink(c, p, tone.main, 5); c.scale(0.7, 0.7); c.fillStyle = '#ffd23f'; c.fill(p); c.scale(0.55, 0.55); c.fillStyle = '#fffbe9'; c.fill(p);
    }, delay);
    burst(x, y, { n: 18, colors: ['#6b5f8f', '#8b80ad', '#4a4070'], shape: 'dot', speed: [size * 0.6, size * 2.6], size: [size * 0.12, size * 0.3], life: [600, 1100], drag: 3, grow: 1.5, delay });
  }
  /**
   * A clock as large as the board opens its eye: the lid goes up, the hand ticks on three times and then goes once round, and every hour it passes puts up its spike. After that all of
   * it flies `to` its sign. When all that is, in ms: `tick`, the first one, `beat` from one to the next, `round` to `full`, and `there`.
   */
  const clockwork = ({ x, y }, to, r, tone, { tick, beat, round, full, there }) => scene(there, (c, _, t) => {
    const gold = '#ffd469', pale = '#fff0b8', back = (q) => 1 + 2.4 * (q - 1) ** 3 + 1.4 * (q - 1) ** 2, step = Math.floor((t - tick) / beat), open = out((t - 40) / 190), go = clamp((t - full - 110) / (there - full - 110));
    const hour = t < tick ? 0 : t < round ? Math.min(2, step) + (step > 2 ? 1 : back(clamp((t - tick - step * beat) / 90))) : 3 + 9 * clamp((t - round) / (full - round)) ** 0.8, s = lerp(1, to.r / r, go ** 1.3), rim = (radius, color, w) => { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.arc(0, 0, radius, 0, TAU); c.stroke(); };
    const lid = (side) => { const edge = side * lerp(0.1, 1.3, open); c.beginPath(); c.moveTo(-1.2, side * 1.3); c.lineTo(-1.2, edge); c.quadraticCurveTo(0, edge - side * 0.34 + 0.3 * (1 - open), 1.2, edge); c.lineTo(1.2, side * 1.3); c.closePath(); c.fillStyle = side < 0 ? tone.main : tone.dark; c.fill(); c.lineWidth = 0.05; c.strokeStyle = INK; c.stroke(); };
    c.globalAlpha = Math.min(1, t / 60); c.translate(lerp(x, to.x, go ** 1.5), lerp(y, to.y, go ** 1.5) - Math.sin(go * Math.PI) * r * 0.3); c.scale(r * s, r * s); c.lineCap = c.lineJoin = 'round';
    const iris = c.createRadialGradient(0, 0, 0.12, 0, 0, 1);
    [[0, '#130f2b'], [0.26 + 0.1 * open, '#1b1440'], [0.42, tone.main], [0.72, tone.dark], [0.98, '#1b1440']].forEach(([at, color]) => iris.addColorStop(at, color)); // his eye is a clock, and the pupil gets wider
    c.save(); c.globalAlpha *= 0.84; c.fillStyle = iris; c.beginPath(); c.arc(0, 0, 1, 0, TAU); c.fill();
    c.strokeStyle = tone.light; c.globalAlpha *= 0.3; c.lineWidth = 0.02; for (let i = 0; i < 36; i++) { const q = (i / 36) * TAU; c.beginPath(); c.moveTo(Math.cos(q) * 0.42, Math.sin(q) * 0.42); c.lineTo(Math.cos(q) * (i % 2 ? 0.6 : 0.68), Math.sin(q) * (i % 2 ? 0.6 : 0.68)); c.stroke(); } c.restore();
    for (let i = 1; i <= 12; i++) {
      const on = clamp((hour - i + 0.35) / 0.35), flare = t > full ? 1 + 0.3 * Math.max(0, 1 - (t - full) / 160) : 1;
      c.save(); c.rotate((i / 12) * TAU);
      c.strokeStyle = on ? gold : tone.light; c.lineWidth = i % 3 ? 0.035 : 0.06; c.beginPath(); c.moveTo(0, -0.86); c.lineTo(0, -0.74); c.stroke();
      if (on) { c.translate(0, -1 - 0.2 * out(on)); c.scale(0.155 * flare, 0.155 * out(on) * flare); c.lineWidth = 0.42; c.strokeStyle = INK; c.stroke(SHAPES.hand); c.fillStyle = i % 2 ? pale : gold; c.fill(SHAPES.hand); }
      c.restore();
    }
    for (const [turn, length, wide, color] of [[hour / 12 - 2 / 12, 0.21, 0.24, pale], [hour, 0.34, 0.26, gold]]) { c.save(); c.rotate((turn / 12) * TAU * (length > 0.3 ? 1 : 12)); c.translate(0, -0.72 * length); c.scale(wide * 0.8, length); c.lineWidth = 0.4; c.strokeStyle = INK; c.stroke(SHAPES.hand); c.fillStyle = color; c.fill(SHAPES.hand); c.restore(); }
    c.fillStyle = INK; c.beginPath(); c.arc(0, 0, 0.09, 0, TAU); c.fill(); c.fillStyle = pale; c.beginPath(); c.arc(0, 0, 0.055, 0, TAU); c.fill();
    if (open < 1) { c.save(); c.beginPath(); c.arc(0, 0, 0.98, 0, TAU); c.clip(); lid(1); lid(-1); c.restore(); }
    rim(1, INK, 0.13); rim(1, gold, 0.07);
  });
  /** A fuse from here to there: its cord is laid in no time, and a spark runs along and burns it up. */
  function fuse(from, to, ms, delay = 0) {
    const far = Math.hypot(to.x - from.x, to.y - from.y) || 1, nx = (from.y - to.y) / far, ny = (to.x - from.x) / far, n = 26, at = Array.from({ length: n + 1 }, (_, i) => { const k = i / n, off = Math.sin(k * Math.PI) * far * 0.1 + Math.sin(k * Math.PI * 5) * Math.min(12, far * 0.035); return { x: lerp(from.x, to.x, k) + nx * off, y: lerp(from.y, to.y, k) + ny * off }; });
    let last = -99;
    scene(ms, (c, _, t) => {
      const lies = Math.ceil(clamp(t / 80) * n), burnt = clamp((t - 50) / (ms - 50)) ** 1.15 * n, i = Math.min(n - 1, Math.floor(burnt)), head = { x: lerp(at[i].x, at[i + 1].x, burnt - i), y: lerp(at[i].y, at[i + 1].y, burnt - i) };
      c.lineCap = c.lineJoin = 'round';
      for (const [color, w] of [[INK, 8.5], ['#e8d3a0', 4]]) { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.moveTo(head.x, head.y); for (let k = i + 1; k <= lies; k++) c.lineTo(at[k].x, at[k].y); c.stroke(); }
      if (t - last > 18) { last = t; burst(head.x, head.y, { n: 2, colors: ['#fff8df', '#ffd23f', '#ff8a3c'], shape: 'star', speed: [40, 220], size: [2.5, 6], life: [160, 360], gravity: 300 }); }
      glow(head.x, head.y, 30, '#ffd23f');
      c.translate(head.x, head.y); c.rotate(t / 30); piece('star', 10 + 3 * Math.sin(t / 13), '#fff8df')(c, 0);
    }, delay);
  }
  /** A splash of ink that runs down. */
  const blot = ({ x, y }, size, ms = 900, delay = 0) => scene(ms, (c, k) => {
    const dark = '#3b2a8c', s = size * out(k * 6), p = new Path2D();
    for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU, r = s * (i % 2 ? 0.66 : 0.95 + 0.2 * Math.sin(i * 7)); p[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r + (i % 2 ? 0 : k * s * 0.25 * (Math.sin(a) > 0))); }
    p.closePath(); c.globalAlpha = k > 0.55 ? 1 - (k - 0.55) / 0.45 : 1; c.translate(x, y); c.lineJoin = 'round'; for (const [color, wide] of [[INK, 0.46], ['#9c8bff', 0.36], [dark, 0.24]]) { c.lineWidth = s * wide; c.strokeStyle = color; c.stroke(p); } c.fillStyle = dark; c.fill(p); c.fillStyle = '#7d66ec'; c.beginPath(); c.ellipse(-s * 0.3, -s * 0.35, Math.max(0.1, s * 0.26), Math.max(0.1, s * 0.15), -0.6, 0, TAU); c.fill(); c.fillStyle = '#e5deff'; c.beginPath(); c.ellipse(-s * 0.38, -s * 0.42, Math.max(0.1, s * 0.1), Math.max(0.1, s * 0.06), -0.6, 0, TAU); c.fill();
  }, delay);
  /** A wave that is about to break, 1 high and standing on 0. */
  function surf(c, wide, tall, tone, line = 0.13) {
    c.scale(wide, tall); c.lineJoin = 'round'; c.lineWidth = line; c.strokeStyle = INK; c.stroke(SURF.wave); c.fillStyle = tone.main; c.fill(SURF.wave); c.fillStyle = tone.dark; c.globalAlpha = 0.45; c.fill(SURF.under); c.globalAlpha = 1; c.fillStyle = '#f2fdff'; c.fill(SURF.foam);
  }
  /** A wave runs along the ground, `y`, from x0 to x1. It is `low` high, and after t ms `swell(t)` times that. */
  function wave(x0, x1, y, low, tone, ms, delay = 0, swell = () => 1) {
    const d = Math.sign(x1 - x0) || 1;
    let last = -99;
    scene(ms, (c, k, t) => {
      const h = low * swell(t), x = lerp(x0, x1, k), up = Math.min(1, k * 7, (1 - k) * 7), tall = h * up * (1 + 0.06 * Math.sin(t / 40));
      if (t - last > 28) { last = t; burst(x + d * h * 0.6, y - tall * 0.85, { n: 3, colors: [tone.light, '#f2fdff', tone.main], shape: ['drop', 'dot'], speed: [h, h * 3.4], angle: d > 0 ? [-2, -0.2] : [-2.94, -1.14], size: [low * 0.04, low * 0.1], gravity: h * 7, drag: 0.8, life: [320, 640] }); }
      c.translate(x, y - (h - low) * 0.12); surf(c, d * h, tall, tone, 0.13 * Math.sqrt(low / h));
    }, delay);
  }
  /** A line through these places that grows from the first to the last one: `reach` from 0 to 1. */
  function trail(c, at, reach) {
    const far = Math.min(1, reach) * (at.length - 1), whole = Math.floor(far), next = at[whole + 1];
    c.beginPath(); c.moveTo(at[0].x, at[0].y);
    for (let i = 1; i <= whole; i++) c.lineTo(at[i].x, at[i].y);
    if (next) c.lineTo(lerp(at[whole].x, next.x, far - whole), lerp(at[whole].y, next.y, far - whole));
    c.stroke();
  }
  /** Stars light up one after the other and become an arrow that goes round. */
  const loop = ({ x, y }, r, tone, ms) => scene(ms, (c, k, t) => {
    const n = 9, at = Array.from({ length: n }, (_, i) => { const a = (-0.42 + (i / (n - 1)) * 1.62) * Math.PI; return { x: Math.cos(a) * r, y: Math.sin(a) * r }; }), end = 1.2 * Math.PI, tip = [-1, 1].map((s) => ({ x: Math.cos(end - 0.34) * r * (1 + s * 0.24), y: Math.sin(end - 0.34) * r * (1 + s * 0.24) })), draw = ms * 0.36, go = clamp((t - draw - 40) / (ms * 0.42));
    c.globalAlpha = Math.min(1, (1 - k) * 6); c.translate(x, y); c.rotate(go * go * (3 - 2 * go) * TAU); c.lineCap = c.lineJoin = 'round';
    for (const [color, w] of [[INK, 0.13], [tone.main, 0.075], ['#ffffff', 0.025]]) { c.strokeStyle = color; c.lineWidth = r * w; trail(c, at, t / draw); if (t > draw) trail(c, [tip[0], at[n - 1], tip[1]], (t - draw) / 60 + 0.5); }
    [...at, ...tip].forEach((p, i) => { const since = t - (i < n ? (i / (n - 1)) * draw : draw + 30); if (since < 0) return; c.save(); c.translate(p.x, p.y); glow(0, 0, r * 0.3, tone.glow, 0.7); piece('star', r * (i % 3 ? 0.1 : 0.145) * out(since / 130) * (1 + 0.12 * Math.sin(t / 60 + i * 2)), i % 2 ? '#ffffff' : '#ffe9a8')(c, 0); c.restore(); });
  });
  /** A vine grows along these places, with leaves, and with a bloom of this shape on every one of `buds`. */
  const vine = (at, buds, size, tone, color, { ms, grow, shape = 'heart' }) => scene(ms, (c, k, t) => {
    const reach = t / grow, n = at.length - 1;
    c.globalAlpha = Math.min(1, (1 - k) * 5); c.lineCap = c.lineJoin = 'round';
    for (const [paint, w] of [[INK, 0.34], [tone.dark, 0.2], [tone.main, 0.12]]) { c.strokeStyle = paint; c.lineWidth = size * w; trail(c, at, reach); }
    for (let i = 1; i < n; i += 2) { const p = at[i], since = t - (i / n) * grow; if (since > 0 && !buds.includes(i)) { c.save(); c.translate(p.x, p.y); c.rotate(i * 2.1); c.translate(0, -size * 0.2); piece('leaf', size * 0.2 * out(since / 160), i % 4 > 1 ? tone.main : tone.light)(c, 0); c.restore(); } }
    for (const i of buds) { const p = at[i], since = t - (i / n) * grow - 30; if (since > 0) { c.save(); c.translate(p.x, p.y); piece(shape, size * 0.46 * out(since / 200) * (1 + 0.16 * Math.max(0, Math.sin(since / 62))), color)(c, 0); c.restore(); } }
  });
  /** Light runs round a box. */
  const frame_ = ({ x, y, w, h }, color, ms, delay = 0, thick = 40) => scene(ms, (c, k) => {
    c.globalAlpha = 0.85 * (1 - k); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) { const o = thick * out(k) * (0.4 + i * 0.3); c.strokeStyle = color; c.lineWidth = thick * 0.16 * (3 - i) * (1 - k) + 2; c.beginPath(); c.roundRect(x - o, y - o, w + 2 * o, h + 2 * o, 14 + o); c.stroke(); }
  }, delay);
  /** Clouds roll in from both sides over the edge at `y`, hang there and thin out. */
  function clouds({ x, y, w }, size, ms) {
    const puffs = Array.from({ length: 11 }, (_, i) => ({ x: x + (w * i) / 10, off: (i < 5.5 ? -1 : 1) * w * 0.62, y: y - size * any(0, 0.5), r: size * any(0.62, 1) }));
    scene(ms, (c, k, t) => {
      const away = 1 - out(t / 340);
      c.globalAlpha = Math.min(1, (1 - k) * 4);
      for (const [color, more, up] of [[INK, size * 0.13, 0], ['#8c97e0', 0, 0], ['#c3cbfa', size * -0.2, size * 0.16]]) {
        c.fillStyle = color; c.beginPath();
        puffs.forEach((p, i) => { const cx = p.x + p.off * away, cy = p.y - up + Math.sin(t / 130 + i) * size * 0.05, r = Math.max(1, p.r + more); c.moveTo(cx + r, cy); c.arc(cx, cy, r, 0, TAU); });
        c.fill();
      }
    });
  }
  /** A lamp swings its light over what is below it. */
  const cone = ({ x, y }, far, color, ms, delay = 0, dir = 1) => scene(ms, (c, k) => {
    c.globalAlpha = 0.34 * Math.min(1, k * 5, (1 - k) * 4); c.globalCompositeOperation = 'lighter'; c.translate(x, y); c.rotate(dir * (0.5 - k) * 0.9);
    const fall = c.createLinearGradient(0, 0, 0, far); fall.addColorStop(0, color); fall.addColorStop(1, `${color}00`);
    c.fillStyle = fall; c.beginPath(); c.moveTo(-far * 0.02, 0); c.lineTo(far * 0.02, 0); c.lineTo(far * 0.2, far); c.lineTo(-far * 0.2, far); c.closePath(); c.fill();
  }, delay);

  const box = { scene, burst, light, ring, slash, jaws, zigzag, beam, throwIt, piece, ink, glow, impact, boom, clockwork, fuse, blot, surf, wave, loop, vine, frame: frame_, cone, clouds, wait: pace.wait, any, out, inn, lerp };
  return {
    ...box,
    shapeOf: (gem) => OF_GEM[gem] ?? 'dot',
    /**
     * Plays a move up to its first impact. `c`: from, to {x, y, r}; tone and gem of the attacker; tones of all its gems; board (a box); stage {w, h}; for every
     * hit its place in `spots` and in `beats` how many ms after the first one it lands; `helpers`: gems on the board that throw the last ones, as [[place], [place]];
     * `power`: what the first hit takes, or how much burn it brings; `heat`: burn that comes with a hit; `pile`: where the burn of the enemy is; `paid`: how many gems it has cost; `friends`: where both monsters of the attacker stand; `into`: the tone of what it gets; `tail`: where the end of its tail is; `bite`: how a wave eats its rows, see tideOf() in moves.js.
     * Unknown names throw a plain ball of the attacker's element.
     */
    async move(name, c) {
      if (pace.calm) return void await pace.wait(260);
      await (Object.hasOwn(MOVES, name) ? MOVES[name] : MOVES.orb)({ ...box, ...c, side: c.to.x >= c.from.x ? 1 : -1 });
    },
    /** How gems go that a move takes off the board: the way of this move if it has one, or that of the pattern. See FIELDS in moves.js. */
    field(name, by, c) { return FIELDS[Object.hasOwn(FIELDS, name) ? name : Object.hasOwn(FIELDS, by) ? by : 'some']({ ...box, ...c }); },
    stop,
  };
}
