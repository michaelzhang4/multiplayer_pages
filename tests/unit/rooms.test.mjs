// A room belongs to everybody who has its link: who comes, goes, comes back, takes over, and gets which seat. For two to four people, in virtual time.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beats, cleanCopy, createShelf, kindOf, purgeCopies } from '../../js/core/copy.js';
import { cleanPeople, dress } from '../../js/core/people.js';
import { DEFS, discord, memoryStorage, noStorage, world } from './world.mjs';
import { click, leave, storm } from './storm.mjs';

const NAMES = ['Ana', 'Ben', 'Cem', 'Dia'];
/** A room with the first `n` people, each in a browser of their own. The one who made the link comes first. */
async function room(n = 2, options = {}) {
  const w = world(options);
  w.shelf = {};
  w.come = (name, extra = {}) => { w.shelf[name] ??= memoryStorage(); return w.open(name, { storage: w.shelf[name], wanted: name === 'Ana' ? 0 : 1, ...extra }); };
  w.all = [];
  for (const name of NAMES.slice(0, n)) { w.all.push(w.come(name)); await w.run(1500); }
  await w.run(3000);
  w.play = async (game = 'claim') => { const p = [...w.pages].find((x) => x.session.isHost); p.session.pick(game); p.session.start(); await w.run(500); };
  return w;
}
const agree = (w, but = '') => assert.equal(discord(w.pages), but);
const phases = (...pages) => pages.map((p) => p.session.status.phase);
const seats = (...pages) => pages.map((p) => p.session.seat);
const cells = (p) => p.state.cells.map((c) => c ?? '.').join('').slice(0, 8);
const claims = async (w, p, i) => { p.session.dispatch({ type: 'claim', i }); await w.run(400); };
const names = (p) => p.session.people.map((x) => x?.name ?? '-');
const roles = (w) => { const host = w.all.find((p) => p.session.isHost); return [host, ...w.all.filter((p) => p !== host)]; };

// ---------------------------------------------------------------- finding each other

test('whoever opens the link first, second, third or fourth: they are together at once', async () => {
  for (const order of [['Ana', 'Ben'], ['Ben', 'Ana'], ['Ben', 'Cem', 'Ana'], ['Cem', 'Dia', 'Ben', 'Ana']]) {
    for (const gap of [0, 700, 5000, 60_000]) {
      const w = await room(0);
      for (const name of order) { w.come(name); await w.run(gap); }
      const took = await w.until(() => !discord(w.pages) && [...w.pages].every((p) => p.session.partnerOnline));
      assert.ok(took <= 3000, `${order} with ${gap} ms between them took ${took} ms`);
      if (order.includes('Ana')) assert.equal([...w.pages].find((p) => p.name === 'Ana').session.place, gap ? [...w.pages].find((p) => p.name === 'Ana').session.place : 0);
    }
  }
});

test('the one who made the link sits on the first seat, also if somebody else is faster', async () => {
  const w = await room(0);
  w.come('Ben'); await w.run(10_000); w.come('Ana'); await w.run(3000);
  agree(w);
  assert.deepEqual([...w.pages].map((p) => p.session.place), [1, 0]);
});

test('alone: the room is there after a few seconds, and nobody is in it but me', async () => {
  const w = await room(0), p = w.come('Ana');
  await w.run(1000);
  assert.ok(!p.session.isHost);
  await w.run(3000);
  assert.ok(p.session.isHost);
  assert.deepEqual([p.session.partnerOnline, p.session.place, names(p)], [false, 0, ['Ana', '-', '-', '-']]);
  p.session.pick('secret');
  p.session.start();
  await w.run();
  assert.equal(p.session.match, null, 'nobody can start alone');
  w.come('Ben'); await w.run(3000);
  agree(w);
  assert.equal(p.session.lobby.game, 'secret', 'the choice is still there');
});

test('a number out of nowhere does not leave two pages running the room', async () => {
  for (const term of [1e9 - 1, 1e9, 5e8, 2 ** 53 - 1, 1e6]) {
    const w = await room(2), eve = w.open('Eve');
    await w.run(3000);
    for (const p of w.all) eve.transport.send({ t: 'host', term, id: eve.id }, { to: p.id });
    await w.run(5000); w.close(eve); await w.run(60_000);
    agree(w);
    for (const name of ['Ben', 'Ana']) { w.close([...w.pages].find((p) => p.name === name)); await w.run(3000); w.come(name); await w.run(20_000); agree(w); }
  }
});

test('a computer runs the room rather than a phone', async () => {
  const w = await room(0);
  const phone = w.come('Ana', { phone: true });
  await w.run(1000);
  const desk = w.come('Ben');
  await w.run(3000);
  assert.deepEqual([phone.session.isHost, desk.session.isHost], [false, true]);
  agree(w);
});

// ---------------------------------------------------------------- coming back

/** Two play, both have their marks on the board, then `story` happens. Whoever is there in the end has to agree on the same match. */
async function comeback(story, game = 'claim') {
  const w = await room(2);
  await w.play(game);
  const [ana, ben] = w.all, { id } = ana.session.match;
  if (game === 'claim') { await claims(w, ana, 0); await claims(w, ben, 1); }
  const back = await story(w, ana, ben);
  const took = await w.until(() => !discord(w.pages) && back.every((p) => p.session.match?.id === id));
  assert.ok(took < 10_000, `took ${took} ms: ${discord(w.pages)} ${phases(...back)}`);
  await w.run(5000);
  agree(w);
  if (game === 'claim') assert.equal(cells(back[0]), '01......');
  assert.deepEqual([...seats(...back)].sort(), [0, 1]);
  return { w, back };
}

test('both close, and both come back, in either order, at once or an hour later', async () => {
  for (const order of [['Ana', 'Ben'], ['Ben', 'Ana']]) {
    for (const pause of [500, 20_000, 3_600_000]) {
      for (const gap of [200, 8000, 120_000]) {
        await comeback(async (w, ana, ben) => {
          w.close(ana); await w.run(100); w.close(ben); await w.run(pause);
          const first = w.come(order[0]); await w.run(gap);
          const second = w.come(order[1]);
          return order[0] === 'Ana' ? [first, second] : [second, first];
        });
      }
    }
  }
});

test('he comes back in another browser, on another device, or with storage blocked: it is his seat', async () => {
  for (const other of [{ storage: memoryStorage(), pid: 'ben-elsewhere' }, { storage: noStorage, pid: 'x' }, { storage: null, pid: 'y', profile: { name: '', color: null, flag: null } }]) {
    const { back } = await comeback(async (w, ana, ben) => { w.close(ben); await w.run(9000); return [ana, w.open('Ben', { wanted: 1, ...other })]; });
    assert.deepEqual(seats(...back), [0, 1]);
    assert.equal(back[0].session.people[1].name, 'Ben', 'and he has his name, if he did not say another one');
  }
});

test('I come back in another browser while he waits', async () => {
  const { back } = await comeback(async (w, ana, ben) => { w.close(ana); await w.run(30_000); return [w.open('Ana', { wanted: 0, pid: 'ana-elsewhere' }), ben]; });
  assert.deepEqual(seats(...back), [0, 1]);
});

test('both had closed, and one of us comes back in another browser', async () => {
  for (const who of ['Ana', 'Ben']) {
    await comeback(async (w, ana, ben) => {
      w.close(ana); w.close(ben); await w.run(60_000);
      const list = ['Ana', 'Ben'].map((name) => (name === who ? w.open(name, { wanted: name === 'Ana' ? 0 : 1, pid: `${name}-elsewhere` }) : w.come(name)));
      return list;
    });
  }
});

test('my old tab is asleep, and I click the link again', async () => {
  const { w, back } = await comeback(async (w, ana, ben) => { w.freeze(ana); await w.run(120_000); return [w.come('Ana'), ben]; });
  const old = w.all[0];
  await w.wake(old);
  await w.run(5000);
  agree(w);
  assert.deepEqual([old.session.status.phase, old.session.place], ['moved', null]);
  await claims(w, old, 5);
  assert.equal(cells(back[0]), '01......', 'clicks in the old tab do nothing');
  w.close(back[0]);
  await w.run(9000);
  assert.equal(old.session.status.phase, 'moved', 'perhaps the new one is only being refreshed');
  await w.run(9000);
  assert.deepEqual([old.session.status.phase, old.session.seat, cells(old)], ['connected', 0, '01......'], 'and when the new tab is closed, the old one goes on');
});

test('both old tabs are asleep, and both click the link again in other browsers: whoever wakes brings the match back', async () => {
  const w = await room(2);
  await w.play();
  const [ana, ben] = w.all, { id } = ana.session.match;
  await claims(w, ana, 0);
  w.freeze(ana); w.freeze(ben); await w.run(300_000);
  const a = w.open('Ana', { wanted: 0, pid: 'a2' }), b = w.open('Ben', { wanted: 1, pid: 'b2' });
  await w.run(5000);
  assert.deepEqual([phases(a, b), a.session.match], [['connected', 'connected'], null], 'together in the lobby');
  await w.wake(ben);
  await w.run(10_000);
  agree(w);
  assert.equal(b.session.match.id, id);
});

test('leaving on purpose does not spoil the link: together again in the lobby', async () => {
  for (const second of [true, false]) {
    const w = await room(2);
    await w.play();
    const [ana, ben] = w.all;
    ben.session.leave();
    await w.run(1000);
    assert.deepEqual(ana.log.filter(([t]) => t === 'left'), [['left', { place: 1, name: 'Ben' }]]);
    if (second) ana.session.leave(); else w.close(ana);
    await w.run(60_000);
    const a = w.come('Ana'); await w.run(12_000); const b = w.come('Ben'); await w.run(5000);
    agree(w);
    assert.deepEqual([a.session.match, b.session.match, a.session.place, b.session.place], [null, null, 0, 1]);
    b.session.start(); await w.run();
    assert.ok(a.session.match, 'and they can start');
  }
});

test('one of two leaves on purpose: the match is over for both, whoever ran the room, and they meet in the lobby again', async () => {
  for (const who of [0, 1]) {
    const w = await room(2);
    await w.play();
    const { id } = w.all[0].session.match, stays = w.all[1 - who];
    await claims(w, w.all[0], 0);
    w.all[who].session.leave(); await w.run(10_000);
    assert.deepEqual([stays.session.match, stays.session.lobby.game, stays.session.partnerOnline], [null, 'claim', false]);
    const back = w.come(['Ana', 'Ben'][who]); await w.run(5000);
    agree(w);
    assert.deepEqual([back.session.match, stays.session.match, back.session.place], [null, null, who]);
    back.session.start(); await w.run(1000);
    assert.notEqual(stays.session.match.id, id);
  }
});

test('a match that is over stays on the screen of whoever remains until they press a button: when the other one leaves, after a refresh, and when the other one comes back', async () => {
  for (const who of [0, 1]) {
    const w = await room(2), names = ['Ana', 'Ben'];
    await w.play();
    const { id } = w.all[0].session.match, sees = (p) => [p.session.match?.id, p.session.match?.over, p.state?.cells[0]];
    await claims(w, w.all[0], 0);
    w.all[0].session.dispatch({ type: 'finish' }); await w.run();
    w.all[who].session.leave(); await w.run(60_000);
    let stays = w.all[1 - who];
    assert.deepEqual([sees(stays), stays.mounts.length, stays.session.rematch()], [[id, true, 0], 1, 'offline'], 'nothing has moved');
    w.close(stays); stays = w.come(names[1 - who]); await w.run(20_000);
    assert.deepEqual(sees(stays), [id, true, 0], 'after a refresh');
    const back = w.come(names[who]); await w.run(5000);
    agree(w);
    assert.deepEqual([sees(stays), sees(back)], [[id, true, 0], [id, true, 0]], 'the other one is back');
    stays.session.toLobby(); await w.run(2000);
    assert.deepEqual([stays.session.match, back.session.match], [null, null]);
  }
});

