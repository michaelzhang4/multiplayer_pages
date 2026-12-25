// Host-authoritative game sync for two players over any transport. No DOM in here: it also runs in Node.
//
// Host (seat 0) owns the lobby, the player list and the match. The guest (seat 1) asks, the host decides.
//   predict: true   the host broadcasts ordered actions; the guest replays them and keeps its own unconfirmed
//                   actions on top, so its clicks show instantly.
//   predict: false  the host sends the guest view(state, 1) and nothing else: no seed, no full state, no actions.
import { PROTOCOL } from '../config.js';
import { randomId } from './rng.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const SAVE_DELAY_MS = 250;
const MAX_RESYNCS = 5;
const LEAVE_GRACE_MS = 1500;
const STORE_PREFIX = 'mp:room:';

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

/** Remove room snapshots older than a day. */
export function purgeSnapshots(storage, now = Date.now()) {
  try {
    for (const key of Object.keys(storage)) {
      if (!key.startsWith(STORE_PREFIX)) continue;
      let at = 0;
      try { at = JSON.parse(storage.getItem(key)).at; } catch { /* unreadable: delete */ }
      if (!(now - at < DAY_MS)) storage.removeItem(key);
    }
  } catch { /* storage blocked */ }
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
 * @param {Storage} [o.storage]   host snapshots go here
 * @param {string} [o.seed]       fixed seed for tests (first match; later rounds derive from it)
 * @param {() => number} [o.clock]
 * @param {number} [o.protocol]   version of the messages, see js/config.js
 */
export function createSession({
  transport, role, room, profile, gameIds, loadGame,
  palette = ['#ff7a66', '#41cdbb'], flags = [], storage = null, seed = null, clock = Date.now, protocol = PROTOCOL,
}) {
  const isHost = role === 'host';
  const seat = isHost ? 0 : 1;
  const other = 1 - seat;
  const instance = randomId(10);
  const storeKey = STORE_PREFIX + room;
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
  let guest = { iid: '', n: 0 }; // host: last action number processed from this guest page
  let actionN = 0, wantN = 0, wantAck = 0;
  let ask = null;              // { id, what, mine, match }
  let resyncs = 0, awaitingSync = false;
  let players = [];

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

  const now = () => (isHost ? clock() : clock() + clockOffset);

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
    const id = randomId(8);
    const startingSeat = nextStart;
    nextStart = 1 - nextStart;
    const matchSeed = seed == null ? randomId(16) : hostMatches === 0 ? String(seed) : `${seed}-${hostMatches + 1}`;
    hostMatches++;
    const opts = normalizeOptions(def.options, options);
    const state = def.logic.setup({ seed: matchSeed, options: opts, startingSeat });
    const m = { id, game, def, options: opts, seed: matchSeed, startingSeat, round, state, ver: 0, at: clock(), pending: [], shown: null, over: false };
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
    broadcastRoom();
    emit('match', null, {});
  }

  function hostPick(game) {
    if (match || starting || !gameIds.includes(game)) return broadcastRoom();
    lobby = { ...lobby, game };
    broadcastRoom();
  }

  function hostOptions(game, options) {
    if (starting || !gameIds.includes(game)) return broadcastRoom();
    lobby = { ...lobby, options: { ...lobby.options, [game]: shallowOptions(options) } };
    broadcastRoom();
  }

  /** The one place where the authoritative state changes. */
  function hostApply(bySeat, action, n) {
    const m = match;
    const at = Math.max(m.at, clock());
    const next = reduce(m, m.state, action, bySeat, at);
    const changed = next !== m.state;
    if (bySeat === 1) guest.n = n;
    if (changed) { m.state = next; m.ver++; m.at = at; m.over = isOver(m); }
    const head = { m: m.id, v: m.ver, over: m.over, ...(bySeat === 1 ? { n } : {}) };
    if (!changed) { if (bySeat === 1) send({ t: 'ack', ...head }); return; }
    if (m.def.predict) send({ t: 'do', ...head, s: bySeat, a: action, at, h: hashState(next) });
    else send({ t: 'view', ...head, at, state: viewFor(m, 1) });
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

  const want = (k, extra = {}) => send({ t: 'want', k, w: ++wantN, ...extra });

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
    if (msg.t === 'ping') { if (isHost) send({ t: 'pong', c: msg.c, h: clock() }, { volatile: true }); return; }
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
      case 'bye': greeted = false; ask = null; refreshPlayers(); emit('left', { seat: other }); return;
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
      case 'hello': {
        theirs = cleanProfile(msg.profile);
        if (isStr(msg.iid, 32) && msg.iid !== guest.iid) { guest = { iid: msg.iid, n: 0 }; }
        const first = !greeted;
        greeted = true;
        refreshPlayers();
        broadcastRoom();
        if (match) send(matchMsg());
        if (first) emit('joined', { seat: other });
        return;
      }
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

  function guestReceive(msg) {
    switch (msg.t) {
      case 'hi': return sayHello();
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

  const sayHello = () => send({ t: 'hello', v: protocol, iid: instance, profile: mine });
  let hiTimer = null;
  let mismatch = false; // the partner runs another version of the site

  offs.push(transport.on('peer', () => run(() => {
    greeted = false;
    inbox.length = 0;
    awaitingSync = false;
    mismatch = false;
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
    emit('status', status);
  })));

  // -------------------------------------------------------------- persistence (host only)

  let saveTimer = null;
  function save() {
    if (!isHost || !storage || closed || saveTimer) return;
    saveTimer = setTimeout(flush, SAVE_DELAY_MS);
    saveTimer.unref?.();
  }
  function flush() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!isHost || !storage || closed) return;
    const m = match && {
      id: match.id, game: match.game, options: match.options, seed: match.seed, startingSeat: match.startingSeat,
      round: match.round, state: match.state, ver: match.ver, at: match.at,
    };
    try { storage.setItem(storeKey, JSON.stringify({ at: clock(), protocol, lobby, nextStart, hostMatches, guest, theirs, match: m })); }
    catch { /* storage full or blocked: the game still works, it just will not survive a refresh */ }
  }
  function restore() {
    if (!isHost || !storage) return;
    let saved = null;
    try { saved = JSON.parse(storage.getItem(storeKey)); } catch { /* unreadable */ }
    if (!isObj(saved) || !(clock() - saved.at < DAY_MS)) { try { storage.removeItem(storeKey); } catch { /* blocked */ } return; }
    if (isObj(saved.lobby) && gameIds.includes(saved.lobby.game)) lobby = { game: saved.lobby.game, options: isObj(saved.lobby.options) ? saved.lobby.options : {} };
    nextStart = saved.nextStart === 1 ? 1 : 0;
    hostMatches = isInt(saved.hostMatches) ? saved.hostMatches : 0;
    if (isObj(saved.guest) && isStr(saved.guest.iid) && isInt(saved.guest.n)) guest = saved.guest;
    if (saved.theirs) theirs = cleanProfile(saved.theirs);
    const m = saved.protocol === protocol ? saved.match : null; // the state of an older version may not fit today's rules
    if (!isObj(m) || !gameIds.includes(m.game) || !isObj(m.state)) return;
    withGame(m.game, (def) => {
      const full = { ...m, def, pending: [], shown: null, over: false };
      full.over = isOver(full);
      mount(full, true);
    }, () => { emit('notice', { kind: 'load-failed', game: m.game }); });
  }
  const forget = () => { try { storage?.removeItem(storeKey); } catch { /* blocked */ } };
  const onHide = () => flush();
  globalThis.addEventListener?.('pagehide', onHide);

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

    flush,
    /** End my part in the room for good. */
    leave() {
      if (closed) return;
      send({ t: 'bye' });
      forget();
      shutdown();
      setTimeout(() => transport.close(), LEAVE_GRACE_MS); // let the goodbye get out
    },
    /** Stop without telling anyone (page teardown, tests). Keeps the snapshot. */
    close() { if (closed) return; flush(); shutdown(); transport.close(); },
  };

  function shutdown() {
    closed = true;
    clearTimeout(saveTimer); clearTimeout(pingTimer); clearInterval(hiTimer);
    globalThis.removeEventListener?.('pagehide', onHide);
    for (const off of offs) off();
  }
}
