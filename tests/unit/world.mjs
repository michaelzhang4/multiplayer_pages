// Pages of one room in virtual time, for the tests of session.js. They find each other, close, crash, fall asleep and lose each other like real ones,
// but every message and every timer is in one queue, so what happens is exact and repeatable.
import { isDeepStrictEqual } from 'node:util';
import { createRng } from '../../js/core/rng.js';
import { createSession } from '../../js/core/session.js';

const LOST_MS = 7000, CHECK_MS = 3000, GIVE_UP_MS = 180_000; // what js/core/net/connection.js does

/** Claim squares; the first one to reach the host gets it. Keeps timestamps so everybody must agree on time too. */
export const claim = {
  id: 'claim', predict: true, options: [{ key: 'size', type: 'range', min: 4, max: 64, step: 1, default: 16 }],
  logic: {
    setup: ({ seed, options, startingSeat, seats = 2 }) => ({ seed, startingSeat, seats, cells: Array(options.size).fill(null), at: 0, done: false, away: Array(seats).fill(false), last: { n: 0 } }),
    reduce(s, a, { seat, now }) {
      if (s.done) return s;
      if (a.type === 'finish') return { ...s, done: true, last: { n: s.last.n + 1, type: 'finish', seat } };
      if (a.type !== 'claim' || s.cells[a.i] !== null) return s;
      return { ...s, at: now, cells: s.cells.map((c, i) => (i === a.i ? seat : c)), last: { n: s.last.n + 1, type: 'claim', seat, i: a.i } };
    },
    away: (s, seat, gone) => (s.away[seat] === gone ? s : { ...s, away: s.away.map((x, i) => (i === seat ? gone : x)), last: { n: s.last.n + 1, type: gone ? 'away' : 'back', seat } }),
    view: (s) => s,
    isOver: (s) => s.done,
  },
};

/** Hidden information: everybody sees only the hands of the others. */
export const secret = {
  id: 'secret', predict: false, options: [],
  logic: {
    setup: ({ seed, startingSeat, seats = 2 }) => {
      const cards = createRng(seed).shuffle(Array.from({ length: 6 * seats }, (_, i) => `card-${i}`));
      return { deck: cards.slice(2 * seats), hands: Array.from({ length: seats }, (_, i) => cards.slice(2 * i, 2 * i + 2)), turn: startingSeat, played: [], away: Array(seats).fill(false), last: { n: 0 } };
    },
    reduce(s, a, { seat }) {
      if (a.type !== 'play' || s.turn !== seat || !s.hands[seat][a.i] || !s.deck.length) return s;
      const hands = s.hands.map((h, k) => (k === seat ? h.filter((_, i) => i !== a.i).concat(s.deck[0]) : h));
      return pass({ ...s, hands, deck: s.deck.slice(1), turn: (seat + 1) % s.hands.length, played: [...s.played, s.hands[seat][a.i]], last: { n: s.last.n + 1, seat } });
    },
    away: (s, seat, gone) => (s.away[seat] === gone ? s : pass({ ...s, away: s.away.map((x, i) => (i === seat ? gone : x)), last: { n: s.last.n + 1, seat, gone } })),
    view: (s, seat) => ({ ...s, deck: s.deck.length, hands: s.hands.map((h, k) => (k === seat ? h.map(() => null) : h)) }),
    isOver: (s) => s.played.length >= 6,
  },
};
function pass(s) { let { turn } = s; for (let i = 0; i < s.hands.length && s.away[turn]; i++) turn = (turn + 1) % s.hands.length; return turn === s.turn ? s : { ...s, turn }; }

// The same games with bots. They also write down who asked them what (`asked`), and whoever runs a test may let them think longer or do something else.
export const bots = { asked: [], after: 1000, race: null, cards: null };
const said = (seat, action, random) => (action ? { action, after: bots.after + Math.floor(500 * random()) } : null);
const grab = (s, seat, { random }) => { const free = s.cells.flatMap((c, i) => (c === null ? [i] : [])); return said(seat, free.length ? { type: 'claim', i: free[Math.floor(random() * free.length)] } : null, random); };
const lay = (s, seat, { random }) => said(seat, s.turn === seat && s.played.length < 6 ? { type: 'play', i: Math.floor(2 * random()) } : null, random);
const withBots = (def, id, what) => ({ ...def, id, bot: async () => ({ default: (state, seat, o) => { const e = { id, seat, state, now: o.now, since: o.since }; bots.asked.push(e); return e.plan = (bots[id] ?? what)(state, seat, o); } }) });