test('the others have finished the match without knowing that somebody had left it: the board stays, too', async () => {
  const w = await room(1);
  w.all.push(w.come('Ben', { phone: true })); await w.run(4000);
  await w.play();
  const [ana, ben] = w.all, { id } = ana.session.match;
  w.freeze(ben); await w.run(500);
  ana.session.leave(); await w.run(60_000);
  await w.wake(ben); await w.run(12_000);
  if (ben.session.match) { ben.session.dispatch({ type: 'finish' }); await w.run(1000); }
  const seen = ben.session.match?.id ?? null, back = w.come('Ana'); await w.run(8000);
  agree(w);
  assert.deepEqual([ben.session.match?.id ?? null, back.session.match?.id ?? null], [seen, seen]);
  assert.ok(seen === null || seen === id);
});

test('leaving on purpose is final, also for a phone that was asleep at that moment', async () => {
  for (const plays of [0, 1, 3]) { // so many moves on the phone before she comes back
    for (const wait of [100, 20_000]) { // it wakes up, and has noticed that she is gone, or not yet
      const w = await room(2);
      await w.play('claim');
      const [ana, ben] = w.all;
      await claims(w, ana, 0); await claims(w, ben, 1);
      w.freeze(ben); await w.run(2000);
      ana.session.leave(); await w.run(600_000);
      await w.wake(ben); await w.run(wait);
      for (let i = 0; i < plays; i++) await claims(w, ben, 2 + i);
      const back = w.come('Ana'); await w.run(12_000);
      agree(w);
      assert.deepEqual([back.session.match, ben.session.match, back.session.place, ben.session.place], [null, null, 0, 1], `${plays} moves, ${wait} ms`);
    }
  }
  // It wakes up when she is back already, or its page was thrown away and starts again from what the phone remembers.
  for (const reload of [false, true]) {
    const w = await room(2);
    await w.play('secret');
    const [ana, ben] = w.all;
    w.freeze(ben); await w.run(2000);
    ana.session.leave(); await w.run(60_000);
    const back = w.come('Ana'); await w.run(10_000);
    if (reload) { w.close(ben); w.come('Ben'); } else await w.wake(ben);
    await w.run(10_000);
    agree(w);
    assert.equal(back.session.match, null);
  }
});

test('of three or four one after the other leaves on purpose: the match goes on as long as two remain, and then it is over for good, also for a phone that was asleep', async () => {
  for (const asleep of [false, true]) for (const [n, order] of [[3, [0, 1]], [3, [2, 0]], [4, [3, 0, 1]], [4, [0, 1, 2]]]) {
    const w = await room(n);
    await w.play();
    const { id } = w.all[0].session.match, last = [...Array(n).keys()].find((i) => !order.includes(i)), stays = w.all[last];
    for (const [k, who] of order.entries()) {
      const goesOn = k < order.length - 1;
      if (asleep && !goesOn) { w.freeze(stays); await w.run(3000); }
      w.all[who].session.leave(); await w.run(8000);
      if (asleep && !goesOn) { await w.wake(stays); await w.run(12_000); break; } // it has not heard that, and waits for whoever was the last
      assert.deepEqual([stays.session.match?.id ?? null, stays.session.state?.away.filter(Boolean).length ?? null], goesOn ? [id, k + 1] : [null, null], `${n} play, ${order.slice(0, k + 1)} left`);
      if (goesOn) { await claims(w, stays, k); }
    }
    const back = w.come(['Ana', 'Ben', 'Cem', 'Dia'][order.at(-1)]); await w.run(8000);
    agree(w);
    assert.deepEqual([back.session.match, stays.session.match], [null, null], 'it does not come back');
  }
});

test('one has lost the connection, another one leaves on purpose: whoever remains goes on, and the first one plays on when they are back', async () => {
  const w = await room(3);
  await w.play();
  const [ana, ben, cem] = w.all, { id } = ana.session.match;
  w.close(cem, false); await w.run(20_000);
  ana.session.goOn(2); await w.run();
  ben.session.leave(); await w.run(5000);
  assert.deepEqual([ana.session.match?.id, ana.state.away], [id, [false, true, true]]);
  const back = w.come('Cem'); await w.run(6000);
  assert.deepEqual([back.session.match?.id, back.session.seat, back.state.away], [id, 2, [false, true, false]]);
  agree(w);
});

test('somebody ends a match of three with "change game" while a phone sleeps: it does not come back from there', async () => {
  const w = await room(3);
  await w.play();
  const [ana, ben, cem] = w.all;
  w.freeze(cem); await w.run(2000);
  ben.session.toLobby(); await w.run(2000);
  assert.deepEqual([ana.session.match, ben.session.match], [null, null]);
  w.close(ana); w.close(ben); await w.run(60_000);
  await w.wake(cem); await w.run(12_000);
  const back = w.come('Ben'); await w.run(8000);
  agree(w);
  assert.deepEqual([back.session.match, cem.session.match], [null, null]);
});

test('three play, one leaves on purpose, the two others go on without her at once: that match comes back the next day', async () => {
  const w = await room(3);
  await w.play();
  const [a, b, c] = w.all, { id } = b.session.match;
  a.session.leave(); await w.run(1000);
  for (const p of [b, c]) assert.deepEqual([p.session.match?.id, p.state.away, p.session.players.map((x) => [x.left, x.passed])], [id, [true, false, false], [[true, true], [false, false], [false, false]]]);
  await claims(w, c, 4);
  w.close(b); w.close(c); await w.run(80_000_000);
  const ben = w.come('Ben'), cem = w.come('Cem'); await w.run(6000);
  agree(w);
  assert.deepEqual([ben.session.match?.id, cells(cem)], [id, '....2...']);
  const ana = w.come('Ana'); await w.run(5000);
  agree(w);
  assert.deepEqual([ana.session.seat, ana.state.away], [0, [false, false, false]]);
});

test('he clicks "change game" while I am away: we meet in the lobby', async () => {
  const w = await room(2);
  await w.play();
  w.close(w.all[0]);
  await w.run(20_000);
  w.all[1].session.toLobby();
  await w.run(5000);
  const ana = w.come('Ana');
  await w.run(5000);
  agree(w);
  assert.equal(ana.session.match, null);
});

test('the same page is back after so long that it was given up: the others hear that it is here, so nothing they had for it stays behind', async () => {
  const w = await room(2), [ana, ben] = w.all;
  await w.play();
  const heard = (p) => p.log.filter(([type]) => type === 'joined').length;
  w.freeze(ben); await w.run(30_000); // away, but not given up: the messages for him are waiting
  await w.wake(ben); await w.run(5000);
  assert.deepEqual([heard(ana), heard(ben)], [1, 1]);
  w.freeze(ben); await w.run(200_000);
  await w.wake(ben); await w.run(10_000);
  agree(w);
  assert.deepEqual([heard(ana), heard(ben)], [2, 2]);
  assert.deepEqual(seats(ana, ben), [0, 1]);
});

test('storage is blocked in both browsers: as long as one page is there, nothing is lost', async () => {
  const w = world();
  let a = w.open('Ana', { storage: noStorage, wanted: 0 }), b = w.open('Ben', { storage: noStorage });
  await w.run(3000);
  a.session.start(); await w.run();
  const { id } = a.session.match;
  for (let i = 0; i < 4; i++) {
    await claims(w, i % 2 ? a : b, i);
    if (i % 2) { w.close(a); await w.run(1500); a = w.open('Ana', { storage: noStorage, wanted: 0 }); } else { w.close(b, false); await w.run(20_000); b = w.open('Ben', { storage: noStorage }); }
    await w.run(9000);
    agree(w);
    assert.equal(a.session.match.id, id);
  }
  assert.equal(cells(a), '1010....');
});

test('a refresh is hardly noticed: nobody else takes over for a match of two, and the screen of the other one stays', async () => {
  const w = await room(2);
  await w.play();
  const [ana, ben] = w.all, mounts = ben.mounts.length;
  w.close(ana); await w.run(1200); const back = w.come('Ana'); await w.run(1500);
  agree(w);
  assert.equal(ben.mounts.length, mounts);
  assert.equal(back.session.match.id, ben.session.match.id);
});

test('the internet is gone for a minute: both can go on, and nothing anybody did is lost', async () => {
  const w = await room(2);
  await w.play();
  const [ana, ben] = w.all;
  await claims(w, ana, 0);
  w.online(ben, false);
  await w.run(1000);
  await claims(w, ana, 1); await claims(w, ben, 2);
  await w.run(30_000);
  await claims(w, ben, 3); await claims(w, ana, 4);
  assert.deepEqual([cells(ana), cells(ben)], ['00..0...', '0.11....']);
  w.online(ben, true);
  await w.run(5000);
  agree(w);
  assert.equal(cells(ana), '00110...');
});

test('a move on a page that is cut off counts as soon as it is back. But not if I have played on elsewhere since: no card is ever played from a table I had not seen', async () => {
  for (const elsewhere of [false, true]) {
    const w = await room(2), nameless = { name: '', color: null, flag: null };
    await w.play('secret');
    const [ana, ben] = w.all, hand = () => JSON.stringify([ana, ben].map((p) => p.state.hands)), voided = [];
    ana.session.on('stale', (list) => voided.push(...list));
    w.online(ana, false); await w.run(15_000);
    ana.session.dispatch({ type: 'play', i: 0 }); await w.run(500);
    assert.equal(ana.state.played.length, 1, 'she sees it on her own screen');
    if (elsewhere) {
      const phone = w.open('phone', { profile: nameless }); await w.run(8000);
      assert.deepEqual(seats(phone, ben), [0, 1]);
      phone.session.dispatch({ type: 'play', i: 1 }); await w.run(500);
      ben.session.dispatch({ type: 'play', i: 0 }); await w.run(500);
      w.close(phone); await w.run(10_000);
    }
    const table = [ben.state.played.length, hand()];
    w.online(ana, true); await w.run(10_000);
    agree(w);
    if (elsewhere) assert.deepEqual([ben.state.played.length, ana.state.played.length, voided], [table[0], table[0], [{ type: 'play', i: 0 }]]);
    else assert.deepEqual([ben.state.played.length, ana.state.played.length, voided], [1, 1, []]);
  }
});

test('whoever came in late runs the room, and somebody wakes up who remembers a time when more were together: what has been played since is not turned back', async () => {
  const w = await room(4), [ana, ben, cem, dia] = w.all;
  await w.play();
  await claims(w, ana, 0);
  w.freeze(ana); await w.run(20_000);
  for (const p of [ben, cem, dia]) await claims(w, p, w.all.indexOf(p));
  w.close(ben); const late = w.open('Ben', { storage: memoryStorage(), first: true }); await w.run(8000); // another browser: it has never seen all four of them together
  w.come([cem, dia].find((p) => p.session.isHost).name); await w.run(8000); // whoever ran the room opens a newer tab, and nobody is missing for a moment
  assert.ok(late.session.isHost);
  await claims(w, late, 4);
  await w.wake(ana); await w.run(10_000);
  agree(w);
  assert.equal(cells(late), '01231...');
});

test('whatever a page says about the time, the clock of the room stays near the real one, and an honest copy is taken again', async () => {
  for (const nonsense of [1e300, Number.MAX_SAFE_INTEGER, -1e15, NaN, 'soon', null]) {
    const w = await room(2), [ana, ben] = w.all, near = () => w.all.every((p) => Math.abs(p.session.now() - w.time) < 5000);
    await w.play();
    await claims(w, ana, 0);
    w.tamper = (to, msg) => { // everything that Ana says is about another time
      if (to !== ben) return;
      if (msg.t === 'pong') msg.h = nonsense;
      if (['room', 'match', 'do'].includes(msg.t)) msg.at = nonsense;
      if (msg.t === 'room') msg.l = nonsense;
      if (['host', 'hello', 'lead'].includes(msg.t)) msg.term = nonsense;
      if (msg.copy) Object.assign(msg.copy, { clock: nonsense, offset: nonsense, at: nonsense });
    };
    await claims(w, ben, 1); await claims(w, ana, 2);
    await w.run(20_000);
    assert.ok(near(), `${nonsense}: ${ben.session.now() - w.time}`);
    w.close(ana); await w.run(8000);
    const again = w.come('Ana'); await w.run(8000); // their greetings are nonsense, too
    w.close(again); await w.run(8000);
    w.tamper = null;
    const back = w.come('Ana'); await w.run(8000);
    agree(w);
    await claims(w, back, 3); await claims(w, ben, 4);
    assert.deepEqual([cells(back), cells(ben), Math.abs(back.session.now() - w.time) < 5000], ['01001...', '01001...', true], String(nonsense));
    for (const [p, game] of [[ben, 'secret'], [back, 'duo'], [ben, 'claim']]) { // and the lobby still listens to everybody
      if (p.session.match) { p.session.toLobby(); await w.run(500); }
      p.session.pick(game); await w.run(500);
      assert.deepEqual([ben.session.lobby.game, back.session.lobby.game], [game, game], String(nonsense));
    }
  }
});

