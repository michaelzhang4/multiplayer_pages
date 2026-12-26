// One person in a room, and bots on the seats that nobody takes. In virtual time, with the games `race` (everybody can move at any time), `cards` (in turns) and `pair` (for two).
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { bots as places, botLook, isBot } from '../../js/core/bots.js';
import { cleanSeats, kindOf } from '../../js/core/copy.js';
import { kind, storm } from './storm.mjs';
import { bots, discord, memoryStorage, world } from './world.mjs';

beforeEach(() => Object.assign(bots, { asked: [], after: 1000, race: null, cards: null, pair: null }));

/** Ana alone in a room, or with others who come after her. */
async function room(n = 1, options = {}) {
  const w = world(options);
  w.shelf = {};
  w.come = (name, extra = {}) => { w.shelf[name] ??= memoryStorage(); return w.open(name, { storage: w.shelf[name], wanted: name === 'Ana' ? 0 : 1, ...extra }); };
  w.all = [];
  for (const name of ['Ana', 'Ben', 'Cem', 'Dia'].slice(0, n)) { w.all.push(w.come(name)); await w.run(1500); }
  await w.run(3000);
  w.play = async (game, k = null) => { const { session } = w.all[0]; session.pick(game); if (k !== null) session.setBots(game, k); session.start(); await w.run(200); assert.ok(session.match, `${game} has begun`); };
  return w;
}
/** Bots move at any time, so a move may just be on its way to the other page. */
const agree = async (w) => { await w.until(() => !discord(w.pages), 300, 10); assert.equal(discord(w.pages), ''); };
const who = (p) => p.session.players.map((x) => (x.bot ? 'bot' : x.name));
const taken = (p) => p.state.cells.filter((c) => c !== null).length;
const claims = async (w, p, i) => { p.session.dispatch({ type: 'claim', i }); await w.run(300); };

test('one person can play with one to three bots, and alone where the game allows it', async () => {
  for (const [game, k, seats] of [['race', 0, 1], ['race', null, 1], ['race', 3, 4], ['cards', null, 2], ['cards', 2, 3], ['cards', 3, 4], ['cards', 0, 2], ['cards', 9, 4], ['pair', null, 2], ['pair', 3, 2]]) {
    const w = await room(), s = w.all[0].session;
    assert.equal(s.fits(game), 0);
    await w.play(game, k);
    assert.deepEqual(who(w.all[0]), ['Ana', 'bot', 'bot', 'bot'].slice(0, seats), `${game} with ${k}`);
    assert.deepEqual([s.seat, s.other, s.match.seats], [0, seats === 2 ? 1 : null, seats]);
  }
  const w = await room();
  for (const game of ['claim', 'secret', 'duo']) assert.equal(w.all[0].session.fits(game), -1, `${game} has no bots`);
});

test('a room that this page has only just made: she can start at once, also without any connection, and a friend who comes a moment later is in it', async () => {
  for (const offline of [false, true]) {
    const w = await room(0), ana = w.come('Ana', { alone: true });
    ana.online = !offline;
    await w.run(50);
    assert.deepEqual([ana.session.people[0]?.me, ana.session.fits('cards'), ana.session.fits('race')], [true, 0, 0], 'before she has touched anything');
    ana.session.pick('cards'); ana.session.start(); await w.run(200);
    assert.deepEqual([ana.session.isHost, who(ana)], [true, ['Ana', 'bot']]);
    ana.online = true;
    const ben = w.come('Ben'); await w.run(4000);
    await agree(w);
    assert.deepEqual([ben.session.match.id, ben.session.seat, ben.session.isHost], [ana.session.match.id, null, false]);
  }
  // It says nothing about who runs the room later. There a computer still comes before a phone.
  const hosts = [];
  for (const alone of [true, false]) {
    const w = await room(0), phone = w.come('Ana', { alone, phone: true }); await w.run(4000);
    const ben = w.come('Ben'), cem = w.come('Cem'); await w.run(4000);
    w.close(phone, false); await w.run(12_000);
    const back = w.come('Ana', { phone: true }); await w.run(4000);
    await agree(w);
    hosts.push([back, ben, cem].findIndex((p) => p.session.isHost));
  }
  assert.ok(hosts[0] > 0 && hosts[0] === hosts[1], String(hosts));
  // After a refresh the same, as long as nobody else has been there. Somebody who has may be running the room by now.
  for (const friend of [false, true]) {
    const w = await room(0), ana = w.come('Ana', { alone: true }); await w.run(500);
    if (friend) { const ben = w.come('Ben'); await w.run(3000); w.close(ben); await w.run(500); }
    w.close(ana); await w.run(800);
    const back = w.come('Ana', { alone: true }); await w.run(50);
    assert.equal(back.session.isHost, !friend);
  }
});

