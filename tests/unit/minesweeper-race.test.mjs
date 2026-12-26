// Minesweeper: everybody clicks on one field at the same time. Real rooms with two to four people on a simulated network in virtual time, with every way
// taking a different time, wrong clocks, and a page that runs the game and goes. Somebody looks at their screen, decides, and clicks a moment later, whatever
// has happened there meanwhile. Whoever opens only what was safe on the screen they had looked at never loses a life.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRng } from '../../js/core/rng.js';
import { createAim } from '../../js/games/minesweeper/aim.js';
import minesweeper from '../../js/games/minesweeper/index.js';
import { HIDDEN, MINE, chordTargets, isFlag, isOpen, isOver, neighbours } from '../../js/games/minesweeper/logic.js';
import { vetted } from '../../js/games/minesweeper/vet.js';
import { DEFS, SEATS, memoryStorage, world } from './world.mjs';

DEFS.minesweeper = minesweeper;
SEATS.minesweeper = [2, 4];
const NAMES = ['Ana', 'Ben', 'Cem', 'Dia'];
const DENSE = { size: 'custom', w: 12, h: 12, mines: 60 };
const SLOWEST = 390; // ms from a decision to the click

/** A room with the game open on every page. `way(from, to)`: how long a message takes. `first`: whose page runs the room if it can. */
async function crew(people, { way = () => 40, first = null, skew = () => 0, seed = 'crew', options = DENSE } = {}) {
  const w = world({ lag: () => { const { from, to } = w.wire.at(-1); if (w.wire.length > 900) w.wire.splice(0, 800); return way(from, to); }, seed }), shelf = {};
  w.come = (name) => {
    shelf[name] ??= memoryStorage();
    const p = w.open(name, { storage: shelf[name], wanted: name === 'Ana' ? 0 : 1, skew: skew(name), ...(name === first && { first: true }) });
    p.session.on('match', (m) => { p.shown = null; p.aim = m && p.session.seat !== null ? createAim(p.session.seat, { watch: () => w.time, dispatch: (action) => p.session.dispatch(action) }) : null; });
    p.onUpdate = (raw) => { const next = vetted(raw, people); p.updates.length = 0; p.aim.update(next, p.shown); p.shown = next; };
    return p;
  };
  w.page = (name) => [...w.pages].find((p) => p.name === name);
  w.host = () => [...w.pages].find((p) => p.open && p.session.isHost);
  w.agreed = () => new Set([...w.pages].map((p) => JSON.stringify(p.session.state))).size === 1;
  for (const name of NAMES.slice(0, people).sort((a, b) => (b === first) - (a === first))) { w.come(name); await w.run(1500); }
  await w.run(2000);
  const host = w.host();
  host.session.pick('minesweeper');
  host.session.setOptions('minesweeper', options);
  await w.run(300);
  host.session.start();
  await w.run(600);
  assert.ok([...w.pages].every((p) => p.shown?.phase === 'ready'), 'everybody sees the empty board');
  return w;
}

/** What the page makes of a click on the tile, see open(), chord() and flag() in view.js. Returns the action. */
function click(p, i, button = 'left') {
  const { shown: s, aim, session } = p, c = s.cells[i];
  if (isOver(s) || !s.alive[session.seat]) return null;
  return button === 'right' ? aim.flag(s, i) : isOpen(c) ? aim.chord(s, i) : isFlag(c) ? null : aim.open(s, i);
}
const mined = (s) => (i) => s.field[i] === MINE;
const every = (s, test) => s.cells.flatMap((c, i) => (test(c, i) ? [i] : []));
/** The ways between all pairs, the same in both directions. */
const ways = (rng, choice) => { const long = {}; return (a, b) => (long[[a, b].sort()] ??= rng.pick(choice)); };
const SKEWS = { Ana: 0, Ben: 90_000, Cem: -4000, Dia: 750 };
/** Every pair of every room, with every page running it. */
async function pairs(name, choice, options, run) {
  const met = new Set();
  for (const people of [2, 3, 4]) for (const first of NAMES.slice(0, people)) for (const a of NAMES.slice(0, people)) for (const b of NAMES.slice(0, people)) {
    if (a === b) continue;
    const seed = `${name} ${people} ${first} ${a} ${b}`, rng = createRng(seed), w = await crew(people, { first, way: ways(rng, choice), skew: (who) => SKEWS[who], seed, options });
    assert.equal(w.host().name, first);
    await run(w, w.page(a), w.page(b), rng, seed);
    await w.run(3000);
    for (const p of w.pages) assert.deepEqual(p.session.state.alive, p.session.state.alive.map(() => true), `${seed}: somebody has lost a life\n${JSON.stringify(p.session.state.last)}`);
    assert.ok(w.agreed(), `${seed}: the pages agree`);
    met.add(seed);
  }
  assert.equal(met.size, 2 * 2 + 3 * 6 + 4 * 12);
}
/** Nothing may be logged as an error in any of this. */
const quiet = (fn) => async (t) => { const errors = []; t.mock.method(console, 'error', (...a) => errors.push(a.map(String).join(' '))); await fn(t); assert.deepEqual(errors, []); };

