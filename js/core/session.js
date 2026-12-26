// Who is in a room, which page runs it, and the match they play, for up to four people over any transport. No DOM in here: it also runs in Node.
//
// A room belongs to everybody who has its link. Every page keeps a copy of all of it (copy.js). One page at a time runs the room, the host: it puts what
// people do in order and tells the others. When it goes away another page takes over, and the newest copy anybody still has is the one that counts.
// Who runs the room has nothing to do with who made it or who sits where, and nobody on the screen hears of it.
//   predict: true   the host broadcasts ordered actions; the others replay them and keep their own unconfirmed ones on top, so a click shows at once
//   predict: false  the host also sends view(state, seat), and only that is shown. The copy knows more than the screen (trust model: friends)
// Bots sit on seats of a match, not in the room (bots.js). The host asks them, and what they do goes the way of every other move.
//
// Between any two pages:
//   hello        who I am, whom I take for the host and how new my copy is. Once when we meet, and again to whoever becomes the host
//   host         this page runs the room from now on. Everybody passes it on. The higher term wins, then the smaller id, and nobody goes back to an older one
//   iam          I am somebody else: the host has found out that I am a person it knows, in another browser, or I say so myself. `was`: it only takes me for them, see guessSeat()
//   pull, copy   give me your copy, it is newer than mine
//   version      we run different versions of the site. This shape must never change: { t: 'version', v }
//   bye          I leave the room for good
//   ask, answer, cancel   restart in the middle of a match?      side   from a game to itself      tell   see talk.js
// To the host:    act, want, sync, profile, got   From the host:   room, match, do, view, ack, whole, fail, full, choose
import { PROTOCOL } from '../config.js';
import { botLook, bots, isBot } from './bots.js';
import { beats, cleanBy, cleanCopy, cleanDone, cleanEnded, cleanSeats, createShelf, isNear, kindOf, sharedBeside, time } from './copy.js';
import { MOST, cleanPeople, cleanProfile, dress } from './people.js';
import { createRng, randomId } from './rng.js';
import { hashState, isInt, isObj, isStr, normalizeOptions, shallowOptions } from './values.js';

/** Milliseconds. */
const WAIT = {
  fresh: 3000,    // this page has just been opened and nobody is here: how long until it goes on alone
  bye: 6000,      // the page that ran the room is gone, most likely it is only being refreshed
  lost: 4000,     // it does not answer. The transport has already waited for some seconds
  others: 2000,   // the same, but there is somebody else to go on with
  claim: 2500,    // whoever should run the room now does not say so: the next one
  second: 15000,  // a page that is told to be the second one (?role=guest) is in no hurry to run the room
  gather: 1500,   // for everybody to say how new their copy is
  pull: 3000,     // for a copy to arrive
  again: 1500,    // the host has not told me how things stand: ask again
  stale: 15000,   // what somebody wanted is not done any more after that time
  hold: 15000,    // a place is kept this long for whoever has just gone: they are probably only refreshing. That takes a slow phone 5 to 9 seconds
  guess: 6000,    // the same, before somebody without a name is taken for them. That may be wrong, and is put right if they are back within `hold`
  settle: 2000,   // this page has just been opened: whoever else is here will have said hello by then
  near: 4000,     // a page falls silent, and another one came in at most so long before that: that is the same person
  check: 3500,    // to find out whether the people of a full room are really still there
  beat: 4000,     // while a page is awake it does something at least that often
  asleep: 10000,  // so if nothing at all has happened for that long, it was asleep
  wake: 9000,     // for the others to answer after that, or for the transport to find out that they are gone
  clock: 1000,    // the clock of the room is further away from what I thought: take what the host says, until I have measured it
};
const KEEP_LOG = 200, KEEP_HELD = 50, MOST_WAITING = 5000, MAX_RESYNCS = 5, SAVE_DELAY_MS = 250, LEAVE_GRACE_MS = 1500;
const ASK_MS = 60, LATE_MS = 500, LEARN_MS = 5000; // bots: asked so long after a change, their timer is late, their file did not come: try again

/**
 * @param {object} o
 * @param {object} o.transport    see ARCHITECTURE.md, "Transport"
 * @param {string} o.room
 * @param {string} o.pid          this person in this room: the same for every page this browser opens. See the event `identity`
 * @param {number} [o.after]      this page counts as opened later than that, whatever its clock says (`newest`)
 * @param {number} [o.wanted]     the place this person would like, if it is free
 * @param {boolean} [o.alone]     this page has only just made the room, or it was made to play alone: as long as nobody else has been in it, there is nobody to wait for
 * @param {boolean} [o.first]     for tests: true runs the room whenever it can, false only if nobody else does
 * @param {boolean} [o.phone]     phones fall asleep, so somebody else runs the room if there is a choice
 * @param {{name: string, color: string|null, flag: string|null}} o.profile   no colour or flag: any will do
 * @param {string[]} o.gameIds    games anybody may choose
 * @param {(id: string) => [number, number]} [o.seatsOf]   how few and how many can play it
 * @param {(id: string) => boolean} [o.hasBots]            may bots take the seats that are left?
 * @param {(id: string) => Promise<object>} o.loadGame     resolves to a game definition, ready to mount
 * @param {string[]} [o.palette]  allowed colours
 * @param {string[]} [o.flags]    known flag ids
 * @param {Storage} [o.storage]   the copy of the room goes here
 * @param {string} [o.seed]       fixed seed for tests (first match; later rounds derive from it)
 * @param {() => number} [o.clock]
 * @param {number} [o.protocol]   version of the messages, see js/config.js
 * @param {Document} [o.doc]      says whether anybody is looking at this page
 */
