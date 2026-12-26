// Random lives of a room over the whole connection: relays, direct links, pairings, streams and sessions, in virtual time. storm.mjs does the same with a line of its own that is
// always right, and so it cannot see what connection.js does wrong: with phones that sleep for minutes, lines that fail in one direction, relays that go away, direct links that die.
//   node tests/unit/net-storm.mjs 1 500     many rooms, one after the other     node tests/unit/net-storm.mjs 17     one of them, and what happened in it
//   node tests/unit/net-storm.mjs 1 500 held     with the backup relays, one of which hands on everything only after up to half a minute. One of the real ones did that for a while
// net-lead.test.mjs has the stories that somebody has thought of. One process plays one room at a time, so a number always means the same room.
import { AsyncLocalStorage } from 'node:async_hooks';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createRng } from '../../js/core/rng.js';
import { DEFS, SEATS, discord, memoryStorage, witness } from './world.mjs';

// ---------------------------------------------------------------- time. A page can be asleep, and the clock of some phones stands still meanwhile

const turn = ((next) => () => new Promise((ok) => next(ok)))(setImmediate), START = 1_790_000_000_000, timers = new Map(), owner = new AsyncLocalStorage();
let now = 0, count = 0, busy = 0, over = false, rng = createRng('net');
const plan = (fn, ms, every) => { const page = owner.getStore(); timers.set(++count, { at: now + Math.max(1, ms || 0), fn: () => owner.run(page, fn), every, page }); return count; };
globalThis.setTimeout = (fn, ms, ...args) => plan(() => fn(...args), ms);
globalThis.setInterval = (fn, ms) => plan(fn, ms, ms);
globalThis.clearTimeout = globalThis.clearInterval = (id) => { timers.delete(id); };
Date.now = () => START + now;
performance.now = () => now - (owner.getStore()?.missed ?? 0);
Math.random = () => rng.int(1e9) / 1e9;
const { subtle } = crypto, replace = (on, name, value) => Object.defineProperty(on, name, { configurable: true, value });
replace(crypto, 'getRandomValues', (list) => { for (let i = 0; i < list.length; i++) list[i] = rng.int(2 ** (8 * Math.min(list.BYTES_PER_ELEMENT, 3))); return list; });
for (const name of ['deriveBits', 'deriveKey', 'importKey']) {
  const does = subtle[name];
  replace(subtle, name, (how, ...rest) => { busy++; return does.call(subtle, how.iterations ? { ...how, iterations: 1 } : how, ...rest).finally(() => { busy--; }); });
}
replace(subtle, 'encrypt', async (how, key, bytes) => { const out = new Uint8Array(bytes.length + 16); out.set(bytes); return out; });
replace(subtle, 'decrypt', async (how, key, bytes) => bytes.slice(0, -16));
globalThis.CompressionStream = undefined;

async function drive() {
  while (!over) {
    do await turn(); while (busy);
    let next = null;
    for (const [id, t] of timers) if (!next || t.at < next[1].at) next = [id, t];
    if (!next) continue;
    const [id, t] = next;
    now = Math.max(now, t.at);
    if (t.every && !t.page?.asleep) t.at = now + t.every; else timers.delete(id);
    if (t.page?.gone) continue;
    if (t.page?.asleep) { t.page.held.push([id, t]); continue; }
    try { t.fn(); } catch (err) { console.error(err); }
  }
}
const sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const outside = (fn, ms) => owner.run(undefined, () => setTimeout(fn, ms)); // what is on its way belongs to nobody

// ---------------------------------------------------------------- what a page hears from its browser

const ears = (type, fn, { signal } = {}) => { const page = owner.getStore(); if (!page) return; const e = [type, fn]; page.ears.push(e); signal?.addEventListener('abort', () => { page.ears.splice(page.ears.indexOf(e), 1); }); };
globalThis.addEventListener = ears;
globalThis.removeEventListener = (type, fn) => { const page = owner.getStore(), i = page?.ears.findIndex((e) => e[0] === type && e[1] === fn) ?? -1; if (i >= 0) page.ears.splice(i, 1); };
globalThis.document = { get hidden() { return Boolean(owner.getStore()?.hidden); }, get visibilityState() { return this.hidden ? 'hidden' : 'visible'; }, addEventListener: ears, removeEventListener: globalThis.removeEventListener };
const tell = (page, type) => owner.run(page, () => { for (const [kind, fn] of [...page.ears]) if (kind === type) fn({ type }); });

