// A cheating crew for tests: it reads both hands, plans the rest of the round, then plays it. Never shipped to players.
import {
  LAST_ROUND, MAX_COFFEE, MAX_TILT, SLOTS, accepts, airportSpace, reduce, roleOf, seatOf, setup, spaceOf, starterOf,
} from '../../js/games/landing/logic.js';

const MAX_OPTIONS = 700;
export const WEIGHTS = { behind: 8, ahead: 1, tilt: 4, lateTilt: 9, plane: 7, near: 26, crowd: 3, gear: 9, flaps: 9, brakes: 8, coffee: 6, todo: 9, die: 9, curve: 6 };

/** Every way one player can spend the dice they still hold, best few hundred of each kind of outcome. */
function optionsFor(state, seat) {
  const role = roleOf(state, seat), short = role === 'pilot' ? 'p' : 'c', dice = state.dice[seat], out = new Map();
  const free = Object.keys(SLOTS).filter((id) => (!SLOTS[id].role || SLOTS[id].role === role) && !state.placed[id]);
  const must = [`axis-${short}`, `engine-${short}`].filter((id) => !state.placed[id]);

  function walk(i, used, steps, cups) {
    if (must.filter((id) => !used.has(id)).length > dice.length - i) return;
    if (i === dice.length) {
      const flaps = [...used].filter((id) => id.startsWith('flaps')).map((id) => SLOTS[id].step), brakes = [...used].filter((id) => id.startsWith('brakes')).map((id) => SLOTS[id].step);
      // Switches in order have to follow on from the ones that are on.
      for (const [kind, set] of [['flaps', flaps], ['brakes', brakes]]) if (set.sort().some((s, k) => s !== state[kind] + k)) return;
      const value = (id) => steps.find((s) => s.slot === id)?.value ?? state.placed[id]?.value ?? 0;
      const o = {
        steps, cups, axis: value(`axis-${short}`), engine: value(`engine-${short}`),
        radio: steps.filter((s) => s.slot.startsWith('radio')).map((s) => s.value).sort(),
        gear: steps.filter((s) => s.slot.startsWith('gear')).length, flaps: flaps.length, brakes: brakes.length,
        coffee: steps.filter((s) => s.slot.startsWith('coffee')).length,
      };
      const key = [o.axis, o.engine, o.radio, o.gear, o.flaps, o.brakes, o.coffee].join('|');
      if (!out.has(key) || out.get(key).cups > cups) out.set(key, o);
      return;
    }
    const { id: die, value: face } = dice[i];
    let radio = false, coffee = false;
    for (const id of free) {
      if (used.has(id)) continue;
      const { kind, step } = SLOTS[id];
      if (kind === 'radio') { if (radio) continue; radio = true; }
      if (kind === 'coffee') { if (coffee) continue; coffee = true; }
      if ((kind === 'gear' && state.gear[step]) || ((kind === 'flaps' || kind === 'brakes') && step < state[kind])) continue;
      const reach = kind === 'coffee' ? 0 : state.coffee - cups;
      for (let v = Math.max(1, face - reach); v <= Math.min(6, face + reach); v++) {
        const ordered = kind === 'flaps' || kind === 'brakes' ? { ...state, [kind]: step } : state; // as if the ones before were out
        if (accepts(ordered, seat, id, v)) walk(i + 1, new Set(used).add(id), [...steps, { die, slot: id, value: v }], cups + Math.abs(v - face));
      }
    }
  }
  walk(0, new Set(), [], 0);
  return [...out.values()].sort((a, b) => a.cups - b.cups).slice(0, MAX_OPTIONS);
}