export function createSession({
  transport, room, pid, after = 0, wanted = 1, alone = false, first = null, phone = false, profile, gameIds, seatsOf = () => [2, 2], hasBots = () => false, loadGame,
  palette = ['#ff7a66', '#41cdbb', '#6db3ff', '#b4d95a'], flags = [], storage = null, seed = null, clock = Date.now, protocol = PROTOCOL, doc = globalThis.document,
  later = (fn, ms) => { const id = setTimeout(fn, ms); id.unref?.(); return id; }, cancel = (id) => clearTimeout(id),
}) {
  const known = { palette, flags }, shelf = createShelf(storage, room), listeners = {}, offs = [];
  let closed = false;

  // This page, and the others this one is connected to. Both have the same facts about them.
  const me = { id: transport.me, pid, born: Math.max(clock(), after + 1), phone, first, wanted, wish: cleanProfile(profile, known), live: true, greeted: true, same: true, at: 0, l: 0, shared: 0, kind: 0, knocked: 0, checked: 0, told: null, ended: [], taken: null };
  const pages = new Map();
  const newPage = (id) => ({
    id, live: true, greeted: false, same: true, pid: id, born: 0, phone: false, first: null, wanted: 1, wish: cleanProfile(null, known),
    at: 0, l: 0, shared: 0, kind: 0, follows: null, final: false, // how new its copy is, whom it takes for the host, and whether that is its last word
    has: 0,                                                        // I run the room, and it has confirmed everything up to there
    judged: false,                                                 // I run the room and have compared its copy with mine. Whatever I do from then on does not make its copy better
    said: null, heard: false, hellos: 0, hello: 0,                 // what I told it about my copy, and whether it has told me since how things stand. How often I said hello, and the last one I have heard
    knocked: 0, last: 0, checked: 0, pulled: 0, missed: 0, expected: 0, slow: 0, asked: 0, far: false, corrected: 0, told: null, open: false, w: 0, room: '', held: [], stuck: null, ended: [],
    taken: null,                                                   // { pid, at, asleep }: since then the room takes it for somebody else, see guessed(). This is what it had said itself
    hidden: false,                                                 // it is open, but in the background
  });
  const dead = new Map();   // pages that said goodbye ('bye'), or were given up ('lost')
  const tabs = new Map();   // person -> { born, until }: the newest tab of theirs has gone, and is probably only being refreshed

  // The room, as this page knows it.
  let at = 0, next = 0, count = 0;       // when something happened last, whose turn it is to start, matches so far
  let shared = 0;                        // up to there somebody else who plays has it, too, see copy.js. What this page has done since then as the host may have reached nobody
  const been = new Set();                // every `at` that this copy has had here
  let people = Array(MOST).fill(null);   // by place: { pid, name, color, flag, wish, since, left, page, born, here, gone }. gone: since when, 1 if I have never seen them
  let lobby = { at: 0, game: gameIds[0] ?? null, options: {}, start: 0, bots: 0 }; // start: when somebody pressed Start, by the clock of this page. 0: nobody has. See startMatch(). bots: so many were on that button
  let match = null, fetching = false;    // fetching: the module of the game that is about to start

  // Who runs it.
  let host = null;          // { term, id, left, over }: the best claim so far. over: it was mine, and I have given it up
  let top = 0;              // the highest term so far
  let solo = false;         // nobody else is here, so this page goes on alone
  let ready = false;        // host or alone: I have seen everybody's copy
  let open = false;         // the host has told me how things stand
  let gatherUntil = 0, noHost = clock(), told = null, offer = null, bumped = false;
  let playing = null, askAt = 0, asks = 0; // the match the host says is on, when to ask it again, and how often I have
  let coming = null;                       // the host has told me how new its copy is, but the match itself is still on its way
  let soon = null, looked = 0;             // the match in the copy of this browser, while its game is being fetched. The newest copy in there I have read
  let unread = false;                      // there is a match in it, but the server did not give me the game
  let again = null;                        // "Play again" waits for somebody who has only just gone: { m, o, t }
  const away = [];                         // by place: since when this page has not seen that person. 0: they are here

  const opened = clock();
  let met = 0;               // when the first other page showed up
  let actionN = 0;
  const log = [];            // my own actions: { n, a, at, s, m }. Whatever is missing in the copy that counts goes out again, see pending()
  let wantN = 0, ask = null, resyncs = 0, asking = false, wholeAt = 0;
  let todo = [];             // what only a host can do, while I do not reach one: { k, x, t }
  let asked = [];            // the same, when I did, but it has not said yet that it heard me: { w, k, x, t }

  // -------------------------------------------------------------- events

  function on(type, fn) { (listeners[type] ??= new Set()).add(fn); return () => listeners[type].delete(fn); }
  function emit(type, ...args) {
    for (const fn of [...(listeners[type] ?? [])]) {
      try { fn(...args); } catch (err) { console.error(`[session] ${type} listener failed`, err); }
    }
  }

  // Every change runs as a job. A job started from inside another one (dispatch inside update) waits for it to finish.
  const jobs = [];
  let busy = false;
  function run(job) {
    if (closed) return;
    jobs.push(job);
    if (busy) return;
    busy = true;
    try {
      while (jobs.length && !closed) {
        const job = jobs.shift();
        try { job(); } catch (err) { console.error('[session]', err); }
      }
    } finally { busy = false; }
    if (!closed) think();
  }

  const send = (msg, to, volatile = false) => { if (!closed && to) transport.send(msg, { to, volatile }); };
  const now = () => Math.round(clock() + offset); // the clock of the room. It goes on when another page takes over: states contain times
  const tick = (last) => Math.max(last + 1, now());
  /** Pages that have only just met may have very different clocks. So what they tell each other is how long ago it was. */
  const ago = (time) => (time ? Math.max(1, clock() - time) : 0);

  // -------------------------------------------------------------- who is who

  /** A page that is only taken for somebody's, and has not been for long. If `q` is a page of theirs, that is wrong, but a phone that has been put away proves nothing by waking up. */
  const guessed = (p, q = null) => p.taken !== null && clock() - p.taken.at < WAIT.hold && !(q && q.id === p.taken.asleep);
  /** Of two pages of one person the newer one counts. But not if it is only taken for theirs. */
  const newer = (a, b) => (a.born > b.born || (a.born === b.born && a.id > b.id)) && !(guessed(a, b) && !guessed(b));
  /** The same person has a newer tab of this room, or had one until a moment ago and is refreshing it. */
  function outdone(p) {
    if (p !== me && p.pid === pid && newer(me, p)) return true;
    for (const q of pages.values()) if (q !== p && q.live && q.greeted && q.same && q.pid === p.pid && newer(q, p)) return true;
    const tab = tabs.get(p.pid);
    return Boolean(tab && tab.born > p.born && clock() < tab.until);
  }
  /** This browser belongs to somebody the room knows already. From now on it says so itself, and among all pages of theirs the newest counts. */
  /** `told`: the host has found that out, and knows what I said last. So it is not told again. */
  function become(x, told = false) {
    me.born = Math.max(me.born, x.born);
    if (x.pid === pid) return;
    me.taken = x.taken ? { pid, at: clock() - x.taken, asleep: x.asleep ?? null } : null;
    pid = me.pid = x.pid;
    for (const p of pages.values()) if (!told || p.id !== host?.id) send({ t: 'iam', n: ++p.hellos, pid, born: me.born, ...was() }, p.id); // also to those whose hello is still on its way: mine said something else
    emit('identity', pid);
  }
  const was = () => (me.taken ? { was: me.taken.pid, ago: ago(me.taken.at), asleep: me.taken.asleep } : {});
  const takenOf = (msg) => (isStr(msg.was) && msg.was && isInt(msg.ago) ? { pid: msg.was, at: clock() - msg.ago, asleep: isStr(msg.asleep, 32) ? msg.asleep : null } : null);
  /** The host has found out that a page belongs to `x`, in another browser. `guess`: it only looks like that. */
  function isThem(p, x, guess = false, asleep = null) {
    p.born = Math.max(p.born, x.born + 1);
    if (p === me) return become({ pid: x.pid, born: p.born, taken: guess ? 1 : 0, asleep });
    p.taken = guess ? { pid: p.pid, at: clock(), asleep } : null;
    p.pid = x.pid;
  }
  const others = () => [...pages.values()].filter((p) => p.live && p.greeted && p.same);
  const lives = (id) => id === me.id || Boolean(pages.get(id)?.live);
  const gone = (id) => dead.has(id) || (pages.has(id) && outdone(pages.get(id)));
  const leads = () => host?.id === me.id && !host.over && !outdone(me);
  const hostAlive = () => Boolean(host && (host.id === me.id ? leads() : pages.get(host.id)?.live && pages.get(host.id).same && !gone(host.id)));
  const runs = () => solo || leads();

  const myPlace = () => { const i = told === 'moved' ? -1 : people.findIndex((x) => x && !x.left && x.pid === pid); return i < 0 ? null : i; };
  const placeOf = (page) => { const i = people.findIndex((x) => x && !x.left && x.page === page); return i < 0 ? null : i; };
  /** Is this person here? The host sees for itself. The others believe it, and use their own eyes when it is gone. */
  const isOn = (x) => Boolean(x && !x.left && ((x.pid === pid && told !== 'moved') || (runs() || !open || !hostAlive() ? pages.get(x.page)?.live : x.here)));
  const present = () => people.flatMap((x, place) => (isOn(x) ? [place] : []));
  const seatIn = (m, place) => { const s = place === null ? -1 : m.seats.indexOf(place); return s < 0 ? null : s; };
  /** I run the room: the pages of everybody who is here with me. One that has only just come back may not have said anything yet. */
  const mates = () => present().map((i) => (people[i].pid === pid ? null : pages.get(people[i].page))).filter(Boolean);
  /** So long a place is still kept for somebody who has only just gone, and is probably refreshing the page. */
  const holds = (i) => (people[i] && !people[i].left && !isOn(people[i]) ? Math.max(0, (away[i] || clock()) + WAIT.hold - clock()) : 0);

  /**
   * Bots in the next match of a game: how many there will be, and how few and how many there can be with the people who are here. `table`: so many seats somebody wants to have. If nobody
   * has said that, there are no more of them than it takes. It is a number of seats and not of bots, so whoever comes in takes the seat of a bot.
   */
  function botsFor(game, table = lobby.options[game]?.seats) {
    const here = present().length, [min, max] = seatsOf(game);
    if (!here || here > max || !hasBots(game)) return { n: 0, least: 0, most: 0 };
    const least = Math.max(0, min - here), most = max - here;
    return { n: Math.min(most, Math.max(least, isInt(table) ? table - here : 0)), least, most };
  }
  /**
   * Who sits at the table of the next match: everybody who is here, then the bots. Null if too few or too many are here. `most`: there are never more bots than whoever pressed the button
   * has seen there. If it was meant for a friend who is gone at this moment, no bot takes that seat. `last`: the same ones may go on together, however many are here.
   */
  function whoPlays(game, { table, most = lobby.bots, last = null } = {}) {
    const here = present(), [min, max] = seatsOf(game), { n, least } = botsFor(game, table), extra = Math.min(n, most);
    if (extra >= least && here.length + extra >= min && here.length <= max) return [...here, ...bots(extra)];
    return last && last.length >= min && last.length <= max && last.every((p) => isBot(p) || here.includes(p)) ? [...last] : null;
  }
  const sameAgain = () => whoPlays(match.game, { table: match.seats.length, most: match.seats.filter(isBot).length, last: match.seats });

  // -------------------------------------------------------------- what the screens get

  let shownPeople = [], shownPlayers = [], shownOver = false, status = { ...transport.status }, shownStatus = '';
  const seen = [];          // by place: the page that person was looking at last

  const publicPeople = () => people.map((x, place) => (x ? { place, name: x.name || `Player ${place + 1}`, color: x.color, flag: x.flag, connected: isOn(x), left: x.left, me: x.pid === pid } : null));
  const publicMatch = () => match && {
    id: match.id, game: match.game, def: match.def, options: match.options, round: match.round, startingSeat: match.startingSeat, over: match.over,
    seat: match.seat, seats: match.seats.length,
  };
  const publicLobby = () => ({ game: lobby.game, options: lobby.options, starting: lobby.start > 0 });

  function phaseNow() {
    const s = { ...transport.status };
    if (told) return { ...s, phase: told, path: null, rtt: null };
    if (present().some((p) => p !== myPlace())) return { ...s, phase: 'connected' };
    if (s.phase !== 'connected') return s;
    // Some page is there, but nobody else is in the room: it has not come in yet, or it is only another tab of mine.
    return { ...s, path: null, rtt: null, ...(runs() ? { phase: 'waiting', detail: 'Nobody else has this room open' } : { phase: 'connecting', detail: 'Connecting…' }) };
  }

  const someone = (place) => (isBot(place) ? { place, ...botLook(place, people, palette), connected: true, left: false, me: false } : { place, name: `Player ${place + 1}`, color: palette[place], flag: flags[place] ?? '', connected: false, left: true, me: false });
  /** By seat in a match, and whether the others go on without them. In the lobby: everybody. */
  const publicPlayers = (list) => (match ? match.seats.map((place, seat) => ({ seat, passed: match.gone[seat], bot: isBot(place), ...(list[place] ?? someone(place)) }))
    : list.filter(Boolean).map((x, seat) => ({ seat, ...x })));

  /** Tells the screens what is different: who is here, how I am connected, on which seat I am. */
  function refresh() {
    const list = publicPeople(), players = publicPlayers(list);
    const table = JSON.stringify(players) !== JSON.stringify(shownPlayers), over = Boolean(match?.over), changed = table || over !== shownOver || JSON.stringify(list) !== JSON.stringify(shownPeople);
    shownPeople = list; shownPlayers = players; shownOver = over;
    status = phaseNow();
    const text = JSON.stringify(status), other = text !== shownStatus;
    shownStatus = text;

    if (changed) emit('players', shownPlayers);
    if (table) emit('table', shownPlayers); // whoever only comes to watch does not bother those who play
    if (other) emit('status', status);
    if (match) { const seat = seatIn(match, myPlace()); if (seat !== match.seat) { match.seat = seat; if (!told) { applyMine(); mount(true); } } }
    people.forEach((x, place) => {
      away[place] = isOn(x) ? 0 : away[place] || clock();
      if (!isOn(x) || x.pid === pid || !x.page || seen[place] === x.page) return;
      seen[place] = x.page;
      if (!told) emit('joined', { place, name: list[place].name });
    });
    if (ask) {
      if (!ask.mine && !lives(ask.from)) { ask = null; emit('ask', null); }
      else if (ask.mine) { for (const id of ask.waiting) if (!lives(id)) ask.waiting.delete(id); if (!ask.waiting.size) ask = null; }
    }
  }

  // -------------------------------------------------------------- who runs the room

  let timer = null, due = Infinity;
  /** Think about it again after this time, if not earlier. */
  function look(ms) {
    const t = clock() + Math.max(20, ms);
    if (t >= due) return null;
    cancel(timer);
    due = t;
    timer = later(() => { due = Infinity; run(change); }, t - clock());
    return null;
  }

  /** Something is different: somebody came or went, or said something about themselves. */
  function change() {
    if (loading) return; // what is on its way may change everything
    cancel(timer);
    timer = null;
    due = Infinity;
    for (const [who, tab] of tabs) if (tab.until > clock()) look(tab.until - clock()); else tabs.delete(who);
    decide();
    refresh();
  }

  function decide() {
    const t = clock();
    // This person has opened a newer page, here or on another device, and that one counts. This one goes on listening: when the other one is closed, it is their turn again.
    if (outdone(me) || (open && hostAlive() && people.some((x) => x?.pid === pid && !x.left && x.page && x.page !== me.id && !gone(x.page)))) {
      told = 'moved'; solo = ready = false;
      if (host?.id === me.id) { host.over = true; open = false; }
      return;
    }
    if (told === 'moved') { told = null; noHost = t; open = false; askAt = t; return restore(); } // perhaps this browser knows more than this page. The host says who is here
    if (isBehind()) return restore(() => { for (const p of pages.values()) if (p.live && p.same) greet(p.id); change(); });
    if (leads()) { noHost = 0; return lead(); }
    if (hostAlive()) {
      noHost = 0;
      if (solo) { solo = ready = open = false; greet(host.id); } // it was only out of reach. It may not know what I did meanwhile
      if (open) askWaiting(); // it was silent for a moment, and knows nothing of that
      if (told || (open && playing === (match?.id ?? null))) { askAt = asks = 0; return; }
      if (askAt && askAt <= t) { askAt = 0; asks++; greet(host.id); }
      askAt ||= t + WAIT.again * 2 ** Math.min(asks, 4);
      look(askAt - t);
      return;
    }
    noHost ||= t;
    const rivals = others().filter((p) => !outdone(p)), silent = host && !gone(host.id);
    if (!rivals.length) {
      const left = noHost + patience() - t;
      if (!solo && left > 0) return look(left);
      if (!solo) { solo = true; ready = false; told = offer = coming = null; askNext(); }
      return lead();
    }
    if (silent) { // it does not answer me. Does it answer anybody else?
      const left = noHost + (first === false ? WAIT.second : WAIT.others) - t;
      if (left > 0) return look(left);
      // Rather one that hears it than one that has only been told of it, like me, and not the same one again. Then its answer is all I wait for.
      let asked = rivals.find((p) => p.asked >= noHost);
      if (!asked && (asked = rivals.filter((p) => p.follows === host.id).sort((a, b) => Number(a.far) - Number(b.far) || a.asked - b.asked || rank(a, b))[0])) {
        asked.slow = asked.asked = t;
        send({ t: 'lead', term: top, id: host.id }, asked.id);
      }
      if (asked && t - asked.asked < WAIT.claim) return look(asked.asked + WAIT.claim - t);
    }
    const best = [me, ...rivals.filter((p) => p.slow <= noHost)].sort(rank)[0];
    if (best === me) { claim(); return lead(); }
    best.expected ||= t;
    const left = best.expected + (first === false ? WAIT.second : WAIT.claim) - t;
    if (left > 0) return look(left);
    best.slow = t;
    best.expected = 0;
    return decide();
  }

  /** I have only been told of this host, and have no way to it myself. */
  const isFar = () => Boolean(host) && host.id !== me.id && !pages.has(host.id);

  /** Nobody else runs the room, and the storage knows more than this page: a newer tab of the same person has played on, and is closed by now. */
  const isBehind = () => !(hostAlive() && others().length) && shelf.at(protocol, pid) > Math.max(at, looked);

  function patience() {
    const nobody = alone && people.every((x) => !x || x.pid === pid), wait = !host ? (first === true || nobody ? 0 : WAIT.fresh) : host.left ? 0 : gone(host.id) ? WAIT.bye : WAIT.lost;
    return first === false ? Math.max(wait, WAIT.second) : wait;
  }

  /** The best page to run the room comes first. Everybody has the same facts, so everybody comes to the same answer. */
  const rank = (a, b) => Number(b.first === true) - Number(a.first === true) || Number(a.first === false) - Number(b.first === false)
    || b.at - a.at || b.l - a.l || Number(a.phone) - Number(b.phone) || a.born - b.born || (a.id < b.id ? -1 : 1);

  function claim() {
    host = { term: ++top, id: me.id, left: false, over: false };
    solo = ready = open = false; // what I want now waits until I have heard everybody
    coming = null;
    noHost = 0;
    told = offer = null;
    askNext();
    gatherUntil = clock() + WAIT.gather;
    for (const p of pages.values()) { p.open = false; p.room = ''; p.told = null; p.expected = p.slow = 0; p.final &&= !p.follows; p.judged = false; }
    passOn();
  }
  /** Also to those whose hello is still on its way: mine said something else, and they would go on without waiting for my copy. */
  const passOn = (from) => { const far = isFar(); for (const p of pages.values()) if (p.same && p.id !== from && p.id !== host.id) send({ t: 'host', term: host.term, id: host.id, ...(far && { far }) }, p.id); };

  /** It grows by one with every handover. A number out of nowhere would leave no room for the next ones. Only a page that has just been opened cannot know. */
  const isTerm = (v) => isInt(v) && v < (host ? top + 1e6 : 1e9);
  /** Somebody says who runs the room. It may be news from long ago. */
  function consider(term, id, from) {
    if (!isTerm(term) || !isStr(id, 32) || !id || id === me.id) return;
    top = Math.max(top, term);
    if (host?.id === id) { if (term > host.term) { host.term = term; passOn(from); } return; }
    if (host && (host.term > term || (host.term === term && host.id < id))) {
      if (leads()) insist(from);
      else if (from === id && hostAlive() && pages.get(from)?.corrected < clock() - 1000) { // it runs the room, and does not know that somebody else does. At most once a second, whatever it makes of that
        pages.get(from).corrected = clock();
        send({ t: 'host', term: host.term, id: host.id }, from);
      }
      return;
    }
    if (dead.get(id) === 'lost') dead.delete(id); // whoever says so can hear it, only this page cannot. Then the room is not mine to take: decide() asks somebody who hears it
    follow(term, id, from);
  }
  /** I run the room, and somebody does not know that, or has heard of a higher term. Or of another host with the same one (`tie`), who is gone, but they would wait for that one. */
  function insist(id, tie = false) {
    if (tie || top > host.term) { host.term = ++top; passOn(); } else send({ t: 'host', term: host.term, id: me.id }, id);
  }

  function follow(term, id, from) {
    const met = pages.get(id);
    host = { term, id, left: false, over: false };
    solo = ready = open = asking = false;
    coming = null;
    noHost = clock();
    askNext();
    askAt = 0;
    asks = 0;
    samples = [];
    pings = 0;
    for (const p of pages.values()) p.expected = p.slow = 0;
    passOn(from);
    // Whoever introduces itself as the host has heard the same from me a moment ago, so I will hear how things stand without asking.
    if (met && !(from === id && !met.heard && met.said?.at === stamp() && met.said?.l === lobby.at)) greet(id);
    ping();
  }

  /** How new my copy is. One without a state is worth nothing to anybody. */
  const stamp = () => (match && !match.state ? 0 : at);
  const mine = () => ({ at: stamp(), shared: stamp() && shared, kind: kindOf(match?.state ? match : soon, count) });
  /** The places of those who are here and play. In the lobby that is everybody. */
  const players = () => present().filter((i) => !match || match.seats.includes(i));
  /**
   * I run the room, and a page says how much of what I told it it has. Until then I may be the only one: they may be gone without me knowing it, above all when this page was asleep.
   * As soon as two of those who play have it, nobody who was alone turns it back any more.
   */
  function hears(p, v) {
    if (!p || !isInt(v)) return;
    p.has = Math.max(p.has, v);
    const [, second = 0] = players().map((i) => (people[i].pid === pid ? at : pages.get(people[i].page)?.has ?? 0)).sort((a, b) => b - a);
    if (Math.min(at, second) <= shared) return;
    shared = Math.min(at, second);
    save();
  }
  /** I follow the host, and tell it how much I have. */
  const got = () => { if (open && !coming) send({ t: 'got', at: stamp() }, host?.id, true); };
  function greet(id, again = false) {
    const p = pages.get(id);
    if (!p) return;
    Object.assign(me, mine(), { l: lobby.at });
    p.hellos++;
    if (p.said?.at !== me.at || p.said.l !== me.l) p.said = { at: me.at, l: me.l, n: p.hellos };
    p.heard = false;
    send({
      t: 'hello', n: p.hellos, v: protocol, pid, born: me.born, phone, first, wanted, profile: me.wish, term: hostAlive() ? host.term : top, host: hostAlive() ? host.id : null, at: me.at, shared: me.shared, kind: me.kind, l: me.l, ended: me.ended, ...was(), ...(again && { again: true }),
    }, id);
  }

  function onHello(msg, p) {
    if (!isInt(msg.v)) return undefined; // nonsense
    if (msg.v !== protocol) {
      p.same = false;
      send({ t: 'version', v: protocol }, p.id);
      if (msg.pid === pid && msg.v < protocol) return change(); // only a tab of my own that is still open from before
      return otherVersion(msg.v);
    }
    if (!p.greeted) p.knocked = clock();
    Object.assign(p, {
      greeted: true, same: true, pid: isStr(msg.pid) && msg.pid ? msg.pid : p.id, born: isInt(msg.born) ? msg.born : 0, phone: msg.phone === true, first: typeof msg.first === 'boolean' ? msg.first : null,
      wanted: isInt(msg.wanted) && msg.wanted < MOST ? msg.wanted : 1, hello: isInt(msg.n) ? msg.n : 0, wish: cleanProfile(msg.profile, known), at: isInt(msg.at) ? msg.at : 0, l: isInt(msg.l) ? msg.l : 0,
      shared: isInt(msg.shared) && isInt(msg.at) ? Math.min(msg.shared, msg.at) : 0, kind: [-1, 0, 1, 2].includes(msg.kind) ? msg.kind : 0, follows: isStr(msg.host, 32) ? msg.host : null, far: false, final: true, judged: false, open: false, room: '', told: null, pulled: 0, ended: cleanEnded(msg.ended), taken: takenOf(msg),
    });
    if (p.at === stamp() || been.has(p.at)) shared = Math.max(shared, p.shared); // it is this copy, as it is or as it was: mine has all of it, and they may know better who else has
    if (isTerm(msg.term)) top = Math.max(top, msg.term);
    if (p.follows && p.follows !== me.id) consider(msg.term, p.follows, p.id);
    else if (leads() && (p.follows !== me.id || top > host.term)) insist(p.id, msg.term === host.term);
    if (msg.again === true) greet(p.id);
    return change();
  }
  function otherVersion(v) {
    if (!others().length) emit('version', { mine: protocol, theirs: isInt(v) ? v : 0 });
    change();
  }

  // -------------------------------------------------------------- running it

  /** I run the room, or I am alone in it. First comes the newest copy, then everybody gets a place. */
  function lead() {
    const t = clock(), all = others();
    if (!ready && !solo) {
      const left = gatherUntil - t;
      if (left > 0 && [...all, ...mates()].some((p) => !p.final)) return look(left);
    }
    const own = mine();
    for (const p of all) if (!p.judged) { p.shared = sharedBeside(p, own); shared = Math.max(shared, sharedBeside(own, p)); }
    const best = all.filter(knowsMore).sort((a, b) => a.missed - b.missed || b.shared - a.shared || b.at - a.at || b.l - a.l)[0];
    if (best) {
      if (!best.pulled) { best.pulled = t; send({ t: 'pull' }, best.id); }
      const left = best.pulled + WAIT.pull - t;
      if (left <= 0) { // It never came. Whoever is in the middle of a match is asked again, twice, and has no place here before that: a click on Start would begin another one with them
        best.pulled = 0;
        if (best.kind < 1 || ++best.missed > 2) best.at = best.l = 0;
        return lead();
      }
      look(left);
      if (!ready && !best.missed) return undefined;
    } else for (const p of all) p.judged = true;
    if (!ready) { ready = true; applyMine(); }
    seatEverybody();
    for (const { k, x } of waiting()) carryOut(k, x, me);
    goAgain();
    return startMatch();
  }

  let beat = clock(), woke = 0, pulse = null; // woke: when this page woke up last
  function feel() { const t = clock(); if (t - beat > WAIT.asleep) woke = t; beat = t; }
  function live() { feel(); pulse = later(live, WAIT.beat); }
  live();
  /**
   * I run the room and want to do something, but this page was asleep and has not heard from everybody since then. They may have gone on without me: first they say how things
   * stand. The transport gives up whoever does not answer.
   */
  function askFirst() {
    feel();
    const silent = leads() && ready ? mates().filter((p) => p.last < woke) : [];
    if (!silent.length) return;
    ready = false;
    gatherUntil = clock() + WAIT.wake;
    for (const p of silent) { p.final = p.judged = false; greet(p.id, true); }
    look(WAIT.wake);
  }

  /** There is something newer in its copy, and I have not looked at that yet. */
  const knowsMore = (p) => p !== me && (p.pulled > 0 || (!p.judged && (beats(mine(), p) || p.l > lobby.at)));

  /** Is that the copy to go on with, and not mine? */
  function isBetter(copy) {
    const its = { at: copy.at, shared: copy.shared, kind: kindOf(copy.match, copy.count) };
    copy.shared = its.shared = sharedBeside(its, mine());
    return beats(mine(), its);
  }

  function onCopy(msg, p) {
    const pulled = p.pulled || clock();
    p.pulled = 0;
    if (!runs()) return change(); // somebody else does by now. Should it be me again, I still know how new that copy is
    p.at = p.l = p.missed = 0;
    const copy = cleanCopy(msg.copy, { protocol, gameIds, known, now: now() });
    if (!copy) return change();
    copy.lobby.start &&= clock() - copy.lobby.start;
    if (copy.lobby.at > lobby.at) lobby = copy.lobby;
    if (copy.match && !copy.match.over && me.ended.includes(copy.match.id)) { copy.match = null; copy.at++; } // see finish()
    if (copy.match?.over && !match && ready) { copy.match = null; copy.at++; } // whoever sits in the lobby does not want to see how it ended yesterday
    if (!isBetter(copy)) return change();
    if (copy.clock !== null) setClock(copy.clock, pulled);
    // If the server does not give me that game just now, somebody who has it already runs the room.
    return adopt(copy, change, () => { if (leads()) { host.over = true; ready = open = false; } send({ t: 'lead', term: top }, p.id); change(); });
  }

  /** Can the game do anything with that state? A copy may be damaged, or somebody has made it up. */
  function isSound({ game, state, seats }, { predict, logic }) {
    try { logic.isOver(state); if (!predict) seats.forEach((_, seat) => logic.view(state, seat)); return true; } catch (err) { console.error(`[${game}] a copy of the match does not fit`, err); return false; }
  }

  /** Go on from another copy: the one of this browser when the page opens, or a newer one of another page. */
  function adopt(copy, done, failed) {
    const settle = (def) => {
      soon = null;
      if (copy.match && !isSound(copy.match, def)) { if (!match && at === copy.at) { at = shared = 0; shelf.clear(); } return done(); } // what somebody else knows is better
      ({ at, shared, people, next, count } = copy); // it is worth as much as it was to whoever had it
      been.clear();
      for (const p of pages.values()) { p.open = false; p.room = ''; p.has = 0; }
      for (const x of people) if (x) { x.page = null; x.here = false; x.gone = 0; }
      const old = match, m = copy.match;
      if (!m) { if (old) endMatch(); return done(); }
      match = { ...m, def, options: normalizeOptions(def.options, m.options), over: false, shown: null, view: null, seat: null };
      match.over = isOver(match);
      match.seat = seatIn(match, myPlace());
      dropIfNews(old);
      applyMine();
      if (old?.id === m.id && old.seat === match.seat) show(true); else mount(true);
      return done();
    };
    const m = copy.match;
    if (!m) return settle(null);
    if (match?.id === m.id) return settle(match.def);
    return withGame(m.game, settle, () => { soon = null; emit('notice', { kind: 'load-failed', game: m.game }); failed(); });
  }

  /**
   * Somebody has ended a match, with "change game" or because they left the room and fewer than two remain. That is final: this browser remembers it (`ended`), so that the match
   * does not come back from the copy of a phone that was asleep at that moment. But whoever is cut off alone cannot end what the two or three others still play.
   * A match that was over anyway stays on the screen of whoever remains, until they press a button.
   */
  function ends(m) {
    const players = m.seats.map((place) => people[place]);
    if ((m.seats.length === 2 || players.filter((x) => !hasLeft(x)).length < 2 || players.filter(isOn).length > 1) && !me.ended.includes(m.id)) me.ended = [...me.ended.slice(-4), m.id];
  }
  const hasLeft = (x) => !x || x.left;
  /** Is it still a match? Somebody has to be left in it, and there have to be two, if there ever were. A bot is as good as anybody else for that. */
  function goesOn(m, all = people) {
    const left = m.seats.filter((place) => isBot(place) || !hasLeft(all[place]));
    return !left.every(isBot) && left.length >= Math.min(2, m.seats.length);
  }
  /** Whoever leaves on purpose has decided: the others go on at once, as long as there are two of them. If somebody who left comes back, they play on. */
  function afterLeaving() {
    if (!match || match.over) return;
    const left = match.seats.flatMap((place, seat) => (!isBot(place) && hasLeft(people[place]) && !match.gone[seat] ? [seat] : []));
    if (!goesOn(match) || (left.length && !match.def.logic.away)) return finish();
    for (const seat of left) pass(seat, true);
  }
  function finish() {
    ends(match);
    lobby = { ...lobby, at: tick(lobby.at), game: match.game, start: 0 };
    at = match.over ? at + 2 : Math.max(at + 2, now()); // to close a result, perhaps that of yesterday, is no move, see seatEverybody()
    endMatch();
  }

  /** Everybody who is here gets a place, or hears why there is none. */
  function seatEverybody() {
    const t = clock(), strangers = [];
    afterLeaving();
    people.forEach((x, i) => { // whose page says now that it is somebody else?
      const who = x?.page === me.id ? pid : pages.get(x?.page)?.pid ?? x?.pid;
      if (who !== x?.pid) { if (match?.seats.includes(i)) x.page = null; else people[i] = null; }
    });
    let news = bumped;
    bumped = false;
    // Somebody without a name was taken for a person who was only out of reach for a moment, or refreshing. The page of that person is back, so they are somebody else after all.
    for (const p of [me, ...others()]) {
      if (![me, ...others()].some((q) => q.pid === p.pid && guessed(p, q) && !guessed(q))) continue;
      const x = people.find((y) => y?.page === p.id);
      if (x) x.page = null;
      if (p === me) become({ pid: p.taken.pid, born: p.born }); else { p.pid = p.taken.pid; p.taken = null; }
      news = true;
    }
    for (const p of [me, ...others()].sort((a, b) => a.knocked - b.knocked)) {
      if (knowsMore(p)) continue; // its copy comes first
      if (p !== me && outdone(p)) continue; // it sees in `people` that another page has its place
      const x = people.find((y) => y?.pid === p.pid);
      if (!x) { strangers.push(p); continue; }
      if (match && !match.over && p.ended.includes(match.id) && match.seats.includes(people.indexOf(x))) finish();
      if (x.left) news = true;
      if (x.name !== p.wish.name && p.wish.name) x.name = p.wish.name;
      x.wish = { color: p.wish.color, flag: p.wish.flag };
      if (x.page !== p.id) p.open = false;
      x.page = p.id; x.born = p.born; x.left = false;
    }
    for (const x of people) if (x) x.gone = isOn(x) ? 0 : x.gone || (x.page ? t : 1);
    // Whoever has come in since the last sign of life of a page that is lost now was given a place of their own. (Who has had it for longer is a friend, however often they refresh.)
    if (match) for (const p of others()) { const own = placeOf(p.id); if (own !== null && !match.seats.includes(own) && !outdone(p) && guessSeat(p, t, people[own].came ?? 0)?.wait <= 0) { people[own] = null; strangers.push(p); } }
    for (const p of strangers) {
      const place = findPlace(p, t);
      if (place === null) continue;
      const old = people[place], alike = Boolean(old && !p.wish.name && match?.seats.includes(place)), same = old && (alike || sameName(old, p)), guess = alike && justGone(old, t);
      const asleep = guess && pages.get(old.page)?.phone ? old.page : null;
      if (same) { isThem(p, old, guess, asleep); look(0); } // perhaps an older page of theirs counts again
      people[place] = {
        pid: p.pid, name: p.wish.name || (same ? old.name : ''), color: old?.color ?? null, flag: old?.flag ?? null, wish: { color: p.wish.color, flag: p.wish.flag },
        since: 1 + people.reduce((most, x) => Math.max(most, x?.since ?? 0), 0), left: false, page: p.id, born: p.born, here: true, gone: 0, taken: guess ? t : 0, asleep, came: p.knocked,
      };
      p.checked = 0;
      news = true;
    }
    if (told && myPlace() !== null) told = offer = null; // I run the room, and there was no place for me until now
    dressAll();
    if (news && (present().length > 1 || match)) at = at ? at + 2 : now(); // `at` is when somebody did something. To come in or to sit down is not worth as much as a move that others make elsewhere at that moment, or have made in a match that waits for them
    if (match?.def.logic.away) match.seats.forEach((place, seat) => { if (match.gone[seat] && isOn(people[place])) pass(seat, false); });
    broadcast();
  }
  /** They may only be refreshing, or this page is so new that it has not met them yet. Whoever closed the page long ago will not be back in a moment. */
  const justGone = (x, t) => t - (x.gone > 1 ? x.gone : opened) < WAIT.hold;
  const dressAll = () => dress(people, known, (x) => !isOn(x) && !match?.seats.includes(people.indexOf(x)));
  const sameName = (x, p) => Boolean(p.wish.name) && x.name.toLowerCase() === p.wish.name.toLowerCase();
  const toldOf = (p) => (p === me ? told : p.told);
  const say = (p, what, more = {}) => { if (toldOf(p) === what) return; p.open = false; if (p === me) told = what; else { p.told = what; send({ t: what, h: p.hello, pid: p.pid, ...more }, p.id); } };

  /**
   * One seat of the match is empty, and there is somebody without a name: is that the one who is gone, in another browser? Whoever closed the page may only be refreshing
   * it. Whoever was here before the one who is gone fell silent is a friend. And a phone that does not answer is most likely asleep, so this can be a friend, too. They see
   * who plays and who is missing, and can say that it is them. But when the phone falls silent just as they come in, somebody has tapped "open in the browser".
   */
  function guessSeat(p, t, came = p.knocked) {
    const missing = match && !p.wish.name ? match.seats.filter((i) => people[i] && !people[i].left && !isOn(people[i])) : [], [place] = missing;
    if (missing.length !== 1) return null;
    const { page, gone } = people[place], old = pages.get(page), last = old?.last ?? gone;
    if (came < last - WAIT.near || (old?.phone && came > last + 3 * WAIT.near)) return null;
    return { place, wait: old ? 0 : Math.max(gone + WAIT.guess, Math.min(opened + 5000, met + WAIT.settle)) - t };
  }

  function findPlace(p, t) {
    const named = (i) => sameName(people[i], p), away = people.flatMap((x, i) => (x && !isOn(x) ? [i] : [])).sort((a, b) => people[a].gone - people[b].gone);
    const missing = away.filter((i) => match?.seats.includes(i)), spare = away.filter((i) => !missing.includes(i)), empty = people.flatMap((x, i) => (x ? [] : [i]));
    let place = missing.find(named);
    if (place === undefined) {
      const guess = guessSeat(p, t);
      if (guess?.wait > 0) return look(guess.wait);
      place = guess?.place;
    }
    place ??= spare.find(named) ?? [p.wanted].find((i) => empty.includes(i) || spare.includes(i)) ?? spare[0] ?? empty[0];
    if (place === undefined && p === me) [place] = missing;
    if (place !== undefined) {
      const left = (people[place]?.gone ?? 0) + WAIT.hold - t;
      return toldOf(p) === 'full' && people[place] && !people[place].left && left > 0 ? look(left) : place;
    }
    if (missing.length) { say(p, 'choose', { m: match.id, game: match.game, seats: match.seats.flatMap((i, seat) => (missing.includes(i) ? [{ seat, name: people[i].name || `Player ${i + 1}`, color: people[i].color, flag: people[i].flag }] : [])) }); return null; }
    // Everybody seems to be here. A phone may have fallen asleep, so ask before saying no.
    if (!p.checked) { p.checked = t; for (const x of people) if (x?.page && x.page !== me.id) transport.check?.(x.page); }
    const left = p.checked + WAIT.check - t;
    if (left > 0) return look(left);
    say(p, 'full');
    return null;
  }

  const roomMsg = () => ({
    t: 'room', next, count, game: lobby.game, options: lobby.options, l: lobby.at, start: ago(lobby.start), bots: lobby.bots, match: match?.id ?? null,
    people: people.map((x) => x && { pid: x.pid, name: x.name, color: x.color, flag: x.flag, wish: x.wish, since: x.since, left: x.left, page: x.page, born: x.born, here: isOn(x), ...(x.taken && clock() - x.taken < WAIT.hold && { taken: ago(x.taken), asleep: x.asleep }) }),
  });
  const matchMsg = (p) => {
    const m = match, seat = seatIn(m, placeOf(p.id));
    return {
      t: 'match', id: m.id, game: m.game, options: m.options, round: m.round, startingSeat: m.startingSeat, seats: m.seats, gone: m.gone, v: m.ver, at, n: m.done.get(p.id) ?? 0, done: [...m.done], by: m.by, over: m.over,
      state: m.def.predict ? m.state : seat === null ? null : viewOf(m, seat), ...(!m.def.predict && { full: m.state }),
    };
  };

  /** Tells everybody how things stand, if they do not know it yet. Whoever has just come in also gets the match. */
  function broadcast() {
    if (runs() && ready) {
      const msg = roomMsg(), text = JSON.stringify(msg);
      for (const p of others()) {
        if (knowsMore(p) || (placeOf(p.id) === null && !outdone(p))) continue;
        const news = !p.open, key = `${p.w} ${text}`;
        if (news || p.room !== key) { p.room = key; send({ ...msg, at, shared, kind: mine().kind, w: p.w, h: p.hello, news, now: now() }, p.id); }
        if (news) { p.open = true; p.told = null; if (match) send(matchMsg(p), p.id); }
      }
    }
    save();
    emit('lobby', publicLobby());
  }

  /** What anybody may ask of the host. `p`: the page that asked. Once somebody has pressed Start, the game stays the one they saw. */
  function carryOut(k, x, p) {
    const m = match, starts = fetching && lobby.start > 0; // a copy that came in meanwhile may know nothing of that Start
    if (k === 'start' && !m && !starts && gameIds.includes(x.game)) { // the game they saw when they pressed it, and as they saw it
      lobby = { at: tick(lobby.at), game: x.game, options: isObj(x.options) ? { ...lobby.options, [x.game]: shallowOptions(x.options) } : lobby.options, start: clock(), bots: isInt(x.bots) ? x.bots : 0 };
      run(change);
    }
    if (k === 'rematch' && m && x.m === m.id && (m.over || x.force === true)) { again = { m: m.id, o: x.o, t: clock() }; return goAgain(); }
    if (k === 'pick' && !m && !starts && gameIds.includes(x.game)) lobby = { ...lobby, at: tick(lobby.at), game: x.game, start: 0 };
    if (k === 'options' && !starts && gameIds.includes(x.game)) lobby = { ...lobby, at: tick(lobby.at), options: { ...lobby.options, [x.game]: shallowOptions(x.options) } };
    if (k === 'lobby' && m && x.m === m.id) finish();
    if (k === 'without' && m && x.m === m.id && canGoOn(x.seat)) pass(x.seat, true);
    if (k === 'sit' && m && x.m === m.id) takeSeat(x.seat, p);
    broadcast();
    return refresh();
  }

  const canGoOn = (seat) => Boolean(match && isInt(seat) && seat < match.seats.length && !isBot(match.seats[seat]) && match.seats.length > 2 && match.def.logic.away && !match.gone[seat] && !match.over && !isOn(people[match.seats[seat]]));

  /** Somebody goes on where another one stopped: they are the same person in another browser, or, with a name of their own, they sit in for them. Or for a bot. */
  function takeSeat(seat, p) {
    const m = match, place = m.seats[seat], bot = isBot(place), old = people[place], has = people.findIndex((x) => x?.pid === p.pid), mine = has < 0 ? null : has;
    if (bot ? mine === null || m.over : !old || isOn(old)) return;
    if (outdone(p) || (mine !== null && m.seats.includes(mine))) return;
    const same = !bot && (!p.wish.name || sameName(old, p));
    if (mine !== null && !same) m.seats = m.seats.map((x) => (x === place ? mine : x));
    else {
      if (mine !== null) people[mine] = null;
      if (same) isThem(p, old);
      people[place] = { ...old, pid: p.pid, name: p.wish.name || old.name, wish: { color: p.wish.color, flag: p.wish.flag }, left: false, page: p.id, born: p.born, here: true, gone: 0 };
      dressAll();
    }
    at += 2; // see seatEverybody()
    for (const q of pages.values()) q.open = false;
    seatEverybody();
  }

  // -------------------------------------------------------------- matches

  let loading = false; // messages wait while a game module is being fetched

  /**
   * Somebody has pressed Start. The game may have to be fetched first, and somebody may be out of reach for a moment. That is why the wish is a part of the lobby: it waits a
   * little, and if another page runs the room by then, that one knows of it and goes on. For everybody else it is a click that got lost.
   */
  function startMatch() {
    const { game, start } = lobby, left = start + WAIT.stale - clock();
    if (!start || match || fetching) return undefined;
    if (left <= 0) return noStart();
    const seats = whoPlays(game);
    if (!seats) return look(left);
    fetching = true;
    const bring = async () => { const def = await loadGame(game); await learn(def, game); return def; };
    return Promise.resolve().then(seats.some(isBot) ? bring : () => loadGame(game)).then((def) => def, (err) => { console.error('[session] could not load', game, err); return null; }).then((def) => run(() => {
      fetching = false;
      if (!runs() || !ready || match || !lobby.start) return undefined;
      if (def && (lobby.game !== game || !whoPlays(game))) return change(); // something else by now, or somebody has gone meanwhile
      if (def && begin(def, game, lobby.options[game], 1, whoPlays(game))) return undefined;
      noStart();
      emit('notice', { kind: 'load-failed', game });
      for (const p of others()) send({ t: 'fail', game }, p.id);
      return undefined;
    }));
  }
  function noStart() { lobby = { ...lobby, at: tick(lobby.at), start: 0 }; broadcast(); }

  /** `changes`: options that are different this time. Whatever does not fit stays as it was. */
  function playAgain(changes = null) {
    const { def, game, options, round } = match, wish = { ...options, ...shallowOptions(changes) }, fits = normalizeOptions(def.options, wish);
    begin(def, game, Object.fromEntries(Object.keys(fits).map((k) => [k, fits[k] === wish[k] ? fits[k] : options[k]])), round + 1, sameAgain());
  }

  /** "Play again" is for the same people. If one of them has only just gone, it waits for them like Start. After that whoever is here goes on. */
  function goAgain() {
    if (again && (match?.id !== again.m || clock() - again.t > WAIT.stale + 1000)) again = null; // I may not have run the room in between
    if (!again) return undefined;
    const left = Math.max(...match.seats.map(holds)), { o } = again;
    if (left > 0) return look(left);
    again = null;
    return playAgain(o);
  }

  function begin(def, game, options, round, seats) {
    if (!seats) return false;
    const opts = normalizeOptions(def.options, options), startingSeat = next % seats.length;
    const own = seed == null ? randomId(16) : count === 0 ? String(seed) : `${seed}-${count + 1}`;
    let m = null;
    try {
      const state = def.logic.setup({ seed: own, options: opts, startingSeat, seats: seats.length });
      m = { id: randomId(8), game, def, options: opts, round, startingSeat, seats, state, ver: 0, done: new Map(), by: seats.map(() => null), gone: seats.map(() => false), over: false, shown: null, view: null, seat: null };
      m.over = isOver(m);
    } catch (err) { console.error(`[${game}] setup failed`, err); return false; }
    people = people.map((x, place) => (x && !isOn(x) && !seats.includes(place) ? null : x)); // whoever is not here does not wait at the table
    next++; count++;
    at = tick(at);
    if (lobby.start) lobby = { ...lobby, at: tick(lobby.at), start: 0 };
    match = m;
    m.since = at;
    m.seat = seatIn(m, myPlace());
    broadcast();
    for (const p of others()) if (p.open) send(matchMsg(p), p.id);
    mount(false);
    refresh();
    return true;
  }

  function mount(resumed) {
    ask = null;
    resyncs = 0;
    refreshPlayers();
    emit('match', publicMatch(), { resumed });
    show(true);
  }
  /** The players of a new match are known before its screen is built. */
  function refreshPlayers() {
    shownPeople = publicPeople();
    shownPlayers = publicPlayers(shownPeople);
    shownOver = match.over;
    emit('players', shownPlayers);
    emit('table', shownPlayers);
  }
  function endMatch() {
    if (!match) return;
    match = null;
    ask = null;
    emit('match', null, {});
  }

  function step(m, state, { s, a, g }, when) {
    try {
      const { logic } = m.def;
      return (g === undefined ? logic.reduce(state, a, { seat: s, now: when }) : logic.away(state, s, g === true, { now: when })) ?? state;
    } catch (err) { console.error(`[${m.game}] ${g === undefined ? 'reduce' : 'away'} threw`, err); return state; }
  }
  const viewOf = (m, seat) => { if (m.def.predict) return m.state; try { return m.def.logic.view(m.state, seat); } catch (err) { console.error(`[${m.game}] view threw`, err); return m.view; } };
  const isOver = (m) => { try { return !!m.def.logic.isOver(m.state); } catch { return false; } };
  /** What I did that is not in the state yet. */
  const pending = (m) => log.filter((e) => e.m === m.id && e.s === m.seat && e.n > (m.done.get(me.id) ?? 0));
  /** `b`: the number of what I did there before that. If the host has gone on from another copy meanwhile it does not know that one, and must not take this one first. */
  const act = (e) => ({ t: 'act', m: e.m, n: e.n, v: e.v, b: log.reduce((last, x) => (x.m === e.m && x.s === e.s && x.n < e.n ? x.n : last), 0), a: e.a });
  /**
   * I have played on in another tab or browser, or somebody has for me, or the others have gone on without me, and this page did not know that. So what it still wants to do was
   * meant for another table: it is void.
   */
  const dropStale = (seat) => voids(log.filter((e) => e.m === match.id && e.s === seat && e.n > (match.done.get(me.id) ?? 0)));
  function voids(list) {
    for (const e of list) e.m = '';
    if (list.length) emit('stale', list.map((e) => e.a), list[0].s);
  }
  /** `old`: what this page knew of the same match until now. */
  function dropIfNews(old) {
    const { id, by, done } = match;
    if (old?.id === id) by.forEach((page, seat) => { if (page && page !== me.id && (done.get(page) ?? 0) > (old.done.get(page) ?? -1)) dropStale(seat); });
  }

  function show(initial = false) {
    const m = match;
    if (!m || m.seat === null) return;
    const mine = pending(m);
    if (m.def.predict) m.shown = mine.reduce((s, e) => step(m, s, { s: m.seat, a: e.a }, Math.max(e.at, at)), m.state);
    else m.shown = runs() || !m.view ? viewOf(m, m.seat) : m.view;
    emit('state', m.shown, { initial, pending: mine.length });
  }

  /** The one place where the state that counts changes. `what`: an action `a`, or `g` if the match goes on without that seat. `w`, `n`: the page that acted, and its number for it. */
  function apply(seat, what, w = null, n = 0) {
    const m = match, when = tick(at), after = step(m, m.state, { s: seat, ...what }, when), changed = after !== m.state;
    if (w) m.done.set(w, n);
    if (changed) { m.state = after; m.ver++; m.since = when; at = w ? when : at + 2; m.over = isOver(m); if (w) m.by[seat] = w; } // to be back is nothing they did, see seatEverybody(). And what a bot does must not undo what a person does elsewhere at that moment
    if (!changed && w === me.id) forget(n);
    const head = { m: m.id, v: m.ver, over: m.over, w, n }, body = changed && { s: seat, ...what, at, ...(at !== when && { now: when }), h: hashState(after) };
    for (const p of others()) {
      if (!p.open) continue;
      if (!changed) { if (p.id === w) send({ t: 'ack', ...head, none: true }, p.id); continue; }
      const s = seatIn(m, placeOf(p.id));
      send(m.def.predict ? { t: 'do', ...head, ...body } : { t: 'view', ...head, ...body, state: s === null ? null : viewOf(m, s) }, p.id);
    }
    if (!changed) return;
    save();
    show();
    if (m.over !== shownOver) refresh();
  }
  /** That action changed nothing. So it must not do so later on, when somebody else runs the room and the match goes on from a copy that knows nothing of it. */
  function forget(n) { const i = log.findIndex((e) => e.n === n); if (i >= 0) log.splice(i, 1); }
  /** Going on without a seat counts like a move that somebody else has made there, see dropStale(). Its number is the version of the match by then. */
  const passer = (seat) => `away${seat}`;
  function pass(seat, gone) { match.gone[seat] = gone; apply(seat, { g: gone }, gone ? passer(seat) : null, match.ver + 1); refresh(); }
  /** Whoever runs the room now, me or somebody else, has not heard of these. Those it knows it recognises by their number. */
  function applyMine() {
    if (!match || match.seat === null) return;
    for (const e of pending(match)) if (runs() && ready) apply(match.seat, { a: e.a }, me.id, e.n); else if (open) send(act(e), host?.id);
  }

  // -------------------------------------------------------------- bots

  let mind = null, mindTimer = null;  // { key, state, began, since, todo, plans, due }: what they have in mind here. todo: seats nobody has asked yet. plans: { seat, action, at }, by the clock of this page
  const brains = new Map();           // game -> the function in its bot.js
  let learning = false;               // that file is on its way

  const hidden = () => doc?.visibilityState === 'hidden';
  /** Does anybody who plays have the page in front of them? */
  const watched = () => players().some((i) => (people[i].pid === pid ? !hidden() : !pages.get(people[i].page)?.hidden));
  async function learn(def, game) { if (!brains.has(game)) brains.set(game, (await def.bot()).default); }

  /**
   * Every job ends here: is it another position than before? Then each bot is asked once what it does next. The same position always gets the same answer, so if another page has to take
   * over in the middle of a thought, it comes to the same move. While nobody is looking, they stand still.
   */
  function think() {
    const m = match, seats = m && !m.over ? m.seats.flatMap((place, seat) => (isBot(place) ? [seat] : [])) : [];
    if (seats.length && !brains.has(m.game) && !learning) { // every page has it at hand: any of them may have to go on, perhaps without a connection
      learning = true;
      learn(m.def, m.game).then(() => 0, (err) => { console.error('[session] could not load the bots of', m.game, err); return LEARN_MS; }).then((ms) => later(() => run(() => { learning = false; }), ms));
    }
    const key = seats.length && brains.has(m.game) && runs() && ready && !loading && watched() ? `${m.id} ${m.ver} ${seats}` : null;
    if (key ? key === mind?.key && m.state === mind.state : !mind) return; // the copy of another page may have as many changes as mine, but other ones
    // If they were not at it before, their time begins now, however old the position is: somebody has only just come back, or this page has taken over.
    mind = key && { key, state: m.state, began: clock(), since: (mind && m.since) || Math.max(now(), at), todo: seats, plans: [], due: 0 };
    nextThought(ASK_MS);
  }
  /** Each in a task of its own, and the first one after a moment: by then what has changed is on the screen. */
  function nextThought(ms = 0) {
    cancel(mindTimer);
    mindTimer = null;
    if (!mind) return;
    mind.due = mind.todo.length ? clock() + ms : Math.min(...mind.plans.map((p) => p.at));
    if (mind.due < Infinity) mindTimer = later(() => run(() => oneThought()), Math.max(0, mind.due - clock()));
  }
  /** `late`: the timer should have run long ago, so there is no time for one after the other. */
  function oneThought(late = false) {
    feel();
    if (!mind) return undefined;
    if (woke > mind.began) { mind = null; return undefined; } // this page was asleep: they take their time again
    if (mind.todo.length && !late) { consult(mind.todo.shift()); return nextThought(); }
    while (mind.todo.length) consult(mind.todo.shift());
    const [plan] = mind.plans.filter((p) => p.at <= clock()).sort((a, b) => a.at - b.at || a.seat - b.seat);
    if (!plan) return nextThought();
    askFirst();
    if (!ready) return undefined;
    if (isBehind()) return change();
    const m = match, { ver } = m;
    mind.plans = mind.plans.filter((p) => p !== plan);
    apply(plan.seat, { a: plan.action });
    if (match !== m || m.ver !== ver) return undefined;
    console.error(`[${m.game}] the bot on seat ${plan.seat} wanted something that is not possible`, plan.action); // it is not asked again before something changes
    return nextThought();
  }
  function consult(seat) {
    const m = match;
    try {
      const plan = brains.get(m.game)(viewOf(m, seat), seat, { random: createRng(`bot:${m.id}:${m.ver}:${seat}`).next, options: m.options, now: Math.max(now(), at), since: mind.since });
      if (isObj(plan?.action)) mind.plans.push({ seat, action: plan.action, at: mind.began + Math.max(0, Math.round(plan.after) || 0) });
    } catch (err) { console.error(`[${m.game}] the bot on seat ${seat} failed`, err); }
  }

  // -------------------------------------------------------------- following the host

  /** When something happened last, as the host says. If both of us play, two have it now. Whatever else others have confirmed the host tells with its next `pong`. */
  function setAt(v) {
    if (isInt(v) && isNear(v, now())) at = v;
    const its = placeOf(host?.id);
    shared = !match || (match.seat !== null && match.seats.includes(its)) ? at : Math.min(shared, at);
  }
  /** The same with all that belongs to it. */
  function know(msg) {
    if (msg.news === true) been.clear(); // it may be another copy than mine
    shared = isInt(msg.shared) ? msg.shared : 0; // not my own idea of it: whoever has only just come in knows nothing about the time before
    setAt(msg.at);
    if (isInt(msg.next)) next = msg.next;
    if (isInt(msg.count)) count = msg.count;
    coming = null;
  }

  /**
   * This was on its way before my hello got there, and I know something better: I ran the room myself until now, or somebody has chosen another game. Whoever sent it does not know
   * that yet. It will hear it, ask for my copy if that is the better one, and tell me again how things stand. Until then I keep what I have. A change of something I have not
   * taken (`news` false) is worth nothing without it.
   */
  const crossed = (msg, p) => !open && (msg.news !== true || (p.said !== null && !(msg.h >= p.said.n) && (stamp() > msg.at || lobby.at > msg.l || beats(msg, mine()))));
  /** The host takes this page for another person (`who`) than I do, and has not read yet what I said last about that. It will, and then tell me again. */
  const mistaken = (msg, p, who) => !(msg.h >= p.hellos) && isStr(who) && who !== '' && who !== pid;

  function onRoom(msg) {
    const news = !open;
    open = true;
    if (told !== 'moved') told = null; // see decide()
    offer = null;
    bumped = false;
    if (Array.isArray(msg.people)) people = cleanPeople(msg.people, known);
    for (const x of people) if (x) { if (x.page === me.id) become(x, true); x.taken = 0; }
    playing = isStr(msg.match, 32) ? msg.match : null;
    // A copy is only as new as the match in it. Should the host vanish before that is here, mine must not count as the newest one.
    if (playing && (msg.news === true || match?.id !== playing)) coming = msg; else know(msg);
    asked = asked.filter((x) => !isInt(msg.w) || x.w > msg.w);
    if (msg.news === true) { // it may go by another clock now, see setClock()
      if (isNear(msg.now, clock()) && Math.abs(msg.now - now()) > WAIT.clock) offset = msg.now - clock(); // the host may be gone before I have measured it
      sayAgain(); samples = []; pings = 0; ping();
    }
    if (!asked.length) { // otherwise it does not know my latest wish yet
      lobby = {
        at: isInt(msg.l) ? time(msg.l, now()) : lobby.at, game: gameIds.includes(msg.game) ? msg.game : lobby.game,
        options: Object.fromEntries(gameIds.filter((g) => isObj(msg.options) && isObj(msg.options[g])).map((g) => [g, shallowOptions(msg.options[g])])), start: isInt(msg.start) && msg.start ? clock() - msg.start : 0, bots: isInt(msg.bots) ? msg.bots : 0,
      };
    }
    if (match && !playing) endMatch();
    askWaiting();
    for (const p of pages.values()) if (p.held.length && placeOf(p.id) !== null) for (const m of p.held.splice(0)) fromPerson(m, p);
    save();
    got();
    emit('lobby', publicLobby());
    change();
  }

  function onMatch(msg) {
    if (!isStr(msg.id, 32) || !gameIds.includes(msg.game) || !(isObj(msg.state) || isObj(msg.full)) || !isInt(msg.v) || !cleanSeats(msg.seats)) return undefined;
    if (match?.id === msg.id) return takeMatch(msg, match.def);
    return withGame(msg.game, (def) => takeMatch(msg, def), () => { asking = false; emit('notice', { kind: 'load-failed', game: msg.game, retry: true }); });
  }
  function takeMatch(msg, def) {
    const seats = cleanSeats(msg.seats), old = match, same = old?.id === msg.id;
    asking = false;
    me.ended = me.ended.filter((id) => id !== msg.id);
    match = {
      id: msg.id, game: msg.game, def, options: normalizeOptions(def.options, msg.options), round: isInt(msg.round) ? msg.round : 1, startingSeat: isInt(msg.startingSeat) && msg.startingSeat < seats.length ? msg.startingSeat : 0,
      seats, state: def.predict ? msg.state : isObj(msg.full) ? msg.full : null, view: def.predict ? null : msg.state, ver: msg.v, done: cleanDone(msg.done), by: cleanBy(msg.by, seats),
      gone: seats.map((_, i) => Array.isArray(msg.gone) && msg.gone[i] === true), over: !!msg.over, shown: null, seat: null,
    };
    if (isInt(msg.n)) match.done.set(me.id, msg.n);
    match.seat = seatIn(match, myPlace());
    if (coming) know(coming);
    setAt(msg.at);
    dropIfNews(old);
    if (same && old.seat === match.seat) show(true); else mount(msg.v > 0);
    applyMine();
    save();
    got();
    refresh();
  }

  function requestSync() {
    if (asking) return;
    asking = true;
    send({ t: 'sync' }, host?.id);
  }

  function onStep(msg) {
    const m = match;
    if (!m || !open || msg.m !== m.id || !isInt(msg.v) || asking) return;
    if (msg.t !== 'ack') {
      if (msg.v <= m.ver) return;
      const seat = isInt(msg.s) && msg.s < m.seats.length, whole = msg.t === 'do';
      if (whole && (msg.v !== m.ver + 1 || !seat)) return requestSync();
      if (!whole && m.seat !== null && !isObj(msg.state)) return;
      setAt(msg.at);
      if (m.state && seat && msg.v === m.ver + 1) m.state = step(m, m.state, msg, isInt(msg.now) && isNear(msg.now, at) ? msg.now : at); else m.state = null;
      m.ver = msg.v;
      if (!whole) m.view = msg.state;
      if (typeof msg.g === 'boolean' && seat) m.gone[msg.s] = msg.g;
      const right = m.state && msg.h === hashState(m.state);
      if (whole && !right && resyncs < MAX_RESYNCS) {
        resyncs++;
        console.warn(`[session] state differs from the host at v${msg.v}, asking for a snapshot`);
        return requestSync();
      }
      if (!whole && !right) askWhole(); // nothing to see: only the copy for later is wrong
    }
    if (isStr(msg.w, 32) && isInt(msg.n)) {
      m.done.set(msg.w, msg.n);
      if (msg.none === true && msg.w === me.id) forget(msg.n);
      if (msg.t !== 'ack' && isInt(msg.s) && msg.s < m.seats.length) { m.by[msg.s] = msg.w; if (msg.w !== me.id) dropStale(msg.s); }
    }
    if (msg.t === 'ack' && isInt(msg.late)) voids(log.filter((e) => e.m === m.id && e.n === msg.late));
    m.over = !!msg.over;
    save();
    got();
    show();
    if (typeof msg.g === 'boolean' || m.over !== shownOver) refresh();
  }
  function askWhole() {
    match.state = null;
    if (clock() - wholeAt < 10_000) return;
    wholeAt = clock();
    send({ t: 'sync', whole: true }, host?.id);
  }

  function mineTo(action) {
    const m = match, when = Math.max(at, now());
    if (m.def.predict && step(m, m.shown, { s: m.seat, a: action }, when) === m.shown) return; // does nothing in the state I am looking at
    const e = { n: ++actionN, a: action, at: when, s: m.seat, m: m.id, v: m.ver }; // v: what I was looking at
    askFirst();
    log.push(e);
    if (log.length > KEEP_LOG) log.shift();
    if (runs() && ready) return apply(m.seat, { a: action }, me.id, e.n);
    if (open) send(act(e), host?.id);
    show();
  }

  function want(k, x = {}, t = clock()) {
    asked.push({ w: ++wantN, k, x, t });
    send({ t: 'want', k, w: wantN, ...x }, host?.id);
  }
  /** The host has only now begun to listen to me: whatever it did not confirm it may have missed. It knows by the number what it has done already. */
  function sayAgain() {
    for (const { w, k, x } of asked) send({ t: 'want', k, w, ...x }, host?.id);
    const x = people[myPlace()], { name, color, flag } = me.wish;
    if (x && ((name && x.name !== name) || x.wish.color !== color || x.wish.flag !== flag)) send({ t: 'profile', profile: me.wish }, host?.id);
  }
  /** Whoever ran the room has gone without an answer: the next one hears it too, unless that is long ago by then. */
  function askNext() { todo.unshift(...asked); asked = []; }
  function waiting() { const all = todo.filter((e) => clock() - e.t < WAIT.stale); todo = []; return all; }
  function askWaiting() { for (const { k, x, t } of waiting()) want(k, x, t); }
  /** Something only the host can do. */
  function order(k, x = {}) {
    if (told && !(told === 'choose' && k === 'sit')) return undefined;
    askFirst();
    if (runs() && ready) return carryOut(k, x, me);
    if (hostAlive() && (open || told === 'choose')) return want(k, x);
    todo.push({ k, x, t: clock() });
    if (todo.length > 20) todo.shift();
    if (!hostAlive() && !others().length) { solo = true; ready = false; change(); } // nobody to wait for
    return undefined;
  }

  // -------------------------------------------------------------- messages

  const inbox = [];
  function drain() {
    while (!loading && inbox.length && !closed) {
      const [msg, from] = inbox.shift();
      try { receive(msg, from); } catch (err) { console.error('[session] bad message', err); } // the next ones still count
    }
  }

  /** Fetch a game module, hold the inbox meanwhile, then continue inside a job. */
  function withGame(id, done, failed) {
    loading = true;
    Promise.resolve().then(() => loadGame(id)).then(
      (def) => run(() => { loading = false; try { done(def); } finally { drain(); change(); } }),
      (err) => run(() => { console.error('[session] could not load', id, err); loading = false; failed?.(); drain(); change(); }),
    );
  }

  offs.push(transport.on('message', (msg, from) => {
    if (closed || !isObj(msg) || typeof msg.t !== 'string') return;
    const p = pages.get(from);
    feel();
    if (p) p.last = clock();
    if (mind && clock() > mind.due + LATE_MS) run(() => oneThought(true)); // a hidden tab has slow timers, but it hears the others
    if (msg.t === 'ping') {
      if (p && p.hidden !== (msg.z === true)) { p.hidden = !p.hidden; run(() => {}); } if (runs()) { send({ t: 'pong', c: msg.c, h: now(), s: shared }, from, true); watch(from, msg.at); hears(p, msg.has); }
      return;
    }
    if (msg.t === 'got') { if (runs()) hears(p, msg.at); return; }
    if (msg.t === 'pong') { if (from === host?.id) onPong(msg); return; }
    if (inbox.length > MOST_WAITING) return;
    inbox.push([msg, from]);
    run(drain);
  }));

  function receive(msg, from) {
    const p = pages.get(from);
    if (!p) return undefined; // it has gone meanwhile
    if (msg.t === 'hello') return onHello(msg, p);
    if (msg.t === 'version') { if (!isInt(msg.v) || msg.v === protocol || !p.same) return undefined; p.same = false; return otherVersion(msg.v); }
    if (msg.t === 'bye' && !p.greeted && msg.v === protocol && isStr(msg.pid) && msg.pid && isInt(msg.born)) Object.assign(p, { greeted: true, pid: msg.pid, born: msg.born }); // it was just leaving when we met
    if (!p.greeted || !p.same) return undefined; // nothing else is understood before that
    if (msg.t === 'room') p.heard = true;
    switch (msg.t) {
      case 'host': p.follows = isStr(msg.id, 32) ? msg.id : null; p.far = msg.far === true; p.final = false; consider(msg.term, msg.id, from); return change();
      case 'iam': if (isStr(msg.pid) && msg.pid && isInt(msg.born)) { p.pid = msg.pid; p.born = msg.born; p.taken = takenOf(msg); if (isInt(msg.n)) p.hello = msg.n; p.room = ''; p.told = null; } return change();
      case 'pull': return send({ t: 'copy', copy: { ...pack(), clock: now() } }, from);
      case 'copy': return onCopy(msg, p);
      case 'lead':
        if (outdone(me) || leads() || host?.term > msg.term) return undefined; // it may be long ago: somebody else runs the room by now
        if (msg.id === host?.id && isFar() && others().some((q) => q !== p && q.follows === host.id && !q.far && !outdone(q))) return undefined; // I cannot hear that one either, and ask somebody who may
        claim();
        return change();
      case 'bye': return onLeave(p);
    }
    if (from === host?.id && host.id !== me.id) {
      switch (msg.t) {
        case 'room': return crossed(msg, p) || mistaken(msg, p, Array.isArray(msg.people) ? msg.people.find((x) => isObj(x) && x.page === me.id)?.pid : null) ? undefined : onRoom(msg);
        case 'match': return open ? onMatch(msg) : undefined;
        case 'do': case 'view': case 'ack': return onStep(msg);
        case 'whole': if (match && !match.def.predict && msg.m === match.id && msg.v === match.ver && isObj(msg.state)) { match.state = msg.state; save(); got(); } return undefined;
        case 'fail': return emit('notice', { kind: 'load-failed', game: isStr(msg.game) ? msg.game : '' });
        case 'full': case 'choose': {
          if (mistaken(msg, p, msg.pid)) return undefined;
          if (isStr(msg.pid) && msg.pid) become({ pid: msg.pid, born: me.born }, true);
          told = msg.t; open = false;
          if (told === 'full') return change();
          const list = Array.isArray(msg.seats) ? msg.seats.slice(0, MOST).filter((x) => isObj(x) && isInt(x.seat)) : [];
          offer = { match: msg.m, game: gameIds.includes(msg.game) ? msg.game : null, seats: list.map((x) => ({ seat: x.seat, ...cleanProfile(x, known) })) };
          return change();
        }
      }
    }
    if (runs() && ['act', 'want', 'sync', 'profile'].includes(msg.t)) {
      askFirst(); // it may be from long ago, and have waited for this page to wake up
      if (!ready) { p.open = false; return undefined; } // it says so again when it hears how things stand
    }
    if (runs() && ready && toHost(msg, p)) return undefined;
    return fromPerson(msg, p);
  }

  /** @returns {boolean} whether that was for the host */
  function toHost(msg, p) {
    if (msg.t === 'want' && msg.k === 'sit' && p.told === 'choose' && placeOf(p.id) === null) { carryOut('sit', msg, p); return true; }
    if (!['act', 'want', 'sync', 'profile'].includes(msg.t)) return false;
    if (!p.open || (msg.t !== 'sync' && placeOf(p.id) === null && outdone(p))) return true; // only the newest page of a person counts, as soon as it has their place
    const m = match;
    if (msg.t === 'want') { if (!isInt(msg.w) || msg.w <= p.w) return true; p.w = msg.w; if (isStr(msg.k)) carryOut(msg.k, msg, p); }
    if (msg.t === 'profile') { p.wish = cleanProfile(msg.profile, known); const x = people[placeOf(p.id)]; x.name = p.wish.name; seatEverybody(); refresh(); }
    if (msg.t === 'sync' && msg.whole === true) { if (m) send({ t: 'whole', m: m.id, v: m.ver, state: m.state }, p.id); return true; }
    if (msg.t === 'sync') { p.open = false; broadcast(); }
    if (msg.t === 'act') {
      const seat = m && msg.m === m.id && isInt(msg.n) ? seatIn(m, placeOf(p.id)) : null;
      if (seat === null) return true;
      if (isInt(msg.b) && msg.b > (m.done.get(p.id) ?? 0)) { p.open = false; broadcast(); return true; } // something is missing before that: all of it once more, in its order
      if (msg.n > (m.done.get(p.id) ?? 0) && m.by[seat] === passer(seat) && !(msg.v >= m.done.get(passer(seat)))) { // they were still looking at the table from before the others went on without them
        send({ t: 'ack', m: m.id, v: m.ver, over: m.over, late: msg.n }, p.id);
        return true;
      }
      if (msg.n > (m.done.get(p.id) ?? 0) && isObj(msg.a)) { apply(seat, { a: msg.a }, p.id, msg.n); return true; }
      if (msg.n > (m.done.get(p.id) ?? 0)) m.done.set(p.id, msg.n);
      send({ t: 'ack', m: m.id, v: m.ver, over: m.over, w: p.id, n: m.done.get(p.id) }, p.id);
    }
    return true;
  }

  /** What only counts from somebody who has a place here. */
  function fromPerson(msg, p) {
    if (!['side', 'tell', 'ask', 'answer', 'cancel'].includes(msg.t)) return undefined;
    const place = placeOf(p.id);
    if (place === null) { if (p.held.length < KEEP_HELD) p.held.push(msg); return undefined; } // the host will tell me who that is
    switch (msg.t) {
      case 'side': { const seat = match ? seatIn(match, place) : null; if (isStr(msg.y, 40) && seat !== null) emit('side', msg.y, msg.p, seat); return undefined; }
      case 'tell': if (isStr(msg.k, 20)) emit('tell', msg.k, msg.p, place); return undefined;
      case 'ask':
        if (!match || match.seat === null || msg.m !== match.id || !isStr(msg.id) || msg.what !== 'rematch') return undefined;
        if (ask?.mine) { send({ t: 'answer', id: msg.id, yes: true }, p.id); return agreed(p.id); } // both asked at the same moment: that is a yes
        ask = { id: msg.id, what: msg.what, mine: false, from: p.id, place };
        return emit('ask', { ...ask });
      case 'answer':
        if (!ask?.mine || msg.id !== ask.id || !ask.waiting.has(p.id)) return undefined;
        if (msg.yes === true) return agreed(p.id);
        for (const id of ask.waiting) if (id !== p.id) send({ t: 'cancel' }, id);
        ask = null;
        return emit('answer', { yes: false, place });
      case 'cancel': if (ask && !ask.mine && ask.from === p.id) { ask = null; emit('ask', null); } return undefined;
    }
    return undefined;
  }
  function agreed(id) {
    ask.waiting.delete(id);
    if (ask.waiting.size) return;
    ask = null;
    emit('answer', { yes: true });
    if (match) order('rematch', { m: match.id, force: true });
  }

  function onLeave(p) {
    if (host?.id === p.id) host.left = true;
    dead.set(p.id, 'bye');
    pages.delete(p.id);
    let place = placeOf(p.id);
    // Perhaps my copy does not know that page yet, only an older one of theirs. If somebody else runs the room, they know better who is still here.
    if (place === null && !outdone(p) && (runs() || !open || !hostAlive())) place = people.findIndex((x) => x && !x.left && x.pid === p.pid && x.born <= p.born && !lives(x.page));
    const x = people[place];
    if (x) {
      x.left = bumped = true;
      seen[place] = null;
      emit('left', { place, name: x.name || `Player ${place + 1}` });
    }
    change();
  }

  // -------------------------------------------------------------- the clock of the room

  let offset = 0, samples = [], pings = 0, pingTimer = null;
  function ping() {
    cancel(pingTimer);
    if (closed || !host || host.id === me.id) return;
    if (hostAlive()) send({ t: 'ping', c: clock(), at: coming?.at ?? at, ...(open && !coming && { has: stamp() }), ...(hidden() && { z: true }) }, host.id, true);
    pingTimer = later(ping, ++pings < 6 ? 200 : 4000);
  }
  /** Nothing has happened for some time, and a page still knows less than I do: it has missed something. That should not happen, but it must not last. */
  function watch(id, theirs) {
    const p = pages.get(id), key = `${theirs} ${at}`, t = clock();
    if (!p?.open || !isInt(theirs) || theirs === at || p.stuck?.key !== key) { if (p) p.stuck = { key, since: t }; return; }
    if (t - p.stuck.since < WAIT.lost) return;
    p.stuck = null;
    p.open = false;
    run(broadcast);
  }
  /**
   * The times in a copy are by the clock of whoever sent it. The answer took part of the time since I asked. If my clock is somewhere in between, it is the same one, and most
   * likely I know it better than that: I have followed the same host until now.
   */
  function setClock(theirs, since) {
    if (!isNear(theirs, clock())) return;
    const trip = Math.max(0, clock() - since), mine = now();
    if (mine < theirs || mine > theirs + trip) offset = Math.round(theirs + trip / 2 - clock());
  }
  function onPong(msg) {
    const t = clock();
    if (!Number.isFinite(msg.c) || !isNear(msg.h, t) || msg.c > t || t - msg.c > 10000) return;
    const rtt = t - msg.c;
    samples = [...samples.slice(-11), { rtt, offset: msg.h - (msg.c + rtt / 2) }];
    offset = Math.round(samples.reduce((best, s) => (s.rtt <= best.rtt ? s : best)).offset);
    const both = open && !coming && isInt(msg.s) ? Math.min(msg.s, stamp()) : 0;
    if (both > shared) { shared = both; save(); }
  }

  // -------------------------------------------------------------- pages come and go

  offs.push(transport.on('peer', ({ id }) => run(() => {
    met ||= clock();
    dead.delete(id);
    pages.set(id, newPage(id)); // nothing from before it counts: numbers and messages start again
    seen.forEach((page, place) => { if (page === id) seen[place] = null; }); // so the others hear `joined`, too
    if (host?.id === id) { open = false; asking = false; }
    greet(id);
    change();
  })));
  offs.push(transport.on('gone', ({ id, why }) => run(() => {
    const p = pages.get(id);
    if (dead.get(id) !== 'bye') dead.set(id, why);
    if (dead.size > 200) dead.delete(dead.keys().next().value);
    pages.delete(id);
    if (p?.greeted && why === 'bye' && !outdone(p) && !guessed(p)) tabs.set(p.pid, { born: p.born, until: clock() + WAIT.hold });
    change();
  })));
  offs.push(transport.on('link', ({ id, live, silent = 0 }) => run(() => {
    const p = pages.get(id);
    if (!p || p.live === live) return;
    p.live = live;
    p.last = clock() - silent;
    p.open = false; // it has missed what I said meanwhile
    p.final = false; // and I what it did
    if (live && leads()) insist(id); // it may have followed somebody else meanwhile
    if (live && (solo || !hostAlive() || (leads() && !ready))) greet(id, true);
    change();
  })));
  offs.push(transport.on('status', () => run(refresh)));

  // -------------------------------------------------------------- the copy in this browser

  let saveTimer = null;
  const pack = () => ({
    at, protocol, who: pid, shared, kind: kindOf(match, count), kept: clock(), offset, next, count, lobby: { ...lobby, start: ago(lobby.start) }, ended: me.ended,
    people: people.map((x) => x && { pid: x.pid, name: x.name, color: x.color, flag: x.flag, wish: x.wish, since: x.since, left: x.left, born: x.born }),
    match: match && match.state ? { id: match.id, game: match.game, options: match.options, round: match.round, startingSeat: match.startingSeat, seats: match.seats, gone: match.gone, ver: match.ver, done: [...match.done], by: match.by, over: match.over, state: match.state } : null,
  });
  function save() {
    if (stamp()) been.add(at);
    if (been.size > KEEP_LOG) been.delete(been.values().next().value);
    if (!storage || closed || saveTimer) return;
    saveTimer = later(flush, SAVE_DELAY_MS);
  }
  function flush() {
    cancel(saveTimer);
    saveTimer = null;
    if (!storage || closed || loading || (told && told !== 'moved') || (match && !match.state)) return;
    if (match) unread = false; else if (unread) return; // after a refresh it may work
    if (at || lobby.at || people.some(Boolean)) shelf.write(pack(), match !== null && !match.def.predict);
  }
  /**
   * Go on from the copy in this browser: when the page opens, and when another tab of the same person has gone on without this one, because this one was asleep or offline, and is
   * closed by now. Somebody else at the same computer speaks for themselves: they may just have left the room, and the match with it.
   */
  function restore(done = change) {
    const raw = shelf.read(), copy = cleanCopy(raw, { protocol, gameIds, known, now: clock() }), last = copy?.people.find((x) => x?.pid === pid)?.born ?? 0;
    if (!looked && !met && isNear(last, clock())) me.born = Math.max(me.born, last + 1); // this page is opened later than that one, whatever the clocks of their devices say
    looked = Math.max(looked, shelf.at(protocol));
    if (!raw || (raw.protocol === protocol && copy?.at !== raw.at)) shelf.clear(); // damaged, or by a clock that is years ahead: it would never make room for a newer one
    if (!copy || (at && !isBetter(copy))) return change();
    copy.lobby.start &&= copy.kept - copy.lobby.start;
    offset = copy.offset;
    me.ended = cleanEnded([...me.ended.filter((id) => !copy.ended.includes(id)), ...copy.ended]);
    if (copy.lobby.at > lobby.at) lobby = copy.lobby;
    // Everybody has left it on purpose, or all but one.
    if (copy.match && !copy.match.over && !goesOn(copy.match, copy.people)) { copy.match = null; copy.at = Math.max(0, copy.at - 1); }
    ({ at, shared, people, next, count } = copy); // others hear how new my copy is before the game is loaded
    soon = copy.match;
    // Without the match it is worth less than the one in the storage, or than that of anybody else. And it does not know that they have played: it must not look as if that was over.
    return adopt(copy, done, () => { at--; shared = next = count = 0; unread = true; done(); });
  }
  const onHide = () => flush(), onSight = () => { if (hidden()) flush(); ping(); run(change); }; // a phone may never say more than that it is hidden
  globalThis.addEventListener?.('pagehide', onHide);
  doc?.addEventListener?.('visibilitychange', onSight);

  // -------------------------------------------------------------- public

  /**
   * `options`: all of them, or a function that says what becomes of those there are. `seats` is not one of the game: so many sit at the table, see botsFor(). The game knows nothing
   * about it, so its options do not take it away.
   */
  function setOptions(game, options) {
    run(() => {
      if (!gameIds.includes(game)) return;
      const old = lobby.options[game] ?? {}, { seats } = old, clean = shallowOptions({ ...(seats !== undefined && { seats }), ...(typeof options === 'function' ? options(old) : options) });
      if (!(runs() && ready)) { lobby = { ...lobby, at: tick(lobby.at), options: { ...lobby.options, [game]: clean } }; emit('lobby', publicLobby()); }
      order('options', { game, options: clean });
    });
  }

  queueMicrotask(() => run(restore)); // after the caller has subscribed

  return {
    room,
    get pid() { return pid; },
    /** When the newest page of this person was opened. That one has the seat. */
    get newest() { return Math.max(me.born, tabs.get(pid)?.born ?? 0, ...people.filter((x) => x?.pid === pid).map((x) => x.born), ...[...pages.values()].filter((p) => p.pid === pid).map((p) => p.born)); },
    get place() { return told ? null : myPlace(); },
    get people() { return shownPeople; },
    get seat() { return match ? match.seat : null; },
    get other() { return match && match.seats.length === 2 && match.seat !== null ? 1 - match.seat : null; },
    get isHost() { return runs(); },
    get players() { return shownPlayers; },
    get status() { return status; },
    get lobby() { return publicLobby(); },
    get match() { return publicMatch(); },
    get state() { return match?.shown ?? null; },
    get ask() { return ask; },
    get offer() { return offer; },
    /** Is anybody else here? */
    get partnerOnline() { return !told && present().some((place) => place !== myPlace()); },
    on, now,
    /** Can this game be played with whoever is here, and with bots if it has them? 0: yes, -1: too few, 1: too many. */
    fits(game) { const n = present().length, [min, max] = seatsOf(game); return n + botsFor(game).most < min ? -1 : n > max ? 1 : 0; },
    /** Bots in the next match of this game: { n, least, most }. */
    bots: (game) => botsFor(game),
    /** May the others go on without this seat? */
    canGoOn,

    // lobby
    setProfile(p) {
      run(() => {
        me.wish = cleanProfile(p, known);
        const x = people[myPlace()];
        if (runs() && ready) { if (x) x.name = me.wish.name; seatEverybody(); } else if (open) send({ t: 'profile', profile: me.wish }, host?.id);
        refresh();
      });
    },
    pick(game) {
      run(() => {
        if (match || !gameIds.includes(game)) return;
        if (!(runs() && ready)) { lobby = { ...lobby, at: tick(lobby.at), game }; emit('lobby', publicLobby()); }
        order('pick', { game });
      });
    },
    setOptions,
    setBots: (game, n) => setOptions(game, (old) => ({ ...old, seats: present().length + n })),
    start() { run(() => { const { game, options } = lobby; if (game && !match) order('start', { game, options: options[game], bots: botsFor(game).n }); }); },

    // match
    dispatch(action) { run(() => { if (match && match.seat !== null && !told && isObj(action)) mineTo(action); }); },
    /**
     * Over: restart now, with `changes` to the options if there are any. Mid-game: ask the others, and only for the same again.
     * @returns {'now'|'soon'|'asked'|'offline'|'none'}  soon: as soon as they are back who have only just gone, see `awaited`
     */
    rematch(changes = null) {
      if (!match || match.seat === null || told) return 'none';
      if (match.over) {
        const { id } = match, soon = match.seats.some((i) => holds(i) > 0);
        if (!soon && !sameAgain()) return 'offline';
        run(() => order('rematch', { m: id, ...(changes && { o: shallowOptions(changes) }) }));
        return soon ? 'soon' : 'now';
      }
      if (changes) return 'none';
      const partners = match.seats.map((place) => people[place]).filter((x) => !hasLeft(x) && x.pid !== pid), pagesOf = partners.filter((x) => isOn(x) && x.page).map((x) => x.page);
      if (!partners.length) { const { id } = match; run(() => order('rematch', { m: id, force: true })); return 'now'; } // bots do not mind
      if (!pagesOf.length) return 'offline';
      ask = { id: randomId(8), what: 'rematch', mine: true, waiting: new Set(pagesOf) };
      for (const id of pagesOf) send({ t: 'ask', id: ask.id, what: 'rematch', m: match.id }, id);
      return 'asked';
    },
    /** The players who have only just gone. */
    get awaited() { return match ? shownPlayers.filter((p) => holds(p.place) > 0) : []; },
    cancelAsk() { if (ask?.mine) { for (const id of ask.waiting) send({ t: 'cancel' }, id); ask = null; } },
    answer(yes) {
      run(() => {
        if (!ask || ask.mine) return;
        send({ t: 'answer', id: ask.id, yes: !!yes }, ask.from);
        ask = null;
      });
    },
    toLobby() { run(() => { if (match) order('lobby', { m: match.id }); }); },
    /** Go on without somebody who is not here. They play on when they are back. */
    goOn(seat) { run(() => { if (match) order('without', { m: match.id, seat }); }); },
    /** I am whoever has that seat, in another browser. Their page has to make room for this one. */
    claimSeat(seat) {
      run(() => {
        const x = people[match?.seats[seat]];
        if (!x || x.pid === pid || told) return;
        become({ pid: x.pid, born: Math.max(clock(), x.born + 1) });
        change();
      });
    },
    /** Take the seat of somebody who is not here: I am them in another browser, or I play on for them. */
    sit(seat) { run(() => { if (match || offer) order('sit', { m: match?.id ?? offer?.match, seat }); }); },
    /** Emit the current state again, for a view that was just built. */
    repaint() { run(() => show(true)); },
    resync() { run(() => { if (!runs()) { asking = false; requestSync(); } }); },

    /** From a game to the same game on the pages of everybody else who plays, or of one of them (`to`: their seat). */
    send(type, payload, { volatile = false, to = null } = {}) {
      if (!match || match.seat === null) return;
      match.seats.forEach((place, seat) => { const x = people[place]; if (x && !x.left && x.pid !== pid && x.page && (to === null || to === seat)) send({ t: 'side', y: String(type), p: payload ?? null }, x.page, volatile); });
    },
    /** The same for what is not the game's business, see talk.js. `to`: only the person at that place. */
    tell(kind, payload, to = null) {
      people.forEach((x, place) => { if (x && !x.left && x.pid !== pid && x.page && (to === null || to === place)) send({ t: 'tell', k: kind, p: payload }, x.page); });
    },

    flush,
    /** End my part in the room for good. The others can go on, and the link still works. */
    leave() {
      if (closed) return;
      const x = people[myPlace()], bye = (id) => transport.send({ t: 'bye', v: protocol, pid, born: me.born }, { to: id });
      for (const p of pages.values()) bye(p.id);
      if (x) x.left = true;
      if (storage && !told) { if (match && match.seat !== null && !match.over && !goesOn(match)) ends(match); match = null; shared = at++; shelf.write(pack()); } // should we all come back later, we meet in the lobby
      shutdown();
      const off = transport.on('peer', ({ id }) => bye(id)); // somebody who is just coming back finds this page only now
      later(() => { off(); transport.close(); }, LEAVE_GRACE_MS); // let the goodbye get out
    },
    /** Stop without telling anyone (page teardown, tests). Keeps the copy. */
    close() { if (closed) return; flush(); shutdown(); transport.close(); },
  };

  function shutdown() {
    closed = true;
    for (const id of [saveTimer, pingTimer, timer, pulse, mindTimer]) cancel(id);
    globalThis.removeEventListener?.('pagehide', onHide);
    doc?.removeEventListener?.('visibilitychange', onSight);
    for (const off of offs) off();
  }
}
