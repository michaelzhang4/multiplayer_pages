// Plays what an action did, step by step (see `last.steps` in logic.js). Every step first shows and then moves `shown`, the state on
// screen, to the values it carries. With reduced motion the same things happen in place, with time to read them.
import { el, render } from '../../core/dom.js';
import { nextLine, startLine } from './about.js';
import { ARENAS } from './arenas.js';
import { SIGNS, TONES, gemSVG } from './art.js';
import { createBloom } from './bloom.js';
import { GEMS, GEM_NAMES, H, W } from './board.js';
import { count, kindOf } from './effects.js';
import { BERRY_HEALS, EVOLVE_COST, LARGE, grown } from './logic.js';
import { blade, feeding, quillsOf, tideOf } from './moves.js';
import { createPowers } from './powers.js';
import { LAST_FORM, ROSTER, effectsOf, everyOf, movesOf } from './roster.js';
import { beatsOf, createStrikes, ends, fan, rowOf } from './strikes.js';
import { coinPiece } from './tray.js';

const MELEE = new Set(['claws', 'scratch', 'slash', 'bite', 'bark', 'snap', 'nip', 'fizz', 'slam', 'lance', 'crush']);
const ON_SELF = new Set(['quills', 'wall', 'stoke', 'hole', 'comet', 'encore', 'glint', 'drill', 'spikes', 'horizon', 'bass', 'furnace', 'tide', 'storm', 'zap']);
const FAR = new Set(['lance']); // these run all the way
const SOUND = { F: 'flame', W: 'splash', L: 'leaves', E: 'zap', C: 'cosmos' };
const FLASH_MS = 340; // at most three flashes a second
const FLOOD = 4; // so much water in the rows that a move eats, and the whole board feels it
/** Which of its two moves a monster does better since it has become this form. */
export function sharpened(id, form) {
  const [now, was] = [form, form - 1].map((evolved) => movesOf({ id, evolved }));
  return [0, 1].filter((k) => JSON.stringify(now[k]) !== JSON.stringify(was[k]));
}
const BRINGS = new Set(['hit', 'heal', 'max', 'shield', 'steal', 'drain', 'charge', 'status', 'swaps', 'paint', 'clear', 'ice', 'stand']); // the steps after 'every' that belong to it
const FLOWS = new Set(['clear', 'paint', 'charge']); // these go on while gems, berries or coins of the steps before them are still in the air
/** What comes along with berries that are collected: health once there is nothing left to evolve, and burn from hot ones. */
const WITH_BERRIES = (e) => !!e && (e.food || e.from === 'berries');
const strikes = (e) => e?.t === 'hit' && e.why === 'move';

