// Where everybody stands in a fight. Two boards, my partner's above mine, pets on the left and wild ones on the right. The two first ones meet in the
// middle, large, and the others wait behind them, smaller, in the order in which their turn comes. A big creature stands across both boards.
//
// Everybody is one element whose place is a transform: `translate` says where the feet are, `scale` how large it is there. The numbers are elements of
// their own, on top of everybody, so that no body ever covers them. How something moves is up to play.js.
import { el, render } from '../../core/dom.js';
import { RELIC, RULE, TYPE, nameOf } from './about.js';
import { CREATURES, floats } from './art/creatures.js';
import { createLand } from './art/lands.js';
import { figure } from './art/picture.js';
import { SIGNS, THINGS, ruleSign, typeBadge } from './art/things.js';
import { SHAPES } from './fx.js';

// What does nothing in a fight stays in the camp
const IDLE = new Set(['piggy', 'dice', 'mat', 'cocoon', 'bottle', 'phone', 'sauce', 'anvil', 'dragonegg', 'chime', 'pillow', 'chart', 'raincloud', 'antler', 'dragonmoon']);
const px = (v) => `${Math.round(v * 10) / 10}px`;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const drawing = (name) => (name === 'dizzy' ? `<b>${drawing('star')}</b>`.repeat(3) : SHAPES[name] ? `<svg viewBox="0 0 100 100" aria-hidden="true">${SHAPES[name]}</svg>` : THINGS[name] ?? '');

/**
 * @param {object} v
 * @param {HTMLElement} v.stage   an empty element of any size. Everything goes in here
 * @param {ReturnType<import('./pace.js').createPace>} v.pace
 * @param {number} v.me           my seat: my board is the lower one
 * @param {(seat: number) => string} v.nameFor
 * @param {(u: string, node: HTMLElement) => void} [v.onUnit]   somebody new is on the stage
 * @param {string} v.prefix       for ids inside the drawing of the land
 */
