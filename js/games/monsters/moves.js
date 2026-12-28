// What every move looks like, one function for each name the roster uses. Each resolves at the moment of its first impact.
import { INK, TONES } from './art.js';
import { H, W } from './board.js';
import { OF_GEM, SHAPES, TAU, any, one } from './shapes.js';

const sparks = (tone) => [tone.main, tone.light, '#fff8df'];
const TILT = [-0.5, 0.5, 0, 0.85, -0.85]; // how the jaws of several bites lie

/** A mushroom that wants to be a soldier. */
function recruit(c, r, side) {
  c.scale(r * side, r); c.lineJoin = 'round'; c.lineWidth = 0.36; c.strokeStyle = INK;
  const stalk = new Path2D(), cap = new Path2D('M-1.2.05C-1.25-.95-.6-1.4 0-1.4S1.25-.95 1.2.05C.75.28-.75.28-1.2.05Z');
  stalk.roundRect(-0.52, -0.05, 1.04, 1.05, 0.42);
  c.stroke(stalk); c.stroke(cap); c.fillStyle = '#fbe6c8'; c.fill(stalk); c.fillStyle = '#e2434e'; c.fill(cap);
  c.fillStyle = '#fff1c4'; for (const [x, y, d] of [[-0.55, -0.55, 0.22], [0.2, -0.95, 0.2], [0.65, -0.35, 0.17]]) { c.beginPath(); c.arc(x, y, d, 0, TAU); c.fill(); }
  c.fillStyle = INK; for (const x of [0.02, 0.34]) { c.beginPath(); c.ellipse(x, 0.45, 0.085, 0.15, 0, 0, TAU); c.fill(); }
}
/** Hot steel. */
export function blade(c, x, y, r, angle, tone, alpha = 1) {
  c.save(); c.translate(x, y); c.rotate(angle); c.scale(r, r); c.globalAlpha *= alpha; c.lineJoin = 'round'; c.lineWidth = 0.42; c.strokeStyle = INK; c.stroke(SHAPES.sword); c.fillStyle = tone.light; c.fill(SHAPES.sword);
  c.fillStyle = '#fffbe9'; c.fillRect(-0.09, -1.1, 0.18, 1.35); c.restore();
}
/** A paw of hot stone, seen from below. */
function paw(c, tone) {
  const pads = [[0, 0.34, 0.74, 0.6, 0], [-0.74, -0.24, 0.27, 0.36, -0.42], [-0.28, -0.72, 0.28, 0.38, -0.12], [0.28, -0.72, 0.28, 0.38, 0.12], [0.74, -0.24, 0.27, 0.36, 0.42]], each = (grow) => { for (const [x, y, w, h, a] of pads) { c.beginPath(); c.ellipse(x, y, w * grow, h * grow, a, 0, TAU); c.fill(); } };
  c.fillStyle = INK; each(1.24); c.fillStyle = tone.main; each(1); c.fillStyle = tone.light; each(0.6); c.fillStyle = '#fff6cf'; each(0.28);
}
/** Something from the sky with a tail, `ms` until it is there. */
function comet({ throwIt, burst, light }, at, r, far, ms, delay, tone, side) {
  const from = { x: at.x - side * far * 0.72, y: at.y - far }, tail = new Path2D(`M${r * 0.55} 0C${r * 0.4} ${r * 0.6}-${r * 0.6} ${r * 0.55}-${r * 3} 0C-${r * 0.6}-${r * 0.55} ${r * 0.4}-${r * 0.6} ${r * 0.55} 0Z`), a = Math.atan2(at.y - from.y, at.x - from.x);
  throwIt(from, at, ms, (c) => { c.rotate(a); c.lineWidth = 6; c.strokeStyle = INK; c.lineJoin = 'round'; c.stroke(tail); c.fillStyle = tone.main; c.fill(tail); c.scale(0.7, 0.55); c.fillStyle = '#fff'; c.fill(tail); }, { delay, lift: 0 });
  light(at.x, at.y, r * 2.4, tone.glow, 380, ms + delay - 10); burst(at.x, at.y, { n: 5, colors: sparks(tone), shape: 'star', speed: [r * 2, r * 7], size: [r * 0.1, r * 0.26], delay: ms + delay });
}

