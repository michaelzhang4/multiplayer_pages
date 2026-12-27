// Effects on one canvas over the arena. It only runs while something is flying about; an idle game draws nothing.
// The upper half is the paint box, `MOVES` at the end has one effect per move. Each resolves at the moment of impact.
import { INK, TONES } from './art.js';

const TAU = Math.PI * 2;
const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const out = (k) => 1 - (1 - clamp(k)) ** 3;
const inn = (k) => clamp(k) ** 2.4;
const any = (a, b) => a + Math.random() * (b - a);
const one = (list) => list[Math.floor(Math.random() * list.length)];

/** Little shapes of about radius 1. */
const SHAPES = Object.fromEntries(Object.entries({
  flame: 'M.05-1.25C.3-.6.9-.25.85.4C.8 1.1-.75 1.1-.85.4C-.9-.1-.45-.3-.4-.7C-.2-.55-.1-.45-.05-.3C.1-.6.15-.9.05-1.25Z',
  drop: 'M0-1.15C.5-.4.8 0 .8.4C.8.9.4 1.1 0 1.1S-.8.9-.8.4C-.8 0-.5-.4 0-1.15Z',
  leaf: 'M0-1.25C.95-.5.9.55 0 1.2C-.9.55-.95-.5 0-1.25Z',
  star: 'M0-1.25C.16-.3.3-.16 1.25 0C.3.16.16.3 0 1.25C-.16.3-.3.16-1.25 0C-.3-.16-.16-.3 0-1.25Z',
  bolt: 'M.25-1.25L-.75.15H-.05L-.35 1.25L.8-.3H.12L.55-1.25Z',
  shard: 'M0-1.35L.42-.2L0 1.35L-.42-.2Z',
  rock: 'M-.95.1L-.5-.8L.4-.95L.98-.1L.6.8L-.4.92Z',
  dot: 'M0-1A1 1 0 1 1 0 1A1 1 0 1 1 0-1Z',
  petal: 'M0-1.1C.85-.9.8.6 0 1.1C-.8.6-.85-.9 0-1.1Z',
  note: 'M.1-1.1L.9-.8V-.35L.38-.55V.6A.5.42 0 1 1 .1.22Z',
  brick: 'M-1.1-.6H1.1V.6H-1.1Z',
}).map(([k, d]) => [k, typeof Path2D === 'function' ? new Path2D(d) : null]));
const OF_GEM = { F: 'flame', W: 'drop', L: 'leaf', E: 'bolt', C: 'star', B: 'dot', '*': 'star' };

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

  function zigzag(x0, y0, x1, y1, tone, { ms = 320, delay = 0, width = 9, forks = 2, rough = 0.16 } = {}) {
    const far = Math.hypot(x1 - x0, y1 - y0), steps = Math.max(5, Math.round(far / 34)), nx = -(y1 - y0) / far, ny = (x1 - x0) / far;
    const points = Array.from({ length: steps + 1 }, (_, i) => { const k = i / steps, off = i && i < steps ? any(-1, 1) * Math.min(46, far * rough) : 0; return [lerp(x0, x1, k) + nx * off, lerp(y0, y1, k) + ny * off]; });
    const arms = Array.from({ length: forks }, () => { const i = Math.floor(any(1, steps)), [a, b] = points[i]; return [[a, b], [a + any(-60, 60), b + any(-30, 50)], [a + any(-90, 90), b + any(10, 90)]]; });
    const trace = (c, list) => { c.beginPath(); list.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b))); c.stroke(); };
    scene(ms, (c, k) => {
      c.globalAlpha = k < 0.45 ? 1 : 1 - (k - 0.45) / 0.55; c.lineJoin = 'miter'; c.lineCap = 'round';
      const w = width * (1 - k * 0.6);
      for (const [color, line] of [[INK, w + 9], [tone.main, w + 2], ['#fffdf0', w * 0.45]]) { c.strokeStyle = color; c.lineWidth = line; trace(c, points); c.lineWidth = line * 0.55; for (const a of arms) trace(c, a); }
    }, delay);
    light(x1, y1, far * 0.12 + 60, tone.glow, ms, delay);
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

  const box = { scene, burst, light, ring, slash, jaws, zigzag, beam, throwIt, piece, ink, glow, impact, wait: pace.wait, any, out, inn, lerp };
  return {
    ...box,
    shapeOf: (gem) => OF_GEM[gem] ?? 'dot',
    /**
     * Plays a move up to its impact. `c`: from, to {x, y, r}; tone and gem of the attacker; tones of all its gems; board (a box); stage {w, h}.
     * Unknown names throw a plain ball of the attacker's element.
     */
    async move(name, c) {
      if (pace.calm) return void await pace.wait(260);
      await (Object.hasOwn(MOVES, name) ? MOVES[name] : MOVES.orb)({ ...box, ...c, side: c.to.x >= c.from.x ? 1 : -1 });
    },
    stop,
  };
}

// ---------------------------------------------------------------- one effect per move

const sparks = (tone) => [tone.main, tone.light, '#fff8df'];

