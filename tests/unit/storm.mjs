// Random lives of a room: people open it, close it, crash, fall asleep, lose each other, play and leave. In the end everybody can reach everybody, and then
// they must agree. rooms.test.mjs runs a few seeds. For many:   node tests/unit/storm.mjs 1 2000     To follow one:   node tests/unit/storm.mjs 17
// With `peace` at the end nobody ends a match on purpose, so it has to be there in the end. `slow`: the same, and the games take long to load, or do not load at first.
// `sleep`: the same with phones that sleep for up to ten minutes while the others go on without them, and somebody taps as soon as one of them is awake.
// `bots`: from one person on, with games that have bots. People look at something else now and then, and take the seat of a bot. `botspeace`, `botsslow`, `botssleep`: both.
// `click`: one click on Start, `leave`: one who leaves on purpose, see below.
import { pathToFileURL } from 'node:url';
import { createRng } from '../../js/core/rng.js';
import { DEFS, bots, discord, memoryStorage, secret, witness, world } from './world.mjs';

const NAMES = ['Ana', 'Ben', 'Cem', 'Dia', 'Eli'];
const SKEW = { Ana: 0, Ben: 5000, Cem: -3_600_000, Dia: 60_000, Eli: 0 };
const OFTEN = [
  'play', 'play', 'play', 'play', 'play', 'play', 'start', 'start', 'pick', 'open', 'open', 'close', 'crash', 'refresh', 'refresh', 'freeze', 'wake', 'wake',
  'offline', 'cut', 'cut', 'leave', 'lobby', 'rematch', 'answer', 'answer', 'goOn', 'sit', 'here', 'here', 'claim',
];

const ENDS = ['leave', 'lobby', 'rematch', 'answer', 'pick'];
const ROBOTS = ['bots', 'bots', 'look', 'look', 'look', 'start', 'start', 'sit', 'sit'];
const isCards = (game) => DEFS[game].logic === secret.logic;
const SLEEPY = ['freeze', 'freeze', 'freeze', 'goOn', 'goOn', 'goOn', 'goOn', 'goOn', 'goOn', 'play', 'play', 'play', 'play', 'play', 'play'];

