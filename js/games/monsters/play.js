// Plays what an action did, step by step (see `last.steps` in logic.js). Every step first shows and then moves `shown`, the state on
// screen, to the values it carries. With reduced motion the same things happen in place, with time to read them.
import { el, render } from '../../core/dom.js';
import { SIGNS, TONES, gemSVG } from './art.js';
import { priceOf, ROSTER } from './roster.js';
import { STATUS } from './vet.js';

const MELEE = new Set(['claws', 'slash', 'bite', 'snap', 'ram', 'lance', 'peck', 'crush']);
const ON_SELF = new Set(['clock', 'wall', 'stoke', 'hole', 'comet', 'encore']);
const FAR = new Set(['ram', 'lance']); // these run all the way
const SOUND = { F: 'flame', W: 'splash', L: 'leaves', E: 'zap', C: 'cosmos' };
const FLASH_MS = 340; // at most three flashes a second

/** @param {object} v  what view.js shares: the page, the board, `shown` and the functions that paint it */
export function createPlayer(v) {
  const { api, me, wrap, tiles, pace, fx, curtain, pops, news, huds, sheet, portrait, nameOf, sideOf } = v;
  const { wait, run } = pace;
  let flashed = -1e9;

  // ---------------------------------------------------------------- where things are

  const inside = (r, k = 1) => { const b = wrap.getBoundingClientRect(); return { x: r.left + r.width / 2 - b.left, y: r.top + r.height / 2 - b.top, r: (Math.min(r.width, r.height) / 2) * k }; };
  const spot = (node, k) => inside(node.getBoundingClientRect(), k);
  const cellSpot = (i) => { const s = tiles.spot(i), b = wrap.getBoundingClientRect(); return { x: s.x - b.left, y: s.y - b.top, r: s.r }; };
  const boardBox = () => { const r = tiles.box(), b = wrap.getBoundingClientRect(); return { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height }; };
  const fighter = (seat, m) => v.teams[seat][m] ?? v.teams[seat][0];
  const body = (seat, m) => spot(fighter(seat, m).art, 0.86);
  const toneOf = (g) => TONES[g] ?? TONES.F;
  const gemOf = (id) => (ROSTER[id].gems.length > 2 ? '*' : ROSTER[id].gems[0]);

  // ---------------------------------------------------------------- small gestures

  function number(at, text, cls = '') {
    const node = el('b', { class: `mm-num ${cls}`, style: { left: `${at.x}px`, top: `${at.y}px` } }, text);
    pops.append(node);
    const jitter = Math.random() * 24 - 12;
    run(node, [{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 }, { transform: `translate(calc(-50% + ${jitter}px),-95%) scale(1.25)`, opacity: 1, offset: 0.16 }, { transform: `translate(calc(-50% + ${jitter}px),-100%) scale(1)`, opacity: 1, offset: 0.7 }, { transform: `translate(calc(-50% + ${jitter}px),-170%) scale(.9)`, opacity: 0 }], { duration: 1050, easing: 'ease-out', fill: 'both' });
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

  /** Gems fly to the marks they fill, then the marks fill. */
  async function deliver(from, target, gem, ms = 380) {
    if (pace.calm || !from.length) return;
    const to = spot(target), size = Math.max(6, Math.min(13, from[0].r * 0.42));
    from.forEach((at, i) => fx.throwIt(at, to, ms, fx.piece(fx.shapeOf(gem), size, toneOf(gem).main, 4), { delay: i * 22, lift: 0.18 }));
    await wait(ms + from.length * 22);
  }
  /** The first mark of this gem that is still empty, on the big move if possible. */
  const nextMark = (f, g) => { for (const b of [f.buttons[1], f.buttons[0]]) { const x = b.marks.find((q) => (q.g === g || q.g === '*') && !q.full) ?? b.marks.find((q) => q.g === g || q.g === '*'); if (x) return x.node; } return f.node; };

  const say = (seat, ...text) => render(news, el('i', { class: `mm-dot is-${sideOf(seat)}` }), ...text);

  // ---------------------------------------------------------------- big moments

  /** A big move announces itself across the board. */
  async function cutIn(seat, id, evolved, name) {
    const tone = toneOf(gemOf(id)), band = el('div', { class: `mm-cut is-${sideOf(seat)}`, style: { '--tone': tone.main, '--tone-dark': tone.dark, '--tone-light': tone.light } },
      el('i', { class: 'mm-cut__band' }), portrait(id, evolved, 'mm-cut__art'), el('b', { class: 'mm-cut__name' }, name));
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

  /** The big moment: white silhouette, a burst of light, the new form. */
  async function evolve(seat, m, id) {
    const f = fighter(seat, m), tone = toneOf(gemOf(id)), [was, now] = ROSTER[id].names;
    const old = portrait(id, false), next = portrait(id, true), title = el('b', { class: 'mm-bloom__name' }, was);
    const stage = el('div', { class: `mm-bloom is-${sideOf(seat)}`, style: { '--tone': tone.main, '--tone-light': tone.light } }, el('i', { class: 'mm-bloom__rays' }), old, next, title);
    render(curtain, stage);
    curtain.hidden = false;
    curtain.classList.add('is-dark');
    say(seat, was);
    api.sound('evolve');
    if (pace.calm) {
      await wait(500); stage.classList.add('is-new'); title.textContent = now; await wait(1100);
    } else {
      const from = spot(f.art), to = spot(old);
      run(old, [{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.r / to.r})` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' });
      f.art.style.visibility = 'hidden';
      await wait(420);
      stage.classList.add('is-white');
      for (let i = 0; i < 26; i++) { const a = Math.random() * Math.PI * 2, d = to.r * (1.5 + Math.random()); fx.throwIt({ x: to.x + Math.cos(a) * d, y: to.y + Math.sin(a) * d }, to, 460, fx.piece('star', 5 + Math.random() * 7, i % 2 ? tone.light : '#ffffff', 5), { delay: i * 26, lift: 0 }); }
      await wait(520);
      for (let i = 0; i < 2; i++) { // the two outlines wrestle
        stage.classList.add('is-new'); run(next, [{ transform: 'scale(.86)' }, { transform: 'scale(1)' }], { duration: 170 }); await wait(190);
        stage.classList.remove('is-new'); run(old, [{ transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 170 }); await wait(170 - i * 60);
      }
      stage.classList.add('is-new', 'is-lit');
      fx.light(to.x, to.y, to.r * 3.4, '#ffffff', 620);
      fx.ring(to.x, to.y, to.r * 0.4, to.r * 2.6, tone.light, 700, to.r * 0.14);
      fx.burst(to.x, to.y, { n: 46, colors: [tone.main, tone.light, '#ffffff'], shape: [fx.shapeOf(gemOf(id)), 'star'], speed: [to.r * 1.5, to.r * 6], size: [to.r * 0.03, to.r * 0.09], life: [600, 1300], drag: 1.7 });
      run(next, [{ transform: 'scale(.7)' }, { transform: 'scale(1.13)', offset: 0.45 }, { transform: 'scale(1)' }], { duration: 520, easing: 'ease-out' });
      title.textContent = now;
      run(title, [{ transform: 'scale(.4)', opacity: 0 }, { transform: 'scale(1.1)', opacity: 1, offset: 0.6 }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' });
      api.sound('bloom');
      await wait(180);
      stage.classList.remove('is-white');
      quake(9);
      await wait(1000);
    }
    v.shown.players[seat].team[m].evolved = true;
    v.paintMonster(seat, m);
    if (!pace.calm) {
      const from = spot(next), to = spot(f.art);
      stage.classList.add('is-leaving');
      run(next, [{ transform: 'none' }, { transform: `translate(${to.x - from.x}px, ${to.y - from.y}px) scale(${to.r / from.r})` }], { duration: 330, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' });
      await wait(320);
    }
    f.art.style.visibility = '';
    curtain.hidden = true;
    curtain.classList.remove('is-dark');
    curtain.replaceChildren();
    say(seat, now);
    cheer(f);
  }

  // ---------------------------------------------------------------- one function per step

  /** `c`: { seat, mine, foe, next, actor: { m, k, id, evolved, name, gem, tone } | null, steps, i, dealt } */
  const STEP = {
    async swap(e, c) {
      const paid = c.steps[c.i + 1]?.t === 'clear'; // otherwise it was a move towards something
      if (!c.mine) { tiles.mark([e.a, e.b], 'theirs'); await wait(480); }
      v.shown.swaps = Math.max(0, v.shown.swaps - 1);
      v.paintTurn();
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
      const spots = new Map(e.groups.map(([g, at]) => [g, at.map(cellSpot)]));
      for (const [g, at] of spots) for (const s of at) fx.burst(s.x, s.y, { n: 4, colors: [toneOf(g).main, toneOf(g).light], shape: 'dot', speed: [s.r * 2, s.r * 7], size: [s.r * 0.08, s.r * 0.2], life: [220, 420], line: false, drag: 4 });
      tiles.burst(cells);
      const flights = e.gain.map(async ([m, g, n]) => {
        const f = fighter(c.seat, m), from = (spots.get(g) ?? spots.get('*') ?? []).slice(0, n);
        await deliver(from, nextMark(f, g), g);
        p.team[m].charge[g] += n;
        v.paintMonster(c.seat, m);
      });
      if (e.berries) flights.push((async () => {
        const f = p.team[0].evolved && !p.team[1].evolved ? fighter(c.seat, 1) : fighter(c.seat, 0);
        await deliver((spots.get('B') ?? spots.get('*') ?? []).slice(0, e.berries), f.basket, 'B');
        p.berries += e.berries;
        v.paintMonster(c.seat, 0); v.paintMonster(c.seat, 1);
      })());
      await wait(pace.calm ? 0 : 110);
      await Promise.all([tiles.fall(e.board), ...flights]);
    },

    async paint(e) { api.sound(SOUND[e.gem] ?? 'cosmos'); e.cells.forEach((i, k) => { const s = cellSpot(i); fx.burst(s.x, s.y, { n: 5, colors: [toneOf(e.gem).main, toneOf(e.gem).light], shape: fx.shapeOf(e.gem), speed: [30, 160], size: [3, 7], delay: k * 45 + 120 }); }); await tiles.change(e.cells, e.board); await wait(120); },
    async ice(e) { api.sound('ice'); e.cells.forEach((i, k) => { const s = cellSpot(i); fx.burst(s.x, s.y, { n: 5, colors: ['#ffffff', '#bfeeff'], shape: 'shard', speed: [30, 150], size: [3, 7], delay: k * 45 + 100 }); }); await tiles.change(e.cells, e.board); await wait(150); },
    async thaw(e) { tiles.paint(e.board); await wait(60); },
    async shuffle(e) { api.sound('whoosh'); await tiles.whirl(e.board); },
    async renew(e) { api.sound('whoosh'); await tiles.whirl(e.board); await wait(150); },

    async fire(e, c) {
      const move = ROSTER[e.id].moves[e.k], mon = v.shown.players[c.seat].team[e.m], f = fighter(c.seat, e.m), gem = gemOf(e.id);
      c.actor = { ...e, name: move.name, fx: move.fx, gem, tone: toneOf(gem), tones: ROSTER[e.id].gems.map(toneOf) };
      say(c.seat, move.name);
      for (const [g, n] of Object.entries(mon ? priceOf(mon, e.k) ?? {} : {})) mon.charge[g] -= n;
      if (mon && move.once) mon.spent |= 1 << e.k;
      v.paintMonster(c.seat, e.m);
      if (e.k === 1) await cutIn(c.seat, e.id, e.evolved, move.name);
      else { banner(f, move.name, c.actor.tone); await wait(c.mine ? 60 : 420); }
      await launch(c);
    },
    async echo(e, c) {
      const move = ROSTER[e.id].moves[e.k];
      say(c.seat, move.name);
      banner(fighter(c.seat, c.actor?.m ?? 0), move.name, c.actor?.tone ?? TONES.E);
      if (c.actor) c.actor.fx = move.fx;
      await wait(420);
      await launch(c);
    },

    async hit(e, c) {
      const p = v.shown.players[e.seat], own = e.why === 'self', m = c.actor?.m ?? 0, f = fighter(e.seat, m), at = body(e.seat, m), from = body(1 - e.seat, m), next = c.steps[c.i + 1];
      const gem = e.why === 'burn' ? 'F' : c.actor?.gem ?? '*', strong = Math.min(1.5, 0.5 + e.n / 22), again = next?.t === 'hit' && next.why === e.why;
      if (e.why === 'burn') { for (const k of [0, 1]) { const b = body(e.seat, k); fx.burst(b.x, b.y + b.r * 0.6, { n: 12, colors: [TONES.F.main, TONES.F.light], shape: 'flame', speed: [b.r * 0.6, b.r * 2.4], angle: [-2.2, -0.9], size: [b.r * 0.08, b.r * 0.18], spread: b.r * 0.6, gravity: -b.r, turn: true }); } api.sound('flame'); await wait(220); }
      if (e.why === 'match') { const b = boardBox(); fx.throwIt({ x: b.x + b.w / 2, y: b.y + b.h / 2 }, at, 300, fx.piece('star', 16, '#ffffff', 8)); await wait(300); }
      p.hp = e.hp; p.shield = e.shield;
      v.paintHud(e.seat);
      if (e.n > e.block || !e.n) number(at, `−${e.n - e.block}`, own ? 'is-own' : 'is-hurt');
      if (e.block) { number({ x: at.x, y: at.y + at.r * 0.45 }, `−${e.block}`, 'is-block'); fx.ring(at.x, at.y, at.r * 0.6, at.r * 1.1, '#bfe3ff', 320, 8); }
      if (!own) fx.impact(at, toneOf(gem), gem, again ? strong * 0.5 : strong);
      flinch(f, own ? { x: at.x, y: at.y - 60 } : from, strong);
      if (!own && c.actor?.k === 1) flinch(fighter(e.seat, 1 - m), from, strong * 0.6);
      api.sound(e.block >= e.n ? 'guard' : e.n > 14 ? 'thump' : 'hit');
      if (e.n > 14) quake(Math.min(14, e.n * 0.4));
      c.dealt = (c.dealt ?? 0) + (own ? 0 : e.n);
      if (!own && c.actor) say(c.seat, `${c.actor.name} −${c.dealt}`);
      if (e.hp === 0) return fall(e.seat);
      await wait(again ? (c.actor?.fx === 'snap' ? 235 : 150) : pace.calm ? 650 : c.mine ? 330 : 520);
    },
    async heal(e, c) { await gainHealth(e, c, `+${e.n}`); },
    async max(e, c) { v.shown.players[e.seat].max = e.max; await gainHealth(e, c, `+${e.n}`); },
    async shield(e, c) {
      const at = body(e.seat, c.actor?.m ?? 0);
      v.shown.players[e.seat].shield = e.shield;
      v.paintHud(e.seat);
      number(at, `+${e.n}`, 'is-block');
      fx.ring(at.x, at.y, at.r * 1.3, at.r * 0.9, '#bfe3ff', 420, 10); fx.light(at.x, at.y, at.r * 1.4, '#7fbfff', 500, 0, 0.6);
      api.sound('guard');
      pop(huds[e.seat].shield);
      await wait(pace.calm ? 600 : 360);
    },

    async steal(e, c) {
      const from = fighter(c.foe, 0), to = fighter(c.seat, 0);
      v.shown.players[c.foe].berries = e.berries[1];
      [0, 1].forEach((m) => v.paintMonster(c.foe, m));
      if (e.n) { api.sound('swap'); await deliver(Array.from({ length: e.n }, () => spot(from.basket)), to.basket, 'B', 460); }
      v.shown.players[c.seat].berries = e.berries[0];
      [0, 1].forEach((m) => v.paintMonster(c.seat, m));
      await wait(180);
    },
    async drain(e, c) {
      const hole = c.actor?.fx === 'horizon' ? body(c.foe, c.actor.m) : null; // it eats what it takes
      for (const m of [0, 1]) {
        const lost = e.lost.filter(([of]) => of === m), f = fighter(c.foe, m), mon = v.shown.players[c.foe].team[m];
        if (!lost.length || !mon) continue;
        for (const [, g, n] of lost) {
          const marks = f.buttons.map((b) => b.marks.filter((x) => x.full === g)).reduce((a, b) => (b.length > a.length ? b : a)).slice(-n);
          marks.map((x) => spot(x.node)).forEach((at, i) => {
            if (hole) fx.throwIt(at, hole, 400, fx.piece(fx.shapeOf(g), Math.max(7, at.r), toneOf(g).main, 6), { delay: i * 24, lift: 0.3 });
            else fx.burst(at.x, at.y, { n: 6, colors: [toneOf(g).main, toneOf(g).dark], shape: fx.shapeOf(g), speed: [40, 220], size: [4, 8], gravity: 500 });
          });
          mon.charge[g] = Math.max(0, mon.charge[g] - n);
        }
        v.paintMonster(c.foe, m);
        number(spot(f.buttons[1].node), [`−${lost.reduce((sum, l) => sum + l[2], 0)}`, el('i', { html: gemSVG(sheet, lost.length > 1 ? '*' : lost[0][1]) })], 'is-drain');
        run(f.buttons[1].node, [0, -5, 5, -3, 0].map((x) => ({ translate: `${x}px 0` })), { duration: 300 });
      }
      if (e.lost.length) api.sound('drain');
      await wait(e.lost.length ? (pace.calm ? 650 : 480) : 0);
    },
    async status(e) {
      v.shown.players[e.seat][e.key] = e.n;
      v.paintHud(e.seat);
      if (['held', 'next', 'rage'].includes(e.key)) [0, 1].forEach((m) => v.paintMonster(e.seat, m)); // ice over the moves, new numbers on them
      if (e.key === 'double') v.paintTurn();
      if (!e.n) return;
      for (const chip of wrap.querySelectorAll(`.is-${sideOf(e.seat)} .mm-chip.is-${e.key}, .mm-gains .mm-chip.is-${e.key}`)) pop(chip);
      if (e.key === 'held') { api.sound('ice'); for (const m of [0, 1]) { const at = body(e.seat, m); fx.burst(at.x, at.y, { n: 18, colors: ['#ffffff', '#bfeeff', '#8fd6ff'], shape: 'shard', speed: [at.r, at.r * 3], size: [at.r * 0.06, at.r * 0.14] }); fx.light(at.x, at.y, at.r * 1.6, '#bfeeff', 600, 0, 0.7); } } else api.sound('charge');
      await wait(pace.calm ? 600 : 300);
    },
    async swaps(e) {
      v.shown.swaps = e.left;
      v.paintTurn();
      const pips = wrap.querySelector('.mm-pips'), at = spot(pips);
      pop(pips);
      number({ x: at.x, y: at.y }, [`+${e.n}`, el('i', { html: SIGNS.swap })], 'is-swap');
      api.sound('charge');
      await wait(160);
    },

    async evolve(e, c) {
      const p = v.shown.players[c.seat];
      c.actor = { m: e.m, k: 1, id: e.id, name: ROSTER[e.id].names[1], fx: 'bomb', gem: gemOf(e.id), tone: toneOf(gemOf(e.id)), tones: ROSTER[e.id].gems.map(toneOf) };
      v.shown.swaps = Math.max(0, v.shown.swaps - 1);
      p.berries = Math.max(0, p.berries - 4);
      v.paintTurn(); v.paintMonster(c.seat, 0); v.paintMonster(c.seat, 1);
      await evolve(c.seat, e.m, e.id);
      if (c.steps[c.i + 1]?.t === 'hit') await launch(c);
    },
    async eat(e, c) {
      const p = v.shown.players[c.seat], f = fighter(c.seat, e.m);
      v.shown.swaps = Math.max(0, v.shown.swaps - 1);
      p.berries = Math.max(0, p.berries - 4);
      v.paintTurn(); v.paintMonster(c.seat, 0); v.paintMonster(c.seat, 1);
      api.sound('crunch');
      cheer(f);
      await wait(260);
      await STEP.fill(e, c);
    },
    async fill(e, c) {
      const mon = v.shown.players[c.seat].team[e.m], f = fighter(c.seat, e.m), at = spot(f.buttons[1].node);
      if (mon) Object.assign(mon.charge, Object.fromEntries(Object.entries(e.charge).filter(([g]) => g in mon.charge)));
      v.paintMonster(c.seat, e.m);
      fx.light(at.x, at.y, at.r * 3, toneOf(gemOf(f.id)).glow, 520);
      api.sound('charge');
      await wait(380);
    },

    async turn(e, c) {
      await wait(c.mine ? 220 : 380);
      v.shown.turn = e.seat; v.shown.swaps = e.swaps; v.shown.turns = c.next.turns;
      for (const p of v.shown.players) for (const mon of p.team) mon.spent = 0;
      c.actor = null;
      v.shown.players.forEach((p, seat) => { for (const k of STATUS) p[k] = c.next.players[seat][k]; v.paintHud(seat); v.paintMonster(seat, 0); v.paintMonster(seat, 1); });
      v.paintTurn();
      v.teams[e.seat].forEach((f, m) => hop(f, m * 90));
      await wait(e.seat === me ? 120 : 260);
    },
  };

  const pop = (node) => run(node, [{ scale: 1 }, { scale: 1.45, offset: 0.35 }, { scale: 1 }], { duration: 360, easing: 'ease-out' });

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

  function banner(f, name, tone) {
    const at = spot(f.art), node = el('b', { class: 'mm-call', style: { left: `${at.x}px`, top: `${at.y - at.r * 0.95}px`, '--tone': tone.main, '--tone-dark': tone.dark } }, name);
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
      await wait(760);
    },

    async action(next) {
      const { seat, steps } = next.last, c = { seat, foe: 1 - seat, mine: seat === me, next, actor: null, steps, i: 0 };
      if (!c.mine) await wait(260);
      for (c.i = 0; c.i < steps.length; c.i++) {
        const e = steps[c.i];
        try { await STEP[e.t]?.(e, c); } catch (err) { console.error(`[monsters] could not show "${e.t}"`, err); }
        if (e.board) v.shown.board = e.board;
      }
      if (!c.mine) await wait(160);
    },
    /** Ends what is playing, because the screen is set to another state. */
    cancel() { pace.drop(); fx.stop(); pops.replaceChildren(); curtain.hidden = true; curtain.classList.remove('is-dark'); curtain.replaceChildren(); },
    stop: fx.stop,
    nameOf,
  };
}
