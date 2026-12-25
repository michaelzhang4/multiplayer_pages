// One fight, line against line. Pure and without chance: the same two lines always fight the same way.
//
// The two front animals hit each other at the same time (a clash). Then whoever has a reason to reacts, one after the other: our side
// first, from the front to the back, and what a reaction sets off waits behind those that are already due. Then comes the next clash.
// When our first animal has fallen, a chick does not count, the fight stops once. It may go on with halves that changed places, and every
// animal that got another half reacts at once.
import { BODIES, HEADS } from './halves.js';

export const LIMIT = 3;        // so often an animal reacts in one fight. The count belongs to the head
export const MAX_CLASHES = 60; // every blow takes at least one, so no fight gets there

/** An animal in the line. `n` counts its reactions, `guard` the blows it still blocks. `fresh`: it has just got another half. */
export const animal = (head, body, { hl = 1, bl = 1, hp = HEADS[head].hp[hl - 1], atk = BODIES[body].atk[bl - 1] } = {}) => ({ u: 0, s: 0, head, hl, body, bl, hp, atk, n: 0, guard: 0, when: '' });
export const isChick = (x) => x.head === 'chick';

/** Gives every animal its number: 1 to 5 for ours, 11 to 15 for theirs, chicks from 20 on. */
export function newFight(ours, theirs) {
  ours.forEach((x, i) => { x.u = 1 + i; x.s = 0; });
  theirs.forEach((x, i) => { x.u = 11 + i; x.s = 1; });
  return { lines: [ours, theirs], clash: 0, begun: false, stopped: false, fallen: false, next: 20, front: [null, null] };
}

/**
 * What happens (first column) and who reacts to it: the animal itself, the one behind it, its friends, its enemies, or anybody.
 * The bots play millions of fights, so this is a table and not a search.
 */
const SELF = { hurt: 'hurt', fall: 'falls', up: 'stronger', front: 'front' };
const HEIR = { hurt: 'aheadHurt', react: 'aheadReacts' };
const FRIENDS = { fall: 'friendFalls' };
const ENEMIES = { fall: 'enemyFalls', react: 'enemyReacts' };
const ANYBODY = { start: 'start', go: 'afterStop', second: 'secondClash' };

/**
 * Lets them fight until the stop or the end. Changes `f`. Returns 'stop', 'won' or 'lost'. If nobody is left on either side, the pack is beaten.
 * Everything that happens is put into `log`, see STEPS in vet.js.
 */