// ---------------------------------------------------------------- relays. Every socket keeps its order, and each page has a line of its own

const HELD = process.argv[4] === 'held';
const online = new Set(), downs = new Set(), holds = new Map(); // downs: relays that swallow everything. holds: how long the slow ones keep it
const passes = (page, way) => !page || (!page.cut && !page.asleep && !page.gone && !page[way]);
class FakeSocket {
  constructor(url) {
    Object.assign(this, { url, readyState: 0, topics: new Set(), page: owner.getStore(), free: 0, stale: false }); // stale: the line is dead, but the browser has not noticed
    if (!HELD && !/mqtt/.test(url)) return; // the backup relays are not reachable then
    this.page?.sockets.add(this);
    const open = () => { if (this.readyState) return; if (!passes(this.page) || downs.has(url)) { outside(open, 1000); return; } this.readyState = 1; online.add(this); this.says('onopen'); };
    outside(open, 3 * this.lag());
    this.parse = createParser((type, body) => {
      const name = (at) => { const n = (body[at] << 8) | body[at + 1]; return [Buffer.from(body.subarray(at + 2, at + 2 + n)).toString(), at + 2 + n]; };
      if (type === 1) this.arrive(new Uint8Array([0x20, 2, 0, 0]));
      if (type === 12) this.arrive(new Uint8Array([0xd0, 0]));
      if (type === 8) { let n = 0; for (let at = 2; at < body.length; n++) { const [topic, end] = name(at); this.topics.add(topic); at = end + 1; } this.arrive(new Uint8Array([0x90, 2 + n, body[0], body[1], ...Array(n).fill(0)])); }
      if (type === 10) this.topics.delete(name(2)[0]);
      if (type === 3) { const [topic, end] = name(0), bytes = encodePublish(topic, body.slice(end)), hand = () => { for (const s of online) if (s.url === this.url && s.topics.has(topic)) s.arrive(bytes); }; if (holds.has(url)) outside(hand, holds.get(url)); else hand(); }
    });
  }
  lag() { return Math.round((this.page?.line ?? 5) * (0.7 + 0.6 * Math.random())) + 1; }
  works(way) { return this.readyState === 1 && !this.stale && passes(this.page, way) && !downs.has(this.url); }
  says(what, event) { if (!this.page?.gone) owner.run(this.page, () => this[what]?.(event)); }
  onWay(fn) { this.free = Math.max(this.free, now + this.lag()); outside(fn, this.free - now); }
  arrive(bytes) { this.onWay(() => { if (this.page?.asleep && !this.stale) { this.page.mail.push([this, bytes]); return; } if (this.works('deaf')) this.says('onmessage', { data: bytes.slice().buffer }); }); }
  send(bytes) { if (this.works('mute')) { const copy = new Uint8Array(bytes); outside(() => { if (online.has(this)) this.parse(copy); }, this.lag()); } }
  close() { this.readyState = 3; online.delete(this); this.page?.sockets.delete(this); }
}
globalThis.WebSocket = FakeSocket;

// ---------------------------------------------------------------- direct links, with the interface of direct.js. They take a while, some pairs never get one, and one that dies is noticed late