test('so many bots as fit, and with friends none unless somebody wants them', async () => {
  const w = await room(), [ana] = w.all, s = ana.session, can = (game) => Object.values(s.bots(game));
  assert.deepEqual([can('race'), can('cards'), can('pair'), can('claim')], [[0, 0, 3], [1, 1, 3], [1, 1, 1], [0, 0, 0]]);
  w.come('Ben'); await w.run(3000);
  assert.deepEqual([can('race'), can('cards'), can('pair'), can('claim')], [[0, 0, 2], [0, 0, 2], [0, 0, 0], [0, 0, 0]], 'two people came together, and no bot nobody asked for');
  s.setBots('cards', 2); await w.run();
  assert.deepEqual(can('cards'), [2, 0, 2]);
  const cem = w.come('Cem'); await w.run(3000);
  assert.deepEqual([can('cards'), Object.values(cem.session.bots('cards'))], [[1, 0, 1], [1, 0, 1]], 'whoever comes in takes the seat of a bot');
  assert.equal(s.fits('pair'), 1);
  w.close(cem); await w.run(20_000);
  assert.deepEqual(can('cards'), [2, 0, 2], 'and leaves it to one again');
  s.setOptions('cards', { twists: true }); await w.run();
  assert.deepEqual(can('cards'), [2, 0, 2], 'the options of the game say nothing about that');
});

test('a whole match: the bots play in their turn, at the pace of people, and it ends', async () => {
  const w = await room(), [ana] = w.all;
  await w.play('cards', 3);
  const moves = [];
  ana.onUpdate = (s) => moves.push([w.time, s.last.seat]);
  for (let k = 0; k < 40 && !ana.session.match.over; k++) { if (ana.state.turn === 0) ana.session.dispatch({ type: 'play', i: 0 }); await w.run(250); }
  assert.ok(ana.session.match.over);
  assert.deepEqual(moves.map(([, seat]) => seat), [0, 1, 2, 3, 0, 1]);
  for (let k = 1; k < moves.length; k++) if (moves[k][1] !== 0) { const ms = moves[k][0] - moves[k - 1][0]; assert.ok(ms >= 1000 && ms <= 1510, `${ms} ms`); }
  const { length } = bots.asked;
  await w.run(60_000);
  assert.equal(bots.asked.length, length, 'it is over: nobody is asked any more');
});

test('each bot is asked once after every change, by the page that runs the room, and sees what its seat sees', async () => {
  const w = await room(2), [ana] = w.all;
  await w.play('cards', 2);
  await w.run(5000); // the first turn is Ana's
  assert.deepEqual(bots.asked.map((x) => x.seat), [2, 3]);
  for (const { seat, state } of bots.asked) assert.ok(state.hands[seat].every((c) => c === null) && state.hands[0].every(Boolean) && typeof state.deck === 'number');
  bots.asked = [];
  ana.session.dispatch({ type: 'play', i: 0 });
  await w.run(500);
  assert.deepEqual(bots.asked.map((x) => x.seat), [2, 3]);
  assert.ok(bots.asked.every((x) => x.now - x.since >= 60 && x.now - x.since < 200));
  await agree(w);
});