export function createArena({ stage, pace, me, nameFor, onUnit, prefix }) {
  const cast = new Map();                                      // u -> unit
  const lines = { pets: [[], []], foes: [[], []], big: null }; // units, front first
  const relics = new Map();                                    // `${seat}.${id}` -> element
  const rules = new Map();                                     // rule -> { node, pips }
  const land = createLand({ pace, id: prefix, pad: 24 });
  let W = 0, H = 0, m = null, together = false;

  const layer = (cls, ...inside) => el('div', { class: `pmb-${cls}` }, ...inside);
  const boards = [0, 1].map((seat) => {
    const place = seat === me ? 'lower' : 'upper', name = el('b', { class: 'pmb-name' }), shelf = layer('relics');
    return { seat, name, shelf, head: el('div', { class: `pmb-head is-${place}` }, name, shelf), shade: layer(`shade is-${place}`), benches: [layer('bench is-left'), layer('bench is-right')] };
  });
  const back = layer('fx'), bodies = layer('bodies'), front = layer('fx'), numbers = layer('numbers'), pops = layer('fx'), mood = layer('mood'), signs = layer('signs'), shout = layer('shout');
  const scene = layer('scene', land.node, mood, ...boards.flatMap((b) => [b.shade, ...b.benches]), back, bodies, front, numbers);
  const root = el('div', { class: 'pmb' }, scene, boards[0].head, boards[1].head, signs, pops, shout);

  // ---------------------------------------------------------------- how large everything is

  function sizes(W, H, together) {
    const h = H / 2, tall = W < h * 1.75, shelf = clamp(h * 0.1, 22, 46), num = clamp(Math.min(h * (tall ? 0.075 : 0.1), W * 0.066), 13, 36), strip = num * 1.95;
    const bench = tall ? Math.min(W * 0.145, h * 0.19) : 0, air = tall ? 10 : h * 0.03;
    const one = tall ? Math.min(W * (together ? 0.31 : 0.385), h - shelf - bench * 1.45 - strip - air) : Math.min(h - shelf * 0.7 - strip - air, W * (together ? 0.15 : 0.19));
    const big = Math.min(H * (tall ? 0.5 : 0.8), W * (tall ? 0.64 : 0.44)), foot = tall ? Math.min(H * 0.5 + big * 0.62, H - strip - num * 4.4) : H - num * 4.1;
    // Where something is said without covering the numbers of those who fight: { x: its middle, y: its upper edge (`up`: its lower one), wide }
    const right = W - big * 1.05 - W * 0.04, say = !together ? { x: W / 2, y: h + 4, wide: W * 0.94 } : tall ? { x: W - big / 2 - 2, y: foot - big * 0.95, up: true, wide: big - 6 } : { x: (W * 0.17 + right) / 2, y: h + 4, wide: right - W * 0.17 };
    return { W, H, h, tall, shelf, num, strip, one, big, foot, say, sign: clamp(shelf * 1.15, 34, 58), wait: tall ? bench : one * 0.62, small: clamp(tall ? bench * 0.25 : one * 0.135, 12, 26) };
  }
  /** So high the numbers of a hit on somebody may rise at most: above that others have their attack and health, those who wait there on an upright phone, or the board above. */
  function roof(unit) {
    const { h, tall, shelf, wait, small } = m, y0 = unit.at.y > h ? h : 0;
    return tall && unit.at.s > 0.9 ? y0 + shelf + wait * 1.12 + small * 1.95 : y0;
  }
  /**
   * Where something is said while the fight goes on, so that it covers no numbers and no hit, and how large the letters are: beside the signs in the corner,
   * and on an upright phone above the head of the big one, below whoever waits there.
   */
  function aside() {
    const { tall, say, big, shelf, wait, small, sign } = m, wide = tall ? say.wide : Math.max(big * 0.66, 240), size = clamp(Math.min(wide / 14, H * 0.045), 14, 28);
    return { wide, size, ...(tall ? { x: say.x, y: Math.max(shelf + wait * 1.12 + small * 2, say.y - size * 4.7) } : { x: W - 8 - rules.size * (sign + 8) - sign * 0.4, y: 8, left: true }) };
  }
  let read = null;
  /** [width, height, left, top] of the stage. Read once for whatever happens in one go: reading again after a change would make the browser lay out everything. */
  function room() {
    if (read) return read;
    const { left, top } = stage.getBoundingClientRect();
    read = [stage.clientWidth || W || 390, stage.clientHeight || H || 600, left, top];
    Promise.resolve().then(() => { read = null; });
    return read;
  }
  let fitted = '';
  function measure() {
    [W, H] = room();
    if (fitted === `${W}.${H}.${together}`) return;
    fitted = `${W}.${H}.${together}`;
    m = sizes(W, H, together);
    const { tall, shelf, num, sign } = m;
    root.classList.toggle('is-tall', tall);
    root.classList.toggle('is-together', together);
    root.style.setProperty('--num', px(num));
    root.style.setProperty('--shelf', px(shelf));
    root.style.setProperty('--sign', px(sign));
    root.style.setProperty('--bar', px(Math.min(W * (tall ? 0.23 : 0.17), num * 9)));
  }

  /** The square somebody is drawn in when it stands in front. */
  function sizeOf(unit, { h, tall, strip, one, big } = m) {
    const kind = CREATURES[unit.id]?.kind ?? 'pet';
    if (unit.big) return big * (kind === 'elite' ? 0.92 : 1);
    return kind === 'elite' ? Math.min(one * (tall ? 1.24 : 1.42), h - strip) : one;
  }
  /** Who will be needed soon, as `paintAhead` wants to know it: [{ id, form, big? }] in a fight like that. */
  function expected(list, together) { const [w, h] = room(), then = sizes(w, h, together); return list.flatMap((x) => { const it = { id: x.id, form: x.form, wide: sizeOf(x, then), head: !!x.big }; return x.big ? [it, { ...it, head: 'shut' }] : [it]; }); }

  // Whoever waits stands in one row. The first three show their numbers; whoever comes after them is only seen, smaller and closer together
  const SHOWN = 3, lengthOf = (n) => Math.min(n, SHOWN) + (n > SHOWN ? 0.15 + 0.5 * (n - SHOWN) : 0), stepTo = (j) => (j < SHOWN ? j + 0.5 : SHOWN + 0.4 + 0.5 * (j - SHOWN));
  const lineOf = (side, board) => (side === 'pets' && tired ? party : lines[side])[board];
  /** On an upright phone they wait on a ledge above the fight: { step, end: how far from the edge the first one of them begins }. Both sides share the room by how many they are. */
  function ledge(side, board, n) {
    const mine = lengthOf(n), room = (board === me ? W - m.big : W * 0.66) - 6;
    if (together) return { step: Math.min(m.wait, room / Math.max(1, mine + 0.1)), end: room };
    const other = lengthOf(Math.max(0, lineOf(side === 'pets' ? 'foes' : 'pets', board).length - 1)), step = Math.min(m.wait, (W - 12) / Math.max(1, mine + other + 0.2));
    return { step, end: Math.max(4 + mine * step, Math.min(W / 2 - 4, W - 8 - other * step)) };
  }
  /** Where number `i` of `n` on that side of a board has its feet: { x, y, s: how large, k: how large its numbers are, z }. */
  function place(side, board, i, n, unit) {
    const { h, tall, one, strip, shelf, wait, small, num } = m, y0 = board === me ? h : 0, way = side === 'pets' ? -1 : 1, size = sizeOf(unit), half = one / 2, j = i - 1, seen = j < SHOWN && !(tired && side === 'pets');
    if (unit.big) return { x: W - size * (tall ? 0.5 : 0.55) - (tall ? 0 : W * 0.04), y: tall ? Math.min(H * 0.5 + size * 0.62, H - strip - num * 4.4) : m.foot, s: 1, k: tall ? 1 : 1.15, z: 3 };
    const foot = y0 + h - strip - h * 0.012, front = { y: foot, s: 1, k: seen ? 1 : 0, z: 9 };
    if (tall) {
      const middle = together ? half + W * 0.03 : W / 2 + way * (half + Math.min(W * 0.055, W / 2 - one - 4));
      if (!i) return { ...front, x: middle + (size > one ? way * Math.min((size - one) * 0.35, W * 0.02) : 0) };
      const { step, end } = ledge(side, board, n - 1), x = end - step * stepTo(j);
      return { x: way < 0 ? x : W - x, y: y0 + shelf + wait * 1.12, s: (step * (j < SHOWN ? 1 : 0.72)) / size, k: seen ? Math.min(small, step / 3.4) / num : 0, z: Math.max(4, 8 - i) };
    }
    const middle = together ? W * 0.37 : W / 2, gap = together ? 0 : one * 0.17;
    if (!i) return { ...front, x: middle + way * (gap + size / 2) };
    const first = lineOf(side, board)[0] ?? unit, start = gap + sizeOf(first) * 0.98, step = Math.min(wait * 1.02, ((together ? middle : W / 2) - start - 4) / (lengthOf(n - 1) + 0.14)), w = Math.min(wait, step * 1.15) * (j < SHOWN ? 1 : 0.72);
    return { x: middle + way * (start + step * stepTo(j)), y: foot - h * 0.03, s: (w * (size > one ? 1.2 : 1)) / size, k: seen ? Math.min(Math.max(small, 13), step / 3.7) / num : 0, z: Math.max(4, 8 - i) };
  }

  // ---------------------------------------------------------------- everybody

  const everybody = () => [...lines.pets.flat(), ...lines.foes.flat(), ...(lines.big ? [lines.big] : [])];
  /** On which board it stands. The big one stands on both: null. */
  function boardOf(unit) { for (const side of ['pets', 'foes']) for (const b of [0, 1]) if (lines[side][b].includes(unit)) return b; return null; }

  /** @param {{ u, id, kind: 'pet' | 'wild', form, type, atk, hp, seat, big? }} x */
  function make(x) {
    const { type, big } = x, art = figure(x.id, x.form, sizeOf(x), { head: !!big }), idle = el('span', { class: `pmb-idle${floats(x.id, x.form) ? ' is-afloat' : ''}` }, art), marks = el('span', { class: 'pmb-marks' });
    const act = el('span', { class: 'pmb-act' }, idle, marks), shadow = el('i', { class: 'pmb-shadow' }), ground = big && el('span', { class: 'pmb-ground' }, act), node = el('button', { type: 'button', class: `pmb-one is-${x.kind}${big ? ' is-big' : ''}`, 'data-who': x.u, 'data-type': type }, shadow, ground || act);
    const atk = el('span'), hp = el('span'), fill = el('i', { class: 'is-fill', html: SIGNS.health }), guard = el('i', { class: 'pmb-guard' });
    const sword = el('b', { class: 'pmb-num is-atk' }, el('i', { html: SIGNS.attack }), atk), heart = el('b', { class: 'pmb-num is-hp' }, el('i', { class: 'is-empty', html: SIGNS.health }), fill, hp, guard), badge = el('i', { class: 'pmb-type' });
    const left = el('i', { class: 'is-left' }), late = el('i', { class: 'is-late' }), bar = big && el('i', { class: 'pmb-bar' }, late, left, CREATURES[x.id].kind === 'boss' && el('i', { class: 'is-notch' }));
    const nums = el('div', { class: `pmb-nums${big ? ' is-big' : ''}` }, big && el('b', { class: 'pmb-who' }, nameOf(x.id, x.form)), badge, sword, bar, heart);
    const held = new Map(); // marks that stay for a while: ice, stars before the eyes, a kite
    const unit = {
      nut: 0, shell: 0, pearl: 0, ...x, like: null, face: null, node, act, idle, art, shadow, nums, sword, heart, badge, most: Math.max(1, x.most ?? x.hp), at: null, size: 0, now: null, running: null,
      /** What it has now. The heart is as full as it is well. */
      show() {
        const a = Math.max(0, unit.atk), h = Math.max(0, unit.hp), part = Math.min(1, h / (unit.most = Math.max(unit.most, h)));
        atk.textContent = a; hp.textContent = h;
        sword.classList.toggle('is-long', a > 99); heart.classList.toggle('is-long', h > 99);
        fill.style.clipPath = `inset(${Math.round(100 - 100 * part)}% -10% -10% -10%)`;
        if (big) left.style.transform = late.style.transform = `scaleX(${part.toFixed(4)})`;
        node.setAttribute('aria-label', `${nameOf(x.id, unit.form)}, ${TYPE[unit.type]}, ${a} attack, ${h} health`);
      },
      /** The sign of its type, and a second one beside it when it has eaten something that makes its hits count as another type, too. */
      typed(next = unit.type) {
        const { as } = unit, two = as && as !== next ? as : '', key = `${next}.${two}`;
        unit.type = next;
        if (badge.dataset.is === key) return;
        badge.dataset.is = key; node.dataset.type = next;
        badge.innerHTML = typeBadge(next) + (two && `<i>${typeBadge(two)}</i>`);
      },
      /** What the next hit has to break first sits on the heart: a shell, a pearl, a nutshell. */
      cover() {
        const name = unit.shell > 0 ? 'shell' : unit.pearl > 0 ? 'pearl' : unit.nut > 0 ? 'nut' : null;
        if (unit.guard !== name) { unit.guard = name; guard.innerHTML = name ? drawing(name) : ''; heart.classList.toggle('is-guarded', !!name); }
      },
      mark(name, html = drawing(name)) { if (held.has(name)) return held.get(name); const i = el('i', { class: `pmb-mark is-${name}`, html }); held.set(name, i); marks.append(i); return i; },
      unmark(name) { const i = held.get(name); held.delete(name); i?.remove(); return !!i; },
      marked: (name) => held.has(name),
      /** Whom it has copied, { id, form }: until the fight is over it wears that one's picture in a round frame. */
      wear(like) {
        if (unit.like?.id === like?.id && unit.like?.form === like?.form) return;
        unit.unmark('like'); unit.face?.drop();
        unit.like = like ?? null;
        unit.face = like ? figure(like.id, like.form, sizeOf(unit) * 0.4) : null;
        if (!like) return;
        const { face } = unit;
        unit.mark('like', '').append(face);
        edge(unit);
        face.ready.then(() => { const [l, t, r, b] = face.solid ?? [0.1, 0.1, 0.9, 0.95], k = 0.84 / Math.max(r - l, b - t); face.style.transform = `scale(${k.toFixed(3)}) translate(${(50 - 50 * (l + r)).toFixed(1)}%, ${(50 - 50 * (t + b)).toFixed(1)}%)`; }); // it fills the frame
      },
    };
    node.style.setProperty('--late', `${-((cast.size * 0.73) % 3).toFixed(2)}s`);
    unit.typed();
    unit.show();
    unit.wear(x.like);
    cast.set(x.u, unit);
    onUnit?.(x.u, node);
    return unit;
  }

  const where = (unit, at) => `translate(${px(at.x - unit.size / 2)}, ${px(at.y - unit.size)}) scale(${at.s.toFixed(4)})`;
  const under = (unit, at) => `translate(${px(at.x)}, ${px(at.y + (unit.big ? 4 : 1))}) scale(${at.k.toFixed(3)})`;
  /** Whoever wears the picture of another one: so far is it from its own box to the left edge of the stage. The picture stays inside, see is-like. */
  const edge = ({ like, at, size, node }) => { if (like && at) node.style.setProperty('--edge', px((3 - at.x) / at.s + size / 2)); };
  /** Puts somebody exactly there, without any movement. */
  function put(unit, at) {
    const size = sizeOf(unit);
    if (unit.size !== size) { unit.size = size; Object.assign(unit.node.style, { width: px(size), height: px(size) }); unit.art.resize(size); }
    unit.at = at;
    unit.node.style.transform = where(unit, at);
    unit.node.style.zIndex = at.z;
    unit.nums.style.transform = under(unit, at);
    edge(unit);
    if (!unit.node.isConnected) { bodies.append(unit.node); numbers.append(unit.nums); }
  }

  /**
   * A whole team in the middle of a board, all of them large: when they have won, and before they run over. After a fight that both teams fought together they
   * stand in one heap on the near side (the far ledge ends in the middle there), in as many rows as make them largest.
   */
  function gather(line, board, star = null) {
    const n = line.length, wide = !m.tall && !together, foot = (board === me ? m.h : wide ? -m.h * 0.1 : 0) + m.h - m.strip - m.h * 0.012, order = [[0], [0, 1], [1, 0, 2]], W2 = together && !m.tall && guest?.at ? guest.at.x - guest.size * 0.36 : W;
    const tries = (together ? [1, 2, 3] : [m.tall && n > 4 ? 2 : 1]).map((rows) => {
      const many = order[rows - 1].map((late) => Math.floor((n + rows - 1 - late) / rows)), shift = many.some((k, i) => i && (k - many[i - 1]) % 2 === 0) ? 0.25 : 0; // nobody exactly behind somebody else
      return { many, shift, w: Math.min(m.one * (wide ? 0.7 : 0.92), (W2 * 0.94) / Math.max(1, ...many.map((k) => k + shift * 2)), together && rows > 1 ? (foot - H * 0.68) / (0.78 * (rows - 1)) : Infinity) };
    });
    const { many, shift, w } = tries.reduce((a, b) => (b.w > a.w ? b : a));
    if (line.includes(star)) { line = line.filter((x) => x !== star); line.splice(Math.floor((many[0] - 1) / 2), 0, star); } // in the middle of the first row
    let i = 0;
    return many.flatMap((k, row) => Array.from({ length: k }, (_, at) => {
      const unit = line[i++];
      return [unit, { x: W2 / 2 + (at - (k - 1) / 2 + (row % 2 ? shift : -shift)) * w, y: foot - row * w * 0.78, s: (w * 0.98) / sizeOf(unit), k: row ? m.small / m.num : Math.min(1, w / (m.num * 4.2)), z: 9 - row * 2 }];
    }));
  }
  let party = null, tired = false, star = null, guest = null; // both teams, when it is over. tired: they have lost. star: landed the last blow. guest: a beaten boss who stays there
  /** Where everybody belongs right now: Map unit -> place. */
  function plan() {
    if (party && !tired) return new Map(together ? gather([...party[me], ...party[1 - me]], me, star) : party.flatMap((line, board) => gather(line, board, star)));
    const all = new Map();
    for (const side of ['pets', 'foes']) for (const board of [0, 1]) lineOf(side, board).forEach((unit, i, { length }) => all.set(unit, place(side, board, i, length, unit)));
    if (lines.big) all.set(lines.big, place('foes', me, 0, 1, lines.big));
    return all;
  }
  /** Marks who stands first and who waits, and the boards on which nobody fights any more. */
  function mark() {
    const ahead = new Set([...lines.pets, ...lines.foes].map((line) => line[0]).concat(lines.big ?? []));
    for (const unit of cast.values()) { const first = ahead.has(unit); unit.node.classList.toggle('is-first', first); unit.nums.classList.toggle('is-first', first); }
    for (const { seat, shade, benches } of boards) {
      shade.classList.toggle('is-on', !party && !together && !(lines.pets[seat].length && lines.foes[seat].length));
      ['pets', 'foes'].forEach((side, i) => {
        const n = lineOf(side, seat).length - 1, on = m.tall && n > 0 && !(party && !tired), wide = on ? px(ledge(side, seat, n).end + 5) : '';
        benches[i].classList.toggle('is-on', on);
        if (on && benches[i].style.width !== wide) benches[i].style.width = wide;
      });
    }
  }
  function arrange() { measure(); mark(); if (guest) { put(guest, place('foes', me, 0, 1, guest)); if (guest.shadow.classList.contains('is-dent')) dent(guest); } for (const [unit, at] of plan()) put(unit, at); for (const b of boards) for (const x of b.benches) x.style.top = px((b.seat === me ? m.h : 0) + m.shelf + m.wait * 1.05); }

  /** Where somebody stands, not where it has jumped to for the moment: the middle of its body, its feet, its width. */
  function spot(unit) {
    if (!unit?.at) return null;
    const w = unit.size * unit.at.s;
    return { x: unit.at.x, y: unit.at.y - w * (unit.big ? 0.5 : 0.42), foot: unit.at.y, w };
  }
  /** Where a very large word has room when it is over: { x, aim: where its middle would like to be, y0, y1: between which heights, wide }. Nobody is measured, everybody's place is known. */
  function clearing() {
    const all = [...plan()], top = (list) => list.reduce((y, [unit, at]) => Math.min(y, at.y - sizeOf(unit) * at.s * 0.97), H);
    if (!together) {
      const y0 = Math.max(m.shelf, ...all.filter(([, at]) => at.y <= m.h).map(([, at]) => at.y)), y1 = top(all.filter(([, at]) => at.y > m.h));
      return { x: W / 2, aim: m.h, y0, y1: Math.max(y1, y0 + m.h * 0.2), wide: W * 0.94 };
    }
    const beside = !m.tall && guest?.at, left = beside ? guest.at.x - guest.size * 0.5 : W, y0 = m.shelf + 4, y1 = Math.max(y0 + m.h * 0.3, Math.min(top(all), m.tall && guest?.at ? guest.at.y - guest.size : H));
    return { x: left / 2, aim: (y0 + y1) / 2, y0, y1, wide: left * 0.94 };
  }
  /** The ground gives way under somebody large: a dent, and whatever sinks into it below its edge is not seen any more. Whoever has floated sits now, and only breathes. */
  function dent(unit) {
    const s = unit.size, x = s * 0.5, y = s * 0.93, a = s * 0.47, b = s * 0.075, far = s * 2;
    unit.shadow.classList.add('is-dent');
    unit.idle.classList.remove('is-afloat');
    unit.node.querySelector('.pmb-ground').style.clipPath = `path("M${-far} ${-far}H${far * 2}V${y.toFixed(1)}H${(x + a).toFixed(1)}A${a.toFixed(1)} ${b.toFixed(1)} 0 0 1 ${(x - a).toFixed(1)} ${y.toFixed(1)}H${-far}Z")`;
  }
  /** Beaten, but it stays: it does not belong to the fight any more. */
  function keep(unit) { cast.delete(unit.u); leave(unit); guest = unit; }
  function leave(unit) { for (const side of ['pets', 'foes']) for (const line of lines[side]) { const i = line.indexOf(unit); if (i >= 0) line.splice(i, 1); } if (lines.big === unit) lines.big = null; }
  function drop(unit) { unit.node.remove(); unit.nums.remove(); unit.art.drop(); unit.face?.drop(); if (cast.get(unit.u) === unit) cast.delete(unit.u); leave(unit); } // it may be back already, as somebody new

  // ---------------------------------------------------------------- the rest of the page

  let set = ['', ''];
  /** Who holds which relic, which rules there are, and what it looks like here. */
  function furnish({ held, ruled, region, boss, step, roared = false, big = false }) {
    together = big;
    if (root.dataset.region !== region) root.dataset.region = region;
    if (root.dataset.step !== String(step)) root.dataset.step = step;
    measure();
    land.show({ region, boss, step, use: 'fight', together, angry: roared });
    for (const { seat, name } of boards) name.textContent = seat === me ? 'You' : nameFor(seat);
    const next = [JSON.stringify(held), JSON.stringify(ruled)], [other, rule2] = next.map((x, i) => x !== set[i]);
    set = next;
    if (other) relics.clear(); else for (const node of relics.values()) node.classList.remove('is-spent');
    if (other) for (const { seat, shelf } of boards) {
      render(shelf, held[seat].filter((id) => !IDLE.has(id)).map((id) => { const node = el('button', { type: 'button', class: 'pmb-relic', 'data-who': id, 'aria-label': RELIC[id]?.[0] ?? '', html: THINGS[id] ?? '' }); relics.set(`${seat}.${id}`, node); onUnit?.(id, node); return node; }));
    }
    if (!rule2) { for (const { pips } of rules.values()) pips(0); return; }
    rules.clear();
    render(signs, ruled.map(({ rule, every }) => {
      const dots = every > 1 ? Array.from({ length: every }, () => el('i')) : [], node = el('div', { class: 'pmb-sign', role: 'img', 'aria-label': RULE[rule][0] }, el('i', { class: 'is-sign', html: ruleSign(rule) }), dots.length > 0 && el('span', { class: 'pmb-pips' }, dots));
      rules.set(rule, { node, pips: (n) => dots.forEach((dot, i) => dot.classList.toggle('is-on', i < n)) });
      return node;
    }));
  }
  /** `fresh`: whoever has been put there ahead, for a fight that has not begun, stays. */
  function clear(fresh = false) {
    party = star = null; tired = false;
    root.classList.remove('is-party');
    if (guest) { const was = guest; guest = null; drop(was); }
    for (const unit of [...cast.values()]) if (!(fresh && unit.fresh)) drop(unit);
    shout.replaceChildren();
  }

  stage.append(root);
  const watch = new ResizeObserver(() => { if (stage.clientWidth !== W || stage.clientHeight !== H) arrange(); });
  watch.observe(stage);
  measure();
  return {
    root, scene, land, layers: { back, front, pops }, mood, signs, shout, boards, lines, cast, relics, rules,
    get W() { return W; }, get H() { return H; }, get m() { return m; }, get together() { return together; },
    room, expected, make, put, plan, gather, mark, arrange, clearing, roof, aside, keep, dent, get guest() { return guest; },
    /** It is over. They have won, and `hero` landed the last blow; or they have lost, and stand where they stood in the evening. */
    celebrate(teams, hero = null) { party = teams; star = hero; root.classList.add('is-party'); mark(); }, comfort(teams) { party = teams; tired = true; mark(); }, spend(key) { relics.get(key)?.classList.add('is-spent'); }, where, under, spot, everybody, boardOf, leave, drop, furnish, clear,
    stop() { watch.disconnect(); land.stop(); root.remove(); },
  };
}
