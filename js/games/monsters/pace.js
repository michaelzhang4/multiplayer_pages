// Time for the playback: waits and animations that stop with the view and run faster in tests.
/** @param {MediaQueryList} calm  prefers-reduced-motion */
export function createPace(calm) {
  const timers = new Set();
  let dead = false;
  const speed = () => Number(globalThis.__mp?.speed) || 1; // __mp exists only with ?debug=1
  const wait = (ms) => new Promise((ok) => {
    if (dead) return;
    const t = setTimeout(() => { timers.delete(t); if (!dead) ok(); }, ms / speed());
    timers.add(t);
  });

  return {
    /** The player asked for less movement: things change in place, with time to read. */
    get calm() { return calm.matches; },
    get speed() { return speed(); },
    /** Never resolves once the view is gone, so whatever was playing just ends. */
    wait,
    /** Waits for one thing after the other, each counted from the first: on a slow phone the last one is not late by all the delays before it. */
    row() { let due = performance.now(); return (ms) => { due += ms / speed(); return wait(Math.max(0, due - performance.now()) * speed()); }; },
    /** A decorative animation, or null when the player does not want any. */
    run(node, frames, { duration = 300, delay = 0, ...rest } = {}) {
      return dead || calm.matches || !node?.isConnected ? null : node.animate(frames, { duration: duration / speed(), delay: delay / speed(), ...rest });
    },
    /** Whatever is waiting now never goes on: what is playing ends where it is. */
    drop() { timers.forEach(clearTimeout); timers.clear(); },
    stop() { dead = true; this.drop(); },
  };
}
