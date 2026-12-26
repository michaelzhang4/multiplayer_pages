// Reactions, stickers and chat between two to four pages: real streams over links with virtual time, which refuse packets that are too large for a relay.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createStream } from '../../js/core/net/stream.js';
import { LIMITS, dataUrl, readPicture, toBase64 } from '../../js/core/picture.js';
import { PIECE, TEXT_MAX, createTalk, tidy } from '../../js/core/talk.js';
import { gif } from '../fixtures/gif.mjs';

const PACKET = 50_000; // characters. After a loss the stream sends up to 48,000 at once, and the public relays take that
const breathe = async () => { for (let i = 0; i < 8; i++) await null; };

function memory() {
  const map = new Map();
  const store = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => { map.set(k, String(v)); }, removeItem: (k) => { map.delete(k); } };
  // Object.keys() gives the keys, as in a browser.
  return new Proxy(store, { ownKeys: () => [...map.keys()], getOwnPropertyDescriptor: (_, k) => (map.has(k) ? { enumerable: true, configurable: true, value: map.get(k) } : undefined), get: (o, k) => (k === 'map' ? map : o[k]) });
}

const NAMES = ['Ana', 'Ben', 'Cem', 'Dia'];

/** `people` pages, each with a link to each other one. Whoever is not `here` has no page open. */
function world({ people = 2, lag = 60, limit = PACKET, stores = NAMES.map(memory) } = {}) {
  let time = 1000, order = 0, timers = [];
  const later = (fn, ms) => { const t = { at: time + ms, order: order++, fn }; timers.push(t); return t; };
  const cancel = (t) => { timers = timers.filter((x) => x !== t); };
  const all = [...Array(people).keys()], here = new Set(), gone = new Set(), streams = new Map(); // "from to" -> stream
  const w = { up: false, lose: () => false, packets: [], told: [], stores, get time() { return time; } };

  function page(place, room = 'r1') {
    const subs = {}, side = { place, seen: [], news: 0, chats: 0 };
    side.session = {
      place, room, pid: `p${place}`,
      get people() { return NAMES.map((name, i) => (i < people && (i === place || w.met) ? { place: i, name, me: i === place, connected: i === place || linked(place, i), left: gone.has(i) } : null)); },
      get partnerOnline() { return all.some((i) => i !== place && linked(place, i)); },
      on(type, fn) { (subs[type] ??= new Set()).add(fn); return () => subs[type].delete(fn); },
      tell(k, p, to) {
        w.told.push({ place, k, p, to });
        for (const i of to === undefined ? all : [to]) if (i !== place && linked(place, i)) streams.get(`${place} ${i}`)?.send({ k, p });
      },
    };
    side.fire = (type, ...v) => { for (const fn of [...(subs[type] ?? [])]) fn(...v); };
    side.listeners = () => Object.values(subs).reduce((n, s) => n + s.size, 0);
    side.talk = createTalk({ session: side.session, storage: stores[place], clock: () => time, later, cancel });
    side.talk.on('react', (e) => side.seen.push(e));
    side.talk.on('sticker', (e) => side.seen.push(e));
    side.talk.on('chat', ({ news }) => { side.chats++; side.news += news; });
    side.got = () => side.seen.filter((e) => e.place !== place);
    return side;
  }
  const linked = (a, b) => w.up && here.has(a) && here.has(b);
  const pages = w.pages = all.map((i) => page(i));

  function connect(a, b) {
    for (const [from, to] of [[a, b], [b, a]]) {
      const key = `${from} ${to}`;
      streams.get(key)?.close();
      const stream = createStream({
        rto: () => 600, now: () => time, setTimer: later, clearTimer: cancel,
        deliver: (m) => pages[from].fire('tell', m.k, m.p, to),
        transmit(packet) {
          w.packets.push({ place: from, at: time, size: packet.length });
          if (!linked(from, to) || packet.length > limit || w.lose(packet, from, to)) return;
          const m = JSON.parse(packet), other = streams.get(`${to} ${from}`);
          later(() => { if (streams.get(key) === stream && streams.get(`${to} ${from}`) === other) { if (m.t === 'a') other.onAck(m.a, !!m.g); else other.onData(m); } }, lag);
        },
      });
      streams.set(key, stream);
    }
  }
  /** These people have opened a page: new streams, and everybody hears of everybody who is new. */
  w.meet = (...who) => {
    const fresh = who.length ? who : all;
    w.met = true;
    for (const i of fresh) { here.add(i); gone.delete(i); }
    w.online(true);
    for (const a of here) for (const b of here) if (a < b && (fresh.includes(a) || fresh.includes(b))) connect(a, b);
    for (const a of here) for (const b of here) if (a !== b && (fresh.includes(a) || fresh.includes(b))) pages[a].fire('joined', { place: b, name: NAMES[b] });
  };
  w.online = (on) => { w.up = on; for (const p of pages) p.fire('status'); };
  w.away = (place) => { here.delete(place); for (const p of pages) p.fire('players'); };
  w.leave = (place) => { here.delete(place); gone.add(place); for (const p of pages) if (p.place !== place) { p.fire('left', { place, name: NAMES[place] }); p.fire('players'); } };
  w.reload = (place, room) => { pages[place].talk.close(); for (const [key, s] of streams) if (key.split(' ').includes(String(place))) s.close(); pages[place] = page(place, room); };
  w.run = async (ms) => {
    const end = time + ms;
    for (;;) {
      await breathe();
      const next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at || a.order - b.order)[0];
      if (!next) break;
      cancel(next);
      time = next.at;
      next.fn();
    }
    time = end;
  };
  w.count = (k, place) => w.told.filter((m) => m.k === k && (place === undefined || m.place === place)).length;
  return w;
}

