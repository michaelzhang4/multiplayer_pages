// Lantern Rush: who was first? Real rooms with two to four people on a simulated network in virtual time. The way to everybody takes a different time, clocks are
// wrong, phones fall asleep, and the page that runs the game goes. The clicks are made by themselves; everything else is what the page of a player does.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRng } from '../../js/core/rng.js';
import lanterns from '../../js/games/lanterns/index.js';
import { LATE_MS, PAUSE_MS, WAIT_MS, findTrio, isTrio } from '../../js/games/lanterns/logic.js';
import { createRace } from '../../js/games/lanterns/race.js';
import { vetted } from '../../js/games/lanterns/vet.js';
import { DEFS, SEATS, memoryStorage, world } from './world.mjs';

let truth = null; // the state on the page that runs the game. Whoever only watches has none on the screen, and their page can run it, too
const reports = []; // whom somebody has taken for gone, and who said so
DEFS.lanterns = { ...lanterns, logic: { ...lanterns.logic, reduce(state, action, ctx) { truth = lanterns.logic.reduce(state, action, ctx); if (action.type === 'lost' && truth !== state) reports.push([ctx.seat, action.who]); return truth; } } };
SEATS.lanterns = [2, 4];
const NAMES = ['Ana', 'Ben', 'Cem', 'Dia'];
const STEP = 40; // a timer that is set for sooner than this may be so late, like in a browser with much to do

/**
 * A room in which everybody has the game open. `way(from, to)`: how long a message takes. `first`: whose page runs the room if it can. `skew`: how wrong the clocks are.
 * Every page has `race` like a real one, `state` as it shows it, and `news`: what became of its own trios. `asleep`: whose phone sleeps when the game starts.
 */
async function rush(people, { way = () => 40, first = null, skew = () => 0, seed = 'rush', asleep = [] } = {}) {
  const w = world({ lag: () => { const { from, to } = w.wire.at(-1); return way(from, to); }, seed });
  const timers = [], shelf = {};
  const plan = (p, at, fn) => { const t = { p, at, fn }; timers.push(t); return t; };
  const drop = (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); };
  w.at = plan;
  w.takes = [];
  w.come = (name) => {
    shelf[name] ??= memoryStorage();
    const p = w.open(name, { storage: shelf[name], wanted: name === 'Ana' ? 0 : 1, skew: skew(name), ...(name === first && { first: true }) });
    Object.assign(p, { news: [], race: null, seen: null });
    const clock = { watch: () => w.time, later: (fn, ms) => plan(p, w.time + ms, fn), cancel: drop };
    p.session.on('match', (m) => { p.race?.stop(); p.race = m && p.session.seat !== null ? createRace({ seat: p.session.seat, get players() { return p.session.players; }, dispatch: (a) => p.session.dispatch(a), now: () => p.session.now() }, clock) : null; p.seen = null; });
    p.session.on('table', () => p.race?.look());
    p.onUpdate = (raw, info) => {
      p.state = vetted(raw, people);
      const mine = p.race.held, fate = p.race.update(p.state, info), { last } = p.state;
      if (fate) p.news.push({ fate, mine, time: w.time });
      if (!info.initial && p.seen !== null && last.n > p.seen && last.type === 'take') w.takes.push({ page: p.name, time: w.time, ...last });
      p.seen = last.n;
      p.look?.();
    };
    return p;
  };
  /** Runs the network and the timers of the pages together. A page that sleeps does what was due when it wakes up. */
  w.tick = async (ms) => {
    const end = w.time + ms;
    for (;;) {
      await w.run(Math.max(0, Math.min(end, w.time + STEP, ...timers.filter((t) => !t.p.frozen).map((t) => t.at)) - w.time));
      for (const t of timers.filter((t) => t.at <= w.time && !t.p.frozen).sort((a, b) => a.at - b.at)) { if (!timers.includes(t)) continue; drop(t); if (t.p.open) t.fn(); await w.run(0); }
      if (w.time >= end) return;
    }
  };
  w.till = async (done, most = 40_000) => { const from = w.time; while (!done()) { if (w.time - from > most) return Infinity; await w.tick(STEP); } return w.time - from; };
  w.page = (name) => [...w.pages].find((p) => p.name === name);
  w.host = () => [...w.pages].find((p) => p.open && !p.frozen && p.session.isHost);
  w.awake = () => [...w.pages].filter((p) => p.open && !p.frozen && p.race);
  /** The time from which everybody can click every card. */
  w.settled = () => w.till(() => w.host() && truth.phase === 'play' && w.awake().every((p) => p.state?.phase === 'play' && p.state.last.n === truth.last.n && !p.race.held && p.session.now() > Math.max(...p.state.up, p.state.rest[p.session.seat]) + 200));
  for (const name of NAMES.slice(0, people).sort((a, b) => (b === first) - (a === first))) { w.come(name); await w.tick(1500); }
  await w.tick(3000);
  const host = w.host();
  for (const name of asleep) w.freeze(w.page(name));
  host.session.pick('lanterns');
  host.session.start();
  await w.tick(500);
  return w;
}
/** Somebody clicks the third card, if the three still lie there on their own page. Says when that really was. */
const click = (w, p, cards, at) => { const c = { by: p.name, seat: p.session.seat, cards, at, made: false }; w.at(p, at, () => { if (p.race.held || !cards.every((x) => p.state.table.includes(x))) return; c.made = true; p.race.claim(cards, p.session.now()); }); return c; };
const trios = (cards) => cards.flatMap((a, i) => cards.slice(i + 1).flatMap((b, j) => cards.slice(i + j + 2).filter((c) => isTrio([a, b, c])).map((c) => [a, b, c])));
const lying = (p) => p.state.table.filter((c) => c !== null);

