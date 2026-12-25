// A fight as beats: a clash with its blows, or one reaction with everything it does. How long each is shown, in ms at normal speed, is known to
// the rules as well, because the time at the stop begins when the playback is through.
const CLASH = 780, NEWS = 1500, AGAIN = 950, EMPTY = 700; // a reaction seen for the first time takes longer to read
const START = 900, MOST = 14_000, FASTEST = 0.55;         // one part of a fight is not shown longer than MOST, as long as it can still be followed

const BEGINS = new Set(['clash', 'react']);

/** [{ steps: [first, …], ms }]. The first step says what kind of beat it is. */
export function beatsOf(steps) {
  const beats = [], seen = new Set();
  for (const e of steps) {
    if (!BEGINS.has(e.t) && beats.length) { beats.at(-1).steps.push(e); continue; }
    beats.push({ steps: [e], ms: 0 });
  }
  for (const beat of beats) {
    const [e] = beat.steps, key = `${e.u} ${e.why}`;
    beat.ms = e.t !== 'react' ? CLASH : seen.has(key) ? (beat.steps.length > 1 ? AGAIN : EMPTY) : NEWS;
    if (e.t === 'react') seen.add(key);
  }
  const all = beats.reduce((n, b) => n + b.ms, 0), pace = Math.max(FASTEST, Math.min(1, MOST / (all || 1)));
  for (const beat of beats) beat.ms = Math.round(beat.ms * pace);
  return beats;
}

/** How long one part of a fight is played back. */
export const playTime = (steps) => START + beatsOf(steps).reduce((n, b) => n + b.ms, 0);
export const START_MS = START;