export const MOVES = {
  async orb({ throwIt, piece, burst, from, to, tone, gem, wait }) {
    throwIt(from, to, 340, piece(OF_GEM[gem], to.r * 0.24, tone.main, 9), { trail: (x, y) => burst(x, y, { n: 1, colors: sparks(tone), size: [4, 8], speed: [0, 30], life: [200, 380] }) });
    await wait(330);
  },
  async claws({ slash, burst, to, tone, gem, side, wait }) {
    for (let i = 0; i < 3; i++) slash(to.x + (i - 1) * to.r * 0.42, to.y + (i - 1) * to.r * 0.1, to.r * 0.95, side > 0 ? 1.95 : 1.2, tone, { delay: i * 45, width: 0.12 });
    await wait(150);
    burst(to.x, to.y, { n: 16, colors: sparks(tone), shape: OF_GEM[gem], speed: [to.r, to.r * 4], size: [to.r * 0.05, to.r * 0.11], gravity: gem === 'C' ? 0 : -to.r * 1.5 });
  },
  /** One stroke of a paw for every hit, from the left and from the right, with more stars the longer it goes on. */
  async scratch({ slash, burst, glow, scene, to, tone, tones, spots, beats, wait }) {
    const n = spots.length, lines = n > 5 ? 2 : 3, all = beats.at(-1) + 260;
    if (n > 3) scene(all, (_, k) => glow(to.x, to.y, to.r * (0.9 + Math.min(0.9, n * 0.07)) * Math.min(1, k * 3), tone.glow, 0.5 * (1 - k)));
    spots.forEach((at, i) => {
      const own = i % 2 ? tones[1] ?? tone : tone, turn = i % 2 ? 1.12 : 2.02;
      for (let j = 0; j < lines; j++) slash(at.x + (j - (lines - 1) / 2) * to.r * 0.3, at.y + (j - (lines - 1) / 2) * to.r * 0.08, to.r * (n > 1 ? 0.68 : 0.9), turn, own, { delay: beats[i] + j * 24, width: 0.115, ms: 260 });
      burst(at.x, at.y, { n: n > 8 ? 3 : 5, colors: sparks(own), shape: 'star', speed: [to.r, to.r * 3.6], size: [to.r * 0.05, to.r * 0.12], life: [260, 520], delay: beats[i] + 95 });
    });
    await wait(115);
  },
  async slash({ slash, burst, to, tone, side, wait }) {
    slash(to.x, to.y, to.r * 1.35, side > 0 ? -0.5 : Math.PI + 0.5, tone, { width: 0.17, bend: 0.38, ms: 340 });
    await wait(140);
    burst(to.x, to.y, { n: 9, colors: sparks(tone), shape: 'leaf', speed: [to.r, to.r * 3.5], size: [to.r * 0.05, to.r * 0.1], gravity: to.r * 2 });
  },
  /** A volley: the thorns stand ready round the one who throws them and fly one after the other. The last ones come out of the gems that help. */
  async thorns({ scene, burst, ring, lerp, out, from, to, tone, spots, beats, helpers, board, wait }) {
    const lead = 170, fly = 170, n = spots.length, own = n - helpers.length, size = Math.max(to.r * 0.22, board.w * 0.034);
    spots.forEach((at, i) => {
      const help = helpers[i - own], a = -Math.PI * (0.95 - 0.9 * (own > 1 ? i / (own - 1) : 0.5)), until = lead + beats[i];
      const home = help ? { x: help.reduce((sum, g) => sum + g.x, 0) / help.length, y: help.reduce((sum, g) => sum + g.y, 0) / help.length } : { x: from.x + Math.cos(a) * from.r * 1.12, y: from.y + from.r * 0.1 + Math.sin(a) * from.r * 1.02 };
      const turn = Math.atan2(at.y - home.y, at.x - home.x) + Math.PI / 2, begin = help ? Math.max(0, until - 150) : 0;
      scene(until + fly - begin, (c, _, t) => {
        const q = Math.max(0, (t + begin - until) / fly) ** 1.5, s = size * out(t / 120) * (q ? 1 : 1 + 0.07 * Math.sin(t / 26 + i));
        c.translate(lerp(home.x, at.x, q), lerp(home.y, at.y, q)); c.rotate(turn); c.scale(s, s * (q ? 1.25 : 1)); c.lineJoin = 'round'; c.lineWidth = 0.4; c.strokeStyle = INK; c.stroke(SHAPES.thorn); c.fillStyle = tone.main; c.fill(SHAPES.thorn);
        c.save(); c.translate(-0.08, 0.1); c.scale(0.42, 0.72); c.fillStyle = tone.light; c.fill(SHAPES.thorn); c.restore();
        if (q) { c.globalAlpha = 0.5; c.fillStyle = tone.light; c.beginPath(); c.moveTo(-0.34, 0.9); c.lineTo(0.34, 0.9); c.lineTo(0, 0.9 + 3.4 * Math.min(1, q * 3)); c.fill(); }
      }, begin);
      for (const g of help ?? []) ring(g.x, g.y, g.r * 0.4, g.r * 1.25, tone.light, 260, 5, begin);
      burst(home.x, home.y, { n: 2, colors: [tone.main, tone.light], shape: 'leaf', speed: [20, 130], size: [to.r * 0.05, to.r * 0.1], life: [260, 480], delay: until });
    });
    await wait(lead + fly - 8);
  },
  /** One bite, or as many as it hits. */
  async bite({ jaws, to, tone, tones, gem, burst, spots, beats, wait }) {
    const n = spots.length;
    spots.forEach((at, i) => jaws(at.x, at.y, to.r * (n > 1 ? 0.6 : 0.85), i % 2 ? tones[1] ?? tone : tone, { delay: beats[i], angle: n > 1 ? TILT[i % TILT.length] : 0, ms: n > 1 ? 340 : 420 }));
    await wait(n > 1 ? 136 : 170);
    burst(to.x, to.y, { n: 14, colors: sparks(tone), shape: OF_GEM[gem], speed: [to.r, to.r * 3.6], size: [to.r * 0.05, to.r * 0.12], gravity: to.r * 4 });
  },
  /** A mouth full of wood, the larger the harder it bites. */
  async bark({ jaws, burst, ring, to, tone, power, spots, beats, wait }) {
    const r = to.r * Math.min(1.3, 0.72 + power / 70);
    spots.forEach((at, i) => jaws(at.x, at.y, r, { ...tone, main: '#8a5f3d' }, { delay: beats[i], angle: i % 2 ? 0.3 : -0.08, ms: 460 }));
    await wait(184);
    ring(to.x, to.y, r * 0.3, r * 1.35, tone.light, 380, r * 0.12);
    burst(to.x, to.y, { n: 12 + Math.min(12, power * 0.4), colors: ['#8a5f3d', '#c89a62', '#5a3a28'], shape: ['shard', 'rock'], speed: [r, r * 4.6], size: [r * 0.06, r * 0.15], gravity: r * 7 });
    burst(to.x, to.y, { n: 9, colors: [tone.main, tone.light], shape: 'leaf', speed: [r, r * 3], size: [r * 0.07, r * 0.15], gravity: r * 2.4, life: [500, 950] });
  },
  async snap({ jaws, to, tone, tones, spots, beats, wait }) {
    spots.forEach((at, i) => jaws(at.x, at.y, to.r * 0.74, i % 2 ? tones[1] ?? tone : tone, { delay: beats[i], angle: TILT[i % TILT.length] }));
    await wait(170);
  },
  /** Recruits with red caps come running and bump into the enemy, one for every hit. */
  async drill({ scene, burst, ring, lerp, from, to, tone, side, spots, beats, wait }) {
    const lead = 300, r = to.r * 0.23;
    for (let i = 0; i < 2; i++) ring(from.x + side * from.r * 0.4, from.y - from.r * 0.35, from.r * 0.15, from.r * (0.75 + i * 0.3), i ? tone.light : '#fff3c9', 340, 6, i * 90); // the call
    spots.forEach((at, i) => {
      const home = { x: from.x - side * from.r * (0.2 + 0.35 * (i % 3)), y: from.y + from.r * (0.62 - 0.2 * (i % 2)) };
      scene(lead + 420, (c, _, t) => {
        const run = Math.min(1, t / lead), off = Math.max(0, (t - lead) / 420), hop = Math.abs(Math.sin(run * Math.PI * 3)) * r * 1.5 * (1 - run * 0.4);
        c.translate(lerp(home.x, at.x, run ** 1.15) - side * off * to.r * 1.3, lerp(home.y, at.y, run ** 1.15) - hop - Math.sin(off * Math.PI) * to.r * 0.9 + off * to.r * 0.6);
        c.globalAlpha = off > 0.6 ? (1 - off) / 0.4 : Math.min(1, t / 60);
        c.rotate(off ? -side * off * 7 : side * 0.12 * Math.sin(run * Math.PI * 6)); recruit(c, r, side);
      }, beats[i]);
      burst(at.x, at.y, { n: 4, colors: ['#ffffff', '#fff3c9', tone.light], shape: 'star', speed: [to.r, to.r * 3], size: [to.r * 0.05, to.r * 0.11], life: [200, 380], delay: lead + beats[i] - 10 });
    });
    await wait(lead - 6);
  },
  async peck({ throwIt, piece, burst, ring, from, to, tone, tones, spots, beats, wait }) {
    spots.forEach((at, i) => {
      const own = i % 2 ? tones[1]?.main ?? tone.main : tone.main;
      throwIt(from, at, 210, piece('petal', to.r * 0.19, own, 5), { delay: beats[i], lift: 0.1 + 0.06 * (i % 3) });
      ring(at.x, at.y, 4, to.r * 0.5, '#fffbe9', 240, 6, 205 + beats[i]);
      burst(at.x, at.y, { n: 5, colors: [tone.main, tones[1]?.main ?? tone.light], shape: 'petal', speed: [to.r, to.r * 3], size: [to.r * 0.06, to.r * 0.12], gravity: to.r * 2, drag: 4, delay: 205 + beats[i] });
    });
    await wait(206);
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
  /** The more there was going on in this turn, the larger the cloud. */
  async storm({ scene, ink, zigzag, ring, to, tones, tone, power, wait, out }) {
    const cloud = new Path2D('M-1.1.35C-1.6.3-1.5-.4-1-.4C-1-.95-.3-1.1 0-.72C.35-1.05 1-.85.98-.35C1.55-.3 1.55.35 1.1.35Z'), y = to.y - to.r * 1.25, strong = Math.min(1.8, 0.8 + power / 60);
    if (strong > 1.1) for (let i = 0; i < 2; i++) ring(to.x, y, to.r * 2.2 * strong, to.r * 0.5, i ? tones[1]?.light ?? tone.light : tone.light, 300, 7, i * 90);
    scene(1150, (c, k) => { c.globalAlpha = k > 0.8 ? (1 - k) * 5 : 1; c.translate(to.x, y - (1 - out(k * 4)) * 40); c.scale(to.r * 0.85 * strong, to.r * 0.62 * strong); ink(c, cloud, '#5a5f9e', 0.07); c.scale(0.92, 0.7); c.translate(0, -0.25); c.fillStyle = '#8d95d6'; c.fill(cloud); });
    for (let i = 0; i < 3; i++) zigzag(to.x + (i - 1) * to.r * 0.5, y, to.x + (i - 1) * to.r * 0.35, to.y + to.r * 0.5, i === 1 ? tones[1] ?? tone : tone, { delay: 260 + i * 340, width: 9 * strong, ms: 300, forks: strong > 1.3 ? 2 : 1 }); // no more than three flashes a second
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
  /** The fuse burns down, and then the bomb goes over, as large as its monster can carry. `heat`: how much burn it brings, and with that the bang gets larger. */
  async bomb({ throwIt, burst, boom, ink, ring, glow, scene, from, to, tone, tones, heat = 0, stage, wait }) {
    const strong = Math.min(1.8, 0.9 + heat / 12), spark = tones[1] ?? tone, lead = 230, r = Math.max(from.r * 0.4, to.r * 0.42), R = Math.max(to.r, Math.min(stage.w, stage.h) * 0.08) * strong, ball = new Path2D();
    ball.arc(0, 0, 1, 0, TAU);
    scene(lead + 60, (_, k) => glow(from.x, from.y, from.r * (0.6 + 0.8 * k), spark.glow, 0.4 + 0.5 * k));
    burst(from.x, from.y - from.r * 0.5, { n: 18, colors: ['#fff8df', spark.main, tone.light], shape: 'star', speed: [from.r, from.r * 3.6], size: [from.r * 0.05, from.r * 0.12], life: [200, 420] });
    await wait(lead);
    throwIt(from, to, 430, (c, k) => {
      c.rotate(k * 6.6 - 0.3); c.scale(r, r); c.lineCap = 'round'; c.lineWidth = 0.52; c.strokeStyle = tone.light; c.stroke(ball); ink(c, ball, '#41376e', 0.13);
      for (const [color, w] of [[INK, 0.34], ['#e8d3a0', 0.16]]) { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.moveTo(0, -1); c.quadraticCurveTo(0.3, -1.6, 0.8, -1.42); c.stroke(); }
      c.fillStyle = '#fff'; for (const x of [-0.34, 0.34]) { c.beginPath(); c.ellipse(x, 0.05, 0.22, 0.32, 0, 0, TAU); c.fill(); } c.fillStyle = INK; for (const x of [-0.26, 0.26]) { c.beginPath(); c.arc(x, 0.12, 0.12, 0, TAU); c.fill(); }
      c.strokeStyle = INK; c.lineWidth = 0.16; c.beginPath(); c.moveTo(-0.66, -0.42); c.lineTo(-0.14, -0.2); c.moveTo(0.66, -0.42); c.lineTo(0.14, -0.2); c.stroke();
      c.fillStyle = k % 0.12 < 0.06 ? '#fffbe9' : spark.main; c.translate(0.86, -1.44); c.scale(0.55, 0.55); c.fill(SHAPES.star);
    }, { lift: 0.35, trail: (x, y) => burst(x, y, { n: 3, colors: [spark.main, tone.main, '#fff8df'], shape: ['star', 'flame'], speed: [20, 130], size: [r * 0.12, r * 0.3], life: [220, 460] }) });
    await wait(424);
    boom({ x: to.x, y: to.y, r: R }, tone);
    ring(to.x, to.y, R * 0.5, R * 3.8, '#ffffff', 640, R * 0.28);
    for (let i = 0; i < (strong > 1.2 ? 4 : 2); i++) { const a = 0.7 + i * 1.9; boom({ x: to.x + Math.cos(a) * R * 1.45, y: to.y + Math.sin(a) * R * 1.15, r: R * 0.42 }, i % 2 ? tone : spark, 100 + i * 80); }
    burst(to.x, to.y, { n: Math.round(26 * strong), colors: [tone.main, tone.light, spark.main, '#fff3b0'], shape: ['flame', 'rock'], speed: [R * 2, R * 8], size: [R * 0.08, R * 0.2], gravity: R * 8, drag: 1.1, life: [600, 1150] });
  },
  /** Paws of hot stone come down from the left and from the right, one for every hit, and leave their print. */
  async slam({ scene, burst, ring, light, to, tone, spots, beats, wait }) {
    const fly = 180, stay = 420, r = to.r * (spots.length > 4 ? 0.42 : spots.length > 1 ? 0.52 : 0.66);
    spots.forEach((at, i) => {
      const dir = i % 2 ? 1 : -1;
      scene(fly + stay, (c, _, t) => {
        const q = Math.min(1, t / fly), left = Math.max(0, (t - fly) / stay), near = q ** 2.4, s = r * (left ? 1 + 0.2 * Math.max(0, 1 - left * 5) : 1.25 - 0.25 * near);
        c.globalAlpha = Math.min(1, t / 50) * (left > 0.3 ? 1 - (left - 0.3) / 0.7 : 1);
        c.translate(at.x + dir * to.r * 1.3 * (1 - near), at.y - to.r * 1.5 * (1 - near)); c.rotate(dir * (0.25 + 0.95 * (1 - near))); c.scale(s, s * (left ? 1 : 1.08)); paw(c, tone);
      }, beats[i]);
      light(at.x, at.y, to.r * 1.2, tone.glow, 300, beats[i] + fly - 10, 0.7);
      ring(at.x, at.y, r * 0.5, r * 2.1, '#fff3c9', 300, 7, beats[i] + fly);
      burst(at.x, at.y, { n: spots.length > 4 ? 5 : 9, colors: [tone.main, tone.light, '#5a3440'], shape: ['rock', 'drop'], speed: [to.r, to.r * 4.4], size: [to.r * 0.05, to.r * 0.13], gravity: to.r * 9, life: [300, 620], delay: beats[i] + fly });
    });
    await wait(fly - 6);
  },
  /** Teeth out of the water, one bite for every hit. */
  async nip({ jaws, burst, ring, to, tone, spots, beats, wait }) {
    spots.forEach((at, i) => {
      jaws(at.x, at.y, to.r * (spots.length > 1 ? 0.62 : 0.8), tone, { delay: beats[i], angle: i % 2 ? 0.42 : -0.16, ms: 400 });
      ring(at.x, at.y + to.r * 0.3, to.r * 0.2, to.r * 0.95, tone.light, 340, 7, beats[i] + 150);
      burst(at.x, at.y + to.r * 0.3, { n: 9, colors: [tone.main, tone.light, '#f2fdff'], shape: ['drop', 'dot'], speed: [to.r * 1.6, to.r * 4.6], angle: [-2.7, -0.45], size: [to.r * 0.05, to.r * 0.13], gravity: to.r * 10, drag: 0.7, life: [380, 760], delay: beats[i] + 150 });
    });
    await wait(168);
  },
  /** A wave runs over the rows that it eats. All water in its way leaps out of it and at the enemy and makes it higher, and there it becomes a mouth: the more water, the larger the bite. */
  async tide({ scene, surf, wave, jaws, burst, ring, light, bite, board, to, stage, lerp, out, wait }) {
    const { run, fly, hit, dir, deep, drops } = bite, tone = TONES.W, s = board.w / W, much = 1 - Math.exp(-drops.length / 6), strong = 0.85 + 0.9 * much, r = to.r * strong;
    const at = { x: Math.max(r, Math.min(stage.w - r, to.x)), y: Math.max(r, to.y) }, foot = to.y + to.r * 0.75, x = board.x + board.w / 2, half = board.w / 2 + s;
    const since = (t, ms) => drops.reduce((n, { late }) => n + Math.max(0, Math.min(1, (t - late - ms) / 110)), 0); // how much of the water has jumped, or has arrived
    wave(x - dir * half, x + dir * half, board.y + board.h, s * (0.45 + 0.7 * deep), tone, run, 0, (t) => 1 + 0.11 * since(t, 0));
    drops.forEach(({ late, ...gem }, i) => {
      const goal = { x: to.x + ((i * 0.38) % 1 - 0.5) * to.r * 0.9, y: foot - to.r * 0.5 }, far = Math.hypot(goal.x - gem.x, goal.y - gem.y), over = { x: lerp(gem.x, goal.x, 0.3) + (i % 2 ? 0.1 : -0.1) * far, y: Math.min(gem.y, goal.y) - Math.max(far * 0.12, gem.r * 4) }, small = Math.min(gem.r, to.r) * 0.42;
      if (drops.length < 5) ring(gem.x, gem.y, gem.r * 0.4, gem.r * 1.5, tone.light, 300, 6, late);
      scene(fly, (c, k) => {
        const q = k ** 1.25, u = 1 - q, px = u * u * gem.x + 2 * u * q * over.x + q * q * goal.x, py = u * u * gem.y + 2 * u * q * over.y + q * q * goal.y, dx = u * (over.x - gem.x) + q * (goal.x - over.x), dy = u * (over.y - gem.y) + q * (goal.y - over.y);
        c.translate(px, py); c.rotate((Math.atan2(dy, dx) - Math.PI / 2) * out(Math.min(1, k * 4)));
        const size = lerp(gem.r * 0.62, small, q) * (1 + 0.35 * Math.sin(Math.min(1, k * 3) * Math.PI));
        c.scale(size, size * (1 + 0.5 * q)); c.lineJoin = 'round'; c.lineWidth = 0.36; c.strokeStyle = INK; c.stroke(SHAPES.drop); c.fillStyle = tone.main; c.fill(SHAPES.drop);
        c.fillStyle = '#d9f3ff'; c.beginPath(); c.ellipse(-0.28, 0.32, 0.17, 0.36, 0.35, 0, TAU); c.fill();
      }, late);
    });
    scene(hit + 90, (c, _, t) => { // it piles up in front of the enemy, higher with every gem
      const n = since(t, fly - 60), k = t > hit - 40 ? Math.max(0, 1 - (t - hit + 40) / 130) : 1;
      if (!n) return;
      const h = to.r * (0.75 + 1.35 * (1 - Math.exp(-n / 5)));
      c.translate(to.x - dir * h * 0.1, foot); surf(c, dir * h, h * (0.95 + 0.07 * Math.sin(t / 34)) * k, tone);
    });
    await wait(hit - SNAP);
    jaws(at.x, at.y, r, tone, { ms: SNAP / 0.4 });
    await wait(SNAP);
    light(to.x, to.y, to.r * 1.7 * strong, tone.glow, 460);
    ring(to.x, to.y, to.r * 0.3, to.r * 1.5 * strong, '#f2fdff', 440, to.r * 0.16);
    burst(to.x, to.y, { n: Math.round(12 + 34 * much), colors: [tone.main, tone.light, '#f2fdff'], shape: ['drop', 'dot'], speed: [to.r * 1.5, to.r * (4 + 6 * much)], angle: [-3, -0.14], size: [to.r * 0.06, to.r * (0.13 + 0.08 * much)], gravity: to.r * 10, drag: 0.7, life: [500, 1050] });
  },
  /** A bite that hisses: fire and sparks by turns. */
  async fizz({ jaws, zigzag, burst, to, tone, tones, spots, beats, wait }) {
    spots.forEach((at, i) => {
      const own = i % 2 ? tones[1] ?? tone : tone, r = to.r * (spots.length > 1 ? 0.62 : 0.8);
      jaws(at.x, at.y, r, own, { delay: beats[i], angle: TILT[i % TILT.length], ms: 380 });
      for (let k = 0; k < 2; k++) { const a = i * 1.3 + k * 2.6; zigzag(at.x + Math.cos(a) * r * 0.3, at.y + Math.sin(a) * r * 0.3, at.x + Math.cos(a) * r * 1.5, at.y + Math.sin(a) * r * 1.3, tones[1] ?? tone, { ms: 240, delay: beats[i] + 140, width: 4, forks: 0, dark: true }); }
      burst(at.x, at.y, { n: 8, colors: ['#fff8df', tones[1]?.main ?? '#ffd23f', tone.main], shape: ['star', 'flame'], speed: [to.r, to.r * 4], size: [to.r * 0.05, to.r * 0.12], gravity: -to.r, life: [260, 560], delay: beats[i] + 145 });
    });
    await wait(160);
  },
  /** Sparks from all around gather in its tail, more of them the stronger its zaps are (`power`). What comes out of that is in play.js. */
  async zap({ scene, zigzag, ring, light, burst, piece, out, from, tail: at, power, wait }) {
    const { main, light: pale, glow } = TONES.E, much = Math.min(1, power / 12), r = from.r * (0.3 + 0.26 * much), n = 6 + Math.round(6 * much);
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU + 0.5, far = from.r * (i % 2 ? 1.75 : 1.3); zigzag(at.x + Math.cos(a) * far, at.y + Math.sin(a) * far, at.x, at.y, TONES.E, { ms: 210, delay: i * (170 / n), width: 3 + 4 * much, forks: 0, rough: 0.17, dark: true }); }
    scene(620, (c, k, t) => { c.globalAlpha = Math.min(1, (1 - k) * 6); c.translate(at.x, at.y); c.rotate(Math.sin(t / 22) * 0.12); piece('bolt', r * out(k * 2.2) * (1 + 0.1 * Math.sin(t / 15)), main)(c, 0); c.scale(0.5, 0.5); c.fillStyle = '#fffdf0'; c.fill(SHAPES.bolt); });
    light(at.x, at.y, r * 3.4, glow, 420, 230, 0.8);
    ring(at.x, at.y, r * 0.5, r * 2.7, pale, 360, 8, 250);
    burst(at.x, at.y, { n: 8 + Math.round(12 * much), colors: [main, pale, '#fffdf0'], shape: 'bolt', speed: [r * 4, r * 11], size: [r * 0.13, r * 0.3], life: [260, 540], delay: 260 });
    await wait(290);
  },
  /** The door of the furnace opens: everything forged so far goes in, and comes out as one blast of fire. `power`: how much burn it is. */
  async furnace({ scene, burst, glow, light, ring, from, to, tone, power, wait }) {
    const much = Math.min(1, power / 60), n = Math.round(2 + 10 * much), flames = Math.round(18 + 16 * much), feed = 340, blow = 430, strong = 0.8 + 1.1 * much, a = Math.atan2(to.y - from.y, to.x - from.x), far = Math.hypot(to.x - from.x, to.y - from.y);
    for (let i = 0; i < n; i++) { const turn = (i / n) * TAU; scene(feed, (c, k) => { const q = 1 - k ** 1.8; blade(c, from.x + Math.cos(turn + k * 4) * from.r * 1.25 * q, from.y + Math.sin(turn + k * 4) * from.r * 1.05 * q, from.r * 0.27 * (0.4 + 0.6 * q), turn + k * 7, tone); }, 0); }
    scene(feed + blow, (_, k, t) => glow(from.x, from.y + from.r * 0.2, from.r * (0.4 + Math.min(1, t / feed) * 1.1 * strong), tone.glow, Math.min(1, k * 3, (1 - k) * 4)));
    await wait(feed);
    for (let i = 0; i < flames; i++) {
      const spread = (Math.random() - 0.5) * (0.28 + 0.16 * much), ms = any(210, 330), size = to.r * any(0.16, 0.34) * strong, color = one([tone.main, tone.main, tone.light, '#fff3b0']);
      scene(ms, (c, k) => { const x = from.x + Math.cos(a + spread * k) * far * k * 1.04, y = from.y + Math.sin(a + spread * k) * far * k * 1.04; c.globalAlpha = k > 0.85 ? (1 - k) / 0.15 : 1; c.translate(x, y); c.rotate(a + Math.PI / 2); const s = size * (0.45 + k); c.scale(s, s * 1.3); c.lineWidth = 0.36; c.lineJoin = 'round'; c.strokeStyle = INK; c.stroke(SHAPES.flame); c.fillStyle = color; c.fill(SHAPES.flame); }, (i / flames) * (blow - 150));
    }
    await wait(270);
    light(to.x, to.y, to.r * 2 * strong, tone.glow, 560);
    ring(to.x, to.y, to.r * 0.3, to.r * 1.45 * strong, '#fff3c9', 460, to.r * 0.16);
    burst(to.x, to.y + to.r * 0.4, { n: Math.round(22 * strong), colors: [tone.main, tone.light, '#fff3b0'], shape: 'flame', speed: [to.r, to.r * 4 * strong], angle: [-2.7, -0.4], size: [to.r * 0.08, to.r * 0.2], gravity: -to.r * 2.4, life: [380, 820], turn: true });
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
  /** A large one for the enemy. What falls on the gems is in FIELDS. */
  async comet({ throwIt, burst, light, to, tone, side, wait }) {
    comet({ throwIt, burst, light }, to, to.r * 0.55, to.r * 4.2, 400, 0, tone, side);
    await wait(394);
  },
  /** Down into the fire that burns there already: `pile` is where it is. The more there is of it, the larger the wings. */
  async dive({ throwIt, burst, ring, light, piece, from, to, tone, tones, stage, power, pile, any, wait }) {
    const strong = Math.min(1.8, 0.8 + power / 55), n = Math.min(14, Math.round(4 + power / 6)), start = { x: from.x + (to.x - from.x) * 0.25, y: Math.max(-40, to.y - stage.h * 0.55) }, a = Math.atan2(to.y - start.y, to.x - start.x), bird = new Path2D('M1.2 0C.7-.25.3-.3 0-.28C-.3-.9-1-1.2-1.6-1.1C-1.2-.8-1-.5-.85-.18C-1.2-.15-1.5-.05-1.75.1C-1.4.2-1.1.22-.85.2C-1 .55-1.2.85-1.6 1.1C-1 1.2-.3.9 0 .3C.3.3.7.25 1.2 0Z');
    if (pile) for (let i = 0; i < n; i++) throwIt(pile, { x: to.x + Math.cos(i * 2.4) * to.r * 0.75, y: to.y + Math.sin(i * 2.4) * to.r * 0.6 }, 330, piece('flame', to.r * any(0.14, 0.26), i % 2 ? tone.main : tone.light), { delay: 40 + i * (140 / n), lift: 0.3 });
    throwIt(start, to, 430, (c) => { c.rotate(a); c.scale(to.r * 0.62 * strong, to.r * 0.62 * strong); c.lineJoin = 'round'; c.lineWidth = 0.16; c.strokeStyle = INK; c.stroke(bird); c.fillStyle = tone.main; c.fill(bird); c.scale(0.7, 0.62); c.fillStyle = tones[1]?.dark ?? tone.dark; c.fill(bird); }, { lift: 0, trail: (x, y) => burst(x, y, { n: 4, colors: [tone.main, tone.light, tones[1]?.main ?? tone.dark], shape: 'flame', speed: [10, 90], size: [to.r * 0.06, to.r * 0.16], life: [260, 520], gravity: -120 }) });
    await wait(420);
    light(to.x, to.y, to.r * 1.8 * strong, tone.glow, 480);
    ring(to.x, to.y, to.r * 0.3, to.r * 1.5 * strong, tone.light, 420, to.r * 0.14);
    burst(to.x, to.y, { n: Math.round(20 * strong), colors: sparks(tone), shape: 'flame', speed: [to.r, to.r * 4 * strong], size: [to.r * 0.07, to.r * 0.17 * strong], gravity: -to.r * 2 });
  },
  async ink({ throwIt, burst, blot, from, to, wait }) {
    const dark = '#2a1c57', shine = '#6a4bc4';
    throwIt(from, to, 330, (c, k) => { const r = to.r * 0.26, p = new Path2D(); p.ellipse(0, 0, r * (1 + 0.25 * Math.sin(k * 20)), r * (1 - 0.2 * Math.sin(k * 20)), 0, 0, TAU); c.lineWidth = 6; c.strokeStyle = '#8f7af0'; c.stroke(p); c.fillStyle = dark; c.fill(p); }, { lift: 0.2, trail: (x, y) => burst(x, y, { n: 1, colors: [dark, shine], speed: [0, 30], size: [4, 9], life: [250, 420] }) });
    await wait(325);
    blot({ x: to.x, y: to.y - to.r * 0.15 }, to.r * 0.75);
    burst(to.x, to.y, { n: 14, colors: [dark, shine], speed: [to.r, to.r * 3.5], size: [to.r * 0.05, to.r * 0.13], gravity: to.r * 6 });
  },
  async anchor({ throwIt, burst, ring, to, tone, wait }) {
    throwIt({ x: to.x, y: to.y - to.r * 4.2 }, { x: to.x, y: to.y + to.r * 0.1 }, 340, (c) => { c.scale(to.r * 0.95, to.r * 0.95); c.lineJoin = 'round'; c.lineWidth = 0.17; c.strokeStyle = INK; c.stroke(SHAPES.anchor); c.fillStyle = '#a9b4d8'; c.fill(SHAPES.anchor); c.beginPath(); c.strokeStyle = '#6d7aa8'; c.lineWidth = 0.09; c.moveTo(0, -1.2); c.lineTo(0, -5); c.stroke(); }, { lift: 0 });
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
  /**
   * One golden quill for each spike that is shot, `quills` in all. They come from where the spikes sit, `homes`, or grow out of nothing if they are only copied, stand round him like the hands
   * of a clock, turn once, and hit as one blow. Of very many a dozen is drawn, and everything else gets larger. Without any spike it is a small feather of his own.
   */
  async quills({ scene, burst, ring, light, glow, lerp, out, from, to, tone, stage, quills: shot, homes, wait }) {
    const { n, much, step, stand, go, hit } = quillsOf(shot), gold = '#ffd469', size = from.r * (shot ? 0.25 + 0.1 * much : 0.2), far = from.r * (shot ? 1.1 : 0.95), room = far + size * 1.5;
    const mid = { x: Math.max(room, Math.min(stage.w - room, from.x)), y: Math.max(room, Math.min(stage.h - room, from.y)) }, turned = (t) => Math.max(0, Math.min(1, (t - stand) / (go - stand))) ** 1.6 * TAU;
    if (shot) scene(hit, (c, _, t) => { // the face of the clock, with a mark for every hour
      const a = Math.min(1, t / 130, (hit - t) / 150);
      glow(mid.x, mid.y, far * (1.3 + 0.5 * much), tone.glow, a * (0.16 + 0.22 * much));
      c.globalAlpha = a; c.translate(mid.x, mid.y); c.lineCap = 'round';
      for (const [color, w] of [[INK, 0.1], [tone.light, 0.045]]) { c.strokeStyle = color; c.lineWidth = from.r * w; c.beginPath(); c.arc(0, 0, far - size * 0.95, 0, TAU); c.stroke(); }
      const whirl = t > stand && t < go ? Math.min(TAU / n, ((t - stand) / (go - stand)) * 1.3) * 0.86 : 0;
      c.rotate(turned(t)); c.strokeStyle = gold;
      if (whirl) for (let i = 0; i < n; i++) for (const [part, w, alpha] of [[1, 0.35, 0.3], [0.55, 0.6, 0.45]]) { c.globalAlpha = a * alpha; c.lineWidth = size * w; c.beginPath(); c.arc(0, 0, far + size * 0.75, (i / n) * TAU - Math.PI / 2 - whirl * part, (i / n) * TAU - Math.PI / 2); c.stroke(); } // what the points leave behind in the air
      c.globalAlpha = a;
      for (let i = 0; i < 12; i++) { c.rotate(TAU / 12); c.lineWidth = from.r * (much ? 0.05 : 0.035); c.beginPath(); c.moveTo(0, -far + size * 0.55); c.lineTo(0, -far - size * (0.1 + 1.6 * much * (i % 2 ? 1 : 0.7))); c.stroke(); } // the more there are, the further it shines
    });
    const quill = (c, i) => { c.lineJoin = 'round'; c.lineWidth = 0.4; c.strokeStyle = INK; c.stroke(SHAPES.hand); c.fillStyle = !shot ? tone.main : i % 2 ? '#ffe9a8' : gold; c.fill(SHAPES.hand); }, short = (one, other) => ((((other - one) % TAU) + TAU * 1.5) % TAU) - Math.PI, stuck = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, home = homes?.[i % homes.length], place = (t) => { const q = a + turned(t) - Math.PI / 2; return { x: mid.x + Math.cos(q) * far, y: mid.y + Math.sin(q) * far, turn: q + Math.PI / 2 }; };
      const last = place(go), wide = n > 1 ? 0.5 : 0, goal = { x: to.x + Math.cos(i * 2.4) * to.r * wide, y: to.y + Math.sin(i * 2.4) * to.r * wide * 0.85 }, aim = Math.atan2(goal.y - last.y, goal.x - last.x) + Math.PI / 2, begin = i * step;
      stuck.push({ ...goal, turn: aim + Math.cos(i * 2.4) * 0.35 });
      scene(hit - begin, (c, _, rest) => {
        const t = rest + begin, on = out(rest / 190), fly = Math.max(0, (t - go) / (hit - go)), q = fly ** 1.8, p = place(t);
        let { x, y, turn } = p, s = size;
        if (home && rest < 190) { x = lerp(home.x, p.x, on); y = lerp(home.y, p.y, on); const way = Math.atan2(p.y - home.y, p.x - home.x) + Math.PI / 2; turn = way + short(way, p.turn) * on ** 3; } else if (!home) s *= on;
        if (fly) { x = lerp(last.x, goal.x, q); y = lerp(last.y, goal.y, q); turn = last.turn + short(last.turn, aim) * Math.min(1, fly * 2.2); }
        c.translate(x, y); c.rotate(turn); c.scale(s, s * (fly ? 1.25 : 1)); c.globalAlpha = Math.min(1, rest / 40);
        if (shot && fly) { c.save(); c.globalAlpha *= 0.5; c.fillStyle = '#ffe9a8'; c.beginPath(); c.moveTo(-0.3, 0.9); c.lineTo(0.3, 0.9); c.lineTo(0, 0.9 + 5 * q); c.fill(); c.restore(); }
        quill(c, i);
      }, begin);
    }
    await wait(hit - 6);
    if (!shot) return;
    light(to.x, to.y, to.r * (1.3 + 0.9 * much), gold, 440, 0, 0.8);
    ring(to.x, to.y, to.r * 0.3, to.r * (1.2 + 0.9 * much), gold, 420, to.r * (0.08 + 0.08 * much));
    burst(to.x, to.y, { n: Math.round(6 + 26 * much), colors: [gold, '#ffe9a8', tone.light], shape: ['star', 'shard'], speed: [to.r * 1.5, to.r * (3.5 + 4 * much)], size: [to.r * 0.05, to.r * (0.1 + 0.07 * much)], gravity: to.r * 5, life: [320, 760] });
    const s = to.r * 0.3;
    scene(680, (c, k, t) => { c.globalAlpha = Math.min(1, (1 - k) * 3); stuck.forEach(({ x, y, turn }, i) => { c.save(); c.translate(x, y); c.rotate(turn + Math.sin(t / 17 + i) * 0.13 * Math.max(0, 1 - k * 2.2)); c.translate(0, s * 1.3); c.scale(s, s); quill(c, i); c.restore(); }); }); // they stay in it for a moment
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
  /** It holds up what it has too much of, light goes through it, and something else comes out. */
  async glint({ scene, light, burst, glow, ink, out, from, tone, into, wait }) {
    const at = { x: from.x, y: from.y - from.r * 0.95 }, r = from.r * 0.34, back = into ?? tone, body = new Path2D('M0-1.25L.95-.35L0 1.25L-.95-.35Z'), cut = new Path2D('M0-1.25L.3-.35L0 1.25L-.3-.35Z');
    scene(760, (c, k) => {
      const s = r * out(k * 5) * (k > 0.82 ? (1 - k) / 0.18 : 1);
      glow(at.x, at.y, r * 2.6 * Math.min(1, k * 4), k < 0.5 ? tone.glow : back.glow, 0.75 * (1 - k * 0.5));
      c.translate(at.x, at.y); c.scale(Math.max(0.18, Math.abs(Math.cos(k * 8))) * s, s); ink(c, body, k < 0.5 ? tone.main : back.main, 0.13); c.fillStyle = '#ffffff'; c.globalAlpha = 0.7; c.fill(cut);
    });
    await wait(400);
    light(at.x, at.y, r * 4, '#ffffff', 340, 0, 0.8);
    burst(at.x, at.y, { n: 12, colors: ['#ff8a8a', '#ffd36a', '#a6f08e', '#8bd4ff', '#c9a6ff'], shape: 'star', speed: [r * 3, r * 11], size: [r * 0.16, r * 0.34], life: [300, 620] });
    await wait(60);
  },
  /** White light goes into a prism over the board, and comes out in all colours. */
  async spectrum({ scene, glow, beam, light, ring, ink, out, from, to, tones, wait, board }) {
    const upright = Math.abs(from.y - to.y) > board.h * 0.6, lens = { x: board.x + board.w / 2, y: upright ? board.y + board.h * 0.5 : Math.min(from.y, to.y, board.y + board.h * 0.35) }, r = Math.max(to.r * 0.8, board.w * 0.11), a = Math.atan2(to.y - lens.y, to.x - lens.x), body = new Path2D('M0-1.15L1.05.7L-1.05.7Z'), edge = new Path2D('M0-1.15L.28.7L-1.05.7Z');
    beam(from, lens, r * 0.34, ['#ffffff'], { ms: 900, past: 1 });
    await wait(200);
    tones.forEach((t, i) => { const off = (i - (tones.length - 1) / 2) * to.r * 0.42; beam({ x: lens.x + Math.cos(a) * r * 0.3 - Math.sin(a) * off * 0.35, y: lens.y + Math.sin(a) * r * 0.3 + Math.cos(a) * off * 0.35 }, { x: to.x - Math.sin(a) * off, y: to.y + Math.cos(a) * off }, r * 0.3, [t.dark, t.main, t.light], { ms: 680, delay: i * 30, past: 1.12 }); });
    scene(760, (c, k) => { glow(lens.x, lens.y, r * (1.9 + 0.3 * Math.sin(k * 14)), '#ffffff', Math.min(1, k * 6, (1 - k) * 5) * 0.8); const s = r * out(k * 6) * (k > 0.85 ? (1 - k) / 0.15 : 1); c.translate(lens.x, lens.y); c.rotate(Math.sin(k * 9) * 0.06); c.scale(s, s); c.globalAlpha = 0.94; ink(c, body, '#dfe6ff', 0.09); c.fillStyle = '#ffffff'; c.fill(edge); });
    await wait(230);
    light(to.x, to.y, to.r * 2.2, '#ffffff', 600, 0, 0.8);
    ring(to.x, to.y, to.r * 0.3, to.r * 1.9, '#ffffff', 520, to.r * 0.16);
  },
  /** Opens over the gems it is about to swallow, see FIELDS. */
  async hole({ scene, burst, targets, board, tone, wait, out }) {
    const list = targets?.length ? targets : [{ x: board.x + board.w / 2, y: board.y + board.h / 2, r: 60 }], x = list.reduce((a, t) => a + t.x, 0) / list.length, y = list.reduce((a, t) => a + t.y, 0) / list.length, r = list[0].r * Math.sqrt(list.length) * 0.8; // it just fits into the square
    hole(scene, x, y, r, tone, 1150, out);
    for (const t of list) burst(t.x, t.y, { n: 3, colors: sparks(tone), shape: 'star', speed: [10, 60], size: [3, 7], life: [300, 600] });
    await wait(300);
  },
  /** The hole opens over the enemy and swallows charge, `paid` in all: with every gem it gets larger, it gets darker around it, and everything is drawn to it. */
  async horizon({ scene, burst, light, ring, to: enemy, board, stage, tone, paid, wait, out }) {
    const { much, feed } = feeding(paid), r = Math.max(enemy.r * (0.62 + 1.2 * much), board.w * (0.09 + 0.26 * much)), n = Math.round(22 + 40 * much), to = { x: Math.max(r * 0.8, Math.min(stage.w - r * 0.8, enemy.x)), y: Math.max(r * 0.78, enemy.y) };
    scene(feed + 420, (c, _, t) => { c.globalAlpha = 0.62 * much * Math.min(1, t / 260, (feed + 420 - t) / 260); c.fillStyle = '#0a0618'; c.fillRect(0, 0, stage.w, stage.h); });
    hole(scene, to.x, to.y, r, tone, feed + 560, out, feed);
    for (let i = 0; i < n; i++) {
      const a = any(0, TAU), d = r * any(1.3, 2.7), ms = any(340, 620), delay = any(0, feed - 120), size = any(4, 10) * (1 + much * 0.5), color = one([tone.main, tone.light, '#fff']);
      scene(ms, (c, k) => { const q = (1 - k) ** 1.5 * d, b = a + k * 3.4; c.translate(to.x + Math.cos(b) * q, to.y + Math.sin(b) * q * 0.75); c.scale(size * (1 - k * 0.6), size * (1 - k * 0.6)); c.fillStyle = color; c.fill(SHAPES.star); }, delay);
    }
    await wait(feed + 120);
    light(to.x, to.y, r * 2.1, tone.glow, 520);
    ring(to.x, to.y, r * 0.3, r * (1.5 + much), '#ffffff', 520, r * 0.12);
    if (much > 0.4) ring(to.x, to.y, r * 0.3, r * (2 + much), tone.light, 640, r * 0.1, 90);
    burst(to.x, to.y, { n: Math.round(16 + 26 * much), colors: [tone.main, tone.light, '#ffffff', tone.dark], shape: 'star', speed: [r * 1.5, r * 5.5], size: [r * 0.05, r * 0.13], life: [420, 900], drag: 1.8 });
  },
  /** A breath of ice for every hit. */
  async shards({ throwIt, piece, ring, burst, from, to, tone, spots, beats, wait, any }) {
    const each = spots.length > 3 ? 3 : 5;
    spots.forEach((goal, k) => {
      for (let i = 0; i < each; i++) { const at = { x: goal.x + any(-0.4, 0.4) * to.r, y: goal.y + any(-0.4, 0.4) * to.r }, a = Math.atan2(at.y - from.y, at.x - from.x) + Math.PI / 2; throwIt(from, at, 250, piece('shard', to.r * 0.22, i % 2 ? '#e8fbff' : '#a8e6ff', 0, a), { delay: beats[k] + i * 24, lift: 0.04 }); }
      ring(goal.x, goal.y, to.r * 0.2, to.r * 0.95, '#d6f6ff', 380, 8, beats[k] + 270);
      burst(goal.x, goal.y, { n: 9, colors: ['#ffffff', '#bfeeff', tone.main], shape: 'shard', speed: [to.r, to.r * 3.6], size: [to.r * 0.05, to.r * 0.12], gravity: to.r * 3, delay: beats[k] + 270 });
    });
    await wait(272);
  },
  /** One long lance of ice, and out of every frozen gem that it shatters another one. */
  async lance({ throwIt, piece, burst, ring, light, from, to, tone, targets, power, wait }) {
    const strong = Math.min(1.6, 0.85 + power / 70), a = Math.atan2(to.y - from.y, to.x - from.x), L = to.r * 1.5 * strong, p = new Path2D(`M${L} 0L${L * 0.1} ${L * 0.13}L-${L * 0.8} ${L * 0.09}L-${L * 0.8}-${L * 0.09}L${L * 0.1}-${L * 0.13}Z`), ice = targets ?? [], step = Math.min(26, 200 / Math.max(1, ice.length));
    ice.forEach((at, i) => {
      const goal = { x: to.x + Math.cos(i * 2.4) * to.r * 0.45, y: to.y + Math.sin(i * 2.4) * to.r * 0.45 }, turn = Math.atan2(goal.y - at.y, goal.x - at.x) + Math.PI / 2, begin = i * step;
      ring(at.x, at.y, at.r * 0.3, at.r * 1.45, '#ffffff', 300, 6, begin);
      burst(at.x, at.y, { n: 7, colors: ['#ffffff', '#d6f6ff', '#8fdcff'], shape: 'shard', speed: [at.r * 3, at.r * 10], size: [at.r * 0.13, at.r * 0.32], gravity: at.r * 22, drag: 1.2, life: [360, 720], delay: begin });
      throwIt(at, goal, 270, piece('shard', at.r * 0.5, i % 2 ? '#ffffff' : '#bfeeff', 0, turn), { delay: begin + 50, lift: 0.05 });
    });
    await wait(120 + ice.length * step);
    throwIt(from, { x: to.x + Math.cos(a) * to.r * 0.4, y: to.y + Math.sin(a) * to.r * 0.4 }, 240, (c) => { c.rotate(a); c.lineJoin = 'round'; c.lineWidth = 9; c.strokeStyle = INK; c.stroke(p); c.fillStyle = '#c4f0ff'; c.fill(p); c.scale(0.96, 0.4); c.fillStyle = '#ffffff'; c.fill(p); }, { lift: 0, trail: (x, y) => burst(x, y, { n: 3, colors: ['#ffffff', '#bfeeff', tone.main], shape: 'shard', speed: [20, 120], size: [4, 10], life: [250, 520] }) });
    await wait(200);
    light(to.x, to.y, to.r * 1.9, '#bfeeff', 460);
    ring(to.x, to.y, to.r * 0.2, to.r * 1.6, '#ffffff', 440, to.r * 0.15);
    burst(to.x, to.y, { n: 24, colors: ['#ffffff', '#bfeeff', tone.main], shape: 'shard', speed: [to.r * 1.5, to.r * 6], size: [to.r * 0.06, to.r * 0.17], gravity: to.r * 5 });
  },
  /** Two strokes of a hammer. What it has forged then flies to the sign of the bonus, see play.js. */
  async stoke({ scene, burst, ring, light, ink, from, tone, side, wait }) {
    const at = { x: from.x + side * from.r * 0.55, y: from.y + from.r * 0.42 }, r = from.r * 0.62, head = new Path2D(), stick = new Path2D(), slab = new Path2D('M-1.1-.3H1.1C1 .05.55.1.45.3L.6.62H-.6L-.45.3C-.55.1-1 .05-1.1-.3Z');
    head.roundRect(-0.52, -1.32, 1.04, 0.56, 0.12); stick.roundRect(-0.09, -0.85, 0.18, 1.05, 0.08);
    scene(520, (c, k) => {
      const swing = [0.36, 0.86].map((at) => Math.max(0, 1 - Math.abs(k - at) / 0.2)), down = Math.max(...swing) ** 0.7;
      c.globalAlpha = Math.min(1, k * 9, (1 - k) * 9); c.translate(at.x, at.y);
      c.save(); c.scale(r * 0.62, r * 0.62); c.translate(0, 0.35); ink(c, slab, '#7d84ad', 0.1); c.fillStyle = tone.light; c.fillRect(-0.62, -0.5, 1.24, 0.17); c.restore();
      c.translate(-side * r * 0.95, -r * 0.1); c.rotate(side * (-0.55 + 1.35 * down)); c.scale(r, r); ink(c, stick, '#a9754a', 0.07); ink(c, head, '#dfe5f6', 0.07);
    });
    for (const [i, ms] of [187, 447].entries()) {
      light(at.x, at.y, r * (1.5 + i * 0.5), tone.glow, 320, ms);
      ring(at.x, at.y, r * 0.2, r * (1 + i * 0.4), '#fff3c9', 300, 7, ms);
      burst(at.x, at.y - r * 0.12, { n: 12 + i * 6, colors: [tone.main, tone.light, '#fff3b0', '#ffffff'], shape: ['star', 'shard'], speed: [r * 2, r * 7], angle: [-2.9, -0.25], size: [r * 0.07, r * 0.16], gravity: r * 9, drag: 1, life: [320, 680], delay: ms });
    }
    await wait(455);
  },
  /** The hands of a clock stand up all around it. Then they fly to the sign of the spikes, see play.js. */
  async spikes({ scene, burst, ring, out, from, tone, wait }) {
    const n = 7, size = from.r * 0.32;
    ring(from.x, from.y, from.r * 1.4, from.r * 0.8, tone.light, 320, 7);
    for (let i = 0; i < n; i++) {
      const a = -Math.PI * (0.08 + 0.84 * (i / (n - 1)));
      scene(430, (c, k) => {
        const up = out(k * 3.4) * (k > 0.72 ? (1 - k) / 0.28 : 1), far = from.r * (0.62 + 0.46 * up);
        c.translate(from.x + Math.cos(a) * far, from.y + Math.sin(a) * far); c.rotate(a + Math.PI / 2 + Math.sin(k * 22) * 0.05); c.scale(size * up, size * up * 1.15);
        c.lineJoin = 'round'; c.lineWidth = 0.38; c.strokeStyle = INK; c.stroke(SHAPES.hand); c.fillStyle = i % 2 ? '#ffd469' : tone.light; c.fill(SHAPES.hand);
      }, i * 22);
    }
    burst(from.x, from.y - from.r * 0.6, { n: 12, colors: [tone.light, '#ffd469', '#ffffff'], shape: 'star', speed: [from.r, from.r * 3.4], angle: [-3, -0.14], size: [from.r * 0.04, from.r * 0.1], life: [300, 560], delay: 120 });
    await wait(330);
  },
  /** Deep notes that do good to both of its team. */
  async bass({ scene, burst, ring, from, friends, tone, tones, wait, lerp }) {
    for (let i = 0; i < 3; i++) ring(from.x, from.y, from.r * 0.3, from.r * (1.1 + i * 0.22), i % 2 ? tones[1]?.main ?? tone.light : tone.main, 420, 9, i * 110);
    for (const to of friends ?? []) for (let i = 0; i < 3; i++) {
      const a = Math.atan2(to.y - from.y, to.x - from.x), own = Math.hypot(to.x - from.x, to.y - from.y) < from.r;
      if (!own) scene(340, (c, k) => { c.globalAlpha = 1 - k ** 3; c.translate(lerp(from.x, to.x, k), lerp(from.y, to.y, k)); c.rotate(a); c.lineCap = 'round'; const r = to.r * (0.3 + k * 0.5); for (const [color, w] of [[INK, 14], [i % 2 ? tone.light : '#7dea7c', 7]]) { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.arc(-r * 0.6, 0, r, -0.8, 0.8); c.stroke(); } }, 60 + i * 80);
    }
    burst(from.x, from.y - from.r * 0.3, { n: 10, colors: ['#7dea7c', tone.light, tones[1]?.light ?? '#ffffff'], shape: 'note', speed: [70, 250], angle: [-2.6, -0.5], size: [9, 14], spin: 2, life: [650, 1000], drag: 1.6 });
    await wait(340);
  },
};
MOVES.kaboom = MOVES.bomb;

/** A black hole with its ring of light. `feed`: for so long it swallows and grows. */
function hole(scene, x, y, r, tone, ms, out, feed = 0) {
  scene(ms, (c, k, t) => {
    const grown = feed ? (t < feed ? (0.3 + 0.7 * (t / feed)) * (1 + 0.05 * Math.sin(t / 24)) : t < feed + 120 ? 1 + 0.16 * Math.sin(((t - feed) / 120) * Math.PI) : 1 - ((t - feed - 120) / (ms - feed - 120)) ** 2) : k < 0.75 ? out(k * 3) : 1 - ((k - 0.75) / 0.25) ** 2;
    const s = r * grown, disc = (rx, ry, color, w) => { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.ellipse(0, 0, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, TAU); c.stroke(); };
    c.translate(x, y);
    c.save(); c.rotate(-0.35); disc(s * 1.25, s * 0.42, INK, s * 0.26); disc(s * 1.25, s * 0.42, tone.main, s * 0.17); disc(s * 1.25, s * 0.42, '#fff', s * 0.05); c.restore();
    c.beginPath(); c.arc(0, 0, Math.max(0.1, s * 0.72), 0, TAU); c.fillStyle = '#0a0618'; c.fill(); c.lineWidth = s * 0.1; c.strokeStyle = tone.light; c.stroke();
    c.save(); c.rotate(-0.35); c.beginPath(); c.rect(-s * 2, 0, s * 4, s); c.clip(); disc(s * 1.25, s * 0.42, INK, s * 0.26); disc(s * 1.25, s * 0.42, tone.main, s * 0.17); disc(s * 1.25, s * 0.42, '#fff', s * 0.05); c.restore();
    c.rotate(t / 90); c.strokeStyle = tone.glow; c.lineWidth = s * 0.05; c.lineCap = 'round';
    for (let i = 0; i < 3; i++) { c.rotate(TAU / 3); c.beginPath(); c.arc(0, 0, s * (0.35 + i * 0.1), 0, 1.6); c.stroke(); }
  });
}

/** How a storm of quills goes: how many of them are drawn, how full it looks from 0 to 1, how long after one the next one leaves, and when they stand, have turned and are there, in ms. */
export const quillsOf = (shot) => { const n = Math.max(1, Math.min(12, shot)), step = n > 1 ? Math.min(30, 190 / (n - 1)) : 0, stand = shot ? 200 + step * (n - 1) : 110, go = stand + (shot ? 330 : 190); return { n, much: Math.min(1, Math.max(0, (shot - 1) / 17)), step, stand, go, hit: go + 165 }; };

/** How strong a hole is that swallows so much charge, from 0 to 1, and for how long it feeds. */
export const feeding = (paid) => { const much = Math.min(1, paid / 30); return { much, feed: 430 + 420 * much }; };
const SNAP = 200; // ms until the jaws of a wave are shut
/** The bite of a wave. It runs over the rows that it eats for `run` ms and is at a gem after `when(i)`. Water that jumps after `late` ms is at the enemy `fly` ms later, and when all of it is there the jaws shut: `hit(drops)` ms after the start. */
export const tideOf = (dir) => { const run = 460, fly = 330; return { dir, run, fly, when: (i) => (((dir > 0 ? col(i) : W - 1 - col(i)) + 1.1) / (W + 2)) * run, hit: (drops) => Math.max(run * 0.8, ...drops.map(({ late }) => late + fly)) + 120 }; };

// ---------------------------------------------------------------- how gems go that a move or an evolution takes

const col = (i) => i % W, row = (i) => Math.floor(i / W);
const POP = [{}, { size: 1.34, offset: 0.34 }, { size: 0.2, opacity: 0 }];
/** Gems go one by one: `when(i)` says after how many ms. */
const oneByOne = (at, when, ms = 230) => ({ how: (i) => ({ ms, delay: when(i), easing: 'ease-in', way: POP }), late: (x, cells) => Math.max(...cells.filter((i) => col(i) === x).map(when)) + ms * 0.6, out: (i) => ({ ...at(i), late: when(i) + ms * 0.4 }) });
/** Into a hole at (x, y), counted in cells, round and round. */
function sucked(at, x, y, when, ms, turns) {
  const way = (i) => [0, 0.2, 0.4, 0.6, 0.8, 1].map((q) => { const dx = col(i) - x, dy = row(i) - y, far = (1 - q) ** 1.4, a = q * TAU * turns; return { x: (dx * Math.cos(a) - dy * Math.sin(a)) * far - dx, y: (dx * Math.sin(a) + dy * Math.cos(a)) * far - dy, turn: q * 420, size: 1 - 0.82 * q, opacity: q < 1 ? 1 : 0, offset: q }; });
  return { how: (i) => ({ ms, delay: when(i), easing: 'cubic-bezier(.45,0,.8,.5)', way: way(i) }), late: (x, cells) => Math.max(...cells.filter((i) => col(i) === x).map(when)) + ms * 0.55 };
}
/** The end of a trunk that rolls. */
function trunk(c, r, turn) {
  c.rotate(turn); c.lineWidth = r * 0.2; c.strokeStyle = INK;
  for (const [d, fill] of [[1, '#7a5236'], [0.76, '#d9b27c'], [0.46, '#c4965c'], [0.2, '#d9b27c']]) { c.beginPath(); c.arc(0, 0, r * d, 0, TAU); if (d === 1) c.stroke(); c.fillStyle = fill; c.fill(); }
  c.strokeStyle = '#5a3a28'; c.lineWidth = r * 0.1; c.lineCap = 'round'; for (let i = 0; i < 5; i++) { c.rotate(TAU / 5); c.beginPath(); c.moveTo(r * 0.8, 0); c.lineTo(r * 0.95, 0); c.stroke(); }
  c.translate(r * 0.95, 0); c.rotate(1.2); c.scale(r * 0.42, r * 0.42); c.lineWidth = 0.34; c.strokeStyle = INK; c.stroke(SHAPES.leaf); c.fillStyle = '#7dea7c'; c.fill(SHAPES.leaf);
}

/**
 * One for each move that has its own way, and one for each pattern. Each is told { s, box, X, Y, at, cells, from, tone, gem, dir } and the paint box: the size of
 * a cell, the box of the board, the middle of a column and of a row, the place of a cell, which cells, where the monster stands that does it, its colours and its
 * gem, and 1 if it stands on the left. What it gives back is what the arenas give, see powers.js: `how(i)`, `late(x, cells)` and `out(i)`.
 */
export const FIELDS = {
  /** A log rolls along the row and throws the gems up. */
  log({ s, box, X, Y, cells, dir, scene, burst, lerp, tone }) {
    const ms = 480, when = (i) => (((dir > 0 ? col(i) : W - 1 - col(i)) + 0.75) / (W + 1.6)) * ms;
    for (const y of new Set(cells.map(row))) {
      let last = -99;
      scene(ms, (c, k, t) => {
        const x = lerp(-0.8, W + 0.8, k) * s, px = dir > 0 ? box.x + x : box.x + box.w - x, py = Y(y) - Math.abs(Math.sin(k * 15)) * s * 0.08;
        if (t - last > 34) { last = t; burst(px - dir * s * 0.4, py + s * 0.4, { n: 2, colors: ['#8a6a4a', '#6b4d39', tone.light], shape: ['dot', 'leaf'], speed: [s, s * 4], angle: [-2.7, -0.4], size: [s * 0.06, s * 0.14], gravity: s * 12, life: [240, 460] }); }
        c.translate(px, py); trunk(c, s * 0.5, dir * k * 15);
      });
    }
    return {
      how: (i) => ({ ms: 340, delay: when(i), easing: 'linear', way: [{}, { x: dir * 0.3, y: -0.85, turn: dir * 100, size: 1.08, offset: 0.42 }, { x: dir * 0.5, y: -0.5, turn: dir * 220, size: 0.3, opacity: 0 }] }),
      late: (x) => when(x) + 190, out: (i) => ({ x: X(col(i)) + dir * s * 0.35, y: Y(row(i)) - s * 0.8, r: s / 2, late: when(i) + 190 }),
    };
  },
  /** One comet for every gem. However many there are, the shower takes no longer. */
  comet({ s, box, at, cells, dir, tone, throwIt, burst, light }) {
    const step = Math.min(75, 430 / cells.length), fly = 340, when = (i) => fly + cells.indexOf(i) * step;
    cells.forEach((i, k) => comet({ throwIt, burst, light }, at(i), s * 0.4, box.h * 0.75, fly, k * step, tone, dir));
    return oneByOne(at, when);
  },
  /** Into the hole that has opened over them, see `hole` in MOVES. */
  hole({ s, X, Y, cells }) {
    const x = cells.reduce((sum, i) => sum + col(i), 0) / cells.length, y = cells.reduce((sum, i) => sum + row(i), 0) / cells.length;
    return { ...sucked(null, x, y, (i) => cells.indexOf(i) * 45, 430, 0.9), out: (i) => ({ x: X(x), y: Y(y), r: s / 2, late: 330 + cells.indexOf(i) * 45 }) };
  },
  /** All of one colour, from everywhere, into a hole in the middle of the board. */
  swallow({ s, X, Y, cells, tone, scene, burst, light, ring, out }) {
    const x = (W - 1) / 2, y = (H - 1) / 2, far = (i) => Math.hypot(col(i) - x, row(i) - y), when = (i) => 200 + far(i) * 70, ms = 620, end = Math.max(...cells.map(when), 200) + ms;
    hole(scene, X(x), Y(y), s * (1.15 + 0.06 * cells.length), tone, end + 420, out, end);
    light(X(x), Y(y), s * 4, tone.glow, 520, end); ring(X(x), Y(y), s * 0.5, s * 4.6, '#ffffff', 560, s * 0.16, end); ring(X(x), Y(y), s * 0.5, s * 3.4, tone.light, 520, s * 0.13, end + 90);
    burst(X(x), Y(y), { n: 30, colors: [tone.main, tone.light, '#ffffff'], shape: 'star', speed: [s * 3, s * 12], size: [s * 0.08, s * 0.22], life: [500, 1000], delay: end });
    return { ...sucked(null, x, y, when, ms, 1.1), out: (i) => ({ x: X(x), y: Y(y), r: s / 2, late: Math.min(end, when(i) + ms) }) };
  },
  /** The monster picks them, wherever they are. */
  some({ s, at, cells, from, tone, gem, throwIt, piece, ring }) {
    const fly = 230, when = (i) => fly + cells.indexOf(i) * 45;
    cells.forEach((i, k) => { const to = at(i); throwIt(from, to, fly, piece(OF_GEM[gem] ?? 'star', s * 0.26, tone.light, 7), { delay: k * 45, lift: 0.16 }); ring(to.x, to.y, s * 0.2, s * 0.62, tone.light, 300, 6, when(i) - 20); });
    return oneByOne(at, when);
  },
  column({ s, box, at, cells, tone, burst }) {
    const when = (i) => 120 + (H - 1 - row(i)) * 45;
    for (const i of cells) { const p = at(i); burst(p.x, p.y + s / 2, { n: 9, colors: [tone.main, tone.light, '#fff3b0'], shape: 'flame', speed: [s / 2, s * 2.5], angle: [-2.1, -1], size: [s * 0.12, s * 0.3], spread: s * 0.3, gravity: -s * 2.5, life: [350, 700], delay: when(i) - 90, turn: true }); }
    return { ...oneByOne(at, when), box };
  },
  /** A wave runs along the ground and carries them off, as high as the rows it takes. */
  rows({ s, box, X, Y, at, cells, dir, tone, burst, wave }) {
    const ms = 520, deep = new Set(cells.map(row)).size, when = (i) => (((dir > 0 ? col(i) : W - 1 - col(i)) + 1.1) / (W + 2)) * ms;
    wave(dir > 0 ? box.x - s : box.x + box.w + s, dir > 0 ? box.x + box.w + s : box.x - s, box.y + box.h, s * (0.75 + deep * 0.95), tone, ms);
    for (const i of cells) { const p = at(i); burst(p.x, p.y, { n: 6, colors: [tone.main, tone.light, '#ffffff'], shape: ['drop', 'dot'], speed: [s, s * 4.5], angle: dir > 0 ? [-1.6, -0.3] : [-2.9, -1.5], size: [s * 0.07, s * 0.18], gravity: s * 11, drag: 0.8, life: [380, 760], delay: when(i) }); }
    return {
      how: (i) => ({ ms: 360, delay: when(i), easing: 'linear', way: [{}, { x: dir * 0.55, y: -0.8, turn: dir * 80, size: 1.05, offset: 0.45 }, { x: dir * 1.15, y: -0.3, turn: dir * 170, size: 0.3, opacity: 0 }] }),
      late: (x) => when(x) + 200, out: (i) => ({ x: X(col(i)) + dir * s * 0.7, y: Y(row(i)) - s * 0.7, r: s / 2, late: when(i) + 190 }),
    };
  },
  /** Everything that is frozen bursts, all of it within one breath. */
  ice({ s, at, cells, burst, ring }) {
    const step = Math.min(26, 190 / cells.length), when = (i) => cells.indexOf(i) * step;
    for (const i of cells) { const p = at(i); ring(p.x, p.y, s * 0.2, s * 0.9, '#ffffff', 340, 7, when(i)); burst(p.x, p.y, { n: cells.length > 12 ? 6 : 10, colors: ['#ffffff', '#d6f6ff', '#8fdcff'], shape: 'shard', speed: [s * 2, s * 8], size: [s * 0.08, s * 0.24], gravity: s * 15, drag: 1.2, life: [420, 900], delay: when(i) }); }
    return { ...oneByOne(at, when), how: (i) => ({ ms: 240, delay: when(i), easing: 'ease-in', way: [{}, { size: 1.24, offset: 0.3 }, { size: 0.3, opacity: 0 }] }) };
  },
  colour({ s, at, cells, tone, ring, light }) {
    const when = (i) => 280 + cells.indexOf(i) * Math.min(40, 280 / cells.length);
    for (const i of cells) { const p = at(i); ring(p.x, p.y, s * 0.75, s * 0.1, tone.light, 380, 6, when(i) - 280); light(p.x, p.y, s * 0.9, tone.glow, 420, when(i) - 280, 0.7); }
    return oneByOne(at, when);
  },
};
FIELDS.random = FIELDS.some; FIELDS.area = FIELDS.hole;
