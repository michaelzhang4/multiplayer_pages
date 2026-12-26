// A cheating crew for tests: it reads both hands, plans the rest of the round, then plays it. Never shipped to players.
import {
  CARDS, FLIGHTS, HELD, ICE_SPEED, IDLE_BURN, LAST_ROUND, MAX_COFFEE, MAX_TILT, RING, SLOTS, WIND, accepts, airportSpace, canUse, hasBoard, internFor, isThere, reduce, roleOf, seatOf, setup, spaceOf, spareRerolls,
  starterOf, stuck,
} from '../../js/games/landing/logic.js';

const IDS = Object.keys(SLOTS), ORDERED = ['flaps', 'brakes', 'ice'];
const BEST = 9; // of the ways that leave the same numbers on the axis and the engines, so many are kept
export const WEIGHTS = { behind: 8, ahead: 1, tilt: 4, lateTilt: 9, plane: 7, near: 26, crowd: 3, gear: 9, flaps: 9, brakes: 8, coffee: 6, todo: 9, die: 9, curve: 6, intern: 9, fuel: 2, dry: 5, ice: 13, wind: 2, lateWind: 7, reroll: 14 };

export const optionsOf = (id) => ({ level: FLIGHTS[id].level, [FLIGHTS[id].level]: id });
/** The cards the crew takes: those that work without anybody asking. */
export const CHOICE = ['control', 'mastery'];