const file = (name) => new Uint8Array(readFileSync(new URL(`../fixtures/${name}`, import.meta.url)));
const asSticker = (id, bytes) => { const p = readPicture(bytes); return { id, type: p.type, bytes: p.bytes, moving: p.frames > 1 }; };
const small = (id = 'small') => asSticker(id, file('moving.webp'));
const chat = (side) => side.talk.log.map((m) => m.text);

// ---------------------------------------------------------------- reactions

test('a reaction shows on both sides, and only an emoji is one', async () => {
  const w = world(), [ana, ben] = w.pages;
  w.meet();
  ana.talk.react('😛');
  ana.talk.react('<b>'); ana.talk.react('hello');
  await w.run(200);
  assert.deepEqual(ana.seen, [{ place: 0, emoji: '😛' }]);
  assert.deepEqual(ben.seen, [{ place: 0, emoji: '😛' }]);
  for (const p of ['<img src=x>', 'text', '😛😛', '', null, 3, {}, ['😛'], '😛'.repeat(9999)]) ana.session.tell('react', p);
  for (const k of ['__proto__', 'constructor', 'toString', 'nothing', '']) ana.session.tell(k, { id: 'abcd' });
  await w.run(200);
  assert.equal(ben.seen.length, 1);
});

// ---------------------------------------------------------------- stickers

test('a sticker of the largest size arrives whole through a relay, one small piece at a time', async () => {
  const w = world({ lag: 80 }), [ana, ben] = w.pages, big = asSticker('largest', gif({ width: 300, height: 290, frames: 5 }));
  assert.ok(big.bytes.length > LIMITS.bytes * .9 && big.bytes.length <= LIMITS.bytes, `${big.bytes.length} bytes`);
  w.meet();
  await w.run(100);
  const from = w.time;
  ana.talk.sticker(big);
  while (!ben.seen.length && w.time - from < 60_000) await w.run(100);
  assert.deepEqual(ben.got(), [{ place: 0, url: dataUrl(big), moving: true }]);
  assert.ok(w.time - from < 8000, `took ${w.time - from} ms`);
  const sizes = w.packets.map((p) => p.size);
  assert.ok(Math.max(...sizes) < PIECE + 400, `largest packet: ${Math.max(...sizes)}`);
  assert.equal(w.count('piece'), Math.ceil(toBase64(big.bytes).length / PIECE));
  let most = 0; // never more than a few on their way, so a move of the game is not held up behind the rest
  for (const { at } of w.packets) most = Math.max(most, w.packets.filter((p) => p.size > 1000 && p.at > at - 80 && p.at <= at).length);
  assert.ok(most <= 4, `${most} pieces within one trip`);
});