/** The ways between all pairs, the same in both directions. */
const ways = (rng, choice) => { const long = {}; return (a, b) => (long[[a, b].sort()] ??= rng.pick(choice)); };
/** Two trios that want one of the same cards. */
const rivals = (rng, p) => { const all = trios(lying(p)), mine = rng.pick(all), near = all.filter((t) => t.some((c) => mine.includes(c))); return [mine, () => rng.pick(near)]; };
/** Everything that has been clicked is decided on every page. */
const decided = (w, n) => w.till(() => w.host() && truth.last.n > n && w.awake().every((p) => p.state && p.state.last.n === truth.last.n && !p.race.held));

/** Nothing may be logged as an error in any of this. */
const quiet = (fn) => async (t) => { const errors = []; t.mock.method(console, 'error', (...a) => errors.push(a.map(String).join(' '))); await fn(t); assert.deepEqual(errors, []); };

test('every pair of up to four, whoever runs the game and whatever the way takes: the earlier click gets it', quiet(async () => {
  let duels = 0;
  for (const people of [2, 3, 4]) for (const first of NAMES.slice(0, people)) {
    const rng = createRng(`pairs ${people} ${first}`), skews = { Ana: 0, Ben: 90_000, Cem: -4000, Dia: 750 };
    const w = await rush(people, { first, way: ways(rng, [4, 25, 60, 110, 180, 260]), skew: (name) => skews[name], seed: `pairs ${people} ${first}` });
    assert.equal(w.host().name, first);
    const all = [...w.pages], pairs = rng.shuffle(all.flatMap((a) => all.filter((b) => b !== a).flatMap((b) => [3, 30, 140].map((gap) => [a, b, gap]))));
    for (const [a, b, gap] of pairs) {
      if (await w.settled() === Infinity) break; // the game is over
      const { n } = a.state.last, [mine, near] = rivals(rng, a), from = w.time + 50;
      const one = click(w, a, mine, from), rest = [click(w, b, near(), from + gap), ...all.filter((p) => p !== a && p !== b && rng.next() < .5).map((p) => click(w, p, near(), from + gap + 5 + rng.int(200)))];
      await decided(w, n);
      const take = w.takes.find((t) => t.n === n + 1);
      assert.equal(take?.seat, a.session.seat, `${people} people, ${first} runs it: ${a.name} clicked ${gap} ms before ${b.name}\n${JSON.stringify([take, one, rest])}`);
      duels++;
    }
  }
  assert.ok(duels > 150, `${duels} duels`);
}));

