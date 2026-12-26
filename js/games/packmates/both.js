// One fight for the two of us, who often sit on a call: one speed, "Skip" needs both, and whoever is behind walks a little faster. Everything goes over the
// side channel and nothing of it is in the state. What comes from there is never trusted: it only chooses between things that this page can do by itself.
const FAST = 'mp.packmates.fast';     // in the browser of this player: the speed of the last fight, since when, and whose choice that was
const LATE = 500, LEVEL = 120;        // ms: so far behind a page hurries, until it is this close again
const MOST = 0.25;                    // by so much at most
const AHEAD = 600, EASY = 0.2;        // whoever is so far ahead takes up to a fifth more time: a slow phone cannot always catch up alone
const GIVEN_UP = 6000;                // so far behind is no slow phone, but one in a pocket
const SAME = 1200;                    // ms: whoever presses so soon after the other one has said "faster!" as well, and does not want it back
const FAR = 4;                        // steps: a page that was closed or hidden goes on where the other one is, instead of running after it
const SIGN_MS = 1000, GONE_MS = 3600; // a sign of life, and after so long without one nobody is watching over there
const GATE_MS = 900, HAND_MS = 80;    // so long the teams wait for the other page, and so long a word needs to get there
const COMING_MS = 2500;               // so long it may take until the same fight begins over there

/**
 * @param {object} o
 * @param {object} o.api
 * @param {ReturnType<import('./pace.js').createPace>} o.pace
 * @param {number} o.me
 * @param {(now: { fast: number | null, skip: number[] }) => void} o.onPace   something about the two buttons has changed. fast: the seat that has switched it on. skip: who wants to
 * @param {() => void} o.end                                                  both want to skip: what plays here ends now
 */
