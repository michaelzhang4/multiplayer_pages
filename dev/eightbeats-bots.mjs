// Bots for Eight Beats. They answer the question the idea hangs on, and they tune the difficulty.
//   node dev/eightbeats-bots.mjs plans [fights] [--seed=x]      tries every plan of every round: does it take both, is there more than one good plan?
//   node dev/eightbeats-bots.mjs runs [runs] [--as=together,alone,random,best] [--seed=x]      whole runs by the real rules: how hard is it?
import os from 'node:os';
import { createRng } from '../js/core/rng.js';
import { NOTHING, carryOf, play, stage } from '../js/games/eightbeats/beats.js';
import { BEATS, ENEMIES, IDS, MONSTERS, RELIC_IDS, STOPS } from '../js/games/eightbeats/roster.js';
import { BOSS, isOver, reduce, rested, setup } from '../js/games/eightbeats/logic.js';
import { answer, climb, every, tableFor, ways, worth } from './eightbeats-plans.mjs';

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); // this PC has other things to do
const flag = (name, other) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? other;
const [mode = 'plans', count] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const seed = flag('seed', '1');
const pct = (n, of) => `${((100 * n) / Math.max(1, of)).toFixed(0)}%`;
const mean = (list) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
const median = (list) => (list.length ? [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] : 0);

/** Whatever a pair may have at a stop: three monsters each, and then monsters or relics, as it comes. */
function somebody(rng, picks) {
  const ids = rng.shuffle(IDS), relics = [], teams = [0, 1].map(() => ids.splice(0, 3).map((id) => ({ id, evolved: false, tired: false })));
  for (let i = 0; i < picks; i++) for (const team of teams) {
    if (team.length < 4 && rng.next() < 0.4) team.push({ id: ids.pop(), evolved: false, tired: false });
    else relics.push(rng.pick(RELIC_IDS.filter((r) => !relics.includes(r))));
  }
  return { teams, relics };
}

