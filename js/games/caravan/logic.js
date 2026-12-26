// Spice Caravan, pure rules. Two to four traders carry up to ten spices each through the night. On a turn you do one thing: play a card, take one
// from the row of traders, deliver an order, or rest and have your cards back. Five orders begin the end, and points decide it.
import { createRng } from '../../core/rng.js';
import { CARDS, FIRST, NONE, ORDERS, SPICES, TRADERS, covers, minus, pieces, plus, tally } from './cards.js';

export const ROOM = 10;          // as many spices fit on one animal
export const ROW = 6;            // traders side by side
export const TAGS = 5;           // orders side by side
export const GOLD = 3, SILVER = 1;
/** Orders that begin the end. With six, many small orders are a worse plan than few large ones. With five, every plan wins about as often. */
export const GOALS = { full: 5, short: 3 };
/**
 * What each has to start with, in the order of the first round. With these cards it is the later ones who are better off, because they see what lies there
 * in the last round: so whoever begins gets a chilli for one of their mustard. Measured with 1000 games each (dev/caravan-bots.mjs): everybody wins as often.
 */
export const START = [[3, 1, 0, 0], [4, 0, 0, 0], [4, 0, 0, 0], [4, 0, 0, 0]];

const put = (list, at, value) => list.map((v, i) => (i === at ? value : v));

// ---------------------------------------------------------------- setup

export function setup({ seed, options, startingSeat = 0, seats = 2 } = {}) {
  const n = [2, 3, 4].includes(seats) ? seats : 2, first = Number.isInteger(startingSeat) && startingSeat >= 0 && startingSeat < n ? startingSeat : 0;
  const rng = createRng(`caravan:${seed}`), deck = rng.shuffle(TRADERS), tags = rng.shuffle(Object.keys(ORDERS));
  return {
    first, turn: first,
    goal: GOALS[options?.game === 'short' ? 'short' : 'full'],
    row: deck.slice(0, ROW).map((id) => ({ id, on: NONE })), deck: deck.slice(ROW), // `on`: spices that others have left on a trader's card
    orders: tags.slice(0, TAGS), tags: tags.slice(TAGS),
    coins: [2 * n, 2 * n],                 // gold and silver that are left
    players: Array.from({ length: n }, (_, seat) => ({
      spices: START[(seat - first + n) % n],
      cards: FIRST.map((id) => ({ id, used: false })),
      done: [],                            // orders delivered: { id, coin }
      did: null,                           // the last thing they did, for the others to see
    })),
    away: Array(n).fill(false),
    finale: null,                          // the seat whose order began the end
    over: null,
    undo: null,                            // the table before a move that has shown nobody anything new
    last: { n: 0, type: 'deal', seat: first },
  };
}

// ---------------------------------------------------------------- what is allowed
// Each takes only what everybody can see, so the page can ask before it sends.

/** How often a trade can be made in a row. */
export const times = (spices, card) => Math.min(...card.give.map((n, i) => (n ? Math.floor(spices[i] / n) : Infinity)));
/** Can this card do anything for whoever holds these spices? */
export function canUse(spices, id) {
  const card = CARDS[id];
  return card.kind === 'trade' ? times(spices, card) > 0 : card.kind === 'raise' ? spices[0] + spices[1] + spices[2] > 0 : true;
}
/** One step up the chain for each kind named, in that order. Null if one of them is not there. */
export function raised(spices, ups) {
  let now = spices;
  for (const k of ups) { if (!(k >= 0 && k < 3) || !now[k]) return null; now = put(put(now, k, now[k] - 1), k + 1, now[k + 1] + 1); }
  return now;
}
export const canDeliver = (spices, id) => covers(spices, ORDERS[id].need);
/** The coin that lies on an order: gold on the first and silver on the second, and when the gold is gone the silver moves up. */
export const coinAt = ([gold, silver], slot) => (slot === 0 ? (gold ? GOLD : silver ? SILVER : 0) : slot === 1 && gold && silver ? SILVER : 0);

/** What is left when spices stay behind for which there is no room. Null if `drop` is not exactly as many as are too many. */
function without(spices, drop) {
  const over = Math.max(0, pieces(spices) - ROOM), list = drop ?? NONE;
  if (!Array.isArray(list) || list.length !== 4 || !list.every((n) => Number.isInteger(n) && n >= 0) || pieces(list) !== over || !covers(spices, list)) return null;
  return minus(spices, list);
}

// ---------------------------------------------------------------- actions
// { type: 'play', card, times?, ups?: [0, 0], drop?: [1, 0, 0, 0] }   { type: 'buy', slot, pay: [0, 1], drop? }   { type: 'deliver', slot }
// { type: 'rest' }   { type: 'undo' }
// Each also carries `n`, the last action number its player had seen: a late click can never hit a newer table.

const isKinds = (list, max) => Array.isArray(list) && list.length <= max && list.every((k) => Number.isInteger(k) && k >= 0 && k < SPICES.length);

export function reduce(state, action, ctx) {
  const seat = ctx?.seat;
  if (!state || state.over || !action || typeof action !== 'object' || !Number.isInteger(seat) || !state.players[seat] || action.n !== state.last.n) return state;
  if (action.type === 'undo') return takeBack(state, seat);
  if (seat !== state.turn || state.away[seat]) return state;
  switch (action.type) {
    case 'play': return play(state, seat, action) ?? state;
    case 'buy': return buy(state, seat, action) ?? state;
    case 'deliver': return deliver(state, seat, action) ?? state;
    case 'rest': return rest(state, seat) ?? state;
    default: return state;
  }
}

