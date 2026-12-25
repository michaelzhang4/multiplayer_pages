// Time for the playback: waits and animations that stop with the view, run at double speed on request, and faster still in tests.

/** @param {MediaQueryList} calm  prefers-reduced-motion */
export function createPace(calm) {
  const waiting = new Set(), moving = new Set(); // { ms left, since, timer, ok, story } and running animations
  let era = 0, dead = false, rate = 1, fight = false, hurry = 1, due = 0, lean = 1; // due: when the story of a fight would be here if nothing had ever come late. lean: a little faster or slower, to stay level with the other page
  const test = () => Number(globalThis.__mp?.speed) || 1; // __mp exists only with ?debug=1
  const told = () => (fight ? rate : 1) * hurry * test(), speed = () => told() * (fight ? lean : 1), behind = () => (fight ? Math.min(4000, Math.max(0, performance.now() - due)) : 0);

  function start(w) {
    w.since = performance.now();
    w.timer = setTimeout(() => { waiting.delete(w); if (!dead) w.ok(); }, w.left / speed());
  }
  function begin(ms, ok, story = false) { const w = { left: ms, ok, story }; waiting.add(w); start(w); }

  /** Whatever is running goes on at the new speed at once. */
  function change(how) {
    const was = speed(), had = told();
    for (const w of waiting) { clearTimeout(w.timer); w.left = Math.max(0, w.left - (performance.now() - w.since) * was); }
    how();
    for (const w of waiting) { if (w.story) due += w.left / told() - w.left / had; start(w); }
    for (const a of moving) a.playbackRate = speed();
  }

  return {
    /** The player asked for less movement: things change in place, with the same time to read. */
    get calm() { return calm.matches; },
    /** How much faster everything goes in a test. */
    get test() { return test(); },
    /** What everybody has seen before goes by faster: for whatever starts from now on. */
    set hurry(value) { hurry = value; },
    /** How fast fights are for both: 1 or 2, see both.js. */
    get rate() { return rate; },
    set rate(value) { if (value !== rate) change(() => { rate = value; }); },
    /** 1.25: this page is behind the other one, 0.87: it is far ahead, see both.js. */
    get lean() { return lean; },
    set lean(value) { if (Math.abs(value - lean) > 0.02 || (value === 1 && lean !== 1)) change(() => { lean = value; }); },
    /** How many ms this phone is behind its own story. */
    get late() { return behind(); },
    /** Is a fight playing? `rate` is for nothing else, and from here on the story has a clock, see `wait`. */
    set fight(on) { if (on !== fight) change(() => { fight = on; }); if (on) due = performance.now(); },
    /**
     * For what happens one after the other. In a fight a slow phone makes up for whatever came late, no matter why: each wait is up to a fifth shorter until
     * the story is where it should be. So two pages stay together. It never resolves once the view is gone or everything was dropped: what was playing just ends.
     */
    wait: (ms) => new Promise((ok) => {
      if (dead) return;
      const late = behind(), real = ms / speed();
      if (fight) due = performance.now() - late + ms / (told() * Math.min(1, lean));
      begin(ms - (lean === 1 ? Math.min(late, real * 0.2) : 0) * speed(), ok, fight);
    }),
    /** The same for what goes along beside the story: exactly so long. */
    later: (ms) => new Promise((ok) => { if (!dead) begin(ms, ok); }),
    /** Until `test` says so, `ms` on the wall clock at the latest. Ends like `wait` when everything is dropped, and whoever waited here is not late. */
    until: (test, ms) => new Promise((ok) => {
      const mine = era, last = performance.now() + ms;
      (function look() { if (dead || mine !== era) return; if (!test() && performance.now() < last) return void setTimeout(look, 12); if (fight) due = performance.now(); ok(); })();
    }),
    /** The browser may draw a frame now. A page that nobody sees draws none, so it goes on by itself after a moment. Ends like `wait` when everything is dropped. */
    frame: () => new Promise((ok) => {
      const mine = era, go = () => { clearTimeout(late); if (!dead && mine === era) ok(); }, late = setTimeout(go, 150);
      requestAnimationFrame(() => setTimeout(go));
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
    /** Something that moves by itself and wants to be treated like an animation: it has playbackRate, playState, pause, play and cancel. Returns the speed, or null when all is over. */
    follow(x) { if (dead) return null; moving.add(x); return speed(); },
    /** Everything that moves stands still for a moment: something heavy has arrived. */
    async hold(ms) {
      const held = [...moving].filter((a) => a.playState !== 'finished');
      for (const a of held) a.pause();
      await this.wait(ms);
      for (const a of held) if (a.playState === 'paused') a.play();
    },
    /** Whatever is waiting now never goes on: what is playing ends where it is. */
    drop() { era += 1; hurry = 1; for (const w of waiting) clearTimeout(w.timer); waiting.clear(); for (const a of [...moving]) a.cancel(); moving.clear(); },
    stop() { dead = true; this.drop(); },
  };
}