test('what is not possible is said once, and there is no loop', async (t) => {
  const said = t.mock.method(console, 'error', () => {}), w = await room();
  bots.cards = (s, seat) => (s.turn === seat ? { action: { type: 'play', i: 99 }, after: 0 } : null);
  await w.play('cards', 1);
  w.all[0].session.dispatch({ type: 'play', i: 0 });
  await w.run(60_000);
  assert.equal(said.mock.callCount(), 1);
  assert.equal(bots.asked.length, 2, 'once in the beginning, and once after her move');
  bots.cards = () => { throw new Error('a bug'); };
  w.all[0].session.rematch(); await w.run(10_000);
  assert.equal(said.mock.callCount(), 2, 'it does not know what to do, and nothing else happens');
  for (const after of [NaN, -5, 'soon', null, 700.4]) {
    bots.cards = (s, seat) => (s.turn === seat ? { action: { type: 'play', i: 0 }, after } : null);
    w.all[0].session.rematch(); await w.run(10_000);
    assert.ok(w.all[0].state.played.length <= 1 && w.all[0].state.turn === 0, `a pause of ${after}`);
    const n = w.all[0].state.played.length, t = w.time;
    w.all[0].session.dispatch({ type: 'play', i: 0 });
    await w.until(() => w.all[0].state.played.length === n + 2, 5000);
    assert.ok(w.time - t >= (after > 0 ? 700 : 0) && w.time - t <= (after > 0 ? 900 : 200), `a pause of ${after}: ${w.time - t} ms`);
  }
  assert.equal(said.mock.callCount(), 2);
});

test('options and bots chosen in one go, while something else is going on: both count, and so does Start', async () => {
  const w = await room(), [ana] = w.all;
  let once = 0;
  ana.session.on('lobby', () => { if (!once++) { ana.session.pick('cards'); ana.session.setOptions('cards', { deep: true }); ana.session.setBots('cards', 2); ana.session.start(); } });
  ana.session.pick('race'); await w.run(1000);
  assert.deepEqual([once > 0, ana.session.lobby.options.cards, ana.session.players?.length], [true, { deep: true, seats: 3 }, 3]);
});

test('nobody is looking: the bots stand still, and when she is back they take their time from then on', async () => {
  const w = await room(), [ana] = w.all;
  await w.play('race', 3);
  await w.run(3000);
  const before = taken(ana);
  assert.ok(before >= 1);
  ana.look(false);
  await w.run(600_000);
  assert.equal(taken(ana), before);
  ana.look(true);
  await w.run(900);
  assert.equal(taken(ana), before, 'not at once');
  await w.run(700);
  assert.equal(taken(ana), before + 1);
  // The same when the whole device was asleep and said nothing about it.
  w.freeze(ana); await w.run(600_000); await w.wake(ana);
  const then = taken(ana);
  await w.run(900);
  assert.equal(taken(ana), then);
  await w.run(5000);
  assert.ok(taken(ana) > then);
});

test('a friend is looking while the page that runs the room is in the background: the bots go on. When both look away, they wait', async () => {
  const w = await room(2), [ana, ben] = w.all, host = w.all.find((p) => p.session.isHost);
  await w.play('race', 2);
  host.look(false);
  await w.run(4000);
  const then = taken(ana);
  assert.ok(then >= 2);
  w.all.find((p) => p !== host).look(false);
  await w.run(200);
  const last = taken(ana);
  await w.run(60_000);
  assert.equal(taken(ana), last);
  ben.look(true); await w.run(3000);
  assert.ok(taken(ana) > last);
  await agree(w);
});

test('a browser gives the timers of a hidden tab only one chance a minute: the bots do not make the others wait for that', async () => {
  let slow = false;
  const w = await room(0), ana = w.come('Ana', { later: (fn, ms) => w.plan(slow ? Math.max(ms, 60_000) : ms, () => { if (ana.open) fn(); }) });
  await w.run(4000);
  const ben = w.come('Ben'); await w.run(3000);
  w.all = [ana, ben];
  assert.ok(ana.session.isHost);
  await w.play('race', 2);
  ana.look(false); slow = true;
  await w.run(10_000);
  const then = taken(ben);
  await w.run(60_000);
  assert.ok(taken(ben) >= then + 6, `${taken(ben) - then} moves in a minute`);
});