test('it is sent once, after that a short word is enough; a page that was opened anew gets it again', async () => {
  const w = world(), [ana] = w.pages;
  w.meet();
  for (let i = 0; i < 5; i++) { ana.talk.sticker(small()); await w.run(1000); }
  assert.equal(w.pages[1].got().length, 5);
  assert.equal(new Set(w.pages[1].got().map((e) => e.url)).size, 1);
  assert.equal(w.count('piece'), 1);
  assert.equal(w.count('sticker'), 5);

  w.reload(1);
  w.meet();
  ana.talk.sticker(small());
  await w.run(1000);
  assert.equal(w.pages[1].got().length, 1);
  assert.equal(w.count('piece'), 2);
});

test('packets that get lost only cost time', async () => {
  const w = world(), [ana, ben] = w.pages, big = asSticker('large', gif({ width: 200, height: 200, frames: 4 }));
  let n = 0;
  w.lose = () => ++n % 4 === 0;
  w.meet();
  ana.talk.sticker(big);
  ana.talk.say('On its way');
  await w.run(25_000);
  assert.equal(ben.got()[0]?.url, dataUrl(big));
  assert.deepEqual(chat(ben), ['On its way']);
  assert.ok(ana.talk.log[0].sent);
});

test('several at once arrive one after the other', async () => {
  const w = world(), [ana, ben] = w.pages;
  w.meet();
  const five = [5, 6, 7, 8, 9].map((n) => asSticker(`number-${n}`, gif({ width: 100 + n, height: 100, frames: 3 })));
  for (const s of five) ana.talk.sticker(s);
  await w.run(10_000);
  assert.deepEqual(ben.got().map((e) => e.url), five.map(dataUrl));
});

test('with nobody there it shows here only, and does not turn up later', async () => {
  const w = world(), [ana, ben] = w.pages;
  ana.talk.sticker(small());
  assert.equal(ana.seen.length, 1);
  w.meet();
  await w.run(40_000);
  assert.equal(ben.seen.length, 0);
});

test('one that needed too long is kept for the next time and not shown out of the blue', async () => {
  const w = world(), [ana, ben] = w.pages;
  w.meet();
  await w.run(100);
  w.lose = (packet) => packet.includes('"piece"');
  ana.talk.sticker(small());
  await w.run(35_000);
  w.lose = () => false;
  await w.run(10_000);
  assert.equal(ben.got().length, 0);
  ana.talk.sticker(small());
  await w.run(500);
  assert.equal(ben.got().length, 1);
  assert.equal(w.count('piece'), 1);
});

test('nobody can fetch a sticker I have not used, or the same one again and again', async () => {
  const w = world(), [ana, ben] = w.pages, big = asSticker('large', gif({ width: 200, height: 200, frames: 4 }));
  w.meet();
  ana.talk.sticker(big);
  await w.run(10_000);
  const sent = w.count('piece', 0);
  assert.ok(sent > 10);
  for (let round = 0; round < 50; round++) for (const id of ['large', 'other', 'constructor', '__proto__', null, 7]) for (const i of [0, 1, 2, -1, 1e9, .5, '0', null]) ben.session.tell('ask', { id, i });
  await w.run(10_000);
  assert.equal(w.count('piece', 0), sent);
  ana.talk.sticker(big); // used again: whoever asks from the start gets it once more
  await w.run(500);
  for (let i = 0; i < 200; i++) ben.session.tell('ask', { id: 'large', i });
  for (let i = 0; i < 200; i++) ben.session.tell('ask', { id: 'large', i });
  await w.run(30_000);
  assert.equal(w.count('piece', 0), sent * 2);
});