/** How good the position is after this round, or -Infinity if it is lost. */
function judge(state, p, c) {
  const last = state.round === LAST_ROUND, end = airportSpace(state);
  const cups = p.cups + c.cups;
  if (cups > state.coffee || p.coffee + c.coffee > Object.keys(SLOTS).filter((id) => id.startsWith('coffee') && !state.placed[id]).length) return -Infinity;
  const doneAxis = state.placed['axis-p'] && state.placed['axis-c'], doneEngine = state.placed['engine-p'] && state.placed['engine-c'];
  const tilt = doneAxis ? state.tilt : state.tilt + c.axis - p.axis;
  if (Math.abs(tilt) > MAX_TILT) return -Infinity;
  const gear = state.gear.filter(Boolean).length + p.gear, flaps = state.flaps + c.flaps, brakes = state.brakes + p.brakes;
  const traffic = state.traffic.slice();
  for (const v of [...p.radio, ...c.radio]) if (traffic[state.pos + v - 1] > 0) traffic[state.pos + v - 1]--;
  let { pos } = state;
  if (!doneEngine) {
    const speed = p.engine + c.engine;
    if (last) { if (speed > brakes * 2) return -Infinity; } else {
      for (let k = speed > 8 + flaps ? 2 : speed > 4 + gear ? 1 : 0; k > 0; k--) {
        const { curve } = spaceOf(state, pos);
        if (traffic[pos] || pos === end || (curve && !curve.includes(tilt))) return -Infinity;
        pos++;
      }
    }
  }
  const planes = traffic.reduce((a, b) => a + b, 0);
  if (last) return planes || gear < 3 || flaps < 4 || tilt ? -1000 + 10 * (gear + flaps) - 10 * planes - Math.abs(tilt) : 1000;

  const rounds = LAST_ROUND - 1 - state.round;         // rounds after this one in which the plane can still move
  const togo = end - pos;
  if (togo > rounds * 2) return -Infinity;
  const w = WEIGHTS;
  let s = 0;
  s -= togo > rounds ? w.behind * (togo - rounds) ** 2 : togo < rounds ? w.ahead * (rounds - togo) : 0;
  s -= Math.abs(tilt) * (rounds < 2 ? w.lateTilt : w.tilt);
  traffic.forEach((n, i) => { if (i >= pos) s -= n * (w.plane + w.near / (1 + i - pos) ** 2 + (n > 1 ? w.crowd : 0)); });
  const here = spaceOf(state, pos); // the next round starts there
  s -= here.dice * w.die;
  if (here.curve && togo > 0) s -= w.curve * Math.min(...here.curve.map((t) => Math.abs(t - tilt)));
  s += w.gear * gear + w.flaps * flaps + w.brakes * brakes + w.coffee * Math.min(MAX_COFFEE, state.coffee - cups + p.coffee + c.coffee);
  // The last round needs its dice for the axis and for slow engines, so everything else should be done by then.
  const todo = Math.max(6 - gear - brakes - 2 * rounds, 0) + Math.max(4 - flaps - rounds, 0) + Math.max(planes - 2 * rounds, 0);
  return s - w.todo * todo;
}

const FIRST = { radio: 0, coffee: 1, gear: 2, flaps: 2, brakes: 2, axis: 3, engine: 4 };
const inOrder = (steps) => steps.slice().sort((a, b) => FIRST[SLOTS[a.slot].kind] - FIRST[SLOTS[b.slot].kind] || SLOTS[a.slot].step - SLOTS[b.slot].step);

/** The moves for the rest of the round as [seat 0's, seat 1's], or null if every way loses. */
export function plan(state) {
  const pilots = optionsFor(state, seatOf(state, 'pilot')), copilots = optionsFor(state, seatOf(state, 'copilot'));
  let best = -Infinity, pair = null;
  for (const p of pilots) for (const c of copilots) {
    const s = judge(state, p, c);
    if (s > best) { best = s; pair = [p, c]; }
  }
  if (!pair) return null;
  const moves = { score: best };
  moves[seatOf(state, 'pilot')] = inOrder(pair[0].steps);
  moves[seatOf(state, 'copilot')] = inOrder(pair[1].steps);
  return moves;
}

/** Keeps the plan for a round, so asking for the next action is cheap. Give it states in which both hands are visible. */
export function createCrew() {
  let round = -1, moves = null;
  const everything = (state, seat) => ({ seat, action: { type: 'reroll', dice: state.dice[seat].map((d) => d.id) } });
  return function next(state) {
    if (state.asked !== null) { round = -1; return everything(state, state.asked); }
    if (state.phase === 'roll') { round = -1; const first = starterOf(state); return { seat: state.rolled[first] ? 1 - first : first, action: { type: 'roll' } }; }
    const seat = state.turn;
    if (round !== state.round) {
      moves = plan(state);
      // Lost whatever they do, or not a landing in the last round: roll everything again if they can.
      if (state.rerolls > 0 && (!moves || (state.round === LAST_ROUND && moves.score < 1000))) return everything(state, seat);
      round = state.round;
    }
    const step = moves?.[seat]?.shift();
    // Both may have planned the same coffee slot: any free one will do.
    if (step && SLOTS[step.slot].kind === 'coffee') step.slot = Object.keys(SLOTS).find((id) => SLOTS[id].kind === 'coffee' && !state.placed[id]) ?? step.slot;
    if (step && accepts(state, seat, step.slot, step.value)) return { seat, action: { type: 'place', ...step } };
    moves = null;
    return { seat, action: anything(state, seat) };
  };
}

/** Any legal placement at all. */
export function anything(state, seat) {
  for (const { id: die, value } of state.dice[seat]) for (const slot of Object.keys(SLOTS)) if (accepts(state, seat, slot, value)) return { type: 'place', die, slot, value };
  for (const { id: die, value } of state.dice[seat]) for (const slot of Object.keys(SLOTS)) for (let by = 1; by <= state.coffee; by++) {
    for (const v of [value - by, value + by]) if (accepts(state, seat, slot, v)) return { type: 'place', die, slot, value: v };
  }
  throw new Error('there is always a slot for a die');
}

/** A whole game. Returns the last state. */
export function fly(seed, flight, startingSeat = 0) {
  let state = setup({ seed, options: { flight }, startingSeat });
  const crew = createCrew();
  for (let i = 0; i < 200 && !state.over; i++) {
    const { seat, action } = crew(state);
    const next = reduce(state, action, { seat, now: 0 });
    if (next === state) throw new Error(`the crew made an illegal move: ${JSON.stringify(action)}`);
    state = next;
  }
  return state;
}