test('everybody makes the first click: one of them lays out the mines, and nobody hits one', quiet(async () => {
  let saved = 0;
  await pairs('first', [4, 25, 60, 110, 180, 260], DENSE, async (w, a, b, rng, seed) => {
    const late = [...w.pages].filter((p) => p !== a && p !== b && rng.next() < .6), tiles = rng.shuffle(every(a.shown, () => true)), from = w.time + 500;
    const clicks = [[a, from], [b, from + rng.int(280)], ...late.map((p) => [p, from + rng.int(280)])].map(([p, at], k) => ({ p, i: tiles[k], at }));
    for (const c of clicks) {
      w.plan(c.at - w.time - SLOWEST, () => assert.equal(c.p.shown.field, null, `${seed}: they decide on an empty board`), c.p);
      w.plan(c.at - w.time, () => click(c.p, c.i), c.p);
    }
    await w.run(3000);
    const s = w.host().session.state;
    assert.ok(clicks.some((c) => c.i === s.origin), `${seed}: the board begins with one of the clicks`);
    for (const { i } of clicks) { if (mined(s)(i)) saved++; assert.equal(isOpen(s.cells[i]), !mined(s)(i), `${seed}: a safe tile opens, a mine stays covered`); }
  });
  assert.ok(saved > 20, `${saved} clicks would have hit a mine`);
}));

test('two open the same tile: the later click does not open what is around it', quiet(async () => {
  await pairs('same', [4, 25, 60, 110, 180], { size: 'custom', w: 16, h: 16, mines: 50 }, async (w, a, b, rng, seed) => {
    click(a, rng.int(256));
    await w.run(1500);
    const s = a.shown, near = neighbours(s.w, s.h), isMine = mined(s);
    // A tile with a number, and as many flags around it, but not all of them on mines: whoever opened around it would hit one.
    const spots = every(s, (c, i) => c === HIDDEN && s.field[i] > 0).map((i) => ({ i, safe: near[i].filter((j) => s.cells[j] === HIDDEN && !isMine(j)) })).filter(({ i, safe }) => safe.length >= s.field[i]);
    const { i, safe } = rng.pick(spots);
    for (const j of rng.shuffle(safe).slice(0, s.field[i])) { click(rng.pick([...w.pages]), j, 'right'); await w.run(700); }
    const from = w.time + 300;
    for (const [p, at] of [[a, from], [b, from + rng.int(SLOWEST)]]) {
      w.plan(at - w.time - SLOWEST, () => assert.equal(p.shown.cells[i], HIDDEN, `${seed}: they want to open a covered tile`), p);
      w.plan(at - w.time, () => click(p, i), p);
    }
    await w.run(2500);
    const end = w.host().session.state;
    assert.ok(isOpen(end.cells[i]) && chordTargets(end, i).some(isMine), `${seed}: it is open, and a click on it now would be deadly`);
  });
}));

test('somebody moves a flag while another one opens around the number', quiet(async () => {
  let opened = 0, not = 0;
  await pairs('chord', [4, 25, 60, 110, 180], { size: 'custom', w: 16, h: 16, mines: 40 }, async (w, a, b, rng, seed) => {
    click(b, rng.int(256));
    await w.run(1500);
    let s = a.shown;
    const near = neighbours(s.w, s.h), isMine = mined(s);
    const spots = every(s, (c, i) => isOpen(c) && s.field[i] > 0 && near[i].some((j) => s.cells[j] === HIDDEN && !isMine(j)));
    const i = rng.pick(spots), mines = near[i].filter(isMine), safe = near[i].filter((j) => s.cells[j] === HIDDEN && !isMine(j)), from = w.time + 3000;
    for (const j of mines) click(a, j, 'right');
    const off = -350 + rng.int(500), [take, put] = [rng.pick(mines), rng.pick(safe)];
    w.plan(from - w.time - SLOWEST, () => { s = a.shown; assert.ok(chordTargets(s, i).length && !chordTargets(s, i).some(isMine), `${seed}: all flags are right when they decide`); }, a);
    w.plan(from - w.time, () => click(a, i), a);
    w.plan(from - w.time + off, () => click(b, take, 'right'), b); // the flag goes from a mine to a safe tile
    w.plan(from - w.time + off + 90, () => click(b, put, 'right'), b);
    await w.run(5000);
    if (safe.some((j) => isOpen(w.host().session.state.cells[j]))) opened++; else not++;
  });
  assert.ok(opened > 10 && not > 10, `opened ${opened} times, ${not} times not`);
}));

// ---------------------------------------------------------------- everything at once