test('what is not a picture within the limits is not shown, whatever it says it is', async () => {
  const w = world(), [ana, ben] = w.pages;
  w.meet();
  /** A partner who sends any text at all as a sticker. */
  const claim = async (id, data, size = data.length, step = PIECE) => {
    const asked = w.told.length;
    ana.session.tell('sticker', { id, size });
    await w.run(200);
    for (let k = 0; k < 60; k++) {
      const asks = w.told.slice(asked).filter((m) => m.place === 1 && m.k === 'ask' && m.p.id === id);
      if (!asks[k]) break;
      ana.session.tell('piece', { id, i: asks[k].p.i, s: data.slice(asks[k].p.i * step, (asks[k].p.i + 1) * step) });
      await w.run(150);
    }
    await w.run(300);
  };
  const b64 = (v) => Buffer.from(v).toString('base64');
  await claim('svg1', b64('<svg xmlns="http://www.w3.org/2000/svg" onload="pwned=1"><script>pwned=1</script></svg>'));
  await claim('html', b64('<!doctype html><script>pwned=1</script>'));
  await claim('html-in-gif', b64('GIF89a/*<script>pwned=1</script>*/=1;'));
  await claim('not-base64', '"><img src=x onerror=pwned=1>');
  await claim('data-url', 'data:text/html;base64,PHNjcmlwdD4=');
  await claim('too-wide', b64(gif({ width: LIMITS.side + 1, height: 2, frames: 1 })));
  await claim('too-long', b64(gif({ width: 2, height: 2, frames: LIMITS.frames + 1 })));
  await claim('early-end', b64(small().bytes).slice(0, 400));
  await claim('wrong-size', b64(small().bytes), 900);
  await claim('wrong-steps', b64(gif({ width: 200, height: 200, frames: 1 })), undefined, PIECE - 1);
  assert.equal(ben.seen.length, 0);

  // Nothing is even asked for if it says itself that it is too large, or says nothing useful.
  const asks = w.count('ask', 1);
  for (const p of [{ id: 'big-1', size: 700_000 }, { id: 'big-2', size: 1e12 }, { id: 'none', size: 0 }, { id: 'half', size: 1.5 }, { id: 'text', size: '900' }, { id: '<b>', size: 900 }, { id: 'x'.repeat(999), size: 900 }, { size: 900 }, null, 'sticker', []]) ana.session.tell('sticker', p);
  for (const p of [{ id: 'zzzz', i: 0, s: 'AAAA' }, null, [], { id: 'svg1', i: 0, s: 'AAAA' }]) ana.session.tell('piece', p);
  await w.run(500);
  assert.equal(w.count('ask', 1), asks);

  await claim('fine', b64(small().bytes));
  assert.deepEqual(ben.got(), [{ place: 0, url: dataUrl(small()), moving: true }], 'and after all that an honest one still arrives');
});

test('a sticker is stored as it was read, not as it was sent', async () => {
  const w = world(), [ana, ben] = w.pages, raw = file('photo.jpg');
  w.meet();
  ana.talk.sticker({ id: 'photo', type: 'text/html', bytes: raw, moving: true }); // a page that does not clean its pictures, and lies
  await w.run(1000);
  assert.deepEqual(ben.got(), [{ place: 0, url: dataUrl(readPicture(raw)), moving: false }]);
  assert.ok(raw.length > readPicture(raw).bytes.length);
});

