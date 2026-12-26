// What every ability, trick, relic and rule looks like in a fight: one short picture each, from its own world. Everything in here only shows. What really
// happens is in the log (fight.js), and play.js puts the numbers right after every beat.
//
// The size of things is measured in `one`, the side of a pet that stands in front. Times are for the first time that somebody sees it: `known` makes it
// faster from then on.
import { el } from '../../core/dom.js';
import { angryLine, nameOf } from './about.js';
import { drawing } from './arena.js';
import { headOf } from './art/picture.js';
import { EASE } from './fx.js';
import { lettered } from './moments/text.js';
import { PETS, WILD } from './roster.js';

const { OUT, IN, BACK } = EASE;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** So far a beaten big one sinks into the ground, in parts of its size. */
export const DOWN = 0.075;
const READ_MS = 3200; // so long one can read what is different after a roar

/** Which of its heads the dog sends, one after the other, by its form: [which one in its drawing, does it look back]. The last one does it in its sleep. */
const HEADS = [[[0]], [[1], [0]], [[2], [1], [0, true]]];

export function createActs(kit) {
  const { arena, fx, pace, me, nameFor, U, spot, lines, wait, run, later, due, sound, pose, hop, flinch, shake, bump, mood, cheer, glide, moves, relink, close, hurt, gain, gainAll, banner, plate, say } = kit;
  const one = () => arena.m.one, big = (s) => Math.max(s.w, one() * 0.62);
  const hurry = (key) => { pace.hurry = Math.min(2.1, Math.max(kit.tempo, kit.tempo * kit.known(key))); };
  const units = (list) => list.map((x) => U(x?.to ?? x)).filter(Boolean);
  const group = (hits, fn) => [...new Set(hits.map((h) => h.to))].forEach((u, i) => fn(U(u), hits.filter((h) => h.to === u), i));

  /** Something flies from here to there in an arc. Returns how long that takes. */
  function send(name, a, b, { size, tone = 'plain', ms = 400, high = one() * 0.4, spin = 0, delay = 0, from = 0.5, to = 1, z = 6, layer = 'pops' } = {}) {
    fx.fly(name, { x: a.x, y: a.y, size, tone, z, layer }, [0, 0.17, 0.33, 0.5, 0.67, 0.83, 1].map((t) => ({ x: (b.x - a.x) * t, y: (b.y - a.y) * t - high * 4 * t * (1 - t), r: spin * t, s: from + (to - from) * t, o: t < 1 ? 1 : 0.8 })), { ms, delay });
    return delay + ms;
  }
  /** The first frames of whatever flies from `a` to `b` and stays there for a moment, seen from `b`: an arc `high` px high, `spin` degrees round, there at `till`. */
  const arc = (a, b, { high = one() * 0.4, from = 0.4, spin = 0, till = 0.5 } = {}) => [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => ({ x: (a.x - b.x) * (1 - t), y: (a.y - b.y) * (1 - t) - high * 4 * t * (1 - t), s: from + (1 - from) * t, r: -spin * (1 - t), at: t * till }));
  /** It shines for a moment. With reduced motion this is how one sees who it is about. */
  function shine(unit, tone = 'plain', delay = 0, ms = 460) {
    const s = spot(unit);
    if (!s) return;
    fx.fly('glow', { x: s.x, y: s.y, size: s.w * 1.35, tone, layer: 'back' }, [{ s: 0.5, o: 0 }, { s: 1, at: 0.35 }, { s: 1.1, o: 0 }], { ms, delay, still: 1 });
  }
  const stars = (at, size, tone, many = 6, delay = 0) => fx.around(many, (a) => fx.shoot('twinkle', { x: at.x, y: at.y, size: size * fx.some(0.12, 0.2), tone, z: 6 }, a, size * 0.2, size * fx.some(0.5, 0.75), { ms: 520, delay, lean: 0, turn: 80 }));
  /** The relic up in its shelf does something. Returns where it hangs. */
  function relic(seat, id) {
    const node = arena.relics.get(`${seat}.${id}`), box = arena.root.getBoundingClientRect();
    if (!node?.isConnected) return { x: arena.W * 0.12, y: seat === me ? arena.m.h + 20 : 20, w: 30 };
    const r = node.getBoundingClientRect(), at = { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2, w: r.width };
    run(node, [{ transform: 'scale(1)' }, { transform: 'translateY(8%) scale(1.85) rotate(-9deg)', offset: 0.3, easing: 'ease-in-out' }, { transform: 'translateY(4%) scale(1.6) rotate(7deg)', offset: 0.55 }, { transform: 'scale(1)' }], { duration: 640, easing: OUT });
    fx.fly('glow', { x: at.x, y: at.y, size: at.w * 2.1, tone: 'plain', layer: 'pops', z: 0 }, [{ s: 0.4, o: 0 }, { s: 1, at: 0.3 }, { s: 1.25, o: 0 }], { ms: 600, still: 1 });
    return at;
  }
  const board = (b) => (b === me ? arena.m.h : 0);
  /** A sign between the boards moves: the rule is about to act, or does so. */
  function sign(rule, power = 1.5, ms = 620) {
    const node = arena.rules.get(rule)?.node;
    run(node, [{ transform: 'none' }, { transform: `scale(${power}) rotate(-8deg)`, offset: 0.2 }, { transform: `scale(${power}) rotate(8deg)`, offset: 0.4 }, { transform: `scale(${power}) rotate(-6deg)`, offset: 0.6 }, { transform: `scale(${power * 0.95}) rotate(4deg)`, offset: 0.8 }, { transform: 'none' }], { duration: ms, easing: 'ease-out' });
  }

  // ---------------------------------------------------------------- around the clash

  /** What somebody does before its hit, because this one is special. Returns how much longer that takes. */
  function ready(h, by, to) {
    const s = spot(by), how = h.how ?? [], kite = how.includes('kite') && by.unmark('kite');
    if (!s || !to || pace.calm) return 0;
    if (kite) send('kite', { x: s.x - s.w * 0.3, y: s.y - s.w * 0.4 }, { x: spot(to).x, y: spot(to).y - (to.big ? 0 : spot(to).w * 0.1) }, { size: one() * 0.42, ms: 330, high: one() * 0.35, spin: 380, to: 1.2 });
    if (how.includes('ambush')) { // a bush with eyes, and then it jumps out
      fx.fly('bush', { x: s.x + s.w * 0.04, y: s.foot - s.w * 0.4, size: s.w * 1.02, z: 5 }, [{ y: s.w * 0.4, s: 0.3, o: 0, e: OUT }, { s: 1.04, at: 0.3 }, { s: 1, r: -4, at: 0.45 }, { s: 1, r: 4, at: 0.58 }, { s: 1.02, at: 0.7 }, { s: 1.25, o: 0 }], { ms: 480 });
      later(400, () => { for (let i = 0; i < 9; i++) fx.toss('leaf', { x: s.x, y: s.y, size: s.w * fx.some(0.12, 0.2), tone: 'leaf', z: 6 }, { out: fx.some(-0.8, 0.5) * s.w, up: s.w * fx.some(0.2, 0.6), fall: s.w * 0.5, turn: fx.some(-300, 300) }); });
      sound('leaves');
      return 210;
    }
    if (how.includes('triple')) { // it paws the ground, three times
      for (let i = 0; i < 3; i++) later(i * 110, () => { fx.dust({ x: s.x + s.w * 0.2, y: s.foot }, s.w * (0.7 + 0.2 * i), 3); shake(2 + 2 * i); sound('thump'); });
      fx.fly('anger', { x: s.x - s.w * 0.3, y: s.y - s.w * 0.44, size: s.w * 0.3 }, [{ s: 0.2, o: 0, e: OUT }, { s: 1.1, at: 0.3 }, { s: 0.95, at: 0.6 }, { s: 1.2, at: 0.85 }, { s: 0.6, o: 0 }], { ms: 460 });
      return 230;
    }
    return 0;
  }
  /** The last one that stands hits twice as hard, because of a rubber duck. */
  function duck(here, size, dir) {
    fx.fly('duck', { x: here.x, y: here.y - size * 0.2, size: size * 0.5, z: 9 }, [{ x: -dir * size * 0.5, y: -size * 0.3, r: -30, s: 0.5, e: IN }, { sx: 1.2, sy: 0.75, at: 0.16, e: OUT }, { x: dir * size * 0.12, y: -size * 0.42, r: 20, sx: 0.95, sy: 1.1, at: 0.45, e: IN }, { x: dir * size * 0.3, y: size * 0.05, r: 60, at: 0.75 }, { x: dir * size * 0.42, y: size * 0.4, r: 110, s: 0.7, o: 0 }], { ms: 640, still: 1 });
    sound('quack');
  }

  /** Something holds a hit back. */
  function block(kind, to, { here, size, dir }) {
    if (kind === 'shell') {
      to.shell--;
      to.cover();
      fx.fly('shell', { ...here, size: size * 0.86, tone: 'leaf', z: 6 }, [{ s: 0.7, e: OUT }, { s: 1.12, at: 0.16 }, { s: 1, at: 0.4, e: 'cubic-bezier(.3,.6,.6,1)' }, { x: dir * size * 0.5, y: -size * 0.75, r: dir * 260, s: 0.8, at: 0.72, e: 'ease-in' }, { x: dir * size * 0.95, y: size * 0.1, r: dir * 520, s: 0.6, o: 0 }], { ms: 760, still: 1 });
      sound('guard');
    } else if (kind === 'lid') {
      const at = relic(to.seat, 'lid');
      fx.fly('lid', { x: here.x - dir * size * 0.42, y: here.y, size: size * 0.8, z: 6 }, [{ x: (at.x - here.x) * 0.5, y: (at.y - here.y) * 0.5, s: 0.4, o: 0, e: OUT }, { r: dir * -80, s: 1.05, at: 0.14 }, { r: dir * -96, s: 1, x: dir * size * 0.12, at: 0.24 }, { r: dir * -76, x: dir * size * 0.05, at: 0.34 }, { r: dir * -86, at: 0.55, e: 'ease-in' }, { y: size * 0.5, r: dir * 60, s: 0.8, o: 0 }], { ms: 720, still: 1 });
      sound('clink');
    } else if (kind === 'mirror') {
      relic(to.seat, 'mirror');
      fx.fly('mirror', { x: here.x - dir * size * 0.3, y: here.y, size: size * 0.95, z: 6 }, [{ s: 0.3, r: -30, o: 0, e: OUT }, { s: 1.1, r: 6, at: 0.2 }, { s: 1, r: 0, at: 0.7 }, { s: 1.2, o: 0 }], { ms: 680, still: 2 });
      fx.fly('flash', { x: here.x - dir * size * 0.3, y: here.y, size: size * 0.9, z: 7 }, [{ s: 0.2 }, { s: 1, r: 30, at: 0.4 }, { s: 0.3, r: 60, o: 0 }], { ms: 420, delay: 80 });
      sound('ping');
    } else { // fireproof: the flames lick at it and go out
      for (let i = 0; i < 3; i++) fx.fly('flame', { x: here.x + (i - 1) * size * 0.24, y: here.y + size * 0.12, size: size * 0.32, tone: 'fire', z: 5 }, [{ s: 0.4 }, { s: 1.05, at: 0.35 }, { s: 0.5, sy: 0.25, y: size * 0.1, o: 0 }], { ms: 380, delay: i * 40 });
      for (let i = 0; i < 3; i++) fx.fly('puff', { x: here.x + (i - 1) * size * 0.2, y: here.y - size * 0.05, size: size * 0.26, tone: 'smoke', z: 6 }, [{ s: 0.3, o: 0 }, { s: 0.9, y: -size * 0.15, at: 0.4 }, { s: 1.2, y: -size * 0.45, o: 0 }], { ms: 620, delay: 220 + i * 60, still: i === 1 ? 1 : false });
      sound('drain');
    }
  }
  /** A pearl took half of it: it springs off, and only its shine is left. */
  function pearl(to, here, size, dir) {
    to.pearl--;
    to.cover();
    fx.fly('pearl', { ...here, size: size * 0.62, z: 6 }, [{ s: 0.6, e: OUT }, { s: 1.15, at: 0.14 }, { x: dir * size * 0.42, y: -size * 0.7, r: dir * 200, s: 0.8, at: 0.6, e: 'ease-in' }, { x: dir * size * 0.8, y: size * 0.1, r: dir * 420, s: 0.5, o: 0 }], { ms: 700, still: 1 });
    stars(here, size * 0.8, 'sky', 5);
    sound('guard');
  }
  /** A nutshell took half of it and is gone. */
  function crack(to, here, size, dir) {
    to.cover();
    for (const side of [-1, 1]) fx.toss('nut', { x: here.x + side * size * 0.1, y: here.y, size: size * 0.42, z: 6 }, { out: side * size * 0.6 + dir * size * 0.1, up: size * 0.45, fall: size * 0.55, turn: side * 300, ms: 640 });
    sound('crunch');
  }
  const braced = new WeakSet();
  /** Whoever stands behind the one that is about to be hit throws a slab of ice in the way. It is there when the blow comes, in `ms`. */
  function brace(h, ms) {
    const bird = U(h.aid), a = spot(bird), b = spot(U(h.to));
    if (!a || !b) return;
    const at = { x: b.x + b.w * 0.3, y: b.y };
    braced.add(h);
    hop(bird, { high: 0.18, ms: 320 });
    fx.fly('floe', { ...at, size: Math.max(b.w * 0.42, one() * 0.2), z: 2 }, [...arc(a, at, { high: one() * 0.16, spin: 260, till: 0.86 }), { s: 1.05 }], { ms, still: 6 });
  }
  /** It breaks, and has taken something off the blow. */
  function floe(h, here, size, dir) {
    if (!braced.has(h)) { hop(U(h.aid), { high: 0.18, ms: 320 }); shine(U(h.aid), 'water'); }
    for (let i = 0; i < 7; i++) fx.toss(i % 3 ? 'shard' : 'floe', { x: here.x - dir * size * 0.2, y: here.y + fx.some(-0.2, 0.2) * size, size: size * fx.some(0.13, 0.22), z: 7 }, { out: fx.some(-0.75, 0.75) * size, up: size * fx.some(0.25, 0.6), fall: size * 0.5, turn: fx.some(-320, 320) });
    sound('ice');
  }
  /** Asleep, frozen or dazzled: this hit does not come. Only one is ever missed, whatever has happened to it. */
  function missed(e) {
    const s = spot(e);
    if (e.marked('dizzy')) later(180, () => e.unmark('dizzy'));
    if (e.marked('ice')) {
      e.unmark('ice');
      e.node.classList.remove('is-frozen');
      for (let i = 0; i < 7; i++) fx.toss('shard', { x: s.x + fx.some(-0.3, 0.3) * s.w, y: s.y + fx.some(-0.2, 0.2) * s.w, size: s.w * fx.some(0.14, 0.26), z: 6 }, { out: fx.some(-0.7, 0.7) * s.w, up: s.w * fx.some(0.2, 0.5), fall: s.w * 0.6, turn: fx.some(-300, 300) });
      sound('ice');
    }
    fx.fly('what', { x: s.x, y: s.y - s.w * 0.52, size: s.w * 0.34, layer: 'pops' }, [{ s: 0.2, o: 0, e: OUT }, { s: 1.15, y: -s.w * 0.06, at: 0.3 }, { s: 1, y: -s.w * 0.08, at: 0.75 }, { s: 0.8, y: -s.w * 0.2, o: 0 }], { ms: 640, delay: 140, still: 1 });
  }

  /** What belongs to the hit of the first one: again, across, from behind, through. */
  async function follow(h, { p, e, reach, rise }) {
    const kind = h.how[0], by = U(h.by), to = U(h.to), a = spot(by), b = spot(to);
    if (!a || !b) { if (to) hurt(h); return; }
    hurry(`how.${kind}`);
    if (kind === 'jab') {
      pose(by, [{ x: reach * 0.92, y: rise * 0.9, r: 14, sx: 1.1, sy: 0.94 }], 110, { e: IN });
      await wait(110);
      hurt(h, { small: true });
      await wait(120);
      pose(by, [{ x: -0.04, r: -4, at: 0.6 }, {}], 240);
      await wait(120);
    } else if (kind === 'arc') {
      bolt({ x: a.x + a.w * 0.2, y: a.y - a.w * 0.1 }, b, 'spark', 260);
      sound('zap');
      await wait(110);
      hurt(h, { small: true });
      await wait(230);
    } else if (kind === 'spear') {
      const far = Math.hypot(b.x - a.x, b.y - a.y), turn = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI, size = one() * 0.2, wide = Math.max(3, (far * 0.72) / size), half = (size * wide) / 2, c = (b.x - a.x) / far, q = (b.y - a.y) / far, go = (k) => ({ x: c * k, y: q * k, r: turn });
      hop(by, { high: 0.12, ms: 300 });
      fx.fly('spear', { x: a.x, y: a.y, size, wide, z: 6 }, [{ ...go(half * 0.2), sx: 0.3, o: 0, e: IN }, { ...go(far - half), sx: 1, at: 0.34 }, { ...go(far - half * 0.96), sx: 1, at: 0.55, e: 'ease-in-out' }, { ...go(half * 0.6), sx: 0.7, o: 0 }], { ms: 420, still: 1 });
      sound('slash');
      await wait(145);
      hurt(h, { small: true });
      await wait(230);
    } else if (kind === 'mirror') {
      send('pow', { x: a.x + a.w * 0.3, y: a.y }, b, { size: one() * 0.36, tone: 'sky', ms: 170, high: 0, spin: 200 });
      await wait(170);
      hurt(h);
      await wait(260);
    } else if (kind === 'twice') {
      brace(h, 260);
      pose(by, [{ x: 0.12, r: 5, sx: 1.05, sy: 0.93, at: 0.42, e: IN }, { x: -Math.min(0.5, Math.abs(a.x - b.x) / a.w - 0.45), r: -12, sx: 1.12, sy: 0.93, at: 0.8, e: 'ease-out' }, { x: 0 }], 330);
      await wait(260);
      hurt(h);
      shake(5);
      await wait(260);
    } else if (kind === 'pierce') { // it goes right through to the one behind
      const from = spot(p) ?? { x: a.x, y: a.y };
      brace(h, 200);
      for (let i = 0; i < 3; i++) send('drop', { x: from.x, y: from.y + (i - 1) * one() * 0.1 }, b, { size: one() * 0.2, tone: to ? by.type : 'water', ms: 190, high: one() * 0.12, delay: i * 36, spin: 90, from: 1.1, to: 0.8 });
      await wait(200);
      hurt(h);
      await wait(230);
    } else { hurt(h); await wait(260); }
    pace.hurry = kit.tempo;
  }
  /** While the first ones wind up, whoever dives rises over the heads of the others … */
  function soar(h, ms) {
    const by = U(h.by);
    if (!spot(by) || pace.calm) return;
    by.node.style.zIndex = 14;
    pose(by, [{ x: -0.06, y: -0.3, r: -14, sx: 0.95, sy: 1.06, at: 0.6, e: 'ease-in-out' }, { x: -0.12, y: -0.36, r: -20 }], ms);
  }
  /** … and shoots down onto the last one as soon as the two have met. Then it goes back to its place, beside what comes next. */
  async function dive(list) {
    for (const [i, h] of list.entries()) {
      const by = U(h.by), to = U(h.to), a = spot(by), b = spot(to);
      if (!a || !b) { hurt(h); continue; }
      const at = to.big ? { x: b.x - b.w * 0.3, y: b.y - b.w * 0.04 } : { x: b.x - b.w * 0.12, y: b.y - b.w * 0.1 }, x = (at.x - a.x) / a.w, y = (at.y - a.y) / a.w, ms = 170;
      pose(by, [{ x, y, r: 28, sx: 1.16, sy: 0.88 }], ms, { e: IN });
      for (let k = 1; k < 6; k++) fx.fly('flame', { x: a.x + (at.x - a.x) * (k / 6), y: a.y + (at.y - a.y) * (k / 6), size: Math.max(a.w, one() * 0.3) * 0.34, tone: by.type, layer: 'back' }, [{ s: 0.4, r: 80 }, { s: 1, r: 80, at: 0.4 }, { s: 0.2, r: 80, o: 0 }], { ms: 300, delay: (k / 6) ** 0.6 * ms });
      shine(by, by.type);
      await wait(ms);
      hurt(h, { at: to.big ? at : null, small: true });
      pose(by, [{ x: x * 0.6, y: Math.min(y * 0.6, 0) - 0.4, r: -30, at: 0.4, e: 'ease-in-out' }, { x: x * 0.15, y: -0.25, r: -8, at: 0.8 }, {}], 380);
      later(380, () => { if (by.at) by.node.style.zIndex = by.at.z; });
      if (i < list.length - 1) await wait(70);
    }
  }
  /**
   * What the blows of a clash bring to those behind. The hare revs up with each one of the pet ahead of it, and the elephant throws leaves over whoever stands
   * in its shade. This happens while the two in front still stagger, so a fight takes no longer. `list`: those steps of the log, `line`: pets of one board.
   */
  function stir(list, line) {
    const sums = new Map();
    for (const { key, gives } of list) for (const g of gives) {
      const to = U(g.to), i = line.indexOf(to), from = key === 'rev' ? line[i - 1] : U(g.by), a = spot(from), b = spot(to), had = sums.get(to);
      if (i < 0) continue;
      if (had) { had.atk += g.atk; had.hp += g.hp; } else sums.set(to, { ...g });
      if (!a) continue;
      if (key === 'rev') {
        bolt(a, b, 'spark', 220);
        pose(to, [1, -1, 1, -1, 1, -1].map((k, n) => ({ x: 0.04 * k, r: 5 * k, sx: 1.1 + 0.02 * n, sy: 1.1 + 0.02 * n, at: (n + 1) / 7 })).concat({}), 420, { delay: 60 });
        fx.around(4, (turn) => fx.shoot('bolt', { x: b.x, y: b.y, size: b.w * 0.3, tone: 'spark' }, turn, b.w * 0.3, b.w * 0.72, { ms: 340, delay: 90, lean: -60 }));
        shine(to, 'spark', 60);
        sound('charge');
      } else {
        for (let k = 0; k < 4; k++) send('leaf', { x: a.x - a.w * 0.1, y: a.y - a.w * (0.1 + 0.08 * k) }, { x: b.x + (k - 1.5) * b.w * 0.2, y: b.y - b.w * 0.3 }, { size: one() * 0.15, tone: 'leaf', ms: 240, delay: k * 26, high: one() * 0.22, spin: 260, z: 5, layer: 'front' });
        fx.fly('parasol', { x: b.x, y: b.y - b.w * 0.34, size: b.w * 1.05, tone: 'leaf', layer: 'pops', z: 2 }, [{ sx: 0.15, sy: 0.4, y: b.w * 0.1, o: 0, e: BACK }, { s: 1, at: 0.35 }, { s: 1, at: 0.8 }, { sx: 0.5, sy: 0.7, o: 0 }], { ms: 560, delay: 150, still: 1 });
        if (!list.some((s) => s.key === 'rev' && s.gives.some((x) => x.to === g.to))) hop(to, { high: 0.1, ms: 320, delay: 180 });
        sound('leaves');
      }
    }
    for (const g of sums.values()) gain(g, { delay: 170 });
  }
  /** It does not hit the first one: it jumps over the line to somebody else and bites there. */
  async function leap(e, h) {
    const to = U(h.to), a = spot(e), b = spot(to);
    if (!a || !b) return;
    const w = e.size * e.at.s, dx = (b.x + b.w * 0.42 + a.w * 0.3 - a.x) / w, dy = (b.foot - a.foot) / w, up = 0.5 + Math.abs(dx) * 0.12;
    if (!pace.calm) e.node.style.zIndex = 12;
    hurry('leap');
    brace(h, 400);
    const arc = (from, till, high) => [0.2, 0.4, 0.6, 0.8, 1].map((t) => ({ x: from.x + (till.x - from.x) * t, y: from.y + (till.y - from.y) * t - high * 4 * t * (1 - t), r: -10, at: t }));
    pose(e, [{ x: 0.06, sx: 1.1, sy: 0.84 }], 130);
    await wait(130);
    sound('whoosh');
    pose(e, arc({ x: 0.06, y: 0 }, { x: dx, y: dy }, up), 270, { e: 'linear' });
    await wait(270);
    const w2 = hurt(h);
    shake(w2 > 0.45 ? 2 + 8 * w2 : 0);
    if (w2 > 0.35) await pace.hold(30 + 90 * w2);
    await wait(110);
    pose(e, [...arc({ x: dx, y: dy }, { x: 0, y: 0 }, up * 0.8).slice(0, -1), {}], 290, { e: 'linear' });
    later(290, () => { if (e.at) e.node.style.zIndex = e.at.z; });
    await wait(250);
    pace.hurry = kit.tempo;
  }
  /** Lightning from one place to another. */
  function bolt(a, b, tone = 'spark', ms = 260) {
    const far = Math.hypot(b.x - a.x, b.y - a.y), turn = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI, size = Math.min(one() * 0.3, far * 0.42);
    for (const [i, flip] of [1, -1].entries()) fx.fly('zig', { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, size, wide: far / size, tone, z: 6 }, [{ r: turn, sy: flip }, { r: turn, sy: flip, at: 0.8 }, { r: turn, sy: flip * 0.4, o: 0 }], { ms: ms / 2, delay: (i * ms) / 2, still: i ? false : 0 });
  }

  // ---------------------------------------------------------------- who falls. Everybody goes in the way of its type, and nobody is hurt for long

  const FALLS = {
    fire(unit, s) { // like a rocket on New Year's Eve
      const up = s.foot + s.w * 0.4;
      pose(unit, [{ x: -0.04, sx: 1.1, sy: 0.86, at: 0.1 }, { x: 0.04, sx: 1.12, sy: 0.82, at: 0.2 }, { x: -0.03, sx: 1.12, sy: 0.8, at: 0.3, e: IN }, { y: -up / s.w, r: 380, sx: 0.45, sy: 0.45 }], 780);
      for (let i = 0; i < 6; i++) fx.fly('puff', { x: s.x + fx.some(-0.1, 0.1) * s.w, y: s.foot - (i * up) / 7, size: s.w * 0.3, tone: 'smoke' }, [{ s: 0.4 }, { s: 1, y: -6, at: 0.5 }, { s: 1.2, y: -14, o: 0 }], { ms: 520, delay: 300 + i * 60 });
      later(700, () => { const top = Math.max(26, s.foot - up); fx.fly('pow', { x: s.x, y: top, size: s.w * 0.6, tone: 'fire', layer: 'pops' }, [{ s: 0.3, e: OUT }, { s: 1.1, at: 0.4 }, { s: 1.3, o: 0 }], { ms: 380 }); stars({ x: s.x, y: top }, s.w * 0.9, 'fire', 7); sound('pop'); });
      sound('flame');
      return 780;
    },
    water(unit, s) { // melts into a puddle
      pose(unit, [{ sx: 1.06, sy: 0.94, at: 0.15 }, { sx: 0.96, sy: 1.04, at: 0.3, e: IN }, { sx: 1.35, sy: 0.14, at: 0.85 }, { sx: 1.45, sy: 0.02 }], 620);
      for (let i = 0; i < 8; i++) fx.toss('drop', { x: s.x + fx.some(-0.25, 0.25) * s.w, y: s.foot - s.w * 0.2, size: s.w * fx.some(0.1, 0.18), tone: 'water' }, { out: fx.some(-0.6, 0.6) * s.w, up: s.w * fx.some(0.2, 0.5), fall: s.w * 0.25, delay: 280 });
      fx.fly('ring', { x: s.x, y: s.foot, size: s.w, tone: 'water', layer: 'back' }, [{ sx: 0.3, sy: 0.1, o: 0 }, { sx: 0.8, sy: 0.24, at: 0.3 }, { sx: 1.7, sy: 0.5, o: 0 }], { ms: 700, delay: 330 });
      sound('splash');
      return 640;
    },
    leaf(unit, s) { // falls apart into leaves that sail down
      pose(unit, [{ r: -7, at: 0.2 }, { r: 8, at: 0.4 }, { y: -0.12, r: -10, sx: 0.7, sy: 0.7, at: 0.65, e: IN }, { y: -0.1, r: 20, sx: 0.02, sy: 0.02 }], 600);
      for (let i = 0; i < 11; i++) { const x = fx.some(-0.45, 0.45) * s.w, side = i % 2 ? 1 : -1; fx.fly('leaf', { x: s.x + x, y: s.y + fx.some(-0.3, 0.2) * s.w, size: s.w * fx.some(0.13, 0.22), tone: 'leaf' }, [{ s: 0.2, o: 0 }, { x: side * s.w * 0.16, y: -s.w * 0.08, r: side * 90, at: 0.25, e: 'ease-in-out' }, { x: -side * s.w * 0.12, y: s.w * 0.14, r: side * 30, at: 0.6, e: 'ease-in-out' }, { x: side * s.w * 0.14, y: s.w * 0.36, r: side * 130, o: 0 }], { ms: 980, delay: 180 + i * 28 }); }
      sound('leaves');
      return 620;
    },
    spark(unit, s) { // goes off like an old television
      pose(unit, [{ sx: 1.12, sy: 1.08, at: 0.14 }, { sx: 1.25, sy: 0.05, y: -0.4, at: 0.5, e: 'linear' }, { sx: 1.25, sy: 0.04, y: -0.4, at: 0.68, e: IN }, { sx: 0.01, sy: 0.03, y: -0.4 }], 460);
      fx.fly('twinkle', { x: s.x, y: s.y + s.w * 0.02, size: s.w * 0.9, tone: 'spark' }, [{ s: 0, o: 0 }, { sx: 1.5, sy: 0.3, at: 0.35 }, { s: 0.7, at: 0.6 }, { s: 0, r: 90, o: 0 }], { ms: 420, delay: 230 });
      sound('zap');
      return 480;
    },
    stone(unit, s, way) { // tips over, stiff as a board
      pose(unit, [{ r: -way * 9, at: 0.16 }, { r: way * 5, at: 0.3, e: IN }, { x: way * 0.18, y: -0.06, r: way * 86, at: 0.62, e: 'ease-out' }, { x: way * 0.2, y: -0.12, r: way * 78, at: 0.74, e: 'ease-in' }, { x: way * 0.2, y: -0.06, r: way * 88 }], 640);
      later(400, () => { fx.dust({ x: s.x + way * s.w * 0.35, y: s.foot }, s.w * 1.2, 5); shake(4); sound('thump'); });
      return 900;
    },
    sky(unit, s, way) { // a balloon that somebody has let go
      const up = (s.foot + s.w * 0.3) / s.w;
      pose(unit, [{ sx: 1.15, sy: 1.12, at: 0.14 }, { x: way * 0.5, y: -up * 0.3, r: way * 200, sx: 0.85, sy: 0.85, at: 0.36 }, { x: -way * 0.45, y: -up * 0.45, r: way * 390, sx: 0.65, sy: 0.65, at: 0.58 }, { x: way * 0.4, y: -up * 0.75, r: way * 620, sx: 0.45, sy: 0.45, at: 0.8 }, { x: way * 0.1, y: -up * 1.15, r: way * 860, sx: 0.2, sy: 0.2 }], 860, { e: 'ease-in-out' });
      for (let i = 0; i < 4; i++) fx.fly('gust', { x: s.x + (i % 2 ? 0.4 : -0.4) * s.w, y: s.y - (i * up * s.w) / 6, size: s.w * 0.3, wide: 1.5, tone: 'sky' }, [{ sx: i % 2 ? -0.5 : 0.5, sy: 0.5, o: 0 }, { sx: i % 2 ? -1 : 1, at: 0.4 }, { sx: i % 2 ? -1.1 : 1.1, sy: 1, y: 14, o: 0 }], { ms: 420, delay: 160 + i * 130 });
      sound('whoosh');
      return 860;
    },
    dark(unit, s) { // sinks into its own shadow. Only the eyes stay for a moment
      pose(unit, [{ sx: 1.05, sy: 0.93, at: 0.2, e: IN }, { sx: 0.82, sy: 0.05, y: 0.02 }], 520);
      fx.fly('pool', { x: s.x, y: s.foot - s.w * 0.02, size: s.w * 0.42, wide: 3.1, tone: 'dark', layer: 'back' }, [{ s: 0.3, o: 0 }, { s: 1, at: 0.35 }, { s: 1.05, at: 0.75 }, { s: 0.1 }], { ms: 980 });
      fx.fly('eyes', { x: s.x, y: s.foot - s.w * 0.06, size: s.w * 0.24, wide: 2 }, [{ s: 0.6, o: 0 }, { s: 1, at: 0.25 }, { s: 1, at: 0.6 }, { sx: 1.05, sy: 0.05, at: 0.7 }, { s: 1, at: 0.8 }, { sx: 1.1, sy: 0.02, o: 0 }], { ms: 620, delay: 430 });
      for (let i = 0; i < 4; i++) fx.fly('wisp', { x: s.x + fx.some(-0.4, 0.4) * s.w, y: s.foot - s.w * 0.1, size: s.w * 0.17, tone: 'dark' }, [{ s: 0.2, o: 0 }, { y: -s.w * 0.2, s: 1, at: 0.4 }, { y: -s.w * 0.55, s: 0.3, o: 0 }], { ms: 700, delay: 200 + i * 70 });
      sound('drain');
      return 540;
    },
  };
  // Whoever is hit much harder than needed flies, and that in the way of its type, too. Only every third one ends as a star on the horizon

  const BODY = 0.44; // so high above its feet is the middle of a body
  /** Somebody flies: `path(t)` says where the middle of its body is, in px from where it was, how far it has turned (r) and how large it is (k, or sx and sy). */
  function along(unit, s, path, ms, n = 14) {
    unit.node.style.zIndex = 30;
    pose(unit, Array.from({ length: n }, (_, i) => { const at = (i + 1) / n, { x, y, r = 0, k = 1, sx = k, sy = k } = path(at), a = (r * Math.PI) / 180; return { x: x / s.w - BODY * sy * Math.sin(a), y: y / s.w - BODY + BODY * sy * Math.cos(a), r, sx, sy, at }; }), ms, { e: 'linear' });
  }
  const slower = (t) => 1 - (1 - t) ** 2;
  /** `dx`, `dy`: from the middle of its body to the upper corner behind it. `foot`: down to the ground. */
  const FLIGHTS = {
    fire(unit, s, way, { dx, dy }) { // a comet, until nothing is left to burn
      const ms = 800, path = (t) => ({ x: dx * t, y: dy * slower(t), r: way * 620 * t, k: 1 - 0.72 * t }), lean = (Math.atan2(dy, dx) * 180) / Math.PI - 90;
      along(unit, s, (t) => (t > 0.99 ? { ...path(1), k: 0.02 } : path(t)), ms);
      for (let i = 0; i < 11; i++) {
        const { x, y, k } = path(i / 11), at = { x: s.x + x, y: s.y + y, layer: 'back' }, delay = (i / 11) * ms;
        fx.fly('flame', { ...at, size: s.w * 0.62 * k, tone: 'fire' }, [{ s: 0.5, r: lean, e: OUT }, { s: 1.1, r: lean, at: 0.3 }, { x: fx.some(-6, 6), y: 12, s: 0.2, r: lean, o: 0.2 }], { ms: 420, delay });
        if (i % 2) fx.fly('puff', { ...at, size: s.w * 0.4 * k, tone: 'smoke' }, [{ s: 0.3, o: 0 }, { s: 1, o: 0.9, at: 0.4 }, { y: -10, s: 1.3, o: 0 }], { ms: 620, delay: delay + 90 });
      }
      later(ms - 20, () => {
        const at = { x: s.x + dx, y: s.y + dy };
        fx.fly('puff', { ...at, size: s.w * 0.42, tone: 'smoke', layer: 'pops' }, [{ s: 0.2, e: OUT }, { s: 1, at: 0.4 }, { y: -8, s: 1.25, o: 0 }], { ms: 560 });
        for (let i = 0; i < 6; i++) fx.toss('ash', { ...at, size: s.w * fx.some(0.1, 0.17), tone: 'ash' }, { out: fx.some(-0.3, 0.3) * s.w, up: s.w * 0.12, fall: s.w * 0.9, turn: fx.some(-200, 200), ms: 900 });
        sound('pop');
      });
      sound('flame');
      return ms;
    },
    water(unit, s, way, { dx, dy, foot }) { // swells, bursts, and it rains
      const ms = 640, path = (t) => { const k = 1 + 0.55 * t * t, q = 0.09 * Math.sin(t * 19); return { x: dx * 0.3 * t, y: dy * 0.82 * slower(t), r: 7 * Math.sin(t * 13), sx: k * (1 + q), sy: k * (1 - q) }; };
      along(unit, s, (t) => (t > 0.99 ? { ...path(1), sx: 0.01, sy: 0.01 } : path(t)), ms, 20);
      later(ms - 30, () => {
        const at = { x: s.x + dx * 0.3, y: s.y + dy * 0.82 }, down = foot - dy * 0.82;
        fx.fly('splash', { ...at, size: s.w * 1.5, tone: 'water', layer: 'pops' }, [{ s: 0.35, e: OUT }, { s: 1.05, r: 14, at: 0.4 }, { s: 1.25, r: 22, o: 0 }], { ms: 380 });
        for (let i = 0; i < 16; i++) fx.fly('drop', { x: at.x + fx.some(-0.75, 0.75) * s.w, y: at.y + fx.some(-0.1, 0.25) * s.w, size: s.w * fx.some(0.11, 0.19), tone: 'water' }, [{ s: 0.4, e: 'cubic-bezier(.5, 0, .9, .6)' }, { y: down, sy: 1.25, at: 0.86, e: OUT }, { y: down, sx: 1.7, sy: 0.15, o: 0 }], { ms: fx.some(460, 640), delay: 40 + i * 22 });
        for (const k of [-0.5, 0.45, 0]) fx.fly('ring', { x: at.x + k * s.w, y: s.foot, size: s.w * 0.7, tone: 'water', layer: 'back' }, [{ sx: 0.2, sy: 0.06, o: 0 }, { sx: 0.7, sy: 0.2, o: 0.9, at: 0.4 }, { sx: 1.2, sy: 0.32, o: 0 }], { ms: 480, delay: 430 + 90 * Math.abs(k) });
        sound('splash');
      });
      sound('whoosh');
      return ms;
    },
    leaf(unit, s, way, { dx, dy, foot }) { // comes down again like the seed of a maple
      const ms = 1360, up = 0.24, k = 0.5, path = (t) => {
        if (t < up) { const u = slower(t / up); return { x: dx * 0.62 * u, y: dy * u, r: way * 300 * u, k: 1 - (1 - k) * u }; }
        const v = (t - up) / (1 - up);
        return { x: dx * 0.62 + s.w * 0.3 * Math.sin(v * 9) * way, y: dy + (foot - s.w * 0.12 - dy) * v, r: way * 300 + (way * 60 + 20 * Math.sin(v * 9)) * Math.min(1, v * 5), sx: k * Math.cos(v * 26), sy: k };
      };
      along(unit, s, path, ms, 46);
      for (let i = 0; i < 7; i++) fx.fly('leaf', { x: s.x + fx.some(-0.3, 0.3) * s.w, y: s.y + fx.some(-0.2, 0.2) * s.w, size: s.w * fx.some(0.12, 0.2), tone: 'leaf' }, [{ s: 0.4, e: OUT }, { x: way * fx.some(0.1, 0.6) * s.w, y: -fx.some(0.1, 0.5) * s.w, r: 200, at: 0.4 }, { x: way * fx.some(0.2, 0.8) * s.w, y: fx.some(0.1, 0.3) * s.w, r: 420, o: 0 }], { ms: 760, delay: i * 24 });
      later(ms - 20, () => {
        const at = { x: s.x + path(1).x, y: s.foot - s.w * 0.1 };
        for (let i = 0; i < 8; i++) fx.toss('leaf', { ...at, size: s.w * fx.some(0.12, 0.2), tone: 'leaf' }, { out: fx.some(-0.5, 0.5) * s.w, up: s.w * fx.some(0.15, 0.4), fall: s.w * 0.12, turn: fx.some(-300, 300), ms: 620 });
        fx.dust(at, s.w * 0.6, 2);
      });
      sound('leaves');
      return ms;
    },
    spark(unit, s, way, { dx, dy, foot }) { // from wall to wall like a pinball, until the light goes out
      const low = foot - s.w * 0.3, stops = [[0, 0], [dx, dy * 0.45], [dx * 0.45, dy], [dx * 0.12, dy * 0.35], [dx * 0.55, low], [dx, dy * 0.1], [dx * 0.6, dy * 0.75]], legs = stops.length - 1, leg = 118, ms = leg * legs;
      along(unit, s, (t) => {
        const n = Math.min(legs - 1, Math.floor(t * legs - 1e-6)), u = t * legs - n, [a, b] = [stops[n], stops[n + 1]];
        return { x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u, r: way * 1020 * t, k: t > 0.995 ? 0.02 : Math.max(0.5, 1 - 1.6 * t) };
      }, ms, legs * 4);
      stops.slice(1).forEach(([x, y], i) => later((i + 1) * leg, () => {
        const at = { x: s.x + x, y: s.y + y }, over = i === legs - 1;
        fx.fly('pow', { ...at, size: s.w * (over ? 0.8 : 0.55), tone: 'spark', layer: over ? 'pops' : 'back' }, [{ s: 0.4 }, { s: 1.1, r: 20, at: 0.4 }, { s: 0.6, r: 40, o: 0 }], { ms: 260 });
        for (let k = 0; k < 3; k++) fx.shoot('twinkle', { ...at, size: s.w * 0.15, tone: 'spark' }, fx.some(0, 6.3), 4, s.w * 0.42, { ms: 340, lean: 0, turn: 120 });
        if (over) fx.fly('puff', { ...at, size: s.w * 0.3, tone: 'smoke', layer: 'pops' }, [{ s: 0.2, o: 0 }, { y: -s.w * 0.1, s: 1, o: 0.9, at: 0.5 }, { y: -s.w * 0.3, s: 1.2, o: 0 }], { ms: 640, delay: 120 });
        sound(over ? 'pop' : 'clink');
      }));
      sound('zap');
      return ms;
    },
    stone(unit, s, way, { dy, foot }) { // nobody believes that a stone can fly. It cannot, either
      const x = clamp(s.x + way * s.w * 0.72, s.w * 0.42, arena.W - s.w * 0.42) - s.x, up = 300, stay = 80, down = 190, hit = up + stay + down, ms = hit + 170, far = 0.26, low = foot - s.w * 0.42;
      along(unit, s, (t) => {
        const now = t * ms;
        if (now < up) { const u = slower(now / up); return { x: x * 0.7 * u, y: dy * u, r: way * 340 * u, k: 1 - (1 - far) * u }; }
        if (now < up + stay) return { x: x * 0.7, y: dy, r: way * 340, k: far };
        if (now < hit) { const u = ((now - up - stay) / down) ** 2; return { x: x * (0.7 + 0.3 * u), y: dy + (low - dy) * u, r: way * (340 + 20 * u), k: far + (1 - far) * u }; }
        return now < hit + 85 ? { x, y: foot - s.w * 0.24, r: way * 360, sx: 1.3, sy: 0.55 } : { x, y: foot - s.w * 0.02, r: way * 360, sx: 1.1, sy: 0.02 };
      }, ms, 38);
      fx.fly('pool', { x: s.x + x, y: s.foot, size: s.w * 0.3, wide: 3.1, tone: 'dark', layer: 'back' }, [{ s: 0.1, o: 0 }, { s: 0.35, o: 0.35, at: 0.55 }, { s: 1, o: 0.6, at: 0.97 }, { s: 1, o: 0 }], { ms: hit });
      later(hit, () => {
        const at = { x: s.x + x, y: s.foot - s.w * 0.12 };
        shake(9); sound('thump'); sound('crunch');
        fx.fly('crack', { x: at.x, y: s.foot, size: s.w * 1.1, layer: 'back' }, [{ sx: 0.6, sy: 0.12 }, { sx: 1.15, sy: 0.3, at: 0.15 }, { sx: 1.15, sy: 0.3, at: 0.7 }, { sx: 1.15, sy: 0.3, o: 0 }], { ms: 760 });
        for (let i = 0; i < 13; i++) fx.toss(i % 2 ? 'chip' : 'chip2', { x: at.x + fx.some(-0.3, 0.3) * s.w, y: at.y, size: s.w * fx.some(0.12, 0.3), tone: 'stone' }, { out: fx.some(-0.7, 0.7) * s.w, up: s.w * fx.some(0.25, 0.75), fall: s.w * 0.12, turn: fx.some(-420, 420), ms: fx.some(520, 760), delay: 60, small: 0.8 });
        fx.dust({ x: at.x, y: s.foot }, s.w * 1.2, 6);
      });
      sound('whoosh');
      return ms;
    },
    sky(unit, s, way, { dx, dy }) { // round and round, wherever the wind goes
      const ms = 1080, path = (t) => { const R = s.w * 0.46 * (1 - 0.6 * t), a = t * Math.PI * 4; return { x: dx * t + way * R * Math.sin(a), y: dy * 0.95 * t - R * (1 - Math.cos(a)) * 0.8, r: way * 720 * t, k: 1 - 0.86 * t }; };
      along(unit, s, path, ms, 34);
      for (let i = 0; i < 6; i++) { const t = (i + 0.6) / 6.6, { x, y, k } = path(t); fx.fly('gust', { x: s.x + x, y: s.y + y + s.w * 0.12, size: s.w * 0.42 * k, wide: 1.5, tone: 'sky', layer: 'back' }, [{ sx: 0.4 * way, sy: 0.6, o: 0, e: OUT }, { x: way * 10, sx: 1.1 * way, sy: 1, at: 0.4 }, { x: way * 24, sx: 0.8 * way, sy: 0.9, o: 0 }], { ms: 520, delay: t * ms }); }
      fx.fly('swirl', { x: s.x, y: s.y, size: s.w * 1.05, tone: 'sky', layer: 'back' }, [{ s: 0.4, r: 0, e: OUT }, { s: 1.1, r: way * 260, at: 0.6 }, { s: 1.3, r: way * 420, o: 0 }], { ms: 560 });
      later(ms * 0.45, () => sound('whoosh'));
      later(ms - 30, () => { const { x, y } = path(1); fx.fly('puff', { x: s.x + x, y: s.y + y, size: s.w * 0.24, tone: 'sky', layer: 'pops' }, [{ s: 0.2 }, { s: 1, at: 0.4 }, { s: 1.3, o: 0 }], { ms: 360 }); });
      sound('whoosh');
      return ms;
    },
    dark(unit, s, way, { dx, dy }) { // a hole in the air is hungry
      const ms = 680, hole = { x: dx * 0.55, y: dy * 0.68 }, near = (s.w * 0.52) / (Math.hypot(hole.x, hole.y) || 1), lean = (Math.atan2(hole.x, -hole.y) * 180) / Math.PI;
      along(unit, s, (t) => {
        if (t < 0.62) { const u = slower(t / 0.62), q = (1 - near) * u; return { x: hole.x * q, y: hole.y * q, r: (way * 360 + lean) * u, sx: 1 - 0.35 * u, sy: 1 - 0.1 * u }; }
        const v = ((t - 0.62) / 0.38) ** 2, q = 1 - near * (1 - v);
        return { x: hole.x * q, y: hole.y * q, r: way * 360 + lean, sx: 0.65 * (1 - v) + 0.02, sy: 0.9 + 2 * v * (1 - v) - 0.88 * v };
      }, ms, 26);
      const at = { x: s.x + hole.x, y: s.y + hole.y }, open = [{ s: 0, e: BACK }, { s: 1, at: 0.16 }, { s: 1.06, at: 0.5 }, { s: 0.96, at: 0.62 }, { s: 1.18, at: 0.68 }, { s: 1, at: 0.74 }, { s: 1, at: 0.92, e: IN }, { s: 0 }];
      fx.fly('swirl', { ...at, size: s.w * 1.16, tone: 'dark', layer: 'back', z: 1 }, open.map((q, i) => ({ ...q, r: -way * 130 * i })), { ms: 1080, delay: 60 });
      fx.fly('pool', { ...at, size: s.w * 0.68, wide: 3.1, tone: 'dark', layer: 'back', z: 2 }, open.map(({ s: k, ...q }) => ({ ...q, sx: k * 0.33, sy: k })), { ms: 1080, delay: 60 });
      fx.fly('eyes', { ...at, size: s.w * 0.2, wide: 2, z: 3 }, [{ s: 0.8, o: 0 }, { s: 1, at: 0.25 }, { s: 1, at: 0.55 }, { sx: 1, sy: 0.05, at: 0.65 }, { s: 1, at: 0.76 }, { sx: 1, sy: 0.02, o: 0 }], { ms: 360, delay: ms + 10 });
      later(ms - 30, () => { sound('pop'); for (let i = 0; i < 5; i++) fx.shoot('wisp', { ...at, size: s.w * 0.17, tone: 'dark' }, fx.some(0, 6.3), s.w * 0.3, s.w * 0.8, { ms: 460, lean: 90 }); });
      sound('drain');
      return ms;
    },
    /** Over the horizon. Ting. */
    star(unit, s, way, { dx, dy }) {
      along(unit, s, (t) => ({ x: dx * t, y: dy * t - s.w * 1.3 * t * (1 - t), r: way * 900 * t, k: 1 - 0.95 * t }), 620, 10);
      later(700, () => { fx.fly('twinkle', { x: s.x + dx, y: s.y + dy, size: one() * 0.5, tone: 'plain', layer: 'pops', z: 9 }, [{ s: 0 }, { s: 1, r: 45, at: 0.35 }, { s: 0.6, r: 80, at: 0.6 }, { s: 0, r: 130 }], { ms: 420, still: 1 }); });
      sound('twinkle');
      return 700;
    },
  };
  let flown = 0, furious = false; // in this fight
  function away(unit, s, way) {
    const board = arena.boardOf(unit) ?? me, from = board === me ? arena.m.h : 0, x = clamp(s.x + way * arena.W * 0.4, s.w * 0.24, arena.W - s.w * 0.24), y = from + Math.max(26, arena.m.shelf + s.w * 0.1);
    flown += 1;
    return (flown % 3 ? FLIGHTS[unit.type] ?? FLIGHTS.stone : FLIGHTS.star)(unit, s, way, { dx: x - s.x, dy: Math.min(-s.w * 0.5, y - s.y), foot: s.foot - s.y });
  }
  const SITS = { x: 0, y: DOWN, r: -5, sx: 1.03, sy: 0.93 };
  /** Three stars go round the head of whoever is this large. */
  function seeStars(unit) {
    const { style } = unit.mark('dizzy'), { x, y, w } = unit.art.crown ?? { x: 0.5, y: 0.08, w: 0.5 }, wide = clamp(w, 0.3, 0.55), pc = (v) => `${(v * 100).toFixed(1)}%`;
    Object.assign(style, { left: pc(x - wide / 2), right: 'auto', width: pc(wide), top: pc(y - 0.03), height: pc(wide * 0.36) });
  }
  /** Something this large does not simply disappear: it staggers, draws breath once more, and sits down so that the ground shakes. Then it shuts its eyes, and stays there in peace. */
  function sink(unit, s) {
    unit.unmark('anger');
    unit.node.classList.remove('is-angry');
    arena.keep(unit);
    pose(unit, [
      { x: 0.03, r: 5, at: 0.09 }, { x: -0.025, r: -6, at: 0.21 }, { x: 0.02, r: 6, at: 0.33 }, { x: -0.01, r: -4, at: 0.44, e: OUT }, { x: 0, y: -0.035, r: 1, sx: 0.96, sy: 1.06, at: 0.58, e: IN },
      { y: 0.1, r: -3, sx: 1.12, sy: 0.8, at: 0.68, e: OUT }, { y: 0.06, r: -4, sx: 1, sy: 0.98, at: 0.8, e: 'ease-in-out' }, SITS,
    ], 1550, { e: 'ease-in-out' });
    sound('roar');
    for (const [delay, x, y] of [[0, -0.24, -0.16], [210, 0.22, 0.06], [420, -0.08, 0.2]]) later(delay, () => { fx.hit(unit.type, { x: s.x + x * s.w, y: s.y + y * s.w }, { size: one() * 0.8, weight: 0.5 }); shake(5); sound('boom'); });
    later(pace.calm ? 0 : 1000, () => arena.dent(unit));
    later(1050, () => {
      shake(17);
      sound('wham'); sound('quake');
      for (const k of [-0.5, -0.1, 0.35]) fx.dust({ x: s.x + k * s.w, y: s.foot }, s.w * 0.6, 6);
      for (let i = 0; i < 10; i++) fx.toss(i % 2 ? 'chip' : 'chip2', { x: s.x + fx.some(-0.45, 0.4) * s.w, y: s.foot, size: one() * fx.some(0.12, 0.22), tone: 'stone' }, { out: fx.some(-0.4, 0.4) * one(), up: one() * fx.some(0.5, 1.1), fall: 0, turn: fx.some(-400, 400) });
      lines.pets.flat().forEach((x, i) => hop(x, { high: 0.42, ms: 520, delay: i * 14 }));
    });
    later(pace.calm ? 0 : 1180, () => { unit.art.look(1.2); unit.art.sleep(pace.calm ? 0 : 260); });
    later(pace.calm ? 0 : 1330, () => { seeStars(unit); sound('snore'); });
    return 1700;
  }
  function fall(unit, by, end) {
    const s = spot(unit), way = unit.kind === 'wild' ? 1 : -1, flies = !unit.big && !pace.calm && -unit.hp / unit.most > 0.75;
    unit.running?.cancel();
    const ms = unit.big ? sink(unit, s) : flies ? away(unit, s, way) : (FALLS[unit.type] ?? FALLS.stone)(unit, s, way);
    if (unit.big) { unit.nums.style.opacity = 0; run(unit.nums, [{ opacity: 1 }, { opacity: 0 }], { duration: 260 }); unit.node.style.pointerEvents = 'none'; return; }
    if (end) { fx.fly('pow', { x: s.x, y: s.y, size: one() * 1.5, tone: unit.type, layer: 'back' }, [{ s: 0.3, e: OUT }, { s: 1.1, at: 0.3 }, { s: 1.05, at: 0.7 }, { s: 1.3, o: 0 }], { ms: 620, still: 1 }); sound('boom'); shake(8); }
    run(unit.nums, [{ opacity: 1 }, { opacity: 0 }], { duration: 200, delay: 120, fill: 'forwards' });
    run(unit.shadow, [{ opacity: 0.26 }, { opacity: 0 }], { duration: flies ? 200 : ms, fill: 'forwards' });
    unit.node.style.pointerEvents = 'none';
    later(pace.calm ? 380 : ms, () => arena.drop(unit));
  }

  // ---------------------------------------------------------------- before the first clash

  /** Everybody comes onto the board. */
  async function enter({ from, others }) {
    const [W, , left, top] = arena.room(), { m } = arena;
    flown = 0;
    furious = false;
    /** Pets stand where they stood in the camp, wild ones wait outside, the big one above. */
    const ready = (which) => {
      if (pace.calm) { arena.arrange(); return; }
      for (const [unit, at] of arena.plan()) {
        if (!which.includes(unit)) continue;
        const r = unit.kind === 'pet' && from?.(unit.u), side = unit.kind === 'pet' ? -1 : 1, i = lines.pets.concat(lines.foes).find((line) => line.includes(unit))?.indexOf(unit) ?? 0;
        if (unit.big) { arena.put(unit, { ...at, y: -unit.size * 0.1 }); unit.nums.style.opacity = 0; }
        else arena.put(unit, r?.width ? { ...at, x: r.left - left + r.width / 2, y: r.bottom - top, s: Math.max(0.2, r.width / unit.size) } : { ...at, x: side < 0 ? -unit.size * (0.7 + 0.35 * i) : W + unit.size * (0.7 + 0.35 * i) });
      }
    };
    const here = arena.everybody();
    ready(here);
    await pace.frame(); // that is one frame, and the rest is made ready behind it
    await others();
    if (arena.everybody().length > here.length) ready(arena.everybody().filter((x) => !here.includes(x)));
    say('The fight begins');
    sound('stampede');
    const all = moves(), giant = all.filter(([unit]) => unit.big), rest = all.filter(([unit]) => !unit.big).sort((a, b) => b[0].at.z - a[0].at.z);
    const last = glide(rest, { ms: 460, gap: 40, up: m.h * 0.16, land: (unit) => fx.dust({ x: unit.at.x, y: unit.at.y }, unit.size * unit.at.s, 2) });
    for (const [i, [unit]] of rest.entries()) run(unit.nums, [{ opacity: 0 }, { opacity: 0, offset: 0.75 }, { opacity: 1 }], { duration: 560 + i * 40 }); // while they run, their numbers would lie on each other
    const { rules } = kit.battle, boss = arena.lines.big, own = boss && WILD[boss.id].kind === 'boss';
    const signs = () => rules.flatMap((rule) => [el('i', { html: kit.ruleSign(rule) }), el('span', {}, kit.RULE[rule][0])]);
    await pace.frame();
    if (boss) { // it drops from the sky, and everybody jumps
      await wait(last * 0.8);
      glide(giant, { ms: 420, e: IN });
      await wait(pace.calm ? 100 : 400);
      const s = spot(boss);
      sound('wham'); shake(12);
      run(boss.nums, [{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], { duration: 300 });
      boss.nums.style.opacity = '';
      for (const k of [-0.35, 0.05, 0.4]) fx.dust({ x: s.x + k * s.w, y: s.foot }, s.w * 0.6, 4);
      pose(boss, [{ sx: 1.12, sy: 0.84, at: 0.18 }, { sx: 0.97, sy: 1.05, at: 0.45 }, {}], 420);
      lines.pets.flat().forEach((unit, i) => hop(unit, { high: 0.22, delay: i * 18 }));
      await wait(320);
    }
    if (own) {
      roar(boss);
      for (const rule of rules) later(300, () => sign(rule, 1.6, 800));
      await banner('is-boss', 1750, el('b', {}, nameOf(boss.id)), el('div', {}, signs()));
    } else if (rules.length) {
      if (!boss) await wait(last * 0.6);
      sound('bass');
      for (const rule of rules) sign(rule, 1.6, 800);
      await banner('is-rule', 1250, signs());
    } else await wait(boss ? 200 : last + 200);
    return null;
  }
  /** It shows who it is. Returns how long that takes. */
  function roar(boss) {
    const s = spot(boss);
    sound('roar');
    pose(boss, [{ x: 0.02, sx: 1.05, sy: 0.93, at: 0.2, e: IN }, { x: -0.03, y: -0.02, r: -4, sx: 0.98, sy: 1.08, at: 0.42 }, { x: -0.03, y: -0.02, r: -3, sx: 1, sy: 1.06, at: 0.78 }, {}], 950);
    later(280, () => { shake(9); for (let i = 0; i < 3; i++) fx.fly('ring', { x: s.x - s.w * 0.22, y: s.y - s.w * 0.12, size: s.w * 0.8, tone: 'plain', layer: 'back' }, [{ s: 0.3, o: 0.9, e: OUT }, { s: 2.1, o: 0 }], { ms: 700, delay: i * 130 }); });
    return 950;
  }

  const START = {
    async chili({ gives }) {
      for (const [i, unit] of units(gives).entries()) {
        const s = spot(unit);
        send('chili', { x: s.x - s.w * 0.7, y: s.y - s.w * 0.5 }, { x: s.x + s.w * 0.12, y: s.y - s.w * 0.02 }, { size: big(s) * 0.36, ms: 300, delay: i * 90, high: s.w * 0.2, spin: 200, to: 0.7 });
        due(300 + i * 90, () => { sound('flame'); hop(unit); for (let k = 0; k < 3; k++) fx.fly('flame', { x: s.x + s.w * 0.36, y: s.y - s.w * 0.06, size: s.w * 0.24, tone: 'fire' }, [{ s: 0.3, r: 70 }, { x: s.w * 0.26, s: 1, r: 86, at: 0.4 }, { x: s.w * 0.5, s: 0.4, r: 96, o: 0 }], { ms: 380, delay: k * 70 }); gain(gives.find((g) => g.to === unit.u)); });
      }
      await wait(720 + 90 * gives.length);
    },
    async howl({ by, gives }) {
      const p = U(by), s = spot(p);
      if (!s) return;
      const w = big(s);
      sound('howl');
      pose(p, [{ r: 4, sx: 1.06, sy: 0.92, at: 0.12 }, { r: -13, sx: 0.93, sy: 1.12, at: 0.32 }, { r: -15, sx: 0.92, sy: 1.14, at: 0.8 }, {}], 1000);
      fx.fly('moon', { x: s.x - w * 0.12, y: s.y - w * 0.28, size: w * 0.95, layer: 'back' }, [{ y: w * 0.25, s: 0.4, o: 0, e: OUT }, { s: 1, at: 0.3 }, { s: 1.04, at: 0.8 }, { s: 1.1, o: 0 }], { ms: 1050, still: 1 });
      for (let i = 0; i < 4; i++) fx.fly('wave', { x: s.x + w * 0.12, y: s.y - w * 0.34, size: w * 0.5, tone: 'water' }, [{ s: 0.3, r: 14, o: 0, e: OUT }, { s: 0.8, x: w * 0.03, y: -w * 0.1, r: 14, at: 0.3 }, { s: 2, x: w * 0.12, y: -w * 0.42, r: 14, o: 0 }], { ms: 640, delay: 240 + i * 150 });
      gives.forEach((g, i) => due(420 + i * 100, () => { const x = U(g.to); shine(x, 'water', 0, 620); if (x !== p) hop(x, { high: 0.12 }); gain(g); sound('charge'); }));
      await wait(760 + 100 * gives.length);
    },
    async charge({ by, gives }) { // over to the partner, along a wire of lightning
      const p = U(by), s = spot(p);
      if (!s) return;
      pose(p, [{ sx: 1.08, sy: 0.9, at: 0.3 }, { y: -0.08, sx: 0.95, sy: 1.08, at: 0.55 }, {}], 620);
      fx.around(5, (a) => fx.shoot('bolt', { x: s.x, y: s.y, size: big(s) * 0.26, tone: 'spark' }, a, s.w * 0.7, s.w * 0.15, { ms: 340, lean: 30 }));
      sound('charge');
      await wait(340);
      units(gives).forEach((x, i) => due(i * 110, () => { const b = spot(x); bolt(i ? spot(U(gives[i - 1].to)) : s, b, 'spark', 220); due(90, () => { sound('zap'); shine(x, 'spark'); stars(b, big(b), 'spark', 5); hop(x, { high: 0.1 }); gain(gives[i]); }); }));
      await wait(520 + 110 * gives.length);
    },
    /** Its tongue shoots at the one ahead and brings back whom it takes after from now on: a small picture that stays on it. */
    async mimic(step) {
      const p = U(step.by), of = U(step.of), a = spot(p), b = spot(of), like = kit.model(step), tone = PETS[like.id].type;
      if (!a) return;
      const mouth = { x: a.x + a.w * 0.26, y: a.y - a.w * 0.04 }, there = b ? { x: b.x - b.w * 0.16, y: b.y - b.w * 0.06 } : mouth, far = Math.hypot(there.x - mouth.x, there.y - mouth.y), turn = (Math.atan2(there.y - mouth.y, there.x - mouth.x) * 180) / Math.PI, size = one() * 0.17;
      if (!pace.calm) p.node.style.zIndex = 12;
      pose(p, [{ x: -0.07, r: -9, sx: 1.07, sy: 0.92, at: 0.18, e: IN }, { x: 0.08, r: 9, sx: 0.95, sy: 1.05, at: 0.32 }, { x: 0.05, r: 6, at: 0.5 }, { x: -0.04, r: -5, sx: 1.16, sy: 1.1, at: 0.72 }, {}], 780);
      fx.fly('tongue', { x: mouth.x + far / 2, y: mouth.y, size, wide: far / size, z: 7 }, [{ r: turn, sx: 0.02, e: OUT }, { r: turn, sx: 1, at: 0.36 }, { r: turn, sx: 1, at: 0.56, e: IN }, { r: turn, sx: 0.02 }], { ms: 420, delay: 140, still: 1, origin: [0, 0.5] });
      sound('whoosh');
      await wait(300);
      if (b) flinch(of, 0.12, 1);
      sound('pop');
      due(70, () => {
        p.wear(like);
        const face = p.marked('like') && p.mark('like'), s = p.size * p.at.s, from = { x: (there.x - (a.x - a.w * 0.3)) / s, y: (there.y - (a.y - a.w * 0.22)) / s }, own = p.node.classList.contains('is-first') ? 0.38 : 0.58; // its own size is what a translation in per cent counts in
        run(face, [{ transform: `translate(${((from.x / own) * 100).toFixed(0)}%, ${((from.y / own) * 100).toFixed(0)}%) scale(.8)`, easing: IN }, { transform: 'scale(1.5)', offset: 0.6 }, { transform: 'scale(1)' }], { duration: 360 });
      });
      later(290, () => { shine(p, tone, 0, 620); stars(a, big(a), tone, 6); sound('jelly'); if (p.at) p.node.style.zIndex = p.at.z; });
      await wait(480);
    },
    async dam({ by, gives }) { // a slap with the tail, and the two who stand in front stand behind a dam
      const p = U(by), s = spot(p);
      if (!s) return;
      pose(p, [{ r: -13, sx: 1.04, sy: 0.95, at: 0.24, e: IN }, { r: 7, sx: 1.14, sy: 0.82, at: 0.36 }, { y: -0.08, sx: 0.96, sy: 1.06, at: 0.6 }, {}], 640);
      later(210, () => { fx.dust({ x: s.x, y: s.foot }, s.w * 1.2, 4); shake(3); sound('thump'); });
      await wait(200);
      if (gives.length > 1 && kit.battle.relics[p.seat]?.includes('mega')) relic(p.seat, 'mega');
      for (const [i, g] of gives.entries()) {
        const to = U(g.to), b = spot(to);
        if (!b) continue;
        const w = Math.max(b.w, one() * 0.5);
        for (const [k, [x, y, r]] of [[0.3, 0.06, 3], [0.36, 0.2, -5], [0.29, 0.34, 4]].entries()) {
          const at = { x: b.x + x * b.w, y: b.foot - y * b.w };
          fx.fly('log', { ...at, size: w * 0.5, z: 5 + k }, [...arc(s, at, { spin: 400, till: 0.4 }), { sx: 1.08, sy: 0.84, r, at: 0.46 }, { s: 1, r, at: 0.54 }, { s: 1, r, at: 0.86 }, { s: 0.9, r, y: 4, o: 0 }], { ms: 950, delay: i * 40 + k * 60, still: 7 });
        }
        due(430 + i * 40, () => { hop(to, { high: 0.12 }); shine(to, 'heal'); gain(g); fx.dust({ x: b.x + b.w * 0.3, y: b.foot }, w * 0.8, 2); });
      }
      later(400, () => sound('clink')); later(440, () => sound('mend'));
      await wait(860);
    },
    async dazzle({ by, gives }) { // it opens its fan, and whoever has to look at it squints
      const p = U(by), s = spot(p);
      if (!s) return;
      const w = Math.min(big(s) * 1.25, s.foot * 0.95);
      pose(p, [{ sx: 1.06, sy: 0.92, at: 0.12, e: BACK }, { y: -0.04, sx: 0.96, sy: 1.08, at: 0.34 }, { sx: 1.03, sy: 1.03, at: 0.8 }, {}], 960);
      fx.fly('fan', { x: s.x, y: s.foot - w * 0.5, size: w, wide: 1.88, tone: 'sky', layer: 'back' }, [{ sx: 0.06, sy: 0.4, o: 0 }, { sx: 0.1, sy: 0.9, at: 0.12, e: BACK }, { s: 1, at: 0.36 }, { s: 1.04, at: 0.8, e: IN }, { sx: 0.06, sy: 0.7, o: 0 }], { ms: 980, still: 2, origin: [0.5, 0.94] });
      for (let i = 0; i < 2; i++) fx.fly('ring', { x: s.x, y: s.y, size: w, tone: 'sky', layer: 'back' }, [{ s: 0.4, o: 0, e: OUT }, { s: 0.9, o: 0.9, at: 0.15 }, { s: 5, o: 0 }], { ms: 720, delay: 300 + i * 140 });
      sound('cosmos');
      await wait(430);
      gives.forEach((g, i) => due(Math.min(i, 5) * 40, () => {
        const x = U(g.to), t = spot(x), e = x?.big ? { x: t.x - t.w * 0.16, y: t.y - t.w * 0.2, w: one() } : t && { x: t.x - t.w * 0.08, y: t.y - t.w * 0.08, w: t.w };
        if (!t) return;
        for (const side of [-1, 1]) fx.fly('twinkle', { x: e.x + side * e.w * 0.17, y: e.y, size: e.w * 0.34, tone: 'plain', z: 6 }, [{ s: 0.2, r: 0, e: OUT }, { s: 1.15, r: 30, at: 0.25 }, { s: 0.9, r: 50, at: 0.7 }, { s: 0, r: 90 }], { ms: 560, still: 1 });
        if (!x.big) flinch(x, 0.15, 1);
        gain(g);
      }));
      sound('twinkle');
      await wait(560);
    },
    async freeze({ by, who, hits: [h] }) {
      const p = U(by), e = U(who[0]), s = spot(p), t = spot(e);
      if (!s || !t) { if (e) { hurt(h); freeze(e); } return; }
      pose(p, [{ x: -0.08, r: -6, at: 0.3 }, { x: 0.1, r: 8, at: 0.55 }, {}], 560);
      for (let i = 0; i < 6; i++) send('shard', { x: s.x + s.w * 0.3, y: s.y }, { x: t.x + fx.some(-0.2, 0.2) * t.w, y: t.y + fx.some(-0.25, 0.25) * t.w }, { size: one() * fx.some(0.24, 0.36), ms: 270, delay: 160 + i * 32, high: one() * 0.12, spin: 500, from: 0.7 });
      sound('whoosh');
      await wait(430);
      hurt(h);
      freeze(e);
      sound('ice');
      fx.fly('flash', { x: t.x, y: t.y, size: e.big ? one() * 1.4 : t.w }, [{ s: 0.4 }, { s: 1.15, r: 20, at: 0.5 }, { s: 1.2, r: 30, o: 0 }], { ms: 300 });
      await wait(560);
    },
    async rocket({ by, hits }) {
      const p = U(by), s = spot(p);
      if (!s) { for (const h of hits) hurt(h); return; }
      pose(p, [{ sx: 1.08, sy: 0.88, at: 0.2 }, { y: -0.1, sx: 0.95, sy: 1.08, at: 0.45 }, {}], 480);
      const w = one();
      hits.forEach((h, i) => {
        const e = U(h.to), t = spot(e), to = e.big ? { x: t.x - t.w * 0.12 + i * 8, y: t.y - t.w * 0.22 } : t, high = Math.min(w * 1.05, Math.min(s.y, to.y) - 12);
        later(130 + i * 120, () => {
          sound('whoosh');
          const at = (k) => ({ x: (to.x - s.x) * k, y: (to.y - s.y + s.w * 0.3) * k - high * 4 * k * (1 - k) }), turn = (k) => { const a = at(Math.max(0, k - 0.02)), b = at(Math.min(1, k + 0.02)); return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 90; }, ts = [0, 0.15, 0.3, 0.45, 0.6, 0.8, 1];
          fx.fly('rocket', { x: s.x, y: s.y - s.w * 0.3, size: w * 0.34, tone: ['fire', 'spark', 'water'][i % 3], z: 7 }, ts.map((k) => ({ ...at(k), r: turn(k), s: k ? 1 : 0.4 })), { ms: 560 });
          for (let k = 1; k < 6; k++) { const q = at(k / 7); fx.fly('puff', { x: s.x + q.x, y: s.y - s.w * 0.3 + q.y, size: w * 0.15, tone: 'smoke', z: 1 }, [{ s: 0.5 }, { s: 1, at: 0.4 }, { s: 1.2, o: 0 }], { ms: 380, delay: (k / 7) * 560 }); }
          due(560, () => { const k = hurt(h, { at: e.big ? to : null }); sound('boom'); shake(3 + 4 * k); for (const [j, tone] of ['spark', 'fire', 'water', 'leaf'].entries()) fx.around(3, (a) => fx.shoot('ember', { x: to.x, y: to.y, size: w * 0.1, tone, z: 8 }, a + j * 0.5, w * 0.2, w * fx.some(0.55, 0.85), { ms: 560, lean: 0 })); });
        });
      });
      await wait(1130 + 120 * (hits.length - 1));
    },
    async pearl({ seat, who }) {
      const at = relic(seat, 'pearl');
      sound('bloom');
      units(who).forEach((unit, i) => { const s = spot(unit); send('pearl', at, s, { size: one() * 0.3, ms: 360, delay: 160 + i * 70, spin: 180 }); due(520 + i * 70, () => { unit.pearl++; unit.cover(); stars(s, big(s) * 0.8, 'sky', 4); hop(unit, { high: 0.08 }); sound('tick'); }); });
      await wait(700 + 70 * who.length);
    },
    /** The hook comes down, and whoever stood last flies to the front. */
    async rod({ seat, who, order }) {
      relic(seat, 'rod');
      const e = U(who[0]), s = spot(e);
      if (!s) return;
      const y = s.y - s.w * 0.45, line = y + 20;
      fx.fly('thread', { x: s.x + s.w * 0.02, y: line / 2 - 20, size: line, wide: 6 / line, z: 5 }, [{ y: -line, o: 1, e: OUT }, { y: 0, at: 0.4 }, { y: 0, at: 0.62, e: IN }, { y: -line, o: 0 }], { ms: 760 });
      fx.fly('hook', { x: s.x - one() * 0.09, y: y + one() * 0.06, size: one() * 0.42, z: 6 }, [{ y: -line, e: OUT }, { y: 0, at: 0.4 }, { y: 0, at: 0.62, e: IN }, { y: -line, o: 0 }], { ms: 760, still: 1 });
      sound('whoosh');
      await wait(380);
      flinch(e, 0.2, 1);
      await wait(100);
      relink(order);
      await yank([e]);
    },
    async lighthouse({ seat, who, order }) {
      const at = relic(seat, 'lighthouse'), all = units(who);
      mood('night');
      sound('lamp');
      for (const e of all) { const s = spot(e); beam(at, s, 900); shine(e, 'plain', 200, 800); }
      await wait(520);
      relink(order);
      await yank(all);
      mood(kit.lasting);
    },
  };
  /** Through the air to the front of their lines. There they sit, and see stars. */
  async function yank(list) {
    const all = moves(), high = all.filter(([unit]) => list.includes(unit));
    glide(all.filter((x) => !high.includes(x)), { ms: 360 });
    glide(high, { ms: 460, up: arena.m.h * 0.3 });
    for (const e of list) if (!high.some(([x]) => x === e)) hop(e, { high: 0.4, ms: 460 });
    await wait(450);
    for (const e of list) {
      const s = spot(e);
      e.mark('dizzy');
      fx.dust({ x: s.x, y: s.foot }, s.w, 4);
      pose(e, [{ sx: 1.18, sy: 0.78, at: 0.2 }, { sx: 0.96, sy: 1.05, at: 0.55 }, {}], 360);
    }
    sound('thump'); shake(5);
    await wait(420);
  }
  function freeze(e) {
    e.mark('ice');
    e.node.classList.add('is-frozen');
  }
  /** A cone of light from a lamp to somebody. */
  function beam(a, b, ms) {
    const far = Math.hypot(b.x - a.x, b.y - a.y), turn = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI, size = Math.max(b.w, one()) * 1.1;
    fx.fly('beam', { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, size, wide: far / size, layer: 'back' }, [{ r: turn - 12, o: 0, e: OUT }, { r: turn, o: 0.85, at: 0.25 }, { r: turn, o: 0.85, at: 0.8 }, { r: turn, o: 0 }], { ms, still: 1 });
  }

  // ---------------------------------------------------------------- the rule of the floor

  /** One beat before it acts: the sign trembles, the sky gets darker, and both can say it. */
  function omen(rule) {
    sign(rule, 1.45, 700);
    mood({ quake: 'storm', lightning: 'storm', whirl: 'rain', rain: 'rain' }[rule] ?? 'night');
    sound('bass');
  }
  const over = () => mood(kit.lasting);

  const RULE = {
    async lure({ order }) {
      mood('night');
      arena.land.moment('lure');
      sound('lamp');
      for (const b of [0, 1]) if (order.some((o) => o.board === b)) { const x = arena.together ? spot(lines.pets[b][0])?.x ?? arena.W * 0.2 : arena.W / 2, y = board(b) + arena.m.h * 0.56; fx.fly('glow', { x, y, size: one() * 1.3, tone: 'spark', layer: 'back' }, [{ s: 0.3, o: 0 }, { s: 1, at: 0.2 }, { s: 1.08, at: 0.8 }, { s: 0.4, o: 0 }], { ms: 1250, still: 1 }); fx.fly('lantern', { x, y: y - one() * 0.35, size: one() * 0.42, layer: 'back', z: 2 }, [{ y: -one() * 0.7, r: -14, o: 0, e: OUT }, { y: 0, r: 10, at: 0.25, e: 'ease-in-out' }, { y: 0, r: -8, at: 0.55, e: 'ease-in-out' }, { y: 0, r: 6, at: 0.8 }, { y: -one() * 0.7, o: 0 }], { ms: 1250, still: 1 }); }
      await wait(420);
      const last = new Set(order.map((o) => U(o.us[0])));
      relink(order);
      const all = moves();
      glide(all.filter(([unit]) => !last.has(unit)), { ms: 620 });
      glide(all.filter(([unit]) => last.has(unit)), { ms: 720, up: arena.m.h * 0.13, land: (unit) => pose(unit, [{ sx: 1.12, sy: 0.86, at: 0.4 }, {}], 220) });
      for (const unit of last) if (unit) for (let i = 0; i < 3; i++) { const s = spot(unit); fx.fly('twinkle', { x: s.x + (i - 1) * s.w * 0.2, y: s.y - s.w * 0.3, size: s.w * 0.16, tone: 'spark' }, [{ s: 0, o: 0 }, { s: 1, y: -8, at: 0.5 }, { s: 0, y: -26, o: 0 }], { ms: 560, delay: 240 + i * 110 }); }
      await wait(860);
      over();
    },
    async whirl({ order }) { // the whole line turns round
      arena.land.moment('whirl');
      sound('whoosh'); sound('splash');
      relink(order);
      const all = moves(), tail = new Set(order.map((o) => U(o.us.at(-1))));
      for (const o of order) {
        const list = o.us.map(U).filter(Boolean).map(spot), x = list.reduce((n, s) => n + s.x, 0) / list.length, y = Math.max(...list.map((s) => s.foot)), wide = Math.max(...list.map((s) => s.x + s.w / 2)) - Math.min(...list.map((s) => s.x - s.w / 2));
        fx.fly('swirl', { x, y: y - one() * 0.12, size: Math.max(one(), wide * 0.95), tone: 'water', layer: 'back' }, [{ sx: 0.4, sy: 0.12, o: 0, e: OUT }, { sx: 1, sy: 0.3, at: 0.25 }, { sx: 1.05, sy: 0.32, at: 0.75 }, { sx: 0.6, sy: 0.1, o: 0 }], { ms: 760, still: 1 });
        for (let i = 0; i < 5; i++) fx.toss('drop', { x: x + fx.some(-0.4, 0.4) * wide, y, size: one() * 0.13, tone: 'water' }, { out: fx.some(-0.3, 0.3) * one(), up: one() * fx.some(0.3, 0.6), fall: one() * 0.2, delay: i * 90 });
      }
      glide(all.filter(([unit]) => !tail.has(unit)), { ms: 620, up: (unit, a, b) => (a.s === b.s ? -4 : arena.m.h * 0.05), e: 'cubic-bezier(.5,0,.3,1)' });
      glide(all.filter(([unit]) => tail.has(unit)), { ms: 660, up: arena.m.h * 0.17, e: 'cubic-bezier(.5,0,.3,1)' });
      for (const unit of tail) if (unit) { pose(unit, [{ r: 180, at: 0.5 }, { r: 360 }], 640, { e: 'linear' }); later(650, () => { unit.now = null; unit.act.style.transform = unit.shadow.style.transform = ''; }); }
      await wait(720);
      over();
    },
    async shell({ who }) {
      arena.land.moment('shell');
      const all = units(who);
      all.forEach((unit, i) => { const s = spot(unit), w = unit.big ? one() * 1.3 : s.w, y = unit.big ? s.foot - s.w * 0.35 : s.y; fx.fly('shell', { x: s.x, y, size: w * 0.9, tone: 'leaf', z: 6 }, [{ y: -arena.m.h * 0.5, r: -30, o: 0, e: IN }, { y: 0, r: 0, at: 0.34 }, { sx: 1.12, sy: 0.88, y: w * 0.05, at: 0.44 }, { s: 1, at: 0.6, e: IN }, { x: unit.big ? 0 : w * 0.1, y: s.foot - y, s: 0.25, o: 0.3 }], { ms: 760, delay: i * 45, still: 3 }); later(260 + i * 45, () => pose(unit, [{ sx: 1.08, sy: 0.88, at: 0.3 }, {}], 240)); due(720 + i * 45, () => { unit.shell = Math.max(1, unit.shell); unit.cover(); }); });
      later(250, () => sound('guard')); later(420, () => sound('clink'));
      await wait(860 + 45 * all.length);
    },
    async eclipse() { // the land puts the moon before the sun, here it only gets dark
      const ms = arena.land.moment('eclipse') || 1100;
      sound('bass');
      await wait(Math.min(620, ms * 0.45));
      kit.stay('eclipse');
      sound('drain');
      arena.everybody().forEach((unit, i) => { if (!unit.big) flinch(unit, 0.1, i % 2 ? 1 : -1); });
      await wait(560);
    },
    async quake({ hits }) {
      arena.land.moment('quake');
      sound('quake');
      shake(14);
      later(220, () => shake(10));
      const all = [...new Set(hits.map((h) => U(h.to)))].filter(Boolean);
      for (let i = 0; i < 12; i++) fx.toss(i % 2 ? 'chip' : 'chip2', { x: arena.W * fx.some(0.05, 0.95), y: board(i % 2) + arena.m.h * 0.92, size: one() * fx.some(0.1, 0.2), tone: 'stone' }, { out: fx.some(-0.2, 0.2) * one(), up: one() * fx.some(0.5, 1), fall: 0, turn: fx.some(-400, 400), delay: fx.some(0, 220) });
      all.forEach((unit) => { if (!unit.big) hop(unit, { high: 0.26, ms: 420, delay: fx.some(0, 70) }); });
      await wait(300);
      group(hits, (unit, list) => list.forEach((h) => hurt(h, { quiet: true, still: true, small: true, at: unit.big ? { x: spot(unit).x - spot(unit).w * 0.2, y: spot(unit).y } : null })));
      sound('thump');
      await wait(560);
      over();
    },
    async rain({ gives }) { // over whoever waits
      arena.land.moment('rain');
      const all = units(gives), places = new Map();
      for (const unit of all) { const key = `${arena.boardOf(unit)}.${unit.kind}`; places.set(key, [...(places.get(key) ?? []), spot(unit)]); }
      sound('pour');
      for (const list of places.values()) {
        const x1 = Math.min(...list.map((s) => s.x - s.w / 2)), x2 = Math.max(...list.map((s) => s.x + s.w / 2)), w = Math.max(...list.map((s) => s.w)), y = Math.max(w * 0.3, Math.min(...list.map((s) => s.y - s.w * 0.75))), wide = x2 - x1;
        fx.fly('cloud', { x: (x1 + x2) / 2, y, size: w * 0.62, wide: clamp(wide / (w * 0.62), 1.2, 3.4), z: 6 }, [{ y: -w * 0.4, s: 0.5, o: 0, e: OUT }, { s: 1, at: 0.25 }, { s: 1.03, at: 0.8 }, { y: -w * 0.2, s: 0.9, o: 0 }], { ms: 720, still: 1 });
        for (let i = 0; i < 5 + 3 * list.length; i++) fx.fly('rain', { x: fx.some(x1, x2), y: y + w * 0.35, size: w * 0.3, z: 5 }, [{ s: 0.8, o: 0 }, { y: w * 0.12, at: 0.25 }, { x: -w * 0.07, y: w * 0.75, at: 0.9 }, { x: -w * 0.08, y: w * 0.8, o: 0 }], { ms: 260, delay: 90 + fx.some(0, 330) });
      }
      due(240, () => { gives.forEach((g, i) => gain(g, { delay: (i % 4) * 30 })); sound('mend'); });
      await wait(120);
    },
    async lightning({ hits }) { // looks for the strongest, and strikes
      const h = hits[0], to = U(h.to), t = spot(to);
      if (!t) return;
      const rest = arena.everybody().filter((unit) => unit !== to && unit.at.s > 0.9).sort((a, b) => a.atk - b.atk).slice(-2);
      for (const unit of [...rest, to]) {
        const s = spot(unit), at = unit.big ? { x: s.x - s.w * 0.1, y: s.y - s.w * 0.1 } : s;
        fx.fly('aim', { x: at.x, y: at.y, size: (unit.big ? one() * 1.2 : s.w) * 0.95, tone: 'spark', layer: 'pops', z: 3 }, [{ s: 1.5, r: -30, o: 0 }, { s: 1, r: 0, at: 0.4 }, { s: 0.95, r: 8, at: 0.85 }, { s: 0.9, o: 0 }], { ms: unit === to ? 460 : 190, still: unit === to ? 1 : false });
        bump(unit.sword, 1.5);
        sound('tick');
        await wait(unit === to ? 260 : 150);
      }
      const at = to.big ? { x: t.x - t.w * 0.1, y: t.y - t.w * 0.2 } : { x: t.x, y: t.y }, tall = Math.max(60, at.y + 30);
      arena.land.moment('lightning', { at: to.node });
      fx.fly('strike', { x: at.x, y: at.y - tall / 2, size: tall, wide: Math.min(0.5, (one() * 0.8) / tall), tone: 'spark', layer: 'pops', z: 8 }, [{ s: 1 }, { sx: -1, sy: 1, at: 0.3 }, { sx: 1.1, sy: 1, at: 0.5 }, { sx: 1.1, sy: 1, at: 0.75 }, { sx: 0.3, sy: 1, o: 0 }], { ms: 420, still: 0, origin: [0.5, 0] });
      fx.fly('blaze', { x: arena.W / 2, y: arena.H / 2, size: arena.H, wide: arena.W / arena.H, layer: 'back', z: 9 }, [{ o: 0.75 }, { o: 0.15, at: 0.3 }, { o: 0.5, at: 0.4 }, { o: 0 }], { ms: 420 });
      sound('thunder');
      hurt(h, { at: to.big ? at : null, quiet: true });
      shake(13);
      await pace.hold(90);
      await wait(560);
      over();
    },
    async hunt({ gives }) { // the moon opens its eye over whoever has beaten somebody
      for (const g of gives) {
        const unit = U(g.to), s = spot(unit);
        if (!s) continue;
        const w = unit.big ? one() * 1.2 : big(s), y = unit.big ? s.y - s.w * 0.3 : s.y;
        fx.fly('moon', { x: s.x, y: y - w * 0.12, size: w * 1.05, layer: 'back' }, [{ y: w * 0.3, s: 0.5, o: 0, e: OUT }, { s: 1, at: 0.35 }, { s: 1.03, at: 0.75 }, { s: 1.1, o: 0 }], { ms: 640, still: 1 });
        fx.fly('claws', { x: s.x, y, size: w * 0.8, tone: 'dark', z: 6 }, [{ s: 0.5, r: -24, o: 0, e: OUT }, { s: 1.1, r: 0, at: 0.3 }, { s: 1.12, r: 2, at: 0.6 }, { s: 1.2, o: 0 }], { ms: 420, delay: 60, still: 1 });
        pose(unit, [{ sx: 1.05, sy: 0.93, at: 0.25 }, { y: unit.big ? 0 : -0.08, r: unit.kind === 'wild' ? -5 : 5, sx: 1.04, sy: 1.08, at: 0.55 }, {}], 480);
        due(180, () => { gain(g); sound('slash'); });
      }
      arena.land.moment('hunt', { at: U(gives[0]?.to)?.node });
      await wait(430);
    },
  };
  /** The boss has roared: what that does to the boss itself. If nothing happens yet, there is a moment to read. */
  async function stronger({ rule, units: now = [], order = [], who = [] }) {
    if (![...now, ...order, ...who].length) await wait(650);
    const boss = arena.lines.big, s = spot(boss);
    if (rule === 'rebirth') {
      arena.land.moment('rebirth', { at: boss?.node });
      pose(boss, [{ sx: 1.05, sy: 0.9, at: 0.15 }, { sx: 0.7, sy: 0.12, at: 0.35 }, { sx: 0.7, sy: 0.1, at: 0.55, e: OUT }, { y: -0.1, sx: 1.06, sy: 1.12, at: 0.78 }, {}], 1500);
      fx.fly('ash', { x: s.x, y: s.foot - s.w * 0.12, size: s.w * 0.5, z: 5 }, [{ s: 0.3, o: 0 }, { s: 1, at: 0.4 }, { s: 1, at: 0.7 }, { s: 1.2, o: 0 }], { ms: 1100, delay: 200 });
      later(850, () => { flames(s, s.w * 0.9, 12); sound('flame'); sound('bloom'); shake(9); });
      await wait(1000);
    }
    if (rule === 'eclipse') {
      for (let i = 0; i < 3; i++) fx.fly('ring', { x: s.x, y: s.y, size: s.w * 0.9, tone: 'fire', layer: 'back' }, [{ s: 0.3, e: OUT }, { s: 1.8, o: 0 }], { ms: 700, delay: i * 140 });
      due(260, () => { flames(s, s.w * 0.9, 10); boss?.typed('fire'); bump(boss?.badge, 2.4); sound('flame'); });
      await wait(600);
    }
    for (const x of now) {
      const unit = U(x.u);
      if (!unit) continue;
      unit.atk = x.atk;
      if (unit.type !== x.type) unit.typed(x.type);
      if (x.hp > unit.hp && rule !== 'rebirth') await well(unit, x.hp); // the phoenix has got its share when it stands up again
      unit.hp = x.hp;
      unit.show();
    }
  }
  /** All its wounds are healed: it stands up straight in a warm light, and its bar fills itself up before everybody's eyes. */
  async function well(unit, hp) {
    const s = spot(unit), from = Math.max(0, unit.hp), many = 9;
    shine(unit, 'heal', 1100);
    pose(unit, [{ sx: 1.04, sy: 0.94, at: 0.2 }, { y: -0.02, sx: 0.98, sy: 1.07, at: 0.6 }, {}], 950);
    for (let i = 0; i < 10; i++) fx.fly('heart', { x: s.x + fx.some(-0.42, 0.42) * s.w, y: s.y + fx.some(0, 0.4) * s.w, size: one() * fx.some(0.14, 0.24), z: 6 }, [{ s: 0.2, o: 0, e: OUT }, { y: -s.w * 0.16, s: 1, at: 0.4 }, { y: -s.w * fx.some(0.35, 0.55), s: 0.7, o: 0 }], { ms: 720, delay: i * 55, still: i < 3 ? 1 : false });
    for (let i = 1; i < many; i++) due(90 * i, () => { unit.hp = Math.round(from + ((hp - from) * i) / many); unit.show(); });
    due(90 * many, () => { unit.hp = hp; unit.show(); bump(unit.heart, 1.6); });
    sound('grow');
    await wait(90 * many + 180);
  }
  function flames(s, w, many) { fx.around(many, (a, i) => fx.fly('flame', { x: s.x + Math.cos(a) * w * 0.32, y: s.foot - w * 0.08 - Math.abs(Math.sin(a)) * w * 0.1, size: w * fx.some(0.22, 0.36), tone: 'fire', z: 5 + (i % 2) }, [{ s: 0.3, y: 6 }, { s: 1.1, y: -w * 0.2, at: 0.4 }, { s: 0.4, y: -w * fx.some(0.5, 0.8), o: 0 }], { ms: fx.some(520, 760), delay: fx.some(0, 160), still: i < 3 ? 1 : false })); }

  // ---------------------------------------------------------------- what comes of a hit, of a fall

  const GAIN = {
    async warm({ gives }) { // it gets hotter with every hit
      for (const g of gives) { const unit = U(g.to), s = spot(unit); if (!s) continue; for (let i = 0; i < 4; i++) fx.fly('flame', { x: s.x + (i - 1.5) * s.w * 0.2, y: s.foot - s.w * 0.12, size: s.w * 0.26, tone: 'fire', layer: i % 2 ? 'front' : 'back' }, [{ s: 0.2, o: 0 }, { s: 1, y: -s.w * 0.12, at: 0.4 }, { s: 0.3, y: -s.w * 0.4, o: 0 }], { ms: 480, delay: i * 36, still: i === 1 ? 1 : false }); gain(g); }
      sound('flame');
      await wait(330);
    },
    async ink({ gives }) {
      for (const g of gives) { const unit = U(g.to), s = spot(unit); if (!s) continue; const w = unit.big ? one() : s.w, at = unit.big ? { x: s.x - s.w * 0.24, y: s.y - s.w * 0.12 } : { x: s.x - s.w * 0.06, y: s.y - s.w * 0.08 }; fx.fly('splat', { ...at, size: w * 0.52, z: 6 }, [{ s: 0.2, e: OUT }, { s: 1.15, r: 10, at: 0.2 }, { s: 1, r: 8, at: 0.65 }, { sx: 0.95, sy: 1.25, y: w * 0.08, o: 0 }], { ms: 680, still: 2 }); gain(g); }
      sound('splash');
      await wait(330);
    },
    /** They come with the clash itself, see `stir`. Only a page that has jumped into the middle of it shows them here. */
    async rev(step) { stir([step], lines.pets.flat()); await wait(330); },
    async shade(step) { stir([step], lines.pets.flat()); await wait(330); },
    async rally({ gives }) { // its last word: a flag goes up where it stood, and all the others catch fire
      const from = gapOf(gives[0].by) ?? spot(U(gives[0].to)), w = big(from), at = { x: from.x + w * 0.2, y: from.foot - w * 0.46 };
      fx.fly('flag', { ...at, size: w * 0.92, tone: 'fire', z: 4 }, [{ sx: 0.4, sy: 0.1, o: 0, e: BACK }, { s: 1, r: -5, at: 0.24 }, { s: 1, r: 6, sx: 0.94, at: 0.45, e: 'ease-in-out' }, { s: 1, r: -5, at: 0.66, e: 'ease-in-out' }, { s: 1, r: 3, at: 0.85 }, { sx: 0.5, sy: 0.2, o: 0 }], { ms: 820, still: 1, origin: [0.24, 0.96] });
      sound('flame');
      gives.forEach((g, i) => {
        const to = U(g.to), b = spot(to);
        if (!b) return;
        for (let k = 0; k < 2; k++) send('flame', { x: at.x + w * 0.2, y: at.y - w * 0.2 }, { x: b.x, y: b.y - b.w * 0.1 }, { size: one() * (0.24 - 0.07 * k), tone: 'fire', ms: 280, delay: 170 + i * 45 + k * 50, high: one() * 0.35, layer: 'front' });
        later(450 + i * 45, () => { hop(to, { high: 0.22 }); flames(b, b.w * 0.75, 4); shine(to, 'fire'); });
      });
      gainAll(gives, { delay: 450, gap: 45 });
      later(450, () => sound('cheer'));
      await wait(560 + 45 * (gives.length - 1));
    },
    async curl({ gives }) { // it rolls itself up like a pine cone, and mostly it rolls on to its new place
      for (const g of gives) {
        const unit = U(g.to);
        if (!spot(unit)) continue;
        unit.mark('ball', drawing('cone'));
        pose(unit, Array.from({ length: 10 }, (_, n) => { const at = (n + 1) / 10, a = at * Math.PI * 2, k = at < 1 ? 0.86 : 1; return { x: -BODY * k * Math.sin(a), y: BODY * k * (Math.cos(a) - 1), r: at * 360, sx: k, sy: k, at }; }), 320, { e: 'linear' }); // round its middle
        later(pace.calm ? 700 : 325, () => { unit.unmark('ball'); unit.now = null; unit.act.style.transform = unit.shadow.style.transform = ''; });
        due(200, () => { unit.shell++; unit.cover(); gain(g); bump(unit.heart, 1.5); sound('guard'); });
      }
      sound('leaves');
      await wait(330);
    },
    async feast({ gives }) { // swallows what has fallen
      for (const g of gives) {
        const unit = U(g.to), s = spot(unit);
        if (!s) continue;
        for (let i = 0; i < 6; i++) { const a = fx.some(-0.9, 0.9); fx.fly('wisp', { x: s.x + s.w * 0.2, y: s.y, size: s.w * 0.18, tone: 'dark' }, [{ x: Math.cos(a) * s.w * 1.1, y: Math.sin(a) * s.w * 0.7, s: 0.5, o: 0 }, { x: Math.cos(a) * s.w * 0.6, y: Math.sin(a) * s.w * 0.35, s: 1, at: 0.5, e: IN }, { s: 0.2 }], { ms: 380, delay: i * 40 }); }
        pose(unit, [{ sx: 0.94, sy: 1.08, r: 6, at: 0.35 }, { sx: 1.24, sy: 1.16, at: 0.66 }, { sx: 0.97, sy: 1.02, at: 0.84 }, {}], 720);
        due(430, () => { gain(g); sound('crunch'); });
      }
      sound('drain');
      await wait(700);
    },
    async fury({ gives }) { // it takes too long, and from now on they hit harder with every clash
      const angry = gives.map((g) => U(g.to)).filter(Boolean), first = !furious;
      furious = true;
      if (first) { // both should notice that something has begun
        say('The enemies lose their patience: they hit harder with every clash');
        mood('rage'); sound('roar'); shake(5);
        for (const unit of angry) pose(unit, [{ sx: 1.1, sy: 0.86, at: 0.14, e: OUT }, { y: -0.06, r: -5, sx: 0.95, sy: 1.13, at: 0.34 }, { y: -0.05, r: 4, sx: 0.96, sy: 1.11, at: 0.48 }, { y: -0.05, r: -4, sx: 0.96, sy: 1.11, at: 0.62 }, { sx: 1.08, sy: 0.92, at: 0.84 }, {}], 900, { delay: angry.indexOf(unit) * 30 });
        for (const line of lines.pets) line.forEach((unit, i) => flinch(unit, 0.15, -1));
      }
      for (const unit of angry) {
        const s = spot(unit), w = unit.big ? one() : s.w;
        if (!unit.marked('anger')) unit.mark('anger');
        for (const side of [-1, 1]) for (let i = 0; i < (first ? 3 : 1); i++) fx.fly('steam', { x: s.x + side * w * 0.3, y: s.y - w * 0.36, size: w * 0.26 }, [{ s: 0.3 }, { x: side * w * 0.2, y: -w * 0.1, s: 1, at: 0.5 }, { x: side * w * 0.4, y: -w * 0.2, s: 1.1, o: 0 }], { ms: 480, delay: i * 190 });
      }
      if (first) { await banner('is-foes', 1150, el('i', { html: drawing('anger') }), el('span', {}, 'They lose patience!')); mood(kit.lasting); }
      for (const g of gives) gain(g);
      sound('drain');
      await wait(first ? 420 : 300);
    },
  };

  const RISE = {
    async spore({ by, board: b, units: young, order }) {
      const old = young.map((x) => kit.arena.cast.get(x.u) ?? arena.make({ ...x, kind: 'pet', seat: kit.battle.lines[0].some((p) => p.u === by) ? 0 : 1 }));
      relink(order);
      await sprout(old, 'leaf', () => sound('leaves'));
      return b;
    },
    async split({ units: young, order }) {
      const two = young.map((x) => arena.make({ ...x, kind: 'wild', seat: -1 }));
      relink(order);
      await sprout(two, 'fire', () => sound('jelly'));
    },
    async rebirth({ units: [x], order, seat }) { await phoenix(x, order, seat, 'rebirth'); },
    async feather({ units: [x], order, seat }) { relic(seat, 'feather'); await phoenix(x, order, seat, 'feather'); },
  };
  /** Somebody new comes out of the ground. */
  async function sprout(list, tone, noise) {
    const plan = arena.plan();
    arena.mark();
    list.forEach((unit, i) => {
      arena.put(unit, plan.get(unit));
      const s = spot(unit);
      for (let k = 0; k < 7; k++) fx.toss(tone === 'leaf' ? 'leaf' : 'seed', { x: s.x, y: s.foot - s.w * 0.1, size: s.w * fx.some(0.13, 0.2), tone, z: 5 }, { out: fx.some(-0.7, 0.7) * s.w, up: s.w * fx.some(0.3, 0.6), fall: s.w * 0.12, turn: fx.some(-200, 200) });
      fx.dust({ x: s.x, y: s.foot }, s.w, 4);
      unit.act.style.transform = 'scale(0)';
      unit.now = { x: 0, y: 0, r: 0, sx: 0.1, sy: 0 };
      pose(unit, [{ sx: 0.8, sy: 1.25, y: -0.12, at: 0.4, e: 'ease-in-out' }, { sx: 1.14, sy: 0.86, at: 0.68 }, {}], 460, { delay: i * 90, e: OUT });
      if (pace.calm) unit.act.style.transform = '';
    });
    noise();
    glide(moves(), { ms: 300 });
    await wait(480 + 90 * (list.length - 1));
  }
  /** It rises from the ashes. */
  async function phoenix(x, order, seat, why) {
    const wild = seat < 0, gone = arena.cast.get(x.u);
    if (gone) arena.drop(gone);
    const base = kit.truth(x.u), unit = arena.make({ ...base, ...x, seat });
    if (base.big) lines.big = unit; else relink(order);
    arena.mark();
    arena.put(unit, arena.plan().get(unit));
    glide(moves(), { ms: 300 }); // the others make room
    const s = spot(unit), w = unit.big ? s.w * 0.8 : s.w;
    unit.act.style.transform = 'scale(0)';
    unit.nums.style.opacity = 0;
    fx.fly('ash', { x: s.x, y: s.foot - w * 0.16, size: w * 0.7, layer: 'back' }, [{ s: 0.3, o: 0, e: OUT }, { s: 1, at: 0.2 }, { s: 1.02, at: 0.7 }, { s: 0.6, o: 0 }], { ms: 900, still: 1 });
    if (why === 'feather') fx.fly('feather', { x: s.x, y: s.y, size: w * 0.45, tone: 'fire', z: 7 }, [{ x: -w * 0.3, y: -w * 1.1, r: -30, o: 0, e: 'ease-in-out' }, { x: w * 0.22, y: -w * 0.7, r: 24, at: 0.35, e: 'ease-in-out' }, { x: -w * 0.1, y: -w * 0.2, r: -14, at: 0.75 }, { y: w * 0.3, s: 0.4, o: 0 }], { ms: 560, still: 1 });
    else { sign('rebirth', 1.4, 600); arena.land.moment('rebirth', { at: unit.node }); }
    sound('bass');
    await wait(pace.calm ? 300 : why === 'feather' ? 520 : 360);
    flames(s, w * 1.1, 11);
    for (const side of [-1, 1]) for (let i = 0; i < 3; i++) fx.fly('flame', { x: s.x, y: s.y + w * 0.05, size: w * (0.6 - i * 0.12), tone: 'fire', layer: 'back', z: i }, [{ r: side * 20, s: 0.2, o: 0, e: OUT }, { x: side * w * (0.36 + i * 0.1), y: -w * (0.18 - i * 0.16), r: side * (42 + i * 24), s: 1.1, at: 0.35 }, { x: side * w * (0.4 + i * 0.1), y: -w * (0.2 - i * 0.16), r: side * (52 + i * 24), s: 1, at: 0.75 }, { r: side * 90, s: 0.5, o: 0 }], { ms: 760 });
    unit.now = { x: 0, y: 0.05, r: 0, sx: 0.3, sy: 0.02 };
    unit.act.style.transform = unit.nums.style.opacity = '';
    run(unit.nums, [{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
    pose(unit, [{ y: -0.24, sx: 0.96, sy: 1.12, at: 0.45, e: 'ease-in-out' }, { sx: 1.1, sy: 0.88, at: 0.8 }, {}], 640, { e: OUT });
    sound('flame'); sound('bloom');
    cheer((wild ? lines.foes : lines.pets).flat().filter((y) => y !== unit), 300);
    await wait(760);
  }

  const RELIC = {
    async torch({ gives, seat }) {
      const at = relic(seat, 'torch');
      for (const g of gives) { const unit = U(g.to), s = spot(unit); if (!s) continue; send('torch', gapOf(g.by) ?? at, { x: s.x - s.w * 0.1, y: s.y - s.w * 0.1 }, { size: big(s) * 0.42, ms: 360, spin: 360, high: one() * 0.5 }); due(350, () => { gain(g); hop(unit, { high: 0.12 }); flames(s, s.w * 0.7, 5); sound('flame'); }); }
      await wait(600);
    },
    async kite({ who, seat }) {
      const at = relic(seat, 'kite');
      for (const unit of units(who)) { const s = spot(unit); send('kite', at, { x: s.x - s.w * 0.4, y: s.y - s.w * 0.5 }, { size: big(s) * 0.42, ms: 360, high: one() * 0.2 }); later(350, () => { unit.mark('kite'); bump(unit.sword, 1.5); sound('leaves'); }); }
      await wait(480);
    },
    async whirlshell({ who, seat }) { // round and round until it sees stars: its next hit does not come
      const at = relic(seat, 'whirlshell'), unit = U(who[0]), s = spot(unit);
      if (!s) return;
      const w = unit.big ? s.w * 0.7 : s.w, turns = Array.from({ length: 16 }, (_, i) => { const q = (i + 1) / 16; return { sx: Math.cos(q * Math.PI * 4), sy: 1 + 0.06 * Math.sin(q * Math.PI), y: -0.05 * Math.sin(q * Math.PI), at: q }; });
      send('whirlshell', at, { x: s.x, y: s.y - s.w * 0.3 }, { size: big(s) * 0.4, ms: 300, high: one() * 0.35, spin: 360 });
      await wait(270);
      sound('splash'); sound('whoosh');
      fx.fly('swirl', { x: s.x, y: s.foot - w * 0.08, size: w * 1.35, tone: 'water', layer: 'back' }, [{ sx: 0.3, sy: 0.1, o: 0, e: OUT }, { sx: 1, sy: 0.32, at: 0.25 }, { sx: 1.1, sy: 0.34, at: 0.75 }, { sx: 0.4, sy: 0.1, o: 0 }], { ms: 700, still: 1 });
      for (let i = 0; i < 7; i++) fx.toss('drop', { x: s.x + fx.some(-0.4, 0.4) * w, y: s.foot, size: w * fx.some(0.1, 0.16), tone: 'water' }, { out: fx.some(-0.6, 0.6) * w, up: w * fx.some(0.3, 0.7), fall: w * 0.1, delay: i * 55 });
      pose(unit, unit.big ? [{ r: -9, sx: 0.94, at: 0.16 }, { r: 9, sx: 1.05, at: 0.36 }, { r: -8, sx: 0.94, at: 0.56 }, { r: 5, at: 0.78 }, {}] : turns, 620, { e: 'linear' });
      due(560, () => unit.mark('dizzy'));
      await wait(760);
    },
    async lavalamp({ hits, seat }) {
      const at = relic(seat, 'lavalamp');
      hits.forEach((h, i) => { const unit = U(h.to), t = spot(unit); if (!t) return; const to = unit.big ? { x: t.x - t.w * 0.2, y: t.y - t.w * 0.2 } : t; send('seed', at, to, { size: one() * 0.2, tone: 'fire', ms: 400, delay: i * 50, high: one() * 0.5, spin: 90 }); due(400 + i * 50, () => { hurt(h, { small: true, quiet: i > 0, at: unit.big ? to : null }); }); });
      await wait(640 + 50 * (hits.length - 1));
    },
    async jar({ hits, seat }) {
      const at = relic(seat, 'jar'), h = hits[0], unit = U(h.to), t = spot(unit);
      if (!t) return;
      const to = unit.big ? { x: t.x - t.w * 0.2, y: t.y - t.w * 0.2 } : t;
      sound('charge');
      await wait(240);
      bolt(at, to, 'spark', 300);
      sound('thunder');
      hurt(h, { quiet: true, at: unit.big ? to : null });
      shake(7);
      await wait(520);
    },
    async rockdrum({ hits, seat }) {
      const at = relic(seat, 'rockdrum');
      sound('quake');
      for (let i = 0; i < 3; i++) fx.fly('ring', { x: at.x, y: at.y, size: one(), tone: 'stone', layer: 'pops' }, [{ s: 0.2, e: OUT }, { s: 3.4, o: 0 }], { ms: 620, delay: i * 110 });
      await wait(260);
      shake(9);
      group(hits, (unit, list) => { if (!unit) return; if (!unit.big) hop(unit, { high: 0.24, ms: 360 }); list.forEach((h) => hurt(h, { small: true, quiet: true, still: !unit.big, at: unit.big ? { x: spot(unit).x - spot(unit).w * 0.15, y: spot(unit).y } : null })); });
      sound('thump');
      await wait(480);
    },
  };
  const gaps = new Map(); // where somebody has fallen, for what flies away from there
  const gapOf = (u) => gaps.get(u) ?? null;

  const TRICK = {
    async back({ by, who, order }) { // it takes somebody on its horns
      const e = U(by), list = units(who), s = spot(e);
      if (s) { pose(e, [{ x: 0.14, r: 9, sx: 1.05, sy: 0.92, at: 0.35, e: IN }, { x: -0.4, r: -14, sx: 1.1, sy: 0.95, at: 0.6, e: 'ease-out' }, {}], 520); sound('whoosh'); }
      await wait(300);
      sound('thump'); shake(6);
      relink(order);
      const all = moves();
      glide(all.filter(([unit]) => !list.includes(unit)), { ms: 420 });
      glide(all.filter(([unit]) => list.includes(unit)), { ms: 620, up: arena.m.h * 0.3, land: (unit) => { fx.dust({ x: unit.at.x, y: unit.at.y }, unit.size * unit.at.s, 3); sound('hit'); } });
      for (const unit of list) { pose(unit, [{ r: -200, at: 0.5 }, { r: -360 }], 600, { e: 'linear' }); later(610, () => { unit.now = null; unit.act.style.transform = unit.shadow.style.transform = ''; }); }
      await wait(700);
    },
    async regrow({ by, gives }) {
      const unit = U(by), s = spot(unit);
      if (!s) return;
      for (let i = 0; i < 6; i++) fx.fly('leaf', { x: s.x + fx.some(-0.4, 0.4) * s.w, y: s.foot - s.w * 0.06, size: s.w * 0.16, tone: 'leaf', layer: i % 2 ? 'front' : 'back' }, [{ s: 0.1, r: -60 }, { y: -s.w * 0.24, s: 1, r: 10, at: 0.5 }, { y: -s.w * 0.55, s: 0.5, r: 60, o: 0 }], { ms: 560, delay: i * 34, still: i < 2 ? 1 : false });
      pose(unit, [{ sx: 0.96, sy: 1.07, at: 0.4 }, {}], 420);
      gives.forEach((g) => gain(g, { delay: 120 }));
      sound('mend');
      await wait(440);
    },
  };

  // ---------------------------------------------------------------- together

  /** Everybody who helps does it at the same moment: notes and waves go over to the partner's first one. */
  async function help({ gives }) {
    hurry('help');
    const told = new Set();
    gives.forEach((g, i) => {
      const by = U(g.by), to = U(g.to), a = spot(by), b = spot(to), notes = g.atk > 0 && !g.hp;
      if (!b) return;
      if (a) {
        hop(by, { high: 0.2, delay: i * 60 });
        const seat = by.seat, loud = kit.battle.relics[seat]?.includes('mega');
        if (loud && !told.has(seat)) { told.add(seat); relic(seat, 'mega'); }
        for (let k = 0; k < 5; k++) send(notes ? 'note' : k === 2 ? 'heart' : 'drop', { x: a.x + (k - 2) * a.w * 0.12, y: a.y - a.w * 0.2 }, { x: b.x + (k - 2) * b.w * 0.13, y: b.y - b.w * (k % 2 ? 0.16 : 0.04) }, { size: one() * (k === 2 ? 0.34 : 0.2) * (loud ? 1.3 : 1), tone: notes ? 'spark' : k === 2 ? 'heal' : 'water', ms: 420, delay: 70 + i * 60 + k * 34, high: one() * 0.5, spin: notes ? 40 : 0, z: k === 2 ? 7 : 6 });
      }
      due(500 + i * 60, () => { shine(to, notes ? 'spark' : 'water'); gain(g); if (!i) sound(notes ? 'charge' : 'mend'); });
    });
    await wait(720 + 60 * (gives.length - 1));
  }

  /** The best moment of a split fight: whoever has finished comes over to the others, all of them, with noise and dust. */
  async function walk({ side, who, to, order }) {
    const list = units(who), mine = side === 'pets', seat = mine ? list[0]?.seat ?? 1 - to : -1;
    if (!list.length) return;
    if (mine) {
      say(seat === me ? 'Your pets go to help' : 'Help arrives');
      // First they all come together and are glad, then they run
      sound('cheer');
      banner(seat === me ? 'is-mine' : 'is-theirs', 1900, el('span', {}, seat === me ? 'Here we come!' : `${nameFor(seat)} comes to help!`));
      glide(arena.gather(list, 1 - to), { ms: 340, gap: 30, up: arena.m.h * 0.1 });
      await wait(400);
      list.forEach((unit, i) => hop(unit, { high: 0.26, ms: 340, delay: i * 45 }));
      await wait(330 + 45 * (list.length - 1));
    } else {
      const whom = to === me ? 'you' : nameFor(to);
      say('They go over');
      banner('is-foes', 1150, el('span', {}, `They all go for ${whom}!`));
      mood('rage');
      sound('bass');
      list.forEach((unit, i) => pose(unit, [{ sx: 1.07, sy: 0.93, at: 0.3 }, { y: -0.05, sx: 0.97, sy: 1.08, at: 0.6 }, {}], 420, { delay: i * 60 }));
      await wait(460);
    }
    // They stamp on the spot, then they jump
    sound('stampede');
    list.forEach((unit, i) => { const s = spot(unit); pose(unit, [{ x: -0.04, r: -8, sx: 1.05, sy: 0.92, at: 0.25 }, { x: 0.03, r: 6, at: 0.5 }, { x: -0.03, r: -6, at: 0.75 }, { sx: 1.14, sy: 0.8 }], 300, { delay: i * 40 }); fx.dust({ x: s.x, y: s.foot }, s.w, 4); });
    lines[side][1 - to] = [];
    relink(order);
    const all = moves(), room = all.filter(([unit]) => !list.includes(unit)), over2 = all.filter(([unit]) => list.includes(unit));
    glide(room, { ms: 420 });
    await wait(320);
    for (const [unit] of over2) unit.node.style.zIndex = 20;
    glide(over2, {
      ms: 520, gap: 130, up: arena.m.h * 0.24,
      land: (unit) => { const s = spot(unit); unit.now = null; pose(unit, [{ sx: 1.2, sy: 0.76, at: 0.3 }, { sx: 0.95, sy: 1.08, at: 0.62 }, {}], 320); fx.dust({ x: s.x, y: s.foot }, s.w * 1.2, 5); shake(3 + 5 * unit.at.s); sound('thump'); },
    });
    over2.forEach(([unit], i) => { pose(unit, [{ r: mine ? 14 : -14, sx: 0.96, sy: 1.08, at: 0.4 }, { r: mine ? -6 : 6, at: 0.85 }, {}], 520, { delay: i * 130 }); });
    await wait(520 + 130 * (over2.length - 1) + 60);
    for (const [unit] of over2) if (unit.at) unit.node.style.zIndex = unit.at.z;
    if (mine) { cheer(lines.pets[to]); const s = spot(lines.pets[to][0]); if (s) stars({ x: s.x, y: s.y - s.w * 0.2 }, one(), 'plain', 8); } else mood(kit.lasting);
    await wait(mine ? 420 : 260);
  }

  /**
   * A boss has lost half of its health: it roars, everybody ducks, its sign grows, and one sentence says what is different from now on. Nobody has a break
   * to read that, so it stays while the fight goes on, and just as long at double speed.
   */
  async function rage({ who }) {
    const boss = U(who[0]);
    if (!boss) return;
    const s = spot(boss), { rule } = WILD[boss.id], text = angryLine(rule, 'Now');
    say(`${nameOf(boss.id)}: ${text}`);
    mood('rage');
    boss.node.classList.add('is-angry');
    boss.mark('anger');
    kit.roared();
    lines.pets.flat().forEach((unit) => pose(unit, [{ x: -0.06, r: -6, sx: 1.06, sy: 0.88, at: 0.35 }, { x: -0.04, r: -4, sx: 1.05, sy: 0.9, at: 0.8 }, {}], 720, { delay: 160 }));
    for (let i = 0; i < 4; i++) fx.fly('steam', { x: s.x - s.w * 0.22, y: s.y - s.w * 0.3, size: s.w * 0.2 }, [{ s: 0.3 }, { x: (i % 2 ? 1 : -1) * s.w * 0.2, y: -s.w * 0.1, s: 1, at: 0.5 }, { x: (i % 2 ? 1 : -1) * s.w * 0.34, y: -s.w * 0.2, s: 1.1, o: 0 }], { ms: 520, delay: 120 + i * 130 });
    later(200, () => { sound('bass'); sign(rule, 1.8, 900); plate('is-now', READ_MS * pace.rate, arena.aside(), el('i', { html: kit.ruleSign(rule) }), el('span', {}, text)); });
    await wait(roar(boss) - 100);
    mood(kit.lasting);
  }

  // ---------------------------------------------------------------- the last word

  /** A word as large as there is room for, see `arena.clearing`. `high`: at most. `line`: what stands below it. It is gone after `ms`. Returns where it stands. */
  function call(text, { room, high, ms, cls = '', slam = true, line = null }) {
    const part = line ? 1.75 : 1.15, word = lettered({ run }, text, { room: room.wide, high: Math.min(high, ((room.y1 - room.y0) / part) * 0.94), cls: 'pmb-word__big', slam }), tall = word.size * part;
    const x = room.x, y = clamp(room.aim, room.y0 + tall / 2, Math.max(room.y0, room.y1 - tall / 2)), node = el('div', { class: `pmb-word ${cls}`, 'aria-hidden': 'true', style: { left: `${x}px`, top: `${y}px` } }, word.node, line);
    arena.shout.append(node);
    word.play(slam ? 0 : 120);
    if (line) run(line, [{ transform: 'translateY(60%) scale(.6)', opacity: 0 }, { transform: 'translateY(-8%) scale(1.05)', opacity: 1, offset: 0.7 }, { transform: 'none' }], { duration: 300, delay: 520, fill: 'backwards', easing: 'ease-out' });
    const mid = 'translate(-50%, -50%)', gone = run(node, [{ transform: mid, opacity: 1 }, { transform: mid, opacity: 1, offset: 1 - 190 / ms, easing: 'ease-in' }, { transform: `${mid} scale(${slam ? 1.14 : 1})`, opacity: 0 }], { duration: ms, fill: 'both' });
    if (gone) gone.finished.then(() => node.remove(), () => node.remove()); else later(ms + 500, () => node.remove());
    return { x, y, size: word.size };
  }
  const ribbon = (seat, text) => el('span', { class: `pmb-word__line ${seat === me ? 'is-mine' : seat === null ? '' : 'is-theirs'}` }, text);

  async function end(won) {
    say(won ? 'You have won' : 'They were stronger');
    return won ? victory() : comfort();
  }
  /** The teams come together and jump for joy, and one word says it for both. After a boss everything is larger, and whoever landed the last blow is in the middle. */
  async function victory() {
    const { hero, left, fell, last } = kit.story(), boss = arena.guest, back = kit.reunite(hero?.u), plan = arena.plan(), all = [...plan.keys()], star = hero && U(hero.u);
    for (const [i, unit] of back.entries()) { const at = plan.get(unit); arena.put(unit, pace.calm ? at : { ...at, x: i % 2 ? arena.W + unit.size * at.s : -unit.size * at.s }); }
    glide([...plan], { ms: arena.together ? 560 : 460, gap: 30, up: arena.m.h * (arena.together ? 0.24 : 0.14) });
    await wait(boss ? 200 : 120);
    let text = 'Victory!', line = null;
    if (boss) { if (last) text = 'You did it!'; if (hero) line = ribbon(hero.seat, `${hero.seat === me ? 'Your' : `${nameFor(hero.seat)}’s`} ${nameOf(hero.id, hero.form)} landed the last blow`); }
    else if (!fell) { text = 'Perfect!'; line = ribbon(null, 'Nobody has fallen'); }
    else if (left.length === 1 && all.length > 3) { text = 'Phew!'; line = ribbon(left[0].seat, `Only ${nameOf(left[0].id, left[0].form)} was left`); }
    const ms = boss ? 2350 : line ? 1750 : 1500, room = arena.clearing(), at = call(text, { room, high: boss ? 230 : Math.min(150, arena.H * 0.17), ms, cls: boss ? 'is-grand' : '', line });
    sound(boss ? 'glory' : 'cheer');
    if (boss) later(450, () => sound('cheer'));
    later(200, () => shake(boss ? 11 : 6));
    const far = Math.max(at.size * 5.4, arena.m.h * 0.9);
    fx.fly('rays', { x: at.x, y: at.y, size: far, tone: 'plain', layer: 'back' }, [{ s: 0.15, o: 0, e: OUT }, { s: 1, r: 12, o: 0.85, at: 0.16 }, { s: 1.05, r: 42, o: 0.85, at: 0.82 }, { s: 1.25, r: 52, o: 0 }], { ms: ms + 100, still: 1 });
    const tones = ['fire', 'water', 'leaf', 'spark', 'sky', 'dark'], bit = (i) => (i % 3 ? 'petal' : 'twinkle');
    for (let i = 0; i < 26; i++) fx.fly(bit(i), { x: arena.W * fx.some(0.05, 0.95), y: -10, size: one() * fx.some(0.08, 0.14), tone: tones[i % 6], layer: 'pops' }, [{ r: 0, e: 'linear' }, { x: fx.some(-40, 40), y: arena.H * 0.55, r: fx.some(-300, 300), at: 0.55 }, { x: fx.some(-60, 60), y: arena.H * 1.05, r: fx.some(-600, 600) }], { ms: fx.some(1300, 1900), delay: fx.some(0, 350) });
    for (const side of [-1, 1]) for (let i = 0; i < (boss ? 16 : 7); i++) { // out of both lower corners
      const up = arena.H * fx.some(0.45, 0.85), out = -side * arena.W * fx.some(0.08, 0.55);
      fx.fly(bit(i), { x: side < 0 ? 0 : arena.W, y: arena.H, size: one() * fx.some(0.09, 0.16), tone: tones[(i + 3) % 6], layer: 'pops' }, [{ s: 0.6, e: OUT }, { x: out * 0.7, y: -up, r: fx.some(-300, 300), at: 0.42, e: 'ease-in' }, { x: out, y: -up * 0.35, r: fx.some(-700, 700), at: 0.86 }, { x: out * 1.05, y: -up * 0.1, r: 900, o: 0 }], { ms: fx.some(1150, 1700), delay: 160 + i * (boss ? 26 : 34) });
    }
    all.forEach((unit, i) => { for (let k = 0; k < (boss ? 4 : 3); k++) later(80 + k * 440 + (i % 4) * 70, () => { if (unit !== star || k !== 1) hop(unit, { high: 0.24 + 0.09 * ((i + k) % 3), ms: 400 }); }); });
    if (star) later(520, () => { // the one who did it turns a somersault
      const s = spot(star);
      shine(star, 'plain', 900);
      pose(star, [{ sx: 1.16, sy: 0.8, at: 0.14 }, { y: -0.62, r: 0, sx: 0.94, sy: 1.08, at: 0.34, e: 'ease-in-out' }, { y: -0.62, r: 360, at: 0.68, e: IN }, { y: 0, r: 360, sx: 1.16, sy: 0.82, at: 0.84 }, { r: 360 }], 780);
      later(790, () => { star.now = null; star.act.style.transform = ''; });
      stars({ x: s.x, y: s.y - s.w * 0.3 }, one(), 'plain', 8);
    });
    await wait(ms - 150);
  }
  /** A plaster on the forehead. */
  function patch(unit) { const [l, t, r, b] = unit.art.solid ?? [0.1, 0.1, 0.9, 0.95]; Object.assign(unit.mark('plaster').style, { left: `${((l + 0.6 * (r - l)) * 100 - 12).toFixed(1)}%`, top: `${((t + 0.3 * (b - t)) * 100 - 12).toFixed(1)}%` }); }
  /** Nobody laughs at them. It gets dark and warm, everybody comes home tired, with a plaster, and tomorrow is another day. */
  async function comfort() {
    const { share } = kit.story(), back = kit.regroup(), plan = arena.plan();
    mood('dusk');
    sound('passer');
    for (const unit of back) { const at = plan.get(unit); arena.put(unit, pace.calm ? at : { ...at, x: at.x - arena.W * 0.5 - unit.size * at.s }); unit.art.ready.then(() => patch(unit)); }
    glide(back.map((unit) => [unit, plan.get(unit)]), { ms: 900, gap: 70, up: arena.m.h * 0.02, e: 'ease-out' });
    back.forEach((unit, i) => { for (let k = 0; k < 3; k++) later(i * 70 + k * 290, () => pose(unit, [{ r: k % 2 ? -3 : 5, y: -0.015, at: 0.5 }, { r: 3, sx: 1.03, sy: 0.95 }], 280, { e: 'ease-in-out' })); });
    // Above a big one, else on the lower board: under the ledge on which the small ones stand, above the heads of the others
    const { say: spare, h, tall, shelf, wait: small, strip, one: large } = arena.m, y0 = spare.up ? spare.y - h * 0.34 : tall ? h + shelf + small * 1.2 : spare.y, y1 = spare.up ? spare.y : tall ? Math.max(y0 + h * 0.12, h * 1.985 - strip - large) : y0 + h * 0.3;
    await wait(350);
    call(share <= 0.2 ? 'So close!' : 'Next time!', { room: { x: spare.x, aim: (y0 + y1) / 2, y0, y1, wide: spare.wide }, high: Math.min(76, arena.H * 0.1), ms: 1500, cls: 'is-quiet', slam: false });
    later(420, () => sound('mend'));
    await wait(1500);
  }

  return {
    ready, duck, block, brace, floe, crack, pearl, missed, follow, soar, dive, stir, leap, omen, enter, help, walk, roar: rage, end,
    /** A beaten boss, for whoever has not seen how it came to that. */
    patch,
    seat(unit) { pose(unit, [SITS], 1); arena.dent(unit); unit.art.look(1.2); unit.art.sleep(); seeStars(unit); unit.nums.style.opacity = 0; unit.node.style.pointerEvents = 'none'; },
    fall(unit, by, last) { const s = spot(unit); if (s) { gaps.set(unit.u, s); fall(unit, by, last); } else arena.drop(unit); },
    async evening({ gives }) { // at home, under the moon
      const list = gives.filter((g) => U(g.to));
      if (!list.length) return;
      mood('night');
      sound('cosmos');
      fx.fly('moon', { x: arena.W / 2, y: arena.H * 0.13, size: clamp(arena.m.h * 0.24, 40, 110), layer: 'back' }, [{ y: 40, s: 0.6, o: 0, e: OUT }, { s: 1, at: 0.3 }, { s: 1, at: 0.8 }, { y: -14, o: 0 }], { ms: 1050 + 70 * list.length, still: 1 });
      list.forEach((g, i) => { const by = U(g.by), to = U(g.to), s = spot(to); if (by && by !== to) send('twinkle', spot(by), s, { size: one() * 0.24, ms: 320, delay: i * 80, spin: 200 }); due(330 + i * 80, () => { shine(to, 'spark'); stars(s, big(s) * 0.8, 'spark', 4); hop(to, { high: 0.1 }); gain(g); }); });
      later(330, () => sound('mend'));
      await wait(860 + 80 * list.length);
      mood(kit.lasting);
    },
    async start(step) {
      const key = step.key ?? step.relic;
      hurry(`start.${key}`);
      await (START[key] ?? other)(step);
    },
    async rule(step) {
      if (!step.angry) say(kit.RULE[step.rule]?.[0] ?? '');
      else { await stronger(step); if (!step.order?.length && !step.who?.length) return; }
      hurry(`rule.${step.rule}`);
      if (step.rule !== 'hunt' && step.rule !== 'shell') sign(step.rule, 1.4, 600);
      await (RULE[step.rule] ?? other)(step);
      const { every } = kit.ruled(step.rule);
      if (every) arena.rules.get(step.rule)?.pips(0);
    },
    async gain(step) { hurry(`gain.${step.key}`); await (GAIN[step.key] ?? other)(step); },
    /** It would have fallen, but it has more than one life, or a friend who does not let it go. */
    async stays(step) {
      const { key, who } = step;
      if (key === 'guard') { await guard(step); return; }
      for (const unit of units(who)) {
        const s = spot(unit);
        unit.hp = 1;
        fx.fly('ghost', { x: s.x + s.w * 0.3, y: s.y, size: s.w * 0.62, layer: 'pops' }, [{ x: -s.w * 0.3, y: s.w * 0.2, s: 0.4, o: 0, e: OUT }, { y: -s.w * 0.22, s: 1, r: 8, at: 0.32 }, { y: -s.w * 0.26, s: 1, r: -8, at: 0.6, e: IN }, { x: -s.w * 0.3, y: s.w * 0.15, s: 0.4, o: 0.2 }], { ms: 760, still: 1 });
        pose(unit, [{ r: -60, y: 0.02, at: 0.25 }, { r: -66, at: 0.6, e: OUT }, { r: 6, y: -0.18, at: 0.82 }, {}], 900);
        due(650, () => { unit.show(); bump(unit.heart, 1.8); shine(unit, 'dark'); sound('mend'); });
      }
      sound('ghost');
      await wait(900);
    },
    async boom({ by, hits }) { // one last idea
      const s = gapOf(by) ?? { x: arena.W * 0.3, y: arena.H / 2, foot: arena.H / 2, w: one() }, w = one();
      fx.fly('bomb', { x: s.x, y: s.foot - w * 0.25, size: w * 0.55, z: 7 }, [{ s: 0.3, e: OUT }, { s: 1, at: 0.25 }, { s: 0.92, at: 0.45 }, { s: 1.12, at: 0.65 }, { s: 0.95, at: 0.82 }, { s: 1.45, o: 0.9 }], { ms: 520, still: 1 });
      sound('tick');
      await wait(500);
      sound('boom'); sound('wham');
      fx.hit('fire', { x: s.x, y: s.foot - w * 0.3 }, { size: w * 1.6, weight: 1, strong: false });
      shake(13);
      for (const h of hits) { const t = spot(U(h.to)); if (t) for (let i = 0; i < 3; i++) send('ember', { x: s.x, y: s.y }, { x: t.x + (i - 1) * 10 - (U(h.to).big ? t.w * 0.2 : 0), y: t.y }, { size: w * 0.18, tone: 'fire', ms: 260, delay: i * 30, spin: 300, high: w * 0.3 }); }
      await wait(270);
      for (const h of hits) { const unit = U(h.to), t = spot(unit); hurt(h, { at: unit?.big ? { x: t.x - t.w * 0.2, y: t.y + (hits.indexOf(h) ? 0.1 : -0.1) * t.w } : null }); await wait(130); }
      await wait(420);
    },
    /** Each head of a dog that can guard gets a picture of its own. Until it is there, or without one, a head of fire stands in. */
    async heads(list) {
      for (const { id, form } of list) if (PETS[id]?.can.guard) for (const [nr, back] of HEADS[form - 1]) {
        const own = `${id}.${form}.${nr}`, head = fx.knows(own) ? null : await headOf(id, form, nr, Math.round(Math.min(400, one() * Math.min(2, globalThis.devicePixelRatio || 1))), back);
        if (head) fx.lend(own, head);
      }
    },
    async rise(step) { hurry(`rise.${step.why}`); await (RISE[step.why] ?? other)(step); },
    async relic(step) { hurry(`relic.${step.relic}`); await (RELIC[step.relic] ?? other)(step); },
    async trick(step) { hurry(`trick.${step.key}`); await (TRICK[step.key] ?? other)(step); },
    other,
  };

  /** The dog of the other team barks, and one of its heads, all in flames, shoots over, snaps whoever is about to go and pulls it up again. */
  async function guard(step) {
    const { who, by } = step, turns = kit.ahead.saves.get(step) ?? [];
    who.forEach((u, i) => later(i * 160, () => {
      const unit = U(u), dog = U(by[i]), s = spot(unit), d = spot(dog);
      if (!s) return;
      unit.hp = 1;
      const w = big(s), at = { x: s.x - s.w * 0.1, y: s.y - s.w * 0.1 };
      pose(unit, [{ r: -58, y: 0.02, at: 0.24 }, { r: -64, at: 0.5, e: OUT }, { x: 0.1, r: 8, y: -0.26, at: 0.72, e: IN }, { sx: 1.1, sy: 0.9, at: 0.88 }, {}], 900);
      if (d) {
        const flip = d.x > at.x + s.w * 0.3 ? -1 : 1, aside = -flip * (flip > 0 ? clamp(at.x - w * 0.46, 0, w * 0.24) : w * 0.24), up = -clamp(at.y - w * 0.46, 0, w * 0.34), lean = flip * clamp((Math.atan2(at.y - d.y, Math.abs(at.x - d.x)) * 180) / Math.PI, -50, 50), k = (v) => ({ sx: flip * v, sy: v });
        pose(dog, [{ x: -0.08, r: -10, sx: 1.08, sy: 0.9, at: 0.18, e: IN }, { x: 0.14, y: -0.06, r: 8, sx: 0.95, sy: 1.1, at: 0.34 }, { x: 0.06, r: 3, at: 0.6 }, {}], 620);
        shine(dog, 'fire', 0, 700);
        const { id, form } = dog.like ?? dog, heads = HEADS[form - 1], own = `${id}.${form}.${heads[(turns[i] ?? 0) % heads.length][0]}`;
        fx.fly(fx.knows(own) ? own : 'hound', { ...at, size: w * 0.88, tone: 'fire', z: 6 }, [
          { x: d.x - at.x, y: d.y - at.y, ...k(0.3), r: lean, o: 0 }, { x: d.x - at.x, y: d.y - at.y, ...k(Math.min(1, big(d) / w) * 0.9), r: lean, at: 0.13, e: IN }, { ...k(1), x: aside, y: up * 0.3, r: lean, at: 0.42, e: OUT },
          { ...k(1.12), x: aside + flip * w * 0.08, y: up * 0.2, r: flip * 12, at: 0.48 }, { ...k(1), x: aside, y: up, r: flip * 6, at: 0.68 }, { ...k(1), x: aside, y: up * 0.94, r: flip * 6, at: 0.85, e: IN }, { ...k(0.5), y: up * 1.7, o: 0 },
        ], { ms: 960, still: 4 });
        for (let n = 0; n < 8; n++) { const q = (n + 0.5) / 8; fx.fly('flame', { x: d.x + (at.x - d.x) * q, y: d.y + (at.y - d.y) * q, size: w * (0.2 + 0.14 * q), tone: 'fire', z: 3 }, [{ s: 0.4 }, { s: 1, at: 0.3 }, { y: -w * 0.14, s: 0.2, o: 0 }], { ms: 480, delay: 125 + q ** 0.5 * 270 }); }
        sound('roar');
      }
      later(410, () => { fx.fly('flash', { ...at, size: w * 0.8, z: 5 }, [{ s: 0.4, e: OUT }, { s: 1.1, r: 20, at: 0.4 }, { s: 0.2, r: 40, o: 0 }], { ms: 260 }); shake(4); sound('crunch'); });
      due(640, () => { unit.show(); bump(unit.heart, 1.8); shine(unit, 'heal'); sound('mend'); });
    }));
    const loud = [...new Set(by.map((u) => U(u)?.seat))].filter((seat) => kit.battle.relics[seat]?.includes('mega'));
    for (const seat of loud) relic(seat, 'mega');
    await wait(900 + 160 * (who.length - 1));
  }
  /** A kind of beat that has no picture yet: what it does is shown all the same. */
  async function other(step) {
    for (const h of step.hits ?? []) hurt(h);
    for (const g of step.gives ?? []) gain(g);
    if (step.order) { relink(step.order); await close(); }
    await wait(500);
  }
}
