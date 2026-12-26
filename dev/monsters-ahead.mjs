// A Monster Match player that looks ahead, for dev/monsters-matrix.mjs.
//
// It imagines what every action leads to, several times where chance is involved, and takes the one after which it wins most often. How
// often that is, a small neural net has learned from the results of many games. It never sees the gems that will really fall.
//
// Imagining takes thousands of steps per game, and the real rules are too slow for that. So the rules are here a second time, as sums on
// one flat array. `differs()` compares them with the real ones, action by action: whoever changes the rules has to teach them to `imagine()`,
// too. Until then the player still plays by the real rules, it only does not foresee what is new.
import { ARENAS, ARENA_IDS, keepsCharge, swapsToGrow } from '../js/games/monsters/arenas.js';
import { CELLS, COLOURS, H, ICE, PAIRS, RAINBOW, W, decode } from '../js/games/monsters/board.js';
import { kindOf } from '../js/games/monsters/effects.js';
import { EVOLVE_COST, FIRST_STRIKE, MAX_SHIELD, RED_MOON, REWARD_FROM, SWAPS } from '../js/games/monsters/logic.js';
import { IDS, ROSTER, effectsOf } from '../js/games/monsters/roster.js';

// ---------------------------------------------------------------- a state as one row of numbers

/** After the gems of the board. LAST: the last attack as monster, move, evolved, used. FRESH: no attack in this turn yet. RACE: how far either seat is. REST: the race rests until the other player's turn. EXTRA: another turn gave this one. */
const RNG = CELLS, TURN = RNG + 1, LEFT = TURN + 1, TURNS = LEFT + 1, WINNER = TURNS + 1, COLD = WINNER + 1, LAST = COLD + 1, ARENA = LAST + 4, FRESH = ARENA + 1, RACE = FRESH + 1, REST = RACE + 2, EXTRA = REST + 1, SEATS = EXTRA + 1;
/** Of a player. PAST: how many of the five numbers after it count. */
const HP = 0, MAX = 1, SHIELD = 2, BERRIES = 3, NEXT = 4, RAGE = 5, BURNING = 6, BURN = 7, SLOW = 8, HASTE = 9, HELD = 10, AGAIN = 11, DOUBLE = 12, HURT = 13, PAST = 14, TEAM = 20;
/** Of a monster. */
const ID = 0, EVOLVED = 1, USED = 2, CHARGE = 3, MON = CHARGE + COLOURS.length, SEAT = TEAM + 2 * MON;
/** Three more numbers that are not in the game: which aim either seat is known to have, and the damage of this turn so far. */
const STYLE = SEATS + 2 * SEAT, DEALT = STYLE + 2;
export const LENGTH = DEALT + 1;
const NAMED = { hp: HP, max: MAX, shield: SHIELD, berries: BERRIES, next: NEXT, rage: RAGE, burning: BURNING, burn: BURN, slow: SLOW, haste: HASTE, held: HELD, again: AGAIN, double: DOUBLE, hurt: HURT };
const seatAt = (seat) => SEATS + seat * SEAT;

/** The state of the game as numbers. */
export function see(s, to = new Int32Array(LENGTH)) {
  decode(s.board).forEach((c, i) => { to[i] = c; });
  to[RNG] = s.rng; to[TURN] = s.turn; to[LEFT] = s.swaps; to[TURNS] = s.turns; to[WINNER] = s.winner ?? -1; to[COLD] = s.iceFor ?? -1; to[ARENA] = ARENA_IDS.indexOf(s.arena);
  to[FRESH] = +s.fresh; to[RACE] = s.race[0]; to[RACE + 1] = s.race[1]; to[REST] = +s.rest; to[EXTRA] = +s.overtime; to[DEALT] = s.log.at(-1)?.acts.reduce((n, a) => n + (a.dmg ?? 0), 0) ?? 0;
  const { id = null, k = 0, evolved = false, used = 0 } = s.lastMove ?? {};
  to[STYLE] = to[STYLE + 1] = 0; to[LAST] = IDS.indexOf(id); to[LAST + 1] = k; to[LAST + 2] = +evolved; to[LAST + 3] = used;
  s.players.forEach((p, seat) => {
    const o = seatAt(seat);
    for (const [name, at] of Object.entries(NAMED)) to[o + at] = p[name];
    to[o + PAST] = p.past.length;
    for (let i = 0; i < 5; i++) to[o + PAST + 1 + i] = p.past[i] ?? 0;
    p.team.forEach((mon, m) => {
      const at = o + TEAM + m * MON;
      to[at + ID] = IDS.indexOf(mon.id); to[at + EVOLVED] = +mon.evolved; to[at + USED] = mon.used;
      COLOURS.forEach((g, i) => { to[at + CHARGE + i] = mon.charge[g] ?? 0; });
    });
  });
  return to;
}

/** Every action has a number: the swaps, then fire (monster and move), evolve, end. */
export const FIRE = PAIRS.length, GROW = FIRE + 4, END = GROW + 2;
export const actionOf = (n) => (n < FIRE ? { type: 'swap', a: PAIRS[n][0], b: PAIRS[n][1] } : n < GROW ? { type: 'fire', m: (n - FIRE) >> 1, k: (n - FIRE) & 1 } : n < END ? { type: 'evolve', m: n - GROW } : { type: 'end' });
export const numberOf = (a) => (a.type === 'swap' ? PAIRS.findIndex(([p, q]) => p === Math.min(a.a, a.b) && q === Math.max(a.a, a.b)) : a.type === 'fire' ? FIRE + 2 * a.m + a.k : a.type === 'evolve' ? GROW + a.m : END);

// ---------------------------------------------------------------- the rules once more

const compiled = (effects) => effects.map((e) => ({ ...e, kind: kindOf(e), times: e.times ?? 1, leech: e.leech ?? 0 }));
/** By monster, move and form: what it does. And what evolving does, what a move costs, what a full charge is. */
const DOES = IDS.map((id) => [0, 1].map((k) => [0, 1, 2].map((evolved) => compiled(effectsOf({ id, evolved, used: 0 }, k)))));
/** What a last form brings at the start of every turn of its own. */
const EACH = IDS.map((id) => compiled(ROSTER[id].every));
const GROWS = IDS.map((id) => compiled(ROSTER[id].evolve)), GIVES = ARENA_IDS.map((id) => compiled(ARENAS[id].reward));
/** What a race can count. */
export const COUNTED = ['attacks', 'fruit', 'burst', 'gems', 'shield', 'health', 'large'];
const ATTACKS = 0, FRUIT = 1, BURST = 2, GATHERED = 3, WALL = 4, HEALED = 5, LARGE = 6, WON = 7;
/** So much of each of them the actions have brought that were imagined, and how many races they have won. Whoever wants to know sets it to 0 before. */
const made = new Float64Array(8);
/** By arena: its race, whether charge stays there, whether evolving takes no swap, the colour that counts double. */
const RACES = ARENA_IDS.map((id) => { const { race } = ARENAS[id]; return race ? { by: COUNTED.indexOf(race.by), n: race.n, prize: compiled(race.prize), blast: race.prize.reduce((n, e) => n + (e.blast ?? 0), 0) } : null; });
const KEEPS = ARENA_IDS.map(keepsCharge), FREE = ARENA_IDS.map((id) => !swapsToGrow(id)), HOME = ARENA_IDS.map((id) => COLOURS.indexOf(ARENAS[id].home));
const COST = IDS.map((id) => ROSTER[id].moves.map(({ cost }) => COLOURS.map((g) => cost[g] ?? 0)));
const FULL = IDS.map((id) => COLOURS.map((g) => ROSTER[id].full[g] ?? 0));
const LARGE_FROM = 4; // gems, as in races.js
const UNKNOWN = 7; // a gem that has not fallen yet
const BERRY = COLOURS.length, MOST_CHAIN = 40, BERRY_SHARE = 1 / 6;
const NEAR = Array.from({ length: CELLS }, (_, i) => [i - W, i % W ? i - 1 : -1, i % W < W - 1 ? i + 1 : -1, i + W].filter((j) => j >= 0 && j < CELLS));
const LINES = [...Array.from({ length: H }, (_, y) => [y * W, 1, W]), ...Array.from({ length: W }, (_, x) => [x, W, H])];

let S, me, foe, bonus; // the state being imagined, where its players begin, and what every hit of this action gets on top
const hit = new Uint8Array(CELLS), got = new Int32Array(8); // cells that go, as bits of the colours they match; how many gems of each kind that is
let largest = 0, large = 0, blind = false, settling = false, quiet = false; // large: how many matches of four or more there are; blind: what falls stays unknown

