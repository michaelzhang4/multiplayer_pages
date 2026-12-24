// Plays Metal Market from what one player sees, for tests. Never shipped to players.
import { JELLY, METALS, canGather, canSell, canSwap, canTake } from '../../js/games/metals/logic.js';

export const KINDS = ['swap', 'part', 'gather', 'sell', 'take'];

/** One example of every kind of move that is possible now. `part` sells some of a metal, `sell` all of it. */
export function choices(v) {
  const count = (m) => v.hand.filter((c) => c === m).length, rank = (m) => METALS.indexOf(m), out = {};
  const sets = METALS.map((metal) => ({ metal, count: count(metal) })).filter((s) => canSell(v, s.metal, s.count)).sort((a, b) => b.count - a.count || rank(b.metal) - rank(a.metal));
  if (sets.length) out.sell = { type: 'sell', ...sets[0] };
  const some = sets.find((s) => canSell(v, s.metal, s.count - 1));
  if (some) out.part = { type: 'sell', metal: some.metal, count: some.count - 1 };
  const goods = v.market.flatMap((c, i) => (METALS.includes(c) ? [i] : [])).sort((a, b) => count(v.market[b]) - count(v.market[a]) || rank(v.market[b]) - rank(v.market[a]));
  if (goods.length && canTake(v, goods[0])) out.take = { type: 'take', slot: goods[0] };
  if (canGather(v)) out.gather = { type: 'gather' };
  for (const n of [3, 2]) {
    const slots = goods.slice(0, n), took = slots.map((i) => v.market[i]), spare = v.hand.filter((c) => !took.includes(c)).slice(0, 1);
    const give = [...spare, ...Array(v.jellies).fill(JELLY), ...v.hand.filter((c) => !took.includes(c)).slice(1)].slice(0, n);
    if (!out.swap && slots.length === n && canSwap(v, slots, give)) out.swap = { type: 'swap', slots, give };
  }
  return out;
}

/** The next move. Kinds of move missing from `done` come first, so that a match shows all of them. */
export function botMove(v, done = new Set(KINDS)) {
  const can = choices(v), fresh = KINDS.find((k) => can[k] && !done.has(k));
  const kind = fresh ?? (can.sell?.count >= 3 ? 'sell' : can.take && v.hand.length < 7 ? 'take' : can.sell ? 'sell' : can.gather ? 'gather' : 'swap');
  return { kind, action: can[kind] };
}