export const DEFS = { claim, secret, duo: { ...claim, id: 'duo' }, race: withBots(claim, 'race', grab), cards: withBots(secret, 'cards', lay), pair: withBots(secret, 'pair', lay) };
export const SEATS = { claim: [2, 4], secret: [2, 4], duo: [2, 2], race: [1, 4], cards: [2, 4], pair: [2, 2] };

/** @param {number} [limit]  so many characters fit in */
export function memoryStorage(limit = Infinity) {
  const map = {};
  Object.defineProperties(map, {
    getItem: { value: (k) => (Object.hasOwn(map, k) ? map[k] : null) },
    setItem: { value: (k, v) => {
      if (limit < Infinity && Object.entries(map).reduce((n, [key, text]) => n + (key === k ? 0 : text.length), String(v).length) > limit) throw new Error('QuotaExceededError');
      map[k] = String(v);
    } },
    removeItem: { value: (k) => { delete map[k]; } },
  });
  return map;
}
export const noStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };

/** Flushes what the promises have to do. Games load without a timer. */
const settle = async () => { for (let i = 0; i < 12; i++) await null; };

/** @param {{ lag?: (from: object, to: object, msg: object) => number, meet?: (a: object, b: object) => number }} o  how long a message takes, and how long until two pages have found each other */
export function world({ lag = () => 50, meet = () => 300, seed = null } = {}) {
  let time = 1_700_000_000_000, order = 0, ids = 0;
  const queue = [], pages = new Set(), links = [], wire = [];

  // ---- one queue, a binary heap
  const before = (a, b) => a.at < b.at || (a.at === b.at && a.order < b.order);
  function plan(ms, fn, page = null) {
    const e = { at: time + Math.max(0, Math.round(ms)), order: order++, fn, page };
    let i = queue.push(e) - 1;
    while (i && before(queue[i], queue[(i - 1) >> 1])) { const p = (i - 1) >> 1; [queue[i], queue[p]] = [queue[p], queue[i]]; i = p; }
    return e;
  }
  function pop() {
    const first = queue[0], last = queue.pop();
    if (queue.length) {
      queue[0] = last;
      for (let i = 0; ;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < queue.length && before(queue[l], queue[m])) m = l; if (r < queue.length && before(queue[r], queue[m])) m = r; if (m === i) break; [queue[i], queue[m]] = [queue[m], queue[i]]; i = m; }
    }
    return first;
  }

  // ---- links between pages. `has`: who still knows of it. `wait`: what is on its way to somebody who cannot hear it now
  const walls = new Set(); // pairs of people who cannot reach each other
  const wall = (a, b) => [a.name, b.name].sort().join('|');
  const awake = (p) => p.open && !p.frozen;
  const reach = (a, b) => awake(a) && awake(b) && a.online && b.online && !walls.has(wall(a, b));
  const linkOf = (a, b) => links.find((l) => l.has.get(a) && l.other(a) === b);

  function pair(a, b) {
    for (const old of links.filter((l) => l.has.has(a) && l.has.has(b))) { old.has.clear(); links.splice(links.indexOf(old), 1); }
    const l = { has: new Map([[a, true], [b, true]]), live: new Map([[a, true], [b, true]]), wait: new Map([[a, []], [b, []]]), last: new Map([[a, 0], [b, 0]]), down: 0, other: (p) => (p === a ? b : a) };
    links.push(l);
    for (const p of [a, b]) p.fire('peer', { id: l.other(p).id });
  }
  function arrive(l, to, text) {
    if (!l.has.get(to) || !to.open) return;
    if (!reach(to, l.other(to)) || l.wait.get(to).length) { l.wait.get(to).push(text); return; }
    const msg = JSON.parse(text);
    if (!l.live.get(to)) { l.live.set(to, true); to.fire('link', { id: l.other(to).id, live: true }); } // whoever hears something knows that the other one is there
    w.tamper?.(to, msg);
    to.fire('message', msg, l.other(to).id);
  }
  /** Somebody came, went, slept, woke, or a cable was cut: what does everybody notice? */
  function check() {
    const all = [...pages].filter((p) => p.open);
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
      const l = links.find((x) => x.has.has(a) && x.has.has(b));
      if (!reach(a, b)) {
        if (!l || l.down) return;
        l.down = ++order;
        l.since = time;
        const { down } = l;
        plan(LOST_MS, () => { if (l.down === down) for (const p of [a, b]) lose(l, p); });
        plan(GIVE_UP_MS, () => { if (l.down === down) for (const p of [a, b]) giveUp(l, p); });
        return;
      }
      if (l && l.has.get(a) && l.has.get(b)) {
        if (!l.down) return;
        l.down = 0;
        plan(meet() / 3, () => {
          if (l.down || !reach(a, b)) return;
          for (const p of [a, b]) { if (!l.live.get(p)) { l.live.set(p, true); p.fire('link', { id: l.other(p).id, live: true }); } }
          for (const p of [a, b]) for (const text of l.wait.get(p).splice(0)) p.fire('message', JSON.parse(text), l.other(p).id);
        });
      } else if (!a.meeting.has(b)) {
        a.meeting.add(b); b.meeting.add(a);
        plan(meet(a, b), () => { a.meeting.delete(b); b.meeting.delete(a); if (!reach(a, b)) return check(); return pair(a, b); });
      }
    }));
  }
  const lose = (l, p) => { if (p.frozen) { p.late.push(() => plan(LOST_MS, () => { if (l.down) lose(l, p); })); return; } if (!p.open || !l.has.get(p) || !l.live.get(p)) return; l.live.set(p, false); p.fire('link', { id: l.other(p).id, live: false, silent: time - l.since }); };
  const giveUp = (l, p) => { if (p.frozen) { p.late.push(Object.assign(() => { if (l.down) giveUp(l, p); }, { giveUp: true })); return; } if (!p.open || !l.has.get(p)) return; l.has.set(p, false); p.fire('gone', { id: l.other(p).id, why: 'lost' }); };

  // ---- pages
  /** @param {string} name  one person at one browser @param {object} o  options of createSession, and `storage`, `skew` */
  function open(name, { storage = null, skew = 0, ...rest } = {}) {
    const sights = new Set(), doc = { visibilityState: 'visible', addEventListener: (_, fn) => sights.add(fn), removeEventListener: (_, fn) => sights.delete(fn) };
    const subs = {}, p = { name, id: `${name}${++ids}`, open: true, frozen: false, online: true, meeting: new Set(), late: [], updates: [], mounts: [], notices: [], log: [], state: undefined, ask: null, storage, from: time, to: Infinity };
    p.fire = (type, ...v) => { if (!p.open) return; if (p.frozen) { p.late.push(() => p.fire(type, ...v)); return; } for (const fn of [...(subs[type] ?? [])]) fn(...v); };
    const later = (fn, ms) => plan(ms, () => { if (!p.open) return; if (p.frozen) p.late.push(fn); else fn(); }, p);
    p.transport = {
      me: p.id,
      get status() { const mine = links.filter((l) => l.has.get(p)); return { phase: mine.some((l) => l.live.get(p)) ? 'connected' : mine.length ? 'reconnecting' : 'waiting', path: 'local', rtt: null, detail: '' }; },
      on(type, fn) { (subs[type] ??= new Set()).add(fn); return () => subs[type].delete(fn); },
      send(msg, { to, volatile } = {}) {
        const text = JSON.stringify(msg);
        for (const l of links) {
          if (!l.has.get(p) || (to && l.other(p).id !== to)) continue;
          const q = l.other(p);
          if (volatile && !reach(p, q)) continue;
          wire.push({ from: p.name, to: q.name, text });
          globalThis.TRACE?.(time, p.id, q.id, text);
          l.last.set(q, Math.max(l.last.get(q), time + lag(p, q, msg)));
          const at = l.last.get(q);
          plan(at - time, () => { if (volatile && !reach(p, q)) return; arrive(l, q, text); });
        }
      },
      check(id) { const l = links.find((x) => x.has.get(p) && x.other(p).id === id); if (l) plan(CHECK_MS, () => { if (l.down || !reach(p, l.other(p))) lose(l, p); }); },
      close() { w.close(p); },
    };
    p.session = createSession({
      transport: p.transport, room: 'r', pid: name, gameIds: Object.keys(DEFS), seatsOf: (id) => SEATS[id], hasBots: (id) => !rest.loadGame && Boolean(DEFS[id].bot), loadGame: async (id) => DEFS[id], storage, seed, doc,
      profile: { name: name.replace(/\d+$/, ''), color: null, flag: null }, clock: () => time + skew, later, cancel: (e) => { if (e) e.fn = () => {}; }, ...rest,
    });
    /** Is there a way from this page to that one? */
    p.hears = (q) => reach(p, q);
    /** The person looks at this page, or at something else. */
    p.look = (on) => { doc.visibilityState = on ? 'visible' : 'hidden'; for (const fn of [...sights]) fn(); };
    p.session.on('match', (m) => p.mounts.push(m));
    p.session.on('state', (state, info) => { p.state = state; p.updates.push({ state, info }); p.onUpdate?.(state, info); });
    p.session.on('ask', (a) => { p.ask = a; });
    for (const type of ['joined', 'left', 'answer', 'version', 'notice']) p.session.on(type, (v) => p.log.push([type, v]));
    pages.add(p);
    check();
    return p;
  }

  const w = {
    wire, pages, open, plan,
    get time() { return time; },
    /** Closes a page the way a browser does. `bye` false: it crashed, or the phone killed it. */
    close(p, bye = true) {
      if (!p.open) return;
      if (bye && !p.frozen) p.session.flush();
      const mine = links.filter((l) => l.has.get(p)), heard = mine.filter((l) => bye && reach(p, l.other(p)));
      p.open = false;
      p.to = time;
      pages.delete(p);
      for (const l of mine) {
        const q = l.other(p);
        if (heard.includes(l)) plan(lag(), () => { if (l.has.get(q)) { l.has.set(q, false); q.fire('gone', { id: p.id, why: 'bye' }); } });
        else { if (!l.down) l.since = time; const down = l.down = l.down || ++order; plan(LOST_MS, () => { if (l.down === down) lose(l, q); }); plan(GIVE_UP_MS, () => { if (l.down === down) giveUp(l, q); }); }
      }
      check();
    },
    freeze(p) { p.frozen = true; check(); },
    /** `forgets` false: the others are back before it notices that they were gone, so all it hears is that it has met them. */
    async wake(p, forgets = true) { p.frozen = false; for (const fn of p.late.splice(0)) { if (fn.giveUp && !forgets) continue; fn(); await settle(); } check(); },
    online(p, on) { p.online = on; check(); },
    cut(a, b, on = true) { if (on) walls.add(wall(a, b)); else walls.delete(wall(a, b)); check(); },
    async run(ms = 1000) {
      const end = time + ms;
      await settle();
      while (queue.length && queue[0].at <= end) {
        const e = pop();
        time = Math.max(time, e.at);
        if (e.page && !e.page.open) continue;
        e.fn();
        await settle();
      }
      time = end;
    },
    /** Runs until `done()` is true. @returns {number} how long that took, or Infinity */
    async until(done, most = 60_000, every = 100) {
      const start = time;
      while (time - start < most) { if (done()) return time - start; await w.run(every); }
      return done() ? time - start : Infinity;
    },
  };
  return w;
}