/** What somebody who knows their numbers wants to do on the board they see. They never open what could be a mine, but their flags are often wrong. */
function choose(s, rng, hot) {
  const wild = rng.next() < .2, near = neighbours(s.w, s.h), isMine = s.field && mined(s), kind = rng.next();
  const pick = (list) => { const close = hot === null || rng.next() < .3 ? [] : list.filter((i) => i === hot || near[hot].includes(i)); return list.length ? rng.pick(close.length ? close : list) : null; };
  if (!s.field) return { what: 'open', i: rng.int(s.cells.length) };
  const wishes = {
    chord: () => pick(every(s, (_, i) => { const t = chordTargets(s, i); return t.length && !t.some(isMine); })),
    flag: () => pick(every(s, (c, i) => c === HIDDEN && isMine(i) !== wild && (wild || near[i].some((j) => isOpen(s.cells[j]))))),
    free: () => pick(every(s, (c, i) => isFlag(c) && isMine(i) === wild)),
    open: () => pick(every(s, (c, i) => c === HIDDEN && !isMine(i) && near[i].some((j) => isOpen(s.cells[j])))) ?? pick(every(s, (c, i) => c === HIDDEN && !isMine(i))),
  };
  for (const what of kind < .25 ? ['chord', 'open'] : kind < .6 ? ['flag', 'free'] : kind < .7 ? ['free', 'open'] : ['open', 'free', 'flag']) { const i = wishes[what](); if (i !== null) return { what, i, around: what === 'chord' ? chordTargets(s, i) : null }; }
  return null;
}

/** Everybody plays on until the board is cleared: they look, decide, and click a moment later, often where another one is about to click. */
function busy(w, rng, met) {
  let hot = null;
  for (const name of NAMES) {
    const next = () => {
      const p = w.page(name), s = p?.shown;
      if (w.over) return;
      const wish = s && !isOver(s) ? choose(s, rng, hot) : null;
      if (!wish) { w.plan(200, next); return; }
      hot = wish.i;
      w.plan(120 + rng.int(SLOWEST - 120), () => {
        if (p !== w.page(name) || isOver(p.shown)) return next();
        const now = p.shown, then = s.cells[wish.i], action = click(p, wish.i, ['flag', 'free'].includes(wish.what) ? 'right' : 'left'), did = action && (action.type === 'flag' ? (action.on ? 'flag' : 'free') : action.type === 'chord' ? 'chord' : 'open');
        met.clicks++;
        if (!action) met.held++;
        if (action) {
          // A covered tile that has been opened, a flag that has gone: the click still means what it meant, or nothing. Two things can still come of it, and both are
          // harmless: on another board it opens a tile only if there is no mine, and a number that is covered again, because somebody else was quicker, opens once more.
          const covered = isOpen(then) && now.cells[wish.i] === HIDDEN;
          if (now.origin === s.origin) assert.equal(did, covered ? 'open' : wish.what, `${name} wanted to ${wish.what} a tile that was ${then}`);
          if (covered && now.origin === s.origin) assert.ok(!mined(now)(wish.i));
          if (did === 'chord' && now.origin === s.origin) assert.ok(action.cells.every((i) => wish.around.includes(i) || isOpen(s.cells[i])), 'only what they saw covered, or open');
        }
        w.plan(rng.int(450), next);
      });
    };
    next();
  }
}
/** Each game ends with all of them alive, and all pages show the same. */
async function games(met, list, run = () => {}) {
  for (const { people, seed, first = null, options = { size: 'medium' } } of list) {
    const rng = createRng(seed), w = await crew(people, { first, way: ways(rng, [4, 25, 60, 110, 180, 260]), skew: (who) => SKEWS[who], seed, options });
    let last = null;
    const look = () => { for (const p of w.pages) { const s = p.session.state; if (!s) continue; assert.ok(s.alive.every(Boolean), `${seed}: somebody has lost a life on the page of ${p.name}\n${JSON.stringify(s.last)}`); if (p.session.isHost) last = s; } };
    busy(w, rng, met);
    for (let k = 0; k < 1500 && !(last && isOver(last)); k++) { await w.run(200); look(); await run(w, rng, k); }
    w.over = true;
    await w.run(15_000);
    look();
    assert.equal(last.phase, 'won', `${seed}: they cleared the board`);
    assert.ok(w.agreed(), `${seed}: the pages agree`);
    met.games++;
  }
}

test('two to four play as fast as they can, all over the same tiles: nobody loses a life', quiet(async () => {
  const met = { games: 0, clicks: 0, held: 0 };
  await games(met, [2, 3, 4].flatMap((people) => NAMES.slice(0, people).map((first) => ({ people, first, seed: `busy ${people} ${first}` }))));
  assert.ok(met.games === 9 && met.clicks > 1500 && met.held > 50, JSON.stringify(met));
}));

test('the same while the page that runs the game goes and comes back, again and again', quiet(async () => {
  const met = { games: 0, clicks: 0, held: 0 }; let went = 0;
  await games(met, [3, 4, 3, 4, 4, 4].map((people, k) => ({ people, seed: `going ${people} ${k}`, options: k % 2 ? { size: 'medium' } : DENSE })), async (w, rng, k) => {
    if (k % 60 !== 2 && k % 60 !== 32) return;
    if (k % 60 === 32) { for (const name of NAMES.slice(0, w.people ?? 4)) if (w.gone === name) { w.come(name); w.gone = null; } return; }
    const host = w.host();
    if (!host || w.pages.size < 3) return;
    w.gone = host.name; went++;
    w.plan(rng.int(200), () => w.close(host, rng.next() < .5));
  });
  assert.ok(met.games === 6 && went > 8, JSON.stringify({ ...met, went }));
}));
