// Somebody always moves a little, but only one monster at a time, for a moment, and then all of them rest. While everything on the screen holds still, a phone has nothing
// to draw and stays cool. A drawing whose parts move is drawn anew for every frame, in Safari by the page itself, and all of them did that for the whole battle.
const MOVES = 2700, REST = [2200, 4600]; // ms: the movements of style.css with their delays, and the pause after them

/** @param {HTMLElement} root  the game: its data say what is going on and whose turn it is
 *  @param {MediaQueryList} calm  prefers-reduced-motion */
export function createStir(root, calm) {
  let timer = 0, last = null;
  const any = (list) => list[Math.floor(Math.random() * list.length)];
  /** In a battle those whose turn it is, for the others stand in the dark; else whoever can be seen. */
  const awake = () => [...root.querySelectorAll(root.dataset.phase === 'battle' ? `.mm-side.is-${root.dataset.turn} .mm-art` : '.mm-art:not(.is-shadow)')]
    .filter((n) => !n.closest('.is-down, .mm-bloom') && n.getClientRects().length);

  function next() {
    last?.classList.remove('is-stirring');
    const all = calm.matches || document.hidden ? [] : awake(), others = all.length > 1 ? all.filter((n) => n !== last) : all, keen = others.filter((n) => n.closest('.is-ready')); // one that can evolve is impatient
    last = any(keen.length ? keen : others) ?? null;
    last?.classList.add('is-stirring');
    timer = setTimeout(() => { last?.classList.remove('is-stirring'); timer = setTimeout(next, REST[0] + Math.random() * (REST[1] - REST[0])); }, last ? MOVES : 0);
  }
  timer = setTimeout(next, REST[0]);
  return { stop() { clearTimeout(timer); } };
}