test('a copy whose match has nobody on its seats is broken: it does not end the match, and does not win', async () => {
  const w = await room(2), [ana, ben] = w.all, host = w.all.find((p) => p.session.isHost), other = w.all.find((p) => p !== host);
  await w.play();
  await claims(w, ana, 0); await claims(w, ben, 1);
  other.session.flush();
  const good = createShelf(other.name === 'Ana' ? w.shelf.Ana : w.shelf.Ben, 'r').read(), { id } = host.session.match;
  for (const people of [[], [null, null, null, null], [{ pid: 'x'.repeat(99) }, 5], 'nobody', good.people.slice(0, 1)]) {
    other.transport.send({ t: 'copy', copy: { ...good, at: good.at + 60_000, shared: good.at + 60_000, people } }, { to: host.id });
    await w.run(3000);
    agree(w);
    assert.deepEqual([host.session.match?.id, cells(host), ...seats(ana, ben)], [id, '01......', 0, 1], JSON.stringify(people));
  }
});

test('two rooms at the same time: whoever knows the newer match brings it', async () => {
  const w = await room(2);
  const [ana, ben] = w.all;
  await w.play();
  await claims(w, ana, 0);
  w.close(ana); w.close(ben); await w.run(30_000);
  const a = w.come('Ana'); await w.run(6000);
  a.session.toLobby(); await w.run(6000); // she looks at another game while she waits
  const b = w.come('Ben'); await w.run(6000);
  agree(w);
  assert.equal(b.session.match, null, 'her decision is newer');
});

// ---------------------------------------------------------------- three and four

test('three and four people: everybody has a place, a name, a colour of their own, and sees the same', async () => {
  for (const n of [3, 4]) {
    const w = await room(n);
    agree(w);
    assert.deepEqual(names(w.all[0]).slice(0, n), NAMES.slice(0, n));
    assert.equal(new Set(w.all[0].session.people.filter(Boolean).map((p) => p.color)).size, n);
    await w.play();
    assert.deepEqual(seats(...w.all), [0, 1, 2, 3].slice(0, n));
    for (let i = 0; i < 8; i++) w.all[i % n].session.dispatch({ type: 'claim', i });
    await w.run();
    agree(w);
    assert.equal(cells(w.all[n - 1]), n === 3 ? '01201201' : '01230123');
  }
});

test('the fifth is told that the room is full, and comes in when somebody leaves', async () => {
  const w = await room(4), fifth = w.open('Eli');
  await w.run(5000);
  assert.deepEqual([fifth.session.status.phase, fifth.session.place, fifth.session.partnerOnline], ['full', null, false]);
  agree(w);
  w.all[2].session.leave();
  await w.run(1000);
  assert.deepEqual([fifth.session.status.phase, fifth.session.place], ['connected', 2]);
  await w.run(1000);
  agree(w);
});

test('a full room, and somebody only refreshes: the place stays theirs', async () => {
  const w = await room(4), fifth = w.open('Eli');
  await w.run(5000);
  w.close(w.all[1]); await w.run(2500); const back = w.come('Ben'); await w.run(8000);
  assert.deepEqual([fifth.session.status.phase, back.session.place], ['full', 1]);
  w.close(back, false); await w.run(30_000); // this time he does not come back
  assert.deepEqual([fifth.session.status.phase, fifth.session.place], ['connected', 1]);
  agree(w);
});

test('a phone of the four has fallen asleep long ago: the fifth gets the place, and the phone comes back as the fifth', async () => {
  const w = await room(4);
  w.freeze(w.all[3]);
  await w.run(1000);
  const fifth = w.open('Eli');
  await w.run(14_000);
  assert.deepEqual([fifth.session.status.phase, fifth.session.place], ['connected', 3]);
  await w.wake(w.all[3]);
  await w.run(8000);
  assert.equal(w.all[3].session.status.phase, 'full');
  agree(w);
});

test('whoever runs the room goes: the others play on without a pause, and every click counts once', async () => {
  for (const how of ['bye', 'crash', 'asleep', 'leave']) {
    for (const game of ['claim', 'secret']) {
      const w = await room(4);
      await w.play(game);
      const host = w.all.find((p) => p.session.isHost), rest = w.all.filter((p) => p !== host), mounts = rest.map((p) => p.mounts.length);
      const before = rest[0].state.last.n;
      if (how === 'asleep') w.freeze(host); else if (how === 'leave') host.session.leave(); else w.close(host, how === 'bye');
      await w.run(200);
      if (game === 'claim') rest.forEach((p, i) => p.session.dispatch({ type: 'claim', i: i + 10 }));
      const moves = before + (how === 'leave' ? 4 : 3); // that it goes on without her counts, too
      const took = await w.until(() => rest.filter((p) => p.session.isHost).length === 1 && rest.every((p) => game === 'secret' || p.updates.at(-1).info.pending === 0 && p.state.last.n === moves));
      assert.ok(took < 14_000, `${how} ${game}: ${took} ms`);
      await w.run(3000);
      assert.equal(discord(rest), '');
      assert.deepEqual(rest.map((p) => p.mounts.length), mounts, 'no screen is built again');
      if (how !== 'asleep') continue;
      await w.wake(host);
      await w.run(4000);
      agree(w);
      assert.equal(host.session.seat, 0, 'and she is back on her seat');
    }
  }
});

test('a move that was confirmed is never lost when another page takes over right after it, also if whoever made it had only just come back', async () => {
  for (const who of [1, 2, 3]) for (const gap of [0, 50, 90]) {
    // Whoever comes back hears of the host before the others have said hello, so their own hello to them still says that they follow nobody.
    let host = null, back = null, late = false;
    const w = await room(4, { meet: (a, b) => (back && !late && a !== host && b !== host ? 150 : 100), lag: (from, to) => (late && from === host && to !== back ? 400 : 100) });
    await w.play();
    host = w.all.find((p) => p.session.isHost);
    if (w.all[who] === host) continue;
    w.close(w.all[who]); await w.run(1000);
    back = {}; back = w.come(NAMES[who]); await w.run(3000);
    const others = w.all.filter((p) => p !== host && p.open);
    late = true; // from now on what the host says reaches the others too late
    back.session.dispatch({ type: 'claim', i: 5 });
    assert.ok(await w.until(() => back.updates.at(-1).info.pending === 0, 3000, 10) < 3000, 'the host has said that it counts');
    w.close(host); await w.run(gap);
    for (const p of others) p.session.dispatch({ type: 'claim', i: 5 }); // they do not know yet that it is taken
    await w.run(9000);
    agree(w);
    assert.equal(back.state.cells[5], who, `${NAMES[who]} had it first, ${gap} ms`);
  }
});

test('host after host: the last one still has everything, and all come back', async () => {
  const w = await room(4);
  await w.play();
  const { id } = w.all[0].session.match;
  for (let i = 0; i < 4; i++) await claims(w, w.all[i], i);
  for (const p of w.all.slice(0, 3)) { w.close(p); await w.run(9000); }
  const last = w.all[3];
  await claims(w, last, 4);
  assert.deepEqual([last.session.isHost, cells(last)], [true, '01233...']);
  const back = ['Cem', 'Ana', 'Ben'].map((name) => w.come(name));
  await w.run(6000);
  agree(w);
  assert.deepEqual([back.map((p) => p.session.match.id), seats(...back), cells(back[1])], [[id, id, id], [2, 0, 1], '01233...']);
});

test('the room falls apart in two halves and grows together again', async () => {
  const w = await room(4);
  await w.play();
  const [a, b, c, d] = w.all;
  for (const [x, y] of [[a, c], [a, d], [b, c], [b, d]]) w.cut(x, y);
  await w.run(15_000);
  assert.deepEqual([discord([a, b]), discord([c, d])], ['', '']);
  await claims(w, a, 0); await claims(w, b, 1); await claims(w, c, 2); await claims(w, d, 3);
  assert.deepEqual([cells(b), cells(c)], ['01......', '..23....']);
  for (const [x, y] of [[a, c], [a, d], [b, c], [b, d]]) w.cut(x, y, false);
  await w.run(6000);
  agree(w);
  assert.equal(cells(a), '0123....');
});

test('one who was cut off alone does not turn back what the others did together', async () => {
  const w = await room(3);
  await w.play('secret');
  const [a, b, c] = w.all;
  a.session.dispatch({ type: 'play', i: 0 }); await w.run();
  w.online(c, false); await w.run(15_000);
  b.session.dispatch({ type: 'play', i: 0 }); await w.run(1000);
  a.session.goOn(2); await w.run(1000);
  a.session.dispatch({ type: 'play', i: 0 }); await w.run(1000);
  const { played } = b.state;
  assert.equal(played.length, 3);
  c.session.toLobby(); await w.run(1000); // later than all that
  w.online(c, true); await w.run(6000);
  agree(w);
  assert.deepEqual([a.state.played, c.state?.played], [played, played]);
});

test('two of three cannot reach each other: everybody still ends up in one room', async () => {
  const w = await room(0);
  w.cut({ name: 'Ana' }, { name: 'Cem' });
  const [a, b, c] = ['Ana', 'Ben', 'Cem'].map((name) => w.come(name));
  await w.run(20_000);
  const hosts = [a, b, c].filter((p) => p.session.isHost);
  assert.deepEqual([hosts.length, hosts[0]?.name], [1, 'Ben'], 'the one who can reach both runs it');
  w.cut({ name: 'Ana' }, { name: 'Cem' }, false);
  await w.run(10_000);
  agree(w);
});

test('two of three lose each other for good, and the page between them is refreshed: the one who can reach both still runs the room', async () => {
  for (const bye of [true, false]) for (const phone of [false, true]) {
    const w = await room(3), [ana, ben, cem] = w.all;
    await w.play();
    w.cut(ana, cem); await w.run(240_000); // so long that they have given each other up
    w.close(ben, bye);
    const back = w.come('Ben', { phone }); await w.run(20_000);
    const three = [ana, back, cem];
    assert.deepEqual(three.map((p) => p.session.isHost), [false, true, false]);
    for (const [i, p] of three.entries()) { p.session.dispatch({ type: 'claim', i }); await w.run(2000); }
    assert.deepEqual(three.map((p) => p.state.cells.slice(0, 3)), three.map(() => [0, 1, 2]), 'every move is on every screen');
    const n = w.wire.length; await w.run(30_000);
    assert.ok(w.wire.length - n < 200, 'and they do not take the room away from each other all the time');
  }
});

/** Four people come in this order. `far` and the two others than `middle` cannot hear each other for so long that they give each other up. */
async function split(order, far, middle, options) {
  const w = await room(0, options), by = {};
  for (const name of order) { by[name] = w.come(name); await w.run(900); }
  await w.run(5000); await w.play(); await w.run(2000);
  for (const name of order) if (name !== far && name !== middle) w.cut(by[far], by[name]);
  await w.run(200_000);
  return { w, by };
}
/** `middle` runs the room, every move is on every screen, and after that it stays like this. */
async function settled(w, by, middle, about) {
  const all = Object.values(by), hosts = () => all.filter((p) => p.session.isHost).map((p) => p.name);
  assert.deepEqual(hosts(), [middle], about);
  for (const [i, p] of all.entries()) { p.session.dispatch({ type: 'claim', i }); await w.run(1500); }
  assert.deepEqual(all.map((p) => p.state.cells.slice(0, 4)), all.map(() => all.map((p) => p.session.seat)), `${about}: every move is on every screen`);
  const n = w.wire.length; await w.run(30_000);
  assert.deepEqual(hosts(), [middle], about);
  assert.ok(w.wire.length - n < 300, `${about}: ${w.wire.length - n} messages while nothing happens`);
}