/** Every way one player can spend the dice they still hold, a number of the intern included. Of those that end alike only the best few. */
function optionsFor(state, seat) {
  const role = roleOf(state, seat), short = role === 'pilot' ? 'p' : 'c', dice = state.dice[seat], groups = new Map(), seen = new Set();
  const cells = IDS.filter((id) => isThere(state, id) && !state.placed[id] && (!SLOTS[id].role || SLOTS[id].role === role) && !(SLOTS[id].kind === 'gear' && state.gear[SLOTS[id].step]) && !(ORDERED.includes(SLOTS[id].kind) && SLOTS[id].step < (SLOTS[id].kind === 'flaps' ? state.flaps : state.brakes)));
  const bit = Object.fromEntries(cells.map((id, i) => [id, 1 << i])), token = cells.includes(`intern-${short}`) ? internFor(state, role) : null;
  const takes = (id, v) => !SLOTS[id].takes || SLOTS[id].takes.includes(v), axis = bit[`axis-${short}`] ?? 0, engine = bit[`engine-${short}`] ?? 0;
  const had = (id) => state.placed[id]?.value ?? 0, first = (kind, used) => cells.find((id) => SLOTS[id].kind === kind && !(used & bit[id]));

  function leaf(used, steps, cups) {
    if ((axis && !(used & axis)) || (engine && !(used & engine))) return;
    const o = { steps: steps.slice(), cups, axis: had(`axis-${short}`), engine: had(`engine-${short}`), radio: [], gear: 0, flaps: 0, brakes: 0, coffee: 0, fuel: 0, intern: 0, tops: [], lows: [] };
    let solo = -5 * cups;
    const order = { flaps: [], brakes: [] };
    for (const { slot, value } of steps.flatMap((s) => (s.then ? [s, s.then] : [s]))) {
      const { kind, step } = SLOTS[slot];
      if (kind === 'axis' || kind === 'engine') o[kind] = value;
      else if (kind === 'radio') { o.radio.push(value); solo += state.traffic[state.pos + value - 1] > 0 ? 7 + 26 / value ** 2 : -2; }
      else if (kind === 'fuel') { o.fuel = value; solo += 3 * (IDLE_BURN - value); }
      else if (kind === 'ice') { (slot.startsWith('ice-p') ? o.tops : o.lows).push(step); solo += 7; }
      else { o[kind]++; order[kind]?.push(step); solo += { gear: 9, flaps: 9, brakes: 8, coffee: 6, intern: 9 }[kind]; }
    }
    for (const kind of ['flaps', 'brakes']) if (order[kind].sort().some((s, k) => s !== state[kind] + k)) return; // one after the other
    o.radio.sort(); o.tops.sort(); o.lows.sort();
    const group = [o.axis, o.engine, o.fuel ? 1 : 0, o.tops, o.lows, o.intern].join('|'), key = [group, o.radio, o.gear, o.flaps, o.brakes, o.coffee, o.fuel, cups].join('/');
    if (seen.has(key)) return;
    seen.add(key);
    o.solo = solo;
    const list = groups.get(group) ?? groups.set(group, []).get(group);
    list.push(o);
    if (list.length > 60) { list.sort((a, b) => b.solo - a.solo); list.length = BEST; }
  }
  function walk(i, used, steps, cups) {
    const open = (axis && !(used & axis) ? 1 : 0) + (engine && !(used & engine) ? 1 : 0);
    if (open > dice.length - i + (token !== null && !(used & bit[`intern-${short}`]) && i < dice.length ? 1 : 0)) return;
    if (i === dice.length) return leaf(used, steps, cups);
    const { id: die, value: face } = dice[i], reach = state.coffee - cups;
    for (const id of cells) {
      const { kind } = SLOTS[id], b = bit[id];
      if ((used & b) || ((kind === 'radio' || kind === 'coffee') && first(kind, used) !== id)) continue;
      if (kind === 'coffee') { steps.push({ die, slot: id, value: face }); walk(i + 1, used | b, steps, cups); steps.pop(); continue; }
      for (let v = Math.max(1, face - reach); v <= Math.min(6, face + reach); v++) {
        if (!takes(id, v)) continue;
        const spent = cups + Math.abs(v - face);
        if (kind !== 'intern') { steps.push({ die, slot: id, value: v }); walk(i + 1, used | b, steps, spent); steps.pop(); continue; }
        if (v === token) continue;
        for (const to of cells) if (!(used & bit[to]) && !['intern', 'coffee'].includes(SLOTS[to].kind) && takes(to, token) && (SLOTS[to].kind !== 'radio' || first('radio', used) === to)) {
          steps.push({ die, slot: id, value: v, then: { slot: to, value: token } }); walk(i + 1, used | b | bit[to], steps, spent); steps.pop();
        }
        if (!open || dice.length - i > open) { steps.push({ die, slot: id, value: v, then: null }); walk(i + 1, used | b, steps, spent); steps.pop(); }
      }
    }
  }
  walk(0, 0, [], 0);
  return [...groups.values()].map((list) => list.sort((a, b) => b.solo - a.solo).slice(0, BEST));
}

