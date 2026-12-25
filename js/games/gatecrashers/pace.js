// Time for the playback: waits and animations that stop with the view, run at double speed on request, and faster still in tests.
/** @param {MediaQueryList} calm  prefers-reduced-motion */
export function createPace(calm) {
  const waiting = new Set(), moving = new Set(); // { ms left, since, timer, ok } and running animations
  let dead = false, rate = 1, hurry = 1;
  const test = () => Number(globalThis.__mp?.speed) || 1; // __mp exists only with ?debug=1
  const speed = () => rate * hurry * test();

  function start(w) {
    w.since = performance.now();
    w.timer = setTimeout(() => { waiting.delete(w); if (!dead) w.ok(); }, w.left / speed());
  }

  return {
    /** The player asked for less movement: things change in place, with the same time to read. */
    get calm() { return calm.matches; },
    /** How much faster everything goes in a test. */
    get test() { return test(); },
    /** What everybody has seen before goes by faster: for whatever starts from now on. */
    set hurry(value) { hurry = value; },
    get rate() { return rate; },
    /** Whatever is running goes on at the new speed at once. */
    set rate(value) {
      for (const w of waiting) { clearTimeout(w.timer); w.left = Math.max(0, w.left - (performance.now() - w.since) * speed()); }
      rate = value;
      for (const w of waiting) start(w);
      for (const a of moving) a.playbackRate = speed();
    },
    /** Never resolves once the view is gone or everything was dropped, so whatever was playing just ends. */
    wait: (ms) => new Promise((ok) => {
      if (dead) return;
      const w = { left: ms, ok };
      waiting.add(w);
      start(w);
    }),
    /** A decorative animation, or null when the player does not want any. */
    run(node, frames, { duration = 300, delay = 0, ...rest } = {}) {
      if (dead || calm.matches || !node?.isConnected) return null;
      const a = node.animate(frames, { duration, delay, ...rest });
      a.playbackRate = speed();
      moving.add(a);
      a.finished.then(() => moving.delete(a), () => moving.delete(a));
      return a;
    },
    /** Whatever is waiting now never goes on: what is playing ends where it is. */
    drop() { hurry = 1; for (const w of waiting) clearTimeout(w.timer); waiting.clear(); for (const a of [...moving]) a.cancel(); moving.clear(); },
    stop() { dead = true; this.drop(); },
  };
}