/**
 * What two people have seen together never disappears as long as one of them is in the room and nobody ends the match. look() now and then, and in the end lost() says what is gone.
 * Two against two, that is another matter: when both pairs have gone on, one of them has to give way.
 */
export function witness() {
  const seen = []; // { m, a, b, facts, only }: two pages of different people (with one seat they are the same person), and what both of them showed. only: it is no loss for these two, but others may have to give way to it. Also if one of them still sees a bot on the seat of the other one
  const stored = (p) => { const m = JSON.parse(p.storage?.getItem('mp:room:r') ?? 'null')?.match; return m?.id === p.session.match?.id ? m?.state : null; }; // whoever only watches has it as well
  const factsOf = (p, { session } = p, state = session.seat === null ? stored(p) : p.state) => (!session.match || !state ? null : DEFS[session.match.game].logic === secret.logic ? (state.played ?? []).map((card, k) => `${k}: ${card}`) : state.cells.flatMap((seat, i) => (seat === null ? [] : [`${i}: ${seat}`])));
  const within = (a, b) => a.every((x) => b.includes(x));
  /** The same person, and one page knows what the other one did. Not if there is no storage, and not if both were open at the same time: one of the tabs may have been asleep or offline. */
  const same = (p, q) => p === q || (p.name === q.name && p.storage !== null && (p.to <= q.from || q.to <= p.from));
  return {
    /**
     * @param {object[]} pages  whose screens have been still for long enough that it is in their storage, too
     * @param {boolean} [flux]  no, they come together this very second, one after the other
     */
    look(pages, flux = false) {
      const all = pages.map((p) => ({ p, m: p.session.match?.id, seat: p.session.seat, plays: p.session.seat !== null, facts: factsOf(p) })).filter((x) => x.facts);
      all.forEach((a, i) => { for (const b of all.slice(i + 1)) if (a.p.name !== b.p.name && a.m === b.m && (!a.plays || a.seat !== b.seat) && (flux ? a.plays && b.plays : a.plays || b.plays)) {
        if (a.p.session.players.some((x) => x.bot) && !a.p.hears(b.p)) continue; // a bot does the same on every page, so two who are cut off from each other see the same moves of it, but not together
        const only = flux || !a.plays || !b.plays || a.p.session.players[b.seat].bot || b.p.session.players[a.seat].bot, facts = a.facts.filter((x) => b.facts.includes(x)), before = seen.find((s) => s.m === a.m && s.a === a.p && s.b === b.p && s.only === only && within(s.facts, facts));
        const { over } = a.p.session.match;
        if (before) Object.assign(before, { facts, over }); else seen.push({ m: a.m, a: a.p, b: b.p, facts, only, over }); // nobody has moved yet: they still sit there together
      } });
    },
    /**
     * @param {(p: object) => boolean} isIn  is that page still there, or back again?   @param {boolean} [ends]  somebody may have ended a match
     * @param {boolean} [solo]  somebody may have played alone: that goes on, even if the others remember a match that is over
     */
    lost(pages, isIn, ends = true, solo = false) {
      const last = pages.find((p) => p.session.match && p.session.seat !== null && p.state), m = last?.session.match.id, facts = last ? factsOf(last) : [];
      for (const s of seen) {
        if (s.only || !s.facts.length || ((ends || (solo && s.over)) && s.m !== m) || !(isIn(s.a) || isIn(s.b)) || (s.m === m && within(s.facts, facts))) continue;
        const others = seen.some((o) => o.m === m && ![o.a, o.b].some((p) => same(p, s.a) || same(p, s.b)) && within(o.facts, facts) && (s.m !== m || !within(o.facts, s.facts)));
        if (!others) return `${s.a.id} and ${s.b.id} have seen ${s.facts.filter((x) => s.m !== m || !facts.includes(x)).join(', ')} together, and it is gone`;
      }
      return '';
    },
  };
}