test('the page that runs the game goes: what was clicked meanwhile still counts in the order of the clicks', quiet(async () => {
  const met = new Set(), hosts = new Set(); let duels = 0, gap = 0;
  for (const people of [3, 4]) for (let game = 0; game < 4; game++) {
    const rng = createRng(`gone ${people} ${game}`), w = await rush(people, { way: ways(rng, [8, 40, 90, 170]), skew: (name) => ({ Ana: 0, Ben: -20_000, Cem: 3000, Dia: 60 })[name], seed: `gone ${people} ${game}` });
    for (let k = 0; k < 14 && await w.settled() < Infinity; k++) {
      const host = w.host(), [a, b] = rng.shuffle([...w.pages].filter((p) => p !== host)), { n } = a.state.last, [mine, near] = rivals(rng, a);
      const from = w.time + 3000, apart = rng.pick([4, 25, 120, 900]), off = rng.pick([-2900, -1500, -300, -40, 5, 45, 120, 260]), bye = rng.next() < .5;
      const one = click(w, a, mine, from), two = click(w, b, near(), from + apart);
      w.at(b, from + off, () => w.close(host, bye)); // the click may be on its way, or have come in and be waiting there, or be made while nobody runs the game
      await w.tick(3000 + apart + 300);
      const took = await decided(w, n), take = w.takes.find((t) => t.n === n + 1);
      assert.ok(one.made && took < 20_000, `${took} ms`);
      assert.equal(take?.seat, a.session.seat, `game ${game}: ${host.name} ${bye ? 'closed' : 'crashed'} at ${off}, ${a.name} clicked ${apart} ms before ${b.name}, ${w.host().name} runs it now\n${JSON.stringify([take, one, two])}`);
      gap = Math.max(gap, a.news.at(-1).time - one.at);
      met.add(`${a.name} ${b.name}`); hosts.add(host.name); duels++;
      w.come(host.name); await w.tick(4000); // and here they are again
      assert.equal(w.page(host.name).state.last.n, w.host().state.last.n, 'with the table as it is now');
    }
  }
  assert.ok(duels > 60 && met.size > 9 && hosts.size === 4 && gap < 13_000, `${duels} duels, ${met.size} pairs, ${hosts.size} pages ran it, the longest wait took ${gap} ms`);
}));

test('somebody who only watches runs the game for a while', quiet(async () => {
  let duels = 0, bench = 0;
  for (let game = 0; game < 4; game++) {
    const rng = createRng(`bench ${game}`), w = await rush(3, { first: 'Dia', way: ways(rng, [20, 90, 170]), seed: `bench ${game}` });
    w.come('Dia'); await w.tick(4000);
    assert.deepEqual([w.page('Dia').session.match?.seat, w.host().name], [null, 'Ana'], 'they came too late for this one');
    for (let k = 0; k < 14 && await w.settled() < Infinity; k++) {
      const host = w.host(), [a, b] = rng.shuffle(w.awake().filter((p) => p !== host)), { n } = a.state.last, [mine, near] = rivals(rng, a);
      const from = w.time + 3000, apart = rng.pick([4, 25, 120]), off = rng.pick([-1500, -300, -40, 5, 45, 120]), bye = rng.next() < .5;
      const one = click(w, a, mine, from), two = click(w, b, near(), from + apart);
      w.at(b, from + off, () => w.close(host, bye));
      await w.tick(3000 + apart + 300);
      assert.ok(await decided(w, n) < 20_000);
      const take = w.takes.find((t) => t.n === n + 1);
      assert.equal(take?.seat, a.session.seat, `game ${game}, ${k}: ${host.name} ${bye ? 'closed' : 'crashed'} at ${off}, ${a.name} clicked ${apart} ms before ${b.name}, ${w.host().name} runs it now\n${JSON.stringify([take, one, two])}`);
      duels++; if (w.host().name === 'Dia') bench++;
      w.come(host.name); await w.tick(4000);
    }
  }
  assert.ok(duels > 40 && bench > 15, `${duels} duels, ${bench} of them decided on the page of Dia`);
}));