export function createBoth({ api, pace, me, onPace, end }) {
  const other = 1 - me, clock = () => api.now?.() ?? Date.now(), nobody = { k: '', i: -1, ready: 0, skip: false, heard: -1e9 };
  let key = '', last = '', again = false, step = -1, at = 0, ready = 0, skip = false; // the fight that plays here, the one before it, the step that has begun last, and when. ready: since when the teams stand there
  let them = nobody, mine = [], theirs = [], timer = 0, begun = 0, way = 0, shown = '', excused = performance.now() + 15000; // when each of us has begun which step. A page that has just come may leap
  let fast = { on: false, by: me, n: 0 }; // n: when that was chosen. The later one counts
  let given = -1e9; // when my partner has changed it last

  try { const [on, n, whose] = (localStorage.getItem(FAST) ?? '').split('.'); fast = { on: on === '1', by: whose === 't' ? other : me, n: (Number(n) || 0) - 0.5 }; } catch { /* not allowed to remember anything */ }
  pace.rate = fast.on ? 2 : 1;

  const connected = () => !!api.send && api.players?.[other]?.connected !== false;
  /** Is my partner watching the same fight right now? */
  const watching = () => key !== '' && !again && them.k === key && connected() && performance.now() - them.heard < GONE_MS;
  /** Not yet, but any moment now. */
  const coming = () => !again && them.k !== key && connected() && performance.now() - begun < COMING_MS;
  const now = () => ({ fast: fast.on ? fast.by : null, skip: [...(skip ? [me] : []), ...(watching() && them.skip ? [other] : [])] });
  function paint() { if (!last) return; const next = now(), is = JSON.stringify(next); if (is !== shown) { shown = is; onPace(next); } }
  /** Everything that my partner has to know, in one piece: whatever got lost is in the next one. Whoever watches it once more does that alone, and whoever has another page in front does not watch at all. */
  const tell = (volatile = false) => api.send?.('pm.pace', { k: again || document.hidden ? '' : key, i: step, at, g: ready, s: skip, f: [fast.on, fast.by, fast.n] }, { volatile });

  function choose(next) {
    fast = next;
    pace.rate = next.on ? 2 : 1;
    try { localStorage.setItem(FAST, `${next.on ? 1 : 0}.${Math.round(next.n)}.${next.by === me ? 'm' : 't'}`); } catch { /* then only for now */ }
  }

  /** How many ms this page is behind the other one, negative when it is ahead. Measured at the last step that both have begun. */
  function lag() {
    if (!watching()) return 0;
    let late = 0;
    for (let j = Math.min(step, them.i); j >= 0 && j > step - 8; j--) if (mine[j] && theirs[j]) { late = mine[j] - theirs[j]; break; }
    if (them.i > step) return Math.max(late, clock() - (theirs.find((t, j) => j > step && t) ?? clock()));
    return them.i < step && mine[them.i + 1] ? Math.min(late, mine[them.i + 1] + HAND_MS - clock()) : late;
  }
  /** Never a leap, only another pace: up to a quarter faster until both are level, and a little slower for whoever is far ahead. */
  function adjust() {
    const late = lag();
    if (late > LATE) way = 1;
    else if (late < -AHEAD && late > -GIVEN_UP) way = -1;
    else if (way > 0 ? late < LEVEL : late > -LATE / 2 || late < -GIVEN_UP) way = 0;
    pace.lean = way > 0 ? 1 + Math.min(MOST, late / 2000) : way < 0 ? 1 - Math.min(EASY, -late / 5000) : 1;
  }

  /** It is over here, however it ended. */
  function over() {
    if (!key) return;
    clearInterval(timer);
    key = ''; skip = false; way = 0; pace.lean = 1;
    tell();
    paint();
  }
  function check() {
    if (skip && !coming() && (!watching() || them.skip)) { over(); end(); return; }
    adjust();
    paint();
  }

  const off = api.on?.('pm.pace', (m) => {
    const was = them, here = clock(), time = (x) => (Number.isFinite(x) && x > here - 6e5 ? Math.min(x, here) : 0);
    them = { k: typeof m?.k === 'string' ? m.k.slice(0, 80) : '', i: Number.isInteger(m?.i) ? Math.max(-1, Math.min(m.i, 5000)) : -1, ready: time(m?.g), skip: m?.s === true, heard: performance.now() };
    if (key && was.k === key && them.k !== key) begun = -1e9; // they have seen the end
    if (them.k !== was.k || them.i < was.i) theirs = [];
    if (them.i >= 0 && time(m.at)) theirs[them.i] = time(m.at);
    const [on, by, n] = Array.isArray(m?.f) ? m.f : [];
    if (typeof on === 'boolean' && (by === 0 || by === 1) && Number.isFinite(n) && n > fast.n && n < here + 6e4) { if (on !== fast.on) given = performance.now(); choose({ on, by, n }); }
    if (!key) return paint();
    if (them.k === key && was.k !== key) tell(); // they have just come, and do not know yet where I am
    check();
  });
  const offPlayers = api.onPlayers?.(() => { if (key) check(); });
  const back = () => { if (!document.hidden) excused = performance.now() + 6000; if (key) tell(); };
  document.addEventListener('visibilitychange', back);

  return {
    /** A fight begins on this page. `name`: which one. */
    begin(name) {
      over();
      again = name === last;
      key = last = name; begun = performance.now(); step = -1; at = clock(); ready = 0; mine = [];
      tell();
      timer = setInterval(() => { tell(true); check(); }, SIGN_MS);
      shown = ''; paint();
    },
    /** A page that has just come asks where the other one is. After that `leap` knows. */
    async ask() { if (!again && connected() && performance.now() < excused) await pace.until(() => them.k === key, 500 / pace.test); },
    /** The teams stand there. The first blow falls at the same moment on both pages, as long as the other one is about to begin, too. */
    async gate() {
      if (again || !connected()) return; // whoever watches it once more does that alone
      ready = clock(); tell();
      await pace.until(() => !connected() || (them.k === key && (them.ready || them.i > step)), GATE_MS / pace.test);
      if (them.k !== key || !them.ready || them.i > step) return;
      const go = Math.max(ready, them.ready) + HAND_MS / pace.test;
      await pace.until(() => clock() >= go, 400);
    },
    /** Step `i` begins here. */
    step(i) { step = i; at = clock(); mine[i] = at; tell(true); adjust(); },
    /** Where to go on, if this page was closed or hidden and the other one is far away by now. Else null. `i`: what would come next here. */
    leap: (i) => (watching() && performance.now() < excused && them.i - i >= FAR ? them.i : null),
    over,
    /** On or off for both. Without a word: the other way round, or the same if my partner was a moment faster. */
    wantFast(on = performance.now() - given < SAME ? fast.on : !fast.on) { if (!!on === fast.on) return; choose({ on: !!on, by: me, n: Math.max(clock(), fast.n + 1) }); tell(); paint(); },
    wantSkip(on = !skip) { if (!key) return; skip = !!on; tell(); check(); },
    get now() { return now(); },
    /** How many ms I am behind (for the tests). */
    get lag() { return lag(); },
    stop() { clearInterval(timer); key = ''; off?.(); offPlayers?.(); document.removeEventListener('visibilitychange', back); },
  };
}