test('another page takes over in the middle of a thought: it comes to the same move, and the move counts once', async () => {
  for (const vanish of [true, false]) {
    const w = await room(2), host = w.all.find((p) => p.session.isHost), other = w.all.find((p) => p !== host);
    Object.assign(bots, { after: 3000, asked: [] });
    await w.play('race', 2);
    await w.run(500);
    const thoughts = () => bots.asked.slice(0, 2).map(({ seat, state, plan }) => [seat, JSON.stringify(state), JSON.stringify(plan)]), before = thoughts();
    assert.deepEqual([before.length, taken(other)], [2, 0]);
    bots.asked = [];
    w.close(host, !vanish);
    await w.until(() => taken(other) > 0, 60_000);
    assert.ok(other.session.isHost);
    assert.deepEqual(thoughts(), before, 'the same position, so the same row of numbers, and the same answer');
    assert.equal(taken(other), 1);
  }
});

test('two who lose each other: both pages run the room for a while, and the bots move on both. Then there is one game again, with all that both have seen, and nobody rushes', async () => {
  for (const [game, k] of [['race', 2], ['cards', 2]]) for (const ms of [4000, 30_000, 240_000]) {
    const w = await room(2), [ana, ben] = w.all, seen = (p) => (game === 'race' ? p.state.cells.flatMap((c, i) => (c === null ? [] : [`${i}: ${c}`])) : p.state.played.map((c, i) => `${i}: ${c}`));
    await w.play(game, k);
    const pauses = [];
    // On every page that runs the room: how long after the last change it has shown does a bot move?
    for (const p of w.all) { let { n } = p.state.last, last = w.time; p.session.on('state', (s) => { if (s.last.n === n) return; if (p.session.isHost && s.last.n === n + 1 && s.last.seat > 1) pauses.push(w.time - last); n = s.last.n; last = w.time; }); }
    if (game === 'race') { await claims(w, ana, 0); await claims(w, ben, 1); } else for (const p of w.all) { p.session.dispatch({ type: 'play', i: 0 }); await w.run(300); }
    const before = seen(ana), { id } = ana.session.match, what = `${game}, apart for ${ms} ms`;
    assert.deepEqual(seen(ben), before, what);
    w.cut(ana, ben, true);
    await w.run(ms);
    if (ms > 20_000) assert.deepEqual([ana, ben].map((p) => [p.session.isHost, seen(p).length > before.length]), [[true, true], [true, true]], `${what}: both go on`);
    w.cut(ana, ben, false);
    const took = await w.until(() => !discord(w.pages), 30_000, 50);
    assert.ok(took < 30_000, `${what}: ${discord(w.pages)}`);
    const now = seen(ana);
    assert.deepEqual([ana.session.match.id, ana.session.players.map((p) => p.bot)], [id, [false, false, true, true]], what);
    assert.ok(before.every((x) => now.includes(x)), `${what}: ${before} / ${now}`);
    await w.run(6000);
    await agree(w);
    assert.ok(pauses.length && pauses.every((x) => x >= 1000), `${what}: ${pauses}`);
  }
});

test('the copy of another page has as many changes as mine, but not the same ones: the bots forget what they had in mind for a position that is gone', async () => {
  const w = await room(2), [ana, ben] = w.all;
  bots.after = 60_000;
  await w.play('race', 2);
  w.cut(ana, ben, true);
  await w.run(30_000);
  await claims(w, ana, 3); await claims(w, ana, 4);
  ben.session.goOn(0); await w.run(300); // so what she has done over there is void. And when she is back, that is a second change
  const before = bots.asked.length;
  w.cut(ana, ben, false);
  await w.run(5000);
  await agree(w);
  assert.deepEqual([ana.session.isHost, taken(ana), ana.state.last.n], [true, 0, 2]);
  assert.deepEqual(bots.asked.slice(before).map((e) => [e.seat, e.state]), [2, 3].map((seat) => [seat, ana.state]));
});

test('her old tab wakes up after the newer one has crashed, and follows a friend who is here for the first time: their empty room does not replace what her browser has stored', async () => {
  const w = await room(), [old] = w.all, ana = w.come('Ana');
  await w.run(4000);
  ana.session.pick('race'); ana.session.setBots('race', 2); ana.session.start(); await w.run(5000);
  assert.deepEqual([old.session.status.phase, old.session.match], ['moved', null]);
  const { id } = ana.session.match, n = taken(ana);
  w.freeze(old); w.close(ana, false);
  const ben = w.come('Ben'); await w.run(15_000);
  await w.wake(old); await w.run(20_000);
  await agree(w);
  assert.deepEqual([old, ben].map((p) => [p.session.match?.id, p.session.seat]), [[id, 0], [id, null]]);
  assert.ok(n > 1 && taken(old) >= n);
});

