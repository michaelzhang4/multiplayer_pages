// Little shapes and sums for everything that is drawn on the canvas, see fx.js, moves.js and powers.js.

export const TAU = Math.PI * 2;
export const lerp = (a, b, k) => a + (b - a) * k;
export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const out = (k) => 1 - (1 - clamp(k)) ** 3;
export const inn = (k) => clamp(k) ** 2.4;
export const any = (a, b) => a + Math.random() * (b - a);
export const one = (list) => list[Math.floor(Math.random() * list.length)];

/** Little shapes of about radius 1, as the text of a path, and for the canvas. */
export const PATHS = {
  flame: 'M.05-1.25C.3-.6.9-.25.85.4C.8 1.1-.75 1.1-.85.4C-.9-.1-.45-.3-.4-.7C-.2-.55-.1-.45-.05-.3C.1-.6.15-.9.05-1.25Z',
  drop: 'M0-1.15C.5-.4.8 0 .8.4C.8.9.4 1.1 0 1.1S-.8.9-.8.4C-.8 0-.5-.4 0-1.15Z',
  leaf: 'M0-1.25C.95-.5.9.55 0 1.2C-.9.55-.95-.5 0-1.25Z',
  star: 'M0-1.25C.16-.3.3-.16 1.25 0C.3.16.16.3 0 1.25C-.16.3-.3.16-1.25 0C-.3-.16-.16-.3 0-1.25Z',
  bolt: 'M.25-1.25L-.75.15H-.05L-.35 1.25L.8-.3H.12L.55-1.25Z',
  shard: 'M0-1.35L.42-.2L0 1.35L-.42-.2Z',
  rock: 'M-.95.1L-.5-.8L.4-.95L.98-.1L.6.8L-.4.92Z',
  dot: 'M0-1A1 1 0 1 1 0 1A1 1 0 1 1 0-1Z',
  petal: 'M0-1.1C.85-.9.8.6 0 1.1C-.8.6-.85-.9 0-1.1Z',
  note: 'M.1-1.1L.9-.8V-.35L.38-.55V.6A.5.42 0 1 1 .1.22Z',
  brick: 'M-1.1-.6H1.1V.6H-1.1Z',
  thorn: 'M0-1.4C.34-.75.5-.1.42.55C.38 1 .2 1.15 0 1.15S-.38 1-.42.55C-.5-.1-.34-.75 0-1.4Z',
  hand: 'M0-1.45L.36-.72L.13-.62V.8L.3 1.1H-.3L-.13.8V-.62L-.36-.72Z',
  sword: 'M0-1.5L.26-1.12V.32H.62V.6H.2V1.22H-.2V.6H-.62V.32H-.26V-1.12Z',
  heart: 'M0 1.05C-1.25.2-1.15-.95-.5-.95C-.2-.95-.06-.72 0-.5C.06-.72.2-.95.5-.95C1.15-.95 1.25.2 0 1.05Z',
  chevron: 'M0-.75L1.1.25V.95L0-.05L-1.1.95V.25Z',
  anchor: 'M0-1.15A.24.24 0 1 1 0-.67A.24.24 0 1 1 0-1.15M-.13-.7H.13V-.46H.5V-.24H.13V.62C.5.55.72.32.8.02L.62.1L.9-.34L1.12.14L.98.08C.88.66.5 1.02 0 1.12C-.5 1.02-.88.66-.98.08L-1.12.14L-.9-.34L-.62.1L-.8.02C-.72.32-.5.55-.13.62V-.24H-.5V-.46H-.13Z',
};
const paths = (all) => Object.fromEntries(Object.entries(all).map(([k, d]) => [k, typeof Path2D === 'function' ? new Path2D(d) : null]));
export const SHAPES = paths(PATHS);
/** A wave that breaks to the right, 1 high, with its foot at (0, 0). */
export const SURF = paths({
  wave: 'M-1.7.06C-1.05-.04-.85-.3-.62-.58C-.35-.9.05-1.04.42-.98C.82-.92 1.02-.66.92-.44C.78-.62.52-.62.42-.44C.3-.22.52-.02 1 .06Z',
  under: 'M-1.7.06C-1-.02-.7-.2-.42-.42C-.2-.6.1-.7.42-.62C.3-.42.26-.1 1 .06Z',
  foam: 'M-.62-.58C-.35-.9.05-1.04.42-.98C.82-.92 1.02-.66.92-.44C.84-.66.66-.76.42-.78C.1-.8-.25-.74-.62-.58Z',
});
export const OF_GEM = { F: 'flame', W: 'drop', L: 'leaf', E: 'bolt', C: 'star', B: 'dot', '*': 'star' };
