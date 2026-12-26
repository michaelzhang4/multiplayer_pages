// A state comes from the partner's page, so it is not to be trusted. Whatever arrives here leaves as a complete, well-formed view:
// numbers in range, names from fixed lists, lists of bounded length. Nothing behind this has to doubt a value again.
import { DEFAULT_FLIGHT, DICE, FLIGHTS, LAST_ROUND, MAX_COFFEE, MAX_PLANES, MAX_TILT, SLOTS } from './logic.js';

const TYPES = ['setup', 'roll', 'place', 'reroll'];
export const REASONS = ['landed', 'spin', 'curve', 'collision', 'overshoot', 'axis', 'engines', 'short', 'overrun', 'traffic', 'gear', 'flaps', 'tilt'];

const whole = (v, low, high, otherwise = low) => (Number.isInteger(v) ? Math.min(high, Math.max(low, v)) : otherwise);
const face = (v) => (Number.isInteger(v) && v >= 1 && v <= 6 ? v : 0); // 0: a die that shows nothing
const seat = (v) => (v === 1 ? 1 : 0);
const list = (v, most) => (Array.isArray(v) ? v.slice(0, most) : []);
const pair = (v, fn) => [0, 1].map((i) => fn(Array.isArray(v) ? v[i] : undefined));
const known = (map, key, otherwise) => (typeof key === 'string' && Object.hasOwn(map, key) ? key : otherwise);
const once = (ids) => [...new Set(ids.filter((id) => Number.isInteger(id) && id >= 0 && id < DICE))];

export function vet(raw) {
  const s = raw && typeof raw === 'object' ? raw : {}, e = s.last && typeof s.last === 'object' ? s.last : {};
  const flight = known(FLIGHTS, s.flight, DEFAULT_FLIGHT), { spaces } = FLIGHTS[flight], end = spaces.length - 1, planes = list(s.traffic, spaces.length);
  const traffic = spaces.map((_, i) => whole(planes[i], 0, MAX_PLANES));
  const arrivals = list(s.arrivals, 3).filter((a) => a && typeof a === 'object').map((a) => ({ value: whole(a.value, 2, 5), space: Number.isInteger(a.space) ? whole(a.space, 0, end) : null }));
  const dice = (hand) => { const all = list(hand, DICE).filter((d) => d && typeof d === 'object'); return once(all.map((d) => d.id)).map((id) => { const d = all.find((x) => x.id === id); return { id, value: face(d.value), n: whole(d.n, 0, 9) }; }); };
  const placed = Object.entries(SLOTS).flatMap(([id]) => { const d = s.placed && typeof s.placed === 'object' && Object.hasOwn(s.placed, id) ? s.placed[id] : null; return d && typeof d === 'object' ? [[id, { seat: seat(d.seat), die: whole(d.die, 0, DICE - 1), value: face(d.value) }]] : []; });
  const won = s.over?.won === true;
  return {
    flight,
    pilot: seat(s.pilot), turn: seat(s.turn), round: whole(s.round, 0, LAST_ROUND), phase: s.phase === 'place' ? 'place' : 'roll',
    rolled: pair(s.rolled, (v) => v === true), dice: pair(s.dice, dice), asked: s.asked === 0 || s.asked === 1 ? s.asked : null,
    placed: Object.fromEntries(placed),
    tilt: whole(s.tilt, -MAX_TILT - 1, MAX_TILT + 1, 0), speed: Number.isInteger(s.speed) ? whole(s.speed, 2, 12) : null,
    gear: [0, 1, 2].map((i) => Array.isArray(s.gear) && s.gear[i] === true), flaps: whole(s.flaps, 0, 4), brakes: whole(s.brakes, 0, 3),
    coffee: whole(s.coffee, 0, MAX_COFFEE), rerolls: whole(s.rerolls, 0, 9), traffic, arrivals, pos: whole(s.pos, 0, end),
    over: s.over ? { won, reason: won ? 'landed' : REASONS.slice(1).includes(s.over.reason) ? s.over.reason : 'short' } : null,
    last: { n: Number.isSafeInteger(e.n) ? e.n : 0, type: TYPES.includes(e.type) ? e.type : 'setup', seat: seat(e.seat), die: whole(e.die, 0, DICE - 1), count: whole(e.count, 0, DICE), used: e.used === true, slot: known(SLOTS, e.slot, null), value: face(e.value), speed: Number.isInteger(e.speed) ? whole(e.speed, 2, 12) : null, on: e.on === true },
  };
}
