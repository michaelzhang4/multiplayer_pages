// My side of the race, without the screen: the trio I have clicked, until it is decided, and what this page says by itself. That is: it shows the game;
// whatever was clicked here before is on its way; the time is up for a page that says nothing; somebody has lost the connection. The tests play with exactly this.
import { LATE_MS, isTrio } from './logic.js';

const SLACK_MS = 5;       // a timer of the browser may be this early
const AGAIN_MS = 1000;    // nobody has reacted: perhaps no page ran the game just then
const APART_MS = 300;     // so much two clocks may differ shortly after another page has taken over
const GONE_MS = 1000;     // not for a hiccup: whoever takes over the room does not know at once who is there

/** `watch` is a clock that never jumps, the clock of the room is set again now and then. */
export function createRace(api, { watch = () => performance.now(), later = setTimeout, cancel = clearTimeout } = {}) {
  let held = null, told = false;             // my trio: { cards, at, since }, clicked at `at` on the clock of the room and `since` on my watch
  let reported = false, answered = null, due = null, timer, playing = false, waiting = 0;
  const gone = new Map();                   // seat -> the timer that will say so
  const stop = () => { cancel(timer); due = null; gone.forEach(cancel); gone.clear(); };
  const knock = () => { if (!waiting) api.dispatch({ type: 'settle' }); timer = later(knock, AGAIN_MS); }; // while my last message is not confirmed, one more does not help

  /** Who has a connection? */
  function look() {
    if (playing && api.players.length > 2) api.players.forEach((p, who) => {
      if (p?.connected !== false) { cancel(gone.get(who)); gone.delete(who); } else if (!gone.has(who)) gone.set(who, later(() => api.dispatch({ type: 'lost', who }), GONE_MS));
    });
  }

  return {
    look,
    get held() { return held; },
    /** I clicked the third card. */
    claim(cards, at) {
      held = isTrio(cards) ? { cards, at, since: watch() } : null;
      told = false;
      api.dispatch({ type: 'claim', cards, at });
      if (!told) held = null; // this page runs the game and did not count it. Then nobody calls update()
    },
    /** With every new state. @returns what has become of my trio: 'mine', 'beaten', 'refused', or null if it is still open or there is none */
    update({ phase, ready, asked, open, until, table, last }, { initial, pending }) {
      told = true;
      waiting = pending;
      playing = phase === 'play';
      if (initial) { reported = false; answered = null; stop(); } // whoever runs the game now may not know what I told it last
      if (!reported && (phase === 'ready' ? !ready : phase === 'play' && (initial || !ready))) { reported = true; api.dispatch({ type: 'ready' }); }
      if (asked !== null && asked !== answered) {
        answered = asked;
        // My trio came in so late that its time was not believed. The time is right if I have really been waiting for that long.
        const sure = Boolean(held && open?.doubt && open.doubt - held.at <= watch() - held.since + APART_MS);
        api.dispatch(sure ? { type: 'seen', id: asked, sure } : { type: 'seen', id: asked });
      }
      if (until !== due) {
        cancel(timer);
        due = until;
        if (due !== null) timer = later(knock, Math.min(Math.max(0, due - api.now()), LATE_MS) + SLACK_MS); // no honest state asks for a longer wait
      }
      look();
      if (initial && !held && open?.cards.length) held = { cards: open.cards, at: api.now(), since: watch() }; // I clicked it before this page was loaded again
      const fate = !held ? null : last.type === 'take' && last.seat === api.seat && last.cards.every((c) => held.cards.includes(c)) ? 'mine'
        : held.cards.some((c) => !table.includes(c)) ? 'beaten' : !pending && !open ? 'refused' : null;
      if (fate) held = null;
      return fate;
    },
    stop,
  };
}