/** Fights with the best plan of all in every round, and what the other plans would have been worth. */
function plans(fights) {
  const rng = createRng(`plans${seed}`), all = [], by = new Map(), used = {}, could = {};
  for (let f = 0; f < fights; f++) {
    const picks = f % 4, foes = STOPS[picks], foe = foes[Math.floor(f / 4) % foes.length], { teams, relics } = somebody(rng, picks), top = ENEMIES[foe].hp; // one pick for each after every win
    const table = tableFor(foe);
    let hp = top, carry = NOTHING, loss = 0, r = 0, mons = teams;
    for (; r < 5 && hp > 0; r++) {
      const w = stage({ foe, hp, round: r, carry, teams: mons, relics, health: 999 }), rows = mons.map(ways), next = table[r + 1];
      const { v, best, values } = every(w, rows, next, top, true), nothing = values[0], gain = v - nothing;
      const alone = [answer(w, rows, 0, rows[1][0], next, top, rng).best, answer(w, rows, 1, rows[0][0], next, top, rng).best];
      const each = worth(w, rows[0][alone[0]], rows[1][alone[1]], next, top) - nothing;
      const after = answer(w, rows, 1, rows[0][alone[0]], next, top, rng).v - nothing; // the second one looks at what the first has laid
      let near = 0, half = 0;
      for (const x of values) { if (x - nothing >= 0.9 * gain) near++; if (x - nothing >= 0.5 * gain) half++; }
      const chosen = best.map((i, s) => rows[s][i].laid), moves = chosen.flatMap((laid, s) => laid.map((x) => `${mons[s][x.m].id}.${x.k}`));
      const rec = [];
      const out = play(w, rows[0][best[0]].row, rows[1][best[1]].row, rec);
      const pushed = rec.filter((s) => s.t === 'push' && s.from), over = pushed.some((s) => s.to > BEATS), sides = rec.filter((s) => s.t === 'land' || s.t === 'later'), together = new Set(sides.filter((s) => sides.some((o) => o.b === s.b && o.seat !== s.seat)).map((s) => s.b)).size;
      const pushers = mons.flat().some((mon) => MONSTERS[mon.id].some((mv, k) => mv.push && !(k && mon.tired)));
      for (const mon of mons.flat()) for (const k of [0, 1]) if (!(k && mon.tired)) could[`${mon.id}.${k}`] = (could[`${mon.id}.${k}`] ?? 0) + 1;
      for (const m of moves) used[m] = (used[m] ?? 0) + 1;
      all.push({ foe, stop: f % 4, r, gain, each, after, near, half, of: values.length, moves, push: pushed.length > 0, over, pushers, together, won: out.won });
      const carried = carryOf(w);
      loss += out.loss; hp = out.hp; carry = carried;
      mons = rested(mons, chosen, relics.includes('hourglass'));
    }
    const x = by.get(foe) ?? { rounds: [], loss: [] };
    x.rounds.push(r); x.loss.push(loss);
    by.set(foe, x);
  }
  const real = all.filter((x) => x.gain > 0.5);
  console.log(`\n${fights} fights, ${all.length} rounds, every plan tried (${all.reduce((n, x) => n + x.of, 0).toLocaleString('en')} plans)`);
  const share = (list) => mean(list.map((x) => Math.max(-1, x.each / x.gain)));
  console.log(`\nIt takes both: laying your own best row, not looking at each other, gets ${pct(share(real), 1)} of what the best plan gets`);
  console.log(`  the best plan gets ${(1 / share(real)).toFixed(2)} times as much. When the second player answers the first: ${pct(mean(real.map((x) => x.after / x.gain)), 1)}`);
  console.log(`  own best rows are the best plan in ${pct(real.filter((x) => x.each > x.gain - 0.01).length, real.length)} of all rounds; they get less than 70% of it in ${pct(real.filter((x) => x.each < 0.7 * x.gain).length, real.length)}`);
  console.log(`  hits that land together in the best plan: ${mean(real.map((x) => x.together)).toFixed(2)} a round`);
  for (const [name, some] of [['rounds that do not end the fight', real.filter((x) => !x.won)], ['rounds that end it', real.filter((x) => x.won)]]) {
    console.log(`\n${name}: ${some.length}. Own best rows get ${pct(share(some), 1)}. Within a tenth of the best plan are ${median(some.map((x) => x.near))} plans (median), ${pct(mean(some.map((x) => x.near / x.of)), 1)} of all;`);
    console.log(`  only one in ${pct(some.filter((x) => x.near === 1).length, some.length)} of them, fewer than 10 in ${pct(some.filter((x) => x.near < 10).length, some.length)}`);
  }
  const can = real.filter((x) => x.pushers);
  console.log(`\nPushing: the best plan pushes an attack in ${pct(can.filter((x) => x.push).length, can.length)} of the rounds in which somebody can push, over the end of the round in ${pct(can.filter((x) => x.over).length, can.length)}`);
  const moves = Object.keys(could).sort((a, b) => used[b] / could[b] - used[a] / could[a] || 0);
  console.log(`\nMoves in the best plans, of the rounds in which they could be played (${moves.filter((m) => used[m]).length} of ${moves.length} appear):`);
  console.log(moves.map((m) => { const [id, k] = m.split('.'); return `  ${MONSTERS[id][k].name.padEnd(15)} ${pct(used[m] ?? 0, could[m]).padStart(4)}`; }).reduce((rows, x, i) => { rows[Math.floor(i / 4)] = (rows[Math.floor(i / 4)] ?? '') + x; return rows; }, []).join('\n'));
  const kinds = new Set(real.map((x) => [...x.moves].sort().join()));
  console.log(`  ${kinds.size} different sets of moves in ${real.length} best plans`);
  console.log('\nEnemy          rounds  health lost   own rows   within a tenth');
  for (const foe of STOPS.flat()) {
    const x = by.get(foe), mine = real.filter((y) => y.foe === foe);
    if (x) console.log(`  ${foe.padEnd(12)} ${mean(x.rounds).toFixed(1).padStart(5)} ${mean(x.loss).toFixed(1).padStart(10)} ${pct(share(mine), 1).padStart(12)} ${String(median(mine.map((y) => y.near))).padStart(10)}`);
  }
}
// ---------------------------------------------------------------- whole runs