test('one is cut off from two others, and the one who hears everybody is offline for a moment: whoever claims the room is told that somebody else runs it', async () => {
  for (const [names, far, middle, lag, meet] of [['Ana Cem Ben Dia', 'Dia', 'Ana', 20, 200], ['Ben Ana Cem Dia', 'Dia', 'Cem', 300, 200], ['Dia Ana Ben Cem', 'Cem', 'Ben', 60, 700], ['Ben Dia Cem Ana', 'Dia', 'Ana', 300, 1500]]) {
    const { w, by } = await split(names.split(' '), far, middle, { lag: () => lag, meet: () => meet });
    w.online(by[middle], false); await w.run(12_000); w.online(by[middle], true);
    await w.run(10_000);
    await settled(w, by, middle, names);
  }
});

test('one is cut off from two others, and the one who runs the room is refreshed: whoever does not hear the new host asks the one who does, and not each other', async () => {
  for (const [names, far, middle] of [['Ana Dia Ben Cem', 'Ana', 'Cem'], ['Ben Cem Ana Dia', 'Ben', 'Dia'], ['Cem Dia Ana Ben', 'Ana', 'Cem']]) {
    const { w, by } = await split(names.split(' '), far, middle, { lag: () => 300, meet: () => 200 });
    w.close(by[middle]); await w.run(1000); by[middle] = w.come(middle);
    await w.run(5000);
    await settled(w, by, middle, names);
  }
});

test('whoever has asked somebody to run the room waits for the answer, also if a friend comes in at this moment', async () => {
  const w = await room(3, { lag: () => 300 }), [ana, ben, cem] = w.all, said = (from, what) => w.wire.slice(from).filter((x) => x.from === 'Ben' && x.text.includes(what)).length;
  await w.play();
  w.cut(ana, ben); await w.run(240_000);
  w.close(cem); const n = w.wire.length, back = w.come('Cem');
  for (let i = 0; !said(n, '"lead"') && i < 100; i++) await w.run(50);
  const asked = w.wire.length, dia = w.come('Dia');
  await w.run(2000);
  assert.equal(said(asked, '"id":"Ben'), 0, 'Ben does not claim it');
  assert.deepEqual([ana, ben, back, dia].map((p) => p.session.isHost), [false, false, true, false]);
});

// ---------------------------------------------------------------- who plays, who watches

test('somebody comes in during a match: they watch, and are in the next one', async () => {
  const w = await room(2);
  await w.play();
  const cem = w.come('Cem');
  await w.run(3000);
  agree(w);
  assert.deepEqual([cem.session.place, cem.session.seat, cem.session.match.game, cem.state, cem.session.players.map((p) => p.name)], [2, null, 'claim', undefined, ['Ana', 'Ben']]);
  cem.session.dispatch({ type: 'claim', i: 0 }); cem.session.rematch(); cem.session.send('point', 1);
  await w.run();
  assert.equal(cells(w.all[0]), '........');
  const heard = [];
  w.all[0].session.on('tell', (k, p, place) => heard.push([k, p, place]));
  cem.session.tell('chat', 'hi');
  w.all[1].session.dispatch({ type: 'finish' }); await w.run();
  w.all[1].session.rematch(); await w.run();
  assert.deepEqual([heard, seats(...w.all, cem)], [[['chat', 'hi', 2]], [0, 1, 2]]);
  await claims(w, cem, 3);
  agree(w);
});

test('a match of a game for two goes on between the same two when a third is here, and "change game" works for everybody', async () => {
  const w = await room(2);
  await w.play('duo');
  const cem = w.come('Cem');
  await w.run(3000);
  w.all[0].session.dispatch({ type: 'finish' }); await w.run();
  assert.equal(w.all[0].session.rematch(), 'now'); await w.run();
  assert.deepEqual([w.all[0].session.match.round, seats(...w.all, cem)], [2, [0, 1, null]]);
  cem.session.toLobby(); await w.run();
  agree(w);
  assert.equal(w.all[0].session.match, null);
  assert.deepEqual([w.all[0].session.fits('duo'), w.all[0].session.fits('claim')], [1, 0]);
  w.all[0].session.pick('duo'); w.all[0].session.start(); await w.run();
  assert.equal(w.all[0].session.match, null, 'three cannot play a game for two');
  cem.session.leave(); await w.run();
  w.all[0].session.start(); await w.run();
  assert.deepEqual(seats(...w.all), [0, 1], 'two of them can');
});

test('"Play again" is for the same people: somebody who is only refreshing is waited for, also when a third one watches. After a quarter of a minute whoever is there goes on', async () => {
  for (const [game, watches] of [['duo', true], ['duo', false], ['claim', false]]) for (const gone of [0, 1]) for (const host of [true, false]) for (const back of [900, 4000, Infinity]) {
    const w = await room(game === 'claim' ? 3 : 2), what = `${game}, ${watches ? 'Cem watches' : 'nobody watches'}, ${NAMES[gone]} refreshes for ${back} ms, ${host ? 'and ran the room' : 'did not run the room'}`;
    await w.play(game);
    if (w.all[gone].session.isHost !== host) { w.freeze(w.all.find((p) => p.session.isHost)); await w.run(12_000); for (const p of w.pages) if (p.frozen) await w.wake(p); await w.run(3000); }
    if (watches) { w.all.push(w.come('Cem')); await w.run(3000); }
    const stays = w.all[1 - gone];
    stays.session.dispatch({ type: 'finish' }); await w.run();
    w.close(w.all[gone]); await w.run(300);
    assert.equal(stays.session.rematch(), 'soon', what);
    assert.deepEqual(stays.session.awaited.map((p) => p.name), [NAMES[gone]], what);
    if (back < Infinity) {
      await w.run(back);
      const again = w.come(NAMES[gone]); await w.run(4000);
      agree(w);
      assert.deepEqual([stays.session.match.round, again.session.seat, stays.session.players.map((p) => p.name).sort().join()], [2, gone, game === 'claim' ? 'Ana,Ben,Cem' : 'Ana,Ben'], what);
    } else {
      await w.run(10_000);
      assert.equal(stays.session.match.round, 1, what);
      await w.run(8000);
      assert.deepEqual([stays.session.match.round, stays.session.players.map((p) => p.name).sort().join()], w.all.length > 2 ? [2, [NAMES[1 - gone], 'Cem'].join()] : [1, 'Ana,Ben'], what);
      assert.equal(stays.session.awaited.length, 0);
    }
  }
});

test('one of three is gone: the others may go on without them, and they are back in when they come back', async () => {
  const w = await room(3);
  await w.play();
  const [a, b, c] = w.all;
  assert.equal(a.session.canGoOn(2), false);
  w.close(c, false); await w.run(15_000);
  assert.deepEqual([a.session.canGoOn(2), b.session.canGoOn(2), b.session.canGoOn(0)], [true, true, false]);
  b.session.goOn(2); await w.run();
  assert.deepEqual([a.state.away, b.state.away, a.session.canGoOn(2)], [[false, false, true], [false, false, true], false]);
  await claims(w, a, 0);
  const back = w.come('Cem'); await w.run(3000);
  agree(w);
  assert.deepEqual([back.session.seat, a.state.away, cells(back)], [2, [false, false, false], '0.......']);
});

test('whoever runs the room was asleep while the others went on without them, and taps in the first moment: nothing of what the others did is undone, and the tap is void', async () => {
  for (const game of ['secret', 'claim']) for (const asleep of [20_000, 90_000, 600_000]) for (const tap of [0, 60, 400, 3000]) for (const rest of [0, 30_000]) for (const forgets of [true, false]) {
    const w = await room(3, { meet: () => 900 }), what = `${game}, ${rest / 1000} s of rest, asleep for ${asleep / 1000} s, taps after ${tap} ms`;
    await w.play(game);
    const host = w.all.find((p) => p.session.isHost), [one, two] = w.all.filter((p) => p !== host), played = (p) => (game === 'secret' ? p.state.played.length : p.state.cells.filter((c) => c !== null).length);
    const move = async (p, i) => { p.session.dispatch(game === 'secret' ? { type: 'play', i: 0 } : { type: 'claim', i }); await w.run(300); };
    if (game === 'secret') while (one.state.turn !== host.session.seat) await move(w.all[one.state.turn], 0); else await move(host, 0);
    await w.run(rest);
    w.freeze(host); await w.run(16_000);
    one.session.goOn(host.session.seat); await w.run(500);
    const before = played(one);
    for (let i = 1; i <= 2; i++) for (const p of game === 'secret' ? [w.all[one.state.turn]] : [one, two]) await move(p, 2 * i + (p === two));
    const after = played(one), voids = [];
    assert.ok(after > before, what);
    host.session.on('stale', (list) => voids.push(...list));
    await w.run(asleep - 18_000);
    await w.wake(host, forgets); await w.run(tap);
    host.session.dispatch(game === 'secret' ? { type: 'play', i: 1 } : { type: 'claim', i: 15 });
    await w.run(12_000);
    agree(w);
    if (tap < 300) assert.deepEqual([played(one), voids.length], [after, 1], what);
    else assert.ok(played(one) >= after, what);
    assert.deepEqual(one.state.away, [false, false, false], `${what}: they are back in`);
  }
});

test('a move that has waited in the line until whoever runs the room is awake is from long ago: it does not make their table the latest one', async () => {
  for (const lag of [5, 50]) for (const asleep of [15_000, 60_000]) for (const gap of [0, 10, 100]) {
    const w = await room(4, { lag: () => lag, meet: () => 20 });
    await w.play(); await w.run(5000);
    const host = w.all.find((p) => p.session.isHost), [ben, cem, dia] = w.all.filter((p) => p !== host), seat = dia.session.seat;
    w.freeze(host); w.freeze(cem); await w.run(3000);
    await claims(w, ben, 7); await w.run(asleep); // it went to the host, who was still there for all Ben knew
    await claims(w, dia, 3); await claims(w, ben, 4);
    w.close(dia); await w.run(1000);
    await w.wake(host); await w.run(gap); await w.wake(cem); await w.run(2000); // two phones on one table: both light up
    w.come('Dia'); await w.run(12_000);
    agree(w);
    assert.equal(cells(ben), `...${seat}${ben.session.seat}..${ben.session.seat}`, `${lag} ms, asleep for ${asleep} ms, ${gap} ms between them`);
  }
});

test('somebody taps and refreshes at once, while whoever runs the room has not heard yet how much they had: the tap is still there', async () => {
  const w = await room(2, { lag: () => 100 }), [a, b] = w.all;
  await w.play(); await w.run(3000);
  assert.ok(a.session.isHost);
  b.session.dispatch({ type: 'claim', i: 5 }); await w.run(50);
  a.session.dispatch({ type: 'claim', i: 3 }); await w.run(101); // it reaches Ben, but his answer does not get there any more
  w.online(b, false); w.close(b); await w.run(1000);
  assert.equal(cells(a), '...0.1..');
  const back = w.come('Ben'); await w.run(4000);
  agree(w);
  assert.deepEqual([cells(a), cells(back)], ['...0.1..', '...0.1..']);
});

test('nobody has gone on without the one who was asleep: the tap counts, after the others have said so', async () => {
  for (const n of [2, 3]) for (const asleep of [3000, 20_000, 600_000]) {
    const w = await room(n);
    await w.play();
    const host = w.all.find((p) => p.session.isHost);
    w.freeze(host); await w.run(asleep); await w.wake(host);
    host.session.dispatch({ type: 'claim', i: 3 });
    assert.equal(host.state.cells[3], host.session.seat, 'it shows at once');
    await w.run(9000);
    agree(w);
    assert.equal(cells(w.all.find((p) => p !== host)), `...${host.session.seat}....`);
  }
});

test('hidden tabs: whoever runs the room does not ask again and again, however rarely the others say something', async () => {
  const w = await room(3);
  await w.play();
  await w.run(30_000);
  const from = w.wire.length;
  await w.run(600_000);
  const kinds = w.wire.slice(from).map((m) => JSON.parse(m.text).t);
  assert.deepEqual([...new Set(kinds)].sort(), ['ping', 'pong']);
});

