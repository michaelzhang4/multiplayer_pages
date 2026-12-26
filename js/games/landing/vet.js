// A state comes from the partner's page, so it is not to be trusted. Whatever arrives here leaves as a complete, well-formed view:
// numbers in range, names from fixed lists, lists of bounded length. Nothing behind this has to doubt a value again.
import { CARDS, DEFAULT_FLIGHT, DICE, FLIGHTS, FUEL, HELD, LAST_ROUND, MAX_COFFEE, MAX_PLANES, MAX_REROLLS, MAX_TILT, RING, SLOTS, isThere } from './logic.js';

const TYPES = ['setup', 'card', 'roll', 'place', 'leave', 'reroll', 'again', 'flip', 'swap', 'time'];
export const REASONS = ['landed', 'spin', 'curve', 'collision', 'overshoot', 'axis', 'engines', 'time', 'fuel', 'short', 'overrun', 'traffic', 'gear', 'flaps', 'tilt', 'ice', 'intern'];
const ONCE = ['anticipation', 'synchronisation', 'together']; // the cards that are ready again in the next round
const SPEEDS = [-1, 15]; // two dice and the wind

const whole = (v, low, high, otherwise = low) => (Number.isInteger(v) ? Math.min(high, Math.max(low, v)) : otherwise);
const maybe = (v, low, high) => (Number.isInteger(v) ? whole(v, low, high) : null);
const face = (v) => (Number.isInteger(v) && v >= 1 && v <= 6 ? v : 0); // 0: a die that shows nothing
const seat = (v) => (v === 1 ? 1 : 0);
const list = (v, most) => (Array.isArray(v) ? v.slice(0, most) : []);
const pair = (v, fn) => [0, 1].map((i) => fn(Array.isArray(v) ? v[i] : undefined));
const known = (map, key, otherwise) => (typeof key === 'string' && Object.hasOwn(map, key) ? key : otherwise);
const once = (ids) => [...new Set(ids.filter((id) => Number.isInteger(id) && id >= 0 && id < DICE))];
const some = (names, from) => [...new Set(list(from, 20).filter((name) => names.includes(name)))]; // in their own order: the first mark is the first to go
const thing = (v) => (v && typeof v === 'object' ? v : null);
const piece = (v) => (v === 'intern' || v === 'traffic' ? v : null);

export function vet(raw) {
  const s = thing(raw) ?? {}, e = thing(s.last) ?? {};
  const flight = known(FLIGHTS, s.flight, DEFAULT_FLIGHT), { spaces, boards, cards } = FLIGHTS[flight], end = spaces.length - 1, planes = list(s.traffic, spaces.length), has = (board) => boards.includes(board);
  const traffic = spaces.map((_, i) => whole(planes[i], 0, MAX_PLANES));
  const arrivals = list(s.arrivals, 4).filter(thing).map((a) => ({ value: whole(a.value, 2, 5), space: maybe(a.space, 0, end) }));
  const dice = (hand) => { const all = list(hand, DICE).filter(thing); return once(all.map((d) => d.id)).map((id) => { const d = all.find((x) => x.id === id); return { id, value: face(d.value), n: whole(d.n, 0, 9) }; }); };
  const ours = Object.fromEntries(Object.entries(SLOTS).filter(([id]) => isThere({ flight }, id))); // the slots of this flight
  const placed = Object.keys(ours).flatMap((id) => { const d = thing(s.placed) && Object.hasOwn(s.placed, id) ? thing(s.placed[id]) : null; return d ? [[id, { seat: seat(d.seat), die: whole(d.die, 0, HELD), value: face(d.value), by: piece(d.by) }]] : []; });
  const won = s.over?.won === true, phase = s.phase === 'place' || (s.phase === 'cards' && cards) ? s.phase : 'roll', offer = thing(s.swap), held = thing(s.held);
  return {
    flight,
    pilot: seat(s.pilot), turn: seat(s.turn), round: whole(s.round, 0, LAST_ROUND), phase,
    rolled: pair(s.rolled, (v) => v === true), dice: pair(s.dice, dice), asked: s.asked === 0 || s.asked === 1 ? s.asked : null,
    swap: offer && face(offer.value) ? { seat: seat(offer.seat), die: whole(offer.die, 0, DICE - 1), value: offer.value } : null,
    held: held && face(held.value) && piece(held.kind) ? { seat: seat(held.seat), kind: held.kind, value: held.value } : null,
    placed: Object.fromEntries(placed),
    tilt: whole(s.tilt, -MAX_TILT - 1, MAX_TILT + 1, 0), speed: maybe(s.speed, ...SPEEDS),
    gear: [0, 1, 2].map((i) => Array.isArray(s.gear) && s.gear[i] === true), flaps: whole(s.flaps, 0, 4), brakes: whole(s.brakes, 0, has('ice') ? 4 : 3),
    coffee: whole(s.coffee, 0, MAX_COFFEE), rerolls: whole(s.rerolls, 0, MAX_REROLLS), traffic, arrivals, pos: whole(s.pos, 0, end),
    marks: pair(s.marks, (v) => some(CARDS, v).slice(0, cards)), cards: some(CARDS, s.cards).slice(0, cards), spent: some(ONCE, s.spent), flipped: pair(s.flipped, (v) => v === true),
    fuel: has('fuel') || has('leak') ? whole(s.fuel, -FUEL, FUEL) : null, wind: has('wind') ? whole(s.wind, 0, RING - 1) : null,
    interns: has('intern') ? [...new Set(list(s.interns, 6).filter(face))] : [], deadline: Number.isFinite(s.deadline) ? s.deadline : null,
    over: s.over ? { won, reason: won ? 'landed' : REASONS.slice(1).includes(s.over.reason) ? s.over.reason : 'short' } : null,
    last: {
      n: Number.isSafeInteger(e.n) ? e.n : 0, type: TYPES.includes(e.type) ? e.type : 'setup', seat: seat(e.seat), die: whole(e.die, 0, HELD), count: whole(e.count, 0, DICE), used: e.used === true,
      slot: known(ours, e.slot, null), value: face(e.value), by: piece(e.by), speed: maybe(e.speed, ...SPEEDS), on: e.on === true, card: CARDS.includes(e.card) ? e.card : null,
      gain: ['reroll', 'coffee', 'none'].includes(e.gain) ? e.gain : null, burnt: whole(e.burnt, 0, 6), token: face(e.token), sky: face(e.sky), back: face(e.back),
    },
  };
}
