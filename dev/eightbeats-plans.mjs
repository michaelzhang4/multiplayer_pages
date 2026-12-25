// How the bots of Eight Beats think: every way to lay a row, what a plan is worth, and three ways to look for a good one.
// Used by eightbeats-bots.mjs and by the tests that let a bot play.
import { createRng } from '../js/core/rng.js';
import { NOTHING, lengthOf, play, rowOf, stage } from '../js/games/eightbeats/beats.js';
import { BEATS, ENEMIES, IDS } from '../js/games/eightbeats/roster.js';

const known = new Map();
/** Every way to lay a row: each monster at most once, free beats allowed. Three monsters that are not tired: 283 ways. The first is the empty row. */
export function ways(team) {
  const key = team.map((mon) => `${lengthOf(mon, 0)}${mon.tired ? '-' : lengthOf(mon, 1)}`).join(); // which monster it is does not matter here
  if (known.has(key)) return known.get(key);
  const out = [];
  known.set(key, out);
  const go = (from, used, laid) => {
    out.push({ laid: laid.map((x) => ({ ...x })), row: rowOf(team, laid), tires: laid.filter((x) => x.k === 1).length });
    for (let m = 0; m < team.length; m++) if (!(used & (1 << m))) for (let k = 0; k < 2; k++) {
      if (k === 1 && team[m].tired) continue;
      const len = lengthOf(team[m], k);
      for (let end = from + len; end <= BEATS; end++) { laid.push({ m, k, at: end }); go(end, used | (1 << m), laid); laid.pop(); }
    }
  };
  go(0, 0, []);
  return out;
}

// ---------------------------------------------------------------- what a round is worth: health lost now, and what this enemy will still cost

const GRID = 8, ROUNDS = 5, USUALLY_TIRED = 1.6;
const COST = { tired: 1.6, attack: 0.75, wall: 5, stoke: 2, later: 0.3, fuse: 0.75 };
const tables = new Map(); // foe -> [round][step of health] -> health it will still cost

const look = (table, h, hp) => { const x = Math.min(GRID, (h / hp) * GRID), i = Math.min(GRID - 1, Math.floor(x)); return table[i] + (table[i + 1] - table[i]) * (x - i); };
/** What is still to come after w has been played, in health. */
function ahead(w, table, hp, tires) {
  const { out } = w;
  if (out.won) return 0;
  let v = look(table, out.hp, hp) + COST.tired * (tires - USUALLY_TIRED) + COST.fuse * out.fuse;
  for (let i = 0; i < w.attacks; i++) if (w.at[i] > BEATS) v += COST.attack * Math.max(0, w.n[i] - w.cut[i]) * (w.need[i] > 0 ? 0.6 : 1);
  for (let i = 0; i < out.walls; i++) if (w.wallTo[i] > BEATS) v -= COST.wall;
  for (let i = 0; i < out.laters; i++) if (w.lateAt[i] > BEATS) v -= COST.later * w.lateN[i];
  if (out.stokeA || out.stokeB) v -= COST.stoke;
  return Math.max(0, v);
}
/** The worth of a plan: minus the health it costs, now and later. */
export function worth(w, a, b, table, hp) {
  const { out } = w;
  play(w, a.row, b.row);
  return out.lost ? -200 - out.hp : -out.loss - ahead(w, table, hp, a.tires + b.tires);
}

const SOME = (rng, n) => rng.shuffle(IDS).slice(0, n);
/** What an enemy will still cost, by round and health left: worked out backwards from the last round, with teams of all kinds. */
export function tableFor(foe, { seed = 'table', samples = 5, size = 3, relics = [] } = {}) {
  const key = `${foe}/${size}/${relics.join()}`;
  if (tables.has(key)) return tables.get(key);
  const rng = createRng(`${seed}${key}`), hp = ENEMIES[foe].hp, table = [];
  table[ROUNDS] = Array.from({ length: GRID + 1 }, (_, i) => (i ? 8 + (i / GRID) * hp * 0.45 : 0));
  for (let r = ROUNDS - 1; r >= 0; r--) {
    table[r] = [0];
    for (let i = 1; i <= GRID; i++) {
      let sum = 0;
      for (let n = 0; n < samples; n++) {
        const ids = SOME(rng, size * 2), teams = [0, 1].map((s) => ids.slice(s * size, (s + 1) * size).map((id) => ({ id, evolved: false, tired: false })));
        if (r) for (const team of teams) if (rng.next() < 0.8) rng.pick(team).tired = true;
        const w = stage({ foe, hp: Math.round((hp * i) / GRID), round: r, carry: NOTHING, teams, relics, health: 999 });
        sum -= climb(w, teams.map(ways), table[r + 1], hp, rng).v;
      }
      table[r][i] = Math.max(table[r][i - 1], sum / samples); // more health left never costs less
    }
  }
  tables.set(key, table);
  return table;
}

// ---------------------------------------------------------------- looking for a plan

/** Tries every plan. With `all` it keeps what each one is worth. */
export function every(w, [A, B], table, hp, all = false) {
  let v = -Infinity, best = null;
  const values = all ? new Float32Array(A.length * B.length) : null;
  for (let i = 0, n = 0; i < A.length; i++) for (let j = 0; j < B.length; j++, n++) {
    const x = worth(w, A[i], B[j], table, hp);
    if (values) values[n] = x;
    if (x > v) { v = x; best = [i, j]; }
  }
  return { v, best, values };
}

/** The best row for one seat while the other row stays. Of equal ones any. */
export function answer(w, rows, seat, other, table, hp, rng) {
  let v = -Infinity, best = 0, same = 0;
  for (let i = 0; i < rows[seat].length; i++) {
    const x = seat ? worth(w, other, rows[1][i], table, hp) : worth(w, rows[0][i], other, table, hp);
    if (x > v + 1e-6) { v = x; best = i; same = 1; } else if (x > v - 1e-6 && rng.int(++same) === 0) best = i;
  }
  return { v, best };
}

/** Two people at one board: one lays the best row for what is there, then the other, until nobody finds anything better. */
export function climb(w, rows, table, hp, rng, starts = 1, passes = 6) {
  let top = { v: -Infinity, best: [0, 0] };
  for (let n = 0; n < starts; n++) {
    const now = [n ? rng.int(rows[0].length) : 0, n ? rng.int(rows[1].length) : 0]; // row 0 is the empty one
    let v = -Infinity, seat = rng.int(2), still = 0;
    for (let i = 0; i < passes && still < 2; i++, seat = 1 - seat) {
      const a = answer(w, rows, seat, rows[1 - seat][now[1 - seat]], table, hp, rng);
      if (a.v > v + 1e-6) { v = a.v; now[seat] = a.best; still = 0; } else still++;
    }
    if (v > top.v) top = { v, best: now };
  }
  return top;
}