test('a flood of stickers costs a few questions, and the memory for them has an end', async () => {
  const w = world(), [ana, ben] = w.pages;
  w.meet();
  for (let i = 0; i < 20_000; i++) ana.session.tell('sticker', { id: `flood-${i}`, size: 400_000 });
  await w.run(5000);
  assert.ok(w.count('ask', 1) <= 6 * 4, `${w.count('ask', 1)} questions`);
  for (let i = 0; i < 6; i++) { await w.run(16_000); ana.talk.sticker(small('honest')); } // each time one that stands still has to go
  await w.run(1000);
  assert.deepEqual(ben.got().map((e) => e.url), [dataUrl(small())], 'an honest one gets through in the end');

  const many = world(), [a, b] = many.pages;
  many.meet();
  for (let i = 0; i < 60; i++) { a.talk.sticker(small(`many-${i}`)); await many.run(400); }
  assert.equal(b.got().length, 60);
  const pieces = many.count('piece');
  a.talk.sticker(small('many-59')); await many.run(400);
  assert.equal(many.count('piece'), pieces, 'the last ones are still known');
  a.talk.sticker(small('many-0')); await many.run(400);
  assert.equal(many.count('piece'), pieces + 1, 'the first one was forgotten and came again');
  assert.equal(b.got().length, 62);
});

// ---------------------------------------------------------------- chat

test('messages arrive in order, are confirmed, and count as new until they were read', async () => {
  const w = world(), [ana, ben] = w.pages;
  w.meet();
  ana.talk.say('  Hello\n there  '); ana.talk.say('😛'); ana.talk.say(' \u200b ');
  assert.deepEqual(ana.talk.log.map((m) => [m.text, m.mine, m.sent]), [['Hello there', true, false], ['😛', true, false]]);
  await w.run(1000);
  assert.deepEqual(chat(ben), ['Hello there', '😛']);
  assert.ok(ben.talk.log.every((m) => m.place === 0 && !m.mine && m.name === 'Ana'));
  assert.ok(ana.talk.log.every((m) => m.sent));
  assert.deepEqual([ben.talk.unread, ben.news, ana.talk.unread, ana.news], [2, 2, 0, 0]);
  ben.talk.read();
  assert.equal(ben.talk.unread, 0);
  ben.talk.say('Hi'); await w.run(1000);
  assert.deepEqual(chat(ana), chat(ben));
  assert.equal(ana.talk.unread, 1);
});

test('nobody there: it says so, and goes out once somebody is', async () => {
  const w = world(), [ana] = w.pages;
  ana.talk.say('Anyone?');
  await w.run(5000);
  assert.equal(ana.talk.log[0].sent, false);
  w.meet(); await w.run(1000);
  assert.deepEqual([chat(w.pages[1]), ana.talk.log[0].sent], [['Anyone?'], true]);

  w.online(false);
  ana.talk.say('Still there?'); await w.run(5000);
  assert.equal(ana.talk.log[1].sent, false);
  assert.deepEqual(chat(w.pages[1]), ['Anyone?']);
  w.online(true); await w.run(5000); // the same two pages found each other again
  assert.deepEqual([chat(w.pages[1]), ana.talk.log[1].sent], [['Anyone?', 'Still there?'], true]);
});

test('a page that closes before the message arrives: it was not sent, and comes when the page is back, once', async () => {
  const w = world(), [ana] = w.pages;
  w.meet(); await w.run(200);
  ana.talk.say('Lost on the way'); // handed over, but the page is closed before it arrives
  w.reload(1); w.online(false);
  await w.run(3000);
  assert.equal(ana.talk.log[0].sent, false);
  w.meet(); await w.run(1000);
  assert.deepEqual([chat(w.pages[1]), ana.talk.log[0].sent], [['Lost on the way'], true]);

  // Now it arrives, and only the word that it did gets lost: it comes again and is recognised.
  w.lose = (packet, from) => from === 1;
  ana.talk.say('Twice'); await w.run(300);
  assert.deepEqual(chat(w.pages[1]), ['Lost on the way', 'Twice']);
  assert.equal(ana.talk.log[1].sent, false);
  w.lose = () => false;
  w.reload(1); w.meet(); await w.run(1000);
  assert.deepEqual([chat(w.pages[1]), ana.talk.log[1].sent], [['Lost on the way', 'Twice'], true]);
});

