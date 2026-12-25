// Keyframes by hand: what the browser does in an animation, for the pictures on a canvas (fx.js), and for whoever is stopped in the middle of a movement
// (play.js). A frame is a set of numbers with `at` (when, 0 to 1) and `e` (how it goes on from there), both of which may be left out.
const NAMED = { ease: [0.25, 0.1, 0.25, 1], 'ease-in': [0.42, 0, 1, 1], 'ease-out': [0, 0, 0.58, 1], 'ease-in-out': [0.42, 0, 0.58, 1] }, made = new Map();
/** The curve with this name, or `cubic-bezier(…)`, as a function from 0…1 to about 0…1. */
export function curve(name = 'linear') {
  if (made.has(name)) return made.get(name);
  const p = NAMED[name] ?? /^cubic-bezier\(([^)]*)\)$/.exec(name)?.[1].split(',').map(Number);
  let fn = (t) => t;
  if (p) {
    const [x1, y1, x2, y2] = p, n = 48, of = (a, b, u) => 3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3, table = [0];
    let k = 0, x0 = 0, last = 0;
    for (let i = 1; i <= 480; i++) { const u = i / 480, x = of(x1, x2, u), y = of(y1, y2, u); while (k < n && (k + 1) / n <= x + 1e-9) { const goal = (k + 1) / n; table[++k] = last + ((y - last) * (goal - x0)) / Math.max(1e-9, x - x0); } x0 = x; last = y; }
    table[n] = 1;
    fn = (t) => { const v = Math.min(1, Math.max(0, t)) * n, i = Math.min(n - 1, Math.floor(v)); return table[i] + (table[i + 1] - table[i]) * (v - i); };
  }
  made.set(name, fn);
  return fn;
}
/** Every frame gets its time: those that say nothing lie evenly between the others. `start`: the numbers that a frame has if it does not name them. */
export function timed(frames, start) {
  const list = frames.map(({ at, e, ...k }, i) => ({ at: at ?? (i === 0 ? 0 : i === frames.length - 1 ? 1 : null), e: curve(e), k: { ...start, ...k } }));
  for (let i = 1; i < list.length; i++) if (list[i].at === null) { let j = i; while (list[j].at === null) j++; const from = list[i - 1].at, step = (list[j].at - from) / (j - i + 1); for (let q = i; q < j; q++) list[q].at = from + step * (q - i + 1); }
  return list;
}
/** How it stands at the time `p`, 0 to 1. */
export function between(list, p, into = {}) {
  let i = list.length - 2;
  while (i > 0 && p < list[i].at) i--;
  const a = list[Math.max(0, i)], b = list[i + 1] ?? a, t = b.at > a.at ? a.e(Math.min(1, Math.max(0, (p - a.at) / (b.at - a.at)))) : 1;
  for (const key in b.k) into[key] = a.k[key] + (b.k[key] - a.k[key]) * t;
  return into;
}