test('all but one are gone, and the one has gone on without them: everybody can still come back', async () => {
  const w = await room(3);
  await w.play('secret');
  const [a, b, c] = w.all;
  w.close(b); w.close(c); await w.run(20_000);
  a.session.goOn(1); a.session.goOn(2); await w.run();
  assert.deepEqual(a.state.away, [false, true, true]);
  w.close(a); await w.run(5000);
  const [x, y, z] = ['Cem', 'Ben', 'Ana'].map((name) => w.come(name));
  await w.run(6000);
  agree(w);
  assert.deepEqual([x.state.away, seats(x, y, z)], [[false, false, false], [2, 1, 0]]);
});

test('restart in the middle with three: everybody has to agree', async () => {
  const w = await room(3);
  await w.play();
  const [a, b, c] = w.all, { id } = a.session.match;
  assert.equal(b.session.rematch(), 'asked'); await w.run();
  assert.deepEqual([a.ask.place, c.ask.place], [1, 1]);
  a.session.answer(true); await w.run();
  assert.equal(a.session.match.id, id, 'one yes is not enough');
  c.session.answer(false); await w.run();
  assert.deepEqual([a.session.match.id, b.log.filter(([t]) => t === 'answer')], [id, [['answer', { yes: false, place: 2 }]]]);
  b.session.rematch(); await w.run(); a.session.answer(true); c.session.answer(true); await w.run();
  assert.notEqual(a.session.match.id, id);
  agree(w);
  const second = a.session.match.id;
  b.session.rematch(); await w.run(); a.session.answer(false); await w.run();
  assert.deepEqual([a.session.match.id, c.ask], [second, null], 'a no takes the question away from everybody');
});

test('a move that was still on its way when the others went on without that seat is void: it was meant for the table from before', async () => {
  const w = await room(3);
  await w.play('claim');
  const host = w.all.find((p) => p.session.isHost), [one, late] = w.all.filter((p) => p !== host), { id } = host.session.match;
  await claims(w, late, 0);
  w.freeze(late); await w.run(16_000);
  one.session.goOn(late.session.seat); await w.run(2000);
  await w.wake(late); await w.run(3000);
  agree(w);
  const { ver } = JSON.parse(w.shelf[host.name]['mp:room:r']).match;
  late.transport.send({ t: 'act', m: id, n: 50, v: 1, b: 1, a: { type: 'claim', i: 5 } }, { to: host.id }); await w.run();
  assert.equal(host.state.cells[5], null, 'made on the table from before');
  late.transport.send({ t: 'act', m: id, n: 51, v: ver, b: 1, a: { type: 'claim', i: 6 } }, { to: host.id }); await w.run();
  assert.equal(host.state.cells[6], late.session.seat, 'and this one on the table of now');
});

test('a device whose clock is minutes ahead does not take the seat back when the newer page is refreshed', async () => {
  const w = await room(0), store = memoryStorage(), ana = w.come('Ana', { skew: 300_000 }), ben = w.come('Ben');
  await w.run(4000); await w.play(); await w.run(60_000);
  const nobody = { name: '', color: null, flag: null };
  let phone = w.open('Phone', { storage: store, pid: 'phone', profile: nobody }); await w.run(4000);
  phone.session.claimSeat(ana.session.seat); await w.run(4000);
  assert.deepEqual([phases(ana, ben, phone), seats(phone)], [['moved', 'connected', 'connected'], [0]]);
  const { pid } = phone.session;
  for (const pause of [500, 20_000]) {
    w.close(phone); await w.run(pause);
    phone = w.open('Phone', { storage: store, pid, profile: nobody }); await w.run(20_000);
    assert.deepEqual([phases(ana, ben, phone), seats(phone)], [['moved', 'connected', 'connected'], [0]], `refreshed for ${pause} ms`);
  }
});

test('two are missing from a match of three, and somebody unknown comes in: they say who they are', async () => {
  const w = await room(4);
  await w.play();
  const [a, b, c, d] = w.all;
  w.close(b); w.close(c); await w.run(20_000);
  const who = w.open('Zoe', { pid: 'zoe' });
  await w.run(5000);
  assert.equal(who.session.status.phase, 'choose');
  assert.deepEqual(who.session.offer.seats.map((s) => [s.seat, s.name]), [[1, 'Ben'], [2, 'Cem']]);
  who.session.sit(2); await w.run(3000);
  agree(w);
  assert.deepEqual([who.session.seat, names(a), who.session.partnerOnline], [2, ['Ana', 'Ben', 'Zoe', 'Dia'], true]);
  await claims(w, who, 6);
  assert.equal(d.state.cells[6], 2);
});

test('somebody on the bench takes the seat of whoever is gone', async () => {
  const w = await room(3);
  await w.play();
  const [a, b, c] = w.all, dia = w.come('Dia');
  await w.run(3000);
  assert.equal(dia.session.seat, null);
  dia.session.sit(1); await w.run();
  assert.equal(dia.session.seat, null, 'Ben is here');
  w.close(b, false); await w.run(15_000);
  dia.session.sit(1); await w.run();
  agree(w);
  assert.deepEqual([seats(a, dia, c), a.session.players.map((p) => p.name)], [[0, 1, 2], ['Ana', 'Dia', 'Cem']]);
  await claims(w, dia, 7);
  assert.equal(c.state.cells[7], 1);
  const back = w.come('Ben'); await w.run(4000);
  assert.deepEqual([back.session.place, back.session.seat], [1, null], 'when he is back he watches');
  agree(w);
});

test('somebody opens the link while two play a game for two: nothing at all happens on their screens', async () => {
  for (const [game, phones] of [['duo', false], ['secret', true]]) {
    const w = world(), all = ['Ana', 'Ben'].map((name, i) => w.open(name, { storage: memoryStorage(), wanted: i, phone: phones }));
    await w.run(4000);
    const host = all.find((p) => p.session.isHost);
    host.session.pick(game); host.session.start(); await w.run(2000);
    const seen = () => all.map((p) => [p.updates.length, p.mounts.length, p.session.seat, p.session.isHost, p.notices.length]), before = seen();
    for (const p of all) p.log.length = 0;
    const cem = w.open('Cem'); await w.run(5000);
    const dia = w.open('nobody', { profile: { name: '', color: null, flag: null } }); await w.run(5000);
    assert.deepEqual(seen(), before);
    assert.deepEqual(all.map((p) => p.log), [0, 1].map(() => [['joined', { place: 2, name: 'Cem' }], ['joined', { place: 3, name: 'Player 4' }]]));
    assert.deepEqual([cem.session.seat, dia.session.seat, cem.session.match.game, cem.session.players.map((p) => p.name)], [null, null, game, ['Ana', 'Ben']]);
    const [turn] = all.filter((p) => game === 'duo' || p.state.turn === p.session.seat), n = turn.updates.length;
    turn.session.dispatch(game === 'duo' ? { type: 'claim', i: 0 } : { type: 'play', i: 0 }); await w.run(300);
    assert.ok(turn.updates.length > n, 'and they play on');
    w.close(cem, false); dia.session.leave(); await w.run(20_000);
    assert.deepEqual(all.map((p) => [p.mounts.length, p.session.partnerOnline]), [[1, true], [1, true]]);
  }
});

test('a friend clicks the link while his phone is asleep: his seat stays his, unless the friend takes it', async () => {
  for (const name of ['Cem', '']) {
    const w = await room(1);
    w.all.push(w.come('Ben', { phone: true })); await w.run(4000);
    await w.play();
    const [ana, ben] = w.all;
    await claims(w, ben, 1);
    w.freeze(ben); await w.run(30_000);
    const cem = w.open('Cem', { profile: { name, color: null, flag: null } }); await w.run(10_000);
    assert.deepEqual([cem.session.seat, cem.session.players.map((p) => p.connected)], [null, [true, false]]);
    await w.wake(ben); await w.run(3000);
    agree(w);
    assert.deepEqual(seats(ana, ben, cem), [0, 1, null]);
    // He sleeps again, and this time the friend plays on for him. Without a name of their own they are him, in another browser
    w.freeze(ben); await w.run(30_000);
    cem.session.sit(1); await w.run(2000);
    assert.deepEqual([cem.session.seat, cells(cem), cem.session.players[1].name], [1, '.1......', name || 'Ben']);
    await w.wake(ben); await w.run(5000);
    assert.deepEqual([ben.session.status.phase, ben.session.seat, seats(ana, cem)], [name ? 'connected' : 'moved', null, [0, 1]]);
  }
});

test('a friend without a name only watches, and a player is away: a refresh or a second tab does not make them that player', async () => {
  const nameless = { profile: { name: '', color: null, flag: null } };
  for (const second of [false, true]) {
    const w = await room(2);
    await w.play();
    const [, ben] = w.all, cem = w.come('Cem', nameless);
    await w.run(5000);
    assert.deepEqual([cem.session.place, cem.session.seat], [2, null]);
    w.close(ben, false);
    await w.run(60_000);
    if (!second) w.close(cem);
    const again = w.come('Cem', nameless);
    await w.run(30_000);
    agree(w);
    assert.deepEqual([again.session.pid, again.session.place, again.session.seat], ['Cem', 2, null]);
    if (second) assert.equal(cem.session.status.phase, 'moved');
  }
});

test('he is only refreshing, and at that moment somebody without a name comes in: they watch', async () => {
  const w = await room(2);
  await w.play();
  const [ana, ben] = w.all;
  w.close(ben); await w.run(300);
  const cem = w.open('Cem', { profile: { name: '', color: null, flag: null } }); await w.run(2500);
  assert.equal(cem.session.place, null);
  const back = w.come('Ben'); await w.run(3000);
  agree(w);
  assert.deepEqual(seats(ana, back, cem), [0, 1, null]);
  // But if he does not come back, they are him.
  const v = await room(2);
  await v.play();
  v.close(v.all[1]); await v.run(300);
  const him = v.open('Ben', { pid: 'other', profile: { name: '', color: null, flag: null } }); await v.run(9000);
  assert.deepEqual([him.session.seat, him.session.pid], [1, 'Ben']);
  // Nor does it matter that his computer did not say goodbye.
  const u = await room(2);
  await u.play();
  u.close(u.all[1], false); await u.run(300);
  const again = u.open('Ben', { pid: 'third', profile: { name: '', color: null, flag: null } }); await u.run(3000);
  assert.deepEqual([again.session.seat, again.session.place], [null, 2], 'the old page may still be there');
  await u.run(6000);
  assert.deepEqual([again.session.seat, again.session.pid, names(u.all[0])], [1, 'Ben', ['Ana', 'Ben', '-', '-']]);
  agree(u);
});

test('somebody without a name was taken for him, and he is back a moment later: he has his seat again, and they watch. It does not matter whether his old page could say goodbye', async () => {
  const nameless = { profile: { name: '', color: null, flag: null } };
  for (const phone of [false, true]) for (const back of ['refreshed', 'refreshed without a goodbye', ...(phone ? [] : ['his line works again'])]) for (const away of [9000, 14_000]) {
    const w = await room(1);
    w.all.push(w.come('Ben', { phone })); await w.run(4000);
    await w.play();
    const [ana, ben] = w.all, line = back === 'his line works again';
    await claims(w, ben, 1);
    if (line) w.online(ben, false); else w.close(ben, back === 'refreshed');
    await w.run(300);
    const cem = w.open('Cem', nameless); await w.run(away - 300);
    assert.equal(cem.session.seat, 1, 'taken for him');
    if (line) w.online(ben, true);
    const now = line ? ben : w.come('Ben', { phone }); await w.run(4000);
    agree(w);
    assert.deepEqual([seats(ana, now, cem), phases(now, cem), cem.session.place, cells(now)], [[0, 1, null], ['connected', 'connected'], 2, '.1......'], `${phone ? 'phone' : 'computer'}, ${back}, after ${away} ms`);
    await claims(w, now, 2);
    assert.equal(cells(ana), '.11.....', 'and he plays on');
  }
});

test('"open in the browser" on a phone: the old page falls silent when the new one comes in, and that is the same person. A friend who comes earlier or later is not', async () => {
  for (const [when, seat] of [[-60_000, null], [-6000, null], [-3000, 1], [0, 1], [4000, 1], [60_000, null]]) { // so long after the phone fell silent
    const w = await room(1), nameless = { profile: { name: '', color: null, flag: null } };
    w.all.push(w.come('Ben', { phone: true })); await w.run(4000);
    await w.play();
    const [ana, ben] = w.all;
    if (when > 0) { w.freeze(ben); await w.run(when); }
    const next = w.open('next', { pid: 'next', phone: true, ...nameless });
    if (when <= 0) { await w.run(-when); w.freeze(ben); }
    await w.run(20_000);
    assert.deepEqual([next.session.seat, ana.session.players[1].connected], [seat, seat === 1], `${when} ms`);
    await w.wake(ben); await w.run(4000);
    agree(w);
    assert.deepEqual([phases(ben), ben.session.seat], [[seat === 1 ? 'moved' : 'connected'], seat === 1 ? null : 1]);
  }
});