test('she plays alone and puts the phone away, and one or two friends sit in the lobby. They remember a later evening than she does, but her match goes on when she is back, unless they play', async () => {
  for (const her of ['Ana', 'Zoe']) for (const knows of [true, false]) for (const [names, busy] of [[['Ben'], false], [['Ben', 'Cem'], false], [['Ben', 'Cem'], true]]) {
    const w = await room(0), then = w.come(her); await w.run(1500);
    const friend = w.come('Ben'), what = `${her}, ${knows ? 'knows' : 'does not know'} how the last evening went on, and ${names} ${busy ? 'play' : 'wait'}`; await w.run(3000);
    then.session.pick('claim'); then.session.start(); await w.run(500);
    const early = memoryStorage(); for (const [k, v] of Object.entries(w.shelf[her])) early.setItem(k, v);
    await claims(w, friend, 2); friend.session.dispatch({ type: 'finish' }); await w.run(1000);
    w.close(then); w.close(friend); await w.run(20 * 3_600_000);
    if (!knows) w.shelf[her] = early;
    const ana = w.come(her, { phone: true }); await w.run(5000);
    if (ana.session.match) { ana.session.toLobby(); await w.run(300); }
    ana.session.pick('cards'); ana.session.setBots('cards', 3); ana.session.start(); await w.run(300);
    ana.session.dispatch({ type: 'play', i: 0 }); await w.run(300);
    const { id } = ana.session.match;
    ana.look(false); w.freeze(ana); await w.run(10_000);
    const friends = names.map((name) => w.come(name)); await w.run(20_000);
    assert.equal(friends.at(-1).session.match?.over, true, 'they see how the last evening ended');
    friends.at(-1).session.toLobby(); await w.run(1000); friends[0].session.pick('race'); await w.run(1000);
    if (busy) { friends[0].session.start(); await w.run(1000); await claims(w, friends[1], 3); }
    await w.wake(ana); ana.look(true); await w.run(8000);
    await agree(w);
    assert.deepEqual([ana, ...friends].map((p) => [p.session.match?.id === id, p.session.seat]), busy ? [[false, null], [false, 0], [false, 1]] : [[true, 0], ...names.map(() => [true, null])], what);
  }
});

test('the line between two people is broken for a while, and one of them plays a card there: the bots on the other side do not undo it, although they move later', async () => {
  for (const ms of [12_000, 13_000, 14_000, 15_000, 20_000, 40_000]) {
    const w = await room(2), [ana, ben] = w.all;
    await w.play('cards', 2);
    for (const p of w.all) { p.session.dispatch({ type: 'play', i: 0 }); await w.run(300); }
    w.cut(ana, ben, true);
    const wait = await w.until(() => ana.state.turn === 0, 5000);
    ana.session.dispatch({ type: 'play', i: 0 }); await w.run(ms - wait);
    const cards = ana.state.played;
    assert.deepEqual([cards.length, ben.state.played.length < 5, ben.session.isHost], [5, true, true]);
    w.cut(ana, ben, false); await w.run(3000);
    await agree(w);
    assert.deepEqual(ben.state.played.slice(0, 5), cards, `broken for ${ms} ms`);
  }
});

test('she closes the tab in the middle, and is back the next day, in the same browser: it goes on', async () => {
  for (const [game, k] of [['cards', 2], ['pair', null], ['race', 0], ['race', 3]]) {
    const w = await room();
    let [ana] = w.all;
    await w.play(game, k);
    if (game === 'race') await claims(w, ana, 3); else { ana.session.dispatch({ type: 'play', i: 0 }); await w.run(300); }
    const { id } = ana.session.match, before = JSON.stringify(ana.state), seats = who(ana);
    w.close(ana); await w.run(20 * 3600 * 1000);
    ana = w.come('Ana'); await w.run(3200);
    assert.deepEqual([ana.session.match?.id, JSON.stringify(ana.state), who(ana)], [id, before, seats], game);
    await w.run(5000);
    if (k !== 0) assert.notEqual(JSON.stringify(ana.state), before, 'and the bots, too');
  }
});