function draw() {
  let t = S[RNG] = (S[RNG] + 0x6D2B79F5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const some = (n) => Math.floor(draw() * n);
function fresh() { if (blind) return UNKNOWN; const x = draw(); return x < BERRY_SHARE ? BERRY : Math.floor(((x - BERRY_SHARE) / (1 - BERRY_SHARE)) * BERRY); }

/** Marks everything that matches now in `hit`, counts it in `got`. False: nothing does. */
function look() {
  let any = 0, rainbows = 0;
  for (let i = 0; i < CELLS; i++) if (S[i] === RAINBOW) rainbows++;
  if (rainbows > 2) { // a line can begin with several rainbow gems, so every colour is looked for by itself
    for (let g = 0; g < RAINBOW; g++) for (const [start, step, length] of LINES) for (let k = 0; k < length;) {
      let n = 0, real = false;
      for (; k + n < length; n++) { const c = S[start + (k + n) * step] & 7; if (c === g) real = true; else if (c !== RAINBOW) break; }
      if (n > 2 && real) { any |= 1 << g; for (let j = 0; j < n; j++) hit[start + (k + j) * step] |= 1 << g; }
      k += n + 1;
    }
  } else {
    for (let i = 0; i < CELLS; i++) {
      const a = S[i] & 7;
      if (a === UNKNOWN) continue;
      for (let step = 1; step <= W; step += W - 1) {
        if (step === 1 ? i % W > W - 3 : i >= CELLS - 2 * W) continue;
        const b = S[i + step] & 7;
        if (a !== b && a !== RAINBOW && b !== RAINBOW) continue;
        const c = S[i + 2 * step] & 7, g = a !== RAINBOW ? a : b !== RAINBOW ? b : c;
        if (g === RAINBOW || (b !== g && b !== RAINBOW) || (c !== g && c !== RAINBOW)) continue;
        any |= 1 << g; hit[i] |= 1 << g; hit[i + step] |= 1 << g; hit[i + 2 * step] |= 1 << g;
      }
    }
  }
  if (!any) return false;
  got.fill(0);
  largest = large = 0;
  for (let g = 0; g < RAINBOW; g++) if (any & (1 << g)) {
    let n = 0;
    for (let i = 0; i < CELLS; i++) if (hit[i] & (1 << g)) n++;
    got[g] = n;
    if (n >= LARGE_FROM && n < 6) large++;
    largest = Math.max(largest, n < 6 ? n : biggest(1 << g)); // two groups have six gems at least
  }
  return true;
}
const seen = new Uint8Array(CELLS), way = [];
function biggest(bit) {
  let most = 0;
  seen.fill(0);
  for (let i = 0; i < CELLS; i++) if (hit[i] & bit && !seen[i]) {
    way.length = 0; way.push(i); seen[i] = 1;
    for (let p = 0; p < way.length; p++) for (const j of NEAR[way[p]]) if (hit[j] & bit && !seen[j]) { seen[j] = 1; way.push(j); }
    if (way.length >= LARGE_FROM) large++;
    most = Math.max(most, way.length);
  }
  return most;
}
/** The marked gems go to whoever's turn it is. Only what matches can count twice, and once more in the home colour of the arena. */
function collect(matched) {
  const f = matched && S[me + DOUBLE] ? 2 : 1, wild = got[RAINBOW];
  for (let m = me + TEAM; m < me + SEAT; m += MON) { const full = FULL[S[m + ID]]; for (let g = 0; g < BERRY; g++) if (full[g]) S[m + CHARGE + g] += (got[g] + wild) * f; }
  const home = matched ? HOME[S[ARENA]] : -1;
  if (home >= 0 && got[home]) for (let m = me + TEAM; m < me + SEAT; m += MON) if (FULL[S[m + ID]][home]) S[m + CHARGE + home] += got[home];
  S[me + BERRIES] += (got[BERRY] + wild) * f;
  fall();
}
/** They leave the board, the others fall, new ones come from the top. */
function fall() {
  for (let x = 0; x < W; x++) {
    let to = CELLS - W + x;
    for (let i = to; i >= 0; i -= W) if (hit[i]) { hit[i] = 0; made[GATHERED]++; } else { S[to] = S[i]; to -= W; }
    for (; to >= 0; to -= W) S[to] = fresh();
  }
}
function settle() {
  if (settling) return;
  settling = true;
  for (let i = 0; i < MOST_CHAIN && S[WINNER] < 0 && look(); i++) {
    const size = largest;
    made[LARGE] += large;
    collect(true);
    if (size >= 4) S[LEFT]++;
    if (size >= REWARD_FROM) reward();
  }
  settling = false;
}
/** What the arena gives. Gems it has changed match together with whatever else is going on, or when the caller settles them. */
function reward() {
  const gives = GIVES[S[ARENA]], was = settling;
  if (idle(gives)) return;
  settling = true;
  run(gives, 0, 0);
  settling = was;
}
/** Takes the cells in `hit` off the board, whatever they are. */
function remove() {
  got.fill(0);
  for (let i = 0; i < CELLS; i++) if (hit[i]) got[S[i] & 7]++;
  collect(false);
  settle();
}

function hurt(p, n, pierce = false, self = false) {
  const block = pierce ? 0 : Math.min(S[p + SHIELD], n), lost = Math.min(S[p + HP], n - block);
  S[p + SHIELD] -= block;
  S[p + HP] -= lost;
  if (!self) S[p + HURT] += lost;
  if (S[p + HP] === 0) S[WINNER] = p === SEATS ? 1 : 0;
}
function blast(n) { S[DEALT] += n; made[BURST] += n; hurt(foe, n); }
function strike(n, pierce) {
  if (quiet) { blast(n); return; }
  if (bonus < 0) { bonus = S[me + NEXT] + S[me + RAGE]; S[me + NEXT] = 0; }
  const damage = (n + bonus + (S[FRESH] ? FIRST_STRIKE : 0)) * (S[TURNS] >= RED_MOON ? 2 : 1);
  S[FRESH] = 0; S[DEALT] += damage; made[BURST] += damage;
  hurt(foe, damage, pierce);
}
function mend(n) { const more = Math.min(n, S[me + MAX] - S[me + HP]); if (more > 0) { S[me + HP] += more; made[HEALED] += more; } }
const chargeOf = (p) => { let n = 0; for (let m = p + TEAM; m < p + SEAT; m += MON) for (let g = 0; g < BERRY; g++) n += S[m + CHARGE + g]; return n; };
function drain(n) {
  if (n === 'all') { for (let m = foe + TEAM; m < foe + SEAT; m += MON) for (let g = 0; g < BERRY; g++) S[m + CHARGE + g] = 0; return; }
  for (; n > 0; n--) {
    let top = -1, most = 0;
    for (let m = foe + TEAM; m < foe + SEAT; m += MON) for (let g = 0; g < BERRY; g++) if (S[m + CHARGE + g] > most) { most = S[m + CHARGE + g]; top = m + CHARGE + g; }
    if (top >= 0) S[top]--;
  }
}
const from = new Int32Array(CELLS);
/** Puts up to n different cells that pass the test into `from`, by chance. Returns how many. */
function choose(n, test) {
  let size = 0;
  for (let i = 0; i < CELLS; i++) if (test(S[i])) from[size++] = i;
  const count = Math.min(n, size);
  for (let i = 0; i < count; i++) { const j = i + some(size - i), x = from[i]; from[i] = from[j]; from[j] = x; }
  return count;
}
const anyGem = () => true, unfrozen = (c) => c < ICE && c !== RAINBOW;
function clear(e) {
  if (e.clear === 'column') { const x = some(W); for (let y = 0; y < H; y++) hit[y * W + x] = 128; }
  else if (e.clear === 'bottom') for (let x = 0; x < W; x++) hit[CELLS - W + x] = 128;
  else if (e.clear === 'rows') { const y = some(H + 1 - e.n); for (let i = 0; i < e.n * W; i++) hit[y * W + i] = 128; }
  else if (e.clear === 'random') { const n = choose(e.n, anyGem); for (let i = 0; i < n; i++) hit[from[i]] = 128; }
  else if (e.clear === 'colour') { const g = COLOURS.indexOf(e.gem); for (let i = 0; i < CELLS; i++) if ((S[i] & 7) === g) hit[i] = 128; }
  else if (e.clear === 'area') { // the square with the most gems of use
    const [p, q] = [FULL[S[me + TEAM + ID]], FULL[S[me + TEAM + MON + ID]]];
    let most = -1, best = 0;
    for (let y = 0; y <= H - e.n; y++) for (let x = 0; x <= W - e.n; x++) {
      let good = 0;
      for (let i = 0; i < e.n * e.n; i++) { const g = S[(y + Math.floor(i / e.n)) * W + x + (i % e.n)] & 7; if (g >= BERRY || p[g] || q[g]) good++; }
      if (good > most) { most = good; best = 0; }
      if (good === most) from[best++] = y * W + x;
    }
    const at = from[some(best)];
    for (let i = 0; i < e.n * e.n; i++) hit[at + Math.floor(i / e.n) * W + (i % e.n)] = 128;
  }
  remove();
}
function run(effects, mon, used) {
  for (const e of effects) {
    if (S[WINNER] >= 0) return;
    switch (e.kind) {
      case 'hit': {
        let power = e.hit + (e.grow ? e.grow * used : 0) + (e.plus ? S[me + SHIELD] : 0);
        if (e.feast) { power += e.feast * chargeOf(foe); drain('all'); }
        for (let i = 0; i < e.times && S[WINNER] < 0; i++) { strike(power, e.pierce); if (e.leech) mend(e.leech); }
        break;
      }
      case 'self': hurt(me, e.self, false, true); break;
      case 'blast': blast(e.blast); break;
      case 'burn': S[foe + BURN] = S[foe + BURNING] ? Math.max(S[foe + BURN], e.burn) : e.burn; S[foe + BURNING] = Math.min(9, S[foe + BURNING] + e.turns); break;
      case 'heal': mend(e.heal); break;
      case 'max': S[me + MAX] += e.max; S[me + HP] += e.max; made[HEALED] += e.max; break;
      case 'shield': { const more = Math.min(e.shield, MAX_SHIELD - S[me + SHIELD]); S[me + SHIELD] += more; made[WALL] += more; break; }
      case 'payback': { const n = Math.min(e.payback, S[me + HURT]); S[me + HURT] -= n; mend(n); if (n) strike(n); break; }
      case 'rewind': { const n = S[me + PAST]; mend((n ? S[me + PAST + 1 + Math.max(0, n - 1 - e.rewind)] : 0) - S[me + HP]); break; }
      case 'clear': clear(e); break;
      case 'paint': { const to = e.paint === '*' ? RAINBOW : COLOURS.indexOf(e.paint), n = choose(e.n, (c) => (c & 7) !== to && c !== RAINBOW); for (let i = 0; i < n; i++) S[from[i]] = to; settle(); break; }
      case 'freeze': { const n = choose(e.freeze, unfrozen); for (let i = 0; i < n; i++) S[from[i]] += ICE; S[COLD] = foe === SEATS ? 0 : 1; break; }
      case 'double': S[me + DOUBLE] = 1; break;
      case 'steal': { const n = e.steal === 'all' ? S[foe + BERRIES] : Math.min(e.steal, S[foe + BERRIES]); S[foe + BERRIES] -= n; S[me + BERRIES] += n; break; }
      case 'drain': drain(e.drain); break;
      case 'slow': S[foe + SLOW] += e.slow; break;
      case 'hold': S[foe + HELD] = Math.min(3, S[foe + HELD] + e.hold); break;
      case 'swaps': S[LEFT] += e.swaps; break;
      case 'haste': S[me + HASTE] = Math.min(6, S[me + HASTE] + e.haste); break;
      case 'again': if (!S[EXTRA]) S[me + AGAIN] = 1; break;
      case 'next': S[me + NEXT] += e.next; break;
      case 'rage': S[me + RAGE] += e.rage; break;
      case 'fill': { const full = FULL[S[mon + ID]]; for (let g = 0; g < BERRY; g++) S[mon + CHARGE + g] = Math.max(S[mon + CHARGE + g], full[g]); break; }
      case 'charge': for (let m = me + TEAM; m < me + SEAT; m += MON) for (let i = 0; i < e.charge; i++) S[m + CHARGE + lacking(m)]++; break;
      case 'echo': if (S[LAST] >= 0) run(DOES[S[LAST]][S[LAST + 1]][S[LAST + 2]], mon, S[LAST + 3]); break;
      default: // 'repeat' is in DOES already
    }
  }
}

/** The colour that monster lacks the most. */
function lacking(m) { const full = FULL[S[m + ID]]; let low = -1; for (let g = 0; g < BERRY; g++) if (full[g] && (low < 0 || S[m + CHARGE + g] / full[g] < S[m + CHARGE + low] / full[low])) low = g; return low; }
/** Would nothing at all happen? */
function idle(effects) {
  for (const e of effects) {
    if (e.kind === 'payback' ? S[me + HURT] > 0 : e.kind === 'echo' ? S[LAST] >= 0 : e.kind === 'heal' ? S[me + HP] < S[me + MAX]
      : e.kind === 'burn' ? S[foe + BURNING] < 9 || S[foe + BURN] < e.burn : e.kind === 'slow' ? S[foe + SLOW] <= (S[foe + HASTE] ? 1 : 0) : e.kind === 'again' ? !S[EXTRA] && !S[me + AGAIN] : true) return false;
  }
  return true;
}
const pays = (o, m, k) => { const at = o + TEAM + m * MON, cost = COST[S[at + ID]][k]; for (let g = 0; g < BERRY; g++) if (S[at + CHARGE + g] < cost[g]) return false; return true; };
function canFire(m, k) {
  return !S[me + HELD] && pays(me, m, k) && !idle(DOES[S[me + TEAM + m * MON + ID]][k][0]);
}
/** Is there anything that four berries can do for this monster? */
const canGrow = (m) => (S[LEFT] > 0 || FREE[S[ARENA]]) && S[me + BERRIES] >= EVOLVE_COST && (S[me + TEAM + m * MON + EVOLVED] < 2 || !idle(GIVES[S[ARENA]]));
const free = (a, b) => S[a] !== S[b] && S[a] < ICE && S[b] < ICE;
/** Does cell i, holding c, take part in a line? */
function lines(i, c) {
  for (let g = c === RAINBOW ? 0 : c; g < RAINBOW; g++) {
    const x = i % W;
    let n = 1;
    for (let j = i - 1, k = x; k > 0; k--, j--) { const d = S[j] & 7; if (d !== g && d !== RAINBOW) break; n++; }
    for (let j = i + 1, k = x + 1; k < W; k++, j++) { const d = S[j] & 7; if (d !== g && d !== RAINBOW) break; n++; }
    if (n > 2) return true;
    n = 1;
    for (let j = i - W; j >= 0; j -= W) { const d = S[j] & 7; if (d !== g && d !== RAINBOW) break; n++; }
    for (let j = i + W; j < CELLS; j += W) { const d = S[j] & 7; if (d !== g && d !== RAINBOW) break; n++; }
    if (n > 2) return true;
    if (c !== RAINBOW) break;
  }
  return false;
}
function anyMatch(least = 1) {
  let n = 0;
  for (const [a, b] of PAIRS) {
    if (!free(a, b)) continue;
    const p = S[a], q = S[b];
    S[a] = q; S[b] = p;
    if (lines(a, q) || lines(b, p)) n++;
    S[a] = p; S[b] = q;
    if (n >= least) return true;
  }
  return false;
}
function dead() {
  if (anyMatch()) return false;
  for (const [a, b] of PAIRS) {
    if (!free(a, b)) continue;
    const p = S[a], q = S[b];
    S[a] = q; S[b] = p;
    const hope = anyMatch();
    S[a] = p; S[b] = q;
    if (hope) return false;
  }
  return true;
}
function newBoard() {
  do {
    for (let i = 0; i < CELLS; i++) do S[i] = fresh(); while ((i % W > 1 && S[i - 1] === S[i] && S[i - 2] === S[i]) || (i >= 2 * W && S[i - W] === S[i] && S[i - 2 * W] === S[i]));
  } while (!anyMatch(4));
}
function thaw() { S[COLD] = -1; for (let i = 0; i < CELLS; i++) S[i] &= 7; }

function begin(seat, again) {
  const p = seatAt(seat), n = Math.min(S[p + PAST], 4);
  S[TURN] = seat;
  S[TURNS]++; S[FRESH] = 1; S[DEALT] = 0; S[EXTRA] = again ? 1 : 0;
  if (!again) S[REST] = 0;
  if (RACES[S[ARENA]]?.by === BURST) S[RACE] = S[RACE + 1] = 0;
  S[LEFT] = Math.max(1, SWAPS - S[p + SLOW] + (S[p + HASTE] ? 1 : 0));
  S[p + SLOW] = 0;
  if (S[p + HASTE]) S[p + HASTE]--;
  if (S[p + PAST] === 5) for (let i = 1; i < 5; i++) S[p + PAST + i] = S[p + PAST + i + 1];
  S[p + PAST + 1 + n] = S[p + HP];
  S[p + PAST] = n + 1;
  S[seatAt(1 - seat) + HURT] = 0;
  if (S[p + BURNING]) { S[p + BURNING]--; hurt(p, S[p + BURN]); }
}
function pass() {
  const again = S[me + AGAIN] > 0;
  S[me + DOUBLE] = 0;
  for (let m = me + TEAM; m < me + SEAT; m += MON) { const full = FULL[S[m + ID]], most = KEEPS[S[ARENA]]; for (let g = 0; g < BERRY; g++) if (S[m + CHARGE + g] > most * full[g]) S[m + CHARGE + g] = most * full[g]; } // full is full
  if (S[me + HELD]) S[me + HELD]--;
  if (again) S[me + AGAIN]--;
  if (S[COLD] === S[TURN]) thaw();
  begin(again ? S[TURN] : 1 - S[TURN], again);
  rise();
}
/** What its last form brings. Whoever calls this has to settle the gems. */
function tick(mon) { quiet = settling = true; run(EACH[S[mon + ID]], mon, 0); quiet = settling = false; }
/** What the last forms of whoever's turn begins bring. */
function rise() {
  me = seatAt(S[TURN]); foe = seatAt(1 - S[TURN]);
  if (S[WINNER] >= 0 || (S[me + TEAM + EVOLVED] < 2 && S[me + TEAM + MON + EVOLVED] < 2)) return;
  const r = RACES[S[ARENA]], before = r ? made[r.by] : 0;
  for (let m = me + TEAM; m < me + SEAT; m += MON) if (S[m + EVOLVED] > 1 && S[WINNER] < 0) tick(m);
  settle();
  race(before, S[TURN]);
  if (S[WINNER] < 0 && !blind && dead()) renew();
}
/** No match is possible with two swaps. */
function renew() {
  const ice = S.slice(0, CELLS);
  for (let i = 0; i < CELLS; i++) S[i] &= 7;
  if (dead()) newBoard(); else for (let i = 0; i < CELLS; i++) S[i] = ice[i];
  thaw();
}
/** Adds what `seat` has done since `before` to the race of the arena. The first to have enough gets the prize, and what that brings does not count. */
function race(before, seat) {
  const r = RACES[S[ARENA]];
  if (!r || S[REST] || S[WINNER] >= 0 || made[r.by] <= before) return;
  S[RACE + seat] += made[r.by] - before;
  if (S[RACE + seat] < r.n) return;
  S[RACE] = S[RACE + 1] = 0; S[REST] = 1;
  made[WON]++;
  settling = true;
  run(r.prize, 0, 0);
  settling = false;
  settle();
}
function done(before) {
  race(before, S[TURN]);
  if (S[WINNER] < 0 && !blind && dead()) renew();
  if (S[WINNER] < 0 && S[LEFT] === 0 && !canFire(0, 0) && !canFire(0, 1) && !canFire(1, 0) && !canFire(1, 1) && !(FREE[S[ARENA]] && (canGrow(0) || canGrow(1)))) pass();
}

/** Changes the state as the rules would. Only for actions that are allowed. */
export function imagine(state, n) {
  S = state; me = seatAt(S[TURN]); foe = seatAt(1 - S[TURN]); bonus = -1;
  if (n === END) { pass(); return; }
  const r = RACES[S[ARENA]], before = r ? made[r.by] : 0;
  if (n < FIRE) {
    const [a, b] = PAIRS[n], c = S[a];
    S[LEFT]--; S[a] = S[b]; S[b] = c;
    settle();
  } else if (n < GROW) {
    const k = (n - FIRE) & 1, mon = me + TEAM + ((n - FIRE) >> 1) * MON, id = S[mon + ID], evolved = S[mon + EVOLVED], used = S[mon + USED], cost = COST[id][k], effects = DOES[id][k][evolved];
    for (let g = 0; g < BERRY; g++) S[mon + CHARGE + g] -= cost[g];
    if (effects.some((e) => e.hit || e.payback || e.kind === 'echo')) made[ATTACKS]++;
    run(effects, mon, used);
    if (effects.some((e) => e.grow)) S[mon + USED]++;
    if (effects.some((e) => e.hit)) { S[LAST] = id; S[LAST + 1] = k; S[LAST + 2] = evolved; S[LAST + 3] = used; }
  } else {
    const mon = me + TEAM + (n - GROW) * MON;
    if (!FREE[S[ARENA]]) S[LEFT]--;
    S[me + BERRIES] -= EVOLVE_COST; made[FRUIT]++;
    if (S[mon + EVOLVED] > 1) { reward(); settle(); }
    else if (S[mon + EVOLVED]) { S[mon + EVOLVED] = 2; reward(); if (S[WINNER] < 0) tick(mon); settle(); }
    else { S[mon + EVOLVED] = 1; run(GROWS[S[mon + ID]], mon, 0); }
  }
  done(before);
}

/** Where an imagined state is not what the real rules made of it, or null. */
export function differs(imagined, s) {
  const real = see(s), at = real.findIndex((x, i) => x !== imagined[i] && i < STYLE);
  return at < 0 ? null : { at, real: real[at], imagined: imagined[at] };
}
/** Numbers of all actions that are allowed. */
export function allowed(state) {
  S = state; me = seatAt(S[TURN]); foe = seatAt(1 - S[TURN]);
  if (S[WINNER] >= 0) return [];
  const list = [];
  if (S[LEFT] > 0) PAIRS.forEach(([a, b], n) => { if (free(a, b)) list.push(n); });
  for (let n = 0; n < 4; n++) if (canFire(n >> 1, n & 1)) list.push(FIRE + n);
  for (let m = 0; m < 2; m++) if (canGrow(m)) list.push(GROW + m);
  list.push(END);
  return list;
}

// ---------------------------------------------------------------- what a state promises

const total = (list, f) => list.reduce((n, e) => n + (f(e) || 0), 0);
/** By monster, move and form: the numbers that decide how much one turn can do. */
const FORM = DOES.map((moves) => moves.map((forms) => forms.map((does) => ({
  hits: total(does, (e) => e.hit && e.times), raw: total(does, (e) => e.hit && e.hit * e.times), plus: total(does, (e) => e.plus && e.times), grow: total(does, (e) => e.grow && e.grow * e.times),
  feast: total(does, (e) => e.feast), pierce: does.some((e) => e.pierce), shield: total(does, (e) => e.shield), next: total(does, (e) => e.next), payback: total(does, (e) => e.payback), echo: does.some((e) => e.kind === 'echo'),
}))));

const ways = [new Int32Array(26), new Int32Array(26)], uses = new Int32Array(4), forms = [null, null, null, null];
/** How often a monster can pay for its quick move next to 0, 1, 2 … big ones. Returns how many such ways there are. */
function options(m, out) {
  const [quick, big] = COST[S[m + ID]];
  for (let n = 0; n < 12; n++) {
    let most = 99;
    for (let g = 0; g < BERRY; g++) { const left = S[m + CHARGE + g] - n * big[g]; if (left < 0) return n; if (quick[g]) most = Math.min(most, Math.floor(left / quick[g])); }
    out[n] = most;
  }
  return 12;
}
const single = (f, used, rage, shield) => f.raw + f.hits * rage + f.plus * shield + f.grow * used;
let power = 0, volley = 0, walls = 0; // the most damage, attacks and shield that `leftOf` has found for one turn
/** The health q would have left if p used everything it has stored in one turn, in the best order. Below zero: more than enough. */
function leftOf(p, q) {
  const seat = p === SEATS ? 0 : 1, first = S[TURN] !== seat || S[FRESH] ? FIRST_STRIKE : 0, r = RACES[S[ARENA]], room = MAX_SHIELD - S[p + SHIELD];
  power = volley = walls = 0;
  const a = p + TEAM, b = a + MON, na = options(a, ways[0]), nb = options(b, ways[1]), rage = S[p + RAGE], moon = S[TURNS] + (S[TURN] === (p === SEATS ? 0 : 1) ? 0 : 1) >= RED_MOON ? 2 : 1;
  for (let k = 0; k < 2; k++) { forms[k] = FORM[S[a + ID]][k][S[a + EVOLVED]]; forms[2 + k] = FORM[S[b + ID]][k][S[b + EVOLVED]]; }
  let least = S[q + HP];
  for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) {
    uses[0] = ways[0][i]; uses[1] = i; uses[2] = ways[1][j]; uses[3] = j;
    let shield = S[p + SHIELD], pool = S[p + NEXT], top = null, attacks = 0;
    for (let x = 0; x < 4; x++) if (uses[x]) { const f = forms[x]; shield += uses[x] * f.shield; if (!f.hits) pool += uses[x] * f.next; else if (!top || f.hits > top.hits) top = f; }
    const more = Math.min(room, shield - S[p + SHIELD]);
    shield = Math.min(MAX_SHIELD, shield);
    let blow = 0, sharp = 0, best = 0, tops = 0; // through the shield or not, the strongest single attack, how many attacks have the most hits
    for (let x = 0; x < 4; x++) if (uses[x]) {
      const f = forms[x], n = uses[x], used = S[(x < 2 ? a : b) + USED];
      if (f.hits) {
        const one = single(f, used, rage, shield), all = n * one + (f.grow * n * (n - 1)) / 2 + f.feast * chargeOf(q);
        if (f.pierce) sharp += all; else blow += all;
        best = Math.max(best, one);
        attacks += n;
        if (f === top) tops = n;
      } else if (f.payback && S[p + HURT]) { blow += Math.min(f.payback, S[p + HURT]) + rage; attacks++; }
    }
    if (top) { if (top.pierce) sharp += pool * top.hits; else blow += pool * top.hits; }
    for (let x = 0; x < 4; x++) if (uses[x]) {
      const f = forms[x], n = uses[x];
      if (f.hits && f.next) { const good = f === top ? 0 : Math.min(n, tops); blow += f.next * (good * top.hits + Math.max(0, n - good - (good ? 0 : 1)) * f.hits); }
      if (f.echo && (best || S[LAST] >= 0)) { blow += n * (best || single(FORM[S[LAST]][S[LAST + 1]][S[LAST + 2]], S[LAST + 3], rage, shield)); attacks += n; }
    }
    if (attacks) blow += first;
    power = Math.max(power, (blow + sharp) * moon); volley = Math.max(volley, attacks); walls = Math.max(walls, more);
    if (r?.blast && !(S[REST] && S[TURN] === seat)) { const have = S[RACE + seat] + (r.by === ATTACKS ? attacks : r.by === WALL ? more : 0); if (have >= r.n) blow += r.blast / moon; } // the prize of the race
    least = Math.min(least, S[q + HP] - sharp * moon - Math.max(0, blow * moon - S[q + SHIELD]));
  }
  return least;
}

// The board as bits, for looking at swaps: where gems of a kind (or rainbow gems) are in each row and in each column.
const rows = new Int32Array(8 * H), columns = new Int32Array(8 * W);
const FROM = Int32Array.from(PAIRS, ([a]) => a), TO = Int32Array.from(PAIRS, ([, b]) => b);
/** RUN[bits * 8 + i]: how many bits in a row are set around bit i, itself included. */
const RUN = Uint8Array.from({ length: 1024 }, (_, n) => { const bits = n >> 3; let a = n & 7, b = a + 1; if (!((bits >> a) & 1)) return 0; while (a > 0 && (bits >> (a - 1)) & 1) a--; while ((bits >> b) & 1) b++; return b - a; });
const together = (p, q) => (p > 2 ? (q > 2 ? p + q - 1 : p) : q > 2 ? q : 0); // gems that match in one line and in the one across
function lay(i, c, there) { // puts a gem into the bits, or takes it out
  const y = Math.floor(i / W), x = i - y * W;
  if (c === UNKNOWN) return;
  for (let g = c === RAINBOW ? 0 : c; g < RAINBOW; g++) {
    if (there) { rows[g * H + y] |= 1 << x; columns[g * W + x] |= 1 << y; } else { rows[g * H + y] &= ~(1 << x); columns[g * W + x] &= ~(1 << y); }
    if (c !== RAINBOW) return;
  }
}
const ROW = Uint8Array.from({ length: CELLS }, (_, i) => Math.floor(i / W)), COLUMN = Uint8Array.from({ length: CELLS }, (_, i) => i % W);
function spread() {
  rows.fill(0); columns.fill(0);
  for (let i = 0; i < CELLS; i++) { const c = S[i] & 7; if (c < RAINBOW) { rows[c * H + ROW[i]] |= 1 << COLUMN[i]; columns[c * W + COLUMN[i]] |= 1 << ROW[i]; } else lay(i, c, true); }
}
/** How many gems would match around cell i if gem c came there from its neighbour, whose place then takes gem d. */
function lined(i, from, c, d) {
  const y = ROW[i], x = COLUMN[i], off = from - i;
  let row = rows[c * H + y] | (1 << x), column = columns[c * W + x] | (1 << y);
  if (d !== RAINBOW) { if (off === 1 || off === -1) row &= ~(1 << (x + off)); else column &= ~(1 << (off > 0 ? y + 1 : y - 1)); }
  return together(RUN[row * 8 + x], RUN[column * 8 + y]);
}
const offered = new Int32Array(8), offeredFor = new Int32Array(CELLS).fill(-1);
/** The largest match of every kind that one swap can make. */
function offers() {
  let i = 0;
  while (i < CELLS && S[i] === offeredFor[i]) i++;
  if (i === CELLS) return; // the same board as last time
  for (i = 0; i < CELLS; i++) offeredFor[i] = S[i];
  spread();
  offered.fill(0);
  for (let n = 0; n < FIRE; n++) {
    const a = FROM[n], b = TO[n], p = S[a], q = S[b];
    if (p === q || p >= ICE || q >= ICE) continue;
    if (q < RAINBOW) { const k = lined(a, b, q, p); if (k > offered[q]) offered[q] = k; }
    if (p < RAINBOW) { const k = lined(b, a, p, q); if (k > offered[p]) offered[p] = k; }
  }
}

// ---------------------------------------------------------------- the net: how likely is it that whoever's turn it is wins?

const SLOT = []; // one number for every colour of every monster
let slots = 0;
for (const full of FULL) SLOT.push(full.map((n) => (n ? slots++ : -1)));
const RACING = 24, STYLED = RACING + 3 * ARENA_IDS.length, PLAIN = STYLED + COUNTED.length, BY_ID = 6, BY_SLOT = 4, SIDE = PLAIN + BY_ID * IDS.length + BY_SLOT * slots, SHARED = 13 + ARENA_IDS.length;
export const INPUTS = 2 * SIDE + SHARED;
const input = new Float32Array(INPUTS);
const put = (i, v) => { input[i] = v; };

/** What the net gets to see of a state. */
function features() {
  input.fill(0);
  offers();
  const mine = seatAt(S[TURN]), theirs = seatAt(1 - S[TURN]);
  for (let side = 0; side < 2; side++) {
    const p = side ? theirs : mine, q = side ? mine : theirs, o = side * SIDE, left = leftOf(p, q) / 100, health = S[q + HP] / 100;
    put(o, S[p + HP] / 100); put(o + 1, (S[p + HP] + S[p + SHIELD]) / 100); put(o + 2, S[p + SHIELD] / 50); put(o + 3, Math.min(1, S[p + BERRIES] / EVOLVE_COST)); put(o + 4, Math.min(3, S[p + BERRIES] / EVOLVE_COST));
    put(o + 5, Math.min(4, S[p + NEXT] / 12)); put(o + 6, S[p + RAGE] / 3); put(o + 7, (S[p + BURNING] * S[p + BURN]) / 15); put(o + 8, Math.min(3, S[p + SLOW])); put(o + 9, S[p + HASTE] / 2); put(o + 10, S[p + HELD] / 2);
    put(o + 11, Math.min(3, S[p + AGAIN])); put(o + 12, S[p + DOUBLE]); put(o + 13, (S[p + MAX] - S[p + HP]) / 50); put(o + 14, Math.min(1, S[p + HURT] / 11));
    put(o + 15, Math.min(1.5, health - left)); put(o + 16, Math.max(-0.5, left)); put(o + 17, left <= 0 ? 1 : 0); put(o + 18, Math.max(0, Math.min(1, 1 - left / 0.4))); put(o + 19, left <= 0 && S[p + HELD] < (side ? 2 : 1) ? 1 : 0);
    put(o + 20, Math.max(0, 1 - S[p + HP] / 50)); put(o + 21, Math.max(0, S[p + PAST + Math.max(1, S[p + PAST] - 3)] - S[p + HP]) / 50);
    const seat = p === SEATS ? 0 : 1, r = RACES[S[ARENA]];
    if (S[STYLE + seat]) put(o + STYLED + S[STYLE + seat] - 1, 1);
    if (r && !(S[REST] && S[TURN] === seat)) { // how far this side is, how much of the second half of the way that is, and whether one good turn can be enough
      const have = S[RACE + seat], part = r.by === BURST ? power / r.n : have / r.n, one = r.by === ATTACKS ? volley : r.by === FRUIT ? S[p + BERRIES] / EVOLVE_COST : r.by === BURST ? power : r.by === GATHERED ? 9 : r.by === WALL ? walls : r.by === LARGE ? 1 : 10, j = o + RACING + 3 * S[ARENA];
      put(j, Math.min(1.5, part)); put(j + 1, Math.max(0, Math.min(1.5, 2 * part - 1))); put(j + 2, have + one >= r.n ? 1 : 0);
    }
    put(o + 23, S[p + TEAM + EVOLVED] || S[p + TEAM + MON + EVOLVED] ? Math.min(3, Math.floor(S[p + BERRIES] / EVOLVE_COST)) : 0);
    for (let m = p + TEAM; m < p + SEAT; m += MON) {
      const id = S[m + ID], full = FULL[id], i = o + PLAIN + BY_ID * id;
      put(i, 1); put(i + 1, S[m + EVOLVED] ? 1 : 0); put(i + 5, S[m + EVOLVED] > 1 ? 1 : 0); put(i + 2, Math.min(4, S[m + USED] / 4));
      let sets = 9;
      for (let g = 0; g < BERRY; g++) if (full[g]) {
        const part = S[m + CHARGE + g] / full[g], j = o + PLAIN + BY_ID * IDS.length + BY_SLOT * SLOT[id][g];
        sets = Math.min(sets, part);
        put(j, Math.min(1, part)); put(j + 1, Math.min(4, part)); put(j + 2, offered[g] / 3); put(j + 3, offered[g] > 3 ? 1 : 0);
      }
      put(i + 3, Math.min(1, sets)); put(i + 4, Math.min(4, sets));
    }
  }
  const o = 2 * SIDE;
  put(o, 1); put(o + 1, Math.min(1.5, S[TURNS] / RED_MOON)); put(o + 2, S[TURNS] >= RED_MOON - 1 ? 1 : 0); put(o + 3 + Math.min(4, S[LEFT]), 1); put(o + 8, offered[BERRY] / 3); put(o + 9, offered[BERRY] > 3 ? 1 : 0); put(o + 10, Math.max(0, S[LEFT] - 3) / 2);
  let most = 0;
  for (let g = 0; g <= BERRY; g++) most = Math.max(most, offered[g]);
  put(o + 12, most >= REWARD_FROM ? 1 : 0); put(o + 13 + S[ARENA], 1);
}

const FIRST = 48, SECOND = 24;
export const WEIGHTS = INPUTS * FIRST + FIRST + FIRST * SECOND + SECOND + SECOND + 1;
const h1 = new Float32Array(FIRST), h2 = new Float32Array(SECOND);
const W2 = INPUTS * FIRST, B2 = W2 + FIRST * SECOND, W3 = B2 + SECOND, B1 = W3 + SECOND + 1; // where the parts of the net begin
export function newNet(random) {
  const net = new Float32Array(WEIGHTS), some1 = (n) => ((random() + random() + random() - 1.5) * 1.4) / Math.sqrt(n);
  for (let i = 0; i < W2; i++) net[i] = some1(24);
  for (let i = W2; i < B2; i++) net[i] = some1(FIRST / 2);
  for (let i = W3; i < W3 + SECOND; i++) net[i] = some1(SECOND / 2);
  return net;
}
/** The second half of the way through the net, from h1 on. */
function second(net) {
  for (let k = 0; k < SECOND; k++) h2[k] = net[B2 + k];
  for (let j = 0; j < FIRST; j++) { const v = h1[j]; if (v <= 0) { h1[j] = 0; continue; } const row = W2 + j * SECOND; for (let k = 0; k < SECOND; k++) h2[k] += v * net[row + k]; }
  let out = net[W3 + SECOND];
  for (let k = 0; k < SECOND; k++) if (h2[k] > 0) out += h2[k] * net[W3 + k]; else h2[k] = 0;
  return out;
}
/** Two states in a row have most inputs in common. So the first layer is kept, for either seat to move, and only what has changed is added. */
const last = [0, 1].map(() => ({ net: null, age: 0, input: new Float32Array(INPUTS), h1: new Float32Array(FIRST) }));
function forward(net) {
  const old = last[S[TURN]], sum = old.h1, was = old.input;
  if (old.net !== net || old.age++ > 5000) { old.net = net; old.age = 0; was.fill(0); for (let j = 0; j < FIRST; j++) sum[j] = net[B1 + j]; }
  for (let i = 0; i < INPUTS; i++) if (input[i] !== was[i]) { const v = input[i] - was[i], row = i * FIRST; was[i] = input[i]; for (let j = 0; j < FIRST; j++) sum[j] += v * net[row + j]; }
  h1.set(sum);
  return second(net);
}
const squash = (x) => 1 / (1 + Math.exp(-x));
/** The chance to win for whoever's turn it is. */
export function judge(state, net) {
  S = state;
  if (S[WINNER] >= 0) return S[WINNER] === S[TURN] ? 1 : 0;
  features();
  return squash(forward(net));
}

/** A state to learn from, and after it, in thousandths, how likely the one to move is to win as far as one knew later, and whether it did. */
export const ROWS = LENGTH + 2;
const rowOf = (state) => { const row = new Int16Array(ROWS); row.set(state); return row; };
/**
 * What a state was worth: partly what came of it in the end, partly how good the states after it were, the next one most (`trust` for every turn
 * further on). The result alone is mostly luck. `values`: how good every state looked for seat 0.
 */
function judged(list, winner, values = null, trust = 0.8) {
  let later = winner === 0 ? 1 : 0;
  for (let i = list.length - 1; i >= 0; i--) {
    const row = list[i];
    row[LENGTH] = Math.round(1000 * (row[TURN] === 0 ? later : 1 - later)); row[LENGTH + 1] = row[TURN] === winner ? 1000 : 0;
    if (values) later = trust * later + (1 - trust) * values[i];
  }
  return list;
}
/** The start of every turn of a game that was played: `state` is how it began, `actions` are numbers. */
export function turnsOf(state, actions, winner) {
  const list = [];
  let turn = -1;
  for (const n of actions) { if (state[TURNS] !== turn) { turn = state[TURNS]; list.push(rowOf(state)); } imagine(state, n); }
  return judged(list, winner);
}
/** The same of a game against itself. Both sides think a little less than usual, try something else now and then, and half of them have only one aim. Nothing if it takes too long. */
export function practise(state, net, random) {
  const heat = [0, 1].map(() => (random() < 0.5 ? 0.02 : 0.2 * random())), styles = [0, 1].map(() => (random() < 0.5 ? 0 : 1 + Math.floor(random() * COUNTED.length))), list = [], values = [], now = new Int32Array(LENGTH);
  let turn = -1;
  while (state[WINNER] < 0) {
    if (state[TURNS] !== turn) {
      turn = state[TURNS];
      if (turn > 90) return [];
      const known = random() < 0.5 ? 0 : 1, row = rowOf(state); // the net learns what it is like to know how one side plays, and not the other
      row[STYLE + known] = styles[known]; row[STYLE + 1 - known] = 0;
      list.push(row);
      now.set(row.subarray(0, LENGTH));
      const p = judge(now, net);
      values.push(row[TURN] === 0 ? p : 1 - p);
    }
    imagine(state, think(state, net, random, { width: 6, tries: 2, heat: heat[state[TURN]], style: styles[state[TURN]] }));
  }
  return judged(list, state[WINNER], values);
}

/**
 * Teaches the net with many such rows, one after the other in one array. Changes the net and returns how far off its guesses are on average
 * (log loss) after each pass, for the states it does not learn from: every twentieth.
 */
export function learn(net, rows, { passes = 3, rate = 0.002, random, batch = 128 } = {}) {
  const n = rows.length / ROWS, work = new Int32Array(LENGTH), at = new Int32Array(INPUTS), slope = new Float32Array(WEIGHTS), mean = new Float32Array(WEIGHTS), size = new Float32Array(WEIGHTS), d2 = new Float32Array(SECOND), d1 = new Float32Array(FIRST);
  const hoped = (i) => rows[i * ROWS + LENGTH] / 1000, won = (i) => rows[i * ROWS + LENGTH + 1] > 500;
  const show = (i) => {
    work.set(rows.subarray(i * ROWS, i * ROWS + LENGTH)); S = work;
    features();
    for (let j = 0; j < FIRST; j++) h1[j] = net[B1 + j];
    count = 0;
    for (let x = 0; x < INPUTS; x++) if (input[x]) { const v = input[x], row = x * FIRST; at[count++] = x; for (let j = 0; j < FIRST; j++) h1[j] += v * net[row + j]; }
    return squash(second(net));
  };
  const order = Uint32Array.from({ length: n }, (_, i) => i).filter((i) => i % 20), tested = [];
  let step = 0, count = 0;
  last[0].net = last[1].net = null;
  for (let pass = 0; pass < passes; pass++) {
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    for (let b = 0; b + batch <= order.length; b += batch) {
      for (let x = b; x < b + batch; x++) {
        const off = show(order[x]) - hoped(order[x]);
        slope[W3 + SECOND] += off;
        for (let k = 0; k < SECOND; k++) { d2[k] = h2[k] > 0 ? off * net[W3 + k] : 0; slope[W3 + k] += off * h2[k]; slope[B2 + k] += d2[k]; }
        for (let j = 0; j < FIRST; j++) {
          d1[j] = 0;
          if (h1[j] <= 0) continue;
          const row = W2 + j * SECOND, v = h1[j];
          let d = 0;
          for (let k = 0; k < SECOND; k++) if (d2[k]) { d += d2[k] * net[row + k]; slope[row + k] += d2[k] * v; }
          d1[j] = d; slope[B1 + j] += d;
        }
        for (let i = 0; i < count; i++) { const v = input[at[i]], row = at[i] * FIRST; for (let j = 0; j < FIRST; j++) slope[row + j] += d1[j] * v; }
      }
      step++;
      const now = rate * Math.min(1, step / 200) * (1 - (0.95 * step * batch) / (passes * order.length)), fix1 = 1 - 0.9 ** step, fix2 = 1 - 0.999 ** step;
      for (let i = 0; i < WEIGHTS; i++) {
        const g = slope[i] / batch;
        mean[i] += 0.1 * (g - mean[i]); size[i] += 0.001 * (g * g - size[i]);
        net[i] -= now * ((mean[i] / fix1) / (Math.sqrt(size[i] / fix2) + 1e-7) + 0.002 * net[i]);
        slope[i] = 0;
      }
    }
    let loss = 0, m = 0;
    for (let i = 0; i < n; i += 20) { const p = Math.min(0.9999, Math.max(0.0001, show(i))); loss -= Math.log(won(i) ? p : 1 - p); m++; }
    tested.push(loss / m);
  }
  return tested;
}

// ---------------------------------------------------------------- choosing an action

const worth = new Float32Array(8 * 16); // what n gems of a kind are worth now: [kind * 16 + n]
const dream = new Int32Array(LENGTH), trial = new Int32Array(LENGTH), spare = new Int32Array(LENGTH);
const logit = (p) => Math.log((p + 1e-3) / (1 + 1e-3 - p));
/** What the reward of the arena would change. Gems that match anything are for the next swap, if there is one: what they bring cannot be read off a state. */
function prizeOf(state, seat, judged, now) {
  const gives = GIVES[state[ARENA]], [e] = gives;
  S = state; me = seatAt(seat); foe = seatAt(1 - seat);
  if (idle(gives)) return 0;
  if (e.paint) return S[LEFT] > 1 ? 0.25 : 0.03;
  S = spare;
  spare.set(trial);
  const r = RACES[S[ARENA]], before = r ? made[r.by] : 0;
  if (!e.slow) { run(gives, 0, 0); if (!state[REST]) race(before, seat); } else if (trial[TURN] !== seat) spare[LEFT] = Math.max(1, spare[LEFT] - e.slow); // that turn has begun already
  if (spare[WINNER] >= 0) return 3;
  return Math.max(0, judged(spare) - now);
}
/** What one more step in the race would change, as the net sees it. The last one brings the prize, and that is worth more than the step before it. */
function progress(judged, now, seat, r) {
  const at = RACE + seat, was = trial[at];
  trial[at] = Math.min(r.n - 1, was + 1);
  const more = Math.max(0, judged() - now);
  trial[at] = was;
  return was + 1 < r.n ? more : Math.max(0.15, 2 * more);
}
/** What more gems of each kind would change for `seat`, as the net sees it: how much better things would look at the end of this turn. Whoever has one aim gives it extra weight. */
function price(state, seat, net, by, lean, likes) {
  const keeps = KEEPS[state[ARENA]], r = RACES[state[ARENA]], need = r?.by === GATHERED && !state[REST] ? r.n - state[RACE + seat] : 0;
  trial.set(state);
  if (by !== BURST) for (let m = seatAt(seat) + TEAM; m < seatAt(seat) + SEAT; m += MON) { const big = COST[state[m + ID]][1]; if (big.every((n, g) => state[m + CHARGE + g] >= keeps * n)) big.forEach((n, g) => { trial[m + CHARGE + g] -= n; }); } // whoever is full makes its move before the turn ends
  imagine(trial, END);
  const p = seatAt(seat), judged = (x = trial) => (x[TURN] === seat ? 1 : -1) * logit(judge(x, net)), now = trial[WINNER] < 0 ? judged() : 0, each = new Float32Array(BERRY + 1);
  if (trial[WINNER] < 0) for (let g = 0; g <= BERRY; g++) {
    const to = g === BERRY ? [p + BERRIES] : [p + TEAM, p + TEAM + MON].filter((m) => FULL[state[m + ID]][g]).map((m) => m + CHARGE + g);
    if (!to.length) continue;
    const was = to.map((i) => trial[i]);
    to.forEach((i, x) => { trial[i] = g === BERRY ? was[x] + 3 : Math.max(was[x], Math.min(was[x] + 3, keeps * FULL[state[i - CHARGE - g + ID]][g])); });
    each[g] = Math.max(0, (judged() - now) / 3);
    to.forEach((i, x) => { trial[i] = was[x]; });
  }
  let step = 0; // what any gem is worth for the race
  if (need > 1 && trial[WINNER] < 0) { const n = Math.min(3, need - 1); trial[RACE + seat] += n; step = Math.max(0, (judged() - now) / n); trial[RACE + seat] -= n; }
  step += likes + (by === GATHERED ? lean / WHOLE[GATHERED] : 0);
  if (by === FRUIT) each[BERRY] += lean / WHOLE[FRUIT] / EVOLVE_COST;
  let prize = trial[WINNER] < 0 ? prizeOf(state, seat, judged, now) : 0;
  if (by === HEALED || by === WALL) prize += (lean * total(GIVES[state[ARENA]], (e) => (by === WALL ? e.shield : e.heal))) / WHOLE[by];
  const big = (by === LARGE ? lean / WHOLE[LARGE] : 0) + (r?.by === LARGE && !state[REST] && trial[WINNER] < 0 ? progress(judged, now, seat, r) : 0);
  const wins = need ? Math.max(3 * step, 0.1 * total(r.prize, (e) => e.paint && e.n)) : 0; // rainbow gems for the next swap
  const falls = 0.01 + (1.5 * each.reduce((a, b) => a + b, 0)) / 6; // what comes down afterwards matches now and then
  S = state; me = seatAt(seat); foe = seatAt(1 - seat);
  const table = (extra) => { for (let g = 0; g <= BERRY; g++) for (let n = 3; n < 16; n++) worth[g * 16 + n] = each[g] * n * (1 + S[me + DOUBLE] + (g === HOME[S[ARENA]] ? 1 : 0)) + step * n + falls + (n > 3 ? extra : 0) + (n >= LARGE_FROM ? big : 0) + (n >= REWARD_FROM ? prize : 0) + (need && n >= need ? wins : 0); };
  table(0);
  spread();
  table(0.9 * nextSwap()); // four in a line bring one more swap
}
/** What swap n matches at once, in worth. The bits have to be up to date. */
function swapWorth(n) {
  const a = FROM[n], b = TO[n], p = S[a], q = S[b];
  let v = 0;
  if (p >= RAINBOW || q >= RAINBOW) {
    const wild = (i, from, d) => { let most = 0; for (let c = 0; c < RAINBOW; c++) most = Math.max(most, worth[c * 16 + lined(i, from, c, d)]); return most; };
    if (q === RAINBOW) v += wild(a, b, p);
    if (p === RAINBOW) v += wild(b, a, q);
  }
  if (q < RAINBOW) v += worth[q * 16 + lined(a, b, q, p)];
  if (p < RAINBOW) v += worth[p * 16 + lined(b, a, p, q)];
  return v;
}
const same = (n) => { const p = S[FROM[n]], q = S[TO[n]]; return p === q || p >= ICE || q >= ICE; }; // nothing to swap
const EVERY = Uint8Array.from({ length: FIRE }, (_, n) => n);
/** For every swap the ones whose match it can change: those in one row or column with it. */
const TOUCHED = PAIRS.map((pair) => Uint8Array.from(EVERY.filter((n) => PAIRS[n].some((i) => pair.some((j) => ROW[i] === ROW[j] || COLUMN[i] === COLUMN[j])))));
function nextSwap(among = EVERY) { let most = 0; for (let x = 0; x < among.length; x++) if (!same(among[x])) { const v = swapWorth(among[x]); if (v > most) most = v; } return most; }
function exchange(n) { // in the board and in the bits
  const a = FROM[n], b = TO[n], p = S[a], q = S[b];
  lay(a, p, false); lay(b, q, false); lay(a, q, true); lay(b, p, true);
  S[a] = q; S[b] = p;
}
const swapValue = new Float32Array(FIRE), keptBoard = new Int32Array(CELLS);
/** The most promising swaps, the best first: what they match, and what the next one can match then. `matching` says which of them match at once. */
const matching = new Uint8Array(FIRE);
function promising(width) {
  spread();
  const more = S[LEFT] > 1, usual = more ? 0.9 * nextSwap() : 0, list = [];
  for (let n = 0; n < FIRE; n++) {
    if (same(n)) continue;
    let v = swapWorth(n);
    matching[n] = v > 0 ? 1 : 0;
    if (more && v > 0) {
      for (let i = 0; i < CELLS; i++) keptBoard[i] = S[i];
      const p = S[FROM[n]];
      S[FROM[n]] = S[TO[n]]; S[TO[n]] = p;
      look();
      blind = true; fall(); blind = false;
      spread();
      v += Math.max(usual, nextSwap());
      for (let i = 0; i < CELLS; i++) S[i] = keptBoard[i];
      spread();
    } else if (more) { exchange(n); v = 0.97 * nextSwap(TOUCHED[n]); exchange(n); }
    swapValue[n] = v;
    if (v > 0) list.push(n);
  }
  return list.sort((x, y) => swapValue[y] - swapValue[x]).slice(0, width);
}

/** Uses the swaps that are left, each for the best match there is. */
function finish(state, seat) {
  for (let i = 0; i < 12 && state[WINNER] < 0 && state[TURN] === seat && state[LEFT] > 0; i++) {
    S = state;
    spread();
    let most = 0, best = -1;
    for (let n = 0; n < FIRE; n++) if (!same(n)) { const v = swapWorth(n); if (v > most) { most = v; best = n; } }
    if (best < 0) break;
    imagine(state, best);
  }
}
const choice = new Int32Array(LENGTH);
let gain = 0; // how much of its aim a player gets from the end of a turn, see `ending`
/**
 * How likely `seat` is to win when this turn ends now. Before that it still makes the moves that make it more likely: full monsters would lose
 * whatever they get next, and the first strike of every turn is only lost. `by`: its only aim or -1.
 */
function ending(state, seat, net, by, lean, least, quick) {
  const value = (x) => (x[WINNER] >= 0 ? +(x[WINNER] === seat) : x[TURN] === seat ? judge(x, net) : 1 - judge(x, net)), aims = by >= 0 && by !== BURST;
  const got = (x) => (aims ? made[by] + (by === FRUIT ? x[seatAt(seat) + BERRIES] / EVOLVE_COST : 0) : 0), before = got(state), counted = aims ? made[by] : 0;
  gain = 0;
  if (state[WINNER] >= 0 || state[TURN] !== seat) return value(state);
  choice.set(state);
  imagine(choice, END);
  let best = value(choice), top = aims ? logit(best) : best;
  const from = quick ? 1 : 0, step = quick ? 2 : 1;
  for (let depth = 0; depth < (quick ? 2 : 3); depth++) {
    let pick = -1;
    S = state; me = seatAt(seat); foe = seatAt(1 - seat);
    if (S[me + HELD]) break;
    if (by === BURST) leftOf(me, foe);
    const waits = by === BURST && S[DEALT] + power < least && !allFull(), start = aims ? made[by] : 0;
    for (let n = from; n < 4; n += step) {
      S = state; me = seatAt(seat); foe = seatAt(1 - seat);
      if (!canFire(n >> 1, n & 1) || (waits && spends(n >> 1, n & 1))) continue;
      choice.set(state);
      imagine(choice, FIRE + n);
      if (choice[WINNER] < 0 && choice[TURN] === seat) imagine(choice, END);
      const v = value(choice), more = got(choice) - before, w = aims ? logit(v) + (lean * more) / WHOLE[by] : v;
      if (aims) made[by] = start;
      if (w > top) { top = w; pick = n; best = v; gain = more; }
    }
    if (pick < 0) break;
    imagine(state, FIRE + pick);
    if (state[WINNER] >= 0 || state[TURN] !== seat) break;
  }
  if (aims) made[by] = counted;
  return best;
}
/** The next step of a blow that ends the game this turn, or -1. */
function blow(state, seat, chance) {
  if (S[me + HELD] || leftOf(me, foe) > 0) return -1;
  let best = -1, least = 1;
  for (let n = 0; n < 4; n++) {
    S = state; me = seatAt(seat); foe = seatAt(1 - seat);
    if (!canFire(n >> 1, n & 1)) continue;
    dream.set(state);
    dream[RNG] = chance;
    imagine(dream, FIRE + n);
    if (dream[WINNER] === seat) { best = n; break; }
    if (dream[WINNER] >= 0 || dream[TURN] !== seat) continue;
    const left = leftOf(seatAt(seat), seatAt(1 - seat));
    if (left < least) { least = left; best = n; }
  }
  S = state; me = seatAt(seat); foe = seatAt(1 - seat);
  return best < 0 ? -1 : FIRE + best;
}
/** Moves that change the board or how much this turn can do are due before the last swap. All others can wait until then. */
const early = (m, k) => { const at = me + TEAM + m * MON, does = (list) => list.some((e) => e.clear || e.paint || e.double || e.swaps || (e.echo && S[LAST] >= 0 && does(DOES[S[LAST]][S[LAST + 1]][0]))); return does(DOES[S[at + ID]][k][0]); };
/** Attacks that do not help their own side. A player who saves up for one blow leaves them alone until then. */
const spends = (m, k) => { const f = FORM[S[me + TEAM + m * MON + ID]][k][0]; return (f.hits > 0 && !f.shield) || f.echo; };
/** As much of everything that a race can count as a whole race is. Whoever has only one aim overrates it by `lean` for every whole race. */
const WHOLE = [5, 2, 40, 30, 25, 20, 3], LEANS = [2, 1, 0, 3, 3, 3, 1.5];
/** What a gem is worth to everybody on top of what the net sees in it. What gems bring over many turns is too little for it to notice. */
const LIKES = 0.07;
/** Does this monster attack with that move? */
const attacks = (m, k) => { const f = FORM[S[me + TEAM + m * MON + ID]][k][0]; return f.hits > 0 || f.payback > 0 || f.echo; };
/** Has every monster all the charge that it can keep? Then there is nothing left to save for. */
const allFull = () => { const most = KEEPS[S[ARENA]]; for (let m = me + TEAM; m < me + SEAT; m += MON) { const full = COST[S[m + ID]][1]; for (let g = 0; g < BERRY; g++) if (S[m + CHARGE + g] < most * full[g]) return false; } return true; };
/**
 * The number of the action to take. `width`: how many swaps it looks at closely, `tries`: how often it imagines what falls. `style`: 0,
 * or 1 + the place of its only aim in COUNTED. One that wants a single great blow makes shields and collects, and attacks only in a turn in
 * which that takes `least` damage or ends the game. `stacks`: it does not wait with its shields, until it has so much. `heat` makes it try
 * other things now and then, to learn from them.
 */
export const RUSH = COUNTED.length + 1;
/** Berries first, and the second time for the monster that has evolved already. */
function rush(state, net, random, how, second) {
  const again = second ? (S[me + TEAM + EVOLVED] ? 0 : 1) : -1;
  if (second && canGrow(again)) return GROW + again;
  return think(state, net, random, { ...how, style: FRUIT + 1, grow: !second });
}
export function think(state, net, random, { width = 8, tries = 4, heat = 0, style = 0, lean = LEANS[style - 1] ?? 0, least = 0, stacks = style === WALL + 1 ? 42 : 0, likes = LIKES, grow = true } = {}) {
  S = state; me = seatAt(S[TURN]); foe = seatAt(1 - S[TURN]);
  if (style === RUSH) { const has = (n) => S[me + TEAM + EVOLVED] >= n || S[me + TEAM + MON + EVOLVED] >= n; return has(2) ? think(state, net, random, { width, tries, heat, likes }) : rush(state, net, random, { width, tries, heat, likes }, has(1)); }
  if (!least) { const r = RACES[S[ARENA]]; least = r?.by === BURST ? r.n : WHOLE[BURST]; }
  const seat = S[TURN], by = style - 1, list = [], end = blow(state, seat, (random() * 4294967296) | 0);
  if (end >= 0) return end;
  if (S[me + SHIELD] < stacks) for (let n = 0; n < 4; n++) if (FORM[S[me + TEAM + (n >> 1) * MON + ID]][n & 1][0].shield && canFire(n >> 1, n & 1)) return FIRE + n;
  S[STYLE + seat] = style;
  if (by === FRUIT && grow && (canGrow(0) || canGrow(1))) { for (let m = 0; m < 2; m++) if (canGrow(m)) list.push(GROW + m); }
  leftOf(me, foe);
  const waits = by === BURST && S[DEALT] + power < least && !allFull(), grows = list.length > 0;
  if (!grows) for (let n = 0; n < 4; n++) if (canFire(n >> 1, n & 1) && !(waits && spends(n >> 1, n & 1)) && (S[LEFT] === 0 || early(n >> 1, n & 1))) list.push(FIRE + n);
  if (!grows && grow) for (let m = 0; m < 2; m++) if (canGrow(m) && !(m && S[me + TEAM + EVOLVED] > 1 && S[me + TEAM + MON + EVOLVED] > 1)) list.push(GROW + m); // the reward is the same for both
  let luck = false, gained = 0, gems = 0; // did chance have a say in what was just imagined? And how much of its aim did it bring?
  const after = (n, seed) => {
    dream.set(state);
    dream[RNG] = seed;
    made.fill(0);
    imagine(dream, n);
    finish(dream, seat);
    if (by >= 0) gained += by === FRUIT ? (dream[seatAt(seat) + BERRIES] - state[seatAt(seat) + BERRIES]) / EVOLVE_COST + made[FRUIT] : by === BURST ? 0 : made[by];
    gems += made[GATHERED];
    luck = dream[RNG] !== seed;
    const v = ending(dream, seat, net, by, lean, least, blind);
    gained += gain;
    return v;
  };
  const rated = (v, n) => { const more = ((by >= 0 ? (lean * gained) / WHOLE[by] : 0) + likes * gems) / n; gained = gems = 0; return logit(v) + more; };
  if (S[LEFT] > 0 && !grows) {
    price(state, seat, net, by, lean, likes);
    let swaps = promising(width);
    if (swaps.length > 2) { // which of them is better hardly depends on what falls then, so that is left out at first
      blind = true;
      for (const n of swaps) swapValue[n] = rated(after(n, 0), 1);
      blind = false;
      swaps.sort((x, y) => swapValue[y] - swapValue[x]);
      swaps = [...swaps.filter((n) => matching[n]).slice(0, 2), ...swaps.filter((n) => !matching[n]).slice(0, 1)];
    }
    list.push(...swaps);
  }
  if (!list.some((n) => n < FIRE) && !grows && !(by === ATTACKS && list.some((n) => n < GROW && attacks((n - FIRE) >> 1, (n - FIRE) & 1)))) list.push(END); // swaps that are left are lost
  if (list.length === 1) return list[0];
  const seeds = Array.from({ length: tries }, () => (random() * 4294967296) | 0);
  let best = END, most = -Infinity;
  for (const n of list) {
    let v = 0, i = 0;
    do v += after(n, seeds[i++]); while (luck && i < tries);
    v = rated(v / i, i);
    if (heat) v -= heat * Math.log(-Math.log(random() + 1e-12) + 1e-12);
    if (v > most) { most = v; best = n; }
  }
  return best;
}
