// What every arena does with the board, as pictures: a jet of water, a ball out of a cannon and so on. The rules have decided long before which gems
// it is about; this only shows how they go. All of them begin while the gems of the match are still falling (`omen`) and come true the moment those
// lie still (`strike`), so that nobody waits for them. For five gems or more everything is larger, or comes twice. Drawn like the monsters: dark contours, flat colours.
import { TONES } from './art.js';
import { H, W } from './board.js';

const TAU = Math.PI * 2;
const col = (i) => i % W, row = (i) => Math.floor(i / W);
/** The first and the last column or row of some cells. */
const span = (cells, of) => { const all = cells.map(of); return [Math.min(...all), Math.max(...all)]; };
/** Which columns or rows these cells are, that of the match first. For five gems or more there is a second one anywhere, and it comes so many ms later. */
const linesOf = (cells, of, place) => [...new Set(cells.map(of))].sort((a, b) => (b === of(place)) - (a === of(place)));
const SECOND = 140;
/** An outline through these points: straight, or closed and soft. */
const line = (points) => { const p = new Path2D(); points.forEach((q, i) => p[i ? 'lineTo' : 'moveTo'](...q)); return p; };
function soft(points) {
  const p = new Path2D(), mid = ([a, b], [c, d]) => [(a + c) / 2, (b + d) / 2];
  p.moveTo(...mid(points.at(-1), points[0]));
  points.forEach((q, i) => p.quadraticCurveTo(...q, ...mid(q, points[(i + 1) % points.length])));
  p.closePath();
  return p;
}
const disc = (r, x = 0, y = 0) => { const p = new Path2D(); p.arc(x, y, Math.max(0.1, r), 0, TAU); return p; };
/** The outline of a bang, with n points. */
function spiky(n, r) {
  const p = line(Array.from({ length: n * 2 }, (_, i) => { const a = (i / (n * 2)) * TAU, q = r * (i % 2 ? 0.62 : 1 + 0.14 * Math.sin(i * 5)); return [Math.cos(a) * q, Math.sin(a) * q]; }));
  p.closePath();
  return p;
}

/**
 * One for each arena, called with what it is about: { s, box, X, Y, at, place, cells, gem, large, dir, mons }: the size of a cell, the box of the
 * board, the middle of a column and of a row, the place of the match and its cell, the cells the arena takes or changes, and into which gem, whether
 * it were five or more, 1 for me and -1 for my partner, and where their monsters stand. Everything is in px on the stage.
 *
 * `omen(ms)`: it will come true after so many ms. `strike()`: it does. For gems that leave the board it tells how: `how(i)`, see burst() in tiles.js,
 * `late(x)`: when the gems above may fall, and `out(i)`: from where, and after how many ms, a gem flies to whoever gets it. For gems that become
 * others: `when(i, k)`. `sound(name, delay)` and `quake(px, delay)`: see play.js.
 */