test('the conversation survives a refresh of both pages and ends with the room', async () => {
  const w = world();
  w.meet();
  w.pages[0].talk.say('One'); await w.run(500);
  w.pages[1].talk.say('Two'); await w.run(500);
  w.online(false);
  w.pages[0].talk.say('Three');
  w.reload(0); w.reload(1);
  assert.deepEqual(w.pages.map(chat), [['One', 'Two', 'Three'], ['One', 'Two']]);
  assert.deepEqual(w.pages.map((p) => p.talk.unread), [1, 1]);
  w.meet(); await w.run(1000);
  assert.deepEqual(w.pages.map(chat), [['One', 'Two', 'Three'], ['One', 'Two', 'Three']]);
  assert.equal(w.pages[1].talk.unread, 2);

  assert.deepEqual([...w.stores[0].map.keys()], ['mp:chat:p0']);
  w.pages[0].talk.forget();
  assert.deepEqual([w.pages[0].talk.log, w.pages[0].talk.unread, w.stores[0].map.size], [[], 0, 0]);
  w.reload(1, 'another-room');
  assert.deepEqual([chat(w.pages[1]), w.stores[1].map.size], [[], 0], 'another room does not see it, and nothing stays');
});

test('"I am Ann": the conversation of this tab goes with her, and is there after a refresh', async () => {
  const w = world();
  w.meet();
  w.pages[0].talk.say('One'); await w.run(500);
  w.pages[0].session.pid = 'ann'; w.pages[0].fire('identity', 'ann');
  assert.deepEqual([...w.stores[0].map.keys()], ['mp:chat:ann']);
  w.pages[0].talk.say('Two'); await w.run(500);
  w.reload(0); // as it was in this tab until now: another name, another conversation
  assert.deepEqual(chat(w.pages[0]), []);
  w.pages[0].talk.close();
  assert.deepEqual(createTalk({ session: { ...w.pages[0].session, pid: 'ann' }, storage: w.stores[0], clock: () => 0, later: () => 0, cancel() {} }).log.map((m) => m.text), ['One', 'Two']);
});

test('hostile messages', async () => {
  const w = world({ limit: Infinity }), [ana, ben] = w.pages;
  w.meet();
  for (const p of [null, 'x', 5, [], {}, { id: 'abcd' }, { id: 'abcd', text: 5 }, { id: 'abcd', text: {} }, { id: 'abcd', text: '' }, { id: 'abcd', text: '\u202E\u200B' }, { id: '<b>', text: 'x' }, { id: 5, text: 'x' }, { id: 'x'.repeat(100), text: 'x' }]) ana.session.tell('chat', p);
  for (const p of [null, 'x', 5, {}, [null], [{}], Array(5000).fill('x')]) ana.session.tell('got', p);
  await w.run(500);
  assert.deepEqual(chat(ben), []);
  ana.session.tell('chat', { id: 'same', text: 'First' }); ana.session.tell('chat', { id: 'same', text: 'Another with the same name' }); ana.session.tell('chat', { id: 'long', text: 'x'.repeat(100_000), seat: 1, sent: true, name: 'Ben' });
  await w.run(500);
  assert.deepEqual(chat(ben), ['First', 'x'.repeat(TEXT_MAX)]);
  assert.ok(ben.talk.log.every((m) => m.place === 0 && !m.mine && m.name === 'Ana'), 'nobody writes in my name');
  ben.talk.say('Mine');
  ana.session.tell('got', ['something else']); await w.run(20);
  assert.equal(ben.talk.log.at(-1).sent, false);
});

test('a flood of messages: the last 200 stay, and it is painted and stored a few times, not for each', async () => {
  const w = world(), [ana, ben] = w.pages;
  w.meet();
  let written = 0;
  const { setItem } = w.stores[1];
  w.stores[1].setItem = (k, v) => { written++; setItem(k, v); };
  for (let i = 0; i < 20_000; i++) ana.session.tell('chat', { id: `flood-${i}`, text: `${i} ${'x'.repeat(400)}` });
  await w.run(20_000);
  assert.equal(ben.talk.log.length, 200);
  assert.ok(ben.talk.log.at(-1).text.startsWith('19999 '));
  assert.ok(ben.talk.unread <= 200);
  assert.ok(ben.chats < 250 && written < 250, `${ben.chats} times painted, ${written} times stored`);
  assert.ok(w.stores[1].map.get('mp:chat:p1').length < 150_000);
});

