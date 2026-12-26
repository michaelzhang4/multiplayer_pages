// Somebody to trade against, for a seat that nobody takes. It has a handful of rules:
//   It does what brings the most: credits at once, or a better hand.
//   What it holds is worth a little less than it would sell for now, because the other one may sell first. And less still while it is not a set yet: three of a common metal, two of a precious one.
//   For a swap it gives jellyfish and the common metals it misses least. Never precious ones, and never three of a kind, because the other one would take them at once.
//   A few jellyfish are worth having, and each one more is worth less.
//   When the round is about to end, whatever is not sold counts only half.
// It sees what its player would see: its own hand, the market, the prices, and how many cards are left.
import { BONUSES, HAND_LIMIT, JELLY, METALS, PRECIOUS, SOLD_OUT, canGather, canSell, canSwap, canTake } from './logic.js';

const FEW = 4; // jellyfish
const swarm = (n) => 1.2 * Math.min(n, FEW) + 0.5 * Math.max(0, n - FEW);
/** So long a move is still moving on the table, see effects() in view.js. */
const shown = ({ type, coins, bonus }) => (type === 'sell' ? 1660 + 120 * coins.length + (bonus ? 500 : 0) : type === 'take' ? 1500 : 1900);
const sum = (list) => list.reduce((a, b) => a + b, 0), count = (list, card) => list.filter((c) => c === card).length;
const without = (hand, cards) => cards.reduce((left, c) => { const at = left.indexOf(c); return left.filter((_, i) => i !== at); }, hand);
const BONUS = Object.fromEntries(Object.entries(BONUSES).map(([size, list]) => [size, sum(list) / list.length])); // what it says on them is a secret, but not what is on them all

/** What `n` of a metal bring when they are sold together, and what they are worth while it keeps them. */
const price = (v, metal, n) => sum(v.prices[metal].slice(0, n)) + (n > 2 && v.bonuses[Math.min(n, 5)] ? BONUS[Math.min(n, 5)] : 0);
const keep = (v, metal, n) => price(v, metal, n) * (n < (PRECIOUS.includes(metal) ? 2 : 3) ? 0.55 : 0.8);

/** All ways to take several metals at once, always for the cards it misses least. */
function swaps(v) {
  const goods = v.market.flatMap((c, i) => (METALS.includes(c) ? [i] : [])), out = [];
  for (let set = 1; set < 1 << goods.length; set++) {
    const slots = goods.filter((_, i) => set & (1 << i));
    if (slots.length < 2) continue;
    const mine = Object.fromEntries(METALS.map((m) => [m, PRECIOUS.includes(m) || slots.some((i) => v.market[i] === m) ? 0 : count(v.hand, m)])), loss = (m) => keep(v, m, mine[m]) - keep(v, m, mine[m] - 1), give = [];
    for (let jellies = Math.min(v.jellies, HAND_LIMIT - v.hand.length); give.length < slots.length;) {
      const metal = METALS.filter((m) => mine[m] && count(give, m) < 2).sort((a, b) => loss(a) - loss(b))[0];
      if (jellies && (!metal || swarm(1) <= loss(metal))) { give.push(JELLY); jellies--; } else if (metal) { give.push(metal); mine[metal]--; } else break;
    }
    if (canSwap(v, slots, give)) out.push({ type: 'swap', slots, give });
  }
  return out;
}

export default function bot(v, seat, { random }) {
  if (v.over || v.tally || v.turn !== seat) return null; // the next round begins when the person has seen how this one ended
  // Hardly a card is left, or two metals are sold out and a third one nearly.
  const left = METALS.map((m) => v.prices[m].length).filter(Boolean), ends = v.deck < 3 || (left.length === METALS.length - SOLD_OUT + 1 && Math.min(...left) < 3);
  /** How good it is to have this hand and these jellyfish. */
  const rate = (hand, jellies, now = v) => (sum(METALS.map((m) => keep(now, m, count(hand, m)))) + swarm(jellies)) * (ends ? 0.5 : 1);

  const moves = [], add = (action, value) => moves.push({ action, value });
  for (const metal of METALS) for (let n = count(v.hand, metal); canSell(v, metal, n); n--) add({ type: 'sell', metal, count: n }, price(v, metal, n) + rate(without(v.hand, Array(n).fill(metal)), v.jellies, { ...v, prices: { ...v.prices, [metal]: v.prices[metal].slice(n) } }));
  v.market.forEach((metal, slot) => { if (canTake(v, slot) && v.market.indexOf(metal) === slot) add({ type: 'take', slot }, rate([...v.hand, metal], v.jellies)); });
  if (canGather(v)) add({ type: 'gather' }, rate(v.hand, v.jellies + count(v.market, JELLY)));
  for (const a of swaps(v)) add(a, rate([...without(v.hand, a.give), ...a.slots.map((i) => v.market[i])], v.jellies - count(a.give, JELLY)));

  const top = Math.max(...moves.map((m) => m.value)), good = moves.filter((m) => m.value >= top - 0.2);
  return { action: { ...good[Math.floor(random() * good.length)].action, n: v.last.n }, after: Math.round(shown(v.last) + 100 + 500 * random()) };
}
