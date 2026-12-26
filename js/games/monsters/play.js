// Plays what an action did, step by step (see `last.steps` in logic.js). Every step first shows and then moves `shown`, the state on
// screen, to the values it carries. With reduced motion the same things happen in place, with time to read them.
import { el, render } from '../../core/dom.js';
import { startLine } from './about.js';
import { ARENAS, swapsToGrow } from './arenas.js';
import { TONES, gemSVG } from './art.js';
import { everyTurn, phraseFor, wordsFor } from './effects.js';
import { EVOLVE_COST } from './logic.js';
import { RACES, goalOf } from './races.js';
import { LAST_FORM, priceOf, ROSTER } from './roster.js';
import { awakening, lightOf } from './scenes.js';
import { drawn, gifts } from './signs.js';
import { coinPiece } from './tray.js';

const MELEE = new Set(['claws', 'slash', 'bite', 'snap', 'ram', 'lance', 'peck', 'crush']);
const ON_SELF = new Set(['clock', 'wall', 'stoke', 'hole', 'comet', 'encore']);
const FAR = new Set(['ram', 'lance']); // these run all the way
const SOUND = { F: 'flame', W: 'splash', L: 'leaves', E: 'zap', C: 'cosmos' };
const FLASH_MS = 340; // at most three flashes a second
const ENOUGH = Symbol('enough'); // somebody has seen enough of an evolution
const STONE = { main: '#9aa3c4', light: '#b9c1dc', dark: '#7f88ad', glow: '#e9edff' }, MUD = { main: '#8ba653', light: '#d2f08c', dark: '#46592c', glow: '#d2f08c' }, HOT_WATER = { main: '#8ff2e6', light: '#ffffff', dark: '#3fbfb5', glow: '#a8fff0' };
const STRIKES = { springs: ['drop', HOT_WATER, 'W', 'splash'], lava: ['flame', TONES.F, 'F', 'flame'] }; // with what an arena deals damage. All others throw stones
const BRINGS = new Set(['hit', 'heal', 'max', 'shield', 'steal', 'drain', 'charge', 'status', 'swaps', 'paint', 'clear']); // the steps after 'every' that belong to it
const FAN = [[-0.5, 0.15], [0.5, -0.05], [0, -0.5], [-0.6, -0.6], [0.6, -0.75]]; // where the hits of one move land: from the middle, in body sizes

