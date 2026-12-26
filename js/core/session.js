// Host-authoritative game sync for two players over any transport. No DOM in here: it also runs in Node.
//
// Host (seat 0) owns the lobby, the player list and the match. The guest (seat 1) asks, the host decides.
//   predict: true   the host broadcasts ordered actions; the guest replays them and keeps its own unconfirmed
//                   actions on top, so its clicks show instantly.
//   predict: false  the host sends the guest view(state, 1) and nothing else: no seed, no full state, no actions.
//
// Both can come back from anywhere: the host stores the whole match and gives the guest a copy to keep, see copies.js. Whoever leads
// the room later, perhaps in another browser, takes over the newer one of the two.
import { PROTOCOL } from '../config.js';
import { COPY_LIMIT, KEEP_MS, copyKey, drop, isStamp, readStored, roomKey, scramble, stampOf, store, unscramble } from './copies.js';
import { randomId } from './rng.js';

const SAVE_DELAY_MS = 250;
const COPY_MS = { p2p: 400, relay: 1500 }; // so long after a change the guest gets his copy. On a relay later still if it is large
const LEAP = 1_000_000;                    // more changes than anybody can make in one evening, see touch()
const MAX_RESYNCS = 5;
const LEAVE_GRACE_MS = 1500;

// ---------------------------------------------------------------- validation helpers

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (v) => Number.isInteger(v) && v >= 0;
const isStr = (v, max = 64) => typeof v === 'string' && v.length <= max;

/** Order-independent structural hash of a JSON value (FNV-1a). Cheap enough to run on every action. */
export function hashState(value) {
  let h = 0x811c9dc5;
  const mix = (s) => { for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); };
  const walk = (v) => {
    if (Array.isArray(v)) { mix('['); for (const x of v) walk(x === undefined ? null : x); mix(']'); }
    else if (v !== null && typeof v === 'object') {
      mix('{');
      for (const k of Object.keys(v).sort()) if (v[k] !== undefined) { mix(k); mix(':'); walk(v[k]); }
      mix('}');
    } else if (typeof v === 'string') { mix('"'); mix(v); }
    else if (typeof v === 'number') mix(Number.isFinite(v) ? `${v},` : 'null,');
    else mix(`${v},`);
  };
  walk(value);
  return h >>> 0;
}

/** Fill in defaults and drop anything the game did not declare. */
export function normalizeOptions(defs = [], raw = {}) {
  const src = isObj(raw) ? raw : {};
  const out = {};
  for (const d of defs) {
    const v = src[d.key];
    if (d.type === 'toggle') out[d.key] = typeof v === 'boolean' ? v : !!d.default;
    else if (d.type === 'range') {
      const n = typeof v === 'number' && Number.isFinite(v) ? v : d.default;
      const step = d.step ?? 1;
      out[d.key] = Math.min(d.max, Math.max(d.min, d.min + Math.round((n - d.min) / step) * step));
    } else out[d.key] = d.choices?.some((c) => c.value === v) ? v : d.default;
  }
  return out;
}

function shallowOptions(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw).slice(0, 40)) {
    if (k.length > 40 || k === '__proto__') continue;
    if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || isStr(v, 60)) out[k] = v;
  }
  return out;
}

// ---------------------------------------------------------------- session

/**
 * @param {object} o
 * @param {object} o.transport   see ARCHITECTURE.md, "Transport"
 * @param {'host'|'guest'} o.role
 * @param {string} o.room
 * @param {{name: string, color: string, flag: string}} o.profile
 * @param {string[]} o.gameIds                 games either player may choose
 * @param {(id: string) => Promise<object>} o.loadGame   resolves to a game definition, ready to mount
 * @param {string[]} [o.palette]  allowed colours
 * @param {string[]} [o.flags]    known flag ids
 * @param {Storage} [o.storage]   the match goes here: the host's own, or the guest's copy
 * @param {string|null} [o.home]  guest: the id that this browser has as a host of this room. The host's own second tab keeps no copy
 * @param {number} [o.floor]      host: the stamp of a game that was closed on purpose. An older copy must not bring it back
 * @param {string} [o.seed]       fixed seed for tests (first match; later rounds derive from it)
 * @param {() => number} [o.clock]
 * @param {number} [o.protocol]   version of the messages, see js/config.js
 */