test('a browser that stores nothing still has a chat', async () => {
  const no = () => { throw new Error('blocked'); };
  const w = world({ stores: [{ getItem: no, setItem: no, removeItem: no }, null] }), [ana, ben] = w.pages;
  w.meet();
  ana.talk.say('Hello'); await w.run(500);
  ben.talk.say('Hi'); await w.run(500);
  assert.deepEqual([chat(ana), chat(ben)], [['Hello', 'Hi'], ['Hello', 'Hi']]);
  w.stores[0] = memory(); w.stores[0].setItem('mp:chat:p0', '{"room":"r1","log":"<b>"}');
  w.reload(0);
  assert.deepEqual(w.pages[0].talk.log, []);
  w.stores[0].setItem('mp:chat:p0', '{{');
  w.reload(0);
  assert.deepEqual(w.pages[0].talk.log, []);
});

// ---------------------------------------------------------------- three and four people

test('a room of four: a reaction, a sticker and a message reach everybody, each from the one who sent it', async () => {
  const w = world({ people: 4 }), big = asSticker('large', gif({ width: 200, height: 200, frames: 4 }));
  w.meet();
  w.pages[2].talk.react('😛');
  w.pages[1].talk.sticker(big);
  w.pages[3].talk.say('Hello all');
  await w.run(20_000);
  for (const p of w.pages) assert.deepEqual(p.seen.filter((e) => e.emoji), [{ place: 2, emoji: '😛' }]);
  for (const i of [0, 2, 3]) assert.deepEqual(w.pages[i].got().filter((e) => e.url), [{ place: 1, url: dataUrl(big), moving: true }]);
  const pieces = Math.ceil(toBase64(big.bytes).length / PIECE);
  assert.equal(w.count('piece', 1), 3 * pieces, 'each of the three fetched it once');
  for (const p of w.pages) assert.deepEqual(chat(p), ['Hello all']);
  for (const i of [0, 1, 2]) assert.deepEqual([w.pages[i].talk.log[0].place, w.pages[i].talk.log[0].name, w.pages[i].talk.unread], [3, 'Dia', 1]);
  assert.deepEqual([w.pages[3].talk.log[0].sent, w.pages[3].talk.log[0].open], [true, []]);
});

test('two people use the same picture: nobody mixes them up, and one of them cannot fill the place of the other', async () => {
  const w = world({ people: 3 }), [ana, ben, cem] = w.pages, one = asSticker('same-id', gif({ width: 90, height: 90, frames: 2 })), two = asSticker('same-id', gif({ width: 60, height: 60, frames: 3 }));
  w.meet();
  ana.talk.sticker(one); ben.talk.sticker(two);
  await w.run(5000);
  assert.deepEqual(cem.got().map((e) => [e.place, e.url]).sort(), [[0, dataUrl(one)], [1, dataUrl(two)]]);
  for (let i = 0; i < 6; i++) ana.session.tell('sticker', { id: `never-${i}`, size: 400_000 }); // announced, and never sent
  ben.talk.sticker(small('honest'));
  await w.run(2000);
  assert.equal(cem.got().at(-1).url, dataUrl(small()), 'what Ana holds up does not hold up Ben');
});

test('a message waits for each one alone: who is away gets it later, who has it does not get it twice', async () => {
  const w = world({ people: 4 }), [ana] = w.pages;
  w.meet(); await w.run(200);
  w.away(3); await w.run(200);
  ana.talk.say('Who is hungry?'); await w.run(1000);
  assert.deepEqual([1, 2, 3].map((i) => chat(w.pages[i]).length), [1, 1, 0]);
  assert.deepEqual([ana.talk.log[0].sent, ana.talk.log[0].open], [true, [3]]);
  const sent = w.count('chat', 0);
  w.reload(3); w.meet(3); await w.run(1000);
  assert.deepEqual(chat(w.pages[3]), ['Who is hungry?']);
  assert.equal(w.count('chat', 0), sent + 1, 'only to the one who had missed it');
  assert.deepEqual(ana.talk.log[0].open, []);
});