/** Everybody who can see everybody agrees: one host, the same people, the same choice, the same match with the same state. Returns what is wrong, or ''. */
export function discord(pages) {
  const all = [...pages].filter((p) => p.open && !p.frozen), hosts = all.filter((p) => p.session.isHost);
  if (hosts.length !== 1) return `${hosts.length} hosts: ${hosts.map((p) => p.id)}`;
  const told = (p) => ['full', 'moved', 'choose'].includes(p.session.status.phase);
  const inside = all.filter((p) => !told(p)), [first] = inside;
  for (const p of inside) {
    const s = p.session, f = first.session;
    if (JSON.stringify(s.people.map((x) => x && [x.name, x.color, x.flag, x.connected])) !== JSON.stringify(f.people.map((x) => x && [x.name, x.color, x.flag, x.connected]))) return `people differ: ${p.id} ${JSON.stringify(s.people)} / ${first.id} ${JSON.stringify(f.people)}`;
    if (s.place === null) return `${p.id} has no place`;
    if (s.lobby.game !== f.lobby.game || !isDeepStrictEqual(s.lobby.options, f.lobby.options)) return `lobby differs: ${p.id} ${JSON.stringify(s.lobby)} / ${first.id} ${JSON.stringify(f.lobby)}`;
    if (s.match?.id !== f.match?.id) return `match differs: ${p.id} ${s.match?.id} / ${first.id} ${f.match?.id}`;
  }
  const places = inside.map((p) => p.session.place);
  if (new Set(places).size !== places.length) return `two on one place: ${places}`;
  for (const p of inside) if (p.session.partnerOnline !== inside.length > 1) return `${p.id}: partnerOnline is ${p.session.partnerOnline}`;
  const players = inside.filter((p) => p.session.match && p.session.seat !== null);
  if (new Set(players.map((p) => p.session.seat)).size !== players.length) return 'two on one seat';
  const open = players.filter((p) => p.session.match.def.predict).map((p) => JSON.stringify(p.session.state));
  if (new Set(open).size > 1) return `states differ:\n${players.map((p) => `${p.id} ${JSON.stringify(p.session.state)}`).join('\n')}`;
  return '';
}