export function createSession({
  transport, role, room, profile, gameIds, loadGame,
  palette = ['#ff7a66', '#41cdbb'], flags = [], storage = null, seed = null, clock = Date.now, protocol = PROTOCOL, home = null, floor = 0,
}) {
  const isHost = role === 'host';
  const seat = isHost ? 0 : 1;
  const other = 1 - seat;
  const instance = randomId(10);
  const storeKey = isHost ? roomKey(room) : copyKey(room);
  const listeners = {};
  const offs = [];

  let closed = false;
  let status = { ...transport.status };
  let lobby = { game: gameIds[0] ?? null, options: {} };
  let match = null;
  let starting = false;
  let nextStart = 0;           // seat that starts the next match
  let mine = cleanProfile(profile);
  let theirs = null;           // partner's profile as they sent it
  let greeted = false;         // partner's page has introduced itself on the current stream
  let parted = false;          // host: the last guest has left for good
  let guest = { iid: '', n: 0 }; // host: last action number processed from this guest page
  let actionN = 0, wantN = 0, wantAck = 0;
  let ask = null;              // { id, what, mine, match }
  let resyncs = 0, awaitingSync = false;
  let players = [];
  let stamp = isHost ? floor : 0; // host: how new this game is, see copies.js. Zero until the first match
  let leap = true;             // the next change is the first one of this page
  let borrowed = false;        // the match came from the guest's copy
  let shelved = null;          // a stored match that is not on the table yet, because its module is still being fetched
  let skew = 0;                // host: the match goes on with the clock of the device it began on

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
      while (jobs.length) {
        const next = jobs.shift();
        try { next(); } catch (err) { console.error('[session]', err); }
      }
    } finally { busy = false; }
  }

  const send = (msg, opts) => { if (!closed) transport.send(msg, opts); };

  // -------------------------------------------------------------- players

  function cleanProfile(p) {
    const src = isObj(p) ? p : {};
    const name = typeof src.name === 'string' ? src.name.slice(0, 200).replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim() : '';
    return {
      name: [...name].slice(0, 16).join(''),
      color: palette.includes(src.color) ? src.color : palette[0],
      flag: flags.length ? (flags.includes(src.flag) ? src.flag : flags[0]) : (isStr(src.flag, 24) && /^[a-z0-9-]+$/.test(src.flag) ? src.flag : 'classic'),
    };
  }

  const partnerOnline = () => status.phase === 'connected' && greeted;

  /** Host only: decide what both players look like. The guest gives way when both picked the same colour or flag. */
  function seatPlayers() {
    const g = theirs ?? { name: '', color: palette[1], flag: flags[1] ?? 'classic' };
    const color = g.color === mine.color ? palette.find((c) => c !== mine.color) : g.color;
    const flag = g.flag === mine.flag && flags.length > 1 ? flags.find((f) => f !== mine.flag) : g.flag;
    return [{ seat: 0, ...mine, name: mine.name || 'Player 1' }, { seat: 1, name: g.name || 'Player 2', color, flag }];
  }

  function refreshPlayers() {
    const base = isHost ? seatPlayers() : players.map(({ connected, ...p }) => p);
    if (!isHost && !base.length) base.push(...guestGuess());
    const next = base.map((p) => ({ ...p, connected: p.seat === seat ? true : partnerOnline() }));
    if (JSON.stringify(next) === JSON.stringify(players)) return;
    players = next;
    emit('players', players);
  }

  // Before the host has answered, the guest only knows itself.
  const guestGuess = () => [
    { seat: 0, name: 'Host', color: palette.find((c) => c !== mine.color), flag: flags.find((f) => f !== mine.flag) ?? 'classic' },
    { seat: 1, ...mine, name: mine.name || 'Player 2' },
  ];

  // -------------------------------------------------------------- match core

  const now = () => clock() + (isHost ? skew : clockOffset);

  function reduce(m, state, action, bySeat, at) {
    try { return m.def.logic.reduce(state, action, { seat: bySeat, now: at }) ?? state; }
    catch (err) { console.error(`[${m.game}] reduce threw`, err); return state; }
  }
  const viewFor = (m, s) => (m.def.predict ? m.state : m.def.logic.view(m.state, s));
  const isOver = (m) => { try { return !!m.def.logic.isOver(m.state); } catch { return false; } };

  function show(initial = false) {
    const m = match;
    if (!m) return;
    if (isHost) m.shown = viewFor(m, 0);
    emit('state', m.shown, { initial, pending: m.pending.length });
  }

  function mount(m, resumed) {
    match = m;
    ask = null;
    resyncs = 0;
    awaitingSync = false;
    emit('match', publicMatch(), { resumed });
    show(true);
  }

  const publicMatch = () => match && {
    id: match.id, game: match.game, def: match.def, options: match.options,
    round: match.round, startingSeat: match.startingSeat, over: match.over,
  };

  function endMatch() {
    if (!match) return;
    match = null;
    ask = null;
    emit('match', null, {});
  }

  // -------------------------------------------------------------- host side

  const roomMsg = () => ({
    t: 'room', w: wantAck, game: lobby.game, options: lobby.options, match: match?.id ?? null, starting,
    players: seatPlayers(),
  });

  const matchMsg = () => ({
    t: 'match', id: match.id, game: match.game, options: match.options, round: match.round, startingSeat: match.startingSeat,
    v: match.ver, at: match.at, n: guest.n, over: match.over, state: viewFor(match, 1),
  });

  function broadcastRoom() {
    if (greeted) send(roomMsg());
    save();
    emit('lobby', publicLobby());
  }

  function hostBegin(def, game, options, round) {
    touch(true);
    shelved = null;
    const id = randomId(8);
    const startingSeat = nextStart;
    nextStart = 1 - nextStart;
    const matchSeed = seed == null ? randomId(16) : hostMatches === 0 ? String(seed) : `${seed}-${hostMatches + 1}`;
    hostMatches++;
    const opts = normalizeOptions(def.options, options);
    const state = def.logic.setup({ seed: matchSeed, options: opts, startingSeat });
    const m = { id, game, def, options: opts, seed: matchSeed, startingSeat, round, state, ver: 0, at: now(), pending: [], shown: null, over: false };
    m.over = isOver(m);
    match = m;
    broadcastRoom();
    send(matchMsg());
    mount(m, false);
  }
  let hostMatches = 0;

  async function hostStart() {
    if (starting || match || !lobby.game) return;
    const game = lobby.game;
    starting = true;
    broadcastRoom();
    let def = null;
    try { def = await loadGame(game); } catch (err) { console.error('[session] could not load', game, err); }
    run(() => {
      starting = false;
      if (def && !match) {
        try { return hostBegin(def, game, lobby.options[game], 1); }
        catch (err) { console.error(`[${game}] setup failed`, err); match = null; }
      }
      broadcastRoom();
      emit('notice', { kind: 'load-failed', game });
      send({ t: 'fail', game });
    });
  }

  /** `changes`: options that are different this time. Whatever does not fit stays as it was. */
  function hostRematch(matchId, force = false, changes = null) {
    if (!match || match.id !== matchId || (!match.over && !force)) return;
    const { def, game, options, round } = match, wanted = { ...options, ...shallowOptions(changes) }, fits = normalizeOptions(def.options, wanted);
    hostBegin(def, game, Object.fromEntries(Object.keys(fits).map((k) => [k, fits[k] === wanted[k] ? fits[k] : options[k]])), round + 1);
  }

  function hostLobby(matchId) {
    if (!match || match.id !== matchId) return;
    lobby = { ...lobby, game: match.game };
    match = null;
    ask = null;
    touch();
    broadcastRoom();
    emit('match', null, {});
  }

  function hostPick(game) {
    if (match || starting || !gameIds.includes(game)) return broadcastRoom();
    lobby = { ...lobby, game };
    touch();
    broadcastRoom();
  }

  function hostOptions(game, options) {
    if (starting || !gameIds.includes(game)) return broadcastRoom();
    lobby = { ...lobby, options: { ...lobby.options, [game]: shallowOptions(options) } };
    touch();
    broadcastRoom();
  }

  /** The one place where the authoritative state changes. */
  function hostApply(bySeat, action, n) {
    const m = match;
    const at = Math.max(m.at, now());
    const next = reduce(m, m.state, action, bySeat, at);
    const changed = next !== m.state;
    if (bySeat === 1) guest.n = n;
    if (changed) { m.state = next; m.ver++; m.at = at; m.over = isOver(m); }
    const head = { m: m.id, v: m.ver, over: m.over, ...(bySeat === 1 ? { n } : {}) };
    if (!changed) { if (bySeat === 1) send({ t: 'ack', ...head }); return; }
    if (m.def.predict) send({ t: 'do', ...head, s: bySeat, a: action, at, h: hashState(next) });
    else send({ t: 'view', ...head, at, state: viewFor(m, 1) });
    touch();
    save();
    show();
  }

  // -------------------------------------------------------------- guest side

  /** Confirmed state with my unconfirmed actions replayed on top. */
  function project(m) {
    if (!m.def.predict) return m.state;
    let s = m.state;
    for (const p of m.pending) s = reduce(m, s, p.a, 1, Math.max(p.at, m.at));
    return s;
  }

  function guestDispatch(action) {
    const m = match;
    const at = Math.max(m.at, now());
    takePart();
    if (m.def.predict) {
      const next = reduce(m, m.shown, action, 1, at);
      if (next === m.shown) return; // does nothing in the state I am looking at
      m.shown = next;
    }
    const p = { n: ++actionN, a: action, at };
    m.pending.push(p);
    send({ t: 'act', m: m.id, n: p.n, a: action });
    show();
  }

  function requestSync() {
    if (awaitingSync) return;
    awaitingSync = true;
    send({ t: 'sync' });
  }

  function guestConfirm(msg) {
    const m = match;
    if (!m || msg.m !== m.id || !isInt(msg.v) || awaitingSync) return;
    if (msg.t === 'do') {
      if (msg.v <= m.ver) return;
      if (msg.v !== m.ver + 1 || (msg.s !== 0 && msg.s !== 1)) return requestSync();
      m.at = Number.isFinite(msg.at) ? msg.at : m.at;
      m.state = reduce(m, m.state, msg.a, msg.s, m.at);
      m.ver = msg.v;
      if (msg.h !== hashState(m.state) && resyncs < MAX_RESYNCS) {
        resyncs++;
        console.warn(`[session] state differs from the host at v${msg.v}, asking for a snapshot`);
        return requestSync();
      }
    } else if (msg.t === 'view') {
      if (msg.v < m.ver || !isObj(msg.state)) return;
      m.state = msg.state;
      m.ver = msg.v;
      m.at = Number.isFinite(msg.at) ? msg.at : m.at;
    }
    if (isInt(msg.n)) m.pending = m.pending.filter((p) => p.n > msg.n);
    m.over = !!msg.over;
    m.shown = project(m);
    show();
  }

  function guestSnapshot(msg, def) {
    awaitingSync = false;
    const same = match?.id === msg.id;
    const pending = same ? match.pending.filter((p) => p.n > (isInt(msg.n) ? msg.n : 0)) : [];
    const m = {
      id: msg.id, game: msg.game, def, options: normalizeOptions(def.options, msg.options), round: isInt(msg.round) ? msg.round : 1,
      startingSeat: msg.startingSeat === 1 ? 1 : 0, state: msg.state, ver: msg.v, at: Number.isFinite(msg.at) ? msg.at : now(),
      pending, over: !!msg.over, shown: null,
    };
    m.shown = project(m);
    if (!same && msg.v === 0) takePart(); // it begins while I am here
    if (same) { match = m; show(true); } else mount(m, msg.v > 0);
    // The host may have lost these (its page reloaded). It ignores numbers it has already processed.
    for (const p of pending) send({ t: 'act', m: m.id, n: p.n, a: p.a });
  }

  function guestRoom(msg) {
    if (Array.isArray(msg.players) && msg.players.length === 2) {
      players = msg.players.map((p, i) => ({ seat: i, ...cleanProfile(p), connected: i === seat ? true : partnerOnline() }));
      emit('players', players);
    }
    if (!(isInt(msg.w) && msg.w < wantN)) { // otherwise it predates my latest edit
      lobby = {
        game: gameIds.includes(msg.game) ? msg.game : lobby.game,
        options: Object.fromEntries(gameIds.filter((g) => isObj(msg.options?.[g])).map((g) => [g, shallowOptions(msg.options[g])])),
      };
    }
    starting = !!msg.starting;
    if (match && msg.match !== match.id && msg.match === null) endMatch();
    emit('lobby', publicLobby());
  }

  const want = (k, extra = {}) => { takePart(); send({ t: 'want', k, w: ++wantN, ...extra }); };

  // -------------------------------------------------------------- messages

  const inbox = [];
  let loading = false; // messages wait while a game module is being fetched

  function drain() {
    while (!loading && inbox.length && !closed) {
      try { receive(inbox.shift()); } catch (err) { console.error('[session] bad message', err); } // the next ones still count
    }
  }

  /** Fetch a game module, hold the inbox meanwhile, then continue inside a job. */
  function withGame(id, done, failed) {
    loading = true;
    Promise.resolve().then(() => loadGame(id)).then(
      (def) => run(() => { loading = false; try { done(def); } finally { drain(); } }),
      (err) => run(() => { console.error('[session] could not load', id, err); loading = false; failed?.(); drain(); }),
    );
  }

  offs.push(transport.on('message', (msg) => {
    if (closed || !isObj(msg) || typeof msg.t !== 'string') return;
    if (msg.t === 'ping') { if (isHost) send({ t: 'pong', c: msg.c, h: now() }, { volatile: true }); return; }
    if (msg.t === 'pong') { if (!isHost) onPong(msg); return; }
    if (inbox.length > 5000) return;
    inbox.push(msg);
    run(drain);
  }));

  /** The first message on a stream carries the sender's version. Nothing else is understood until both are the same. */
  function sameVersion(msg) {
    if (greeted) return true;
    if (msg.t !== 'hello' && msg.t !== 'version' && msg.t !== 'hi') return !mismatch;
    if (msg.v === protocol) { mismatch = false; return true; }
    if (msg.t !== 'version') send({ t: 'version', v: protocol });
    if (!mismatch) { mismatch = true; emit('version', { mine: protocol, theirs: isInt(msg.v) ? msg.v : 0 }); }
    return false;
  }

  function receive(msg) {
    if (!sameVersion(msg)) return;
    switch (msg.t) {
      case 'side': if (isStr(msg.y, 40)) emit('side', msg.y, msg.p); return;
      case 'tell': if (isStr(msg.k, 20)) emit('tell', msg.k, msg.p); return;
      case 'bye': greeted = false; parted = true; ask = null; if (!isHost) forget(); refreshPlayers(); emit('left', { seat: other }); return; // the host has closed the room: nothing to come back to
      case 'ask':
        if (!match || msg.m !== match.id || !isStr(msg.id) || msg.what !== 'rematch') return;
        if (ask?.mine) { if (isHost) hostRematch(match.id, true); return; } // both asked at the same moment: that is a yes
        ask = { id: msg.id, what: msg.what, mine: false };
        emit('ask', { ...ask });
        return;
      case 'answer':
        if (!ask?.mine || msg.id !== ask.id) return;
        ask = null;
        emit('answer', { yes: msg.yes === true });
        if (isHost && msg.yes === true && match) hostRematch(match.id, true);
        return;
      case 'cancel': if (ask && !ask.mine) { ask = null; emit('ask', null); } return;
    }
    if (isHost) hostReceive(msg); else guestReceive(msg);
  }

  function hostReceive(msg) {
    switch (msg.t) {
      case 'hello':
        if (waiting) { waiting = msg; return; } // it asked again meanwhile
        if (isStamp(msg.k) && msg.k > stamp) { waiting = msg; return send({ t: 'lend' }); } // the guest has a newer game than I do: that one counts
        return greet(msg);
      case 'lent': if (waiting) borrow(msg); return;
      case 'profile': theirs = cleanProfile(msg.profile); refreshPlayers(); broadcastRoom(); return;
      case 'sync': send(roomMsg()); if (match) send(matchMsg()); return;
      case 'act':
        if (!isInt(msg.n) || !match || msg.m !== match.id) return;
        if (msg.n <= guest.n) return send({ t: 'ack', m: match.id, v: match.ver, n: guest.n, over: match.over });
        if (!isObj(msg.a)) { guest.n = msg.n; return send({ t: 'ack', m: match.id, v: match.ver, n: msg.n, over: match.over }); }
        return hostApply(1, msg.a, msg.n);
      case 'want':
        if (isInt(msg.w)) wantAck = msg.w;
        if (msg.k === 'pick') return hostPick(msg.game);
        if (msg.k === 'options') return hostOptions(msg.game, msg.options);
        if (msg.k === 'start') return void hostStart();
        if (msg.k === 'rematch') return hostRematch(msg.m, false, msg.o);
        if (msg.k === 'lobby') return hostLobby(msg.m);
        return;
    }
  }

  function greet(msg) {
    const known = parted ? null : theirs;
    theirs = cleanProfile(msg.profile);
    parted = false;
    if (isStr(msg.iid, 32)) {
      if (!theirs.name && known?.name) theirs = known; // the same player in a new browser
      if (msg.iid !== guest.iid) guest = { iid: msg.iid, n: 0 };
    }
    given = isStamp(msg.k) ? msg.k : 0;
    const first = !greeted;
    greeted = true;
    refreshPlayers();
    broadcastRoom();
    if (match) send(matchMsg());
    if (first) emit('joined', { seat: other });
  }

  function guestReceive(msg) {
    switch (msg.t) {
      case 'hi': return sayHello();
      case 'copy': return keepCopy(msg);
      case 'lend': return lend();
      case 'room': {
        const first = !greeted;
        greeted = true;
        guestRoom(msg);
        if (first) emit('joined', { seat: other });
        return;
      }
      case 'fail': emit('notice', { kind: 'load-failed', game: isStr(msg.game) ? msg.game : '' }); return;
      case 'match':
        if (!isStr(msg.id, 32) || !gameIds.includes(msg.game) || !isObj(msg.state) || !isInt(msg.v)) return;
        if (match?.id === msg.id) return guestSnapshot(msg, match.def);
        return withGame(msg.game, (def) => guestSnapshot(msg, def), () => emit('notice', { kind: 'load-failed', game: msg.game, retry: true }));
      case 'do': case 'view': case 'ack': return guestConfirm(msg);
    }
  }

  // -------------------------------------------------------------- clock (guest estimates the host's)

  let clockOffset = 0;
  let samples = [];
  let pingTimer = null, pingCount = 0;

  function ping() {
    if (closed || isHost) return;
    if (status.phase === 'connected') send({ t: 'ping', c: clock() }, { volatile: true });
    clearTimeout(pingTimer);
    pingTimer = setTimeout(ping, ++pingCount < 6 ? 200 : 4000);
    pingTimer.unref?.();
  }
  function onPong(msg) {
    const t = clock();
    if (!Number.isFinite(msg.c) || !Number.isFinite(msg.h) || msg.c > t || t - msg.c > 10000) return;
    const rtt = t - msg.c;
    samples = [...samples.slice(-11), { rtt, offset: msg.h - (msg.c + rtt / 2) }];
    clockOffset = Math.round(samples.reduce((best, s) => (s.rtt < best.rtt ? s : best)).offset);
  }

  // -------------------------------------------------------------- connection

  const sayHello = () => send({ t: 'hello', v: protocol, iid: instance, profile: mine, k: copyStamp() });
  let hiTimer = null;
  let mismatch = false; // the partner runs another version of the site

  offs.push(transport.on('peer', ({ clientId = null } = {}) => run(() => {
    greeted = false;
    same = home !== null && clientId === home;
    inbox.length = 0;
    awaitingSync = false;
    mismatch = false;
    waiting = null;
    given = 0;
    wantN = wantAck = 0; // edits are numbered per stream
    if (ask) { ask = null; emit('ask', null); } // the page that asked, or was asked, is gone
    if (isHost) {
      // The guest introduces itself; nudge it if the first hello got lost.
      clearInterval(hiTimer);
      hiTimer = setInterval(() => { if (greeted || closed || mismatch) clearInterval(hiTimer); else send({ t: 'hi', v: protocol }); }, 1500);
      hiTimer.unref?.();
    } else {
      sayHello();
      samples = [];
      pingCount = 0;
      ping();
    }
    refreshPlayers();
  })));

  offs.push(transport.on('status', (s) => run(() => {
    status = { ...s };
    refreshPlayers();
    saveCopy(); // perhaps the last one could not be sent
    emit('status', status);
  })));

  // -------------------------------------------------------------- persistence

  let saveTimer = null, copyTimer = null;
  let given = 0;               // host: the stamp of the copy that the guest has
  let copyChars = 0;           // how large the last one was
  let waiting = null;          // host: a guest's hello, held until his newer copy is here
  let part = false;            // guest: has this page taken part in the game? Whoever only looks in keeps no copy
  let same = false;            // guest: the host is another tab of this browser
  let spare = null;            // the copy that such a page was given

  const lately = (fn, ms) => { const id = setTimeout(fn, ms); id.unref?.(); return id; };

  /**
   * The game has changed. The first change of a page leaps ahead of whatever another page of the room may have added since the copy was made. But a host
   * who is alone only counts on: perhaps the two have played somewhere else since then, and that game must win.
   */
  function touch(begins = false) {
    if (!stamp && !begins) return; // an empty room is worth nothing
    stamp = leap && (greeted || borrowed) ? Math.max(stamp + LEAP, clock()) : stamp + 1;
    if (greeted || borrowed) leap = false;
  }

  function save() {
    if (!isHost || closed) return;
    if (storage) saveTimer ??= lately(flush, SAVE_DELAY_MS);
    saveCopy();
  }
  function saveCopy() {
    if (copyTimer === null && greeted && stamp > given) copyTimer = lately(giveCopy, status.path === 'relay' ? COPY_MS.relay + copyChars / 8 : COPY_MS.p2p);
  }

  /** Everything that it takes to go on. The stamp stands first. */
  function record() {
    const m = match ? {
      id: match.id, game: match.game, options: match.options, seed: match.seed, startingSeat: match.startingSeat,
      round: match.round, state: match.state, ver: match.ver, at: match.at,
    } : shelved;
    return JSON.stringify({ stamp, at: clock(), protocol, skew, lobby, nextStart, hostMatches, guest, mine, theirs, match: m });
  }
  function flush() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!isHost || closed) return;
    // Another page of this browser may have gone on with the game: what this one knows is old then
    if (storage && stampOf(storage, storeKey) <= stamp) store(storage, storeKey, record());
  }
  function giveCopy() {
    clearTimeout(copyTimer);
    copyTimer = null;
    if (!isHost || closed || !partnerOnline() || stamp <= given) return;
    const s = scramble(record(), room);
    copyChars = s.length;
    if (copyChars > COPY_LIMIT) return console.warn(`[session] ${match?.game}: too large for the guest to keep, ${copyChars} characters`); // the last one is still better than none
    given = stamp;
    send({ t: 'copy', k: stamp, s });
  }

  /** Go on from what was stored: mine, or the copy that the guest has kept for me. Nothing in it is taken on trust. `done` runs when the match is on the table. */
  function resume(saved, done = () => {}) {
    if (isObj(saved.lobby) && gameIds.includes(saved.lobby.game)) lobby = { game: saved.lobby.game, options: cleanOptions(saved.lobby.options) };
    nextStart = saved.nextStart === 1 ? 1 : 0;
    hostMatches = isInt(saved.hostMatches) ? saved.hostMatches : 0;
    if (isObj(saved.guest) && isStr(saved.guest.iid) && isInt(saved.guest.n)) guest = { iid: saved.guest.iid, n: saved.guest.n };
    if (saved.theirs) theirs = cleanProfile(saved.theirs);
    skew = Number.isFinite(saved.skew) ? saved.skew : 0;
    const m = saved.protocol === protocol ? saved.match : null; // the state of an older version may not fit today's rules
    if (!isObj(m) || !isStr(m.id, 32) || !gameIds.includes(m.game) || !isObj(m.state) || !isInt(m.ver) || !Number.isFinite(m.at)) return done();
    shelved = m;
    withGame(m.game, (def) => {
      const full = {
        id: m.id, game: m.game, def, options: normalizeOptions(def.options, m.options), seed: String(m.seed), startingSeat: m.startingSeat === 1 ? 1 : 0,
        round: isInt(m.round) ? m.round : 1, state: m.state, ver: m.ver, at: m.at, pending: [], shown: null, over: false,
      };
      shelved = null;
      try { full.over = !!def.logic.isOver(full.state); for (const s of [0, 1]) viewFor(full, s); } catch (err) { console.error(`[${m.game}] the stored match does not fit`, err); return done(); }
      mount(full, true);
      done();
    }, () => { emit('notice', { kind: 'load-failed', game: m.game }); done(); });
  }
  const cleanOptions = (all) => Object.fromEntries(gameIds.filter((g) => isObj(all?.[g])).map((g) => [g, shallowOptions(all[g])]));

  function restore() {
    if (!isHost || !storage) return;
    const saved = readStored(storage, storeKey);
    if (!saved || !(clock() - saved.at < KEEP_MS)) return drop(storage, storeKey);
    if (isStamp(saved.stamp)) stamp = Math.max(stamp, saved.stamp);
    resume(saved);
  }

  /** The guest has lent me the newer game. */
  function borrow(msg) {
    const hello = waiting, asked = hello.k;
    waiting = null;
    let saved = null;
    try { saved = isStr(msg.s, COPY_LIMIT) ? JSON.parse(unscramble(msg.s, room)) : null; } catch { /* damaged */ }
    stamp = Math.max(stamp, asked); // whatever comes of it, from here on mine is the newest
    if (!isObj(saved) || saved.stamp !== asked || saved.protocol !== protocol) return greet(hello);
    const off = Number.isFinite(msg.h) ? Math.round(msg.h - clock()) : 0;
    saved.skew = Math.abs(off) < 1000 ? 0 : off; // the same clock, within what the way here takes
    if (!mine.name && isObj(saved.mine)) mine = cleanProfile(saved.mine); // the same player in a new browser
    leap = borrowed = true;
    endMatch();
    resume(saved, () => greet(hello));
  }

  // The guest's side of it

  const copyStamp = () => { const kept = !isHost && storage && readStored(storage, storeKey); return kept && kept.protocol === protocol && isStamp(kept.stamp) ? kept.stamp : 0; };
  function takePart() {
    if (isHost) return;
    part = true;
    if (spare) { const msg = spare; spare = null; keepCopy(msg); }
  }
  function keepCopy(msg) {
    if (!storage || same || !isStamp(msg.k) || !isStr(msg.s, COPY_LIMIT)) return;
    part ||= stampOf(storage, storeKey) > 0;
    if (!part) { spare = msg; return; }
    if (msg.k > copyStamp()) store(storage, storeKey, JSON.stringify({ stamp: msg.k, at: clock(), protocol, off: clockOffset, s: msg.s }));
  }
  function lend() {
    const kept = readStored(storage, storeKey);
    send({ t: 'lent', s: kept?.s ?? '', h: clock() + (Number.isFinite(kept?.off) ? kept.off : 0) });
  }

  const forget = () => drop(storage, storeKey);
  const onHide = () => { flush(); giveCopy(); }; // it may be the last thing this page can do
  const onVisible = () => { if (globalThis.document?.visibilityState === 'hidden') onHide(); };
  globalThis.addEventListener?.('pagehide', onHide);
  globalThis.document?.addEventListener?.('visibilitychange', onVisible);

  // -------------------------------------------------------------- public

  const publicLobby = () => ({ game: lobby.game, options: lobby.options, starting });

  refreshPlayers();
  queueMicrotask(restore); // after the caller has subscribed

  return {
    seat, other, role, room, isHost,
    get players() { return players; },
    get status() { return status; },
    get lobby() { return publicLobby(); },
    get match() { return publicMatch(); },
    get state() { return match?.shown ?? null; },
    get ask() { return ask; },
    get partnerOnline() { return partnerOnline(); },
    on, now,

    // lobby
    setProfile(p) {
      run(() => {
        mine = cleanProfile(p);
        if (isHost) { refreshPlayers(); broadcastRoom(); }
        else { if (!greeted) { players = []; refreshPlayers(); } else send({ t: 'profile', profile: mine }); }
      });
    },
    pick(game) {
      run(() => {
        if (match || !gameIds.includes(game)) return;
        if (isHost) return hostPick(game);
        lobby = { ...lobby, game };
        want('pick', { game });
        emit('lobby', publicLobby());
      });
    },
    setOptions(game, options) {
      run(() => {
        if (isHost) return hostOptions(game, options);
        lobby = { ...lobby, options: { ...lobby.options, [game]: shallowOptions(options) } };
        want('options', { game, options: lobby.options[game] });
        emit('lobby', publicLobby());
      });
    },
    start() { run(() => { if (!partnerOnline()) return; if (isHost) hostStart(); else want('start'); }); },

    // match
    dispatch(action) {
      run(() => {
        if (!match || !isObj(action)) return;
        if (isHost) hostApply(0, action, 0); else guestDispatch(action);
      });
    },
    /** Over: restart now, with `changes` to the options if there are any. Mid-game: ask the partner, and only for the same again. Returns 'now' | 'asked' | 'offline' | 'none'. */
    rematch(changes = null) {
      if (!match) return 'none';
      if (match.over) {
        const { id } = match;
        if (isHost) run(() => hostRematch(id, false, changes));
        else { if (!partnerOnline()) return 'offline'; run(() => want('rematch', { m: id, ...(changes && { o: shallowOptions(changes) }) })); }
        return 'now';
      }
      if (changes) return 'none';
      if (!partnerOnline()) return 'offline';
      ask = { id: randomId(8), what: 'rematch', mine: true };
      send({ t: 'ask', id: ask.id, what: 'rematch', m: match.id });
      return 'asked';
    },
    cancelAsk() { if (ask?.mine) { send({ t: 'cancel' }); ask = null; } },
    answer(yes) {
      run(() => {
        if (!ask || ask.mine) return;
        const { id } = ask;
        ask = null;
        send({ t: 'answer', id, yes: !!yes });
        if (yes && isHost && match) hostRematch(match.id, true);
      });
    },
    toLobby() {
      run(() => { if (!match) return; if (isHost) hostLobby(match.id); else want('lobby', { m: match.id }); });
    },
    /** Emit the current state again, for a view that was just built. */
    repaint() { run(() => show(true)); },
    resync() { run(() => { if (!isHost) { awaitingSync = false; requestSync(); } }); },

    // side channel
    send(type, payload, { volatile = false } = {}) { send({ t: 'side', y: String(type), p: payload ?? null }, { volatile }); },
    /** The same for what is not the game's business, see talk.js. */
    tell(kind, payload) { send({ t: 'tell', k: kind, p: payload }); },

    flush: onHide,
    /** How new the game is that this page has on the table. */
    get stamp() { return stamp; },
    /** End my part in the room for good. */
    leave() {
      if (closed) return;
      send({ t: 'bye' });
      forget();
      shutdown();
      setTimeout(() => transport.close(), LEAVE_GRACE_MS); // let the goodbye get out
    },
    /** Stop without telling anyone (page teardown, tests). Keeps the snapshot. `save`: false if another tab goes on with the game. */
    close({ save: last = true } = {}) { if (closed) return; if (last) flush(); shutdown(); transport.close(); },
  };

  function shutdown() {
    closed = true;
    clearTimeout(saveTimer); clearTimeout(copyTimer); clearTimeout(pingTimer); clearInterval(hiTimer);
    globalThis.removeEventListener?.('pagehide', onHide);
    globalThis.document?.removeEventListener?.('visibilitychange', onVisible);
    for (const off of offs) off();
  }
}