const MOVES = {
  async orb({ throwIt, piece, burst, from, to, tone, gem, wait }) {
    throwIt(from, to, 340, piece(OF_GEM[gem], to.r * 0.24, tone.main, 9), { trail: (x, y) => burst(x, y, { n: 1, colors: sparks(tone), size: [4, 8], speed: [0, 30], life: [200, 380] }) });
    await wait(330);
  },
  async claws({ slash, burst, to, tone, gem, side, wait }) {
    for (let i = 0; i < 3; i++) slash(to.x + (i - 1) * to.r * 0.42, to.y + (i - 1) * to.r * 0.1, to.r * 0.95, side > 0 ? 1.95 : 1.2, tone, { delay: i * 45, width: 0.12 });
    await wait(150);
    burst(to.x, to.y, { n: 16, colors: sparks(tone), shape: OF_GEM[gem], speed: [to.r, to.r * 4], size: [to.r * 0.05, to.r * 0.11], gravity: gem === 'C' ? 0 : -to.r * 1.5 });
  },
  async slash({ slash, burst, to, tone, side, wait }) {
    slash(to.x, to.y, to.r * 1.35, side > 0 ? -0.5 : Math.PI + 0.5, tone, { width: 0.17, bend: 0.38, ms: 340 });
    await wait(140);
    burst(to.x, to.y, { n: 9, colors: sparks(tone), shape: 'leaf', speed: [to.r, to.r * 3.5], size: [to.r * 0.05, to.r * 0.1], gravity: to.r * 2 });
  },
  async thorns({ throwIt, piece, from, to, tone, wait, any }) {
    for (let i = 0; i < 5; i++) {
      const at = { x: to.x + any(-0.4, 0.4) * to.r, y: to.y + any(-0.5, 0.5) * to.r }, a = Math.atan2(at.y - from.y, at.x - from.x) + Math.PI / 2;
      throwIt({ x: from.x, y: from.y - from.r * 0.3 }, at, 190, piece('shard', to.r * 0.2, tone.light, 0, a), { delay: i * 150, lift: 0 });
    }
    await wait(185);
  },
  async bite({ jaws, to, tone, gem, burst, wait }) {
    jaws(to.x, to.y, to.r * 0.85, tone);
    await wait(170);
    burst(to.x, to.y, { n: 14, colors: sparks(tone), shape: OF_GEM[gem], speed: [to.r, to.r * 3.6], size: [to.r * 0.05, to.r * 0.12], gravity: to.r * 4 });
  },
  async snap({ jaws, to, tone, tones, wait }) {
    [[-0.35, -0.3, -0.5], [0.35, -0.1, 0.5], [0, 0.3, 0]].forEach(([x, y, a], i) => jaws(to.x + x * to.r, to.y + y * to.r, to.r * 0.72, i === 1 ? tones[1] ?? tone : tone, { delay: i * 240, angle: a }));
    await wait(170);
  },
  async peck({ throwIt, piece, burst, ring, from, to, tone, tones, wait }) {
    for (let i = 0; i < 3; i++) throwIt(from, { x: to.x + (i - 1) * to.r * 0.3, y: to.y - to.r * 0.2 + i * to.r * 0.15 }, 230, piece('petal', to.r * 0.17, i === 1 ? tones[1]?.main ?? tone.main : tone.main, 5), { delay: i * 60, lift: 0.12 });
    await wait(240);
    ring(to.x, to.y - to.r * 0.1, 4, to.r * 0.6, '#fffbe9', 260, 6);
    burst(to.x, to.y, { n: 10, colors: [tone.main, tones[1]?.main ?? tone.light], shape: 'petal', speed: [to.r, to.r * 3], size: [to.r * 0.06, to.r * 0.12], gravity: to.r * 2, drag: 4 });
  },
  async arc({ zigzag, ring, from, to, tone, wait }) {
    ring(from.x, from.y, from.r * 1.15, from.r * 0.8, tone.main, 420, 8);
    for (let i = 0; i < 3; i++) zigzag(from.x + from.r * Math.cos(i * 2.1), from.y + from.r * Math.sin(i * 2.1), from.x + from.r * Math.cos(i * 2.1 + 1.3), from.y + from.r * Math.sin(i * 2.1 + 1.3), tone, { ms: 420, width: 5, forks: 0 });
    zigzag(from.x, from.y, to.x, to.y, tone, { delay: 150, width: 6, forks: 1 });
    await wait(170);
  },
  async bolt({ zigzag, burst, from, to, tone, wait }) {
    zigzag(from.x, from.y, to.x, to.y, tone, { width: 10 });
    await wait(70);
    burst(to.x, to.y, { n: 12, colors: sparks(tone), shape: 'bolt', speed: [to.r, to.r * 4], size: [to.r * 0.06, to.r * 0.12] });
  },
  async storm({ scene, ink, zigzag, to, tones, tone, wait, out }) {
    const cloud = new Path2D('M-1.1.35C-1.6.3-1.5-.4-1-.4C-1-.95-.3-1.1 0-.72C.35-1.05 1-.85.98-.35C1.55-.3 1.55.35 1.1.35Z'), y = to.y - to.r * 1.25;
    scene(1150, (c, k) => { c.globalAlpha = k > 0.8 ? (1 - k) * 5 : 1; c.translate(to.x, y - (1 - out(k * 4)) * 40); c.scale(to.r * 0.85, to.r * 0.62); ink(c, cloud, '#5a5f9e', 0.07); c.scale(0.92, 0.7); c.translate(0, -0.25); c.fillStyle = '#8d95d6'; c.fill(cloud); });
    for (let i = 0; i < 3; i++) zigzag(to.x + (i - 1) * to.r * 0.5, y, to.x + (i - 1) * to.r * 0.35, to.y + to.r * 0.5, i === 1 ? tones[1] ?? tone : tone, { delay: 260 + i * 340, width: 9, ms: 300, forks: 1 }); // no more than three flashes a second
    await wait(300);
  },
  async cannon({ scene, glow, beam, ring, from, to, tone, light, wait }) {
    scene(470, (_, k) => { glow(from.x, from.y - from.r * 0.2, from.r * (0.25 + k * 0.75), tone.glow, 0.5 + k * 0.5); });
    for (let i = 0; i < 3; i++) ring(from.x, from.y - from.r * 0.2, from.r * 1.2, from.r * 0.15, tone.light, 380, 6, i * 110);
    await wait(460);
    beam({ x: from.x, y: from.y - from.r * 0.2 }, to, to.r * 0.75, [tone.dark, tone.main, tone.light], { ms: 480 });
    light(to.x, to.y, to.r * 2, tone.glow, 560);
    await wait(90);
  },
  async bomb({ throwIt, burst, ring, light, scene, ink, from, to, tone, tones, wait, lerp, out }) {
    throwIt(from, to, 470, (c, k) => {
      const r = to.r * 0.3, ball = new Path2D(); ball.arc(0, 0, r, 0, TAU); c.rotate(k * 7); ink(c, ball, '#39305e', 3.5);
      c.strokeStyle = '#e8d3a0'; c.lineWidth = 5; c.beginPath(); c.moveTo(0, -r); c.quadraticCurveTo(r * 0.4, -r * 1.5, r * 0.75, -r * 1.35); c.stroke(); c.fillStyle = '#fff'; c.beginPath(); c.arc(-r * 0.35, -r * 0.35, r * 0.2, 0, TAU); c.fill();
    }, { lift: 0.35, trail: (x, y) => burst(x, y, { n: 2, colors: [tones[1]?.main ?? '#ffd23f', '#fff8df'], shape: 'star', speed: [10, 90], size: [3, 7], life: [160, 320] }) });
    await wait(470);
    light(to.x, to.y, to.r * 2.6, tone.glow, 700);
    ring(to.x, to.y, to.r * 0.3, to.r * 2.1, '#fff3c9', 520, to.r * 0.24);
    scene(560, (c, k) => { // a comic explosion
      const n = 11, p = new Path2D(), R = to.r * 1.35 * out(k * 3);
      for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU, r = R * (i % 2 ? 0.62 : 1 + 0.14 * Math.sin(i * 5)); p[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
      p.closePath(); c.globalAlpha = k > 0.55 ? 1 - (k - 0.55) / 0.45 : 1; c.translate(to.x, to.y); c.rotate(k * 0.2); ink(c, p, tone.main, 5); c.scale(0.7, 0.7); c.fillStyle = '#ffd23f'; c.fill(p); c.scale(0.55, 0.55); c.fillStyle = '#fffbe9'; c.fill(p);
    });
    burst(to.x, to.y, { n: 18, colors: ['#6b5f8f', '#8b80ad', '#4a4070'], shape: 'dot', speed: [to.r * 0.6, to.r * 2.6], size: [to.r * 0.12, to.r * 0.3], life: [600, 1100], drag: 3, grow: 1.5 });
  },
  async eruption({ scene, burst, light, ink, to, tone, wait, out, any }) {
    const base = to.y + to.r * 0.95;
    scene(420, (c, k) => { c.globalAlpha = k > 0.8 ? (1 - k) * 5 : 1; c.translate(to.x, base); c.strokeStyle = tone.light; c.lineWidth = 7; c.lineJoin = 'round'; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(0, 0); for (let i = 1; i < 5; i++) c.lineTo(s * i * to.r * 0.28 * out(k * 2), (i % 2 ? -1 : 1) * to.r * 0.08); c.stroke(); } });
    await wait(300);
    scene(620, (c, k) => {
      const h = to.r * 2.7 * out(k * 3.2) * (k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1), w = to.r * 0.62, p = new Path2D(), sway = Math.sin(k * 26) * w * 0.12;
      p.moveTo(-w * 1.25, 0); p.bezierCurveTo(-w * 0.6, -h * 0.3, -w * 0.9 + sway, -h * 0.7, -w * 0.62 + sway, -h); p.bezierCurveTo(-w * 0.3, -h * 1.12, w * 0.3, -h * 1.12, w * 0.62 + sway, -h); p.bezierCurveTo(w * 0.9 + sway, -h * 0.7, w * 0.6, -h * 0.3, w * 1.25, 0); p.closePath();
      c.translate(to.x, base); ink(c, p, tone.dark, 5); c.scale(0.76, 0.96); c.fillStyle = tone.main; c.fill(p); c.scale(0.62, 0.95); c.fillStyle = tone.light; c.fill(p); c.scale(0.45, 0.92); c.fillStyle = '#fff6cf'; c.fill(p);
    });
    light(to.x, to.y, to.r * 2.2, tone.glow, 650);
    burst(to.x, base - to.r * 1.6, { n: 20, colors: ['#4a3350', '#6b4458', tone.main, tone.light], shape: ['rock', 'flame'], speed: [to.r * 1.5, to.r * 5], angle: [-2.6, -0.5], size: [to.r * 0.07, to.r * 0.17], gravity: to.r * 9, drag: 0.6, life: [600, 1050], delay: any(20, 80) });
    await wait(110);
  },
  async wave({ scene, burst, ink, from, to, tone, side, wait, lerp, inn }) {
    const w = to.r * 2.1, h = to.r * 2.2, crest = new Path2D('M-1.15.5C-.9-.05-.55-.75.15-.85C.7-.9 1.02-.5.95-.12C.8-.42.45-.42.36-.12C.3.12.5.4.95.5Z');
    scene(760, (c, k) => {
      const go = k < 0.62 ? inn(k / 0.62) * 0.9 + (k / 0.62) * 0.1 : 1, x = lerp(from.x - side * from.r * 1.4, to.x - side * to.r * 0.15, go), y = lerp(from.y, to.y, go);
      c.globalAlpha = k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1; c.translate(x, y + h * 0.18); c.scale(side * w * (0.5 + go * 0.5), h * (0.55 + go * 0.45) * (k > 0.62 ? 1 - (k - 0.62) * 0.9 : 1));
      ink(c, crest, tone.main, 0.03); c.save(); c.scale(0.84, 0.8); c.translate(-0.06, 0.1); c.fillStyle = tone.dark; c.globalAlpha *= 0.55; c.fill(crest); c.restore();
      c.strokeStyle = '#f2fdff'; c.lineWidth = 0.07; c.lineCap = 'round'; c.beginPath(); c.moveTo(-0.72, -0.12); c.bezierCurveTo(-0.45, -0.55, -0.1, -0.78, 0.3, -0.76); c.bezierCurveTo(0.6, -0.72, 0.84, -0.5, 0.88, -0.28); c.stroke();
    });
    await wait(480);
    burst(to.x, to.y, { n: 30, colors: [tone.main, tone.light, '#f2fdff'], shape: ['drop', 'dot'], speed: [to.r * 1.5, to.r * 5.5], angle: [-2.8, -0.3], size: [to.r * 0.05, to.r * 0.15], gravity: to.r * 9, drag: 0.8, life: [500, 1000] });
  },
  async comet({ throwIt, burst, light, board, to, tone, targets, side, wait, any }) {
    const fall = (at, r, far, ms, delay) => {
      const from = { x: at.x - side * far * 0.72, y: at.y - far }, tail = new Path2D(`M${r * 0.55} 0C${r * 0.4} ${r * 0.6}-${r * 0.6} ${r * 0.55}-${r * 3} 0C-${r * 0.6}-${r * 0.55} ${r * 0.4}-${r * 0.6} ${r * 0.55} 0Z`), a = Math.atan2(at.y - from.y, at.x - from.x);
      throwIt(from, at, ms, (c) => { c.rotate(a); c.lineWidth = 6; c.strokeStyle = INK; c.lineJoin = 'round'; c.stroke(tail); c.fillStyle = tone.main; c.fill(tail); c.scale(0.7, 0.55); c.fillStyle = '#fff'; c.fill(tail); }, { delay, lift: 0 });
      light(at.x, at.y, r * 2.4, tone.glow, 380, ms + delay - 10); burst(at.x, at.y, { n: 5, colors: sparks(tone), shape: 'star', speed: [r * 2, r * 7], size: [r * 0.1, r * 0.26], delay: ms + delay });
    };
    fall(to, to.r * 0.5, to.r * 4.2, 430, 0); // a large one for the enemy, and a shower for the gems
    (targets ?? []).slice(0, 9).forEach((at, i) => fall(at, at.r, board.h * 0.8 + any(0, 60), 420, 260 + i * 55));
    await wait(425);
  },
  async dive({ throwIt, burst, from, to, tone, tones, stage, wait }) {
    const start = { x: from.x + (to.x - from.x) * 0.25, y: Math.max(-40, to.y - stage.h * 0.55) }, a = Math.atan2(to.y - start.y, to.x - start.x), bird = new Path2D('M1.2 0C.7-.25.3-.3 0-.28C-.3-.9-1-1.2-1.6-1.1C-1.2-.8-1-.5-.85-.18C-1.2-.15-1.5-.05-1.75.1C-1.4.2-1.1.22-.85.2C-1 .55-1.2.85-1.6 1.1C-1 1.2-.3.9 0 .3C.3.3.7.25 1.2 0Z');
    throwIt(start, to, 430, (c) => { c.rotate(a); c.scale(to.r * 0.62, to.r * 0.62); c.lineJoin = 'round'; c.lineWidth = 0.16; c.strokeStyle = INK; c.stroke(bird); c.fillStyle = tone.main; c.fill(bird); c.scale(0.7, 0.62); c.fillStyle = tones[1]?.dark ?? tone.dark; c.fill(bird); }, { lift: 0, trail: (x, y) => burst(x, y, { n: 4, colors: [tone.main, tone.light, tones[1]?.main ?? tone.dark], shape: 'flame', speed: [10, 90], size: [to.r * 0.06, to.r * 0.16], life: [260, 520], gravity: -120 }) });
    await wait(420);
    burst(to.x, to.y, { n: 20, colors: sparks(tone), shape: 'flame', speed: [to.r, to.r * 4], size: [to.r * 0.07, to.r * 0.17], gravity: -to.r * 2 });
  },
  async ink({ throwIt, burst, scene, from, to, wait, out }) {
    const dark = '#2a1c57', shine = '#6a4bc4';
    throwIt(from, to, 330, (c, k) => { const r = to.r * 0.26, p = new Path2D(); p.ellipse(0, 0, r * (1 + 0.25 * Math.sin(k * 20)), r * (1 - 0.2 * Math.sin(k * 20)), 0, 0, TAU); c.lineWidth = 6; c.strokeStyle = '#8f7af0'; c.stroke(p); c.fillStyle = dark; c.fill(p); }, { lift: 0.2, trail: (x, y) => burst(x, y, { n: 1, colors: [dark, shine], speed: [0, 30], size: [4, 9], life: [250, 420] }) });
    await wait(325);
    scene(900, (c, k) => { c.globalAlpha = k > 0.55 ? 1 - (k - 0.55) / 0.45 : 1; c.translate(to.x, to.y - to.r * 0.15); const s = to.r * 0.75 * out(k * 6), p = new Path2D(); for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU, r = s * (i % 2 ? 0.66 : 0.95 + 0.2 * Math.sin(i * 7)); p[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r + (i % 2 ? 0 : k * s * 0.25 * (Math.sin(a) > 0))); } p.closePath(); c.lineJoin = 'round'; c.lineWidth = s * 0.3; c.strokeStyle = dark; c.stroke(p); c.fillStyle = dark; c.fill(p); c.fillStyle = shine; c.beginPath(); c.ellipse(-s * 0.3, -s * 0.35, s * 0.2, s * 0.12, -0.6, 0, TAU); c.fill(); });
    burst(to.x, to.y, { n: 14, colors: [dark, shine], speed: [to.r, to.r * 3.5], size: [to.r * 0.05, to.r * 0.13], gravity: to.r * 6 });
  },
  async anchor({ throwIt, burst, ring, to, tone, wait }) {
    const shape = new Path2D('M0-1.15A.24.24 0 1 1 0-.67A.24.24 0 1 1 0-1.15M-.13-.7H.13V-.46H.5V-.24H.13V.62C.5.55.72.32.8.02L.62.1L.9-.34L1.12.14L.98.08C.88.66.5 1.02 0 1.12C-.5 1.02-.88.66-.98.08L-1.12.14L-.9-.34L-.62.1L-.8.02C-.72.32-.5.55-.13.62V-.24H-.5V-.46H-.13Z');
    throwIt({ x: to.x, y: to.y - to.r * 4.2 }, { x: to.x, y: to.y + to.r * 0.1 }, 340, (c) => { c.scale(to.r * 0.95, to.r * 0.95); c.lineJoin = 'round'; c.lineWidth = 0.17; c.strokeStyle = INK; c.stroke(shape); c.fillStyle = '#a9b4d8'; c.fill(shape); c.beginPath(); c.strokeStyle = '#6d7aa8'; c.lineWidth = 0.09; c.moveTo(0, -1.2); c.lineTo(0, -5); c.stroke(); }, { lift: 0 });
    await wait(340);
    ring(to.x, to.y + to.r * 0.8, to.r * 0.2, to.r * 1.5, tone.light, 480, to.r * 0.14);
    burst(to.x, to.y + to.r * 0.7, { n: 26, colors: [tone.main, tone.light, '#f2fdff'], shape: ['drop', 'dot'], speed: [to.r * 2, to.r * 6], angle: [-2.6, -0.5], size: [to.r * 0.05, to.r * 0.14], gravity: to.r * 11, drag: 0.5, life: [500, 950] });
  },
  async log({ scene, burst, ink, from, to, tone, side, wait, lerp }) {
    let last = 0;
    scene(620, (c, k, t) => {
      const x = lerp(from.x, to.x + side * to.r * 0.2, k), y = lerp(from.y, to.y, k) + to.r * 0.35 - Math.abs(Math.sin(k * 9)) * to.r * 0.16, r = to.r * 0.5, body = new Path2D(), end = new Path2D();
      if (t - last > 45) { last = t; burst(x, y + r, { n: 2, colors: ['#8a6a4a', '#6b4d39', tone.main], shape: ['leaf', 'dot'], speed: [30, 150], angle: [-3, -0.2], size: [4, 9], gravity: 500, life: [250, 480] }); }
      c.translate(x, y); body.roundRect(-r * 1.5, -r * 0.8, r * 3, r * 1.6, r * 0.5); ink(c, body, '#7a5236', 4); c.strokeStyle = '#5a3a28'; c.lineWidth = 4;
      for (let i = 0; i < 3; i++) { const u = ((i / 3 + k * 2.4) % 1) * 2 - 1; c.beginPath(); c.moveTo(-r * 1.2, u * r * 0.7); c.lineTo(r * 1.1, u * r * 0.7); c.stroke(); }
      end.ellipse(side * r * 1.45, 0, r * 0.42, r * 0.8, 0, 0, TAU); ink(c, end, '#d9b27c', 3.5); c.strokeStyle = '#a97a4a'; c.lineWidth = 3; c.beginPath(); c.ellipse(side * r * 1.45, 0, r * 0.22, r * 0.42, 0, 0, TAU); c.stroke();
    });
    await wait(520);
    burst(to.x, to.y, { n: 18, colors: ['#8a6a4a', '#d9b27c', tone.main], shape: ['shard', 'leaf'], speed: [to.r, to.r * 5], size: [to.r * 0.06, to.r * 0.15], gravity: to.r * 7 });
  },
  async clock({ scene, burst, light, from, tone, wait, strong }) {
    const r = from.r * (strong ? 1.35 : 1.05), turns = strong ? 2 : -1.5;
    scene(820, (c, k) => {
      c.globalAlpha = Math.min(1, k * 6, (1 - k) * 4); c.translate(from.x, from.y); c.lineCap = 'round';
      for (const [color, w] of [[INK, 15], [tone.main, 8]]) { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke(); }
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; c.strokeStyle = tone.light; c.lineWidth = i % 3 ? 4 : 8; c.beginPath(); c.moveTo(Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84); c.lineTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72); c.stroke(); }
      for (const [len, w, v] of [[0.62, 7, 1], [0.42, 10, 1 / 6]]) { const a = -Math.PI / 2 + k * TAU * turns * v; for (const [color, extra] of [[INK, 7], ['#fffbe9', 0]]) { c.strokeStyle = color; c.lineWidth = w + extra; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * r * len, Math.sin(a) * r * len); c.stroke(); } }
    });
    light(from.x, from.y, r * 1.5, tone.glow, 800, 0, 0.6);
    burst(from.x, from.y, { n: 12, colors: sparks(tone), shape: 'star', speed: [r * 0.6, r * 2], size: [4, 9], delay: 300 });
    await wait(620);
  },
  async wall({ throwIt, from, side, wait, ring, tone }) {
    const x = from.x + side * from.r * 0.75, bw = from.r * 0.3, bh = from.r * 0.17, colors = ['#f0c987', '#e2b06c', '#f7dba4'];
    for (let row = 0; row < 5; row++) for (let i = 0; i < 2; i++) {
      const at = { x: x + (i - 0.5) * bw * 1.15 + (row % 2 ? bw * 0.25 : 0), y: from.y + from.r * 0.85 - row * bh * 2.2 };
      throwIt({ x: at.x, y: from.y + from.r * 1.1 }, at, 980, (c, k) => { c.globalAlpha = k > 0.82 ? (1 - k) * 5.5 : 1; c.translate(0, (at.y - from.y - from.r * 1.1) * (Math.min(1, k * 7) - k)); c.scale(bw * 0.52, bh * 1.7); c.lineWidth = 0.26; c.lineJoin = 'round'; c.strokeStyle = INK; c.stroke(SHAPES.brick); c.fillStyle = colors[(row + i) % 3]; c.fill(SHAPES.brick); }, { delay: row * 60, lift: 0 });
    }
    await wait(330);
    ring(x, from.y, from.r * 0.3, from.r, tone.light, 380, 7);
  },
  async crush({ throwIt, piece, burst, ring, to, wait, any }) {
    for (let i = 0; i < 6; i++) { const at = { x: to.x + any(-0.6, 0.6) * to.r, y: to.y + any(-0.2, 0.6) * to.r }; throwIt({ x: at.x + any(-40, 40), y: at.y - to.r * 3.4 }, at, 300, piece('rock', to.r * any(0.24, 0.4), ['#9aa3c4', '#7f88ad', '#b9c1dc'][i % 3], any(-3, 3)), { delay: i * 55, lift: 0 }); }
    await wait(330);
    ring(to.x, to.y + to.r * 0.6, to.r * 0.3, to.r * 1.4, '#e9edff', 420, to.r * 0.13);
    burst(to.x, to.y + to.r * 0.4, { n: 22, colors: ['#9aa3c4', '#7f88ad', '#f0c987'], shape: 'rock', speed: [to.r, to.r * 5], angle: [-3, -0.1], size: [to.r * 0.05, to.r * 0.13], gravity: to.r * 9 });
  },
  async sonic({ scene, burst, from, to, tone, tones, wait, lerp }) {
    const a = Math.atan2(to.y - from.y, to.x - from.x);
    for (let i = 0; i < 4; i++) scene(420, (c, k) => {
      c.globalAlpha = 1 - k ** 3; c.translate(lerp(from.x, to.x, k), lerp(from.y, to.y, k)); c.rotate(a); c.lineCap = 'round';
      const r = to.r * (0.3 + k * 0.75); for (const [color, w] of [[INK, 17], [i % 2 ? tones[1]?.main ?? tone.light : tone.main, 9]]) { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.arc(-r * 0.6, 0, r, -0.85, 0.85); c.stroke(); }
    }, i * 85);
    burst(from.x, from.y - from.r * 0.4, { n: 5, colors: [tone.light, tones[1]?.light ?? '#fff'], shape: 'note', speed: [60, 190], angle: [-2.4, -0.7], size: [8, 13], spin: 2, life: [600, 900] });
    await wait(360);
  },
  async encore({ burst, ring, from, tone, tones, wait }) {
    for (let i = 0; i < 3; i++) ring(from.x, from.y, from.r * 0.2, from.r * 1.35, i % 2 ? tones[1]?.main ?? tone.light : tone.main, 520, 10, i * 130);
    burst(from.x, from.y - from.r * 0.3, { n: 12, colors: [tone.main, tone.light, tones[1]?.main ?? '#fff'], shape: 'note', speed: [90, 300], angle: [-2.8, -0.3], size: [9, 15], spin: 2, life: [700, 1100], drag: 1.6 });
    await wait(480);
  },
  async glint({ beam, light, burst, from, to, tones, wait, any }) {
    beam(from, to, to.r * 0.16, ['#ffffff'], { ms: 260, past: 1 });
    await wait(80);
    light(to.x, to.y, to.r * 0.9, '#ffffff', 320);
    burst(to.x, to.y, { n: 12, colors: tones.map((t) => t.main), shape: 'star', speed: [to.r, to.r * 3], size: [to.r * 0.07, to.r * any(0.1, 0.16)] });
  },
  async spectrum({ scene, glow, beam, light, ring, from, to, tones, wait, board }) {
    const lens = { x: board.x + board.w / 2, y: Math.min(from.y, to.y, board.y + board.h * 0.35) };
    beam(from, lens, from.r * 0.24, ['#ffffff'], { ms: 900 });
    scene(900, (_, k) => glow(lens.x, lens.y, to.r * (0.5 + 0.2 * Math.sin(k * 12)), '#ffffff', Math.min(1, k * 5, (1 - k) * 5)));
    await wait(230);
    tones.forEach((t, i) => beam(lens, { x: to.x + (i - (tones.length - 1) / 2) * to.r * 0.16, y: to.y + (i - (tones.length - 1) / 2) * to.r * 0.34 }, to.r * 0.27, [t.dark, t.main, t.light], { ms: 640, delay: i * 35 }));
    await wait(230);
    light(to.x, to.y, to.r * 2.2, '#ffffff', 600, 0, 0.8);
    ring(to.x, to.y, to.r * 0.3, to.r * 1.9, '#ffffff', 520, to.r * 0.16);
  },
  async hole({ scene, burst, targets, board, to, tone, wait, out }) {
    const list = targets?.length ? targets : [{ x: board.x + board.w / 2, y: board.y + board.h / 2, r: 60 }], x = list.reduce((a, t) => a + t.x, 0) / list.length, y = list.reduce((a, t) => a + t.y, 0) / list.length, r = list[0].r * Math.sqrt(list.length) * 0.8; // it just fits into the square
    hole(scene, x, y, r, tone, 1250, out); // open until the hit is over and the gems are gone
    hole(scene, to.x, to.y, to.r * 0.6, tone, 640, out); // and a small one for the enemy
    for (const t of list) burst(t.x, t.y, { n: 3, colors: sparks(tone), shape: 'star', speed: [10, 60], size: [3, 7], life: [300, 600] });
    await wait(340);
  },
  async horizon({ scene, burst, to, tone, wait, out, any }) {
    hole(scene, to.x, to.y, to.r * 1.05, tone, 1100, out);
    for (let i = 0; i < 26; i++) { const a = any(0, TAU), d = to.r * any(1.5, 2.6), ms = any(380, 700), delay = any(0, 260), size = any(4, 10), color = one([tone.main, tone.light, '#fff']); scene(ms, (_, k) => { const q = (1 - k) ** 1.5 * d, b = a + k * 3.4; _.translate(to.x + Math.cos(b) * q, to.y + Math.sin(b) * q * 0.75); _.scale(size * (1 - k * 0.6), size * (1 - k * 0.6)); _.fillStyle = color; _.fill(SHAPES.star); }, delay); }
    await wait(620);
  },
  async shards({ throwIt, piece, ring, burst, from, to, tone, wait, any }) {
    for (let i = 0; i < 6; i++) { const at = { x: to.x + any(-0.5, 0.5) * to.r, y: to.y + any(-0.5, 0.5) * to.r }, a = Math.atan2(at.y - from.y, at.x - from.x) + Math.PI / 2; throwIt(from, at, 260, piece('shard', to.r * 0.21, i % 2 ? '#e8fbff' : '#a8e6ff', 0, a), { delay: i * 35, lift: 0.04 }); }
    await wait(290);
    ring(to.x, to.y, to.r * 0.2, to.r * 1.1, '#d6f6ff', 420, 9);
    burst(to.x, to.y, { n: 16, colors: ['#ffffff', '#bfeeff', tone.main], shape: 'shard', speed: [to.r, to.r * 3.6], size: [to.r * 0.05, to.r * 0.11], gravity: to.r * 3 });
  },
  async lance({ throwIt, burst, ring, light, from, to, tone, wait }) {
    const a = Math.atan2(to.y - from.y, to.x - from.x), L = to.r * 1.5, p = new Path2D(`M${L} 0L${L * 0.1} ${L * 0.13}L-${L * 0.8} ${L * 0.09}L-${L * 0.8}-${L * 0.09}L${L * 0.1}-${L * 0.13}Z`);
    await wait(120);
    throwIt(from, { x: to.x + Math.cos(a) * to.r * 0.4, y: to.y + Math.sin(a) * to.r * 0.4 }, 240, (c) => { c.rotate(a); c.lineJoin = 'round'; c.lineWidth = 9; c.strokeStyle = INK; c.stroke(p); c.fillStyle = '#c4f0ff'; c.fill(p); c.scale(0.96, 0.4); c.fillStyle = '#ffffff'; c.fill(p); }, { lift: 0, trail: (x, y) => burst(x, y, { n: 3, colors: ['#ffffff', '#bfeeff', tone.main], shape: 'shard', speed: [20, 120], size: [4, 10], life: [250, 520] }) });
    await wait(200);
    light(to.x, to.y, to.r * 1.9, '#bfeeff', 460);
    ring(to.x, to.y, to.r * 0.2, to.r * 1.6, '#ffffff', 440, to.r * 0.15);
    burst(to.x, to.y, { n: 24, colors: ['#ffffff', '#bfeeff', tone.main], shape: 'shard', speed: [to.r * 1.5, to.r * 6], size: [to.r * 0.06, to.r * 0.17], gravity: to.r * 5 });
  },
  async stoke({ burst, ring, light, from, tone, wait }) {
    for (let i = 0; i < 3; i++) burst(from.x, from.y + from.r * 0.7, { n: 9, colors: [tone.main, tone.light, '#fff3b0'], shape: 'flame', speed: [from.r, from.r * 3.2], angle: [-2.1, -1], size: [from.r * 0.09, from.r * 0.2], spread: from.r * 0.7, gravity: -from.r * 2, life: [420, 800], delay: i * 130, turn: true });
    light(from.x, from.y, from.r * 1.7, tone.glow, 700);
    await wait(380);
    ring(from.x, from.y, from.r * 0.4, from.r * 1.3, tone.light, 420, 9);
  },
  async ram({ burst, scene, ring, from, to, tone, tones, wait, lerp }) {
    let last = 0;
    scene(300, (_, k, t) => { if (t - last > 16) { last = t; const x = lerp(from.x, to.x, k ** 1.6), y = lerp(from.y, to.y, k ** 1.6); burst(x, y + to.r * 0.3, { n: 5, colors: [tone.main, tone.light, tones[1]?.main ?? tone.dark], shape: 'flame', speed: [10, 130], size: [to.r * 0.09, to.r * 0.22], life: [280, 560], gravity: -200 }); } });
    await wait(300);
    ring(to.x, to.y, to.r * 0.3, to.r * 1.7, '#fff3c9', 440, to.r * 0.2);
    burst(to.x, to.y, { n: 24, colors: ['#8c4a33', '#cf6d42', tone.main, tone.light], shape: ['rock', 'flame'], speed: [to.r * 1.5, to.r * 6], size: [to.r * 0.06, to.r * 0.17], gravity: to.r * 6 });
  },
};

