// The playback of a fight: one beat after the other, on the table where the lines were planned. Whoever reacts lights up. A dotted line comes
// from what woke it, its first line of text lights up, then the second one, and an arrow goes to whoever it hits.
import { wokenBy } from './about.js';
import { START_MS, beatsOf } from './beats.js';
import { BODIES } from './halves.js';

/** The sound of what a body does. */
const SOUND = { chick: 'bloom', last: 'slash', front: 'hit', behind: 'swap', roar: 'charge', stink: 'leaves', guard: 'guard', drag: 'whoosh', grow: 'mend', sting: 'zap', copy: 'swap', feed: 'mend' };
const minus = (n) => (n < 0 ? `−${-n}` : `+${n}`);

/** @param {{ table: object, pace: object, api: object, onClash: (n: number) => void, onReact: (beast: object, woken: string | null) => void }} o */
export function createPlayer({ table, pace, api, onClash, onReact }) {
  let turn = 0; // counts the playbacks: one that was cancelled does nothing more
  const sound = (name) => { if (!pace.hurried) api.sound(name); };
  const change = (b, fields) => b.set({ ...b.x, ...fields });

  /** Ghosts: animals that have fallen, but will react to that in a moment. They keep their place until then. */
  const ghosts = new Set();
  const falls = (u) => {
    const b = table.beast(u);
    if (!b) return;
    if (ghosts.has(u)) { b.node.classList.add('is-ghost'); return; }
    pace.run(b.fig, [{ transform: 'none', opacity: 1 }, { transform: `translateY(6%) rotate(${b.side ? 74 : -74}deg) scale(.9)`, opacity: 0.9, offset: 0.55 }, { transform: `translateY(22%) rotate(${b.side ? 86 : -86}deg) scale(.82)`, opacity: 0 }], { duration: 420, easing: 'ease-in', fill: 'forwards' });
    b.leaving = true;
  };
  /** Those who are gone leave, and the others move up. */
  function close(ms) {
    let some = false;
    for (const [u, b] of table.beasts) if (b.leaving) { table.drop(u); some = true; }
    if (some) table.layout(ms);
  }

  /** What a step changes. `by`: the animal that does it, if it is a reaction. */
  function apply(e, by) {
    const b = table.beast(e.u);
    switch (e.t) {
      case 'hit':
        if (!b) return;
        if (by) table.wire(by, b, 'does');
        if (e.block) { change(b, { guard: Math.max(0, b.x.guard - 1) }); table.pop(b, 'blocked', 'guard'); sound('guard'); return; }
        change(b, { hp: e.hp });
        table.pop(b, minus(-e.n), 'hp');
        pace.run(b.fig, [{ translate: '0 0' }, { translate: '-5% 0' }, { translate: '4% 0' }, { translate: '0 0' }], { duration: 220 });
        return;
      case 'fall': falls(e.u); return;
      case 'chick': {
        const c = table.add(e.s, { u: e.u, s: e.s, head: 'chick', hl: 1, body: 'chick', bl: 1, hp: e.n, atk: e.n, n: 0, guard: 0 }, 0);
        table.layout(240);
        if (by) table.wire(by, c, 'does');
        pace.run(c.fig, [{ transform: 'translateY(30%) scale(.2)' }, { transform: 'translateY(-14%) scale(1.12)', offset: 0.6 }, { transform: 'none' }], { duration: 320, easing: 'ease-out' });
        return;
      }
      case 'atk': case 'hp':
        for (const u of e.us) {
          const friend = table.beast(u);
          if (!friend) continue;
          if (by) table.wire(by, friend, 'does');
          change(friend, { [e.t]: Math.max(e.t === 'atk' ? 1 : 0, friend.x[e.t] + e.n) });
          table.pop(friend, minus(e.n), e.t);
        }
        return;
      case 'guard':
        if (!b) return;
        if (by) table.wire(by, b, 'does');
        change(b, { guard: b.x.guard + e.n });
        return;
      case 'drag': {
        if (!b) return;
        const line = table.order[b.side]; // the blow that comes with it draws the arrow
        line.splice(line.indexOf(e.u), 1);
        line.unshift(e.u);
        table.layout(300);
      }
    }
  }

  async function clash([e, ...rest], ms) {
    const a = table.beast(e.a), b = table.beast(e.b);
    onClash(e.n);
    for (const [x, way] of [[a, 1], [b, -1]]) if (x) pace.run(x.fig, [{ transform: 'none' }, { transform: `translateX(${-9 * way}%)`, offset: 0.25 }, { transform: `translateX(${15 * way}%) rotate(${4 * way}deg)`, offset: 0.48 }, { transform: 'none' }], { duration: ms * 0.7, easing: 'ease-in-out' });
    await pace.wait(ms * 0.33);
    sound(rest.some((x) => x.t === 'fall') ? 'thump' : 'hit');
    for (const x of rest) apply(x, null);
    await pace.wait(ms * 0.42);
    close(ms * 0.24);
    await pace.wait(ms * 0.25);
  }

  /** `next`: the beat after this one, which may belong to it. */
  async function react([e, ...rest], ms, next) {
    const b = table.beast(e.u), cause = table.beast(e.by);
    if (!b) { for (const x of rest) apply(x, null); return; }
    change(b, { n: e.n });
    b.woken = wokenBy(e.why, cause?.x);
    b.say();
    onReact(b, b.woken);
    b.node.classList.add('is-acting', 'is-woken');
    if (cause && cause !== b) table.wire(cause, b, 'wakes');
    pace.run(b.node, [{ scale: 1 }, { scale: 1.05 }, { scale: 1 }], { duration: Math.min(260, ms * 0.3) });
    await pace.wait(ms * 0.36);
    b.node.classList.add('is-doing');
    const { what } = BODIES[b.x.body] ?? {};
    if (rest.length || what === 'behind') sound(SOUND[what] ?? 'swap');
    for (const x of rest) apply(x, b);
    if (!rest.length && next?.steps[0].why !== 'nudge') table.pop(b, 'no effect', 'none');
    await pace.wait(ms * 0.5);
    b.node.classList.remove('is-acting', 'is-woken', 'is-doing');
    b.woken = null;
    b.say();
    table.unwire();
    if (ghosts.has(e.u) && !coming.has(e.u)) { ghosts.delete(e.u); b.leaving = true; }
    close(ms * 0.13);
    await pace.wait(ms * 0.14);
  }
  let coming = new Map(); // how many reactions of each animal are still to be shown

  /** Plays one part of a fight. Resolves to true when it is through, and to false if something else has begun meanwhile. */
  async function play(part) {
    const mine = ++turn;
    ghosts.clear();
    coming = new Map();
    for (const e of part.steps) if (e.t === 'react') coming.set(e.u, (coming.get(e.u) ?? 0) + 1);
    table.unwire();
    table.show(part.from, { ms: 260 });
    await pace.wait(START_MS);
    const beats = beatsOf(part.steps);
    for (const [i, { steps, ms }] of beats.entries()) {
      if (mine !== turn) return false;
      const [e] = steps;
      if (e.t === 'react') { const left = (coming.get(e.u) ?? 1) - 1; if (left) coming.set(e.u, left); else coming.delete(e.u); }
      for (const x of steps) if (x.t === 'fall' && coming.has(x.u)) ghosts.add(x.u);
      if (e.t === 'clash') await clash(steps, ms); else if (e.t === 'react') await react(steps, ms, beats[i + 1]); else for (const x of steps) apply(x, null);
    }
    if (mine !== turn) return false;
    table.unwire();
    globalThis.__mp?.audit?.(table.order.map((line) => line.map((u) => table.beast(u).x)), part.lines); // tests: did the playback arrive where the rules did?
    pace.rest();
    return true;
  }

  return { play, cancel() { turn++; pace.drop(); table.unwire(); } };
}