export function createPowers({ fx, tiles, quake, sound }) {
  const { scene, burst, light, ring, throwIt, ink, glow, out, lerp } = fx;
  /** Something with several parts and one contour round all of them. */
  const lump = (g, parts, fill, width) => { for (const p of parts) ink(g, p, fill, width); for (const p of parts) g.fill(p); };

  return {
    /** Water shoots up through the column and takes the gems along. */
    springs({ s, box, X, place, cells, large }) {
      const w = s * 0.43, foot = box.y + box.h, over = s * (large ? 0.65 : 0.45), UP = 180, DOWN = 320, WATER = ['#ffffff', '#a8fff0', '#5fe3d3'], jets = linesOf(cells, col, place), lag = (x) => Math.max(0, jets.indexOf(x)) * SECOND;
      const rise = (k) => k ** 1.7, sink = (k) => k ** 1.6, foam = Array.from({ length: 5 }, (_, i) => [i / 2 - 1, 0.2 + 0.07 * ((i * 3) % 4) / 3]); // the gems that follow fall as the water sinks
      return {
        omen(ms) {
          for (const jet of jets) {
            const x = X(jet), delay = lag(jet);
            scene(ms + 60, (g, k) => {
              const top = foot - box.h * out(k * 1.3), beam = g.createLinearGradient(0, foot, 0, top - 1);
              beam.addColorStop(0, '#a8fff088'); beam.addColorStop(0.5, '#a8fff030'); beam.addColorStop(1, '#a8fff000');
              g.globalAlpha = Math.min(1, k * 2); g.fillStyle = beam; g.fillRect(x - s / 2, top, s, foot - top);
              glow(x, foot, s * (0.5 + 0.4 * k), '#5fe3d3', 0.75 * k);
              const h = s * 0.42 * k * (1 + 0.12 * Math.sin(k * 30));
              g.globalAlpha = 1; ink(g, soft([[x - w * 1.1, foot + 4], [x - w * 0.7, foot - h * 0.5], [x, foot - h * 1.5], [x + w * 0.7, foot - h * 0.5], [x + w * 1.1, foot + 4]]), '#8ff0e2', 3);
            }, delay);
            burst(x, foot, { n: 10, colors: WATER, speed: [s * 0.8, s * 3.4], angle: [-2.1, -1], spread: s * 0.4, size: [s * 0.05, s * 0.11], hollow: true, life: [260, ms], gravity: s * 3, delay: delay + 60 });
          }
        },
        strike() {
          for (const jet of jets) {
            const x = X(jet), delay = lag(jet);
            sound('splash', delay);
            if (large) quake(4, delay + UP * 0.7);
            scene(UP + DOWN, (g, k, t) => {
              const up = t < UP, q = up ? rise(t / UP) : sink((t - UP) / DOWN), head = up ? lerp(foot, box.y - over, q) : lerp(box.y - over, foot, q), h = foot - head, open = Math.min(1, Math.max(0, (box.y + s * 0.5 - head) / (s * 0.8))), thick = Math.max(2.5, s * 0.05);
              if (h < 2) return;
              const less = up ? 1 : 1 - q ** 2, wide = (y) => w * (0.55 + 0.29 * less + 0.05 * Math.sin(y * 0.05 + t * 0.045)), // it gets narrower on its way down, and the foam less
               side = (z) => [0, 0.25, 0.5, 0.75, 1].map((v) => { const y = foot - h * v * 0.96; return [x + z * wide(y) * (v ? 1 + (v > 0.7 ? 0.25 * open : 0) : 1.12), y]; });
              const body = soft([...side(-1), ...side(1).reverse()]);
              ink(g, body, '#35bdb1', thick);
              lump(g, foam.map(([z, r], i) => disc(s * r * (1 + 0.35 * open) * less, x + z * w * (0.86 + 0.5 * open), head + s * (0.1 * Math.sin(t * 0.05 + i * 2) + 0.16 * z * z * open))), '#e9fffb', thick);
              g.save(); g.clip(body); // light in the middle, and white streaks that shoot up
              g.fillStyle = '#9df6e9'; g.fillRect(x - w * 0.62, head, w * 1.24, h);
              g.strokeStyle = '#fff'; g.lineCap = 'round'; g.setLineDash([s * 0.7, s * 0.5]); g.lineDashOffset = t * s * 0.022;
              for (const [z, m] of [[-0.36, 0.13], [0.06, 0.2], [0.42, 0.1]]) { g.lineWidth = w * m; g.stroke(line([[x + w * z, foot + s], [x + w * z, head]])); }
              g.restore();
            }, delay);
            burst(x, box.y - over * 0.4, { n: large ? 22 : 18, colors: WATER, shape: ['drop', 'dot'], speed: [s * 3, s * (large ? 11 : 9)], angle: [-2.75, -0.4], size: [s * 0.06, s * 0.15], spread: w, gravity: s * 30, drag: 0.5, life: [400, 760], delay: delay + UP * 0.85 });
            burst(x, foot, { n: 9, colors: WATER, speed: [s * 2, s * 6], angle: [-3, -0.14], size: [s * 0.06, s * 0.15], spread: w, gravity: s * 14, life: [260, 460], delay });
            light(x, box.y, s * 1.5, '#8df3e6', 380, delay + UP * 0.8, 0.6);
            tiles.nudge(Array.from({ length: H }, (_, y) => [[jet - 1, -0.1], [jet + 1, 0.1]].filter(([c]) => c >= 0 && c < W && !jets.includes(c)).map(([c, dx]) => [y * W + c, dx, 0, delay + (H - 1 - y) * 22])).flat());
          }
          return {
            how: (i) => ({ delay: lag(col(i)), ms: UP, way: [0, 0.2, 0.4, 0.6, 0.8, 1].map((k) => ({ y: -(H + 0.9) * rise(k), turn: (row(i) % 2 ? 1 : -1) * 22 * k, size: 1 + 0.08 * Math.min(1, k * 4), offset: k })) }),
            late: (x) => lag(x) + UP * 0.9, out: (i) => ({ x: X(col(i)) + ((row(i) % 3) - 1) * s * 0.5, y: box.y - over * 0.6, late: lag(col(i)) + UP + row(i) * 8 }),
          };
        },
      };
    },

    /** The ground glows, and it goes off. From five gems on a glowing rock flies out of it and does the same somewhere else. */
    lava({ s, X, Y, place, cells, large }) {
      const mid = (x, most) => Math.max(1, Math.min(most - 2, x)), first = [mid(col(place), W), mid(row(place), H)], near = ([x, y], i) => Math.abs(col(i) - x) <= 1 && Math.abs(row(i) - y) <= 1;
      const rest = cells.filter((i) => !near(first, i)), [l, r] = span(rest, col), [t, b] = span(rest, row), second = large && rest.length ? [(l + r) / 2, (t + b) / 2] : null, FLY = 230;
      const HOT = ['#ff6d2b', '#ffd766', '#fffbe0'], spot = ([x, y]) => ({ x: X(x), y: Y(y) });
      const bang = ({ x, y }, delay) => {
        sound('thump', delay);
        quake(large ? 6 : 4, delay);
        light(x, y, s * 2.9, '#ff8a4a', 380, delay, 0.8);
        ring(x, y, s * 0.8, s * 2.6, '#ffe9b0', 320, s * 0.18, delay);
        scene(330, (g, k) => { g.globalAlpha = k > 0.4 ? 1 - (k - 0.4) / 0.6 : 1; g.translate(x, y); g.rotate(k * 0.25); const p = spiky(11, s * 1.62 * out(k * 3.6)); ink(g, p, HOT[0], Math.max(3, s * 0.06)); for (const i of [1, 2]) { g.scale(0.66, 0.66); g.fillStyle = HOT[i]; g.fill(p); } }, delay);
        for (const [n, shape, colors] of [[8, 'rock', ['#5a2529', '#7b3230', '#94453a']], [9, 'flame', HOT]]) burst(x, y, { n, shape, colors, speed: [s * 5, s * 13], size: [s * 0.1, s * 0.2], spread: s * 1.3, gravity: s * 15, life: [340, 640], drag: 1.4, delay: delay + 30 });
      };
      return {
        omen(ms) {
          const { x, y } = spot(first);
          scene(ms, (_, k) => glow(x, y, s * (0.5 + 1.5 * k), '#ff7a2e', 0.25 + 0.6 * k));
          for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + 0.3, d = s * (1.7 + (i % 3) * 0.3); throwIt({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d }, { x, y }, ms * 0.6, fx.piece('flame', s * 0.1, HOT[i % 2], 0, a - Math.PI / 2), { delay: ms * 0.36 * ((i % 4) / 3), lift: 0 }); }
        },
        strike() {
          const from = spot(first), to = second && spot(second);
          bang(from, 0);
          if (to) {
            const way = Math.atan2(to.y - from.y, to.x - from.x), tail = new Path2D('M1.3 0C1.2 1.3-.8 1.2-4.4 0C-.8-1.2 1.2-1.3 1.3 0Z'), rock = line([[-1, 0.15], [-0.66, -0.86], [0.34, -1], [1, -0.3], [0.8, 0.72], [-0.3, 1], [-1, 0.15]]), top = line([[-0.66, -0.86], [0.34, -1], [0, -0.25], [-0.7, 0.1]]), cracks = new Path2D('M-.9 .1L-.1-.2L.3 .35L.1 .9M-.1-.2L.2-.85M.3 .35L.85 .1');
            throwIt(from, to, FLY, (g, k) => {
              g.scale(s * 0.46, s * 0.46); glow(0, 0, 2.8, '#ff7a2e', 0.9);
              g.save(); g.rotate(way); ink(g, tail, HOT[0], 0.16); for (const i of [1, 2]) { g.scale(0.76, 0.66); g.fillStyle = HOT[i]; g.fill(tail); } g.restore();
              g.rotate(k * 5); ink(g, rock, '#8f3325', 0.16); g.fillStyle = '#c4552f'; g.fill(top); for (const [i, w] of [[1, 0.26], [2, 0.12]]) { g.strokeStyle = HOT[i]; g.lineWidth = w; g.stroke(cracks); }
            }, { lift: 0.35, trail: (x, y) => burst(x, y, { n: 2, colors: HOT, shape: 'flame', speed: [s * 0.2, s * 1.4], size: [s * 0.08, s * 0.16], life: [160, 300], line: false }) });
            bang(to, FLY);
          }
          const own = (i) => (near(first, i) ? [first, 0] : [second ?? first, second ? FLY : 0]), away = (i) => { const [[x, y]] = own(i); return [col(i) - x, row(i) - y]; };
          tiles.nudge([[first, 0], ...(second ? [[second, FLY]] : [])].flatMap(([[x, y], delay]) => Array.from({ length: W * H }, (_, i) => i).filter((i) => Math.max(Math.abs(col(i) - x), Math.abs(row(i) - y)) === 2).map((i) => [i, 0.07 * (col(i) - x), 0.07 * (row(i) - y), delay + 30])));
          return {
            how(i) { const [x, y] = away(i), [, delay] = own(i); return { delay: delay + 18 * Math.hypot(x, y), ms: 220, way: [{}, { x: 0.3 * x, y: 0.3 * y, size: 1.22, turn: 20 * x, offset: 0.35 }, { x: 0.95 * x, y: 0.95 * y - 0.15, size: 0.3, turn: 100 * (x || 1), opacity: 0 }] }; },
            late: (x) => (second && rest.some((i) => col(i) === x) ? FLY : 0) + 130,
            out: (i) => ({ x: X(col(i)) + away(i)[0] * s * 0.6, y: Y(row(i)) + away(i)[1] * s * 0.6, late: own(i)[1] + 90 }),
          };
        },
      };
    },

    /** A cannon looks over the frame, and its ball knocks the whole row off the board. For two rows there are two of them. */
    castle({ s, box, X, Y, place, cells, large, dir }) {
      const r = s * 0.42, near = dir > 0 ? box.x : box.x + box.w, far = near + dir * box.w, ROLL = 270, IRON = ['#33406b', '#5a6da3', '#dfe9ff'], SMOKE = ['#dfe6f5', '#b9c6e6', '#8f9fc8'], thick = Math.max(3, s * 0.06);
      const from = near - dir * r * 0.4, to = far - dir * r * 0.55, shots = linesOf(cells, row, place), lag = (y) => shots.indexOf(y) * SECOND, over = (x) => (Math.max(0, Math.abs(X(x) - from) - r * 0.7) / Math.abs(to - from)) * ROLL, when = (i) => lag(row(i)) + over(col(i));
      const barrel = new Path2D(), lip = new Path2D();
      barrel.moveTo(r * 0.4, -r * 0.68); barrel.lineTo(-r * 0.9, -r * 0.84); barrel.arc(-r * 0.9, 0, r * 0.84, -TAU / 4, TAU / 4, true); barrel.lineTo(r * 0.4, r * 0.68); barrel.closePath();
      (lip.roundRect ?? lip.rect).call(lip, r * 0.22, -r * 0.95, r * 0.46, r * 1.9, r * 0.2); // Safari has the first one since 16
      const cannon = (g, y, k, back) => { // k: how far it looks out
        g.globalAlpha *= Math.min(1, k * 4); g.translate(near - dir * (r * 1.7 * (1 - k) + r * 0.35 + back), y); g.scale(dir, 1);
        ink(g, disc(r * 0.24, -r * 1.82, 0), IRON[1], thick); ink(g, barrel, IRON[0], thick);
        g.save(); g.clip(barrel); g.fillStyle = IRON[1]; g.fillRect(-r * 2, -r * 0.54, r * 2.4, r * 0.34); g.fillStyle = '#ffce73'; g.fillRect(-r * 0.86, -r, r * 0.2, 2 * r); g.restore();
        ink(g, lip, IRON[1], thick);
        ink(g, disc(r * 0.6, -r * 0.78, r * 0.72), '#9a6a43', thick); g.strokeStyle = '#5a3a28'; g.lineWidth = r * 0.12; for (const a of [0.4, 1.45, 2.5]) g.stroke(line([1, -1].map((z) => [-r * 0.78 + Math.cos(a) * z * r * 0.56, r * 0.72 + Math.sin(a) * z * r * 0.56]))); // a wheel
      };
      const flash = (x, y, size, delay) => scene(170, (g, k) => { g.globalAlpha = 1 - k ** 2; g.translate(x, y); g.scale(1 + k * 0.4, 1 + k * 0.4); const p = spiky(9, size); ink(g, p, '#ffb13d', thick); g.scale(0.55, 0.55); g.fillStyle = '#fffbe0'; g.fill(p); }, delay);
      return {
        omen(ms) {
          for (const shot of shots) {
            const y = Y(shot), delay = lag(shot);
            scene(ms, (g, k) => cannon(g, y, out(k * 2.2), 0), delay);
            burst(near + dir * r * 0.5, y, { n: 5, colors: ['#ffb13d', '#fffbe0'], shape: 'star', speed: [s * 0.5, s * 2.4], size: [s * 0.05, s * 0.1], life: [160, 260], delay: delay + ms * 0.55 });
          }
        },
        strike() {
          for (const shot of shots) {
            const y = Y(shot), delay = lag(shot);
            sound('thump', delay); sound('crunch', delay + ROLL);
            if (large) quake(4, delay);
            scene(260, (g, k) => { g.globalAlpha = Math.min(1, 3 * (1 - k)); cannon(g, y, 1 - 0.9 * k ** 2, r * 0.8 * Math.sin(Math.min(1, k * 2.4) * Math.PI)); }, delay);
            flash(near + dir * r * 0.6, y, r * 1.3, delay);
            burst(near + dir * r * 0.4, y, { n: 8, colors: SMOKE, speed: [s, s * 5], angle: dir > 0 ? [-0.9, 0.9] : [Math.PI - 0.9, Math.PI + 0.9], size: [s * 0.12, s * 0.28], grow: 1.5, line: false, alpha: 0.5, drag: 4, life: [260, 460], delay });
            throwIt({ x: from, y }, { x: to, y }, ROLL, (g, k) => {
              g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineWidth = Math.max(2, s * 0.05); g.globalAlpha = 0.6;
              for (const [z, long] of [[-0.62, 1.7], [-0.1, 2.6], [0.5, 2.1]]) g.stroke(line([[-dir * r * 1.05, z * r], [-dir * (r * 1.05 + s * long * Math.min(1, k * 4)), z * r]])); // so fast that the air shows it
              g.globalAlpha = 1; ink(g, disc(r), IRON[0], thick); g.save(); g.clip(disc(r)); g.fillStyle = IRON[1]; g.fill(disc(r * 0.86, -r * 0.22, -r * 0.26)); g.restore();
              g.rotate(-0.7); g.fillStyle = IRON[2]; g.beginPath(); g.ellipse(0, -r * 0.55, r * 0.26, r * 0.17, 0, 0, TAU); g.fill();
            }, { delay, lift: 0, trail: (x) => burst(x - dir * r * 0.8, y, { n: 1, colors: SMOKE, speed: [0, s * 0.8], size: [s * 0.1, s * 0.2], spread: r * 0.7, grow: 1.6, line: false, alpha: 0.35, life: [200, 380] }) });
            flash(to, y, r * 1.15, delay + ROLL);
            burst(to, y, { n: large ? 14 : 11, colors: [...IRON, '#8a93ad'], shape: ['rock', 'dot'], speed: [s * 2, s * 8], angle: dir > 0 ? [Math.PI - 1.2, Math.PI + 1.2] : [-1.2, 1.2], size: [s * 0.07, s * 0.17], spread: r * 0.8, gravity: s * 18, life: [260, 520], delay: delay + ROLL - 10 });
            tiles.bump(dir * s * (large ? 0.09 : 0.07), delay + ROLL);
          }
          tiles.nudge(cells.flatMap((i) => [[i - W, dir * 0.05, -0.1], [i + W, dir * 0.05, 0.1]].filter(([j]) => j >= 0 && j < W * H && !cells.includes(j)).map((n) => [...n, when(i)])));
          return {
            how(i) { const up = col(i) % 2 ? -1 : 1; return { delay: when(i), ms: 300, way: [{}, { x: dir * 0.75, y: 0.4 * up, turn: dir * 130, size: 1.12, offset: 0.35 }, { x: dir * 1.7, y: 0.95 * up + 0.2, turn: dir * 330, size: 0.5, opacity: 0 }] }; },
            late: (x) => lag(shots.at(-1)) + over(x) + 70, out: (i) => ({ x: X(col(i)) + dir * s * 0.8, y: Y(row(i)), late: when(i) + 80 }),
          };
        },
      };
    },

    /** Light runs from the match into both monsters. Nothing on the board has to lie still for that, so it does not wait: they have it after `run` ms. */
    crystals({ s, at, mons, large }) {
      const RUN = 230, LIGHT = ['#ffffff', '#f3ccff', '#c78af2'], shard = (q, z) => { const p = line([[0, 0], [z * q * 0.2, -q * 0.24], [0, -q]]); p.closePath(); return p; };
      return {
        run: RUN,
        omen() {
          sound('ice');
          scene(400, (g, k) => { // a crystal with four points
            const q = s * (large ? 1.45 : 1.05) * (k < 0.25 ? out(k / 0.25) : 1 - ((k - 0.25) / 0.75) ** 2.4), sides = [-1, 1].map((z) => shard(q, z));
            g.translate(at.x, at.y); glow(0, 0, q * 1.6, LIGHT[2], 0.9); g.rotate(k * 1.1);
            for (let i = 0; i < 4; i++) { g.rotate(TAU / 4); for (const p of sides) ink(g, p, '#fff', 3); }
            for (let i = 0; i < 4; i++) { g.rotate(TAU / 4); sides.forEach((p, z) => { g.fillStyle = z ? '#d9a8ff' : '#ffffff'; g.fill(p); }); }
          });
          mons.forEach((to, m) => {
            for (let pulse = 0; pulse < (large ? 2 : 1); pulse++) {
              const far = Math.hypot(to.x - at.x, to.y - at.y) || 1, nx = -(to.y - at.y) / far, ny = (to.x - at.x) / far, bend = far * (pulse ? 0.34 : 0.2) * (m ? 1 : -1), on = (k) => { const c = Math.sin(k * Math.PI) * bend; return [lerp(at.x, to.x, k) + nx * c, lerp(at.y, to.y, k) + ny * c]; };
              const delay = 20 + pulse * 110, thick = s * (large ? 0.2 : 0.15);
              scene(RUN + 90, (g, _, t) => {
                const head = Math.min(1, t / RUN), tail = Math.max(0, (t - RUN * 0.5) / (RUN * 0.5 + 90)), ray = line(Array.from({ length: 13 }, (__, i) => on(lerp(tail, head, i / 12))));
                g.lineCap = g.lineJoin = 'round';
                for (const [color, w] of [['#2c1862', thick + 7], [LIGHT[2], thick + 1], [LIGHT[1], thick * 0.62], ['#fff', thick * 0.28]]) { g.strokeStyle = color; g.lineWidth = w; g.stroke(ray); }
                glow(...on(head), s * (large ? 0.85 : 0.55), LIGHT[2], 1 - tail);
              }, delay);
              burst(to.x, to.y, { n: large ? 12 : 9, colors: LIGHT, shape: ['shard', 'star'], speed: [to.r, to.r * 3.4], size: [to.r * 0.05, to.r * 0.13], life: [320, 640], delay: delay + RUN });
              if (!pulse) light(to.x, to.y, to.r * (large ? 1.9 : 1.5), LIGHT[2], 340, RUN, 0.55);
              ring(to.x, to.y, to.r * 0.4, to.r * (large ? 1.35 : 1.1), LIGHT[1], 360, 7, delay + RUN);
            }
          });
        },
      };
    },

    /** A veil of light passes over the board, and where it was a gem shines in all colours. For two of them there are two, one from either side. */
    aurora({ s, box, X, Y, cells, dir, large }) {
      const SWEEP = 340, wide = s * (large ? 3 : 2.4), veil = strips(), LIGHT = [['#7dffd0', '#8fe9ff'], ['#e7b0ff', '#8fe9ff']], passes = Math.max(1, Math.min(2, cells.length));
      const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) ** 2), way = (n) => dir * (n % 2 ? -1 : 1), edge = (n, k) => (way(n) > 0 ? box.x - wide * 0.35 : box.x + box.w + wide * 0.35) + way(n) * (box.w + wide * 0.7) * ease(k);
      const when = (i, n) => { for (let k = 0; k < 1; k += 0.04) if ((edge(n, k) - X(col(i))) * way(n) >= 0) return k * SWEEP; return SWEEP; };
      return {
        omen(ms) {
          for (let n = 0; n < passes; n++) scene(ms + SWEEP + 160, (g, _, t) => {
            const x = edge(n, Math.min(1, Math.max(0, (t - ms) / SWEEP))), on = Math.min(1, t / (ms * 0.8)) * Math.max(0, 1 - Math.max(0, t - ms - SWEEP * 0.8) / 230), N = 16, w = wide / N;
            g.globalCompositeOperation = 'lighter';
            for (let i = 0; i < N; i++) {
              const u = (i + 0.5) / N, fold = 0.5 + 0.5 * Math.sin(i * 1.15 + t * 0.012), sway = Math.sin(i * 0.55 + t * 0.009) * s * 0.2;
              g.globalAlpha = Math.min(1, on * Math.sin(u * Math.PI) * (0.45 + 0.75 * fold));
              g.drawImage(veil[n], 0, 0, 8, 128, x + (u - 0.5) * wide - w / 2, box.y - s * 0.3 + sway, w + 1, box.h + s * 0.5);
            }
          });
        },
        strike() {
          sound('cosmos');
          cells.forEach((i, k) => {
            const x = X(col(i)), y = Y(row(i)), delay = when(i, k);
            light(x, y, s * 1.6, '#ffffff', 300, delay + 40, 0.8);
            ring(x, y, s * 0.45, s * 1.3, LIGHT[k % 2][0], 420, s * 0.09, delay + 70);
            burst(x, y, { n: 12, colors: ['#ffffff', '#ff9d8a', '#ffd36a', '#a6f08e', '#8bd4ff', '#e2c4ff'], shape: 'star', speed: [s * 2.4, s * 6], size: [s * 0.07, s * 0.16], spread: s * 0.5, life: [340, 640], delay: delay + 70 });
          });
          for (let n = 0; n < passes; n++) for (let j = 0; j < 9; j++) burst(edge(n, (j + 0.5) / 9), box.y + box.h * ((j * 0.37) % 1), { n: 1, colors: [...LIGHT[n], '#ffffff'], shape: 'star', speed: [0, s * 0.8], size: [s * 0.05, s * 0.12], gravity: s * 2, life: [320, 600], delay: ((j + 0.5) / 9) * SWEEP });
          return { when };
        },
      };
    },

    /** Spores float from the match to other gems, which turn over and are of the same kind. */
    swamp({ s, at, cells, X, Y, gem, large }) {
      const GAP = large ? 34 : 46, PALE = ['#f4ffcf', '#d2f08c', '#a4c46a'], tone = TONES[gem] ?? TONES.L, when = (i, k) => 20 + k * GAP;
      return {
        omen(ms) {
          sound('leaves');
          burst(at.x, at.y, { n: large ? 20 : 11, colors: PALE, speed: [s * 0.6, s * (large ? 5 : 3.4)], size: [s * 0.1, s * 0.24], grow: 1.5, line: false, alpha: 0.7, drag: 4, life: [300, 560] });
          ring(at.x, at.y, s * 0.3, s * (large ? 1.9 : 1.3), PALE[1], 380, s * 0.1);
          cells.forEach((i, k) => throwIt(at, { x: X(col(i)), y: Y(row(i)) }, ms - 20, (g, q) => { // a ball of down with a seed of the new kind in it
            const r = s * 0.3 * Math.min(1, q * 5), stalks = new Path2D(), tips = new Path2D();
            for (let j = 0; j < 9; j++) { const x = Math.cos((j / 9) * TAU) * r, y = Math.sin((j / 9) * TAU) * r; stalks.addPath(line([[x * 0.4, y * 0.4], [x, y]])); tips.addPath(disc(Math.max(1.5, r * 0.16), x, y)); }
            g.translate(Math.sin(q * 11 + k * 2) * s * 0.12 * (1 - q), -Math.cos(q * 9 + k) * s * 0.08 * (1 - q)); glow(0, 0, r * 2.1, PALE[1], 0.75); g.rotate(q * 2.4 + k);
            ink(g, stalks, '#26361d', 2.5); g.strokeStyle = g.fillStyle = PALE[0]; g.lineWidth = 2; g.stroke(stalks); g.fill(tips);
            ink(g, disc(r * 0.42), tone.main, 2);
          }, { delay: 20 + k * GAP, lift: 0.2 }));
        },
        strike() {
          cells.forEach((i, k) => {
            const x = X(col(i)), y = Y(row(i)), delay = when(i, k);
            burst(x, y, { n: 9, colors: [tone.main, tone.light, PALE[0]], speed: [s * 1.6, s * 4.6], size: [s * 0.05, s * 0.12], spread: s * 0.4, life: [240, 460], delay: delay + 60 });
            ring(x, y, s * 0.3, s * 0.85, tone.light, 300, s * 0.06, delay + 60);
          });
          return { when };
        },
      };
    },
  };
}

let veils = null;
/** Two strips of northern light, green and violet, drawn once and then only stretched. */
const strips = () => veils ??= [['#35d98f', '#7dffd0', '#8fe9ff'], ['#7a4fd0', '#e7b0ff', '#8fe9ff']].map(([low, main, high]) => {
  const c = document.createElement('canvas'), g = c.getContext('2d'), fade = g.createLinearGradient(0, 0, 0, 128);
  c.width = 8; c.height = 128;
  for (const [k, color] of [[0, `${high}00`], [0.25, `${high}55`], [0.62, `${main}aa`], [0.9, `${main}ff`], [0.96, '#ffffff'], [1, `${low}00`]]) fade.addColorStop(k, color);
  g.fillStyle = fade; g.fillRect(0, 0, 8, 128);
  return c;
});