export function run(f, log = null) {
  const { lines } = f, due = []; // triples: who is about to react, why, and because of whom
  for (const line of lines) for (const x of line) x.when = HEADS[x.head]?.when ?? ''; // heads may have changed places since
  let next = 0;

  const gone = new Map(); // the fallen, and who stood ahead of each and behind it
  /** The animal behind it, and the one ahead of it, also right after it fell. */
  const heir = (x) => { const line = lines[x.s], i = line.indexOf(x); return (i < 0 ? gone.get(x)?.behind : line[i + 1]) ?? null; };
  const ahead = (x) => { const line = lines[x.s], i = line.indexOf(x); return (i < 0 ? gone.get(x)?.ahead : line[i - 1]) ?? null; };

  /** Whoever of side s reacts to this gets in line, from the front to the back. */
  function ask(s, t, x) {
    const line = lines[s];
    const all = (when) => { for (let i = 0; i < line.length; i++) { const y = line[i]; if (y !== x && y.when === when && y.hp > 0) due.push(y, t, x); } };
    if (!x) return all(ANYBODY[t]);
    if (x.s !== s) return t === 'fall' || t === 'react' ? all(ENEMIES[t]) : undefined;
    if (x.when !== '' && x.when === SELF[t]) due.push(x, t, x);
    if (t === 'hurt' || t === 'react') { const y = heir(x); if (y && y.when === HEIR[t] && y.hp > 0) due.push(y, t, x); }
    if (t === 'fall') all(FRIENDS.fall);
  }
  const tell = (t, x = null) => { ask(0, t, x); ask(1, t, x); };

  /** It leaves the line. Its neighbours are remembered: the one behind it saw it fall, and it may still react itself. */
  function leave(x) {
    const line = lines[x.s], i = line.indexOf(x);
    gone.set(x, { ahead: line[i - 1], behind: line[i + 1] });
    line.splice(i, 1);
    if (x.s === 0 && !isChick(x)) f.fallen = true;
  }

  /** Damage. Returns what others may react to, or null if it was blocked. */
  function harm(x, n, by) {
    const block = x.guard > 0;
    if (block) x.guard--; else x.hp = Math.max(0, x.hp - n);
    if (log) log.push({ t: 'hit', u: x.u, by, n: block ? 0 : n, block, hp: x.hp });
    if (block) return null;
    if (x.hp > 0) return 'hurt';
    if (log) log.push({ t: 'fall', u: x.u });
    return 'fall';
  }
  function strike(x, n, by) {
    if (!x) return;
    const t = harm(x, n, by.u);
    if (t) tell(t, x);
    if (t === 'fall') leave(x);
  }

  /** What a body does. `lv` is the level of the body that does it, also when a lyrebird does it after another one. */
  function act(x, body, lv) {
    const own = lines[x.s], foe = lines[1 - x.s], { what } = BODIES[body], n = BODIES[body].n[lv - 1];
    switch (what) {
      case 'chick': {
        const c = { u: f.next++, s: x.s, head: 'chick', hl: 1, body: 'chick', bl: 1, hp: n, atk: n, n: 0, guard: 0, when: '' };
        own.unshift(c);
        if (log) log.push({ t: 'chick', u: c.u, s: x.s, n });
        return;
      }
      case 'last': return strike(foe[foe.length - 1], n, x);
      case 'front': return strike(foe[0], n, x);
      case 'sting': {
        let y = foe[0];
        for (const z of foe) if (z.hp > y.hp) y = z;
        return y && strike(y, Math.ceil(y.hp / 2), x);
      }
      case 'behind': for (let k = 0, y = heir(x); k < n && y; k++, y = heir(y)) due.push(y, 'nudge', x); return;
      case 'roar': case 'feed': {
        const key = what === 'roar' ? 'atk' : 'hp', friends = own.filter((y) => y !== x);
        if (!friends.length) return;
        for (const y of friends) y[key] += n;
        if (log) log.push({ t: key, us: friends.map((y) => y.u), n });
        for (const y of friends) tell('up', y);
        return;
      }
      case 'grow':
        if (x.hp <= 0) return;
        x.hp += n;
        if (log) log.push({ t: 'hp', us: [x.u], n });
        return tell('up', x);
      case 'stink': {
        const y = foe[0], m = y ? Math.min(n, y.atk - 1) : 0;
        if (m) { y.atk -= m; if (log) log.push({ t: 'atk', us: [y.u], n: -m }); }
        return;
      }
      case 'guard': {
        const y = own[0];
        if (y) { y.guard += n; if (log) log.push({ t: 'guard', u: y.u, n }); }
        return;
      }
      case 'drag': {
        const y = foe.pop();
        if (!y) return;
        foe.unshift(y);
        if (log) log.push({ t: 'drag', u: y.u });
        return strike(y, n, x);
      }
      case 'copy': {
        let y = ahead(x);
        while (y?.body === body) y = ahead(y); // two lyrebirds in a row: both do what the one ahead of them does
        if (y && Object.hasOwn(BODIES, y.body)) act(x, y.body, lv);
        return;
      }
      default:
    }
  }

  /** Everybody who is due reacts, then whoever that wakes, until nobody is left. */
  function settle() {
    for (;;) {
      while (next < due.length) {
        const x = due[next], why = due[next + 1], by = due[next + 2];
        next += 3;
        if (x.n >= LIMIT || !x.when || (x.hp <= 0 && why !== 'fall')) continue;
        x.n++;
        if (log) log.push({ t: 'react', u: x.u, n: x.n, why, by: by?.u ?? 0 });
        act(x, x.body, x.bl);
        tell('react', x);
      }
      for (let s = 0; s < 2; s++) { // who stands in front now: another animal, or the same one with another head
        const x = lines[s][0], now = x ? x.u + x.head : null;
        if (now !== f.front[s]) { f.front[s] = now; if (x) tell('front', x); }
      }
      if (next >= due.length) return;
    }
  }

  const over = () => (!lines[1].length ? 'won' : !lines[0].length || f.clash >= MAX_CLASHES ? 'lost' : null);

  if (f.begun) for (const x of lines[0]) if (x.fresh) { x.fresh = false; due.push(x, 'fresh', null); }
  tell(f.begun ? 'go' : 'start');
  f.begun = true;
  settle();
  for (;;) {
    const end = over();
    if (end) return end;
    if (f.fallen && !f.stopped) { f.stopped = true; return 'stop'; }
    const a = lines[0][0], b = lines[1][0], hitA = b.atk, hitB = a.atk;
    f.clash++;
    if (log) log.push({ t: 'clash', n: f.clash, a: a.u, b: b.u });
    const ta = harm(a, hitA, b.u), tb = harm(b, hitB, a.u);
    for (let s = 0; s < 2; s++) { if (ta) ask(s, ta, a); if (tb) ask(s, tb, b); } // both at the same moment
    if (ta === 'fall') leave(a);
    if (tb === 'fall') leave(b);
    settle();
    if (f.clash % 2 === 0) { tell('second'); settle(); }
  }
}