function play(state, seat, { card: id, times: often, ups, drop }) {
  const me = state.players[seat], at = me.cards.findIndex((c) => c.id === id && !c.used);
  if (at < 0) return null;
  const card = CARDS[id];
  let spices = null, how = {};
  if (card.kind === 'take') spices = plus(me.spices, card.get);
  if (card.kind === 'trade') {
    if (!Number.isInteger(often) || often < 1 || often > times(me.spices, card)) return null;
    spices = plus(minus(me.spices, card.give, often), card.get, often);
    how = { times: often };
  }
  if (card.kind === 'raise') {
    if (!isKinds(ups, card.steps) || !ups.length) return null;
    spices = raised(me.spices, ups);
    how = { ups: ups.slice() };
  }
  const kept = spices && without(spices, drop);
  if (!kept) return null;
  return commit(state, seat, { spices: kept, cards: put(me.cards, at, { id, used: true }) }, { type: 'play', card: id, ...how, drop: minus(spices, kept) });
}

function buy(state, seat, { slot, pay, drop }) {
  const me = state.players[seat], card = Number.isInteger(slot) ? state.row[slot] : null;
  if (!card || !isKinds(pay, ROW) || pay.length !== slot || !covers(me.spices, tally(pay))) return null;
  const spices = plus(minus(me.spices, tally(pay)), card.on), kept = without(spices, drop), fresh = state.deck[0] ?? null;
  if (!kept) return null;
  const row = state.row.map((c, i) => (i < slot ? { ...c, on: put(c.on, pay[i], c.on[pay[i]] + 1) } : c)).filter((_, i) => i !== slot);
  return commit({ ...state, row: fresh ? [...row, { id: fresh, on: NONE }] : row, deck: state.deck.slice(1) }, seat,
    { spices: kept, cards: [...me.cards, { id: card.id, used: false }] },
    { type: 'buy', card: card.id, slot, pay: pay.slice(), got: card.on, drop: minus(spices, kept), fresh }, state);
}

function deliver(state, seat, { slot }) {
  const me = state.players[seat], id = Number.isInteger(slot) ? state.orders[slot] : null;
  if (!id || !canDeliver(me.spices, id)) return null;
  const coin = coinAt(state.coins, slot), fresh = state.tags[0] ?? null, orders = state.orders.filter((_, i) => i !== slot), done = [...me.done, { id, coin }];
  const next = { ...state, orders: fresh ? [...orders, fresh] : orders, tags: state.tags.slice(1), coins: [state.coins[0] - (coin === GOLD ? 1 : 0), state.coins[1] - (coin === SILVER ? 1 : 0)] };
  if (next.finale === null && done.length >= next.goal) next.finale = seat;
  return commit(next, seat, { spices: minus(me.spices, ORDERS[id].need), done }, { type: 'deliver', order: id, slot, coin, fresh }, state);
}

function rest(state, seat) {
  const me = state.players[seat], back = me.cards.filter((c) => c.used).length;
  return back ? commit(state, seat, { cards: me.cards.map((c) => ({ id: c.id, used: false })) }, { type: 'rest', back }) : null;
}

/** Whoever has done something is done with their turn. It can be taken back until somebody else acts, unless a new card has come to light. */
function commit(state, seat, changes, event, before = state) {
  const next = { ...state, players: put(state.players, seat, { ...state.players[seat], ...changes, did: event }), last: { n: before.last.n + 1, seat, ...event } };
  return pass({ ...next, undo: event.fresh ? null : { seat, table: { ...before, undo: null } } }, seat);
}

function takeBack(state, seat) {
  if (state.undo?.seat !== seat || state.away[seat]) return state;
  return { ...state.undo.table, away: state.away, undo: null, last: { n: state.last.n + 1, type: 'undo', seat, what: state.last.type } };
}

// ---------------------------------------------------------------- whose turn it is, and the end

/** On to the next one who is there. Once the end has begun, the game is over as soon as it would be up to whoever began it all. */
function pass(state, from) {
  const n = state.players.length;
  for (let i = 1; i <= n; i++) {
    const seat = (from + i) % n;
    if (seat === state.first && state.finale !== null) return { ...state, over: result(state), undo: null };
    if (!state.away[seat]) return { ...state, turn: seat };
  }
  return state; // nobody is there: it waits for whoever comes back first
}

/** Somebody has gone, or is back. The game passes over them until then. */
export function away(state, seat, gone) {
  if (!state || state.over || !Number.isInteger(seat) || !state.players[seat] || typeof gone !== 'boolean' || state.away[seat] === gone) return state;
  const next = { ...state, away: put(state.away, seat, gone), undo: null, last: { n: state.last.n + 1, type: gone ? 'away' : 'back', seat } };
  if (gone) return state.turn === seat ? pass(next, seat) : next;
  return state.away[state.turn] ? { ...next, turn: seat } : next;
}

export function totals({ done, spices }) {
  const orders = done.reduce((sum, o) => sum + ORDERS[o.id].points, 0), coins = done.reduce((sum, o) => sum + o.coin, 0);
  const left = pieces(spices) - spices[0]; // mustard is worth nothing at the end
  return { orders, coins, spices: left, sum: orders + coins + left };
}

/** Most points win. If they are equal, whoever had their turn later. */
function result(state) {
  const n = state.players.length, late = (seat) => (seat - state.first + n) % n, scores = state.players.map(totals);
  const ranking = state.players.map((_, seat) => seat).sort((a, b) => scores[b].sum - scores[a].sum || late(b) - late(a));
  return { winner: ranking[0], ranking, scores };
}

export const isOver = (state) => !!state?.over;

// ---------------------------------------------------------------- what a player may see
// Cards and orders are taken in the open, so nothing about the players is a secret. Only what comes next is.

export function view(state, seat) {
  const { undo, deck, tags, ...open } = state;
  return { ...open, seat, deck: deck.length, tags: tags.length, undo: undo?.seat === seat };
}