/** @param {{ peace?: boolean, slowly?: boolean, sleepy?: boolean, robots?: boolean }} o  peace: nobody ends a match on purpose, and in the end everybody comes back: then the match has to be there @returns {Promise<string>} what is wrong at the end, or '' */
export async function storm(seed, o = {}) {
  if (!o.robots) return life(seed, o);
  const ids = createRng(`ids-${seed}`); // how long a bot thinks depends on the id of the match. So these are always the same ones, too
  Object.defineProperty(crypto, 'getRandomValues', { configurable: true, value: (bytes) => { bytes.forEach((_, i) => { bytes[i] = ids.int(256); }); return bytes; } });
  try { return await life(seed, o); } finally { delete crypto.getRandomValues; }
}
async function life(seed, { steps = 40, log = null, peace = false, slowly = false, sleepy = false, robots = false } = {}) {
  const often = [...(peace ? OFTEN.filter((x) => !ENDS.includes(x) || (robots && x === 'pick')) : OFTEN), ...(sleepy ? [...SLEEPY, ...SLEEPY, ...SLEEPY] : []), ...(robots ? ROBOTS : [])], begun = new Set(), ended = new Set(), seen = witness(); // begun: matches some browser has stored. ended: played to the end
  const rng = createRng(`storm-${seed}`), some = (list) => list[rng.int(list.length)], chance = (p) => rng.int(100) < p;
  const people = NAMES.slice(0, (robots ? 1 : 2) + rng.int(4)), jitter = some([1, 60, 400]), slow = some([300, 3000]);
  const quiet = createRng(`quiet-${seed}`), dice = createRng(`sleep-${seed}`), mood = createRng(`bots-${seed}`), hasty = []; // with numbers of their own, so that the seeds from before stay what they were
  const w = world({ lag: (a, b, msg) => 20 + (msg?.t === 'got' ? quiet : rng).int(jitter), meet: () => 200 + rng.int(slow) });
  const stores = Object.fromEntries(people.map((name) => [name, chance(80) || peace ? memoryStorage() : null]));
  const luck = createRng(`slow-${seed}`), most = [300, 3000, 9000][luck.int(3)], failing = [0, 10, 30][luck.int(3)]; // the same
  let calm = false; // from now on every file arrives
  const failed = new Set(); // pages that did not get the game: they cannot tell anybody what is in their storage
  if (robots) Object.assign(bots, { asked: [], after: 1000, race: null, cards: null, pair: null });
  const last = new Map(), moves = new Map(), shared = new Set(), did = (p) => last.set(p.session.match?.id ?? 'lobby', w.time); // when something happened in a match or in the lobby, and which matches had more than one person in them
  const since = new Map(); // when somebody has seen a move for the first time
  const clicks = []; // what somebody did, and on which page: it must still be there as long as the page and the match are
  const acted = [], unfair = []; // unless they have played on from another page meanwhile. Then the session says that it was void
  const says = (...v) => log?.(((w.time - 1_700_000_000_000) / 1000).toFixed(1).padStart(6), ...v);
  const loader = (who) => (id) => new Promise((ok, no) => { const fails = !calm && luck.int(100) < failing; w.plan(luck.int(most), () => { says('loaded', who(), id, fails ? 'but it FAILED' : ''); if (fails) { failed.add(who()); no(new Error('offline')); } else ok(DEFS[id]); }); });
  const noting = (load, page) => async (id) => { const def = await load(id), { reduce } = def.logic; return { ...def, logic: { ...def.logic, reduce: (state, action, ctx) => { const p = page(); if (p.busy !== w.time) Object.assign(p, { busy: w.time, moved: new Set() }); p.moved.add(ctx.seat); return reduce(state, action, ctx); } } }; }; // which seats have moved on this page at this moment. What another page has done comes as a finished state
  const mine = (name) => [...w.pages].filter((p) => p.name === name);
  const look = (still = 0) => seen.look([...w.pages].filter((p) => !p.frozen && !p.out && !p.waits && p.session.place !== null && w.time - p.changed >= still), calm); // waits: it shows a move of its own that nobody has confirmed, and after a refresh that is gone
  const nameless = new Set(people.filter(() => chance(20))), ids = Object.fromEntries(people.map((name) => [name, { pid: name, lent: false }])); // what each browser takes itself for, see identity.js
  /** `tab`: this tab plays as somebody else than the other tabs of this browser. */
  const open = (name, { after = 0, tab = null } = {}) => {
    const p = w.open(name, { storage: stores[name], ...(slowly && { loadGame: loader(() => p.id) }), ...(robots && { loadGame: noting(slowly ? loader(() => p.id) : async (id) => DEFS[id], () => p), hasBots: (id) => Boolean(DEFS[id].bot), alone: mood.int(2) > 0 }), wanted: name === 'Ana' ? 0 : 1, phone: name === 'Ben', skew: SKEW[name], pid: tab ?? ids[name].pid, after, profile: { name: nameless.has(name) ? '' : name, color: null, flag: null } });
    p.tab = tab;
    p.changed = w.time;
    p.session.on('state', (state, { pending } = {}) => {
      const { n, seat } = state.last, m = p.session.match.id;
      const own = p.session.isHost && p.busy === w.time && p.moved.has(seat); // and not another page that was a move ahead
      if (own && p.n === n - 1 && p.m === m && p.session.players[seat]?.bot && w.time - p.came < bots.after) hasty.push(`${p.id}: the bot on seat ${seat} moves ${w.time - p.came} ms after the move before`);
      const move = `${m} ${n} ${seat}`;
      if (!since.has(move)) since.set(move, w.time);
      if (p.n !== n || p.m !== m) Object.assign(p, { n, m, came: p.m === m ? w.time : since.get(move) }); // whoever only sits down now sees a move that is older
      if (!(n <= moves.get(m))) { moves.set(m, n); did(p); }
      if (p.session.match.over) ended.add(m);
      if (p.session.players.filter((x) => !x.bot).length > 1) shared.add(m);
      p.changed = w.time;
      p.waits = pending > 0;
      if (calm) look(); // in the end they come together within a moment, one after the other
      for (let k = clicks.length - 1; k >= 0; k--) { const c = clicks[k], there = c.p === p && p.session.match?.id === c.m ? state?.cells?.[c.i] ?? null : null; if (there !== null && there !== c.seat) clicks.splice(k, 1); } // somebody else had that field first
    });
    if (slowly) p.session.on('notice', ({ retry }) => { if (retry) w.plan(1000, () => { if (p.open && !p.frozen) p.session.resync(); }); }); // the button of the shell, see room.js
    p.session.on('identity', (pid) => { if (p.tab) p.tab = pid; else ids[name] = { pid, lent: true }; says(p.id, 'is', pid); });
    says('open', p.id, p.session.pid === name ? '' : `as ${p.session.pid}`, nameless.has(name) ? 'without a name' : '');
    p.session.on('stale', (list, seat) => {
      const { id } = p.session.match;
      says('void', p.id, JSON.stringify(list));
      if (!acted.some((x) => x.p !== p && x.m === id && (x.seat === seat || x.seat === null))) unfair.push(`${p.id}: ${JSON.stringify(list)} is void, but nobody else has played there`);
      for (const a of list) { const k = clicks.findIndex((c) => c.p === p && c.m === id && c.i === a.i); if (k >= 0) clicks.splice(k, 1); }
    });
    return p;
  };
  /** The two buttons of a page that has given its seat to another one. */
  const playHere = (p) => { const { newest } = p.session; says('play here', p.id); w.close(p); return open(p.name, { after: newest, tab: p.tab }); };
  const somebodyElse = (p) => {
    const pid = `${p.name}-${w.time}`;
    says('somebody else', p.id);
    w.close(p);
    if (p.tab || !ids[p.name].lent) return open(p.name, { tab: pid });
    ids[p.name] = { pid, lent: false };
    return open(p.name);
  };
  for (const name of people) if (chance(70)) { open(name); await w.run(rng.int(4000)); }

  const does = {
    open() { const name = some(people); if (mine(name).length < (sleepy ? 1 : 2)) open(name); },
    close(p) { says('close', p.id); w.close(p); },
    crash(p) { says('crash', p.id); w.close(p, false); },
    refresh(p) { says('refresh', p.id); w.close(p); open(p.name, { tab: p.tab }).was = p; },
    freeze(any) {
      const p = (sleepy && dice.int(3) && [...w.pages].find((q) => !q.frozen && q.session.isHost && q.session.partnerOnline)) || any;
      if (p.frozen) return;
      says('freeze', p.id);
      if (robots) p.look(false); // a browser puts only those to sleep that nobody looks at
      w.freeze(p);
      if (sleepy) w.plan([15, 40, 100, 200, 600][dice.int(5)] * 1000, () => does.wake(p));
    },
    async wake(p) {
      if (!p.frozen || !p.open) return;
      says('wake', p.id);
      if (sleepy) for (let k = 1 + dice.int(2); k; k--) w.plan(dice.int([1, 300, 1000, 4000][dice.int(4)]), () => { if (w.pages.has(p)) does.play(p); });
      await w.wake(p, !sleepy || dice.int(2) > 0);
      if (robots) p.look(!p.turned);
    },
    offline(p) { says(p.online ? 'offline' : 'online', p.id); w.online(p, !p.online); },
    cut(p) {
      const q = some([...w.pages]), on = chance(50);
      if (q.name === p.name) return;
      says(on ? 'cut' : 'mend', p.name, q.name);
      w.cut(p, q, on);
    },
    leave(p) { if (chance(30) && !p.frozen) { says('leave', p.id); p.out = true; if (p.session.match) acted.push({ p: null, m: p.session.match.id, seat: p.session.seat }); p.session.leave(); } },
    lobby(p) { if (chance(20) && !p.frozen) { says('lobby', p.id); p.session.toLobby(); } },
    pick(p) {
      if (p.frozen) return;
      const game = some(robots ? ['race', 'race', 'cards', 'cards', 'pair', 'claim'] : ['claim', 'claim', 'secret', 'duo']);
      says('pick', p.id, game);
      p.session.pick(game);
      did(p);
    },
    start(p) {
      if (p.frozen) return;
      if (robots && !p.session.match && mood.int(4)) { p.session.pick(['race', 'cards', 'cards', 'pair'][mood.int(4)]); does.bots(p); } // they have just chosen it
      says('start', p.id, p.session.lobby.game);
      p.session.start();
      did(p);
    },
    rematch(p) {
      if (p.frozen || !p.session.match || p.session.place === null) return;
      says('rematch', p.id);
      if (chance(50)) { acted.push({ p, m: p.session.match.id, seat: p.session.seat }); p.session.dispatch({ type: 'finish' }); }
      p.session.rematch();
    },
    answer(p) { if (!p.frozen && p.ask) { says('answer', p.id); p.session.answer(true); } },
    goOn(p) {
      const seat = rng.int(4);
      if (p.frozen || !p.session.canGoOn(seat)) return;
      says('without', p.id, seat);
      acted.push({ p: null, m: p.session.match.id, seat });
      p.session.goOn(seat);
    },
    sit(p) {
      if (p.frozen || !(p.session.match || p.session.offer)) return;
      const seat = rng.int(4);
      says('sit', p.id, seat);
      p.session.sit(seat);
    },
    bots(p) {
      if (p.frozen) return;
      const { game } = p.session.lobby, { least, most } = p.session.bots(game), n = least + mood.int(most - least + 1);
      says('bots', p.id, n);
      p.session.setBots(game, n);
      did(p);
    },
    look(p) { if (p.frozen) return; p.turned = !p.turned; says(p.turned ? 'looks away' : 'looks', p.id); p.look(!p.turned); },
    here(p) { if (!p.frozen && p.session.status.phase === 'moved') (chance(60) || peace ? playHere : somebodyElse)(p); },
    claim(p) {
      if (p.frozen || !p.session.match || p.session.seat !== null || chance(50)) return;
      const seat = rng.int(2);
      says('I am', p.id, seat);
      p.session.claimSeat(seat);
    },
    play(p) {
      const s = p.session;
      if (p.frozen || !s.match || s.seat === null || s.place === null || !p.state) return;
      acted.push({ p, m: s.match.id, seat: s.seat });
      if (isCards(s.match.game)) { says('play', p.id); s.dispatch({ type: 'play', i: rng.int(2) }); return; }
      const free = p.state.cells.flatMap((c, i) => (c === null ? [i] : []));
      if (!free.length || p.state.done) return;
      const i = some(free);
      says('claim', p.id, i);
      s.dispatch({ type: 'claim', i });
      clicks.push({ p, m: s.match.id, seat: s.seat, i });
    },
  };
  for (let k = 0; k < steps; k++) {
    const what = some(often), p = some([...w.pages]);
    if (p || what === 'open') await does[what](p);
    await w.run(rng.int(some([100, 1000, 6000, 30_000])) * (sleepy ? 2 : 1));
    look(400);
    if (peace) for (const store of Object.values(stores)) { const id = /"match":\{"id":"(\w+)"/.exec(store.getItem('mp:room:r') ?? '')?.[1]; if (id) begun.add(id); }
  }

  says('--- everything works again');
  calm = true;
  for (const a of people) for (const b of people) if (a !== b) w.cut({ name: a }, { name: b }, false);
  for (const p of [...w.pages]) { if (!p.online) w.online(p, true); if (p.frozen) await w.wake(p); if (robots) { p.turned = false; p.look(true); } } // they all look at their page again
  if (peace || [...w.pages].filter((p) => !p.out).length < 2) for (const name of people) if (!mine(name).some((p) => !p.out)) open(name);
  const took = await w.until(() => !discord(w.pages), 60_000, 500);
  says(`they agree after ${took / 1000} s`);
  await w.run(25_000); // and it stays that way. After 7 seconds a crash is noticed, and for 15 more the place is kept
  if (slowly && begun.size && ![...w.pages].some((p) => p.session.match)) { // "The game could not be loaded", so they try again
    for (const p of [...w.pages]) if (!p.out) does.refresh(p);
    await w.run(30_000);
  }
  for (const p of w.pages) { const s = p.session; says(p.id, s.isHost ? 'host' : '', s.status.phase, `place ${s.place} seat ${s.seat}`, s.match?.id ?? 'lobby', s.people.map((x) => (x ? `${x.name}${x.connected ? '+' : '-'}` : '_')).join(' ')); }
  // Two people can take themselves for the same one: somebody without a name came in while the other one was gone. One of them reads that and says who they are.
  for (let k = 0; k < 4; k++) {
    const lost = people.find((name) => mine(name).length && !mine(name).some((p) => p.session.place !== null) && mine(name).some((p) => p.session.status.phase === 'moved'));
    if (!lost) break;
    somebodyElse(mine(lost).at(-1));
    await w.run(15_000);
  }
  const wrong = discord(w.pages);
  if (wrong) return took === Infinity ? wrong : `it did not last: ${wrong}`;
  if (unfair.length) return unfair[0];
  // The same page, or it has only been refreshed. With a second tab somebody can be a group of their own.
  const goesOn = (p) => mine(p.name).length === 1 && [...w.pages].some((q) => { let x = q; while (x && x !== p) x = stores[q.name] && !failed.has(x.id) && x.was; return x && !q.out; });
  const gone = seen.lost([...w.pages].filter((p) => p.session.place !== null), goesOn, !peace, robots);
  if (gone) return gone;
  const isLast = (id) => ![...last].some(([other, t]) => other !== id && t > last.get(id)); // what one person has played alone gives way to what others did in the room after that
  const running = [...begun].filter((id) => !ended.has(id) && (!robots || shared.has(id) || isLast(id)));
  if (running.length && ![...w.pages].some((p) => p.session.match)) return `nobody has ended ${running.join(', ')}, and it is gone`;
  for (const { p, m, seat, i } of clicks) {
    if (p.open && p.session.match?.id === m && p.session.place !== null && p.session.seat === seat && !p.state.done && p.state.cells[i] === null) return `${p.id} had claimed ${i}, and it is gone`;
  }
  // Nobody stays outside while there is room, except for tabs of somebody who is in the room with another one.
  const isIn = (p) => p.session.place !== null, inside = [...w.pages].filter(isIn), outside = [...w.pages].filter((p) => !isIn(p) && !(p.session.status.phase === 'moved' && mine(p.name).some(isIn)));
  if (outside.length && inside.length < 4 && !outside.some((p) => p.session.offer)) return `${outside.map((p) => p.id)} stay outside, and only ${inside.length} have a place`;
  return robots ? hasty[0] ?? stuck(w) : '';
}

/** The word on the command line: what kind of life is it? */
export function kind(what) {
  const robots = what.startsWith('bots'), how = robots ? what.slice(4) : what;
  return { robots, peace: ['peace', 'slow', 'sleep'].includes(how), slowly: how === 'slow', sleepy: how === 'sleep' };
}

/** Bots: whoever has something to do does it, and nobody is asked the same thing again and again. */
async function stuck(w) {
  const often = new Map();
  for (const { id, seat, state } of bots.asked) { const key = `${id} ${state.seed ?? state.hands.flat().join()} ${state.last.n} ${seat}`; often.set(key, (often.get(key) ?? 0) + 1); }
  bots.most = Math.max(0, ...often.values());
  if (bots.most > 25) return `a bot was asked ${bots.most} times about one position`;
  const p = [...w.pages].find((x) => x.session.match && x.session.seat !== null), s = p?.session;
  if (!p || s.match.over || !(isCards(s.match.game) ? s.players[p.state.turn].bot : s.players.some((x) => x.bot) && p.state.cells.includes(null))) return '';
  const { n } = p.state.last;
  await w.run(4000);
  return p.state.last.n > n ? '' : `nothing happens any more in ${s.match.game}, and it is the turn of a bot`;
}

/**
 * Everybody opens the link at about the same time, on computers that are far too busy: pages hang for some seconds, and the game takes long to load. As soon as somebody can,
 * they choose a game and press Start, once. It has to start, whoever runs the room at that moment and whoever does afterwards.
 * @returns {Promise<string>} what is wrong at the end, or ''
 */
export async function click(seed, { log = null } = {}) {
  const rng = createRng(`click-${seed}`), some = (list) => list[rng.int(list.length)], people = NAMES.slice(0, 2 + rng.int(3)), hang = some([0, 3000, 8000]), slow = some([0, 300, 5000]);
  const w = world({ lag: () => 1 + rng.int(some([20, 20, 20, 400])), meet: () => 20 + rng.int(1200) }), who = some(people), wait = rng.int(3000), games = new Set();
  const says = (...v) => log?.(((w.time - 1_700_000_000_000) / 1000).toFixed(1).padStart(6), ...v);
  let clicked = 0, calm = 0; // calm: from now on nobody hangs any more
  for (const [at, name] of people.map((name) => [rng.int(6000), name]).sort((a, b) => a[0] - b[0])) {
    w.plan(at, () => {
      const p = w.open(name, { wanted: people.indexOf(name), skew: SKEW[name], loadGame: (id) => new Promise((ok) => { w.plan(slow && rng.int(slow), () => ok(DEFS[id])); }) }), s = p.session;
      says('open', p.id);
      s.on('match', (m) => { if (m) { games.add(`${m.id} ${m.game}`); says(p.id, 'plays', m.id, m.game); } });
      if (hang && rng.int(3)) w.plan(rng.int(12_000), () => { const ms = 100 + rng.int(hang); says('hangs', p.id, ms); w.freeze(p); calm = Math.max(calm, w.time + ms); w.plan(ms, () => { says('goes on', p.id); w.wake(p); }); });
      const press = () => {
        if (clicked) return;
        if (p.frozen || s.match || s.place === null || s.fits('secret') !== 0) { w.plan(100, press); return; }
        clicked = w.time;
        says('START', p.id);
        s.pick('secret');
        s.start();
      };
      if (name === who) w.plan(wait, press);
    });
  }
  await w.run(60_000);
  const wrong = discord(w.pages);
  if (wrong) return wrong;
  if (!clicked) return 'nobody could ever start';
  if (!games.size && calm > clicked + 8000) return ''; // after 15 s nobody waits for it any more
  if (!games.size || ![...games].every((g) => g.endsWith('secret'))) return `${who} pressed Start, and ${games.size ? `this began: ${[...games].join(', ')}` : 'nothing happened'}`;
  return [...w.pages].every((p) => p.session.match) ? '' : `${who} pressed Start, it began, and after a minute there is no match: ${[...games].join(', ')}`;
}

/**
 * Two play, a third one watches, pages are refreshed, and one of the two leaves on purpose as soon as the other one is back. That ends the match, whoever ran the room and whoever
 * was still finding the others at that moment.
 * @returns {Promise<string>} what is wrong at the end, or ''
 */
export async function leave(seed, { log = null } = {}) {
  const rng = createRng(`leaving-${seed}`), some = (list) => list[rng.int(list.length)], named = rng.int(2);
  const w = world({ lag: () => 2 + rng.int(some([5, 60, 300])), meet: () => 50 + rng.int(some([200, 1500])) }), stores = {}, p = {};
  const says = (...v) => log?.(((w.time - 1_700_000_000_000) / 1000).toFixed(1).padStart(6), ...v);
  const open = (name) => { p[name] = w.open(name, { storage: stores[name] ??= memoryStorage(), wanted: name === 'Ana' ? 0 : 1, skew: SKEW[name], profile: { name: named ? name : '', color: null, flag: null } }); says('open', p[name].id); };
  const refresh = async (name) => { w.close(p[name]); await w.run(rng.int(600)); open(name); };
  for (const name of ['Ana', 'Ben']) { open(name); await w.run(400 + rng.int(1500)); }
  await w.run(4000);
  p.Ana.session.pick(some(['secret', 'claim', 'duo'])); p.Ana.session.start();
  await w.run(1500);
  if (!p.Ana.session.match || !p.Ben.session.match) return 'they could not start';
  open('Cem');
  await w.run(1000 + rng.int(3000));
  for (let k = rng.int(3); k; k--) { await refresh(some(['Ana', 'Ben', 'Cem'])); await w.run(300 + rng.int(2500)); }
  await refresh('Ana');
  await w.until(() => p.Ben.session.partnerOnline && p.Ben.session.people.filter((x) => x?.connected).length === 3, 10_000, 20);
  await w.run(rng.int(some([1, 100, 1000])));
  says('Ben leaves');
  p.Ben.session.leave();
  await w.run(20_000);
  for (const q of [p.Ana, p.Cem]) {
    if (q.session.match) return `${q.id} still has the match`;
    if (named && q.session.people.some((x) => x?.name === 'Ben' && !x.left)) return `${q.id} thinks that Ben is only away`;
  }
  return discord([p.Ana, p.Cem]);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [from = '1', to = from, what = ''] = process.argv.slice(2), bad = [], start = Date.now(), one = { click, leave }[what] ?? ((n, o) => storm(n, { ...o, ...kind(what) }));
  for (let seed = Number(from); seed <= Number(to); seed++) {
    let wrong;
    try { wrong = await one(seed, { log: from === to ? console.log : null }); } catch (err) { wrong = err.stack; }
    if (!wrong) continue;
    bad.push(seed);
    console.log(`${seed}: ${wrong.slice(0, 1500)}`);
    if (bad.length >= 8) break;
  }
  console.log(bad.length ? `${bad.length} went wrong: ${bad.join(' ')}` : 'all agree', `(${((Date.now() - start) / 1000).toFixed(1)} s)`);
}