const clubs = new Map(); // room -> Set of { page, links: Map(club member -> via) , ... }
const FAKE = new URL('./direct.js?fake', import.meta.url).href, BACKUP = new URL('./nostr.js?fake', import.meta.url).href, MQTT = new URL('../../js/core/net/mqtt.js', import.meta.url).href;
globalThis.fakeDirect = async ({ secrets, onText, onJoin, onChange }) => {
  const page = owner.getStore(), room = secrets.p2pRoom, mine = { page, vias: new Map(), onText, onJoin, onChange };
  let blocked = false;
  if (!clubs.has(room)) clubs.set(room, new Set());
  clubs.get(room).add(mine);
  mine.blocked = () => blocked;
  return {
    get signalling() { return page.cut ? 0 : 3; },
    broadcast(str) { for (const via of mine.vias.values()) via.send(str); },
    close() { clubs.get(room)?.delete(mine); for (const [other] of [...mine.vias]) { drop(mine, other); outside(() => drop(other, mine), 50); } },
    debug: { sockets: () => 0, count: () => mine.vias.size, kill() { for (const [other] of [...mine.vias]) { drop(mine, other); drop(other, mine); } return 0; }, block(on) { blocked = on; } },
  };
};
registerHooks({
  resolve: (what, context, next) => (what === './direct.js' ? { url: FAKE, shortCircuit: true } : HELD && what === './nostr.js' ? { url: BACKUP, shortCircuit: true } : next(what, context)),
  load: (url, context, next) => {
    if (url === FAKE) return { format: 'module', shortCircuit: true, source: 'export const createDirectLinks = (o) => globalThis.fakeDirect(o);' };
    // The backups speak the language of the others here. What counts is that they are backups, and when something arrives.
    if (url === BACKUP) return { format: 'module', shortCircuit: true, source: `import { createMqttSocket } from '${MQTT}'; export const createNostrSocket = (url, on) => Object.defineProperty(createMqttSocket(url, on), 'backup', { value: true });` };
    return next(url, context);
  },
});
const inPage = (member, fn) => { if (!member.page.gone) owner.run(member.page, fn); };
function drop(a, b) {
  const via = a.vias.get(b);
  if (!via) return;
  a.vias.delete(b);
  via.open = false;
  if (a.page.asleep) a.page.later.push(() => a.onChange(via)); else inPage(a, () => a.onChange(via));
}
/** Once a second: who can reach whom directly, and what does each side notice of it? */
function introduce() {
  for (const club of clubs.values()) {
    const all = [...club];
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
      const key = [a.page.who.name, b.page.who.name].sort().join(), works = passes(a.page) && passes(b.page) && !a.page.nat && !b.page.nat;
      const [x, y] = [a.vias.get(b), b.vias.get(a)];
      if (works && !x && !y) {
        a.next ??= new Map();
        if (!a.next.has(b)) a.next.set(b, now + 300 + rng.int(4000));
        if (a.next.get(b) > now || key === '') return;
        a.next.delete(b);
        const wire = { free: 0 }, make = (from, to) => {
          const via = { kind: 'direct', open: true, shaky: false, silent: 0, send(str) {
            if (!via.open || from.blocked() || from.page.cut) return;
            wire.free = Math.max(wire.free, now + 1 + rng.int(from.page.line > 100 ? 80 : 12));
            outside(() => { const back = to.vias.get(from); if (!back?.open || to.blocked() || !passes(to.page)) { if (to.page.asleep && back?.open) to.page.later.push(() => to.onText(str, back)); return; } inPage(to, () => to.onText(str, back)); }, wire.free - now);
          } };
          return via;
        };
        a.vias.set(b, make(a, b)); b.vias.set(a, make(b, a));
        inPage(a, () => a.onJoin(a.vias.get(b))); inPage(b, () => b.vias.get(a) && b.onJoin(b.vias.get(a)));
        return;
      }
      for (const [from, to, via] of [[a, b, x], [b, a, y]]) {
        if (!via || from.page.asleep || from.page.gone) continue;
        via.silent = works && to.vias.get(from)?.open ? 0 : via.silent + 1;
        const shaky = via.silent >= 5;
        if (shaky !== via.shaky) { via.shaky = shaky; inPage(from, () => from.onChange(via)); }
        if (via.silent >= 15) drop(from, to);
      }
    }));
  }
}

const { createTransport } = await import('../../js/core/net/connection.js'), { createSession } = await import('../../js/core/session.js');
const { createParser, encodePublish } = await import('../../js/core/net/mqtt.js');
const { MQTT_BROKERS, BACKUP_RELAYS } = await import('../../js/core/net/config.js');