test('a friend comes in: a seat on the bench, and in the next match that of a bot', async () => {
  const w = await room(), [ana] = w.all;
  await w.play('cards', 3);
  const ben = w.come('Ben'); await w.run(3000);
  assert.deepEqual([ben.session.seat, who(ben)], [null, ['Ana', 'bot', 'bot', 'bot']]);
  assert.deepEqual(ben.session.players.map(({ name, color, flag }) => [name, color, flag]), ana.session.players.map(({ name, color, flag }) => [name, color, flag]), 'all pages show the same bots');
  while (!ana.session.match.over) { if (ana.state.turn === 0) ana.session.dispatch({ type: 'play', i: 0 }); await w.run(500); }
  assert.equal(ana.session.rematch(), 'now'); await w.run();
  assert.deepEqual([who(ana), ben.session.seat], [['Ana', 'Ben', 'bot', 'bot'], 1]);
  await agree(w);
});

test('or he takes the seat of a bot at once', async () => {
  for (const game of ['pair', 'cards']) {
    const w = await room(), [ana] = w.all;
    await w.play(game, 2);
    const ben = w.come('Ben'); await w.run(3000);
    ben.session.sit(1); await w.run();
    assert.deepEqual([who(ana), ben.session.seat], [game === 'pair' ? ['Ana', 'Ben'] : ['Ana', 'Ben', 'bot'], 1]);
    ana.session.dispatch({ type: 'play', i: 0 }); await w.run(5000);
    assert.equal(ana.state.turn, 1, 'nobody plays for him');
    ben.session.dispatch({ type: 'play', i: 0 }); await w.run();
    assert.equal(ana.state.played.length, 2);
    ben.session.sit(2); await w.run(300);
    assert.equal(ben.session.seat, 1, 'nobody sits on two seats');
    await agree(w);
  }
});

test('played with Ben yesterday, alone with bots on another device today, and Ben comes in: he is on the bench, and her match goes on', async () => {
  for (const over of [true, false]) {
    const w = await room(2), [old, ben] = w.all, phone = memoryStorage();
    // Her phone knows the room from before.
    for (const [k, v] of Object.entries(w.shelf.Ana)) phone.setItem(k, v);
    await w.play('claim');
    await claims(w, old, 1); await claims(w, ben, 2);
    if (over) { ben.session.dispatch({ type: 'finish' }); await w.run(); }
    w.close(old); w.close(ben); await w.run(20 * 3600 * 1000);
    const ana = w.open('Ana', { storage: phone, wanted: 0 });
    w.all = [ana];
    await w.run(4000);
    await w.play('cards', 3);
    ana.session.dispatch({ type: 'play', i: 0 }); await w.run(2500);
    const { id } = ana.session.match, back = w.come('Ben');
    await w.run(5000);
    await agree(w);
    if (over) assert.deepEqual([ana.session.match.id, ana.session.seat, back.session.match.id, back.session.seat], [id, 0, id, null], 'what was over yesterday does not end what she plays now');
    else assert.deepEqual([ana.session.match.game, ana.session.seat, back.session.seat, ana.state.cells.slice(1, 3)], ['claim', old.session.seat ?? 0, 1, [0, 1]], 'but the match that waits for both of them does');
  }
});

