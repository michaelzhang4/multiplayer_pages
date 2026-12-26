// The only door for what the host sends. Its page could send anything: known cards and orders and small whole numbers get through, everything else turns
// into something harmless, and nothing further down ever sees the raw state.
import { clamp } from '../../core/dom.js';
import { CARDS, NONE, ORDERS, pieces } from './cards.js';
import { ROOM, ROW, TAGS } from './logic.js';

const has = (all, id) => typeof id === 'string' && Object.hasOwn(all, id);
const int = (v, max) => clamp(Math.trunc(Number(v)) || 0, 0, max);
const list = (v, max, fn) => (Array.isArray(v) ? v.slice(0, max).map(fn) : []);
const seatOf = (v, seats) => (Number.isInteger(v) && v >= 0 && v < seats ? v : null);
const kinds = (v, max) => list(v, max, (k) => int(k, 3));
const coinOf = (v) => (v === 3 || v === 1 ? v : 0);

/** How many there are of each spice. An animal never carries more than ten: then there is room for them all on the page. */
function goods(v, room = 99) {
  const out = NONE.map((_, k) => int(v?.[k], 40));
  for (let over = pieces(out) - room, k = 0; over > 0; k++) { const less = Math.min(over, out[k]); out[k] -= less; over -= less; }
  return out;
}
/** Every card and every order exists once. A second one would be a lie, and two things with one name cannot be told apart. */
const once = (items) => { const seen = new Set(); return items.filter((x) => x && !seen.has(x.id) && seen.add(x.id)); };

const TYPES = ['deal', 'play', 'buy', 'deliver', 'rest', 'undo', 'away', 'back'];
function eventOf(raw, seats) {
  const v = raw ?? {}, type = TYPES.includes(v.type) ? v.type : 'deal', card = has(CARDS, v.card) ? v.card : null, order = has(ORDERS, v.order) ? v.order : null;
  if (((type === 'play' || type === 'buy') && !card) || (type === 'deliver' && !order)) return eventOf({ seat: v.seat }, seats);
  const slot = int(v.slot, type === 'deliver' ? TAGS - 1 : ROW - 1);
  return {
    type, seat: seatOf(v.seat, seats) ?? 0, card, order, slot, drop: goods(v.drop), back: int(v.back, 60), coin: coinOf(v.coin), what: TYPES.includes(v.what) ? v.what : null,
    times: type === 'play' && CARDS[card].kind === 'trade' ? clamp(int(v.times, ROOM), 1, ROOM) : 1,
    ups: type === 'play' ? kinds(v.ups, 6).filter((k) => k < 3) : [],
    pay: type === 'buy' ? kinds(v.pay, slot) : [], got: goods(v.got), fresh: !!v.fresh,
  };
}

/** @param {number} seats  how many are at the table, as the room says */
export function vet(s, seats) {
  const over = s?.over;
  return {
    first: seatOf(s?.first, seats) ?? 0, turn: seatOf(s?.turn, seats) ?? 0,
    goal: clamp(int(s?.goal, 8), 1, 8),
    row: once(list(s?.row, ROW, (c) => (has(CARDS, c?.id) ? { id: c.id, on: goods(c.on) } : null))),
    orders: once(list(s?.orders, TAGS, (id) => (has(ORDERS, id) ? { id } : null))).map((o) => o.id),
    deck: int(s?.deck, 99), tags: int(s?.tags, 99),
    coins: [int(s?.coins?.[0], 8), int(s?.coins?.[1], 8)],
    players: Array.from({ length: seats }, (_, seat) => {
      const p = s?.players?.[seat];
      return {
        spices: goods(p?.spices, ROOM),
        cards: once(list(p?.cards, 60, (c) => (has(CARDS, c?.id) ? { id: c.id, used: c.used === true } : null))),
        done: once(list(p?.done, 12, (o) => (has(ORDERS, o?.id) ? { id: o.id, coin: coinOf(o.coin) } : null))),
        did: p?.did ? eventOf(p.did, seats) : null,
      };
    }),
    away: Array.from({ length: seats }, (_, seat) => s?.away?.[seat] === true),
    finale: seatOf(s?.finale, seats),
    over: over ? {
      winner: seatOf(over.winner, seats) ?? 0,
      ranking: [...new Set([...list(over.ranking, seats, (x) => seatOf(x, seats)).filter((x) => x !== null), ...Array(seats).keys()])],
    } : null,
    undo: s?.undo === true,
    last: { ...eventOf(s?.last, seats), n: Number.isInteger(s?.last?.n) ? s.last.n : 0 },
  };
}