// ---------------------------------------------------------------- a room

const NAMES = ['Ana', 'Ben', 'Cem', 'Dia'];
const OFTEN = ['play', 'play', 'play', 'play', 'play', 'play', 'start', 'sleep', 'sleep', 'wake', 'wake', 'wake', 'cut', 'cut', 'deaf', 'mute', 'heal', 'heal', 'relay', 'relay', 'block', 'kill', 'close', 'crash', 'refresh', 'refresh', 'open', 'open'];

/** @returns {Promise<{ wrong: string, took: number }>} what is wrong at the end, and how long it took until everybody agreed */
export async function room(seed, { steps = 25, log = null } = {}) {
  rng = createRng(`net-storm-${seed}`);
  const quick = createRng(`quick-${seed}`), dice = createRng(`steps-${seed}`), some = (list) => list[dice.int(list.length)], chance = (p) => dice.int(100) < p; // what people do does not depend on how many messages there are
  const code = `storm${seed}`, all = [], who = NAMES.slice(0, 2 + dice.int(3)).map((name) => ({ name, pid: `person-${name}`, storage: memoryStorage(), line: some([5, 5, 60, 60, 250, 700]), nat: chance(25), phone: chance(50) }));
  const from = now, says = (...v) => log?.(((now - from) / 1000).toFixed(1).padStart(7), ...v), clicks = [], begun = new Set(), seen = witness();
  downs.clear(); clubs.clear(); holds.clear();
  if (HELD) for (const url of [quick.pick(BACKUP_RELAYS), ...(quick.int(3) ? [] : [quick.pick(MQTT_BROKERS)])]) { holds.set(url, 5000 + quick.int(25_000)); log?.(url, 'keeps everything for', holds.get(url), 'ms'); }
  let ids = 0;
  const open = (person) => {
    const page = { who: person, name: person.name, storage: person.storage, from: now, to: Infinity, changed: now, line: person.line, nat: person.nat, open: true, gone: false, cut: false, asleep: false, hidden: false, missed: 0, held: [], mail: [], later: [], ears: [], sockets: new Set(), state: null, get frozen() { return page.asleep; } };
    owner.run(page, () => {
      page.transport = createTransport({ room: code, me: `${some(['a', 'g', 'm', 't', 'z'])}${person.name}${++ids}` });
      page.id = page.transport.me;
      page.session = createSession({
        transport: page.transport, room: code, pid: person.pid, wanted: person.name === 'Ana' ? 0 : 1, profile: { name: person.name, color: null, flag: null }, storage: person.storage,
        gameIds: Object.keys(DEFS), seatsOf: (id) => SEATS[id], loadGame: async (id) => DEFS[id], clock: () => Date.now(),
      });
    });
    page.session.on('state', (state, { pending } = {}) => { page.state = state; page.changed = now; page.waits = pending > 0; });
    page.session.on('stale', (list) => { says('void', page.id, JSON.stringify(list)); for (const a of list) { const k = clicks.findIndex((c) => c.p === page && c.i === a.i); if (k >= 0) clicks.splice(k, 1); } });
    page.session.on('match', (m) => { if (m) { begun.add(m.id); says(page.id, 'plays', m.id); } });
    if (log) { page.transport.on('peer', ({ id }) => says('  ', page.id, 'has met', id)); page.transport.on('link', (l) => says('  ', page.id, l.live ? 'hears' : 'has lost', l.id)); page.transport.on('gone', (g) => says('  ', page.id, 'has given up', g.id, g.why)); }
    says('open', page.id, `line ${page.line} ms`, page.nat ? 'never direct' : '');
    all.push(page);
    return page;
  };
  const here = () => all.filter((p) => p.open), of = (person) => here().filter((p) => p.who === person), look = () => seen.look(here().filter((p) => !p.asleep && !p.waits && p.session.place !== null && now - p.changed > 400));
  const inside = (page, fn) => owner.run(page, fn);
  const does = {
    play(p) {
      const s = p.session;
      if (p.asleep || !s.match || s.seat === null || s.place === null || !p.state?.cells) return;
      const free = p.state.cells.flatMap((c, i) => (c === null ? [i] : []));
      if (!free.length) return;
      const i = some(free);
      says('claim', p.id, i);
      clicks.push({ p, m: s.match.id, seat: s.seat, i });
      inside(p, () => s.dispatch({ type: 'claim', i }));
    },
    start(p) { if (!p.asleep && !p.session.match) { says('start', p.id); inside(p, () => { p.session.setOptions('claim', { size: 64 }); p.session.pick('claim'); p.session.start(); }); } },
    sleep(p) { if (p.asleep) return; says('sleep', p.id); p.hidden = true; tell(p, 'visibilitychange'); p.asleep = true; p.since = now; },
    wake(p) {
      if (!p.asleep) return;
      const ms = now - p.since, line = ms > 80_000 ? some(['closed', 'stale']) : some(['alive', 'alive', 'closed', 'stale']);
      says('wake', p.id, `after ${(ms / 1000).toFixed(0)} s, its lines are ${line}`);
      p.asleep = false;
      if (p.who.phone) p.missed += ms; // the clock of an iPhone stands still while it sleeps
      const mail = p.mail.splice(0), later = p.later.splice(0);
      for (const s of [...p.sockets]) { if (line === 'closed' && s.readyState === 1) { s.close(); s.says('onclose'); } if (line === 'stale') s.stale = true; }
      for (const [id, t] of p.held.splice(0)) timers.set(id, { ...t, at: now + 1 });
      if (line === 'alive') for (const [s, bytes] of mail) outside(() => { if (s.works('deaf')) s.says('onmessage', { data: bytes.slice().buffer }); }, 1);
      if (ms < 10_000) for (const fn of later) outside(() => { if (!p.asleep && !p.gone) inside(p, fn); }, 1); else for (const fn of later) if (fn.length) fn();
      p.hidden = false;
      tell(p, 'visibilitychange');
      if (quick.int(2)) outside(() => { if (p.open) does.play(p); }, 1 + quick.int(3000)); // people unlock the phone and tap
    },
    cut(p) { p.cut = !p.cut; says(p.cut ? 'offline' : 'online', p.id); if (p.cut) p.off = now; else { if (now - p.off > 20_000 && dice.int(2)) for (const s of p.sockets) s.stale = true; if (!p.asleep) tell(p, 'online'); } },
    deaf(p) { p.deaf = !p.deaf; says(p.deaf ? 'the relays do not reach' : 'the relays reach', p.id); },
    mute(p) { p.mute = !p.mute; says(p.mute ? 'does not reach the relays' : 'reaches the relays', p.id); },
    heal(p) { p.mute = p.deaf = false; if (p.cut) does.cut(p); },
    relay() { const url = some(MQTT_BROKERS); if (downs.delete(url)) says('works again', url); else if (downs.size < 3) { downs.add(url); says('swallows everything', url); } },
    block(p) { p.blocked = !p.blocked; says('direct packets', p.blocked ? 'get lost' : 'arrive again', p.id); p.transport.debug.blockDirect(p.blocked); },
    kill(p) { says('direct links die', p.id); p.transport.debug.killDirect(); },
    close(p) { if (p.asleep) return does.crash(p); says('close', p.id); p.open = false; p.to = now; tell(p, 'pagehide'); inside(p, () => p.session.close()); p.gone = true; return null; },
    crash(p) { says('crash', p.id); p.open = false; p.to = now; p.gone = true; for (const s of p.sockets) s.stale = true; for (const club of clubs.values()) for (const m of club) if (m.page === p) club.delete(m); return null; },
    async refresh(p) { does.close(p); await sleep(200 + dice.int(1500)); open(p.who).was = p; },
    open() { const person = some(who); if (of(person).length < 2) open(person); },
  };
  for (const person of who) { open(person); await sleep(dice.int(3000)); }
  await sleep(6000);
  does.start(here()[0]);
  await sleep(2000);
  for (let k = 0; k < steps; k++) {
    const what = some(OFTEN), p = some(here());
    if (p || what === 'open' || what === 'relay') await does[what](p);
    await sleep(dice.int(some([100, 1000, 6000, 30_000, 30_000, 250_000])));
    look();
  }

  says('--- everything works again');
  downs.clear();
  for (const p of here()) { does.heal(p); if (p.blocked) does.block(p); if (p.asleep) does.wake(p); }
  for (const person of who) if (!of(person).length) open(person);
  const settled = () => !discord(here()) && here().every((p) => p.session.partnerOnline || p.session.status.phase === 'moved'), since = now;
  while (!settled() && now - since < 120_000) await sleep(250);
  const took = now - since;
  says(`they agree after ${took / 1000} s`);
  let wrong = settled() ? '' : discord(here()) || 'somebody thinks that nobody is here';
  if (!wrong) { await sleep(40_000); if (!settled()) wrong = `it did not last: ${discord(here())}`; }
  const goesOn = (p) => of(p.who).length === 1 && here().some((q) => { let x = q; while (x && x !== p) x = x.was; return x; }); // with a second tab somebody can be a group of their own
  if (!wrong) wrong = seen.lost(here().filter((p) => p.session.place !== null), goesOn, false);
  const players = () => here().filter((p) => p.session.match && p.session.place !== null && p.session.seat !== null);
  if (!wrong && begun.size && !here().some((p) => p.session.match)) wrong = `nobody has ended ${[...begun].join()}, and it is gone`;
  if (!wrong) for (const p of players()) { // and they hear each other
    const i = p.state.cells.indexOf(null);
    if (i < 0) break;
    inside(p, () => p.session.dispatch({ type: 'claim', i }));
    for (const end = now + 10_000; now < end && !players().every((q) => q.state.cells[i] === p.session.seat);) await sleep(50);
    const deaf = players().find((q) => q.state.cells[i] !== p.session.seat);
    if (deaf) { wrong = `${deaf.id} never hears that ${p.id} has claimed ${i}`; break; }
  }
  if (!wrong) for (const { p, m, seat, i } of clicks) if (p.open && p.session.match?.id === m && p.session.place !== null && p.session.seat === seat && p.state.cells[i] === null) { wrong = `${p.id} had claimed ${i}, and it is gone`; break; }
  if (log) for (const p of here()) says(p.id, p.session.isHost ? 'host' : '', p.session.status.phase, p.session.status.path, `place ${p.session.place} seat ${p.session.seat}`, p.session.match?.id ?? 'lobby', p.session.people.map((x) => (x ? `${x.name}${x.connected ? '+' : '-'}` : '_')).join(' '));
  for (const p of here()) does.close(p);
  await sleep(100);
  for (const p of all) p.gone = true;
  for (const [id, t] of timers) if (t.page) timers.delete(id);
  online.clear();
  return { wrong, took };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  drive();
  const [first = '1', last = first] = process.argv.slice(2), bad = [], times = [], began = process.hrtime.bigint(), ticking = setInterval(introduce, 1000);
  for (let seed = Number(first); seed <= Number(last); seed++) {
    let result;
    try { result = await room(seed, { log: first === last ? console.log : null }); } catch (err) { result = { wrong: err.stack, took: 0 }; }
    times.push([result.took, seed]);
    if (!result.wrong) continue;
    bad.push(seed);
    console.log(`${seed}: ${result.wrong.slice(0, 600)}`);
    if (bad.length >= 12) break;
  }
  times.sort((a, b) => b[0] - a[0]);
  console.log(bad.length ? `${bad.length} went wrong: ${bad.join(' ')}` : 'all agree', `(${times.length} rooms, ${(Number(process.hrtime.bigint() - began) / 1e9).toFixed(1)} s)`);
  console.log(`until they agree: half of them ${times[times.length >> 1][0]} ms, the slowest ${times.slice(0, 5).map(([ms, seed]) => `${ms} ms (${seed})`).join(', ')}`);
  over = true;
  clearInterval(ticking);
  process.exit(bad.length ? 1 : 0);
}