/** How good the position is after this round, or -Infinity if it is lost. */
function judge(state, p, c, m) {
  const { last, end, tilt, wind, speed, w } = m, cups = p.cups + c.cups;
  if (cups > state.coffee || p.coffee + c.coffee > m.room || (p.fuel && c.fuel) || p.intern + c.intern > state.interns.length) return -Infinity;
  const gear = m.gear + p.gear, flaps = state.flaps + c.flaps;
  let { brakes, fuel } = state;
  if (m.ice) { // the columns in their order: one from the pilot, one from either
    for (let k = brakes; k < 4 && (p.tops.includes(k) || state.placed[`ice-p${k + 1}`]) && (p.lows.includes(k) || c.lows.includes(k) || state.placed[`ice-b${k + 1}`]); k++) brakes++;
    if (p.tops.length + p.lows.length + c.lows.length > 2 * (brakes - state.brakes)) return -Infinity; // nothing in vain
    if (p.lows.some((k) => c.lows.includes(k))) return -Infinity;
  } else brakes += p.brakes;
  if (m.fuel) fuel -= p.fuel || c.fuel || (state.placed.fuel ? 0 : IDLE_BURN);
  if (m.leak && !m.flown) fuel -= Math.abs(p.engine - c.engine) + 1;
  if (fuel !== null && fuel < 0) return -Infinity;
  const traffic = state.traffic.slice();
  for (const v of p.radio) if (traffic[state.pos + v - 1] > 0) traffic[state.pos + v - 1]--;
  for (const v of c.radio) if (traffic[state.pos + v - 1] > 0) traffic[state.pos + v - 1]--;
  let { pos } = state;
  if (!m.flown) {
    if (last) { if (speed > (m.ice ? ICE_SPEED : brakes * 2)) return -Infinity; } else {
      for (let k = speed > 8 + flaps ? 2 : speed > 4 + gear ? 1 : 0; k > 0; k--) {
        const { curve } = spaceOf(state, pos);
        if (traffic[pos] || pos === end || (curve && !curve.includes(tilt))) return -Infinity;
        pos++;
      }
    }
  }
  const planes = traffic.reduce((a, b) => a + b, 0), interns = state.interns.length - p.intern - c.intern, out = m.ice ? 4 : 3;
  if (last) return planes || gear < 3 || flaps < 4 || tilt || interns || (m.ice && brakes < 4) ? -1000 + 10 * (gear + flaps) - 10 * planes - Math.abs(tilt) - 10 * interns : 1000 - cups;

  const rounds = LAST_ROUND - 1 - state.round;         // rounds after this one in which the plane can still move
  const togo = end - pos;
  if (togo > rounds * 2 || interns > 2 * (rounds + 1)) return -Infinity;
  let s = 0;
  s -= togo > rounds ? w.behind * (togo - rounds) ** 2 : togo < rounds ? w.ahead * (rounds - togo) : 0;
  s -= Math.abs(tilt) * (rounds < 2 ? w.lateTilt : w.tilt);
  for (let i = pos; i <= end; i++) if (traffic[i]) s -= traffic[i] * (w.plane + w.near / (1 + i - pos) ** 2 + (traffic[i] > 1 ? w.crowd : 0));
  const here = spaceOf(state, pos); // the next round starts there
  s -= here.dice * w.die;
  if (here.curve && togo > 0) s -= w.curve * Math.min(...here.curve.map((t) => Math.abs(t - tilt)));
  const bonus = !m.level && p.axis === c.axis && state.cards.includes('control') ? 1 : 0;
  s += w.gear * gear + w.flaps * flaps + (m.ice ? w.ice : w.brakes) * brakes + w.coffee * Math.min(MAX_COFFEE, state.coffee - cups + p.coffee + c.coffee + bonus);
  if (!m.flown && p.engine === c.engine && state.cards.includes('mastery') && spareRerolls(state) > 0) s += w.reroll;
  if (fuel !== null) { const need = (rounds + 1) * (m.leak ? 1.8 : 2.4); s += w.fuel * Math.min(fuel - need, 4) - (fuel < need ? w.dry * (need - fuel) ** 1.4 : 0); }
  if (state.wind !== null) s -= WIND[Math.min(wind, RING - wind)] * (rounds < 3 ? w.lateWind : w.wind);
  s -= w.intern * interns + (interns > rounds + 1 ? w.intern * (interns - rounds - 1) : 0);
  // The last round needs its dice for the axis and for slow engines, so everything else should be done by then.
  const todo = Math.max(3 - gear + (m.ice ? 2 : 1) * (out - brakes) - 2 * rounds, 0) + Math.max(4 - flaps - rounds, 0) + Math.max(planes - 2 * rounds, 0);
  return s - w.todo * todo;
}

const FIRST = { fuel: 0, radio: 0, coffee: 1, ice: 2, gear: 2, flaps: 2, brakes: 2, axis: 3, engine: 4 };
const rank = (s) => (SLOTS[s.slot].kind === 'intern' ? (s.then ? FIRST[SLOTS[s.then.slot].kind] : 1) - .5 : FIRST[SLOTS[s.slot].kind]);
const inOrder = (steps) => steps.slice().sort((a, b) => rank(a) - rank(b) || SLOTS[a.slot].step - SLOTS[b.slot].step);