/** How a pair plans. Each gets the stage, both lists of rows and the table of the enemy, and returns two rows. */
const PAIRS = {
  /** People: each sees a part of what is possible, answers the other's row, and both change it once or twice. */
  together(w, rows, next, top, rng) {
    const some = rows.map((all) => [all[0], ...rng.shuffle(all.slice(1)).slice(0, LOOKS)]), { best } = climb(w, some, next, top, rng, 1, 4);
    return best.map((i, seat) => some[seat][i].laid);
  },
  /** The same people, but nobody looks at the other's row. */
  alone(w, rows, next, top, rng) {
    const some = rows.map((all) => [all[0], ...rng.shuffle(all.slice(1)).slice(0, LOOKS)]);
    return [0, 1].map((seat) => some[seat][answer(w, some, seat, some[1 - seat][0], next, top, rng).best].laid);
  },
  random: (w, rows, next, top, rng) => rows.map((all) => rng.pick(all).laid),
  best: (w, rows, next, top) => every(w, rows, next, top).best.map((i, seat) => rows[seat][i].laid),
};
const LOOKS = 60; // rows somebody thinks of before settling on one

function choose(s, seat, rng) {
  if (s.phase === 'camp') { const fit = s.teams[seat].map((_, m) => m + 1); return s.health < 0.55 * s.max ? 0 : rng.pick(fit); }
  return rng.int(s.offers[seat].length);
}
function runs(n, name) {
  const all = [], stops = new Map(), pair = PAIRS[name];
  for (let i = 0; i < n; i++) {
    const rng = createRng(`bot${seed}/${i}`);
    let s = setup({ seed: `run${seed}/${i}` });
    const go = (seat, action) => { const next = reduce(s, { ...action, r: s.r }, { seat, now: 0 }); if (next === s) throw new Error(`${name} did something illegal: ${JSON.stringify(action)}`); s = next; };
    while (!isOver(s)) {
      const { phase, stop, health } = s;
      if (phase === 'plan') {
        const { foe, hp, max, round, carry } = s.fight, table = tableFor(foe), w = stage({ foe, hp, round, carry, teams: s.teams, relics: s.relics.map((r) => r.id), health });
        pair(w, s.teams.map(ways), table[Math.min(round + 1, table.length - 1)], max, rng).forEach((row, seat) => { for (const x of row) go(seat, { type: 'lay', ...x }); });
        go(0, { type: 'ready', on: true }); go(1, { type: 'ready', on: true });
        const x = stops.get(foe) ?? { met: 0, rounds: 0, loss: 0, over: 0, stop };
        if (!round) { x.met++; x.with = (x.with ?? 0) + health; }
        x.rounds++; x.loss += health - s.health; if (s.phase === 'over' && !s.won) x.over++;
        stops.set(foe, x);
      } else { for (const seat of [0, 1]) { go(seat, { type: 'pick', i: choose(s, seat, rng) }); } go(0, { type: 'ready', on: true }); go(1, { type: 'ready', on: true }); }
    }
    all.push(s);
  }
  const won = all.filter((s) => s.won).length, boss = all.filter((s) => s.stop === BOSS).length;
  console.log(`\n${name}: ${n} runs, ${pct(won, n)} won, ${pct(boss, n)} reached the boss, ${mean(all.map((s) => s.times.length)).toFixed(1)} rounds a run`);
  console.log('  enemy        met  rounds  health before  health lost  ended the run');
  for (const [foe, x] of [...stops].sort((a, b) => a[1].stop - b[1].stop || (a[0] < b[0] ? -1 : 1))) console.log(`  ${foe.padEnd(12)} ${String(x.met).padStart(3)} ${(x.rounds / x.met).toFixed(1).padStart(6)} ${(x.with / x.met).toFixed(1).padStart(14)} ${(x.loss / x.met).toFixed(1).padStart(12)} ${pct(x.over, x.met).padStart(13)}`);
  const pieces = new Map();
  for (const s of all) for (const id of [...s.teams.flat().map((m) => m.id), ...s.relics.map((r) => r.id)]) { const x = pieces.get(id) ?? [0, 0]; x[0]++; if (s.won) x[1]++; pieces.set(id, x); }
  if (won > 4) console.log(`  won with: ${[...pieces].sort((a, b) => b[1][1] / b[1][0] - a[1][1] / a[1][0]).map(([id, [had, w]]) => `${id} ${pct(w, had)}`).join(', ')}`);
}

if (mode === 'plans') plans(Number(count ?? 48));
else if (mode === 'runs') for (const name of flag('as', 'together,alone,random').split(',')) runs(Number(count ?? 200), name);
const cpu = process.cpuUsage();
console.log(`\n(${((cpu.user + cpu.system) / 1e6).toFixed(1)} s of processor time)`);