/** A black hole with its ring of light. */
function hole(scene, x, y, r, tone, ms, out) {
  scene(ms, (c, k) => {
    const s = r * (k < 0.75 ? out(k * 3) : 1 - ((k - 0.75) / 0.25) ** 2), disc = (rx, ry, color, w) => { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.ellipse(0, 0, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, TAU); c.stroke(); };
    c.translate(x, y);
    c.save(); c.rotate(-0.35); disc(s * 1.25, s * 0.42, INK, s * 0.26); disc(s * 1.25, s * 0.42, tone.main, s * 0.17); disc(s * 1.25, s * 0.42, '#fff', s * 0.05); c.restore();
    c.beginPath(); c.arc(0, 0, Math.max(0.1, s * 0.72), 0, TAU); c.fillStyle = '#0a0618'; c.fill(); c.lineWidth = s * 0.1; c.strokeStyle = tone.light; c.stroke();
    c.save(); c.rotate(-0.35); c.beginPath(); c.rect(-s * 2, 0, s * 4, s); c.clip(); disc(s * 1.25, s * 0.42, INK, s * 0.26); disc(s * 1.25, s * 0.42, tone.main, s * 0.17); disc(s * 1.25, s * 0.42, '#fff', s * 0.05); c.restore();
    c.rotate(k * 9); c.strokeStyle = tone.glow; c.lineWidth = s * 0.05; c.lineCap = 'round';
    for (let i = 0; i < 3; i++) { c.rotate(TAU / 3); c.beginPath(); c.arc(0, 0, s * (0.35 + i * 0.1), 0, 1.6); c.stroke(); }
  });
}

export const toneOf = (gem) => TONES[gem] ?? TONES.F;
