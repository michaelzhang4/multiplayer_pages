// From the steps of a fight to what is shown one after the other, and how long that takes. Pure, so the tests and the bots can ask too.

/** How long each kind of step stays on the screen before the next one comes, in ms at normal speed. */
export const HOLD = {
  round: 420, chain: 120, attack: 200, hurt: 320, wakes: 340, act: 260, hit: 280, shield: 280, heal: 280, foe: 400, fshield: 300, fheal: 300,
  rage: 320, rouse: 280, hush: 320, mute: 380, steal: 340, slam: 160, saved: 560, stop: 760, over: 1000,
};
const LONGEST = 15000, ALONE = 20000; // for three rounds; for a fight that is over before half-time
const QUICK = 0.4; // a chain that has just been shown may take this part of its time

/**
 * Leaves out chains in which nobody moves, and puts together those who wake up at the same moment.
 * @param {object[]} steps  see fight.js
 */
export function beatsOf(steps) {
  const out = [];
  for (let p = 0; p < steps.length; p++) {
    const e = steps[p], before = out.at(-1);
    if (e.t === 'chain' && steps[p + 1]?.t === 'stop') { p++; continue; }
    if (e.t !== 'wake') out.push(e); else if (before?.t === 'wakes') before.list.push(e); else out.push({ t: 'wakes', list: [e] });
  }
  return out;
}

/** How long a beat stays. The end of a chain in which nobody has moved needs no time, and the hits of one move come quickly. */
export const holdOf = (beat, next) => (beat.t === 'stop' && !beat.k ? 60 : (beat.t === 'hit' || beat.t === 'hurt') && next?.t === beat.t ? 170 : HOLD[beat.t] ?? 0);

/** For every beat, whether it belongs to a chain that has already run in just the same way. */
function repeats(beats) {
  const seen = new Set(), out = [];
  for (let a = 0; a < beats.length;) {
    let z = a + 1;
    while (z < beats.length && !['chain', 'round', 'over'].includes(beats[z].t)) z++;
    const key = beats[a].t === 'chain' ? [beats[a].by, ...beats.slice(a, z).flatMap((e) => (e.t === 'act' ? [e.i] : e.t === 'foe' ? [`foe${e.a}`] : []))].join() : null;
    for (; a < z; a++) out.push(key !== null && seen.has(key));
    if (key !== null) seen.add(key);
  }
  return out;
}

/** How fast every beat goes: 1 is normal, less is faster. When three rounds are long, chains that were already shown hurry first, then all of it. */
export function temposOf(beats) {
  const again = repeats(beats), sum = (which) => beats.reduce((n, b, i) => n + (again[i] === which ? holdOf(b, beats[i + 1]) : 0), 0), first = sum(false), rest = sum(true);
  const most = beats[0]?.n === 1 && beats.at(-1)?.t === 'over' ? ALONE : LONGEST;
  const quick = rest ? Math.min(1, Math.max(QUICK, (most - first) / rest)) : 1, all = Math.min(1, most / Math.max(1, first + rest * quick));
  return again.map((x) => all * (x ? quick : 1));
}
/** How long all of it takes, in ms at normal speed. */
export const lengthOf = (beats) => { const tempo = temposOf(beats); return beats.reduce((n, b, i) => n + holdOf(b, beats[i + 1]) * tempo[i], 0); };