test('a phone that sleeps holds up the others once, for less than a second, and plays on when it is awake', quiet(async () => {
  for (const people of [3, 4]) for (const nap of [4000, 40_000, 200_000]) {
    const w = await rush(people, { way: () => 45, seed: `sleep ${people} ${nap}` }), sleeper = w.page(NAMES[people - 1]), others = [...w.pages].filter((p) => p !== sleeper);
    /** One of the others takes a trio. How long does it lie there? */
    const take = async (p) => { assert.ok(await w.settled() < 10_000); const { n } = p.state.last, c = click(w, p, trios(lying(p))[0], w.time + 20); assert.ok(await decided(w, n) < 5000); return w.takes.find((t) => t.n === n + 1 && t.page === w.host().name).time - c.at; };
    for (const p of others) assert.ok(await take(p) <= 45 * 3 + 10, 'everybody is awake: one way and a round trip');
    w.freeze(sleeper);
    const first = await take(others[0]), rest = [];
    for (let k = 0; k < 5; k++) rest.push(await take(others[k % others.length]));
    assert.ok(first > 500 && first <= WAIT_MS + 45 + STEP, `the first one takes ${first} ms`);
    assert.ok(Math.max(...rest) <= 45 * 3 + 10, `the next ones ${rest}`);
    await w.tick(nap);
    await w.wake(sleeper);
    await w.till(() => sleeper.state.last.n === w.host().state.last.n && sleeper.race && !w.host().state.asked);
    await w.tick(1000); // its clock is measured again as well
    assert.deepEqual([sleeper.state.table, sleeper.state.score], [others[0].state.table, others[0].state.score]);
    assert.ok(await w.settled() < 10_000);
    const { n } = sleeper.state.last, [mine, near] = rivals(createRng(`wake ${people} ${nap}`), sleeper), from = w.time + 50;
    click(w, sleeper, mine, from); click(w, others[1], near(), from + 8); click(w, others[0], near(), from + 20);
    await decided(w, n);
    assert.equal(w.takes.find((t) => t.n === n + 1).seat, sleeper.session.seat, `after ${nap} ms of sleep they are as fast as anybody`);
  }
}));

test('a page says that somebody is gone only after a second, and only with three or four', () => {
  for (const people of [2, 3, 4]) {
    const players = Array.from({ length: people }, (_, seat) => ({ seat, connected: true })), said = [], due = new Map();
    const race = createRace({ seat: 0, players, now: () => 0, dispatch: (a) => said.push(a) }, { watch: () => 0, later: (fn, ms) => { due.set(fn, ms); return fn; }, cancel: (fn) => due.delete(fn) });
    race.update({ phase: 'play', ready: true, asked: null, open: null, until: null, table: [], last: { type: 'setup' } }, { initial: false, pending: 0 });
    players[1].connected = false;
    race.look(); race.look();
    assert.deepEqual([...due.values()], people > 2 ? [1000] : [], 'once');
    players[1].connected = true;
    race.look();
    assert.equal(due.size, 0, 'it was only a hiccup');
    players[1].connected = false;
    race.look();
    for (const fn of due.keys()) fn();
    assert.deepEqual(said, people > 2 ? [{ type: 'lost', who: 1 }] : []);
    race.stop();
    assert.equal(due.size, 0, 'nothing is left behind');
  }
});