test('one person, two browsers: they know that they are the same, and the newest page has the seat, whatever their clocks say', async () => {
  for (const skew of [0, -300_000, 300_000]) {
    const w = await room(2), nameless = { name: '', color: null, flag: null };
    await w.play();
    const [ana, desk] = w.all, heard = [];
    await claims(w, desk, 1);
    w.close(desk); await w.run(60_000);
    const phone = w.open('phone', { skew, profile: nameless });
    phone.session.on('identity', (pid) => heard.push(pid));
    await w.run(6000);
    assert.deepEqual([phone.session.seat, phone.session.pid, heard, cells(phone), phone.session.players[1].name], [1, 'Ben', ['Ben'], '.1......', 'Ben']);
    // Back to the first one, the phone stays open. If its clock is ahead of the other one, he has to press "Play here".
    let last = phone, next = w.come('Ben');
    await w.run(4000);
    if (skew > 0) { assert.deepEqual(phases(phone, next), ['connected', 'moved']); const { newest } = next.session; w.close(next); next = w.come('Ben', { after: newest }); }
    // After that he presses "Play here" on the phone, and then here again.
    for (const [name, extra] of [['phone', { pid: 'Ben', skew, profile: nameless }], ['Ben', {}], ['phone', { pid: 'Ben', skew, profile: nameless }]]) {
      await w.run(4000);
      assert.deepEqual([seats(ana, next), phases(next, last), cells(next)], [[0, 1], ['connected', 'moved'], '.1......']);
      agree(w);
      const { newest } = last.session;
      w.close(last);
      [last, next] = [next, name === 'Ben' ? w.come('Ben', { after: newest }) : w.open(name, { after: newest, ...extra })];
    }
  }
});

test('"I am one of them": both old pages are still open somewhere, and the new ones take over', async () => {
  const w = await room(2), nameless = { name: '', color: null, flag: null };
  await w.play('secret');
  const [ana, ben] = w.all, view = ana.state;
  const a = w.open('ana-phone', { skew: -60_000, profile: nameless }); await w.run(3000);
  const b = w.open('ben-phone', { skew: 60_000, profile: { name: 'Benny', color: null, flag: null } }); await w.run(3000);
  assert.deepEqual([seats(a, b), names(ana)], [[null, null], ['Ana', 'Ben', 'Player 3', 'Benny']]);
  a.session.claimSeat(0);
  await w.run(4000);
  assert.deepEqual([phases(ana, a), seats(a, ben, b), names(ben)], [['moved', 'connected'], [0, 1, null], ['Ana', 'Ben', '-', 'Benny']]);
  assert.deepEqual(a.state, view, 'the same cards, and hers are still hidden');
  b.session.claimSeat(1);
  await w.run(4000);
  assert.deepEqual([phases(ana, ben, a, b), seats(a, b), names(a)], [['moved', 'moved', 'connected', 'connected'], [0, 1], ['Ana', 'Benny', '-', '-']]);
  agree(w);
  const [turn] = [a, b].filter((p) => p.state.turn === p.session.seat);
  turn.session.dispatch({ type: 'play', i: 0 }); await w.run();
  agree(w);
  assert.deepEqual([a.state.played.length, b.state.played.length], [1, 1]);
  // The phones are closed: whoever is left goes on from there.
  w.close(a); w.close(b); await w.run(20_000);
  assert.deepEqual([seats(ana, ben), ana.state.played.length], [[0, 1], 1]);
});

// ---------------------------------------------------------------- names, colours, versions, copies

test('names and looks: a wish comes true if nobody has it, and nobody looks like somebody else', async () => {
  const w = world(), look = { palette: ['red', 'green', 'blue', 'gold', 'pink'], flags: ['a', 'b', 'c', 'd', 'e'] };
  const [a, b, c] = [['', 'red', null], ['Ben', 'red', 'a'], ['Ben', null, 'a']].map(([name, color, flag], i) => w.open(`P${i}`, { ...look, wanted: i ? 1 : 0, profile: { name, color, flag } }));
  await w.run(4000);
  const seen = () => a.session.people.filter(Boolean).map((p) => [p.name, p.color, p.flag]);
  assert.deepEqual(seen(), [['Player 1', 'red', 'b'], ['Ben', 'green', 'a'], ['Ben', 'blue', 'c']]);
  c.session.setProfile({ name: 'Cem', color: 'pink', flag: 'a' }); await w.run();
  b.session.setProfile({ name: 'Ben', color: 'red', flag: 'e' }); await w.run();
  assert.deepEqual(seen(), [['Player 1', 'red', 'b'], ['Ben', 'green', 'e'], ['Cem', 'pink', 'a']]);
  agree(w);
});

test('a different version of the site in the same room: it is said, and it does no harm to the others', async () => {
  const w = await room(2);
  await w.play();
  const old = w.open('Cem', { protocol: 999 });
  await w.run(6000);
  assert.deepEqual([old.log.filter(([t]) => t === 'version').length > 0, old.session.partnerOnline], [true, false]);
  assert.equal(discord(w.all), '');
  assert.deepEqual(w.all.map((p) => p.log.filter(([t]) => t === 'version').length), [0, 0], 'whoever plays does not hear of it');
});

test('which copy counts', () => {
  const c = (at, shared) => ({ at, shared });
  assert.ok(beats(c(100, 0), c(110, 0)) && !beats(c(110, 0), c(100, 0)), 'the later one');
  assert.ok(!beats(c(100, 50), c(100, 50)), 'they are the same');
  const lines = [c(0, 0), c(100, 0), c(130, 100), c(120, 110), c(140, 110)].flatMap((x) => [-1, 0, 1, 2].map((kind) => ({ ...x, at: x.at + (x.at && kind), kind })));
  for (const x of lines) for (const y of lines) assert.ok(!(beats(x, y) && beats(y, x)), 'one of them at most');
  for (const x of lines) for (const y of lines) for (const z of lines) if (beats(x, y) && beats(y, z)) assert.ok(beats(x, z), `no circles: ${JSON.stringify([x, y, z])}`);
  assert.ok(!beats(c(105, 105), c(130, 100)), 'one alone against two');
  assert.ok(beats(c(130, 100), c(105, 105)), 'and the other way round');
  assert.ok(beats(c(100, 100), c(130, 100)), 'unless the two did nothing');
  assert.ok(!beats(c(130, 100), c(100, 100)), 'I know all that and more');
  assert.ok(beats(c(130, 50), c(110, 100)) && !beats(c(110, 100), c(130, 50)), 'played together yesterday against alone today');
  const lobby = { ...c(900, 0), kind: kindOf(null, 0) }, runs = { ...c(100, 0), kind: kindOf({ over: false }, 1) }, played = { ...lobby, kind: kindOf({ over: true }, 2) };
  assert.ok(beats(lobby, runs) && !beats(runs, lobby), 'a running match against a lobby where nobody has played yet');
  assert.ok(!beats(played, runs) && beats(runs, played), 'but they have been together and played since then');
  assert.ok(!beats(lobby, { ...runs, at: 0 }), 'a copy without a time is none');
});

test('two have played on together, and a third one alone in another match, with somebody who only watched her: when all meet, the match of the two counts, whoever runs the room then', async () => {
  for (const meet of [20, 900]) for (const first of [true, false]) for (const runs of [true, false]) {
    const w = await room(0), [one, two] = (runs ? ['Ben', 'Ana'] : ['Ana', 'Ben']).map((name) => () => w.come(name)), before = one(); // whoever came first runs the room, and whoever takes over has the higher number
    await w.run(1500);
    const after = two(), [ana, ben] = runs ? [after, before] : [before, after], what = `${meet} ms, ${first ? 'she played on in the old one' : 'she had only chosen a game'}, ${runs ? 'she' : 'he'} runs the room`;
    await w.run(4000);
    if (first) { await w.play(); await claims(w, ana, 3); } else { ana.session.pick('claim'); await w.run(); }
    w.come('Dia'); await w.run(3000);
    const apart = (on) => { for (const a of ['Ana', 'Dia']) for (const b of ['Ben', 'Cem']) w.cut({ name: a }, { name: b }, on); };
    apart(true); await w.run(12_000);
    const cem = w.come('Cem'); await w.run(3000);
    if (first) { ben.session.toLobby(); await w.run(); }
    ben.session.pick('claim'); await w.run(); cem.session.start(); await w.run();
    assert.deepEqual(seats(ben, cem).sort(), [0, 1], what);
    await claims(w, cem, 1); await claims(w, ben, 2);
    const board = cells(ben);
    if (first) await claims(w, ana, 5);
    apart(false); await w.run(15_000);
    agree(w);
    assert.deepEqual([cells(ben), cells(cem), (runs ? ana : ben).session.isHost], [board, board, true], what);
  }
});

test('a match of two that waits for them goes on when both are back, also if a friend and somebody who is new here are in the lobby by then', async () => {
  const w = await room(3), [ana, ben, cem] = w.all;
  await w.play(); ana.session.dispatch({ type: 'finish' }); await w.run(); ana.session.toLobby(); await w.run(); // they have played here before
  w.close(cem); await w.run(3000); await w.play(); await claims(w, ana, 3); await claims(w, ben, 4);
  const { id } = ana.session.match;
  w.close(ana); w.close(ben); await w.run(600_000);
  w.come('Cem'); await w.run(1000); w.come('Dia'); await w.run(60_000);
  const back = w.come('Ben'); await w.run(1000); w.come('Ana'); await w.run(8000);
  agree(w);
  assert.deepEqual([back.session.match?.id, cells(back)], [id, '...01...']);
});

test('two put their phones away in a match. Two others who come in see how the last evening ended, and close that: it is no move, so the match goes on when the phones are back', async () => {
  for (const names of [['Ana', 'Ben', 'Cem', 'Dia'], ['Dia', 'Cem', 'Ben', 'Ana']]) {
    const w = await room(0), all = [];
    for (const name of names) { all.push(w.come(name)); await w.run(2000); }
    await w.play(); all[0].session.dispatch({ type: 'finish' }); await w.run(1000);
    for (const p of all) w.close(p);
    await w.run(20 * 3_600_000);
    const two = [w.come(names[0], { phone: true })]; await w.run(2000); two.push(w.come(names[1], { phone: true })); await w.run(3000);
    two[0].session.toLobby(); await w.run(); await w.play(); await claims(w, two[0], 3); await claims(w, two[1], 4);
    const { id } = two[0].session.match;
    for (const p of two) w.freeze(p);
    await w.run(30_000);
    const late = [w.come(names[2])]; await w.run(1000); late.push(w.come(names[3])); await w.run(15_000);
    assert.equal(late[1].session.match?.over, true, 'they see yesterday');
    late[1].session.toLobby(); await w.run(1000); late[0].session.pick('duo'); await w.run(20_000);
    assert.deepEqual(late.map((p) => p.session.match), [null, null]);
    for (const p of two) { await w.wake(p); await w.run(500); }
    await w.run(8000);
    agree(w);
    assert.deepEqual([...two, ...late].map((p) => [p.session.match?.id === id, p.session.seat !== null]), [[true, true], [true, true], [true, false], [true, false]], names.join());
    assert.equal(cells(two[0]), `...${seats(...two).join('')}...`);
  }
});

