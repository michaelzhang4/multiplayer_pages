// Somebody to play against, for seats that nobody takes. It has a handful of rules:
//   First it collects traders, nearly always the first one in the row, which costs nothing. The more it has and the older the game is, the less it wants another one.
//   Then it plays the card that brings the most. Of similar ones it takes the one that leads to an order, or that makes a good trade possible in its next turn.
//   The order it has in mind is the one that pays most for what is still missing. One it could deliver next counts more, one that somebody else can deliver right now only half.
//   It rests when four of its cards are used, or sooner if one of them would complete an order or if it can play none of the others.
//   What it can deliver it delivers, unless that ends a game it would lose now and could still win.
// It sees what everybody sees, and looks no further than its own next move.
import { CARDS, ORDERS, covers, minus, pieces, plus, worth } from './cards.js';
import { ROOM, coinAt, raised, times, totals } from './logic.js';

const ENOUGH = 14; // with so many cards it takes no more traders
const PLENTY = 28; // more than such a worth of spices is no use, so it does not cling to ten cardamoms
/** So long a move is still moving on the table, see effects() in view.js. At the beginning everybody wants to look at the table first. */
const SHOWN = { deal: 1500, take: 900, trade: 1300, raise: 700, buy: 1100, deliver: 1500, rest: 600 };
const MOST = Math.max(...Object.values(ORDERS).map((o) => o.points));
const KINDS = [0, 1, 2, 3], more = (a, b) => a.map((n, k) => Math.max(0, n - b[k]));

/** How far these spices are from an order, in steps along the chain. Something can be made of those it does not want, so they count half. But every spice that is missing is a step at least. */
const far = (spices, need) => { const lack = more(need, spices); return Math.max(pieces(lack), worth(lack) - worth(more(spices, need)) / 2); };
/** What a card gains each time. */
const gain = ({ kind, give, get, steps }) => (kind === 'raise' ? steps : worth(get) - worth(give));

/** `n` of these spices, first the cheapest of those I do not need. */
function least(spices, n, need) {
  const gone = [0, 0, 0, 0], spare = more(spices, need);
  for (const from of [spare, minus(spices, spare)]) for (const k of KINDS) gone[k] += Math.min(from[k], n - pieces(gone));
  return gone;
}

/** All ways to play a card: what I say, and the spices after it. */
function ways(id, spices) {
  const card = CARDS[id], say = { type: 'play', card: id };
  if (card.kind === 'take') return [[say, plus(spices, card.get)]];
  if (card.kind === 'trade') return Array.from({ length: times(spices, card) }, (_, i) => [{ ...say, times: i + 1 }, plus(minus(spices, card.give, i + 1), card.get, i + 1)]);
  const out = new Map(), climb = (ups) => {
    const now = raised(spices, ups);
    if (!now) return;
    if (ups.length && !out.has(`${now}`)) out.set(`${now}`, [{ ...say, ups }, now]);
    if (ups.length < card.steps) for (const k of [2, 1, 0]) climb([...ups, k]);
  };
  climb([]);
  return [...out.values()];
}

export default function bot(v, seat, { random }) {
  if (v.over || v.turn !== seat) return null;
  const me = v.players[seat], others = v.players.filter((_, i) => i !== seat), mine = totals(me), best = Math.max(...others.map((p) => totals(p).sum)), last = v.finale !== null;
  const orders = v.orders.map((id, slot) => { const { need, points } = ORDERS[id], pays = points + coinAt(v.coins, slot); return { slot, need, pays, worth: others.some((p) => covers(p.spices, need)) ? pays / 2 : pays }; });
  const young = Math.min(...v.players.map((p) => v.goal - p.done.length)) / v.goal;
  const near = (spices, o) => { const steps = far(spices, o.need); return o.worth + (steps ? -steps : 3); }, aim = orders.reduce((a, o) => (a && near(me.spices, a) >= near(me.spices, o) ? a : o), null)?.need ?? [0, 0, 0, 0];
  /** How good it is to have these spices and cards, about in points: an order pays about as much as the spices for it are worth. In the last round only what counts at the end. */
  const rate = (spices, cards) => {
    if (last) return pieces(spices) - spices[0];
    const ready = Math.max(0, ...cards.map((c) => (c.used || CARDS[c.id].kind !== 'trade' ? 0 : gain(CARDS[c.id]) * Math.min(3, times(spices, CARDS[c.id])))));
    return Math.max(0, ...orders.map((o) => near(spices, o))) + Math.min(PLENTY, worth(spices)) * 0.9 + ready / 2;
  };
  const moves = [], add = (action, spices, cards, value) => { const drop = least(spices, Math.max(0, pieces(spices) - ROOM), aim); moves.push({ action: pieces(drop) ? { ...action, drop } : action, value: value + rate(minus(spices, drop), cards) }); };

  for (const { id, used } of me.cards) if (!used) for (const [action, spices] of ways(id, me.spices)) add(action, spices, me.cards.map((c) => (c.id === id ? { id, used: true } : c)), 0);
  const back = me.cards.filter((c) => c.used).length, soon = !moves.length || me.cards.some((c) => c.used && ways(c.id, me.spices).some(([, spices]) => orders.some((o) => covers(spices, o.need))));
  if (back) add({ type: 'rest' }, me.spices, me.cards.map(({ id }) => ({ id, used: false })), last ? 0 : back - (soon ? 1 : 3));
  if (me.cards.length < ENOUGH) v.row.forEach(({ id, on }, slot) => {
    if (pieces(me.spices) < slot) return;
    const pay = least(me.spices, slot, aim);
    add({ type: 'buy', slot, pay: KINDS.flatMap((k) => Array(pay[k]).fill(k)) }, plus(minus(me.spices, pay), on), [...me.cards, { id, used: false }], (8 + gain(CARDS[id])) * young * (1 - me.cards.length / ENOUGH));
  });
  for (const { slot, need, pays } of orders) {
    if (!covers(me.spices, need)) continue;
    const now = mine.orders + mine.coins, left = pieces(me.spices) - pieces(need) - me.spices[0] + need[0], loses = !last && me.done.length + 1 >= v.goal && now + pays + left < best && now + MOST >= best;
    moves.push({ action: { type: 'deliver', slot }, value: loses ? -1 : 100 + pays });
  }
  const top = Math.max(...moves.map((m) => m.value)), good = moves.filter((m) => m.value > top - 0.3);
  // It waits until the last move has been seen, and then thinks a little. With several at the table that goes quicker.
  const { type, card } = v.last, seen = SHOWN[type === 'play' ? CARDS[card].kind : type] ?? 500, thinks = v.players.length > 2 ? 50 + 250 * random() : 300 + 600 * random() + (good.length > 1 ? 200 : 0);
  return { action: { ...good[Math.floor(random() * good.length)].action, n: v.last.n }, after: Math.round(seen + thinks) };
}