test('Start and "Play again" are meant for Ben, who is only refreshing: no bot takes his seat', async () => {
  for (const again of [false, true]) {
    const w = await room(2), [ana] = w.all;
    let ben = w.all[1];
    if (again) { await w.play('pair'); for (let k = 0; k < 6; k++) { for (const p of w.all) p.session.dispatch({ type: 'play', i: 0 }); await w.run(300); } assert.ok(ana.session.match.over); }
    else { ana.session.pick('pair'); await w.run(); }
    w.close(ben, false); // his page is gone, and hers does not know it yet
    if (again) ana.session.rematch(); else ana.session.start();
    await w.run(3000);
    ben = w.come('Ben'); await w.run(4000);
    assert.deepEqual([who(ana), ben.session.seat], [['Ana', 'Ben'], 1]);
    await agree(w);
  }
  // The same when his page ran the room, and hers has to do it before he is back.
  for (const again of [false, true]) {
    const w = await room(0);
    let ben = w.come('Ben'); await w.run(4000);
    const ana = w.come('Ana'); await w.run(3000);
    w.all = [ana, ben];
    assert.ok(ben.session.isHost);
    if (again) { await w.play('pair'); for (let k = 0; k < 6; k++) { for (const p of w.all) p.session.dispatch({ type: 'play', i: 0 }); await w.run(300); } assert.ok(ana.session.match.over); }
    else { ana.session.pick('pair'); await w.run(); }
    w.close(ben, false);
    if (again) ana.session.rematch(); else ana.session.start();
    await w.until(() => ana.session.isHost, 30_000); await w.run(1500);
    ben = w.come('Ben'); await w.run(4000);
    assert.deepEqual([ana.session.match?.over, who(ana).toSorted(), ben.session.seat === null], [false, ['Ana', 'Ben'], false]);
    await agree(w);
  }
  // But if she sees that he has gone, she can start against a bot.
  const w = await room(2), [ana, ben] = w.all;
  ana.session.pick('pair'); w.close(ben); await w.run(500);
  assert.deepEqual(ana.session.bots('pair'), { n: 1, least: 1, most: 1 });
  ana.session.start(); await w.run(200);
  assert.deepEqual(who(ana), ['Ana', 'bot']);
});

test('somebody leaves on purpose: the match goes on as long as one person and two seats are left', async () => {
  const w = await room(2), [ana, ben] = w.all;
  await w.play('race', 1);
  ben.session.leave(); await w.run(3000);
  assert.deepEqual([ana.session.match?.over, ana.session.players.map((p) => p.passed)], [false, [false, true, false]]);
  const then = taken(ana);
  await w.run(4000);
  assert.ok(taken(ana) > then, 'the bot plays on with her');
  ana.session.leave(); await w.run(3000);
  const back = w.come('Ana'); await w.run(4000);
  assert.equal(back.session.match, null, 'nobody is left: it is over for good');
});

test('she ends it, or wants to start again: nobody has to agree', async () => {
  const w = await room(), [ana] = w.all;
  await w.play('cards', 2);
  const { id } = ana.session.match;
  assert.equal(ana.session.rematch(), 'now'); await w.run(300);
  assert.ok(ana.session.match.id !== id && who(ana).length === 3);
  ana.session.toLobby(); await w.run(300);
  assert.equal(ana.session.match, null);
  w.close(ana); const again = w.come('Ana'); await w.run(4000);
  assert.equal(again.session.match, null);
});

test('two tabs of one person without any connection: the one she looks at goes on from where the other one was', async () => {
  const w = await room(), [one] = w.all;
  await w.play('race', 2); await claims(w, one, 0);
  w.freeze(one); one.online = false;
  const two = w.come('Ana'); await w.run(4000);
  await claims(w, two, 5); await w.run(4000);
  const done = two.state.cells.map((c) => c ?? '.').join('');
  w.close(two); await w.run(60_000);
  await w.wake(one); one.look(true); await w.run(50);
  assert.equal(one.state.cells.map((c) => c ?? '.').join(''), done);
  await w.run(4000);
  assert.ok(taken(one) > done.replaceAll('.', '').length);
});

test('nobody can move for a bot, or make up seats', async () => {
  const w = await room(2), [ana, ben] = w.all, host = w.all.find((p) => p.session.isHost), eve = w.all.find((p) => p !== host);
  bots.after = 60_000;
  await w.play('cards', 2);
  const m = host.session.match.id, send = (msg) => eve.transport.send(msg, { to: host.id });
  host.session.dispatch({ type: 'play', i: 0 }); await w.run();
  if (host.state.turn < 2) { eve.session.dispatch({ type: 'play', i: 0 }); await w.run(); }
  assert.ok(host.state.turn >= 2);
  for (const extra of [{}, { s: 2 }, { seat: 2 }]) send({ t: 'act', m, n: 50, v: 9, b: 0, a: { type: 'play', i: 0 }, ...extra });
  send({ t: 'want', k: 'without', w: 90, m, seat: 2 });
  await w.run(2000);
  assert.deepEqual([host.state.played.length, host.session.players.some((p) => p.passed)], [2, false]);
  assert.equal(ana.session.canGoOn(2) || ben.session.canGoOn(2), false);
  for (const bad of [[], [4, 5], [0, 7], [0, 0], [4], [0, 4, 4], [0, 1, 2, 3, 4], [0, -1], [0, '4'], [0, 4.5], 'x', null]) assert.equal(cleanSeats(bad), null, JSON.stringify(bad));
  for (const good of [[0], [3, 4], [1, 4, 5, 6], [0, 1], [2, 6]]) assert.deepEqual(cleanSeats(good), good);
});

