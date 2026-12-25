// Time for the playback: waits and animations that stop with the view. A player can watch at double speed or skip the rest, on their own
// screen only, and tests run it faster (__mp exists only with ?debug=1).
/** @param {MediaQueryList} calm  prefers-reduced-motion */
export function createPace(calm) {
  const waiting = new Map(); // timer -> what goes on after it
  let dead = false, hurried = false, fast = 1;
  const speed = () => fast * (Number(globalThis.__mp?.speed) || 1);

  return {
    /** Less movement: things change in place, with the same time to read. */
    get calm() { return calm.matches; },
    get fast() { return fast; },
    set fast(n) { fast = n; },
    /** Never resolves once the view is gone, so whatever was playing just ends. */
    wait: (ms) => (hurried ? Promise.resolve() : new Promise((ok) => {
      if (dead) return;
      const t = setTimeout(() => { waiting.delete(t); ok(); }, ms / speed());
      waiting.set(t, ok);
    })),
    /** A decorative animation, or null if there should not be any. */
    run(node, frames, { duration = 300, delay = 0, ...rest } = {}) {
      return dead || hurried || calm.matches || !node?.isConnected ? null : node.animate(frames, { duration: duration / speed(), delay: delay / speed(), ...rest });
    },
    /** From here on nothing waits, until `rest`. */
    hurry() { hurried = true; for (const [t, ok] of waiting) { clearTimeout(t); ok(); } waiting.clear(); },
    get hurried() { return hurried; },
    rest() { hurried = false; },
    /** Whatever is waiting now never goes on. */
    drop() { for (const t of waiting.keys()) clearTimeout(t); waiting.clear(); hurried = false; },
    stop() { dead = true; this.drop(); },
  };
}