test('she presses Start in the lobby, and at that moment somebody is back who is in the middle of a match with another one. The line breaks again before his copy is there: she does not begin a new one with him', async () => {
  for (const ms of [50, 2000, 3500]) {
    const w = await room(3), [ana, , cem] = w.all;
    w.cut(ana, w.all[1]); w.cut(ana, cem); await w.run(20_000);
    const host = w.all.slice(1).find((p) => p.session.isHost);
    host.session.pick('claim'); host.session.start(); await w.run(); await claims(w, cem, 2); await claims(w, w.all[1], 1);
    const { id } = cem.session.match, asks = () => w.wire.some((m) => m.from === 'Ana' && JSON.parse(m.text).t === 'pull');
    w.close(cem, false); w.close(w.all[1]);
    const ben = w.come('Ben'); await w.run(1000);
    w.cut(ana, ben, false); await w.until(asks, 5000, 5);
    assert.deepEqual([asks(), ana.session.isHost, ana.session.match], [true, true, null]);
    w.cut(ana, ben); await w.run(ms);
    ana.session.pick('duo'); ana.session.start(); await w.run(5000);
    assert.equal(ana.session.match, null, `Start after ${ms} ms`);
    w.cut(ana, ben, false); await w.run(20_000);
    agree(w);
    assert.deepEqual([ana, ben].map((p) => p.session.match?.id), [id, id], `Start after ${ms} ms`);
    assert.equal(cells(ben).replaceAll('.', '').length, 2);
  }
});

test('two go on with their match, out of reach of the others. There somebody takes the seat of one of them, who is not here: that is no move, so it does not cost the two what they have done', async () => {
  const w = await room(3), [ana, ben, cem] = w.all;
  await w.play(); await claims(w, ben, 1);
  const dia = w.come('Dia'); await w.run(3000);
  const apart = (on) => { for (const a of [ana, ben]) for (const b of [cem, dia]) w.cut(a, b, on); };
  apart(true); await w.run(12_000);
  await claims(w, ana, 2); await claims(w, ben, 3);
  dia.session.sit(ben.session.seat); await w.run(1000);
  assert.deepEqual(seats(ben, dia), [1, 1], 'on her side she plays for him');
  apart(false); await w.run(15_000);
  agree(w);
  assert.deepEqual([cells(ana), cells(cem), seats(ben, dia)], ['.101....', '.101....', [1, null]]);
});

test('copies: junk, other versions, old ones and too many', () => {
  const known = { palette: ['red'], flags: ['a'] }, gameIds = ['claim'], now = 1_700_000_000_000, day = 24 * 3600 * 1000;
  const clean = (raw) => cleanCopy(raw, { protocol: 7, gameIds, known, now });
  for (const junk of [null, 5, 'x', [], {}, { at: 'x' }, { at: -1 }, { at: 1.5 }]) assert.equal(clean(junk), null);
  const state = DEFS.claim.logic.setup({ seed: 's', options: { size: 4 }, startingSeat: 0 });
  const match = { id: 'm', game: 'claim', options: {}, round: 1, startingSeat: 0, seats: [0, 2], ver: 3, state, done: [['p', 4], ['q', 'x']] }, people = [{ pid: 'a' }, null, { pid: 'b' }];
  assert.deepEqual(clean({ at: 5, protocol: 7, people, match }).match.seats, [0, 2]);
  assert.deepEqual([...clean({ at: 5, protocol: 7, people, match }).match.done], [['p', 4]]);
  assert.equal(clean({ at: 5, protocol: 6, people, match }).match, null);
  for (const [who, over, at] of [[[{ pid: 'a' }], false, 0], [[{ pid: 'a' }], true, 5], [undefined, false, 0]]) assert.deepEqual([clean({ at: 5, protocol: 7, people: who, match: { ...match, over } }).at], [at], 'a match that goes on has somebody on every seat');
  for (const bad of [{ seats: [] }, { seats: [4] }, { seats: [0, 0] }, { seats: [0, 7] }, { game: 'evil' }, { state: 5 }, { id: '' }, { ver: -1 }]) assert.equal(clean({ at: 5, protocol: 7, people, match: { ...match, ...bad } }).match, null, JSON.stringify(bad));
  assert.ok(clean({ at: 9e15, protocol: 7 }).at <= now + day, 'a clock that is years ahead');
  const s = memoryStorage(), shelf = createShelf(s, 'r');
  shelf.write({ at: 10, protocol: 7, x: 1 }); shelf.write({ at: 9, protocol: 7, x: 2 });
  assert.equal(shelf.read().x, 1, 'an older copy does not replace a newer one');
  shelf.write({ at: 9, protocol: 8, x: 3 });
  assert.equal(shelf.read().x, 3, 'unless that one is of another version');
  for (let i = 0; i < 20; i++) s.setItem(`mp:room:${i}`, JSON.stringify({ at: 1, kept: now - i * 1000 }));
  s.setItem('mp:room:old', JSON.stringify({ at: 1, kept: now - 40 * day })); s.setItem('mp:room:bad', '{'); s.setItem('else', 'x');
  purgeCopies(s, now);
  assert.equal(Object.keys(s).filter((k) => k.startsWith('mp:room:')).length, 12);
  assert.ok(s.getItem('mp:room:0') && !s.getItem('mp:room:old') && !s.getItem('mp:room:bad') && s.getItem('else'));
  // Hidden cards are not there for everybody to read. A plain state is understood, too.
  shelf.write({ at: 11, protocol: 8, match: { state: { hands: [['ruby']] } } }, true);
  assert.ok(!/hands|ruby/.test(s.getItem('mp:room:r')));
  assert.deepEqual(shelf.read(), { at: 11, protocol: 8, match: { state: { hands: [['ruby']] } } });
  s.setItem('mp:room:r', '{"at":12,"match":{"state":{"a":1}}}');
  assert.deepEqual(shelf.read().match.state, { a: 1 });
  s.setItem('mp:room:r', '{"at":12,"match":{"state":"junk"}}');
  assert.equal(shelf.read(), null);
  shelf.clear();
  shelf.write({ at: 20, protocol: 3, who: 'ana' });
  assert.deepEqual([shelf.at(3), shelf.at(4), shelf.at(3, 'ana'), shelf.at(3, 'ben')], [20, 0, 20, 0], 'how new, for which version, and whose');
  shelf.clear();
  for (const [copy, stays] of [[{ at: 5, kind: 2 }, 5], [{ at: 9, shared: 9, kind: -1 }, 5], [{ at: 6, kind: 0 }, 6], [{ at: 7, kind: 1 }, 7], [{ at: 6, shared: 4, kind: 1 }, 6], [{ at: 8, shared: 3, kind: 1 }, 6]]) {
    const { at, shared = 0, kind } = copy;
    shelf.write({ at, protocol: 3, who: 'ana', shared, kind });
    assert.equal(shelf.at(3), stays, `${JSON.stringify(copy)}: first of all that they have played, then what two have shared, then the time`);
  }
  for (const list of [[[10, 2, 2], [8, 9, 0], 10], [[8, 9, 0], [10, 2, 2], 10], [[10, 2, 2], [12, 9, 0], 12], [[10, 2, 2], [8, 9, 1], 8], [[8, 9, 1], [10, 2, 2], 8]]) {
    shelf.clear();
    for (const [at, shared, kind] of list.slice(0, 2)) shelf.write({ at, protocol: 3, who: 'ana', shared, kind });
    assert.equal(shelf.at(3), list[2], `${JSON.stringify(list)}: a match of one gives way to a match of several, and to what others have done since`);
  }
  createShelf(noStorage, 'r').write({ at: 1 });
  assert.deepEqual([createShelf(noStorage, 'r').read(), createShelf(noStorage, 'r').at(3)], [null, 0]);
});

test('people from somebody else: junk is nobody, and everybody is there once', () => {
  const known = { palette: ['red', 'blue'], flags: ['a', 'b'] };
  assert.deepEqual(cleanPeople('x', known), [null, null, null, null]);
  const list = cleanPeople([{ pid: 'p', name: '  <b>A\u0000na\u202e  ', color: 'url(x)', flag: 'zz', since: -3, page: 'q' }, { pid: 'p' }, 7, { name: 'no id' }, { pid: 'fifth' }], known);
  assert.deepEqual(list.map((x) => x?.pid ?? null), ['p', null, null, null]);
  assert.deepEqual([list[0].name, list[0].color, list[0].flag, list[0].since], ['<b>Ana', null, null, 0]);
  dress(list, known);
  assert.deepEqual([list[0].color, list[0].flag], ['red', 'a']);
});

// ---------------------------------------------------------------- the clock of the room

test('the clock of the room goes on when another page takes over in the middle of a move, and everybody has the same time: in a race that decides who was first', async () => {
  const ways = { 'Ana,Ben': 40, 'Ana,Cem': 90, 'Ana,Dia': 8, 'Ben,Cem': 170, 'Ben,Dia': 40, 'Cem,Dia': 90 };
  for (const skew of [{}, { Ana: 3_600_000, Ben: -70_000 }]) {
    for (let k = 0; k < 6; k++) {
      const w = await room(0, { lag: () => { const { from, to } = w.wire.at(-1); return ways[[from, to].sort()]; } });
      for (const name of NAMES) { w.come(name, { skew: skew[name] ?? 0 }); await w.run(1500); }
      w.all = [...w.pages]; await w.play(); await w.run(2000);
      for (let i = 0; i < 6; i++) {
        const host = [...w.pages].find((p) => p.session.isHost), start = host.session.now() - w.time;
        [...w.pages].find((p) => p !== host).session.dispatch({ type: 'claim', i }); await w.run((k * 37) % 200);
        w.close(host, k % 2 === 0); await w.run(12_000); w.come(host.name, { skew: skew[host.name] ?? 0 }); await w.run(6000);
        for (const p of w.pages) assert.ok(Math.abs(p.session.now() - w.time - start) <= 2, `try ${k}, handover ${i + 1}: ${p.name} is ${p.session.now() - w.time - start} ms off`);
      }
    }
  }
});

test('two who were out of reach of each other go by one clock again, although one of theirs is an hour ahead', async () => {
  const w = await room(0);
  w.all.push(w.come('Ana')); await w.run(1500); w.all.push(w.come('Ben', { skew: 3_600_000 })); await w.run(3000);
  await w.play();
  const [ana, ben] = w.all;
  w.cut(ana, ben); await w.run(20_000);
  await claims(w, ben, 3); await w.run(5000); await claims(w, ana, 4);
  w.cut(ana, ben, false); await w.run(8000);
  agree(w);
  assert.ok(Math.abs(ana.session.now() - ben.session.now()) <= 60, `${ana.session.now() - ben.session.now()} ms`);
  assert.ok(Math.abs(ana.session.now() - ana.state.at) < 60_000, 'and the times in the state are by the same one');
});

// ---------------------------------------------------------------- a click counts

const never = () => new Promise(() => {});

test('Start, pressed while the connection is gone for a moment, counts as soon as it is back', async () => {
  const w = await room(3), [, ben] = roles(w);
  w.online(ben, false); await w.run(8000);
  assert.ok(!ben.session.partnerOnline);
  ben.session.pick('secret'); ben.session.start(); await w.run(500);
  w.online(ben, true); await w.run(3000);
  agree(w);
  assert.deepEqual(w.all.map((p) => p.session.match?.game), ['secret', 'secret', 'secret']);
});

test('the phone of whoever runs the room sleeps for a moment. What somebody chooses meanwhile, or that they press Start, counts when it is awake again', async () => {
  for (const asleep of [2000, 8000, 9500, 30_000]) for (const starts of [false, true]) {
    const w = await room(3), [host, ben] = roles(w);
    w.freeze(host); await w.run(asleep);
    ben.session.pick('secret');
    if (starts) ben.session.start();
    await w.run(300); await w.wake(host); await w.run(4000);
    agree(w);
    assert.deepEqual(w.all.map((p) => (starts ? p.session.match?.game : p.session.lobby.game)), ['secret', 'secret', 'secret'], `${starts ? 'Start' : 'a game'} after ${asleep} ms`);
  }
});

test('Start, and whoever runs the room vanishes while the game is loading: the next one goes on with it', async () => {
  for (const bye of [true, false]) {
    const w = await room(0);
    for (const name of ['Ana', 'Ben', 'Cem']) { w.all.push(w.come(name, name === 'Ana' ? { loadGame: never } : {})); await w.run(1500); }
    const [host, ben] = roles(w);
    assert.equal(host.name, 'Ana');
    ben.session.pick('secret'); ben.session.start(); await w.run(500);
    assert.deepEqual(w.all.map((p) => [p.session.lobby.starting, p.session.match]), w.all.map(() => [true, null]));
    w.close(host, bye); await w.run(14_000);
    agree(w);
    assert.deepEqual([...w.pages].map((p) => p.session.match?.game), ['secret', 'secret'], bye ? 'it was closed' : 'it crashed');
  }
});

