// What the strip looks like after the first `n` steps of a round. While moves are being laid it shows all of them, which is how the round will
// end; the playback goes through them one after the other. So both are the same picture with the same numbers. No DOM in here.
import { barOf, moveOf } from './beats.js';
import { BEATS } from './roster.js';

/**
 * @param {object} r     what the round began with: { foe, round, hp, health, carry, teams, rows }
 * @param {object[]} steps   see beats.js
 * @returns {object}
 *   beat                  the last beat something happened on
 *   hp, health, fuse
 *   attacks               [{ i, from, at, n, need, beat, old, state, b }]   n: what it does now, need: health the enemy still has to lose before it is off
 *                         state: 'waiting' 'struck' 'stopped' 'lost' (off, the enemy has lost enough) 'beat' (off, hit on its beat) 'gone' (the enemy is beaten)
 *   strikes               beat -> { n, wall, health }: everything that arrives on it, as one
 *   walls                 [{ from, to, seat, m, used }]   the beats it stands on; used: the beat on which it stopped something, or 0
 *   hits                  beat -> { raw, n, how, seats, steps }
 *   grown                 beat -> how much stronger the next attack has got on it
 *   acted                 [Map, Map]   monster -> { n, times, plus }: what its move has done
 *   coming                [{ at, seat, m, n, echo }]   hits that are still to come from moves that have landed
 *   stoke                 [n, n]   what waits for the next hit of each seat
 *   won, lost
 */
export function moment({ foe, round, hp, health, carry, teams, rows }, steps, n = steps.length) {
  const attacks = [...carry.attacks.map((a) => ({ ...a, old: true })), ...barOf(foe, round).map(([at, x, need, beat]) => ({ at, n: x, need, beat, cut: 0, old: false }))]
    .map((a, i) => ({ i, from: a.at, at: a.at, n: Math.max(0, a.n - a.cut), full: a.n, cut: a.cut, need: a.need, beat: a.beat, old: a.old, counted: a.need > 0, state: 'waiting', b: 0 }));
  const walls = carry.walls.map((w) => ({ from: 1, to: w.until, seat: w.seat, m: w.m, used: 0 }));
  const s = { beat: 0, hp, health, fuse: carry.fuse, attacks, strikes: {}, walls, hits: {}, grown: {}, acted: [new Map(), new Map()], coming: [], stoke: [...carry.stoke], won: false, lost: false };
  const live = (at) => attacks.filter((a) => a.state === 'waiting' && a.at === at), less = (a, by) => { a.cut += by; a.n = Math.max(0, a.full - a.cut); };
  let open = []; // the steps that lead to the next hit
  for (const e of steps.slice(0, n)) {
    if (e.b !== s.beat) open = [];
    s.beat = e.b;
    if (e.t === 'land') { open.push(e); s.acted[e.seat].set(e.m, { n: e.n, times: e.times, plus: e.plus }); s.stoke[e.seat] = 0; }
    else if (e.t === 'later' || e.t === 'relic' || e.t === 'boost') open.push(e);
    else if (e.t === 'hit') {
      s.hits[e.b] = { raw: e.raw, n: e.n, how: e.how, seats: new Set(open.filter((x) => x.t === 'land' || x.t === 'later').map((x) => x.seat)).size, steps: [...open, e] };
      s.hp = e.hp;
      for (const a of attacks) if (a.state === 'waiting' && a.need > 0) a.need = Math.max(0, a.need - e.n);
    } else if (e.t === 'off') {
      const a = attacks.find((x) => x.state === 'waiting' && x.at === e.at && x.full === e.n && (e.why === 'beat' ? x.beat > 0 : x.counted && x.need === 0));
      if (a) { a.state = e.why; a.b = e.b; }
    } else if (e.t === 'wall') { if (!s.acted[e.seat].has(e.m)) s.acted[e.seat].set(e.m, { n: 0, times: 1, plus: [] }); walls.push({ from: e.b, to: e.until, seat: e.seat, m: e.m, used: 0 }); }
    else if (e.t === 'push' || e.t === 'cut' || e.t === 'stoke') {
      if (!s.acted[e.seat].has(e.m)) s.acted[e.seat].set(e.m, { n: 0, times: 1, plus: [] });
      if (e.t === 'stoke') s.stoke[1 - e.seat] += e.n;
      else if (e.t === 'cut') { const a = live(e.at)[0]; if (a) less(a, e.n); }
      else {
        const moved = e.from ? live(e.from) : [];
        for (const a of moved) a.at = e.to;
        if (moved.length) less(moved[0], e.less); // the Icicle
      }
    } else if (e.t === 'fuse') { s.grown[e.b] = e.n - s.fuse; s.fuse = e.n; }
    else if (e.t === 'attack') {
      for (const a of live(e.b)) { a.state = e.wall ? 'stopped' : 'struck'; a.b = e.b; }
      s.strikes[e.b] = { n: e.n, wall: e.wall, health: e.health };
      s.health = e.health; s.fuse = 0;
      if (e.wall) { const w = walls.filter((x) => !x.used && x.seat === e.wall[0] && x.m === e.wall[1] && x.to >= e.b).sort((a, b) => a.to - b.to)[0]; if (w) w.used = e.b; }
    } else if (e.t === 'mirror') s.hp = e.hp;
    else if (e.t === 'won') { s.won = true; for (const a of attacks) if (a.state === 'waiting') a.state = 'gone'; }
    else if (e.t === 'lost') s.lost = true;
  }
  s.coming = steps.slice(n).filter((e) => e.t === 'later' && (s.acted[e.seat].has(e.m) || carry.later.some((x) => x.at === e.b && x.seat === e.seat && x.m === e.m))).map((e) => ({ at: e.b, seat: e.seat, m: e.m, n: e.n, echo: e.why === 'echo' }));
  return s;
}

/** The number on a move while it waits: damage as it stands on its card, and its signs for everything else. */
export function promise(mon, k) {
  const mv = moveOf(mon, k), signs = [];
  if (mv.wall) signs.push(['wall', '']);
  if (mv.push) signs.push(['push', `${mv.push}`]);
  if (mv.cut) signs.push(['sword', `−${mv.cut}`]);
  if (mv.stoke) signs.push(['flame', `+${mv.stoke}`]);
  if (mv.boost) signs.push(['next', '×2']);
  return { mv, signs };
}
export const past = (at) => at > BEATS;