/** The moves for the rest of the round as [seat 0's, seat 1's], or null if every way loses. */
export function plan(state) {
  const pilots = optionsFor(state, seatOf(state, 'pilot')), copilots = optionsFor(state, seatOf(state, 'copilot'));
  const level = !!(state.placed['axis-p'] && state.placed['axis-c']), flown = !!(state.placed['engine-p'] && state.placed['engine-c']); // done already
  const base = {
    last: state.round === LAST_ROUND, end: airportSpace(state), w: WEIGHTS, level, flown, ice: hasBoard(state, 'ice'), fuel: hasBoard(state, 'fuel'), leak: hasBoard(state, 'leak'),
    gear: state.gear.filter(Boolean).length, room: IDS.filter((id) => SLOTS[id].kind === 'coffee' && !state.placed[id]).length,
  };
  let best = -Infinity, pair = null;
  for (const ps of pilots) for (const cs of copilots) {
    const [{ axis: a, engine: x }] = ps, [{ axis: b, engine: y }] = cs, tilt = level ? state.tilt : state.tilt + b - a;
    if (Math.abs(tilt) > MAX_TILT) continue;
    const wind = state.wind === null || level ? state.wind : (state.wind + tilt + RING) % RING, speed = x + y + (wind === null ? 0 : WIND[Math.min(wind, RING - wind)]);
    if (base.last && !flown && speed > (base.ice ? ICE_SPEED : 6)) continue;
    const m = { ...base, tilt, wind, speed };
    for (const p of ps) for (const c of cs) { const s = judge(state, p, c, m); if (s > best) { best = s; pair = [p, c]; } }
  }
  if (!pair) return null;
  const moves = { score: best };
  moves[seatOf(state, 'pilot')] = inOrder(pair[0].steps);
  moves[seatOf(state, 'copilot')] = inOrder(pair[1].steps);
  return moves;
}

/** Keeps the plan for a round, so asking for the next action is cheap. Give it states in which both hands are visible. */
export function createCrew() {
  let round = -1, moves = null, token = null;
  const everything = (state, seat) => ({ seat, action: { type: 'reroll', dice: state.dice[seat].map((d) => d.id) } });
  const lost = (state, m) => !m || (state.round === LAST_ROUND && m.score < 900);
  return function next(state) {
    if (state.phase === 'cards') {
      const want = CHOICE.slice(0, FLIGHTS[state.flight].cards), seat = [0, 1].find((s) => want.some((card) => !state.marks[s].includes(card)));
      return { seat, action: { type: 'card', card: want.find((card) => !state.marks[seat].includes(card)) } };
    }
    if (state.asked !== null) { round = -1; return everything(state, state.asked); }
    if (state.swap) { round = -1; const seat = 1 - state.swap.seat; return { seat, action: { type: 'swap', die: state.dice[seat][0].id } }; }
    if (state.phase === 'roll') { round = -1; const first = starterOf(state); return { seat: state.rolled[first] ? 1 - first : first, action: { type: 'roll' } }; }
    if (state.held) {
      const { seat, kind, value } = state.held, to = kind === 'intern' ? token : null;
      token = null;
      if (kind === 'traffic') round = -1; // what it does belongs to nobody's plan
      return { seat, action: to && accepts(state, seat, to.slot, value) ? { type: 'place', die: HELD, slot: to.slot, value } : piece(state, seat) };
    }
    const seat = state.turn;
    if (round !== state.round) {
      moves = plan(state);
      // Lost whatever they do, or not a landing in the last round: roll everything again if they can, or change a die with a card.
      if (state.rerolls > 0 && lost(state, moves)) return everything(state, seat);
      if (lost(state, moves)) { const other = change(state, seat, moves?.score ?? -Infinity); if (other) return { seat, action: other }; }
      round = state.round;
    }
    const at = moves?.[seat]?.findIndex((s) => accepts(state, seat, s.slot, s.value) || SLOTS[s.slot].kind === 'coffee') ?? -1, step = at < 0 ? null : moves[seat].splice(at, 1)[0];
    // Both may have planned the same coffee slot: any free one will do.
    if (step && SLOTS[step.slot].kind === 'coffee') step.slot = IDS.find((id) => SLOTS[id].kind === 'coffee' && !state.placed[id]) ?? step.slot;
    if (step && accepts(state, seat, step.slot, step.value)) { token = step.then ?? null; return { seat, action: { type: 'place', die: step.die, slot: step.slot, value: step.value } }; }
    round = -1;
    return { seat, action: anything(state, seat) };
  };
}