/** @param {object} v  what view.js shares: the page, the board, `shown` and the functions that paint it */
export function createPlayer(v) {
  const { api, me, wrap, tiles, tray, power, flare, answer, pace, fx, curtain, pops, start, news, huds, sheet, portrait, nameOf, sideOf } = v;
  const { wait, run } = pace;
  let flashed = -1e9;

  // ---------------------------------------------------------------- where things are

  const inside = (r, k = 1) => { const b = wrap.getBoundingClientRect(); return { x: r.left + r.width / 2 - b.left, y: r.top + r.height / 2 - b.top, r: (Math.min(r.width, r.height) / 2) * k }; };
  const spot = (node, k) => inside(node.getBoundingClientRect(), k);
  const cellSpot = (i) => { const s = tiles.spot(i), b = wrap.getBoundingClientRect(); return { x: s.x - b.left, y: s.y - b.top, r: s.r }; };
  const boardBox = () => { const r = tiles.box(), b = wrap.getBoundingClientRect(); return { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height }; };
  const fighter = (seat, m) => v.teams[seat][m] ?? v.teams[seat][0];
  /** Where a monster stands. Whoever asks for that makes the browser lay out the whole page, and in a row of hits everybody asks: so an answer is good for a moment. */
  function where(f) {
    const now = performance.now();
    if (!f.where || now - f.where.since > 240 / pace.speed) f.where = { since: now, at: spot(f.art, 0.86) };
    return f.where.at;
  }
  const body = (seat, m) => where(fighter(seat, m));
  /** Where its tail ends: the corner of it that is farthest from its middle. */
  function tailOf(f) {
    const at = where(f), tail = f.art.querySelector('[data-part="tail"]')?.getBoundingClientRect(), b = wrap.getBoundingClientRect();
    const end = (from, size, middle) => (Math.abs(from - middle) > Math.abs(from + size - middle) ? from + size * 0.2 : from + size * 0.8);
    return tail?.width ? { x: end(tail.left - b.left, tail.width, at.x), y: end(tail.top - b.top, tail.height, at.y), r: at.r } : at;
  }
  const toneOf = (g) => TONES[g] ?? TONES.F;
  const gemOf = (id) => (ROSTER[id].gems.length > 2 ? '*' : ROSTER[id].gems[0]);
  const gem = (g) => gemSVG(sheet, g);
  const berriesOf = (seat) => huds[seat].berries.heap('B');
  /** The sign of something that is running for a player, or undefined. */
  const chipOf = (seat, key) => (key === 'double' ? v.gains : huds[seat].signs).querySelector(`.mm-chip.is-${key}`) ?? undefined;
  /** Where the silver ends on the bar, or where it would begin. */
  const silver = (seat) => { const r = spot(huds[seat].shield), bar = huds[seat].bar.getBoundingClientRect(); return { ...r, r: bar.height / 2 }; };

  // ---------------------------------------------------------------- small gestures

  /** A number that rises from where something happened, or drops from a bar at the edge of the screen. */
  function number(at, text, cls = '', down = false) {
    const node = el('b', { class: `mm-num ${cls}${down ? ' is-down' : ''}`, style: { left: `${at.x}px`, top: `${at.y}px` } }, text), y = down ? [0, 20, 30, 100] : [-50, -95, -100, -170];
    pops.append(node);
    const x = down ? 0 : Math.random() * 24 - 12;
    run(node, [{ transform: `translate(-50%, ${y[0]}%) scale(.3)`, opacity: 0 }, { transform: `translate(calc(-50% + ${x}px), ${y[1]}%) scale(1.25)`, opacity: 1, offset: 0.16 }, { transform: `translate(calc(-50% + ${x}px), ${y[2]}%) scale(1)`, opacity: 1, offset: 0.7 }, { transform: `translate(calc(-50% + ${x}px), ${y[3]}%) scale(.9)`, opacity: 0 }], { duration: 1050, easing: 'ease-out', fill: 'both' });
    wait(1100).then(() => node.remove());
    return node;
  }
  const canFlash = () => { const now = performance.now(); if (now - flashed < FLASH_MS) return false; flashed = now; return true; };
  const quake = (px, delay = 0) => run(wrap.querySelector('.mm-battle'), [0, -1, 0.8, -0.6, 0.4, -0.2, 0].map((k, i) => ({ translate: `${k * px}px ${(i % 2 ? 0.6 : -0.5) * k * px}px` })), { duration: 360, delay });
  const powers = createPowers({ fx, tiles, quake, sound: (name, delay = 0) => (delay ? wait(delay).then(() => api.sound(name)) : api.sound(name)) });

  function flinch(f, from, strength = 1) {
    const at = where(f), far = Math.hypot(at.x - from.x, at.y - from.y) || 1, dx = ((at.x - from.x) / far) * 16 * strength, dy = ((at.y - from.y) / far) * 10 * strength;
    run(f.art, [{ translate: '0 0' }, { translate: `${dx}px ${dy}px`, offset: 0.18 }, { translate: `${-dx * 0.4}px ${-dy * 0.4}px`, offset: 0.45 }, { translate: `${dx * 0.2}px 0`, offset: 0.7 }, { translate: '0 0' }], { duration: 380 });
    if (canFlash()) { f.art.classList.add('is-hit'); wait(110).then(() => f.art.classList.remove('is-hit')); }
  }

  function lunge(f, to, name) {
    const at = spot(f.art), far = FAR.has(name) ? 0.72 : MELEE.has(name) ? 0.26 : -0.05, dx = (to.x - at.x) * far, dy = (to.y - at.y) * far;
    f.node.classList.add('is-acting');
    run(f.art, [{ translate: '0 0', scale: 1 }, { translate: `${-Math.sign(dx) * 14}px 4px`, scale: '1.06 .95', offset: 0.22, easing: 'cubic-bezier(.6,0,.9,.5)' }, { translate: `${dx}px ${dy}px`, scale: 1.05, offset: 0.52, easing: 'ease-out' }, { translate: `${dx * 0.9}px ${dy * 0.9}px`, scale: 1, offset: 0.62 }, { translate: '0 0', scale: 1 }], { duration: 620 });
    wait(650).then(() => f.node.classList.remove('is-acting'));
  }
  /** The turn is theirs: one small hop. */
  const hop = (f, delay) => run(f.art, [{ translate: '0 0', scale: '1 1' }, { translate: '0 0', scale: '1.05 .93', offset: 0.2 }, { translate: '0 -9%', scale: '.98 1.04', offset: 0.5 }, { translate: '0 0', scale: '1.03 .97', offset: 0.82 }, { translate: '0 0', scale: '1 1' }], { duration: 400, delay });
  const cheer = (f) => run(f.art, [{ translate: '0 0', scale: '1 1' }, { translate: '0 0', scale: '1.08 .9', offset: 0.2 }, { translate: '0 -14%', scale: '.96 1.06', offset: 0.5 }, { translate: '0 0', scale: '1.05 .94', offset: 0.8 }, { translate: '0 0', scale: '1 1' }], { duration: 460 });

  // ---------------------------------------------------------------- gems, berries and coins on their way

  const flying = (gem, r) => fx.piece(fx.shapeOf(gem), Math.max(5, r * 0.8), toneOf(gem).main, 4);

  /** n more for a heap: each one flies to its own place there and stays. `from`: places, and `late` is after how many ms it leaves one. */
  async function deliver(from, heap, n, ms = 380) {
    if (pace.calm || !heap || !n || !from.length) return;
    const { places, land } = heap.expect(n), step = Math.min(22, 420 / places.length);
    let longest = 0;
    places.forEach((g, i) => {
      const at = from[i % from.length], to = spot(g), delay = (at.late ?? 0) + i * step, still = g.style.transform;
      fx.throwIt(at, to, ms, flying(heap.gem, to.r), { delay, lift: 0.18 });
      wait(ms + delay).then(() => { land(i); run(g, [{ transform: `${still} scale(1.6)` }, { transform: still }], { duration: 200, easing: 'ease-out' }); });
      longest = Math.max(longest, ms + delay);
    });
    await wait(longest + step);
  }
  /** n more charge of a colour for a monster. It counts at once, but what lights up with it does so when it is there. */
  async function load(seat, m, g, n, from, ms) {
    const mon = v.shown.players[seat].team[m];
    if (!mon || !(g in mon.charge)) return;
    mon.charge[g] += n;
    await deliver(from, fighter(seat, m).stock.heap(g), n, ms);
    v.paintMonster(seat, m);
  }
  /** What gems off the board are worth goes to the monsters and to the berries. `from(gem)`: where on the page they were. `brought`: see `fed`. */
  function gather(e, c, from, brought = fed(c)) {
    const gains = new Map(); // two groups of one colour land on the same heap
    for (const [m, g, n] of e.gain) gains.set(m + g, (gains.get(m + g) ?? 0) + n);
    const flights = [...gains].map(([key, n]) => load(c.seat, Number(key[0]), key[1], n, from(key[1])));
    if (e.berries) { const at = from('B'), { heal, burn } = brought; flights.push(eat(c.seat, at, e.berries, heal)); if (burn) flights.push(hits.kindle(burn, c, at)); }
    return flights;
  }

  /** What the berries of this step bring at once, as { heal, burn }: it is shown together with them. The zaps of a match are right behind that, and go to `zaps`. */
  function fed(c, zaps) {
    const with_ = {};
    for (let e; WITH_BERRIES(e = c.steps[c.i + 1]) || (zaps && e?.why === 'zap'); c.i++) if (e.why === 'zap') zaps.push(e); else with_[e.food ? 'heal' : 'burn'] = e;
    return with_;
  }
  /** Berries fly to their heap. Once there is nothing left to evolve they fly to the health bar, which grows with each of them. */
  async function eat(seat, from, n, heal, ms = 380) {
    const p = v.shown.players[seat], { heart, value } = huds[seat];
    if (!grown(p)) { p.berries += n; await deliver(from, berriesOf(seat), n, ms); return paintSide(seat); }
    const to = spot(heart), step = Math.min(34, 420 / n), more = (hp) => { if (heal) { p.hp = Math.max(p.hp, Math.min(heal.hp, hp)); v.paintHud(seat); } };
    const tell = () => { if (heal) { number(spot(value), `+${heal.n}`, 'is-heal', true); api.sound('mend'); } };
    if (!pace.calm && from.length) {
      for (let i = 0; i < n; i++) {
        const at = from[i % from.length], delay = (at.late ?? 0) + i * step;
        fx.throwIt(at, to, ms, flying('B', to.r * 1.2), { delay, lift: 0.18 });
        wait(ms + delay).then(() => { if (!i) tell(); more(p.hp + BERRY_HEALS); pop(heart); });
      }
      await wait(ms + (from[0].late ?? 0) + n * step);
    } else tell();
    more(Infinity);
  }
  /** What something costs: n from the top of a heap go to whoever swallows them, the last one `late` ms after the first at most. */
  function pay(heap, n, to, ms = 280, late = 260) {
    const from = heap?.take(n, (g) => spot(g)) ?? [], step = Math.min(24, late / from.length);
    from.forEach((at, i) => { const draw = flying(heap.gem, at.r); fx.throwIt(at, to, ms, (c, k) => { c.globalAlpha = 1 - k ** 4; draw(c, k); }, { delay: i * step, lift: 0.3 }); });
    if (from.length) fx.light(to.x, to.y, to.r * 1.1, toneOf(heap.gem).glow, 420, ms, 0.7);
  }
  /** One of the marks beside a move has just gone out. */
  function used({ node, uses }) {
    const gone = uses.children[node.dataset.uses], at = gone && spot(gone);
    if (at) fx.burst(at.x, at.y, { n: 8, colors: ['#ffffff', '#ffeec2'], shape: 'star', speed: [at.r * 8, at.r * 26], size: [at.r * 0.3, at.r * 0.62], life: [260, 480] });
  }
  /** What a player has left after a step. Several steps can be on their way at once, and a later one knows about all before it: whichever lands last, its numbers stay. */
  function leaves(e, c, ...only) {
    const p = v.shown.players[e.seat], i = c.steps.indexOf(e), known = c.known[e.seat];
    for (const key of only.length ? only : ['max', 'hp', 'shield']) if (e[key] !== undefined && !(known[key] > i)) { p[key] = e[key]; known[key] = i; }
    v.paintHud(e.seat);
  }
  /** And what it costs in health: hearts, from the bar. */
  function bleed(e, c, to) {
    const { heart, value } = huds[e.seat], from = spot(heart), n = Math.min(7, 2 + Math.round(e.n / 2));
    leaves(e, c);
    number(spot(value), `−${e.n}`, 'is-own', true);
    for (let i = 0; i < n; i++) fx.throwIt(from, to, 300, fx.piece('heart', Math.max(7, from.r), i % 2 ? '#ff8d9e' : '#ff5c74'), { delay: i * 32, lift: 0.25 });
    api.sound('sting');
  }
  /** A swap is used up: its coin leaves the tray, and a hole stays. */
  function spendCoin(to) {
    const from = spot(tray.last);
    v.shown.swaps = Math.max(0, v.shown.swaps - 1);
    v.paintTurn();
    fx.throwIt(from, to, 260, coinPiece(from.r), { lift: 0.1 });
    fx.ring(to.x, to.y, 4, to.r * 1.1, '#ffd469', 240, 5, 240);
  }

  /**
   * A sign beside a name gets a new number: `n` things fly to it, drawn by `draw(i, to)`, each `step` ms after the one before, and with the first of them it changes.
   * `from(i)`: where they come from. `land(to)`: what is seen there then.
   */
  async function toSign(seat, key, paint, { from, n, draw, ms = 340, step = 40, lift = 0.25, land }) {
    if (pace.calm) { paint(); pop(chipOf(seat, key)); return wait(600); }
    const had = !!chipOf(seat, key);
    if (!had) { paint(); chipOf(seat, key)?.classList.add('is-coming'); }
    const node = chipOf(seat, key), to = node ? spot(node) : silver(seat);
    for (let i = 0; i < n; i++) fx.throwIt(from(i), to, ms, draw(i, to), { delay: i * step, lift });
    await wait(ms);
    if (had) paint();
    const now = chipOf(seat, key);
    now?.classList.remove('is-coming');
    pop(now);
    land?.(to);
    await wait(Math.min(360, (n - 1) * step) + 40);
  }

  /** Health and berries of a player, and both monsters. */
  const paintSide = (seat) => { v.paintHud(seat); v.paintMonster(seat, 0); v.paintMonster(seat, 1); };
  const say = (seat, ...text) => render(news, el('i', { class: `mm-dot is-${sideOf(seat)}` }), ...text);

  // ---------------------------------------------------------------- big moments

  /** A big move announces itself across the board. */
  async function cutIn(seat, id, form, name) {
    const tone = toneOf(gemOf(id)), band = el('div', { class: `mm-cut is-${sideOf(seat)}`, style: { '--tone': tone.main, '--tone-dark': tone.dark, '--tone-light': tone.light } },
      el('i', { class: 'mm-cut__band' }), portrait(id, form, 'mm-cut__art'), el('b', { class: 'mm-cut__name' }, name));
    render(curtain, band);
    curtain.hidden = false;
    const side = seat === me ? -1 : 1, ms = seat === me ? 760 : 1000;
    run(band.children[0], [{ transform: `translateX(${side * 110}%) skewY(-4deg)` }, { transform: 'translateX(0) skewY(-4deg)', offset: 0.22, easing: 'linear' }, { transform: 'translateX(0) skewY(-4deg)', offset: 0.8 }, { transform: `translateX(${side * -110}%) skewY(-4deg)` }], { duration: ms, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
    run(band.children[1], [{ transform: `translateX(${side * 160}%)` }, { transform: 'translateX(0)', offset: 0.28 }, { transform: `translateX(${side * -5}%)`, offset: 0.8 }, { transform: `translateX(${side * -190}%)`, opacity: 0 }], { duration: ms, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
    run(band.children[2], [{ transform: `translateX(${side * -130}%)`, opacity: 0 }, { transform: 'translateX(0)', opacity: 1, offset: 0.3 }, { transform: `translateX(${side * 4}%)`, opacity: 1, offset: 0.8 }, { transform: `translateX(${side * 60}%)`, opacity: 0 }], { duration: ms, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
    api.sound('whoosh');
    await wait(ms - 60);
    curtain.hidden = true;
    curtain.replaceChildren();
  }

  /** Everything holds its breath, a heart beats twice in the dark, and it is back: the moment that nobody forgets. */
  async function lastStand(e, c) {
    const p = v.shown.players[e.seat], h = huds[e.seat], own = p.team.findIndex(({ id }) => ROSTER[id].evolve[LAST_FORM - 1].once?.some((x) => x.stand)), f = fighter(e.seat, Math.max(0, own)), at = spot(f.art), line = spot(h.bar), long = h.bar.getBoundingClientRect().width / 2, gold = '#ffd75e';
    const veil = el('i', { class: 'mm-veil', style: { '--x': `${at.x}px`, '--y': `${at.y}px`, '--r': `${at.r}px`, '--bar-x': `${line.x}px`, '--bar-y': `${line.y}px`, '--long': `${long}px` } }), heart = el('i', { class: 'mm-last', style: { left: `${at.x}px`, top: `${at.y}px`, fontSize: `${at.r * 1.5}px` }, html: SIGNS.heart });
    const back = () => { p.stand = 0; leaves(e, c); number(spot(h.value), `+${e.hp}`, 'is-heal', true); };
    say(e.seat, `${f.name.textContent}: Last stand`);
    pops.prepend(veil);
    if (pace.calm) { text('Last stand', 'is-last', 1500); await wait(500); back(); await wait(1000); return veil.remove(); }
    run(veil, [{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out', fill: 'both' });
    api.sound('hush');
    await wait(140);
    pops.append(heart);
    for (let i = 0; i < 2; i++) { api.sound('heartbeat'); run(heart, [{ scale: 0.86 }, { scale: 1.16, offset: 0.25 }, { scale: 0.94, offset: 0.6 }, { scale: 0.86 }], { duration: 340, easing: 'ease-out' }); fx.ring(at.x, at.y, at.r * 0.7, at.r * 1.5, '#ff8d9e', 340, 6, 60); await wait(360); }
    run(heart, [{ scale: 0.9, opacity: 1 }, { scale: 2.4, opacity: 0 }], { duration: 240, easing: 'ease-in', fill: 'forwards' });
    wait(250).then(() => heart.remove());
    api.sound('glory');
    text('Last stand', 'is-last', 1250);
    back();
    pop(h.heart);
    cheer(f);
    quake(12);
    fx.light(at.x, at.y, at.r * 3, gold, 620);
    for (let i = 0; i < 3; i++) fx.ring(at.x, at.y, at.r * 0.5, at.r * (2.4 + i), i % 2 ? '#ffffff' : gold, 620, 12, i * 90);
    fx.burst(at.x, at.y, { n: 44, colors: [gold, '#fff3b0', '#ff8d9e', toneOf(gemOf(f.id)).main], shape: ['star', 'heart', 'flame'], speed: [at.r, at.r * 8], size: [at.r * 0.06, at.r * 0.2], life: [600, 1200], drag: 1.8 });
    for (let i = 0; i < 8; i++) fx.throwIt(at, { x: line.x + ((i / 7) * 2 - 1) * long * 0.8, y: line.y }, 320, fx.piece('heart', Math.max(6, at.r * 0.14), i % 2 ? gold : '#ff8d9e'), { delay: i * 24, lift: 0.25 });
    run(veil, [{ opacity: 1 }, { opacity: 0 }], { duration: 420, delay: 160, easing: 'ease-in', fill: 'forwards' });
    await wait(620);
    veil.remove();
  }

  // ---------------------------------------------------------------- one function per step

  /**
   * `c`: { seat, mine, foe, next, steps, i, actor, loose, known, power, spots, hits, dealt, sums }: whose action it is, all its steps and which one is played, what is still on its way,
   * which step has the last word about somebody's health (see `leaves`), and for a row of hits where they land, how many there were, and what they have dealt. `actor`: { m, k, id, name, gem, tone, tones, fx, paid, big, does }, who does all that.
   * `big`: its last form has just come. `does`: the move that is carried out, with the form of whoever did it first.
   */
  const STEP = {
    async swap(e, c) {
      const gift = c.steps[c.i + 1]?.from === 'swap' ? c.steps[++c.i] : null, paid = c.steps[c.i + 1]?.t === 'clear'; // otherwise it was a move towards something
      const [a, b] = [e.a, e.b].map(cellSpot), middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r: a.r };
      spendCoin(middle);
      if (!c.mine) { tiles.mark([e.a, e.b], 'theirs'); await wait(400); }
      api.sound(paid ? 'swap' : 'click');
      if (gift) beside(c, ticked(gift, middle));
      await tiles.swap(e.a, e.b, e.board, !c.mine);
      if (!c.mine && !paid) await wait(260); // there is nothing else to see
      tiles.mark([e.a, e.b], 'theirs', false);
    },

    async clear(e, c) {
      if (e.whole) return deepFreeze(e, c);
      if (e.arena || e.by !== 'match') return take(e, c);
      const cells = e.groups.flatMap(([, at]) => at), from = (gem) => e.groups.flatMap(([g, at]) => (g === gem || g === '*' ? at : [])).map(cellSpot), zaps = [], brought = fed(c, zaps);
      const quick = 1 - 0.09 * Math.min(4, Math.max(0, e.chain - 1)); // a long chain reaction is faster and faster
      tiles.mark(cells, 'match');
      await wait(pace.calm ? 420 : (c.mine ? 70 : 180) * quick);
      api.sound(`gem${Math.min(7, e.chain)}`);
      if (cells.length >= W && !pace.calm) sweep(cells);
      const places = zaps.map((z) => cellSpot(z.at ?? cells[0]));
      shatter(e.groups);
      tiles.burst(cells);
      if (e.matched !== undefined) counted(c.seat, e.matched);
      if (zaps.length) beside(c, hits.zap(zaps, c, places));
      const flights = gather(e, c, from, brought);
      await wait(pace.calm ? 0 : 110 * quick);
      const ms = tiles.fall(e.board, undefined, quick);
      beside(c, ...flights); // they are there before the new gems lie still
      large(e, c, ms);
      await wait(ms);
    },
    /** Gems become others, and one can see who does that. */
    async paint(e, c) {
      if (e.arena) return turnOver(e, c);
      if (!e.cells.length) return;
      if (e.by === 'bottom' && c.actor?.big) return flow(e, c);
      const { main, light } = toneOf(e.gem), big = c.actor?.big, drill = c.actor?.fx === 'drill', lit = e.gem === 'E' && !big && !drill, m = c.actor?.m ?? 0, from = lit ? tailOf(fighter(c.seat, m)) : body(c.seat, m); // electric ones get theirs over a fuse, from the end of its tail
      const fly = pace.calm ? 0 : big ? 330 : lit ? 270 : 200, step = big ? 110 : 45, r = boardBox().w / W;
      if (lit) wait(fly - 30).then(() => api.sound('zap')); else if (!drill || (c.hits ?? 0) < 2) api.sound(SOUND[e.gem] ?? 'cosmos');
      if (pace.calm) { tiles.mark(e.cells, 'match'); await wait(420); }
      e.cells.forEach((i, k) => {
        const to = cellSpot(i), delay = k * step;
        if (lit) { fx.fuse(from, to, fly, delay); fx.ring(to.x, to.y, r * 0.2, r * 0.95, light, 320, 7, delay + fly); }
        else fx.throwIt(from, to, fly, fx.piece(drill ? 'chevron' : fx.shapeOf(e.gem), r * (big ? 0.36 : 0.24), light, drill ? 0 : 7), { delay, lift: 0.2 });
        if (big) { fx.light(to.x, to.y, r * 1.5, light, 420, delay + fly - 10); fx.ring(to.x, to.y, r * 0.3, r * 1.25, light, 420, 7, delay + fly); }
        fx.burst(to.x, to.y, { n: big || lit ? 12 : 5, colors: [main, light, '#ffffff'], shape: fx.shapeOf(e.gem), speed: [30, big || lit ? 300 : 160], size: [3, big ? 10 : 7], delay: delay + fly + 20 });
      });
      const ms = tiles.change(e.cells, e.board, (i, k) => fly + k * step);
      if (drill) wait(ms - 60).then(() => tiles.hop(e.cells)); // they stand to attention
      await wait(ms + (drill ? 0 : 60));
    },
    /** Ice grows on some gems. Whose it is decides who can still swap them. */
    async ice(e, c) {
      if (!e.cells.length) return;
      const from = body(c.seat, c.actor?.m ?? 0), fly = pace.calm ? 0 : 200, when = (i) => fly + e.cells.indexOf(i) * 40;
      if (v.shown.frost !== c.seat) { v.shown.frost = c.seat; v.paintIce(); }
      if (pace.calm) { tiles.mark(e.cells, 'match'); await wait(420); tiles.mark(e.cells, 'match', false); }
      e.cells.forEach((i, k) => {
        const to = cellSpot(i), a = Math.atan2(to.y - from.y, to.x - from.x) + Math.PI / 2;
        fx.throwIt(from, to, fly, fx.piece('shard', to.r * 0.55, k % 2 ? '#ffffff' : '#bfeeff', 0, a), { delay: k * 40, lift: 0.1 });
        fx.burst(to.x, to.y, { n: 6, colors: ['#ffffff', '#bfeeff', '#8fdcff'], shape: 'shard', speed: [to.r * 2, to.r * 7], size: [to.r * 0.1, to.r * 0.26], delay: when(i) });
      });
      wait(fly).then(() => api.sound('ice'));
      await wait(tiles.frost(e.cells, e.board, when) + (pace.calm ? 500 : 0));
    },
    async thaw(e) {
      const cells = e.cells ?? [...tiles.shown].flatMap((char, i) => (char !== char.toUpperCase() ? [i] : []));
      for (const i of cells) { const s = cellSpot(i); fx.burst(s.x, s.y + s.r * 0.4, { n: 4, colors: ['#d6f6ff', '#9fe0ff'], shape: 'drop', speed: [10, s.r * 2], size: [s.r * 0.1, s.r * 0.2], gravity: s.r * 14, life: [300, 520] }); }
      await wait(tiles.melt(cells, e.board) * 0.7);
    },
    async renew(e) { api.sound('whoosh'); await tiles.whirl(e.board); await wait(150); },

    async fire(e, c) {
      const move = movesOf(e)[e.k], mon = v.shown.players[c.seat].team[e.m], f = fighter(c.seat, e.m), gem = gemOf(e.id), paid = Object.entries(e.paid ?? {});
      c.actor = { ...e, does: e, name: move.name, fx: move.fx, gem, tone: toneOf(gem), tones: ROSTER[e.id].gems.map(toneOf) };
      const blood = c.steps[c.i + 1]?.why === 'self' ? c.steps[++c.i] : null; // a part of the price
      if (mon) mon.fired = mon.fired.with(e.k, mon.fired[e.k] + 1); // its mark goes out
      say(c.seat, move.name);
      const cost = (to, ms) => { if (blood) bleed(blood, c, to); for (const [g, n] of paid) { if (mon && g in mon.charge) mon.charge[g] = Math.max(0, mon.charge[g] - n); pay(f.stock.heap(g), n, to, ms); } v.paintMonster(c.seat, e.m); used(f.buttons[e.k]); };
      if (move.fx !== 'horizon') cost(body(c.seat, e.m));
      if (e.k === 1 && !(mon?.fired[1] > 1)) await cutIn(c.seat, e.id, e.evolved, move.name); // the second time in a turn everybody knows it
      else { banner(over(f), move.name, c.actor.tone); await wait(c.mine ? 60 : 420); }
      if (move.fx === 'horizon') cost(body(c.foe, e.m), 430); // the hole eats it, gem by gem
      await begin(c);
    },
    /** The same attack once more, and one can see whose it was. */
    async echo(e, c) {
      const move = movesOf(e)[e.k], f = fighter(c.seat, c.actor?.m ?? 0);
      say(c.seat, move.name);
      banner(over(f), move.name, c.actor?.tone ?? TONES.E);
      if (!c.actor) return;
      Object.assign(c.actor, { does: e, fx: move.fx, paid: e.paid });
      if (!pace.calm) { const at = body(c.seat, c.actor.m); for (let i = 0; i < 2; i++) fx.ring(at.x, at.y, at.r * 1.5, at.r * 0.4, i ? c.actor.tone.light : '#ffffff', 340, 8, i * 110); }
      await wait(420);
      await begin(c);
    },

    async hit(e, c) {
      if (strikes(e)) { if (c.waits) { c.waits = false; await launch(c, c.i); } return hits.volley(c); }
      if (e.why === 'spikes') return hits.sting(e, c, body(1 - e.seat, c.actor?.m ?? 0));
      if (e.why === 'burn') return hits.smoulder(e, c);
      if (e.why === 'zap') return hits.zap([e], c, e.at === undefined ? [] : [cellSpot(e.at)]);
      const own = e.why === 'self', at = body(e.seat, c.actor?.m ?? 0), next = c.steps[c.i + 1];
      if (!own) fx.impact(at, toneOf(c.actor?.gem ?? '*'), c.actor?.gem ?? '*', Math.min(1.5, 0.5 + e.n / 22));
      await hits.strike(e, c, at, { own });
      if (ends(e)) return fall(e.seat);
      await wait(next?.t === 'hit' && next.why === e.why ? 150 : pace.calm ? 650 : c.mine ? 330 : 520);
    },
    async heal(e, c) { await gainHealth(e, c, `+${e.n}`); },
    async max(e, c) { await gainHealth(e, c, `+${e.n}`); },
    async shield(e, c) {
      const at = body(e.seat, c.actor?.m ?? 0), { shield } = huds[e.seat], to = silver(e.seat);
      fx.light(at.x, at.y, at.r * 1.4, '#cfdcf5', 480, 0, 0.6);
      for (let i = 0; i < 7; i++) fx.throwIt({ x: at.x + (i - 3) * at.r * 0.22, y: at.y }, to, 300, fx.piece('shard', to.r * 0.5, i % 2 ? '#ffffff' : '#cfd8ec', 5), { delay: i * 18, lift: 0.12 });
      if (!pace.calm) await wait(300);
      leaves(e, c);
      number(silver(e.seat), `+${e.n}`, 'is-block', true);
      api.sound('guard');
      run(shield, [{ filter: 'brightness(1.7)', scale: '1 1.5' }, { filter: 'none', scale: '1 1' }], { duration: 420, easing: 'ease-out' });
      await wait(pace.calm ? 600 : 300);
    },

    async steal(e, c) {
      if (!e.n) return;
      const from = berriesOf(c.foe).take(e.n, (g) => spot(g)), [mine, theirs] = [c.seat, c.foe].map((seat) => v.shown.players[seat]), { heal, burn } = fed(c);
      theirs.berries = e.berries[1];
      paintSide(c.foe);
      api.sound('swap');
      if (burn) beside(c, hits.kindle(burn, c, from));
      await eat(c.seat, from, e.n, heal, 460);
      mine.berries = e.berries[0];
      paintSide(c.seat);
      await wait(180);
    },
    /** Charge that the enemy loses, `lost`, and what of it my monsters can use, `got`: that flies over to them. */
    async drain(e, c) {
      if (!e.lost.length) return;
      const got = e.got ?? [], big = c.actor?.big, places = {}, left = {};
      for (const [, g, n] of e.lost) left[g] = Math.max(left[g] ?? 0, ...got.filter(([, own]) => own === g).map(([, , k]) => Math.min(k, n)), 0);
      if (big && !pace.calm) { flood(c); await wait(300); } // all of them leave in the middle of it, and arrive one after the other
      lose(c.foe, e.lost, (heap, n) => heap.take(n, (x) => spot(x)).forEach((s, i) => {
        if (i < (left[heap.gem] ?? 0)) return void (places[heap.gem] ??= []).push({ ...s, late: big ? 0 : i * 26 });
        fx.burst(s.x, s.y, { n: 5, colors: [toneOf(heap.gem).main, toneOf(heap.gem).dark], shape: fx.shapeOf(heap.gem), speed: [40, 220], size: [4, 8], gravity: 500 });
      }));
      api.sound('drain');
      await Promise.all(got.map(([m, g, n]) => load(c.seat, m, g, n, places[g] ?? [body(c.foe, c.actor?.m ?? 0)], 460)));
      await wait(pace.calm ? 650 : !got.length ? 480 : big ? 60 : 160);
    },
    /** What a monster cannot keep goes up in the air. The turn passes only after that. */
    async fade(e, c) {
      lose(c.seat, e.lost, rise);
      await wait(pace.calm ? 700 : 300);
    },
    /** So many spikes are gone. They are seen flying off together with their hit, see `launch`. */
    async shoot(e, c) { c.shot = e; },
    async status(e, c) {
      const p = v.shown.players[e.seat], was = p[e.key] ?? 0, from = body(c.seat, c.actor?.m ?? 0), big = c.actor?.big;
      const paint = () => {
        p[e.key] = e.n;
        v.paintHud(e.seat);
        [0, 1].forEach((m) => v.paintMonster(e.seat, m)); // ice over the moves, and new numbers on them
        if (e.key === 'double') v.paintTurn();
        if (e.key === 'bridge' || e.key === 'spikes') [0, 1].forEach((m) => v.paintMonster(1 - e.seat, m)); // attacks say that it is up, and what they cost
      };
      if (e.key === 'burn') return hits.kindle(e, c, ['furnace', 'kaboom'].includes(c.actor?.fx) ? [body(e.seat, c.actor.m)] : undefined);
      if (e.key === 'hot') { paint(); return heat(e, c); }
      if (e.key === 'bridge') { const up = e.n === 1; paint(); return bridge(e.seat, up, big); }
      if (e.n > was && (e.key === 'next' || e.key === 'rage')) return Promise.all([forge(e, c, was, paint), c.actor?.fx === 'bomb' && c.steps[c.i + 1]?.t === 'max' && show(c.steps[++c.i], c)]); // an evolution brings both at once
      if (e.n > was && e.key === 'spikes') return toSign(e.seat, 'spikes', paint, { from: (i) => ({ x: from.x + (i - 1) * from.r * 0.6, y: from.y - from.r * 0.8 }), n: Math.min(6, e.add ?? e.n - was), draw: (i, to) => fx.piece('hand', Math.max(8, to.r), i % 2 ? '#ffd469' : '#dcb8ff', 6), land: () => { api.sound('clink'); run(huds[e.seat].bar, [{ scale: 1 }, { scale: 1.05, offset: 0.4 }, { scale: 1 }], { duration: 300 }); } });
      if (e.n > was && e.key === 'slow') { const at = body(e.seat, c.actor?.m ?? 0); return toSign(e.seat, 'slow', paint, { from: () => at, n: 1, ms: 380, draw: (i, to) => fx.piece('anchor', to.r * 1.1, '#a9b4d8', 0), lift: 0.35, land: () => api.sound('thump') }); }
      if (e.n > was && e.key === 'stand') return hope(e, from, paint);
      if (e.key === 'zaps') return charged(e, c, paint);
      if (e.n > was && e.key === 'ticks') return rouse(e, c, paint);
      if (e.n && Object.hasOwn(omens, e.key) && big && !pace.calm) await omens[e.key](c);
      paint();
      if (!e.n) return;
      if (e.key === 'double') return beat();
      if (e.key === 'again') return onceMore(e.seat, big);
      pop(chipOf(e.seat, e.key));
      if (e.key === 'grows' || e.key === 'sparks') { const chip = chipOf(e.seat, e.key), at = chip ? spot(chip) : silver(e.seat); hits.flames(at.x, at.y + at.r * 0.5, at.r * 2.6, { n: 12 }); }
      if (e.key === 'held') { api.sound('ice'); for (const m of [0, 1]) { const at = body(e.seat, m); fx.burst(at.x, at.y, { n: big ? 26 : 18, colors: ['#ffffff', '#bfeeff', '#8fd6ff'], shape: 'shard', speed: [at.r, at.r * (big ? 4.5 : 3)], size: [at.r * 0.06, at.r * 0.16] }); fx.light(at.x, at.y, at.r * 1.6, '#bfeeff', 600, 0, 0.7); } } else api.sound(e.key === 'grows' ? 'flame' : 'charge');
      await wait(pace.calm ? 600 : big ? 120 : 300);
    },
    /** What would have beaten somebody does not, once. */
    async stand(e, c) { await lastStand(e, c); },
    /** How often a move was used in a row: one more, or the row is over because a turn went by without it. */
    async used(e, c) {
      const mon = v.shown.players[c.seat].team[e.m], was = mon?.used ?? 0;
      if (!mon) return;
      Object.assign(mon, { used: e.n, warm: e.n ? 1 : 0 });
      const f = fighter(c.seat, e.m), at = spot(f.buttons[0].node), { main, light } = toneOf(gemOf(f.id));
      v.paintMonster(c.seat, e.m);
      if (e.n >= was) return pop(f.buttons[0].streak);
      fx.burst(at.x, at.y, { n: Math.min(24, 6 + was * 3), colors: [main, light, '#8b80ad'], shape: 'star', speed: [at.r, at.r * 5], size: [at.r * 0.1, at.r * 0.24], gravity: at.r * 14, life: [400, 800] });
      api.sound('lose');
      await wait(pace.calm ? 600 : 260);
    },
    async swaps(e, c) {
      if (c.actor?.fresh) return tempest(e, c);
      const flown = coins(e, body(c.seat, c.actor?.m ?? 0));
      if (c.steps[c.i + 1]?.key === 'zaps' && !pace.calm) beside(c, flown); else await flown; // an evolution brings both at once
    },
    /** The arena begins. Mostly that is told together with the match, see `large`, but something can come between them: a last stand. */
    async power(e, c) { c.i--; const ms = pace.calm ? 0 : 420; wakes(c, ms); await wait(ms); },

    async evolve(e, c) {
      const p = v.shown.players[c.seat], { names, gems, evolve } = ROSTER[e.id], gem = gemOf(e.id), big = e.form === LAST_FORM;
      c.actor = { m: e.m, k: 1, id: e.id, name: names[e.form], fx: 'bomb', gem, tone: toneOf(gem), tones: gems.map(toneOf), big };
      await meal(p, c.seat, e.m);
      say(c.seat, names[e.form - 1]);
      const f = await bloom.play(c.seat, e.m, e.id, e.form, () => { p.team[e.m].evolved = e.form; paintSide(c.seat); });
      say(c.seat, names[e.form]);
      if (!big || pace.calm) cheer(f);
      if (grown(p)) { // from now on berries are health, and so are those that are left
        const n = p.berries, left = berriesOf(c.seat).take(n, (g) => spot(g));
        p.berries = 0;
        paintSide(c.seat);
        pop(huds[c.seat].berries.node);
        if (n) await eat(c.seat, left, n, fed(c).heal);
      }
      const { always, every, later } = evolve[e.form - 1], room = always.find((x) => x.store)?.store, more = later && every.find((x) => x.swaps)?.swaps;
      if (room) await alone(roomier(room, c)); else if (always.length) await alone(upgrade(c.seat, e.m, e.id, e.form)); else if (more) await alone(tempest({ n: more }, c));
      if (strikes(c.steps[c.i + 1])) await launch(c);
    },
    /** What evolutions bring as a turn begins, or as soon as they are there: both monsters act at once, so nobody waits. Only changes of the board take turns. */
    async every(e, c) {
      const acts = new Map(), { steps } = c, foe = 1 - c.seat, fresh = c.actor?.big && e.m === c.actor.m;
      let i = c.i, own = null, board = Promise.resolve();
      for (; i < steps.length && (steps[i].t === 'every' || (BRINGS.has(steps[i].t) && steps[i].by !== 'match' && !steps[i].arena)); i++) {
        const { t, m, id } = steps[i];
        if (t === 'every') { if (!acts.has(m)) acts.set(m, { m, id, does: [] }); own = acts.get(m); } else if (!WITH_BERRIES(steps[i])) own?.does.push(i);
      }
      c.i = i - 1;
      const nameNow = ({ m, id }) => ROSTER[id].names[v.shown.players[c.seat].team[m]?.evolved ?? LAST_FORM];
      say(c.seat, [...acts.values()].map(nameNow).join(', '));
      api.sound('charge');
      await Promise.all([...acts.values()].map(async ({ m, id, does }) => {
        const f = fighter(c.seat, m), gem = gemOf(id), tone = toneOf(gem), at = body(c.seat, m), to = body(foe, m), of = { ...c, actor: { m, k: 0, id, name: nameNow({ m, id }), gem, tone, tones: [tone], big: false, fresh }, sums: {} };
        if (!fresh) cheer(f);
        pop(f.each);
        fx.light(at.x, at.y, at.r * 1.5, tone.glow, 480, 0, 0.6);
        const spiky = everyOf(v.shown.players[c.seat].team[m]).some((x) => x.does.some((y) => Object.values(y).some((n) => n?.per === 'spikes')));
        if (spiky && does.some((k) => steps[k].t === 'hit')) await hits.shoot(c.seat, v.shown.players[c.seat].spikes, to);
        else if (!pace.calm && !fresh && does.some((k) => ['steal', 'drain', 'hit'].includes(steps[k].t) || (steps[k].t === 'status' && steps[k].seat === foe && steps[k].key !== 'burn'))) { // it reaches over to the other side
          for (let k = 0; k < 3; k++) fx.throwIt(at, to, 220, flying(gem, at.r * 0.34), { delay: k * 30, lift: 0.2 });
          await wait(230);
        }
        for (const k of does) await (steps[k].board ? (board = board.then(() => show(steps[k], { ...of, i: k }))) : show(steps[k], { ...of, i: k }));
      }));
    },
    async charge(e, c) {
      const at = body(c.seat, c.actor?.m ?? 0), glint = c.actor?.fx === 'glint';
      if (e.cells?.length) return spark(e, c);
      api.sound('charge');
      await Promise.all(e.gain.map(([m, g, n]) => load(c.seat, m, g, n, [glint ? { ...at, y: at.y - at.r * 0.95 } : at], 420))); // out of the prism above it
      await wait(pace.calm ? 600 : 200);
    },

    async turn(e, c) {
      await wait(c.mine ? 160 : 260);
      const { seat, swaps, status, less = 0 } = e, other = 1 - seat, flat = v.shown.turn === other || v.shown.players[other].bridge === 2; // while it is their own turn, nobody has to be kept out
      Object.assign(v.shown, { turn: seat, swaps, less, turns: v.shown.turns + 1, fresh: 1 });
      for (const p of v.shown.players) { p.matched = 0; for (const mon of p.team) Object.assign(mon, { warm: 0, fired: [0, 0] }); }
      Object.assign(c, { seat, foe: 1 - seat, mine: seat === me, actor: null }); // what their evolutions bring every turn comes after this
      tray.set(0, less); // the coins of the next turn are all new
      v.shown.players.forEach((p, k) => { Object.assign(p, status[k]); v.paintHud(k); v.paintMonster(k, 0); v.paintMonster(k, 1); });
      v.paintTurn();
      v.teams[seat].forEach((f, m) => hop(f, m * 90));
      if (less) { api.sound('thump'); run(tray.node, [{ translate: '0 0' }, { translate: '0 14%', offset: 0.3 }, { translate: '0 0' }], { duration: 320, easing: 'ease-out' }); }
      if (less && !swaps) await noSwaps(c.steps.slice(c.i + 1).some((x) => x.t === 'turn')); else if (v.stuck()) await noMatch();
      if (e.again) text('One more turn', 'is-again', 900);
      if (flat && v.shown.players[other].bridge === 1) beside(c, bridge(other, true));
      if (v.shown.players[seat].hot) tiles.hop([...tiles.shown.toUpperCase()].flatMap((g, i) => (g === 'B' ? [i] : [])), (i) => (i % W) * 30);
      await wait(seat === me ? 90 : 200);
    },
  };

  /** The matches of this turn: some moves are stronger with every one of them. */
  function counted(seat, n) {
    v.shown.players[seat].matched = n;
    [0, 1].forEach((m) => v.paintMonster(seat, m));
  }

  // ---------------------------------------------------------------- what evolutions and some moves do

  /** Large words over the board, in the middle or at `high`, from 0 to 1. */
  function text(words, cls, ms, high = 0.5) {
    const b = boardBox(), node = el('b', { class: `mm-num is-words ${cls}`, style: { left: `${b.x + b.w / 2}px`, top: `${b.y + b.h * high}px`, maxWidth: `${b.w * 0.94}px` } }, words);
    pops.append(node);
    run(node, [{ transform: 'translate(-50%, -50%) scale(.4)', opacity: 0 }, { transform: 'translate(-50%, -50%) scale(1.1)', opacity: 1, offset: 0.18 }, { transform: 'translate(-50%, -50%) scale(1)', opacity: 1, offset: 0.78 }, { transform: 'translate(-50%, -70%) scale(1)', opacity: 0 }], { duration: ms, easing: 'ease-out', fill: 'both' });
    wait(pace.calm ? Math.max(ms, 1200) : ms).then(() => node.remove());
  }
  /** Something forged flies to the sign of the bonus and stays there. */
  async function forge(e, c, was, paint) {
    const from = body(c.seat, c.actor?.m ?? 0), n = c.actor?.big ? 5 : 3;
    if (e.key === 'rage' && !pace.calm) for (const m of [0, 1]) { const at = body(c.seat, m); fx.light(at.x, at.y, at.r * 1.5, TONES.F.glow, 460, 60, 0.7); fx.burst(at.x, at.y, { n: 14, colors: ['#ffffff', '#fff3b0', TONES.F.light], shape: ['star', 'shard'], speed: [at.r, at.r * 4], size: [at.r * 0.05, at.r * 0.12], gravity: at.r * 4, life: [300, 640], delay: 60 }); }
    api.sound('clink');
    await toSign(e.seat, e.key, paint, {
      n, step: 50, lift: 0.22, from: (i) => ({ x: from.x + (i - (n - 1) / 2) * from.r * 0.4, y: from.y - from.r * 0.2 }), draw: (i, to) => { const turn = Math.atan2(to.y - from.y, to.x - from.x) + Math.PI / 2; return (g, k) => blade(g, 0, 0, from.r * (0.34 - 0.16 * k), turn * k + (1 - k) * (i - 1) * 0.4, TONES.F); },
      land: (to) => fx.burst(to.x, to.y, { n: 9, colors: ['#ffffff', '#fff3b0', TONES.F.light], shape: 'star', speed: [to.r * 3, to.r * 9], size: [to.r * 0.2, to.r * 0.45], life: [240, 460] }),
    });
  }
  /** All gems whose colour a move counts from now on arm themselves. Says how many hits that would be right now, and where everything flies from. */
  async function sprout({ per, of = 1, plus }, tone) {
    const cells = [...tiles.shown].flatMap((g, i) => (g.toUpperCase() === per ? [i] : [])), step = Math.min(45, 420 / (cells.length || 1)), hits = plus * Math.floor(cells.length / of), order = cells.map((_, k) => k * step);
    api.sound('bloom');
    if (hits) text(`+${hits} ${hits > 1 ? 'hits' : 'hit'}`, 'is-leaf is-many', 1200);
    if (pace.calm) { tiles.mark(cells, 'match'); await wait(900); tiles.mark(cells, 'match', false); return { from: [] }; }
    tiles.hop(cells, (i) => order[cells.indexOf(i)], 0.3);
    cells.forEach((i, k) => {
      const p = cellSpot(i), s = p.r * 0.5;
      fx.ring(p.x, p.y, p.r * 0.4, p.r * 1.7, tone.light, 360, 7, order[k]);
      fx.scene(760 - order[k], (g, q, t) => { g.translate(p.x, p.y); g.globalAlpha = Math.min(1, (1 - q) * 8); for (let j = 0; j < 7; j++) { g.save(); g.rotate((j / 7) * Math.PI * 2 + 0.2); g.translate(0, -p.r * 0.95 * fx.out(t / 170)); fx.piece('thorn', s * fx.out(t / 170), j % 2 ? tone.main : tone.light)(g, 0); g.restore(); } }, order[k]);
      wait(order[k]).then(() => k % 3 || api.sound('clink'));
    });
    quake(5, 60);
    await wait(700);
    return { from: cells.map(cellSpot), shape: 'thorn' };
  }
  /** Vines grow round the whole board and hearts open on them, for hits that heal. */
  async function blossom(at, tone) {
    const b = boardBox(), s = b.w / W, near = at.y > b.y + b.h / 2, [y0, y1] = near ? [b.y + b.h, b.y] : [b.y, b.y + b.h], mid = b.x + b.w / 2, half = b.w / 2, all = [];
    api.sound('grow');
    if (pace.calm) return { from: [] };
    for (const side of [-1, 1]) {
      const way = [];
      for (let i = 0; i <= 26; i++) { const d = (i / 26) * (half + b.h + half * 0.86), sway = Math.sin(i * 1.5) * s * 0.1; way.push(d < half ? { x: mid + side * d, y: y0 + sway } : d < half + b.h ? { x: mid + side * half + sway, y: y0 + ((y1 - y0) * (d - half)) / b.h } : { x: mid + side * (half - (d - half - b.h)), y: y1 + sway }); }
      const buds = [3, 8, 13, 18, 23, 26];
      fx.vine(way, buds, s * 0.86, tone, '#ff7fa6', { ms: 1080, grow: 460 });
      all.push(...buds.map((i) => way[i]));
    }
    for (let i = 0; i < 3; i++) wait(150 + i * 170).then(() => api.sound(i < 2 ? 'grown' : 'bloom'));
    fx.frame(b, tone.main, 700, 420, s * 0.55);
    await wait(760);
    return { from: all, shape: 'heart', color: '#ff7fa6' };
  }
  /** An evolution has changed its moves, or what it can keep: that is where the light goes, and a mark stays. The last one is seen on the whole board first. */
  async function upgrade(seat, m, id, form) {
    const f = fighter(seat, m), tone = toneOf(gemOf(id)), at = body(seat, m), changed = sharpened(id, form), last = form === LAST_FORM, { always } = ROSTER[id].evolve[form - 1], counts = last && always.find((u) => GEMS.includes(u.per));
    const { from = [], shape, color } = counts ? await sprout(counts, tone) : last && always.some((u) => u.more === 'heal') ? await blossom(at, tone) : {};
    const nodes = changed.length ? changed.map((k) => f.buttons[k].node) : [f.stock.node], n = from.length || (last ? 12 : 7);
    api.sound('mend');
    nodes.forEach((node, k) => {
      const r = node.getBoundingClientRect(), to = spot(node), wide = r.width / 2;
      for (let i = 0; i < n; i++) fx.throwIt(from[i] ?? at, { x: to.x + ((n > 1 ? i / (n - 1) : 0.5) * 2 - 1) * wide * 0.85, y: to.y }, 300, fx.piece(shape ?? (i % 2 ? fx.shapeOf(gemOf(id)) : 'star'), at.r * (shape ? 0.2 : 0.1), color ?? (i % 3 ? tone.light : '#ffffff'), shape === 'heart' ? 0 : 5), { delay: k * 120 + i * 18, lift: 0.18 });
      wait(pace.calm ? 0 : 300 + k * 120).then(() => {
        node.classList.add('is-better');
        for (let i = 0; i < 3; i++) fx.burst(to.x + (i - 1) * wide * 0.6, to.y, { n: 7, colors: [tone.light, '#ffffff', '#ffe9a8'], shape: 'star', speed: [40, 260], size: [3, 9], life: [300, 680] });
        run(node, [{ scale: 1 }, { scale: 1.08, offset: 0.35 }, { scale: 1 }], { duration: 380, easing: 'ease-out' });
        const { mark } = f.buttons[changed[k]] ?? {};
        if (mark) run(mark, [{ scale: 2.6, opacity: 0 }, { scale: 0.9, opacity: 1, offset: 0.6 }, { scale: 1 }], { duration: 340, easing: 'ease-in' });
        wait(620).then(() => node.classList.remove('is-better'));
      });
    });
    await wait(pace.calm ? 700 : 520);
  }
  /** Every gem of a colour on the board gives charge, and stays where it is. */
  async function spark(e, c) {
    const { cells, gain } = e, step = Math.min(60, 320 / cells.length), at = cells.map((i, k) => ({ ...cellSpot(i), late: k * step })), to = [...new Set(gain.map(([m]) => m))].map((m) => body(c.seat, m)), tone = toneOf(gain[0]?.[1] ?? 'E');
    if (pace.calm) { tiles.mark(cells, 'match'); await wait(500); tiles.mark(cells, 'match', false); }
    tiles.hop(cells, (i) => cells.indexOf(i) * step);
    api.sound('thunder');
    if (to.length) at.forEach((s, k) => { const goal = to[k % to.length]; fx.zigzag(s.x, s.y, goal.x, goal.y, tone, { ms: 300, delay: s.late, width: 6, forks: 1, rough: 0.1 }); fx.ring(s.x, s.y, s.r * 0.4, s.r * 1.5, tone.light, 320, 6, s.late); });
    await Promise.all(gain.map(([m, g, n]) => load(c.seat, m, g, n, at, 320)));
    await wait(pace.calm ? 600 : 40);
  }
  /** Matches count twice from here on: the board gets a beat, and one can already play to it. */
  async function beat() {
    const b = boardBox(), tones = [TONES.E, TONES.L, TONES.C, TONES.B];
    pop(chipOf(0, 'double'));
    text('×2', 'is-double', 900);
    if (pace.calm) { api.sound('bass'); return wait(700); }
    for (let i = 0; i < 3; i++) {
      wait(i * 210).then(() => { api.sound('bass'); run(tiles.node, [{ scale: 1 }, { scale: 1.045, offset: 0.3 }, { scale: 1 }], { duration: 200, easing: 'ease-out' }); });
      fx.frame(b, tones[i].main, 380, i * 210, b.w * 0.13);
    }
    for (let i = 0; i < 4; i++) fx.cone({ x: b.x + b.w * (0.08 + 0.28 * i), y: b.y - b.h * 0.04 }, b.h * 1.02, tones[i].light, 820, i * 60, i % 2 ? 1 : -1);
    await wait(300);
  }
  /** A golden heart goes to the name of whoever has a last stand now. */
  async function hope(e, from, paint) {
    const gold = '#ffd75e', b = boardBox(), s = b.w / W, size = b.h * 0.17, at = pace.calm ? from : { x: b.x + b.w / 2, y: b.y + b.h * 0.24 };
    if (!pace.calm) { // it beats twice over the board, and the gems feel it, before it goes there
      paint();
      chipOf(e.seat, 'stand')?.classList.add('is-coming');
      fx.throwIt(from, at, 230, (g, k) => fx.piece('heart', size * (0.25 + 0.75 * k), gold)(g, k), { lift: 0.15 });
      await wait(220);
      text('Last stand', 'is-last', 1050);
      fx.light(at.x, at.y, size * 3, gold, 900, 0, 0.7);
      fx.scene(700, (g, k) => { g.translate(at.x, at.y); const s = size * fx.out(k * 6) * (1 + 0.18 * Math.max(0, Math.sin(k * Math.PI * 4))); g.save(); fx.piece('heart', s, gold)(g, 0); g.restore(); g.globalAlpha = 0.6; fx.piece('heart', s * 0.5, '#fff3b0')(g, 0); });
      for (let i = 0; i < 2; i++) { wait(90 + i * 340).then(() => { api.sound('heartbeat'); tiles.ripple((at.x - b.x) / s - 0.5, (at.y - b.y) / s - 0.5, { ms: 26, high: 0.2 }); }); fx.ring(at.x, at.y, size * 0.9, b.w * (0.45 + i * 0.14), i ? '#ffffff' : gold, 560, 12, 90 + i * 340); }
    }
    const goes = () => toSign(e.seat, 'stand', paint, {
      from: () => at, n: 1, ms: 420, lift: 0.3, draw: (_, to) => (g, k) => fx.piece('heart', size * (1 - k) + to.r * k, gold)(g, k),
      land: (to) => { api.sound('heartbeat'); fx.ring(to.x, to.y, to.r * 0.6, to.r * 4, '#ffd75e', 420, 7); fx.burst(to.x, to.y, { n: 16, colors: ['#ffd75e', '#fff3b0', '#ffffff'], shape: 'star', speed: [to.r * 3, to.r * 12], size: [to.r * 0.2, to.r * 0.5], life: [260, 560] }); },
    });
    if (pace.calm) return goes();
    alone(wait(690).then(goes));
    await wait(480);
  }
  /** What a last form brings for good is seen on the whole board, before its sign is there. */
  const omens = {
    /** Embers rain on both monsters whose hits burn from now on. */
    async sparks(c) {
      const to = [0, 1].map((m) => body(c.seat, m));
      api.sound('quake');
      for (let i = 0; i < 30; i++) { const at = to[i % 2], x = at.x + (((i * 7) % 15) / 7 - 1) * at.r * 1.2; fx.throwIt({ x: x + at.r * 1.4, y: at.y - at.r * 4.2 }, { x, y: at.y + at.r * (0.1 + ((i * 5) % 7) / 10) }, 380, fx.piece('flame', at.r * (0.12 + (i % 4) * 0.035), i % 3 ? TONES.F.main : TONES.F.light), { delay: i * 15, lift: 0 }); }
      to.forEach((at, m) => { fx.light(at.x, at.y, at.r * 1.9, TONES.F.glow, 620, 360 + m * 90, 0.8); hits.flames(at.x, at.y + at.r * 0.6, at.r * 1.5, { n: 16, delay: 360 + m * 90 }); wait(360 + m * 90).then(() => { cheer(fighter(c.seat, m)); api.sound('flame'); }); });
      quake(8, 380);
      await wait(420);
    },
    /** Snow blows over the board to the other side. */
    async held(c) {
      const from = body(c.seat, c.actor?.m ?? 0), b = boardBox(), to = [0, 1].map((m) => body(c.foe, m));
      api.sound('whoosh');
      for (let i = 0; i < 46; i++) {
        const goal = to[i % 2], start = { x: from.x + (((i * 7) % 11) / 5 - 1) * from.r * 1.2, y: from.y + (((i * 3) % 7) / 3 - 1) * from.r }, end = { x: goal.x + (((i * 5) % 9) / 4 - 1) * goal.r * 1.1, y: goal.y + (((i * 11) % 7) / 3 - 1) * goal.r * 0.9 };
        fx.throwIt(start, end, 460, fx.piece(i % 3 ? 'star' : 'shard', from.r * (0.07 + (i % 5) * 0.025), i % 2 ? '#ffffff' : '#bfeeff', 5), { delay: i * 9, lift: 0.22 * ((i % 5) / 2 - 1) });
      }
      fx.frame(b, '#bfeeff', 700, 120, b.w * 0.12);
      tiles.nudge([...tiles.shown].map((_, i) => [i, 0.05 * (i % 2 ? 1 : -1), c.mine ? -0.12 : 0.12, 60 + (i % 7) * 18]));
      await wait(420);
    },
  };
  /** The clock wakes up over the whole board, goes round, and takes its place beside the name. One can play again as soon as it runs. */
  async function rouse(e, c, paint) {
    const says = `${e.seat === me ? 'Their swaps give you' : 'Your swaps give them'} spikes`, when = { tick: 200, beat: 160, round: 660, full: 960, there: 1360 };
    if (pace.calm || !c.actor?.big) { paint(); pop(chipOf(e.seat, 'ticks')); api.sound('tick'); if (c.actor?.big) text(says, 'is-tick', 1400); return wait(pace.calm ? 1100 : 300); }
    const b = boardBox(), s = b.w / W, at = { x: b.x + b.w / 2, y: b.y + b.h * 0.41 };
    paint();
    const chip = chipOf(e.seat, 'ticks'), to = chip ? spot(chip) : silver(e.seat);
    chip?.classList.add('is-coming');
    fx.clockwork(at, to, b.h * 0.3, c.actor.tone, when);
    text(says, 'is-tick', 1500, 0.91);
    wait(when.tick).then(() => { api.sound('tick'); for (let i = 0; i < 3; i++) tiles.ripple((at.x - b.x) / s - 0.5, (at.y - b.y) / s - 0.5, { ms: 16, high: 0.09, delay: i * when.beat }); });
    wait(when.full).then(() => { api.sound('bells'); quake(7); tiles.ripple((at.x - b.x) / s - 0.5, (at.y - b.y) / s - 0.5, { ms: 26, high: 0.24 }); fx.ring(at.x, at.y, b.h * 0.3, b.w * 0.75, '#ffd469', 520, 14); fx.burst(at.x, at.y, { n: 24, colors: ['#ffd469', '#fff0b8', c.actor.tone.light], shape: 'star', speed: [b.h * 0.8, b.h * 2.2], size: [4, 12], life: [420, 820], drag: 2 }); });
    alone(wait(when.there).then(() => { const now = chipOf(e.seat, 'ticks'); now?.classList.remove('is-coming'); pop(now); api.sound('clink'); fx.ring(to.x, to.y, to.r * 0.6, to.r * 4, '#ffd469', 400, 6); }));
    await wait(when.round - 140);
  }
  /** What a swap of the other side brings: a hand of a clock flies from between the two gems to the number of the spikes, and the sign for that ticks on. All of it beside the match. */
  async function ticked(e, at) {
    const p = v.shown.players[e.seat], own = p.team.find(({ id }) => ROSTER[id].evolve[LAST_FORM - 1].once.some((x) => x.ticks)), add = e.add ?? 1;
    const paint = () => { p.spikes = e.n; v.paintHud(e.seat); for (const m of [0, 1]) { v.paintMonster(e.seat, m); v.paintMonster(1 - e.seat, m); } }, tell = () => spikesBy(e.seat, add);
    if (own) say(e.seat, `${ROSTER[own.id].names[own.evolved]}: +${count(add, 'spike')}`);
    if (pace.calm) { paint(); return tell(); }
    fx.ring(at.x, at.y, at.r * 0.4, at.r * 1.3, '#ffd469', 260, 6);
    await toSign(e.seat, 'spikes', paint, {
      from: () => at, n: Math.min(3, add), ms: 300, step: 60, lift: 0.16, draw: (i, to) => (g, k) => { g.rotate(Math.PI * 2 * k); fx.piece('hand', at.r * 0.75 * (1 - k) + Math.max(8, to.r) * k, i % 2 ? '#ffe9a8' : '#ffd469')(g, 0); },
      land: () => { tell(); api.sound('clink'); run(chipOf(e.seat, 'ticks'), [{ rotate: '0deg' }, { rotate: '-18deg', offset: 0.25 }, { rotate: '10deg', offset: 0.6 }, { rotate: '0deg' }], { duration: 280, easing: 'ease-out' }); },
    });
  }
  /** So many spikes more, or fewer, beside their number. */
  function spikesBy(seat, n) {
    const chip = chipOf(seat, 'spikes'), at = chip ? spot(chip) : silver(seat), node = number(at, [n > 0 ? `+${n}` : `−${-n}`, el('i', { html: SIGNS.spikes })], 'is-spikes', true), half = node.offsetWidth / 2 + 3;
    const b = wrap.getBoundingClientRect(), hp = huds[seat].bar.querySelector('.mm-hp__text').getBoundingClientRect(), left = hp.left - b.left, right = hp.right - b.left, over = hp.top - b.top > at.y && at.x + half > left && at.x - half < right; // where the signs stand above the health, it goes beside that
    node.style.left = `${Math.max(half, Math.min(b.width - half, !over ? at.x : left + right < b.width ? right + half : left - half))}px`; // and it is often close to the edge
  }
  /** Spikes that are shot leave their number as fast as they leave the bar. */
  async function shed({ n, spikes }, seat) {
    const p = v.shown.players[seat], { n: drawn, step } = quillsOf(n), times = pace.calm ? 1 : Math.min(6, drawn);
    spikesBy(seat, -n);
    for (let i = 1; i <= times; i++) { p.spikes = spikes + Math.round(n * (1 - i / times)); v.paintHud(seat); await wait(pace.calm ? 0 : (step * drawn) / times); }
    pop(chipOf(seat, 'spikes'));
    for (const m of [0, 1]) { v.paintMonster(seat, m); v.paintMonster(1 - seat, m); }
  }
  /** Both monsters can keep more from now on: light goes round, and their heaps get room. */
  async function roomier(n, c) {
    const at = body(c.seat, c.actor?.m ?? 0), tones = ['F', 'E', 'L', 'W', 'C'].map((g) => TONES[g].light), to = [0, 1].map((m) => fighter(c.seat, m));
    api.sound('twinkle');
    to.forEach((f, k) => {
      const goal = spot(f.stock.node), wide = f.stock.node.getBoundingClientRect().width / 2;
      for (let i = 0; i < 10; i++) fx.throwIt(at, { x: goal.x + ((i / 9) * 2 - 1) * wide * 0.85, y: goal.y }, 320, fx.piece('star', at.r * 0.11, tones[i % 5], 5), { delay: k * 110 + i * 22, lift: 0.25 });
      wait(pace.calm ? 0 : 340 + k * 110).then(() => {
        number(spot(f.art), `×${n}`, 'is-charge');
        fx.light(goal.x, goal.y, wide * 1.5, '#ffffff', 460, 0, 0.6);
        fx.burst(goal.x, goal.y, { n: 16, colors: tones, shape: 'star', speed: [40, 300], size: [3, 9], life: [320, 720] });
        run(f.stock.node, [{ scale: 1 }, { scale: 1.3, offset: 0.35 }, { scale: 1 }], { duration: 440, easing: 'ease-out' });
      });
    });
    await wait(pace.calm ? 900 : 760);
  }
  /** The whole bottom row becomes water, one gem after the other as the wave goes past. */
  async function flow(e, c) {
    const b = boardBox(), s = b.w / W, dir = c.mine ? 1 : -1, tone = toneOf(e.gem), ms = 560, when = (i) => (((dir > 0 ? i % W : W - 1 - (i % W)) + 1) / (W + 2)) * ms;
    api.sound('splash');
    if (pace.calm) { tiles.mark(e.cells, 'match'); await wait(420); } else {
      wait(120).then(() => api.sound('quake'));
      fx.wave(dir > 0 ? b.x - s : b.x + b.w + s, dir > 0 ? b.x + b.w + s : b.x - s, b.y + b.h, s * 2.7, tone, ms);
      tiles.hop([...tiles.shown].flatMap((_, i) => (Math.floor(i / W) >= 2 && !e.cells.includes(i) ? [i] : [])), (i) => when(i) + 20, 0.34);
      for (const i of e.cells) { const p = cellSpot(i); fx.light(p.x, p.y, s, tone.glow, 420, when(i), 0.8); fx.ring(p.x, p.y, s * 0.3, s * 0.95, tone.light, 420, 7, when(i) + 60); }
      quake(6, 240);
    }
    await wait(tiles.change(e.cells, e.board, when));
  }
  /** A row of seven, or more gems than that at once: light runs over it before it goes. */
  function sweep(cells) {
    const at = cells.map(cellSpot).sort((a, b) => a.x - b.x || a.y - b.y);
    at.forEach((p, i) => { fx.ring(p.x, p.y, p.r * 0.4, p.r * 2, i % 2 ? '#ffffff' : '#ffe9a8', 420, 8, i * 26); fx.burst(p.x, p.y, { n: 4, colors: ['#ffffff', '#ffe9a8'], shape: 'star', speed: [p.r * 3, p.r * 10], size: [p.r * 0.12, p.r * 0.3], delay: i * 26 }); });
    api.sound('jelly');
    quake(8);
  }
  /** Another turn is coming. One can go on with this one while the stars still go round. */
  async function onceMore(seat, big) {
    const chip = chipOf(seat, 'again'), b = boardBox(), mid = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    pop(chip);
    api.sound(big ? 'twinkle' : 'charge');
    if (!big) return wait(pace.calm ? 600 : 300);
    text('Another turn', 'is-again', 1250);
    if (pace.calm) return wait(1100);
    fx.light(mid.x, mid.y, b.w * 0.62, TONES.C.glow, 1150, 0, 0.6);
    fx.loop(mid, Math.min(b.w, b.h) * 0.4, TONES.C, 1250);
    wait(470).then(() => { api.sound('bells'); quake(6, 120); fx.frame(b, TONES.C.main, 620, 0, b.w * 0.1); fx.burst(mid.x, mid.y, { n: 40, colors: [TONES.C.light, '#ffffff', '#ffe9a8'], shape: 'star', speed: [b.w * 0.5, b.w * 1.7], size: [4, 13], life: [600, 1200], drag: 2 }); });
    await wait(420);
  }
  /** A flood of ink goes over the enemy before their charge comes along. */
  function flood(c) {
    const to = [0, 1].map((m) => body(c.foe, m));
    api.sound('splash');
    to.forEach((at, i) => fx.blot(at, at.r * 1.5, 900, i * 90));
    quake(8, 200);
  }
  /** The bridge goes up in front of both monsters, or it has taken a hit and lies flat. `big`: it is there for the first time, and is let down again, for its owner is to move. */
  async function bridge(seat, up, big = false) {
    if (up) api.sound('clink');
    const tall = (k, offset) => ({ transform: `scaleY(${k})`, offset }), rise = [tall(0.2, 0), tall(1.14, 0.6), tall(0.95, 0.8), tall(1, 1)], drop = [tall(1, 0), tall(0.1, 0.55), tall(0.32, 0.78), tall(0.2, 1)];
    v.teams[seat].forEach((f, m) => {
      const { width, left, bottom } = f.gate.getBoundingClientRect(), b = wrap.getBoundingClientRect(), at = { x: left + width / 2 - b.left, y: bottom - b.top }, r = width * 0.2, delay = m * 70;
      if (big) run(f.gate, [tall(0.2, 0), tall(2.1, 0.16), tall(1.66, 0.24), tall(1.8, 0.3), tall(1.8, 0.78), tall(0.1, 0.92), tall(0.2, 1)], { duration: 1500, delay, easing: 'ease-out', fill: 'backwards' });
      else run(f.gate, up ? rise : drop, { duration: up ? 420 : 300, delay, easing: up ? 'ease-out' : 'ease-in', fill: 'backwards' });
      fx.burst(at.x, at.y, { n: big ? 26 : 8, colors: ['#8b80ad', '#d9b27c', '#6b5f8f'], shape: 'dot', speed: [r, r * (big ? 8 : 5)], angle: [-3.2, 0.06], size: [r * 0.1, r * 0.3], life: [300, 640], drag: 3, grow: 1.4, delay: delay + (big ? 170 : up ? 0 : 160) });
    });
    if (big) { wait(230).then(() => api.sound('wham')); quake(11, 230); }
    await wait(pace.calm ? 600 : big ? 460 : up ? 260 : 120);
  }
  /** Anchors hold every swap of this turn. Moves still work, and if there is none either, the turn is over before it has begun. */
  async function noSwaps(over) {
    text(over ? 'No swaps, no moves' : 'No swaps this turn', 'is-held', 1300);
    api.sound('clink');
    await wait(pace.calm ? 1100 : over ? 1050 : 520);
  }
  /** The ice has left nothing to match. */
  async function noMatch() {
    text('Nothing to match', 'is-held', 1300);
    api.sound('ice');
    await wait(pace.calm ? 1100 : 520);
  }
  /** Its zaps are stronger from here on: lightning jumps from its tail to the number, which goes up. That stands on the move for it, whatever has made it stronger. */
  async function charged(e, c, paint) {
    const { team } = v.shown.players[e.seat], actor = c.actor?.m ?? 0, all = [actor, 1 - actor].flatMap((m) => [0, 1].map((k) => [m, k])), [m, k] = all.find(([m, k]) => team[m] && effectsOf(team[m], k).some((x) => x.zaps)) ?? all[0];
    const f = fighter(e.seat, actor), b = fighter(e.seat, m).buttons[k], goal = spot(b.does.offsetParent ? b.does : b.node), from = tailOf(f), at = where(f), n = 1 + Math.min(3, Math.floor(e.n / 3)), { main, light } = TONES.E;
    number({ x: at.x, y: at.y - at.r * 0.1 }, [el('i', { html: SIGNS.zaps }), String(e.n)], 'is-charge');
    api.sound('zap');
    if (!pace.calm) {
      for (let i = 0; i < n; i++) fx.zigzag(from.x, from.y, goal.x + (i - (n - 1) / 2) * goal.r * 1.6, goal.y, TONES.E, { ms: 260, delay: i * 45, width: 4 + Math.min(5, e.n * 0.5), forks: 0, rough: 0.1, dark: true });
      await wait(90);
    }
    paint();
    run(b.does, [{ scale: 1 }, { scale: 1.12, offset: 0.35 }, { scale: 1 }], { duration: 420, easing: 'ease-out' });
    fx.burst(goal.x, goal.y, { n: 12, colors: [main, light, '#fffdf0'], shape: 'bolt', speed: [goal.r * 4, goal.r * 13], size: [goal.r * 0.2, goal.r * 0.5], life: [260, 520] });
    await wait(pace.calm ? 800 : 260);
  }
  /** A storm comes up over the whole board, and its last bolt strikes a new coin: from here on there is one more every turn. If that begins with the next one, the monster keeps the coin until then. */
  async function tempest(e, c) {
    const says = `+${e.n} ${e.n > 1 ? 'swaps' : 'swap'} every turn`, now = e.left !== undefined;
    if (pace.calm) { text(says, 'is-storm', 1400); return now ? coins(e, body(c.seat, c.actor.m)) : wait(900); }
    const b = boardBox(), s = b.w / W, [strike, last] = [230, 480], { main, light, glow } = TONES.E, { each } = fighter(c.seat, c.actor.m);
    if (now) v.shown.swaps = e.left;
    const [coin] = now ? tray.set(e.left) : [], to = spot(coin ?? tray.node), home = each.offsetParent ? spot(each) : body(c.seat, c.actor.m);
    v.paintTurn();
    coin?.classList.add('is-coming');
    api.sound('thunder');
    fx.clouds({ x: b.x, y: b.y - s * 0.1, w: b.w }, s * 0.62, 1500);
    fx.frame(b, main, 620, strike, s * 0.8);
    for (const [i, [x, y]] of [[1, 3], [5, 2], [3, 4]].entries()) { // where they strike the gems jump
      const ms = strike + i * 90, at = { x: b.x + (x + 0.5) * s, y: b.y + (y + 0.5) * s };
      fx.zigzag(at.x + (i - 1) * s * 0.7, b.y, at.x, at.y, TONES.E, { ms: 300, delay: ms, width: 9, forks: 2, rough: 0.1, dark: true });
      fx.ring(at.x, at.y, s * 0.2, s * 1.5, light, 360, 9, ms + 20);
      tiles.ripple(x, y, { ms: 24, high: 0.2, delay: ms });
    }
    wait(last - 40).then(() => { api.sound('zap'); api.sound('wham'); quake(11); });
    fx.zigzag(b.x + b.w * 0.56, b.y, to.x, to.y, TONES.E, { ms: 360, delay: last - 30, width: 15, forks: 3, rough: 0.09, dark: true });
    fx.light(to.x, to.y, s * 2.6, glow, 560, last);
    fx.ring(to.x, to.y, to.r, s * 2.4, light, 460, 12, last + 20);
    fx.burst(to.x, to.y, { n: 30, colors: [main, light, '#fffdf0'], shape: ['bolt', 'star'], speed: [s * 2, s * 9], size: [s * 0.08, s * 0.2], life: [360, 760], delay: last });
    wait(last).then(() => { coin?.classList.remove('is-coming'); run(coin, [{ scale: 3 }, { scale: 0.85, offset: 0.5 }, { scale: 1.12, offset: 0.75 }, { scale: 1 }], { duration: 460, easing: 'ease-out' }); text(says, 'is-storm', 1200); });
    if (!now) {
      for (let i = 0; i < e.n; i++) fx.throwIt(to, home, 620, coinPiece(s * 0.42, 3), { delay: last + 40 + i * 120, lift: 0.3 });
      wait(last + 660).then(() => { pop(each); fx.burst(home.x, home.y, { n: 14, colors: [main, light, '#ffffff'], shape: 'star', speed: [s, s * 4], size: [s * 0.06, s * 0.16], life: [260, 520] }); });
    }
    await wait(last + 60);
  }
  /** Every berry on the board is on fire for the other side from now on. */
  async function heat(e, c) {
    if (!e.n) return;
    const cells = tiles.wear('hot', 'B', true), from = body(c.seat, c.actor?.m ?? 0);
    api.sound('flame');
    cells.forEach((i, k) => { const to = cellSpot(i); fx.throwIt(from, to, 300, fx.piece('flame', to.r * 0.7, k % 2 ? TONES.F.main : TONES.F.light), { delay: k * 22, lift: 0.3 }); hits.flames(to.x, to.y, to.r * 1.6, { n: 9, delay: 290 + k * 22 }); });
    tiles.hop(cells, (i) => 290 + cells.indexOf(i) * 22);
    pop(chipOf(e.seat, 'hot'));
    await wait(pace.calm ? 900 : 640);
    v.paintTurn(); // from here on they are hot only while the one who has to fear them is to move
  }

  // ---------------------------------------------------------------- a large match, and what the arena does with it

  /** Small pieces of gems that go, each after so many ms. */
  const shatter = (groups, when = () => 0) => { for (const [g, at] of groups) for (const i of at) { const s = cellSpot(i); fx.burst(s.x, s.y, { n: 4, colors: [toneOf(g).main, toneOf(g).light], shape: 'dot', speed: [s.r * 2, s.r * 7], size: [s.r * 0.08, s.r * 0.2], life: [220, 420], line: false, drag: 4, delay: when(i) }); if (tiles.frozen.includes(i)) chips(s, 5, when(i)); } };
  /** The ice of one gem goes to pieces. */
  const chips = (s, n, delay = 0) => fx.burst(s.x, s.y, { n, colors: ['#ffffff', '#d6f6ff', '#8fdcff'], shape: 'shard', speed: [s.r * 3, s.r * 13], size: [s.r * 0.14, s.r * 0.4], gravity: s.r * 24, drag: 1.2, life: [420, 900], delay });
  /** Nothing was left to match, so all ice goes at once and everything in it is collected: the moment for which somebody has frozen the whole board. */
  async function deepFreeze(e, c) {
    const cells = e.groups.flatMap(([, at]) => at), n = cells.length, own = Math.max(0, v.shown.players[c.seat].team.findIndex((mon) => [0, 1].some((k) => effectsOf(mon, k).some((x) => x.freeze)))), from = body(c.seat, own), f = fighter(c.seat, own);
    const b = boardBox(), s = b.w / W, mid = { x: b.x + b.w / 2, y: b.y + b.h / 2 }, strong = Math.min(1, n / 24), white = { main: '#d6f6ff', dark: '#3d7fb0', light: '#ffffff', glow: '#bfeeff' }, dir = c.mine ? 1 : -1;
    const lit = el('i', { class: 'mm-lit', style: { left: `${b.x - 6}px`, top: `${b.y - 6}px`, width: `${b.w + 12}px`, height: `${b.h + 12}px` } }), sum = () => text(count(n, 'gem'), 'is-frost is-many', 1100);
    say(c.seat, 'Deep freeze');
    pops.prepend(lit);
    if (pace.calm) {
      text('Deep freeze', 'is-frost', 1500);
      tiles.mark(cells, 'match');
      await wait(1400);
      sum();
      tiles.crack(cells);
      await wait(900);
      tiles.burst(cells);
      beside(c, ...gather(e, c, (gem) => e.groups.flatMap(([g, at]) => (g === gem || g === '*' ? at : [])).map(cellSpot)));
      tiles.fall(e.board);
      return lit.remove();
    }
    const lead = 420 + 420 * strong, lines = 4 + Math.round(5 * strong);
    run(lit, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out', fill: 'both' });
    api.sound('hush');
    cheer(f);
    text('Deep freeze', 'is-frost', lead + 260);
    fx.ring(from.x, from.y, from.r * 0.5, from.r * 2.4, '#d6f6ff', 420, 9);
    fx.frame(b, '#bfeeff', 700, 0, s);
    for (let i = 0; i < lines; i++) { // it cracks from one edge to the other, more and more
      const k = (i * 0.618) % 1, at = 220 + (i / lines) * (lead - 300), side = i % 3;
      const [x0, y0, x1, y1] = side === 0 ? [b.x + b.w * k, b.y + b.h, b.x + b.w * (1 - k * 0.8), b.y] : side === 1 ? [b.x, b.y + b.h * (0.2 + 0.7 * k), b.x + b.w, b.y + b.h * (0.9 - 0.7 * k)] : [b.x + b.w, b.y + b.h * k, b.x + b.w * 0.1, b.y + b.h * (1 - k * 0.6)];
      fx.zigzag(x0, y0, x1, y1, white, { ms: lead - at + 120, delay: at, width: 5 + 3 * strong, forks: 3, rough: 0.07, dark: true });
      wait(at).then(() => { api.sound(i % 2 ? 'ice' : 'crunch'); tiles.nudge(cells.filter((_, q) => q % lines === i).map((q) => [q, 0.06 * (q % 2 ? 1 : -1), 0.05])); });
    }
    await wait(lead);
    // and now all of it
    api.sound('quake'); api.sound('glory');
    tiles.crack(cells);
    quake(8 + 9 * strong);
    fx.light(mid.x, mid.y, b.w * (0.5 + 0.35 * strong), '#dff6ff', 620);
    for (let i = 0; i < 2; i++) fx.ring(mid.x, mid.y, s * 0.6, b.w * (0.6 + 0.3 * i), i ? '#8fdcff' : '#ffffff', 660, s * 0.26, i * 130);
    for (const i of cells) chips(cellSpot(i), n > 20 ? 4 : 6);
    sum();
    const far = (i) => (c.mine ? H - 1 - Math.floor(i / W) : Math.floor(i / W)) * 34 + (cells.indexOf(i) % 5) * 12, when = (i) => 330 + far(i), dx = (i) => ((from.x - b.x) / s - 0.5 - (i % W)) * 0.35;
    tiles.burst(cells, (i) => ({ ms: when(i) + 200, easing: 'linear', way: [{}, { y: -0.16, size: 1.26, offset: 0.3 }, { y: -0.1, size: 1.16, offset: when(i) / (when(i) + 200) }, { x: dx(i), y: dir * 1.5, size: 0.35, opacity: 0 }] }));
    wait(330).then(() => api.sound('gather'));
    run(lit, [{ opacity: 1 }, { opacity: 0 }], { duration: 420, delay: 300, easing: 'ease-in', fill: 'forwards' });
    beside(c, ...gather(e, c, (gem) => e.groups.flatMap(([g, at]) => (g === gem || g === '*' ? at : [])).map((i) => { const at = cellSpot(i); return { x: at.x + dx(i) * s * 0.7, y: at.y + dir * s, r: at.r, late: when(i) + 110 }; })));
    await wait(tiles.fall(e.board, () => 330 + (H - 1) * 34 + 90));
    lit.remove();
  }

  /** A coin of its own for each new swap, from the match or the monster that earned it. */
  async function coins(e, from) {
    v.shown.swaps = e.left;
    const fresh = tray.set(e.left);
    v.paintTurn();
    api.sound('charge');
    if (pace.calm) return wait(400);
    fresh.forEach((coin, i) => {
      const to = spot(coin), delay = i * 110;
      coin.classList.add('is-coming');
      fx.throwIt(from, to, 420, coinPiece(to.r, 2), { delay, lift: 0.3 });
      wait(420 + delay).then(() => { coin.classList.remove('is-coming'); pop(coin); fx.ring(to.x, to.y, to.r * 0.6, to.r * 1.9, '#ffe9a8', 360, 6); });
    });
    await wait(260 + fresh.length * 110);
  }

  /**
   * What a match brings if it is large, while its gems still fall: a coin for one more swap, and the arena begins. After `ms` they lie still, and what
   * it does comes true: see powers.js.
   */
  function large({ groups }, c, ms) {
    const { steps } = c, [, most] = groups.reduce((a, b) => (b[1].length > a[1].length ? b : a), ['', []]);
    c.power = null;
    if (steps[c.i + 1]?.t !== 'swaps' || steps[c.i + 2]?.t !== 'power') return;
    beside(c, coins(steps[++c.i], cellSpot(most[1] ?? 0)));
    wakes(c, ms);
  }
  /** The next step is the arena that begins. */
  function wakes(c, ms) {
    c.power = null;
    const { steps } = c, { at, size } = steps[++c.i], next = steps[c.i + 1], cells = next?.cells ?? next?.groups?.flatMap(([, own]) => own) ?? [], { arena } = v.shown, box = boardBox(), s = box.w / W, sign = power.children[size > LARGE ? 1 : 0];
    say(c.seat, el('b', {}, `${ARENAS[arena].name}: `), ARENAS[arena].power.name);
    sign.classList.add('is-on');
    run(power, [{ scale: 1 }, { scale: 1.16, offset: 0.3 }, { scale: 1 }], { duration: 420, easing: 'ease-out' });
    wait(1300).then(() => sign.classList.remove('is-on'));
    if (!next?.arena || next.t !== kindOf(ARENAS[arena].power.four[0]) || !(cells.length || next.t === 'charge')) return; // nothing to change, or the other page sends something else than this arena does
    try {
      c.power = powers[arena]({ s, box, X: (k) => box.x + (k + 0.5) * s, Y: (k) => box.y + (k + 0.5) * s, at: cellSpot(at), place: at, cells, gem: next.gem, large: size > LARGE, dir: c.mine ? 1 : -1, mons: [0, 1].map((m) => body(c.seat, m)) });
      c.power.omen(ms);
    } catch (err) { c.power = null; console.error(`[monsters] could not show "${ARENAS[arena].power.name}"`, err); return; } // it happens all the same
    const delay = c.power.run ?? ms;
    run(flare, [{ opacity: 0 }, { opacity: size > LARGE ? 0.9 : 0.6, offset: 0.25 }, { opacity: 0 }], { duration: 800, delay, easing: 'ease-out' });
    if (size > LARGE) run(answer, [{ opacity: 0, transform: 'translateY(3%)' }, { opacity: 0.9, transform: 'none', offset: 0.2 }, { opacity: 0.9, offset: 0.5 }, { opacity: 0, transform: 'none' }], { duration: 1000, delay, easing: 'ease-out' });
    if (next.t === 'charge') { c.i++; beside(c, surge(next, c)); } // nothing on the board has to lie still for that
  }

  /** Shows something beside the next steps, and whatever goes wrong with that does not stop them. */
  const beside = (c, ...all) => c.loose.push(...all.map(safe));
  const safe = (one) => one.catch((err) => console.error('[monsters] could not show all of it', err));
  /** Only looks good and changes nothing: it goes on by itself, and one can play meanwhile. With less movement there is time to read it first. */
  const alone = (one) => { const all = safe(one); return pace.calm ? all : undefined; };

  /** Something takes gems that are no match: a move, an evolution or the arena. */
  async function take(e, c) {
    const cells = e.groups.flatMap(([, at]) => at), { actor } = c;
    if (!cells.length) return;
    if (e.by === 'eaten') { tiles.burst(cells); return void await wait(tiles.fall(e.board)); } // they went into the bite, see swallow()
    if (pace.calm || !e.arena) tiles.mark(cells, 'match');
    if (pace.calm) await wait(700);
    const box = boardBox(), s = box.w / W, X = (k) => box.x + (k + 0.5) * s, Y = (k) => box.y + (k + 0.5) * s, name = actor?.big && e.by === 'colour' ? 'swallow' : actor?.fx;
    if (!e.arena) api.sound({ log: 'quake', swallow: 'gather', hole: 'drain' }[name] ?? SOUND[actor?.gem] ?? 'cosmos');
    const { how, late, out } = (pace.calm ? null : e.arena ? c.power?.strike() : fx.field(name, e.by, { s, box, X, Y, at: cellSpot, cells, from: body(c.seat, actor?.m ?? 0), tone: actor?.tone ?? TONES.C, gem: actor?.gem ?? 'C', dir: c.mine ? 1 : -1 })) ?? {}, when = (i) => how?.(i).delay ?? 0;
    shatter(e.groups, when);
    tiles.burst(cells, how);
    beside(c, ...gather(e, c, (gem) => e.groups.flatMap(([g, at]) => (g === gem || g === '*' ? at : [])).map((i) => (out ? { r: 1, ...out(i) } : cellSpot(i)))));
    await wait(tiles.fall(e.board, late && ((x) => late(x, cells))));
  }
  /** The arena makes other gems out of some. */
  async function turnOver(e, c) {
    if (pace.calm) { tiles.mark(e.cells, 'match'); await wait(500); }
    const ms = tiles.change(e.cells, e.board, c.power?.strike().when);
    if (pace.calm) { tiles.mark(e.cells, 'match'); await wait(500); tiles.mark(e.cells, 'match', false); } else await wait(ms);
  }
  /** The arena charges the monsters. */
  async function surge(e, c) {
    await wait(pace.calm ? 0 : c.power.run);
    api.sound('charge');
    for (const m of [0, 1]) {
      const own = e.gain.filter(([of]) => of === m), at = body(c.seat, m);
      if (own.length) number({ x: at.x, y: at.y - at.r * 0.15 }, [`+${own.reduce((sum, [, , n]) => sum + n, 0)}`, own.map(([, g]) => el('i', { html: gem(g) }))], 'is-charge');
    }
    await Promise.all(e.gain.map(([m, g, n]) => load(c.seat, m, g, n, [body(c.seat, m)], 260)));
    await wait(pace.calm ? 700 : 0);
  }

  /** Shows one step, and whatever goes wrong with that does not stop the others. */
  async function show(e, c) {
    try { await STEP[e.t]?.(e, c); } catch (err) { console.error(`[monsters] could not show "${e.t}"`, err); }
    if (e.board) { v.shown.board = e.board; if (v.shown.frost !== null) { if (e.board === e.board.toUpperCase()) v.shown.frost = null; v.paintIce(); } }
  }

  /** Charge that a monster loses: `how` shows what becomes of it. */
  function lose(seat, all, how) {
    for (const m of [0, 1]) {
      const lost = all.filter(([of]) => of === m), f = fighter(seat, m), mon = v.shown.players[seat].team[m];
      if (!lost.length || !mon) continue;
      const at = spot(f.stock.node);
      for (const [, g, n] of lost) {
        const heap = f.stock.heap(g);
        if (heap) how(heap, n);
        mon.charge[g] = Math.max(0, mon.charge[g] - n);
      }
      v.paintMonster(seat, m);
      number(at, [`−${lost.reduce((sum, l) => sum + l[2], 0)}`, el('i', { html: gem(lost.length > 1 ? '*' : lost[0][1]) })], 'is-drain');
    }
  }

  /** Gems from the top of a heap go up in the air. */
  const rise = (heap, n) => heap.take(n, (x) => spot(x)).forEach((s, i) => {
    const draw = flying(heap.gem, s.r);
    fx.throwIt(s, { x: s.x + s.r * (i % 2 ? 1.2 : -1.2), y: s.y - s.r * 7 }, 620, (g, k) => { g.globalAlpha = 0.75 * (1 - k); draw(g, k * 0.3); }, { delay: i * 26, lift: 0 });
  });

  const pop = (node) => run(node, [{ scale: 1 }, { scale: 1.45, offset: 0.35 }, { scale: 1 }], { duration: 360, easing: 'ease-out' });

  /** Berries go into a monster, and a swap. */
  async function meal(p, seat, m) {
    const to = body(seat, m), price = EVOLVE_COST[p.team[m].evolved];
    spendCoin(to);
    pay(berriesOf(seat), price, to, 240, 80);
    p.berries = Math.max(0, p.berries - price);
    paintSide(seat);
    await wait(pace.calm ? 0 : 210);
  }

  /** More health. What a hit takes from the enemy comes from there, and there is one number for a whole row of them. */
  async function gainHealth(e, c, words) {
    const m = c.actor?.m ?? 0, at = body(e.seat, m), h = huds[e.seat], great = c.actor?.big, before = c.steps[c.steps.indexOf(e) - 1], stolen = before?.t === 'hit' && ['move', 'spikes'].includes(before.why);
    if (stolen && !pace.calm) {
      const from = body(1 - e.seat, m), to = spot(h.heart);
      for (let i = 0; i < 3; i++) fx.throwIt({ x: from.x + (i - 1) * from.r * 0.4, y: from.y }, to, 300, fx.piece('heart', Math.max(6, to.r * 0.9), i % 2 ? '#ff8d9e' : '#a6f58b'), { delay: i * 26, lift: 0.22 });
      await wait(290);
    }
    leaves(e, c);
    if (e.t === 'max') pop(h.most);
    if (stolen) { pop(h.heart); number(spot(h.value), `+${e.n}`, 'is-heal', true); api.sound('mend'); return wait(pace.calm ? 300 : 60); }
    number(at, words, great ? 'is-heal is-great' : 'is-heal');
    fx.burst(at.x, at.y + at.r * 0.4, { n: great ? 34 : 14, colors: ['#7dea7c', '#d6ffb8', '#ffffff'], shape: great ? ['leaf', 'heart', 'star'] : 'star', speed: [at.r * 0.5, at.r * (great ? 3.4 : 2)], angle: [-2.3, -0.8], size: [at.r * 0.04, at.r * (great ? 0.16 : 0.11)], spread: at.r * 0.7, gravity: -at.r * 1.2, life: [500, great ? 1300 : 950] });
    fx.light(at.x, at.y, at.r * (great ? 2.4 : 1.5), '#7dea7c', 560, 0, 0.55);
    if (great && !pace.calm) { const to = spot(h.heart); for (let i = 0; i < 10; i++) fx.throwIt({ x: at.x + (i - 4.5) * at.r * 0.2, y: at.y }, to, 420, fx.piece('leaf', at.r * 0.13, i % 2 ? '#7dea7c' : '#d6ffb8', 6), { delay: i * 30, lift: 0.3 }); }
    api.sound('mend');
    await wait(pace.calm ? 600 : great ? 400 : 380);
  }

  /** Gems on the board that throw something themselves, for the last hits of a move that counts them: [[cells of the one hit], [of the next]]. */
  function throwers({ does, k }, n) {
    const { base = 1, per, of = 1 } = effectsOf(does, k).find((x) => x.hit !== undefined)?.times ?? {}, cells = GEM_NAMES[per] ? [...tiles.shown.toUpperCase()].flatMap((g, i) => (g === per ? [i] : [])) : [];
    return Array.from({ length: Math.min(n - base, Math.floor(cells.length / of)) }, (_, i) => cells.slice(i * of, (i + 1) * of));
  }

  /** What a move does before its first hit is seen before that: then the attack waits for it. */
  async function begin(c) {
    let k = c.i + 1;
    while (['status', 'shoot'].includes(c.steps[k]?.t)) k++;
    c.waits = k > c.i + 1 && strikes(c.steps[k]);
    if (c.waits && c.actor.fx === 'kaboom') return blast(c, k);
    if (!c.waits) await launch(c);
  }
  /** A bomb brings its fire along: all of it is there at once, and the whole board feels it. `k`: its hit. */
  async function blast(c, k) {
    const early = c.steps.slice(c.i + 1, k), b = boardBox(), s = b.w / W, to = body(c.foe, c.actor.m);
    Object.assign(c, { waits: false, i: k - 1 });
    await launch(c, k, early.reduce((n, e) => n + (e.key === 'burn' ? e.add ?? 0 : 0), 0));
    beside(c, ...early.map((e) => show(e, c)));
    api.sound('quake');
    quake(14);
    tiles.ripple((to.x - b.x) / s - 0.5, (to.y - b.y) / s - 0.5, { ms: 34, high: 0.34 });
  }
  /**
   * A wave eats some rows, and every gem goes as it gets there: what is water leaps out of it at the enemy, the others are washed away, and nothing flies to a heap. See `tide` in moves.js.
   * `eaten`: the step that tells which. After a blow that ends the match there is none: then it is what the move would eat, and paintAll puts it back, because the rules have left it there.
   */
  function swallow({ actor: { m, does }, seat, mine }, eaten) {
    const low = effectsOf(does, does.k).find((x) => x.eat)?.low ?? 1, cells = [...new Set(eaten?.groups.flatMap(([, at]) => at) ?? Array.from({ length: low * W }, (_, i) => (H - low) * W + i))], water = cells.filter((i) => tiles.shown[i].toUpperCase() === 'W'), others = cells.filter((i) => !water.includes(i));
    const { dir, run, fly, when, hit: due } = tideOf(mine ? 1 : -1), own = body(seat, m), more = Math.max(0, (does.was?.W ?? 0) - water.length); // Encore bites as hard as the first time, with less water it has to bring the rest
    if (pace.calm) { tiles.mark(water, 'match'); tiles.mark(others, 'gone'); if (!eaten) wait(900).then(() => { tiles.mark(water, 'match', false); tiles.mark(others, 'gone', false); }); return null; }
    shatter(others.map((i) => [tiles.shown[i].toUpperCase(), [i]]), when);
    water.filter((i) => tiles.frozen.includes(i)).forEach((i) => chips(cellSpot(i), 5, when(i)));
    if (water.length >= FLOOD) { wait(120).then(() => api.sound('quake')); quake(6, 240); tiles.hop([...tiles.shown].flatMap((_, i) => (cells.includes(i) ? [] : [i])), (i) => when(i) + 20, 0.2); }
    const drops = [...water.map((i) => ({ ...cellSpot(i), late: when(i) })), ...Array.from({ length: more }, (_, k) => ({ ...own, r: own.r * 0.5, late: (run * k) / more }))], hit = due(drops);
    wait(hit - 60).then(() => api.sound('crunch'));
    tiles.burst(cells, (i) => (water.includes(i) ? { ms: 60, delay: when(i), way: [{}, { opacity: 0 }] } : { ms: 300, delay: when(i), way: [{}, { x: dir * 0.6, y: -0.5, turn: dir * 70, size: 0.92, offset: 0.4 }, { x: dir * 1.5, y: -0.15, turn: dir * 200, size: 0.2, opacity: 0 }] }));
    return { dir, run, fly, hit, drops, deep: new Set(cells.map((i) => Math.floor(i / W))).size };
  }

  /** The attack itself, up to its first impact. `i`: the step that begins it. `heat`: the burn that comes with it. */
  async function launch(c, i = c.i + 1, heat = 0) {
    const { actor, seat, foe, steps } = c, f = fighter(seat, actor.m), from = body(seat, actor.m), to = body(foe, actor.m), after = steps.slice(i), burn = after.find((e) => e.key === 'burn'), chip = chipOf(foe, 'burn');
    const cleared = after.find((e) => e.t === 'clear' && e.by !== 'match' && !e.arena), cells = cleared?.groups.flatMap(([, at]) => at) ?? [], targets = cleared && cells.map(cellSpot), { row } = rowOf(steps, i), n = Math.max(1, row.length), beats = beatsOf(n), given = after[0]?.t === 'charge' ? after[0].gain[0] : null;
    const spots = c.spots = fan(n).map(([x, y]) => ({ x: to.x + x * to.r, y: to.y + y * to.r, r: to.r })), helpers = actor.does ? throwers(actor, n) : [];
    if (ON_SELF.has(actor.fx)) cheer(f); else lunge(f, to, actor.fx);
    api.sound({ bite: 'crunch', bark: 'crunch', snap: 'crunch', claws: 'slash', scratch: 'slash', slash: 'slash', thorns: 'slash', spikes: 'clink', wall: 'guard', crush: 'thump', bomb: 'swap', shards: 'ice', lance: 'ice', nip: 'crunch', fizz: 'crunch', tide: 'splash', storm: 'thunder', kaboom: 'swap', quills: 'tick', sonic: 'bass', bass: 'bass', encore: 'bass', drill: 'stampede', stoke: 'clink', glint: 'twinkle', horizon: 'drain' }[actor.fx] ?? SOUND[actor.gem] ?? 'cosmos');
    if (!ON_SELF.has(actor.fx) && !pace.calm) await wait(FAR.has(actor.fx) ? 60 : 170);
    if (cleared?.by === 'ice' && !pace.calm) cells.forEach((k, j) => wait(j * Math.min(26, 200 / cells.length)).then(() => tiles.crack([k])));
    helpers.forEach((cells, k) => tiles.hop(cells, () => 60 + beats[n - helpers.length + k]));
    const paid = Object.values(actor.paid ?? {}).reduce((sum, k) => sum + k, 0), quills = c.shot?.n ?? actor.does?.shot ?? 0; // Encore only copies them, and then nobody has fewer
    if (c.shot) beside(c, shed(c.shot, seat));
    if (actor.fx === 'quills' && !pace.calm) { const { stand, go } = quillsOf(quills); wait(stand - 80).then(() => api.sound('whoosh')); wait(go).then(() => api.sound('slash')); }
    if (actor.fx === 'horizon') { const b = boardBox(), s = b.w / W, { much, feed } = feeding(paid); tiles.lean((to.x - b.x) / s - 0.5, (to.y - b.y) / s - 0.5, feed + 130, much); }
    await fx.move(actor.fx, {
      from, to, tone: actor.tone, tones: actor.tones, gem: actor.gem, board: boardBox(), targets, strong: actor.k === 1, stage: { w: wrap.clientWidth, h: wrap.clientHeight }, friends: [0, 1].map((m) => body(seat, m)),
      spots, beats, quills, homes: c.shot && hits.along(seat, quillsOf(quills).n), helpers: helpers.map((cells) => cells.map(cellSpot)), power: row[0]?.[0].n ?? burn?.add ?? after.find((e) => e.key === 'zaps')?.n ?? 0, tail: actor.fx === 'zap' ? tailOf(f) : null, heat, pile: chip && spot(chip), bite: actor.fx === 'tide' ? swallow(c, cleared) : null, paid, into: given && toneOf(given[1]),
    });
  }

  const over = (f) => { const at = spot(f.art); return { x: at.x, y: at.y - at.r * 0.95 }; };
  function banner(at, name, tone) {
    const node = el('b', { class: 'mm-call', style: { left: `${at.x}px`, top: `${at.y}px`, '--tone': tone.main, '--tone-dark': tone.dark } }, name);
    pops.append(node);
    run(node, [{ transform: 'translate(-50%,-20%) scale(.5)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.08)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.8 }, { transform: 'translate(-50%,-90%) scale(1)', opacity: 0 }], { duration: 1000, easing: 'ease-out', fill: 'both' });
    wait(1000).then(() => node.remove());
  }

  /** The last blow. */
  async function fall(seat) {
    await wait(260);
    for (const f of v.teams[seat]) {
      f.node.classList.add('is-down');
      run(f.art, [{ transform: 'none' }, { transform: 'translateY(-9%) rotate(-7deg)', offset: 0.35 }, { transform: 'translateY(8%) rotate(12deg) scale(.92)', offset: 0.8 }, { transform: 'translateY(5%) rotate(9deg) scale(.94)' }], { duration: 760, easing: 'ease-in' });
    }
    api.sound('thump');
    await wait(620);
    for (const f of v.teams[1 - seat]) cheer(f);
    await wait(650);
  }

  const hits = createStrikes(v, { spot, body, silver, fighter, number, flinch, quake, pop, say, beside, show, fall, toneOf, chipOf, toSign, leaves });
  const bloom = createBloom(v, { spot, gemOf, toneOf, boardBox, cellSpot, quake, fighter, words: (seat, m, id, form) => nextLine({ ...v.shown.players[seat].team[m], evolved: form - 1 }, v.shown, seat) });

  // ---------------------------------------------------------------- whole actions

  return {
    /** A monster was chosen, and perhaps the battle begins with that. */
    async pick(from, next) {
      const { seat, id } = next.last;
      Object.assign(from.players[seat], { team: next.players[seat].team });
      from.turn = next.phase === 'pick' ? next.turn : from.turn;
      v.paintAll();
      const node = id && wrap.querySelector(`[data-testid="pick-${id}"]`);
      api.sound('charge');
      if (node) { cheer({ art: node.querySelector('.mm-art:not(.is-shadow)') }); const at = spot(node.firstElementChild), tone = toneOf(gemOf(id)); fx.burst(at.x, at.y, { n: 26, colors: [tone.main, tone.light, '#ffffff'], shape: 'star', speed: [at.r, at.r * 4], size: [5, 12], life: [450, 900] }); }
      await wait(next.phase === 'pick' ? 300 : 1000);
      if (next.phase === 'pick') return;
      const leaving = run(wrap.querySelector('.mm-pick'), [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.06)' }], { duration: 300, fill: 'forwards' });
      await wait(300);
      Object.assign(from, structuredClone(next));
      v.paintAll();
      leaving?.cancel();
      for (const s of [0, 1]) v.teams[s].forEach((f, m) => {
        const dir = s === me ? -1 : 1;
        run(f.node, [{ transform: `translateX(${dir * 70}%)`, opacity: 0 }, { transform: `translateX(${dir * -4}%)`, opacity: 1, offset: 0.7 }, { transform: 'none' }], { duration: 560, delay: 120 + m * 130, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
      });
      run(tiles.node, [{ transform: 'scale(.8)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 460, easing: 'cubic-bezier(.2,.8,.2,1)' });
      const [who, what] = startLine(next.turn === me, nameOf(1 - me));
      start.className = `mm-start is-${sideOf(next.turn)}`;
      render(start, el('b', {}, who), el('span', {}, what));
      run(start, [{ scale: 0.6, opacity: 0 }, { scale: 1.05, opacity: 1, offset: 0.55 }, { scale: 1 }], { duration: 420, delay: 240, easing: 'ease-out', fill: 'backwards' });
      wait(3400).then(async () => { if (start.firstChild) run(start, [{ opacity: 1 }, { opacity: 0 }], { duration: 260 }); await wait(200); start.replaceChildren(); }); // meanwhile it can be played already
      await wait(760);
    },

    async action(next) {
      const { seat, steps } = next.last, mine = seat === me, c = { seat, foe: 1 - seat, mine, next, actor: null, steps, i: 0, loose: [], known: [{}, {}], power: null, sums: {}, hits: 0 }, land = () => Promise.all(c.loose.splice(0));
      start.replaceChildren();
      if (!mine) await wait(120);
      for (c.i = 0; c.i < steps.length; c.i++) { if (!FLOWS.has(steps[c.i].t)) await land(); await show(steps[c.i], c); }
      await land();
      if (!mine) await wait(80);
    },
    /** A touch or a key ends an evolution that is on stage. */
    hurry: bloom.hurry,
    /** Ends what is playing, because the screen is set to another state. */
    cancel() { bloom.drop(); pace.drop(); fx.stop(); pops.replaceChildren(); start.replaceChildren(); bloom.clear(); wrap.querySelectorAll('.is-coming').forEach((node) => node.classList.remove('is-coming')); },
    stop: fx.stop,
    nameOf,
  };
}