test('whoever was offline for a while takes nobody else for gone', quiet(async () => {
  for (const people of [3, 4]) for (const gone of [9000, 14_000, 30_000]) for (const from of NAMES.slice(0, people)) {
    const w = await rush(people, { way: () => 60, seed: `offline ${people} ${gone} ${from}` }), lone = w.page(from), others = [...w.pages].filter((p) => p !== lone);
    w.online(lone, false);
    await w.tick(gone);
    reports.length = 0;
    w.online(lone, true);
    await w.till(() => lone.session.status.phase === 'connected' && lone.state.last.n === truth.last.n);
    await w.tick(300);
    assert.deepEqual([reports.filter(([by]) => by === lone.session.seat), truth.silent], [[], truth.silent.map(() => false)], `${from} of ${people} was offline for ${gone} ms`);
    assert.ok(await w.settled() < 10_000);
    const { n } = lone.state.last, [mine, near] = rivals(createRng(`back ${people} ${gone} ${from}`), others[0]), at = w.time + 50;
    click(w, others[0], mine, at); click(w, lone, near(), at + 12); click(w, others[1], near(), at + 25);
    await decided(w, n);
    assert.equal(w.takes.find((t) => t.n === n + 1).seat, others[0].session.seat);
  }
}));

test('three or four do not wait for a phone that sleeps when the game starts, and it can play along later', quiet(async () => {
  for (const people of [3, 4]) {
    const w = await rush(people, { seed: `late ${people}`, asleep: ['Ben'] }), start = w.time, here = [...w.pages].filter((p) => p.name !== 'Ben');
    assert.ok(here.every((p) => p.state.phase === 'ready' && p.state.table.every((c) => c === null)), 'the cards are not told before');
    await w.till(() => here.every((p) => p.state.phase === 'play'));
    assert.ok(w.time - start > LATE_MS - 700 && w.time - start < LATE_MS + 500, `after ${w.time - start} ms`);
    assert.ok(await w.settled() < 10_000);
    const cards = trios(lying(here[0]))[0], one = click(w, here[1], cards, w.time + 20);
    await w.till(() => w.takes.length);
    assert.ok(w.takes[0].time - one.at < 200, 'nobody waits for them, not even once');
    await w.wake(w.page('Ben'));
    assert.ok(await w.settled() < 15_000);
    const ben = w.page('Ben'), { n } = ben.state.last;
    click(w, ben, trios(lying(ben))[0], w.time + 20);
    await decided(w, n);
    assert.equal(ben.state.score[ben.session.seat], 1);
  }
  const w = await rush(2, { seed: 'late 2', asleep: ['Ben'] });
  await w.tick(20_000);
  assert.equal(w.page('Ana').state.phase, 'ready', 'two wait for each other');
  await w.wake(w.page('Ben'));
  assert.ok(await w.settled() < 10_000);
}));