/** A card that would save the round, or null. */
function change(state, seat, score) {
  let best = null;
  const look = (action, dice) => { const m = plan({ ...state, dice: state.dice.map((d, s) => dice[s] ?? d) }); if (m && m.score > score) { score = m.score; best = action; } };
  if (canUse(state, seat, 'adaptation')) for (const d of state.dice[seat]) look({ type: 'flip', die: d.id }, { [seat]: state.dice[seat].map((x) => (x === d ? { ...x, value: 7 - x.value } : x)) });
  return best ?? (canUse(state, seat, 'anticipation') ? { type: 'again', die: state.dice[seat][0].id } : null);
}

/** Where the piece in somebody's hand goes: to the side that needs it most. An intern's number that fits nowhere useful is put aside. */
function piece(state, seat) {
  const { kind, value } = state.held, reach = kind === 'intern' ? 0 : 1, worth = { ice: 5, gear: 4, flaps: 4, brakes: 4, radio: 3, coffee: 2, fuel: 2, intern: 0, axis: -5, engine: -5 };
  let best = null, most = kind === 'intern' ? -4 : -Infinity;
  for (const slot of IDS) for (let v = value - Math.min(reach, state.coffee); v <= value + Math.min(reach, state.coffee); v++) {
    if (!accepts(state, seat, slot, v)) continue;
    const { kind: to, step } = SLOTS[slot], done = to === 'gear' ? state.gear[step] : to === 'flaps' && step < state.flaps, plane = to === 'radio' && !(state.traffic[state.pos + v - 1] > 0);
    const s = worth[to] - (done || plane ? 4 : 0) - 2 * Math.abs(v - value);
    if (s > most) { most = s; best = { type: 'place', die: HELD, slot, value: v }; }
  }
  return best ?? { type: 'leave', die: HELD };
}

/** Any legal placement at all, preferably none that loses at once. */
export function anything(state, seat) {
  const all = [];
  for (let by = 0; by <= state.coffee; by++) for (const { id: die, value } of state.dice[seat]) for (const slot of IDS) for (const v of by ? [value - by, value + by] : [value]) if (accepts(state, seat, slot, v)) all.push({ type: 'place', die, slot, value: v });
  if (!all.length) { if (stuck(state, seat)) return { type: 'leave', die: state.dice[seat][0].id }; throw new Error('there is always a slot for a die'); }
  return all.find((action) => !reduce(state, action, { seat, now: 0 }).over) ?? all[0];
}

/** A whole game. Returns the last state. */
export function fly(seed, flight, startingSeat = 0) {
  let state = setup({ seed, options: optionsOf(flight), startingSeat });
  const crew = createCrew();
  for (let i = 0; i < 300 && !state.over; i++) {
    const { seat, action } = crew(state);
    const next = reduce(state, action, { seat, now: 0 });
    if (next === state) throw new Error(`the crew made an illegal move: ${JSON.stringify(action)}`);
    state = next;
  }
  return state;
}

export { CARDS };