test('whoever leaves is not waited for, and whoever comes later does not get what was said before', async () => {
  const w = world({ people: 3 }), [ana, ben] = w.pages;
  w.meet(0, 1); await w.run(200);
  w.leave(2);
  ana.talk.say('Just us two'); await w.run(500);
  assert.deepEqual([chat(ben), ana.talk.log[0].open], [['Just us two'], []]);
  w.meet(2); await w.run(1000);
  assert.deepEqual(chat(w.pages[2]), []);
  w.away(1); ana.talk.say('Ben?'); await w.run(500);
  assert.deepEqual([chat(w.pages[2]), ana.talk.log[1].open], [['Ben?'], [1]]);
  w.leave(1); await w.run(500);
  assert.deepEqual(ana.talk.log[1].open, []);
});

test('nobody can confirm or fetch in the name of somebody else', async () => {
  const w = world({ people: 3 }), [ana, ben, cem] = w.pages;
  w.meet(); await w.run(200);
  w.lose = (packet, from, to) => to === 2 && from === 0; // nothing of Ana reaches Cem
  ana.talk.say('Did you all get that?'); await w.run(500);
  const { id } = ana.talk.log[0];
  ben.session.tell('got', [id, id, id]); await w.run(500);
  assert.deepEqual(ana.talk.log[0].open, [2], 'Ben says it for Ben only');
  ana.talk.sticker(small()); await w.run(2000);
  const pieces = w.count('piece', 0);
  for (let i = 0; i < 100; i++) ben.session.tell('ask', { id: 'small', i: 0 });
  await w.run(5000);
  assert.equal(w.count('piece', 0), pieces, 'Ben had his');
  w.lose = () => false; await w.run(5000);
  assert.deepEqual([chat(cem), ana.talk.log[0].open, cem.got().length], [['Did you all get that?'], [], 1]);
});

test('a message from a place that does not exist is nobody', async () => {
  const w = world(), [ana] = w.pages;
  w.meet();
  for (const from of [4, -1, 1.5, '1', null, undefined, 'constructor']) { ana.fire('tell', 'react', '😛', from); ana.fire('tell', 'chat', { id: 'abcd', text: 'x' }, from); ana.fire('tell', 'sticker', { id: 'abcd', size: 90 }, from); ana.fire('tell', 'got', ['abcd'], from); }
  await w.run(1000);
  assert.deepEqual([ana.seen, chat(ana)], [[], []]);
});

test('text is one line without characters that hide or turn it', () => {
  assert.equal(tidy('a\u0000b\u202Egnp.exe\u2066 \t\r\n c'), 'a bgnp.exe c');
  assert.equal(tidy(`Z${'\u0301'.repeat(200)}`), `Z${'\u0301'.repeat(4)}`);
  const words = '👨‍👩‍👧 ❤️ नमस्ते می‌خواهم';
  assert.equal(tidy(words), words, 'what emoji and scripts need stays');
  assert.equal(tidy(`\uD83D${'x'.repeat(600)}`), 'x'.repeat(TEXT_MAX - 1));
  assert.equal(tidy('<b>bold</b> & "quotes"'), '<b>bold</b> & "quotes"', 'it is text, so nothing in it has to be escaped');
  for (const v of ['', '  ', '\u200D', '\uFE0F', '\u0301\u0301', '\u2060\uFEFF', null, undefined, 5, {}, ['a']]) assert.equal(tidy(v), '', JSON.stringify(v));
});

test('a closed talk listens to nothing and keeps what it had', async () => {
  const w = world(), [ana, ben] = w.pages;
  w.meet();
  ana.talk.say('Last words'); await w.run(70);
  ben.talk.close();
  assert.equal(ben.listeners(), 0);
  assert.match(w.stores[1].map.get('mp:chat:p1'), /Last words/);
});