test('nobody waits for ever: a game that does not load, or somebody who does not come back, and Start is there again', async () => {
  const w = await room(0);
  for (const name of ['Ana', 'Ben']) { w.all.push(w.come(name, { loadGame: async () => { throw new Error('offline'); } })); await w.run(1500); }
  await w.run(1500);
  w.all[1].session.start(); await w.run(1000);
  assert.deepEqual(w.all.map((p) => [p.session.lobby.starting, p.log.filter(([type]) => type === 'notice').length]), [[false, 1], [false, 1]]);
  const v = await room(0);
  for (const name of ['Ana', 'Ben']) { v.all.push(v.come(name, name === 'Ana' ? { loadGame: never } : {})); await v.run(1500); }
  await v.run(1500);
  const [ana, ben] = v.all;
  ben.session.start(); await v.run(500); v.close(ana, false); await v.run(12_000);
  assert.deepEqual([ben.session.isHost, ben.session.lobby.starting, ben.session.match], [true, true, null], 'perhaps Ana comes back in a moment');
  await v.run(6000);
  assert.equal(ben.session.lobby.starting, false);
  v.come('Ana'); await v.run(5000);
  agree(v);
  assert.equal(ben.session.match, null, 'by now that is an old wish');
});

test('Start means the game that was on the screen, also when somebody else picks another one at that moment', async () => {
  const w = await room(2), [ana, ben] = roles(w);
  assert.equal(ben.session.lobby.game, 'claim');
  ben.session.start(); ana.session.pick('secret'); await w.run(1000);
  agree(w);
  assert.equal(ana.session.match.game, 'claim');
});

test('a match that has just begun is not lost when the page that began it is out of reach at that moment', async () => {
  const w = await room(3), [host, ben, cem] = roles(w), begun = new Set();
  for (const p of w.all) p.session.on('match', (m) => { if (m) begun.add(m.id); });
  host.session.on('match', (m) => { if (m && !host.frozen && begun.size === 1) w.freeze(host); });
  ben.session.start(); await w.run(200);
  assert.deepEqual([host.frozen, ben.session.match, cem.session.match], [true, null, null], 'nobody has heard of it');
  await w.run(1500); w.freeze(ben); await w.run(9000); await w.wake(ben); await w.run(200); await w.wake(host); await w.run(15_000);
  agree(w);
  assert.ok(ben.session.match && begun.has(ben.session.match.id));
});

test('an old request to run the room is ignored: somebody else does by now', async () => {
  const w = await room(3), [host, ben, cem] = roles(w);
  ben.fire('message', { t: 'lead', term: 0 }, cem.id); await w.run(2000);
  assert.deepEqual([host.session.isHost, ben.session.isHost], [true, false]);
  agree(w);
});

test('one click on Start in a room where everything hangs: it starts, whoever runs the room by then', async () => {
  for (const seed of [253, 284, 377, 467, 519, 558, 560, 856, 1312, 1368, 1450, 1597, 3368, 4227, 8256, 18_983, ...Array.from({ length: 150 }, (_, i) => i + 1)]) assert.equal(await click(seed), '', `node tests/unit/storm.mjs ${seed} ${seed} click`);
});

test('an old tab that was asleep looks at what its browser has stored since then: another tab may have gone on, and be closed by now', async () => {
  for (const alone of [true, false]) {
    const w = await room(2), [ana, ben] = w.all;
    w.freeze(ana); await w.run(200_000);
    const again = w.come('Ana'); await w.run(4000);
    ben.session.pick('claim'); ben.session.start(); await w.run(500);
    await claims(w, again, 5); await claims(w, ben, 6);
    const { id } = again.session.match;
    w.close(again); await w.run(1000); w.close(ben); await w.run(60_000);
    await w.wake(ana); await w.run(1000);
    if (!alone) { w.shelf.Ben = memoryStorage(); w.come('Ben'); }
    await w.run(12_000);
    agree(w);
    assert.deepEqual([ana.session.match?.id, cells(ana)], [id, '.....01.'], alone ? 'nobody else is there' : 'and it brings the match along');
  }
});

test('four at one computer, in the same browser: when whoever runs the room leaves on purpose, the others play on', async () => {
  const one = memoryStorage();
  for (const again of [false, true]) {
    const w = await room(0);
    for (const name of NAMES) { w.all.push(w.open(name, { storage: one, wanted: name === 'Ana' ? 0 : 1 })); await w.run(1500); }
    await w.run(3000); await w.play('secret');
    const { id } = w.all[0].session.match;
    if (again) { const cem = w.all[2]; w.close(cem); await w.run(1000); w.all[2] = w.open('Cem', { storage: one }); await w.run(3000); }
    for (let left = 3; left >= 2; left--) {
      const host = [...w.pages].find((p) => p.session.isHost);
      host.session.leave(); await w.run(4000);
      agree(w);
      assert.deepEqual([...w.pages].map((p) => p.session.match?.id), Array(left).fill(id), `${left} play on`);
    }
    for (const p of [...w.pages]) w.close(p);
    one.removeItem('mp:room:r');
  }
});

test('the server refuses the game when a page opens: the match is not lost, neither in the storage nor for the friend', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const first of ['Ana', 'Ben']) {
    const w = await room(2), broken = { on: true }, load = async (id) => { if (broken.on) throw new Error('offline'); return DEFS[id]; };
    await w.play('secret');
    const { id } = w.all[0].session.match;
    for (const p of w.all) w.close(p);
    await w.run(60_000);
    const ana = w.come('Ana', { loadGame: load }); await w.run(5000);
    assert.deepEqual([ana.session.match, ana.log.filter(([type]) => type === 'notice').length], [null, 1]);
    if (first === 'Ana') { // she tries again later
      w.close(ana); broken.on = false;
      const later = w.come('Ana', { loadGame: load }); await w.run(5000);
      assert.equal(later.session.match?.id, id, 'it is still in her storage');
      continue;
    }
    const ben = w.come('Ben'); await w.run(8000);
    assert.deepEqual([ben.session.match?.id, ben.session.isHost], [id, true], 'whoever has the game runs the room');
    broken.on = false; ana.session.resync(); await w.run(3000);
    agree(w);
    assert.equal(ana.session.match?.id, id);
  }
});

test('the server refuses the game, and somebody else comes in: their lobby does not mean that the match is over', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const back of ['Ana', 'Ben']) {
    const w = await room(2), broken = { on: true }, load = async (id) => { if (broken.on) throw new Error('offline'); return DEFS[id]; };
    await w.play('secret');
    const { id } = w.all[0].session.match;
    for (const p of w.all) w.close(p);
    await w.run(60_000);
    const ana = w.come('Ana', { loadGame: load }); await w.run(5000);
    const cem = w.come('Cem'); await w.run(5000);
    agree(w);
    assert.deepEqual([ana.session.match, cem.session.match], [null, null]);
    broken.on = false;
    if (back === 'Ana') { w.close(ana); await w.run(500); }
    const later = w.come(back, back === 'Ana' ? { loadGame: load } : {}); await w.run(8000);
    agree(w);
    assert.deepEqual([later.session.match?.id, cem.session.match?.id], [id, id], back === 'Ana' ? 'she refreshes, and it is there' : 'Ben still has it');
  }
});

test('whoever runs the room cannot load the game of a friend who comes back: the friend runs it then, and nobody loses the match', async (t) => {
  t.mock.method(console, 'error', () => {});
  const w = await room(2), broken = { on: true };
  await w.play('secret');
  const { id } = w.all[0].session.match;
  for (const p of w.all) w.close(p);
  await w.run(60_000);
  w.shelf.Ben = memoryStorage(); // another browser
  const ben = w.come('Ben', { loadGame: async (id) => { if (broken.on) throw new Error('offline'); return DEFS[id]; } }); await w.run(5000);
  const cem = w.come('Cem'); await w.run(20_000);
  assert.ok(ben.session.isHost);
  const ana = w.come('Ana'); await w.run(12_000);
  assert.deepEqual([ana, cem].map((p) => p.session.match?.id), [id, id]);
  assert.ok(!ben.session.isHost);
  broken.on = false; ben.session.resync(); await w.run(8000);
  agree(w);
  assert.equal(ben.session.match?.id, id);
});

test('an action that did nothing is not done later either, when somebody else runs the room', async () => {
  for (const before of [0, 1, 2]) {
    const w = await room(3), [host] = roles(w), onTurn = () => w.all.find((p) => p.session.seat === p.state.turn), play = async (p) => { p.session.dispatch({ type: 'play', i: 0 }); await w.run(400); };
    await w.play('secret');
    for (let k = 0; k < before; k++) await play(onTurn());
    for (const p of w.all) if (p !== onTurn()) await play(p); // it is not their turn, so nothing happens
    await play(onTurn());
    assert.deepEqual(w.all.map((p) => p.state.played.length), w.all.map(() => before + 1));
    w.online(host, false); await w.run(12_000); w.online(host, true); await w.run(8000);
    agree(w);
    assert.deepEqual(w.all.map((p) => p.state.played.length), w.all.map(() => before + 1), `after ${before} moves`);
  }
});

test('one of two leaves on purpose while others are just coming back: that ends the match, whoever ran the room', async () => {
  for (const seed of [294, 475, 738, 975, 1033, 1216, 1394, 2230, 2261, 2279, 2839, 3648, ...Array.from({ length: 150 }, (_, i) => i + 1)]) assert.equal(await leave(seed), '', `node tests/unit/storm.mjs ${seed} ${seed} leave`);
});

// Every number stands for a room that has once gone wrong.
const FIRST = (n) => Array.from({ length: n }, (_, i) => i + 1);

test('random lives of a room in which nobody ends a match: whatever happened, when all are back it is there, with all that two of them have seen together', async (t) => {
  t.mock.method(console, 'warn', () => {});
  for (const seed of [
    137, 160, 275, 390, 572, 586, 690, 707, 1099, 1249, 1337, 1574, 1645, 3510, 3619, 4976, 8465, 10_279, 14_469, 14_581, 16_651, 26_289, 29_602, 30_358, 31_498, 36_338, 42_598, 56_216, 74_957, ...FIRST(120),
  ]) assert.equal(await storm(seed, { peace: true }), '', `node tests/unit/storm.mjs ${seed} ${seed} peace`);
});

test('the same with phones that sleep for up to ten minutes while the others go on without them, and somebody taps as soon as one of them is awake', async (t) => {
  t.mock.method(console, 'warn', () => {});
  for (const seed of [302, 749, 1006, 1307, 1463, 1963, 2101, 2463, 2535, 3559, 3652, 3857, 4609, 4631, 4986, 5295, 5776, 6098, 9467, 9714, 10_638, ...FIRST(120)]) assert.equal(await storm(seed, { peace: true, sleepy: true }), '', `node tests/unit/storm.mjs ${seed} ${seed} sleep`);
});

test('the same with a slow or broken line, over which the games take long to load, or do not load at first', async (t) => {
  t.mock.method(console, 'warn', () => {});
  t.mock.method(console, 'error', () => {});
  for (const seed of [315, 320, 390, 403, 414, 424, 630, 780, 896, 1449, 1500, 1610, 1845, 1927, 2116, 2283, 2600, 2984, 8800, 8981, ...FIRST(100)]) assert.equal(await storm(seed, { peace: true, slowly: true }), '', `node tests/unit/storm.mjs ${seed} ${seed} slow`);
});

test('random lives of a room: whatever happened, in the end everybody agrees', async (t) => {
  t.mock.method(console, 'warn', () => {});
  for (const seed of [
    33, 212, 483, 493, 529, 574, 648, 741, 910, 1202, 1312, 1461, 2166, 2216, 2459, 2839, 2936, 3048, 3229, 3538, 4478, 4552, 4794, 4924, 4956, 5139, 5758,
    21_489, 24_462, 28_697, 35_654, 39_550, 44_876, 46_074, 58_884, 60_540, 161_771, 165_178, 168_457, ...FIRST(150),
  ]) assert.equal(await storm(seed), '', `node tests/unit/storm.mjs ${seed}`);
});