test('junk about seats and bots from another page: what is possible counts, and the room lives on', async () => {
  const w = await room(2), host = w.all.find((p) => p.session.isHost), eve = w.all.find((p) => p !== host), junk = [1e9, -5, '3', 2.5, {}, [4], null, true, '__proto__', 1e308];
  let n = 100;
  const want = (k, x) => eve.transport.send({ t: 'want', k, w: ++n, game: 'cards', ...x }, { to: host.id }), all = () => host.session.players.length;
  for (const v of junk) {
    want('options', { options: { seats: v } }); await w.run(300);
    assert.equal(host.session.bots('cards').n, v === 1e9 ? 2 : 0, `seats ${JSON.stringify(v)}`);
    eve.transport.send({ t: 'ping', c: 1, at: v, z: v }, { to: host.id }); await w.run(100);
  }
  for (const v of junk) for (const seats of [3, v]) {
    want('start', { options: { seats }, bots: v }); await w.run(16_000);
    const m = host.session.match, what = `bots ${JSON.stringify(v)}, seats ${JSON.stringify(seats)}`;
    if (v === 1e9) assert.equal(all(), seats === 3 ? 3 : 4, what); else if (m) assert.equal(all(), 2, what);
    assert.equal(host.session.lobby.starting, false, what);
    if (m) { host.session.toLobby(); await w.run(500); }
  }
  await w.play('cards', 1);
  assert.deepEqual(w.all.map((p) => p.session.players.length), [3, 3]);
  await agree(w);
});

test('names and colours of the bots: always the same three, unless somebody in the room has them', () => {
  const palette = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], look = (people) => places(3).map((p) => botLook(p, people, palette)), ana = { name: 'Ana', color: 'a' };
  const [x, y, z] = look([ana, null, null, null]);
  assert.equal(new Set([x, y, z].flatMap((b) => [b.name, b.color])).size, 6);
  assert.ok([x, y, z].every((b) => b.flag === 'bot' && b.color !== 'a'));
  const one = look([ana, { name: y.name.toUpperCase(), color: z.color }, null, null]);
  assert.deepEqual([one[0], one[1].color, one[2].name], [x, y.color, z.name], 'only what is taken changes');
  assert.ok(one[1].name !== y.name && one[2].color !== z.color);
  const names = ['Pixel', 'gizmo', 'BEEP', 'Cog'], full = look(names.map((name, i) => ({ name, color: palette[7 - i] })));
  assert.equal(new Set([...full.map((b) => b.name.toLowerCase()), ...names.map((n) => n.toLowerCase())]).size, 7);
  assert.equal(new Set([...full.map((b) => b.color), ...palette.slice(4)]).size, 7);
  assert.deepEqual([isBot(3), isBot(4), isBot(6), isBot(7), isBot(undefined), isBot('4')], [false, true, true, false, false, false]);
  assert.deepEqual([kindOf({ over: false, seats: [0, 4] }, 1), kindOf({ over: false, seats: [0, 1, 4] }, 1), kindOf({ over: true, seats: [0] }, 1)], [2, 1, 0]);
});

test('random lives of rooms with bots: they never rush or stop, everybody agrees in the end, and what has not ended is still there', async (t) => {
  t.mock.method(console, 'error', () => {}); // in some of them a game does not load at first
  const first = Array.from({ length: 50 }, (_, i) => i + 1);
  for (const [what, ...seeds] of [['bots', 1830, ...first], ['botspeace', 131, 329, 766, 2530, ...first], ['botsslow', 905, ...first], ['botssleep', 309, ...first]]) {
    for (const seed of seeds) assert.equal(await storm(seed, kind(what)), '', `node tests/unit/storm.mjs ${seed} ${seed} ${what}`);
  }
});