/** Everybody looks for trios by themselves, some are wrong. Returns every click with the moment at which it was really made. */
async function wholeGame(w, rng, { sloppy = .12, between = () => {} } = {}) {
  const clicks = [];
  const look = (p) => { if (p.plan || p.state?.phase !== 'play') return; const from = Math.max(0, ...p.state.up.map((t) => t - p.session.now()), p.state.rest[p.session.seat] - p.session.now()); p.plan = w.at(p, w.time + from + 250 + rng.int(900), () => { p.plan = null; hit(p); look(p); }); };
  function hit(p) {
    const now = p.session.now(), cards = rng.shuffle(p.state.table.filter((c, i) => c !== null && p.state.up[i] <= now)), all = trios(cards), wrong = rng.next() < sloppy ? [cards[0], cards[1], cards.slice(2).find((c) => !isTrio([cards[0], cards[1], c]))] : null;
    if (p.race.held || p.state.phase !== 'play' || now < p.state.rest[p.session.seat] || !(wrong ?? all[0])) return;
    if (now < (p.tired ?? 0)) return; // the page pauses by itself, before anybody has answered
    if (wrong) p.tired = now + PAUSE_MS;
    clicks.push({ seat: p.session.seat, cards: wrong ?? all[0], time: w.time, good: !wrong });
    p.race.claim(wrong ?? all[0], now);
  }
  for (let k = 0; k < 4000 && !(w.host() && truth.phase === 'over'); k++) { for (const p of w.awake()) { p.plan = p.plan && (p.plan.at > w.time - 100 ? p.plan : null); look(p); } await w.tick(200); await between(k); }
  await w.tick(6000);
  const [a, ...rest] = w.awake(), taken = [...new Map(w.takes.map((t) => [t.n, t])).values()];
  assert.equal(a.state.phase, 'over');
  for (const p of rest) assert.deepEqual([p.state.score, p.state.table, p.state.winner, p.state.last], [a.state.score, a.state.table, a.state.winner, a.state.last], `${p.name} and ${a.name}`);
  assert.equal(findTrio(lying(a)), null);
  assert.equal(lying(a).length + 3 * a.state.score.reduce((x, y) => x + y), 81, 'no card is lost');
  return { clicks, taken, state: a.state };
}
/** Trios that somebody clicked and did not get, although nobody had clicked one of these cards before. */
const robbed = ({ clicks, taken }, margin) => {
  const when = (t) => clicks.filter((c) => c.seat === t.seat && c.good && c.cards.every((x) => t.cards.includes(x))).at(-1).time;
  const lost = clicks.filter((c) => c.good && !taken.some((t) => t.seat === c.seat && t.cards.every((x) => c.cards.includes(x))));
  return lost.filter((c) => !taken.some((t) => t.cards.some((x) => c.cards.includes(x)) && when(t) <= c.time + margin));
};

test('whole games by themselves: nobody is robbed of a trio, and all pages end with the same result', quiet(async () => {
  let photo = 0, trios = 0;
  for (const people of [2, 3, 4]) for (let game = 0; game < 3; game++) {
    const rng = createRng(`whole ${people} ${game}`), jitter = game === 2 ? 40 : 0, way = ways(rng, [5, 40, 90, 160]);
    const w = await rush(people, { way: (a, b) => way(a, b) + rng.next() * jitter, skew: (name) => ({ Ana: 0, Ben: 5000, Cem: -800, Dia: 60_000 })[name], seed: `whole ${people} ${game}` });
    const played = await wholeGame(w, rng);
    assert.deepEqual(robbed(played, jitter + 2), [], `${people} people, game ${game}`);
    photo += played.taken.filter((t) => t.lead !== null).length; trios += played.taken.length;
    const most = Math.max(...played.state.score), first = played.state.score.flatMap((n, seat) => (n === most ? [seat] : []));
    assert.equal(played.state.winner, first.length === 1 ? first[0] : null);
  }
  assert.ok(trios > 180 && photo > 40, `${trios} trios, ${photo} of them wanted by more than one`);
}));

test('whole games in which pages close, crash and come back, and phones sleep: they always end, with the same result for all', quiet(async () => {
  for (const people of [3, 4]) for (let game = 0; game < 2; game++) {
    const rng = createRng(`storm ${people} ${game}`), w = await rush(people, { way: ways(rng, [5, 40, 90, 160]), seed: `storm ${people} ${game}` });
    let out = null, back = 0;
    await wholeGame(w, rng, { between: async (k) => {
      if (out && k >= back) { if (out.how === 'nap') await w.wake(out.p); else w.come(out.p.name); out = null; back = k + 20; }
      else if (!out && k >= back && rng.next() < .08) { const p = rng.pick([...w.pages]); out = { p, how: rng.pick(['nap', 'crash', 'bye']) }; if (out.how === 'nap') w.freeze(p); else w.close(p, out.how === 'bye'); back = k + rng.pick([8, 30, 80]); }
    } }).catch((err) => { err.message = `${people} people, storm ${game}: ${err.message}`; throw err; });
  }
}));