/** @param {object} v  what view.js shares: the page, the board, `shown` and the functions that paint it */
export function createPlayer(v) {
  const { api, me, wrap, tiles, tray, raceBox, prize, lanes, flare, pace, fx, curtain, pops, start, news, huds, sheet, portrait, nameOf, sideOf } = v;
  const { wait, run } = pace;
  let flashed = -1e9, giver = raceBox; // `giver`: where on the page the arena gives something from
  let hurry = null; // ends the evolution that is on stage

  // ---------------------------------------------------------------- where things are

  const inside = (r, k = 1) => { const b = wrap.getBoundingClientRect(); return { x: r.left + r.width / 2 - b.left, y: r.top + r.height / 2 - b.top, r: (Math.min(r.width, r.height) / 2) * k }; };
  const spot = (node, k) => inside(node.getBoundingClientRect(), k);
  const cellSpot = (i) => { const s = tiles.spot(i), b = wrap.getBoundingClientRect(); return { x: s.x - b.left, y: s.y - b.top, r: s.r }; };
  const boardBox = () => { const r = tiles.box(), b = wrap.getBoundingClientRect(); return { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height }; };
  const fighter = (seat, m) => v.teams[seat][m] ?? v.teams[seat][0];
  const body = (seat, m) => spot(fighter(seat, m).art, 0.86);
  const toneOf = (g) => TONES[g] ?? TONES.F;
  const gemOf = (id) => (ROSTER[id].gems.length > 2 ? '*' : ROSTER[id].gems[0]);
  const gem = (g) => gemSVG(sheet, g);
  const berriesOf = (seat) => huds[seat].berries.heap('B');
  /** Where the silver ends on the bar, or where it would begin. */
  const silver = (seat) => { const r = spot(huds[seat].shield), bar = huds[seat].bar.getBoundingClientRect(); return { ...r, r: bar.height / 2 }; };

  // ---------------------------------------------------------------- small gestures

  /** A number that rises from where something happened, or drops from a bar at the edge of the screen. */
  function number(at, text, cls = '', down = false) {
    const node = el('b', { class: `mm-num ${cls}`, style: { left: `${at.x}px`, top: `${at.y}px` } }, text), y = down ? [0, 20, 30, 100] : [-50, -95, -100, -170];
    pops.append(node);
    const x = down ? 0 : Math.random() * 24 - 12;
    run(node, [{ transform: `translate(-50%, ${y[0]}%) scale(.3)`, opacity: 0 }, { transform: `translate(calc(-50% + ${x}px), ${y[1]}%) scale(1.25)`, opacity: 1, offset: 0.16 }, { transform: `translate(calc(-50% + ${x}px), ${y[2]}%) scale(1)`, opacity: 1, offset: 0.7 }, { transform: `translate(calc(-50% + ${x}px), ${y[3]}%) scale(.9)`, opacity: 0 }], { duration: 1050, easing: 'ease-out', fill: 'both' });
    wait(1100).then(() => node.remove());
  }
  const canFlash = () => { const now = performance.now(); if (now - flashed < FLASH_MS) return false; flashed = now; return true; };
  const quake = (px) => run(wrap.querySelector('.mm-battle'), [0, -1, 0.8, -0.6, 0.4, -0.2, 0].map((k, i) => ({ translate: `${k * px}px ${(i % 2 ? 0.6 : -0.5) * k * px}px` })), { duration: 360 });

  function flinch(f, from, strength = 1) {
    const at = spot(f.art), far = Math.hypot(at.x - from.x, at.y - from.y) || 1, dx = ((at.x - from.x) / far) * 16 * strength, dy = ((at.y - from.y) / far) * 10 * strength;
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

  /** n more for a heap: each one flies to its own place there and stays. */
  async function deliver(from, heap, n, ms = 380) {
    if (pace.calm || !heap || !n || !from.length) return;
    const { places, land } = heap.expect(n), step = Math.min(22, 420 / places.length);
    places.forEach((g, i) => {
      const to = spot(g), delay = i * step;
      fx.throwIt(from[i % from.length], to, ms, flying(heap.gem, to.r), { delay, lift: 0.18 });
      wait(ms + delay).then(() => { land(i); run(g, [{ scale: 1.6 }, { scale: 1 }], { duration: 200, easing: 'ease-out' }); });
    });
    await wait(ms + places.length * step);
  }
  /** What something costs: n from the top of a heap go to whoever swallows them. */
  function pay(heap, n, to, ms = 280) {
    const from = heap?.take(n, (g) => spot(g)) ?? [], step = Math.min(24, 260 / from.length);
    from.forEach((at, i) => { const draw = flying(heap.gem, at.r); fx.throwIt(at, to, ms, (c, k) => { c.globalAlpha = 1 - k ** 4; draw(c, k); }, { delay: i * step, lift: 0.3 }); });
    if (from.length) fx.light(to.x, to.y, to.r * 1.1, toneOf(heap.gem).glow, 420, ms, 0.7);
  }
  /** A swap is used up: its coin leaves the tray, and a hole stays. */
  function spendCoin(to) {
    const from = spot(tray.last);
    v.shown.swaps = Math.max(0, v.shown.swaps - 1);
    v.paintTurn();
    fx.throwIt(from, to, 260, coinPiece(from.r), { lift: 0.1 });
    fx.ring(to.x, to.y, 4, to.r * 1.1, '#ffd469', 240, 5, 240);
  }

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

  /**
   * The big moment: white silhouettes, a burst of light, the new form. For its last form the monster grows through all of them, the arena lights
   * up behind it, and it says what it brings from now on. A touch ends it.
   */
  async function evolve(seat, m, id, form) {
    const f = fighter(seat, m), tone = toneOf(gemOf(id)), { names, every } = ROSTER[id], last = form === LAST_FORM, big = last ? 1.35 : 1;
    const forms = (last ? [0, 1, 2] : [form - 1, form]).map((x) => portrait(id, x)), old = forms[form - (last ? 1 : form)], next = forms.at(-1), title = el('b', { class: 'mm-bloom__name' }, names[form - 1]);
    const stage = el('div', { class: `mm-bloom is-${sideOf(seat)}${last ? ' is-last' : ''}`, style: { '--tone': tone.main, '--tone-light': tone.light } }, el('i', { class: 'mm-bloom__rays' }), forms, title, last && el('span', { class: 'mm-bloom__every' }, everyTurn(every)));
    const show = (x) => forms.forEach((node) => node.classList.toggle('is-on', node === x));
    const enough = new Promise((ok) => { hurry = () => { hurry = null; ok(ENOUGH); }; }), beat = async (ms) => { if (await Promise.race([wait(ms), enough]) === ENOUGH) throw ENOUGH; };
    show(old);
    render(curtain, stage);
    curtain.hidden = false;
    curtain.classList.add('is-dark');
    say(seat, names[form - 1]);
    api.sound('evolve');
    try {
      if (pace.calm) {
        await beat(500);
        show(next); stage.classList.add('is-new'); title.textContent = names[form];
        await beat(last ? 2100 : 1100);
      } else {
        const from = spot(f.art), to = spot(old);
        run(old, [{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.r / to.r})` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' });
        f.art.style.visibility = 'hidden';
        await beat(420);
        stage.classList.add('is-white');
        for (let i = 0; i < 26 * big; i++) { const a = Math.random() * Math.PI * 2, d = to.r * (1.5 + Math.random()); fx.throwIt({ x: to.x + Math.cos(a) * d, y: to.y + Math.sin(a) * d }, to, 460, fx.piece('star', 5 + Math.random() * 7, i % 2 ? tone.light : '#ffffff', 5), { delay: i * 26, lift: 0 }); }
        await beat(last ? 420 : 520);
        for (const [x, ms] of last ? [[0, 260], [1, 260], [2, 200], [0, 170], [1, 150], [2, 130], [1, 110]] : [[1, 190], [0, 170], [1, 190], [0, 110]]) { // the outlines wrestle
          show(forms[x]);
          run(forms[x], [{ transform: `scale(${forms[x] === next ? 0.86 : 1.12})` }, { transform: 'scale(1)' }], { duration: 170 });
          await beat(ms);
        }
        show(next);
        stage.classList.add('is-new', 'is-lit');
        fx.light(to.x, to.y, to.r * 3.4 * big, '#ffffff', 620);
        for (let i = 0; i < (last ? 3 : 1); i++) fx.ring(to.x, to.y, to.r * 0.4, to.r * 2.6 * big, i % 2 ? '#ffffff' : tone.light, 700, to.r * 0.14, i * 160);
        fx.burst(to.x, to.y, { n: 46 * big, colors: [tone.main, tone.light, '#ffffff'], shape: [fx.shapeOf(gemOf(id)), 'star'], speed: [to.r * 1.5, to.r * 6 * big], size: [to.r * 0.03, to.r * 0.09 * big], life: [600, 1300 * big], drag: 1.7 });
        run(next, [{ transform: 'scale(.7)' }, { transform: `scale(${last ? 1.2 : 1.13})`, offset: 0.45 }, { transform: 'scale(1)' }], { duration: 520, easing: 'ease-out' });
        title.textContent = names[form];
        run(title, [{ transform: 'scale(.4)', opacity: 0 }, { transform: 'scale(1.1)', opacity: 1, offset: 0.6 }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' });
        api.sound('bloom');
        if (last) { api.sound(awakening(v.shown.arena).sound); wrap.classList.add('is-waking'); curtain.classList.remove('is-dark'); }
        await beat(180);
        stage.classList.remove('is-white');
        quake(9 * big);
        await beat(last ? 1700 : 1000);
      }
    } catch (e) { if (e !== ENOUGH) throw e; }
    const cut = !hurry;
    hurry = null;
    v.shown.players[seat].team[m].evolved = form;
    v.paintMonster(seat, m);
    wrap.classList.remove('is-waking');
    if (!pace.calm && !cut) {
      const from = spot(next), to = spot(f.art);
      stage.classList.add('is-leaving');
      run(next, [{ transform: 'none' }, { transform: `translate(${to.x - from.x}px, ${to.y - from.y}px) scale(${to.r / from.r})` }], { duration: 330, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' });
      await wait(320);
    }
    f.art.style.visibility = '';
    wake();
    say(seat, names[form]);
    cheer(f);
  }

  // ---------------------------------------------------------------- one function per step

  /** `c`: { seat, mine, foe, next, actor: { m, k, id, evolved, name, gem, tone } | null, steps, i, dealt } */
  const STEP = {
    async swap(e, c) {
      const paid = c.steps[c.i + 1]?.t === 'clear'; // otherwise it was a move towards something
      const [a, b] = [e.a, e.b].map(cellSpot);
      spendCoin({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r: a.r });
      if (!c.mine) { tiles.mark([e.a, e.b], 'theirs'); await wait(480); }
      api.sound(paid ? 'swap' : 'click');
      await tiles.swap(e.a, e.b, e.board, !c.mine);
      if (!c.mine && !paid) await wait(320); // there is nothing else to see
      tiles.mark([e.a, e.b], 'theirs', false);
    },

    async clear(e, c) {
      const cells = e.groups.flatMap(([, at]) => at), p = v.shown.players[c.seat];
      if (e.by !== 'match') await field(e.by, cells, c);
      tiles.mark(cells, 'match');
      await wait(pace.calm ? 420 : c.mine ? 70 : 210);
      api.sound(`gem${Math.min(7, e.chain)}`);
      const from = (gem) => e.groups.flatMap(([g, at]) => (g === gem || g === '*' ? at : [])).map(cellSpot);
      for (const [g, at] of e.groups) for (const s of at.map(cellSpot)) fx.burst(s.x, s.y, { n: 4, colors: [toneOf(g).main, toneOf(g).light], shape: 'dot', speed: [s.r * 2, s.r * 7], size: [s.r * 0.08, s.r * 0.2], life: [220, 420], line: false, drag: 4 });
      tiles.burst(cells);
      const gains = new Map(); // two groups of one colour land on the same heap
      for (const [m, g, n] of e.gain) gains.set(m + g, (gains.get(m + g) ?? 0) + n);
      const flights = [...gains].map(async ([key, n]) => {
        const m = Number(key[0]), g = key[1];
        await deliver(from(g), fighter(c.seat, m).stock.heap(g), n);
        p.team[m].charge[g] += n;
        v.paintMonster(c.seat, m);
      });
      if (e.berries) flights.push((async () => {
        await deliver(from('B'), berriesOf(c.seat), e.berries);
        p.berries += e.berries;
        v.paintHud(c.seat); v.paintMonster(c.seat, 0); v.paintMonster(c.seat, 1);
      })());
      await wait(pace.calm ? 0 : 110);
      await Promise.all([tiles.fall(e.board), ...flights]);
    },

    async paint(e) { api.sound(SOUND[e.gem] ?? 'cosmos'); e.cells.forEach((i, k) => { const s = cellSpot(i); fx.burst(s.x, s.y, { n: 5, colors: [toneOf(e.gem).main, toneOf(e.gem).light], shape: fx.shapeOf(e.gem), speed: [30, 160], size: [3, 7], delay: k * 45 + 120 }); }); await tiles.change(e.cells, e.board); await wait(120); },
    async ice(e) { api.sound('ice'); e.cells.forEach((i, k) => { const s = cellSpot(i); fx.burst(s.x, s.y, { n: 5, colors: ['#ffffff', '#bfeeff'], shape: 'shard', speed: [30, 150], size: [3, 7], delay: k * 45 + 100 }); }); await tiles.change(e.cells, e.board); await wait(150); },
    async thaw(e) { tiles.paint(e.board); await wait(60); },
    async renew(e) { api.sound('whoosh'); await tiles.whirl(e.board); await wait(150); },

    async fire(e, c) {
      const move = ROSTER[e.id].moves[e.k], mon = v.shown.players[c.seat].team[e.m], f = fighter(c.seat, e.m), gem = gemOf(e.id);
      c.actor = { ...e, name: move.name, fx: move.fx, gem, tone: toneOf(gem), tones: ROSTER[e.id].gems.map(toneOf) };
      say(c.seat, move.name);
      for (const [g, n] of Object.entries(mon ? priceOf(mon, e.k) ?? {} : {})) { mon.charge[g] -= n; pay(f.stock.heap(g), n, body(c.seat, e.m)); }
      v.paintMonster(c.seat, e.m);
      if (e.k === 1) await cutIn(c.seat, e.id, e.evolved, move.name);
      else { banner(over(f), move.name, c.actor.tone); await wait(c.mine ? 60 : 420); }
      await launch(c);
    },
    async echo(e, c) {
      const move = ROSTER[e.id].moves[e.k];
      say(c.seat, move.name);
      banner(over(fighter(c.seat, c.actor?.m ?? 0)), move.name, c.actor?.tone ?? TONES.E);
      if (c.actor) c.actor.fx = move.fx;
      await wait(420);
      await launch(c);
    },

    async hit(e, c) {
      const p = v.shown.players[e.seat], own = e.why === 'self', m = c.actor?.m ?? 0, f = fighter(e.seat, m), at = body(e.seat, m), from = body(1 - e.seat, m), next = c.steps[c.i + 1];
      const gem = e.why === 'burn' ? 'F' : c.actor?.gem ?? '*', strong = Math.min(1.5, 0.5 + e.n / 22), again = next?.t === 'hit' && next.why === e.why;
      if (e.why === 'move' && v.shown.fresh) { v.shown.fresh = 0; [0, 1].forEach((k) => v.paintMonster(1 - e.seat, k)); } // from here on they hit as hard as always
      if (e.why === 'move') { // several hits land beside each other, so that every one of them can be seen
        c.hits = (c.hits ?? 0) + 1;
        if (c.hits > 1 || c.steps.slice(c.i + 1).some((x) => x.why === 'move')) { const [x, y] = FAN[(c.hits - 1) % FAN.length]; at.x += x * at.r; at.y += y * at.r; }
      }
      if (e.why === 'burn') { for (const k of [0, 1]) { const b = body(e.seat, k); fx.burst(b.x, b.y + b.r * 0.6, { n: 12, colors: [TONES.F.main, TONES.F.light], shape: 'flame', speed: [b.r * 0.6, b.r * 2.4], angle: [-2.2, -0.9], size: [b.r * 0.08, b.r * 0.18], spread: b.r * 0.6, gravity: -b.r, turn: true }); } api.sound('flame'); await wait(220); }
      if (e.arena) await rain(e.seat, ...STRIKES[v.shown.arena] ?? ['rock', STONE, '', 'whoosh']); else if (!own) fx.impact(at, toneOf(gem), gem, again ? strong * 0.5 : strong);
      if (e.block) { // the silver goes first
        const s = silver(e.seat);
        number(s, `−${e.block}`, 'is-block', true);
        fx.burst(s.x, s.y, { n: 16, colors: ['#ffffff', '#dfe6f5', '#a9b4d0'], shape: 'shard', speed: [s.r * 3, s.r * 13], size: [s.r * 0.2, s.r * 0.5], gravity: s.r * 20, life: [320, 680] });
        p.shield = e.shield;
        v.paintHud(e.seat);
        if (e.n > e.block) await wait(pace.calm ? 400 : 210);
      }
      p.hp = e.hp; p.shield = e.shield;
      v.paintHud(e.seat);
      if (e.n > e.block || !e.n) number(at, `−${e.n - e.block}`, own ? 'is-own' : 'is-hurt');
      if (!e.arena) flinch(f, own ? { x: at.x, y: at.y - 60 } : from, strong);
      if (e.why === 'move' && c.actor?.k === 1) flinch(fighter(e.seat, 1 - m), from, strong * 0.6);
      api.sound(e.block >= e.n ? 'guard' : e.n > 14 ? 'thump' : 'hit');
      if (e.n > 14) quake(Math.min(14, e.n * 0.4));
      c.dealt = (c.dealt ?? 0) + (e.why === 'move' ? e.n : 0);
      if (e.why === 'move' && c.actor) say(c.seat, `${c.actor.name} −${c.dealt}`);
      if (e.hp === 0) return fall(e.seat);
      await wait(again ? (c.actor?.fx === 'snap' ? 235 : 150) : pace.calm ? 650 : c.mine ? 330 : 520);
    },
    async heal(e, c) { await gainHealth(e, c, `+${e.n}`); },
    async max(e, c) { v.shown.players[e.seat].max = e.max; await gainHealth(e, c, `+${e.n}`); },
    async shield(e, c) {
      const at = body(e.seat, c.actor?.m ?? 0), { shield } = huds[e.seat], to = silver(e.seat);
      fx.light(at.x, at.y, at.r * 1.4, '#cfdcf5', 480, 0, 0.6);
      for (let i = 0; i < 7; i++) fx.throwIt({ x: at.x + (i - 3) * at.r * 0.22, y: at.y }, to, 300, fx.piece('shard', to.r * 0.5, i % 2 ? '#ffffff' : '#cfd8ec', 5), { delay: i * 18, lift: 0.12 });
      if (!pace.calm) await wait(300);
      v.shown.players[e.seat].shield = e.shield;
      v.paintHud(e.seat);
      number(silver(e.seat), `+${e.n}`, 'is-block', true);
      api.sound('guard');
      run(shield, [{ filter: 'brightness(1.7)', scale: '1 1.5' }, { filter: 'none', scale: '1 1' }], { duration: 420, easing: 'ease-out' });
      await wait(pace.calm ? 600 : 300);
    },

    async steal(e, c) {
      const from = berriesOf(c.foe).take(e.n, (g) => spot(g));
      const put = (seat, n) => { v.shown.players[seat].berries = n; v.paintHud(seat); [0, 1].forEach((m) => v.paintMonster(seat, m)); };
      put(c.foe, e.berries[1]);
      if (e.n) { api.sound('swap'); await deliver(from, berriesOf(c.seat), e.n, 460); }
      put(c.seat, e.berries[0]);
      await wait(180);
    },
    async drain(e, c) {
      const hole = !e.arena && c.actor?.fx === 'horizon' ? body(c.foe, c.actor.m) : null; // it eats what it takes
      lose(c.foe, e.lost, (heap, n) => {
        if (e.arena) rise(heap, n);
        else if (hole) pay(heap, n, hole, 420);
        else for (const s of heap.take(n, (x) => spot(x))) fx.burst(s.x, s.y, { n: 5, colors: [toneOf(heap.gem).main, toneOf(heap.gem).dark], shape: fx.shapeOf(heap.gem), speed: [40, 220], size: [4, 8], gravity: 500 });
      });
      if (e.lost.length) api.sound('drain');
      await wait(e.lost.length ? (pace.calm ? 650 : 480) : 0);
    },
    /** What a monster cannot keep goes up in the air. The turn passes only after that. */
    async fade(e, c) {
      lose(c.seat, e.lost, rise);
      await wait(pace.calm ? 700 : 460);
    },
    async status(e, c) {
      const p = v.shown.players[e.seat];
      if (e.arena && e.seat !== c.seat) await (e.key === 'burning' ? rain(e.seat, 'flame', TONES.F, 'F', 'flame') : rain(e.seat, 'drop', MUD, 'W', 'splash'));
      p[e.key] = e.n;
      if (e.key === 'burning') p.burn = c.next.players[e.seat].burn;
      v.paintHud(e.seat);
      if (['held', 'next', 'rage', 'again'].includes(e.key)) [0, 1].forEach((m) => v.paintMonster(e.seat, m)); // ice over the moves, new numbers on them, and Overtime is off
      if (e.key === 'double') v.paintTurn();
      if (!e.n) return;
      for (const chip of wrap.querySelectorAll(`.is-${sideOf(e.seat)} .mm-chip.is-${e.key}, .mm-gains .mm-chip.is-${e.key}`)) pop(chip);
      if (e.key === 'held') { api.sound('ice'); for (const m of [0, 1]) { const at = body(e.seat, m); fx.burst(at.x, at.y, { n: 18, colors: ['#ffffff', '#bfeeff', '#8fd6ff'], shape: 'shard', speed: [at.r, at.r * 3], size: [at.r * 0.06, at.r * 0.14] }); fx.light(at.x, at.y, at.r * 1.6, '#bfeeff', 600, 0, 0.7); } } else api.sound('charge');
      await wait(pace.calm ? 600 : 300);
    },
    /** A coin of its own for each of them, from the match or the monster that earned it. */
    async swaps(e, c) {
      const won = c.steps[c.i - 1], from = won?.t === 'clear' && won.by === 'match' ? cellSpot(won.groups.reduce((a, b) => (b[1].length > a[1].length ? b : a))[1].at(1)) : body(c.seat, c.actor?.m ?? 0);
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
    },

    async evolve(e, c) {
      const p = v.shown.players[c.seat];
      c.actor = { m: e.m, k: 1, id: e.id, name: ROSTER[e.id].names[e.form], fx: 'bomb', gem: gemOf(e.id), tone: toneOf(gemOf(e.id)), tones: ROSTER[e.id].gems.map(toneOf) };
      await meal(p, c.seat, e.m);
      await evolve(c.seat, e.m, e.id, e.form);
      if (c.steps[c.i + 1]?.t === 'hit') await launch(c);
    },
    async redeem(e, c) {
      c.actor = { m: e.m, k: 0 };
      say(c.seat, ROSTER[e.id].names[LAST_FORM]);
      await meal(v.shown.players[c.seat], c.seat, e.m);
      api.sound('crunch');
      cheer(fighter(c.seat, e.m));
      await wait(260);
    },
    /** What last forms bring as a turn begins, or as soon as they are there: both monsters act at once, so nobody waits. Only changes of the board take turns. */
    async every(e, c) {
      const acts = [], { steps } = c, foe = 1 - c.seat;
      let i = c.i, board = Promise.resolve();
      for (; i < steps.length && (steps[i].t === 'every' || (BRINGS.has(steps[i].t) && steps[i].by !== 'match' && !steps[i].arena)); i++) { if (steps[i].t === 'every') acts.push({ ...steps[i], does: [] }); else acts.at(-1).does.push(i); }
      c.i = i - 1;
      say(c.seat, acts.map(({ id }) => ROSTER[id].names[LAST_FORM]).join(', '));
      api.sound('charge');
      await Promise.all(acts.map(async ({ m, id, does }) => {
        const f = fighter(c.seat, m), gem = gemOf(id), tone = toneOf(gem), at = body(c.seat, m), own = { ...c, actor: { m, k: 0, id, name: ROSTER[id].names[LAST_FORM], gem, tone, tones: [tone] } };
        cheer(f);
        pop(f.each);
        fx.light(at.x, at.y, at.r * 1.5, tone.glow, 480, 0, 0.6);
        if (!pace.calm && does.some((k) => ['steal', 'drain'].includes(steps[k].t) || steps[k].seat === foe)) { // it reaches over to the other side
          const to = body(foe, m);
          for (let k = 0; k < 3; k++) fx.throwIt(at, to, 260, flying(gem, at.r * 0.34), { delay: k * 40, lift: 0.2 });
          await wait(280);
        }
        for (const k of does) { const x = { ...own, i: k }; if (steps[k].board) await (board = board.then(() => show(steps[k], x))); else await show(steps[k], x); }
      }));
    },
    /** The arena lights up and says its name. What it gives comes in the steps after this one. */
    async reward(e, c) {
      const { arena } = v.shown, { name, reward } = ARENAS[arena], b = boardBox(), light = lightOf(arena);
      giver = raceBox;
      const at = spot(giver);
      say(c.seat, el('b', {}, `${name} `), wordsFor(reward));
      api.sound('cosmos');
      run(flare, [{ opacity: 0 }, { opacity: 0.75, offset: 0.2 }, { opacity: 0 }], { duration: 1100, easing: 'ease-out' });
      pop(giver);
      fx.ring(at.x, at.y, at.r, at.r * 2.6, light, 420, 5);
      fx.light(at.x, at.y, at.r * 3, light, 620, 0, 0.7);
      banner({ x: b.x + b.w / 2, y: b.y + b.h * 0.18 }, [name, gifts(reward, gem)]).classList.add('is-arena');
      await wait(pace.calm ? 600 : c.mine ? 380 : 560);
    },
    /** One step further in the race of the arena. Nobody has to wait for that. */
    async race(e) { v.shown.race = v.shown.race.with(e.seat, e.n); v.paintRace(); pop(lanes[e.seat]); },
    /**
     * Somebody has won it, and the arena itself celebrates: board and monsters step back, and it shows what it can do. Then the prize,
     * and both start again.
     */
    async won(e) {
      const { arena } = v.shown, { race } = ARENAS[arena], side = sideOf(e.seat), who = `${e.seat === me ? 'You win' : `${nameOf(e.seat)} wins`} the race`, both = (n) => { v.shown.race = v.shown.race.with(e.seat, n); v.paintRace(); };
      giver = prize;
      both(race.n);
      pop(lanes[e.seat]);
      api.sound('charge');
      say(e.seat, `${who}: ${phraseFor(race.prize)}`);
      await wait(pace.calm ? 500 : 360);
      const title = el('div', { class: `mm-won is-${side}`, 'data-testid': 'won' }, el('b', { class: 'mm-won__who' }, who), el('span', { class: 'mm-won__what' }, el('span', {}, el('i', { html: drawn(RACES[race.by].sign, gem) }), `${goalOf(race)}:`), el('b', {}, phraseFor(race.prize))));
      const { sound, from: [x, y], sparks } = awakening(arena), w = wrap.clientWidth, h = wrap.clientHeight, s = Math.max(w / 1600, h / 900), scaled = Object.fromEntries(['speed', 'size'].map((k) => [k, sparks[k].map((n) => n * s)]));
      render(curtain, title);
      curtain.hidden = false;
      wrap.style.setProperty('--won', `var(--${side})`);
      wrap.classList.add('is-waking');
      api.sound(sound); api.sound('bloom');
      run(title, [{ scale: 0.6, opacity: 0 }, { scale: 1.06, opacity: 1, offset: 0.55 }, { scale: 1 }], { duration: 420, easing: 'ease-out' });
      for (let i = 0; i < 3; i++) fx.burst(w / 2 + (x - 800) * s, h / 2 + (y - 450) * s, { ...sparks, ...scaled, spread: sparks.spread * s, gravity: (sparks.gravity ?? 0) * s, delay: 80 + i * 260 });
      await wait(pace.calm ? 1900 : 1500);
      wake();
      Object.assign(v.shown, { race: [0, 0], rest: 1 });
      v.paintRace();
      await wait(pace.calm ? 0 : 200);
    },
    async charge(e, c) {
      const from = spot(giver), { team } = v.shown.players[c.seat];
      api.sound('charge');
      await Promise.all(e.gain.map(async ([m, g, n]) => {
        await deliver([from], fighter(c.seat, m).stock.heap(g), n, 420);
        if (team[m]) team[m].charge[g] = (team[m].charge[g] ?? 0) + n;
        v.paintMonster(c.seat, m);
      }));
      await wait(pace.calm ? 600 : 200);
    },
    async fill(e, c) {
      const mon = v.shown.players[c.seat].team[e.m], f = fighter(c.seat, e.m), at = body(c.seat, e.m), now = Object.entries(e.charge).filter(([g]) => mon && g in mon.charge);
      fx.light(at.x, at.y, at.r * 1.6, toneOf(gemOf(f.id)).glow, 520);
      api.sound('charge');
      await Promise.all(now.map(([g, n]) => deliver([at], f.stock.heap(g), n - mon.charge[g], 320)));
      if (mon) Object.assign(mon.charge, Object.fromEntries(now));
      v.paintMonster(c.seat, e.m);
      await wait(pace.calm ? 500 : 160);
    },

    async turn(e, c) {
      await wait(c.mine ? 220 : 380);
      const { turns, fresh, overtime } = c.next, { seat, swaps, race, rest, status } = e;
      Object.assign(v.shown, { turn: seat, swaps, turns, fresh, overtime, race, rest });
      Object.assign(c, { seat, foe: 1 - seat, mine: seat === me, actor: null }); // what their last forms do comes after this
      v.paintRace();
      tray.set(0); // the coins of the next turn are all new
      v.shown.players.forEach((p, k) => { Object.assign(p, status[k]); v.paintHud(k); v.paintMonster(k, 0); v.paintMonster(k, 1); });
      v.paintTurn();
      v.teams[e.seat].forEach((f, m) => hop(f, m * 90));
      await wait(e.seat === me ? 120 : 260);
    },
  };

  /** Shows one step, and whatever goes wrong with that does not stop the others. */
  async function show(e, c) {
    try { await STEP[e.t]?.(e, c); } catch (err) { console.error(`[monsters] could not show "${e.t}"`, err); }
    if (e.board) v.shown.board = e.board;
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

  /** Board and monsters are back in front of the arena. */
  function wake() { wrap.classList.remove('is-waking'); curtain.hidden = true; curtain.classList.remove('is-dark'); curtain.replaceChildren(); }

  const pop = (node) => run(node, [{ scale: 1 }, { scale: 1.45, offset: 0.35 }, { scale: 1 }], { duration: 360, easing: 'ease-out' });

  /** What the arena sends to somebody comes out of the sky, on both monsters. */
  async function rain(seat, shape, tone, gem, sound) {
    api.sound(sound);
    [0, 1].forEach((m) => {
      const b = body(seat, m), delay = m * 80;
      fx.throwIt({ x: b.x + b.r * 2.4, y: b.y - b.r * 5 }, b, 340, fx.piece(shape, b.r * 0.34, tone.main, 3), { delay, lift: 0 });
      wait(340 + delay).then(() => { fx.impact(b, tone, gem, 0.6); flinch(fighter(seat, m), { x: b.x + 60, y: b.y - 90 }, 0.6); });
    });
    await wait(340);
  }

  /** Berries go into a monster, and in most arenas a swap. */
  async function meal(p, seat, m) {
    const to = body(seat, m);
    if (swapsToGrow(v.shown.arena)) spendCoin(to);
    pay(berriesOf(seat), EVOLVE_COST, to, 340);
    p.berries = Math.max(0, p.berries - EVOLVE_COST);
    v.paintHud(seat); v.paintMonster(seat, 0); v.paintMonster(seat, 1);
    await wait(pace.calm ? 0 : 380);
  }

  async function gainHealth(e, c, text) {
    const at = body(e.seat, c.actor?.m ?? 0);
    v.shown.players[e.seat].hp = e.hp;
    v.paintHud(e.seat);
    number(at, text, 'is-heal');
    fx.burst(at.x, at.y + at.r * 0.4, { n: 14, colors: ['#7dea7c', '#d6ffb8', '#ffffff'], shape: 'star', speed: [at.r * 0.5, at.r * 2], angle: [-2.3, -0.8], size: [at.r * 0.04, at.r * 0.11], spread: at.r * 0.7, gravity: -at.r * 1.2, life: [500, 950] });
    fx.light(at.x, at.y, at.r * 1.5, '#7dea7c', 560, 0, 0.55);
    api.sound('mend');
    await wait(pace.calm ? 600 : 380);
  }

  /** The attack itself, up to its impact. */
  async function launch(c) {
    const { actor, seat, foe, steps, i } = c, f = fighter(seat, actor.m), from = body(seat, actor.m), to = body(foe, actor.m);
    const cleared = steps.slice(i + 1).find((e) => e.t === 'clear' && e.by !== 'match'), targets = cleared?.groups.flatMap(([, at]) => at).map(cellSpot);
    if (ON_SELF.has(actor.fx)) cheer(f); else lunge(f, to, actor.fx);
    api.sound({ bite: 'crunch', snap: 'crunch', claws: 'slash', slash: 'slash', thorns: 'slash', wall: 'guard', crush: 'thump', bomb: 'swap', shards: 'ice', lance: 'ice', clock: 'tick', sonic: 'bass', encore: 'bass' }[actor.fx] ?? SOUND[actor.gem] ?? 'cosmos');
    if (!ON_SELF.has(actor.fx) && !pace.calm) await wait(FAR.has(actor.fx) ? 60 : 170);
    await fx.move(actor.fx, { from, to, tone: actor.tone, tones: actor.tones, gem: actor.gem, board: boardBox(), targets, strong: actor.k === 1, stage: { w: wrap.clientWidth, h: wrap.clientHeight } });
  }

  /** A move takes gems off the board: what that looks like there. */
  async function field(by, cells, c) {
    const tone = c.actor?.tone ?? TONES.C, at = cells.map(cellSpot);
    tiles.mark(cells, 'match');
    if (pace.calm) return wait(300);
    if (by === 'column') { api.sound('flame'); at.forEach((s, i) => fx.burst(s.x, s.y + s.r, { n: 9, colors: [tone.main, tone.light, '#fff3b0'], shape: 'flame', speed: [s.r, s.r * 5], angle: [-2.1, -1], size: [s.r * 0.25, s.r * 0.6], spread: s.r * 0.6, gravity: -s.r * 5, life: [350, 700], delay: (at.length - i) * 45, turn: true })); await wait(330); }
    if (by === 'bottom' || by === 'rows') { api.sound(by === 'rows' ? 'leaves' : 'splash'); const b = boardBox(); at.forEach((s) => fx.burst(s.x, s.y, { n: 7, colors: [tone.main, tone.light, '#ffffff'], shape: by === 'rows' ? 'leaf' : ['drop', 'dot'], speed: [s.r * 2, s.r * 7], angle: [-1.2, 0.2], size: [s.r * 0.16, s.r * 0.4], gravity: s.r * 9, life: [350, 700], delay: ((s.x - b.x) / b.w) * 260 })); await wait(300); }
    if (by === 'colour') { api.sound('cosmos'); at.forEach((s, i) => { fx.ring(s.x, s.y, s.r * 1.5, s.r * 0.2, tone.light, 380, 6, i * 40); fx.light(s.x, s.y, s.r * 1.8, tone.glow, 420, i * 40, 0.7); }); await wait(380); }
  }

  const over = (f) => { const at = spot(f.art); return { x: at.x, y: at.y - at.r * 0.95 }; };
  function banner(at, name, tone) {
    const node = el('b', { class: 'mm-call', style: { left: `${at.x}px`, top: `${at.y}px`, ...(tone && { '--tone': tone.main, '--tone-dark': tone.dark }) } }, name);
    pops.append(node);
    run(node, [{ transform: 'translate(-50%,-20%) scale(.5)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.08)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.8 }, { transform: 'translate(-50%,-90%) scale(1)', opacity: 0 }], { duration: 1000, easing: 'ease-out', fill: 'both' });
    wait(1000).then(() => node.remove());
    return node;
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
      const { seat, steps } = next.last, mine = seat === me, c = { seat, foe: 1 - seat, mine, next, actor: null, steps, i: 0 };
      start.replaceChildren();
      if (!mine) await wait(260);
      for (c.i = 0; c.i < steps.length; c.i++) await show(steps[c.i], c);
      if (!mine) await wait(160);
    },
    /** A touch or a key ends an evolution that is on stage. */
    hurry: () => hurry?.(),
    /** Ends what is playing, because the screen is set to another state. */
    cancel() { hurry = null; pace.drop(); fx.stop(); pops.replaceChildren(); start.replaceChildren(); wake(); wrap.querySelectorAll('.is-coming').forEach((node) => node.classList.remove('is-coming')); },
    stop: fx.stop,
    nameOf,
  };
}
