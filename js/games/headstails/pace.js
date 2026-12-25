// Time for the playback: waits and animations that end with the view, follow my own speed, and run faster in tests.
const NO_FRAME = 500; // ms without a picture after which it goes on all the same
const MAKE_UP = 0.4;  // timers are late on a busy computer, and that adds up; the next steps may be so much shorter to make up for it

/** @param {MediaQueryList} calm  prefers-reduced-motion */
export function createPace(calm) {
  const waiting = new Set(); // for every wait, what ends it
  let dead = false, rate = 1, tempo = 1, late = 0; // how far the steps are behind their time, in ms
  const hurry = () => Number(globalThis.__mp?.speed) || 1, speed = () => (hurry() * rate) / tempo; // __mp exists only with ?debug=1

  return {
    get calm() { return calm.matches; },
    /** Normal or double speed, for this screen only. */
    get rate() { return rate; },
    set rate(v) { rate = v; },
    /** How long everything takes, 1 being normal: a long fight goes a little faster. */
    set tempo(v) { tempo = v; },
    /**
     * Never resolves once it has been dropped, so whatever was playing just ends.
     * @param {boolean} [seen]  a step of a fight: not before the browser has drawn what is there now. A busy computer may draw nothing for
     *                          a while, and then several steps would come at once. Only the time counts on a hidden page, which draws
     *                          nothing at all, and in a test that runs too fast to be watched.
     */
    wait: (ms, seen = false) => new Promise((ok) => {
      if (dead) return;
      const full = ms / speed(), time = seen ? full - Math.min(late, full * MAKE_UP) : full, from = performance.now();
      let over = false, drawn = !seen || document.hidden || hurry() > 4, frame = 0, limit = 0;
      const end = () => { clearTimeout(timer); clearTimeout(limit); cancelAnimationFrame(frame); waiting.delete(end); };
      const look = () => {
        if (!over || !drawn) return;
        end();
        if (seen) late = Math.min(NO_FRAME, Math.max(0, late + performance.now() - from - full));
        ok();
      };
      const timer = setTimeout(() => { over = true; look(); }, time);
      if (!drawn) {
        frame = requestAnimationFrame(() => { drawn = true; look(); });
        limit = setTimeout(() => { over = drawn = true; look(); }, time + NO_FRAME);
      }
      waiting.add(end);
    }),
    /** A decorative animation, or null when the player does not want any. */
    run(node, frames, { duration = 300, delay = 0, ...rest } = {}) {
      return dead || calm.matches || !node?.isConnected ? null : node.animate(frames, { duration: duration / speed(), delay: delay / speed(), ...rest });
    },
    /** What is waiting now never goes on. */
    drop() { for (const end of waiting) end(); tempo = 1; late = 0; },
    stop() { dead = true; this.drop(); },
  };
}
