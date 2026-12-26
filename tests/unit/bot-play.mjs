// Plays whole matches with a bot on every seat, in virtual time, the way the host asks them. For tests and for measuring how strong a bot is.
// Copy it to tests/unit/bot-play.mjs in your worktree (same bytes in every team, please: changes only through the manager).
import os from 'node:os';
import { createRng } from '../../js/core/rng.js';

/** For long measurements: only the time nobody else on this computer needs. */
export const beKind = () => os.setPriority(os.constants.priority.PRIORITY_LOW);

/**
 * `bots`: one function per seat, all with the contract of js/games/<id>/bot.js. Returns how it ended and what the bots cost.
 * stuck: nobody had anything to do before the game was over. refused: moves that reduce() did not take.
 */
export function playOut({ logic, predict = false, bots, options = {}, seed = '1', startingSeat = 0, most = 20000, watch = null }) {
  const seats = bots.length, refused = [], cost = { asked: 0, ms: 0, worst: 0, times: [] };
  let state = logic.setup({ seed: String(seed), options, startingSeat, seats }), now = 1_000_000, since = now, ver = 0, moves = 0;
  const began = now, dumb = new Set(); // seats whose last move was refused in this very position: they are not asked again
  const ask = (seat) => {
    const seen = JSON.stringify(predict ? state : logic.view(state, seat)), shown = JSON.parse(seen);
    const { next } = createRng(`bot:${seed}:${ver}:${seat}`), t = performance.now();
    const plan = bots[seat](shown, seat, { random: next, options, now, since }), ms = performance.now() - t;
    cost.asked++; cost.ms += ms; cost.times.push(ms); cost.worst = Math.max(cost.worst, ms);
    if (JSON.stringify(shown) !== seen) throw new Error(`the bot on seat ${seat} changed what it was shown`);
    if (plan !== null && !(plan && typeof plan.action === 'object' && Number.isFinite(plan.after))) throw new Error(`the bot on seat ${seat} said ${JSON.stringify(plan)}`);
    return plan && { ...plan, seat, at: since + Math.max(0, plan.after) };
  };
  while (!logic.isOver(state) && moves < most) {
    const plans = bots.flatMap((_, seat) => (dumb.has(seat) ? [] : ask(seat) ?? [])).sort((a, b) => a.at - b.at || a.seat - b.seat);
    if (!plans.length) return { state, over: false, stuck: true, moves, refused, cost, lasted: now - began };
    const { seat, action, at } = plans[0];
    now = Math.max(now + 1, Math.round(at));
    const after = logic.reduce(state, action, { seat, now });
    if (after === state) { refused.push({ seat, action, ver }); dumb.add(seat); continue; }
    watch?.({ before: state, after, seat, action, now });
    state = after; since = now; ver++; moves++; dumb.clear();
  }
  return { state, over: logic.isOver(state), stuck: false, moves, refused, cost, lasted: now - began };
}

/** Average, the slowest one in a hundred, and the slowest, in ms. */
export function costOf(results) {
  const all = results.flatMap((r) => r.cost.times).sort((a, b) => a - b), at = (q) => all[Math.min(all.length - 1, Math.floor(all.length * q))] ?? 0;
  return { asked: all.length, average: all.reduce((a, b) => a + b, 0) / (all.length || 1), p99: at(.99), worst: all.at(-1) ?? 0 };
}

/**
 * Two kinds of bot against each other: every seed is played from every seat, so that luck and the first move are shared evenly.
 * `score(state, seat)`: what counts, more is better. Returns the share of matches that `mine` won on one seat among `theirs`; a tie counts half.
 */
export function duel({ mine, theirs, seats = 2, games = 200, score, ...match }) {
  let won = 0, played = 0;
  const results = [];
  for (let g = 0; g < games; g++) {
    for (let seat = 0; seat < seats; seat++) {
      const r = playOut({ ...match, seed: `duel-${g}`, startingSeat: 0, bots: Array.from({ length: seats }, (_, s) => (s === seat ? mine : theirs)) });
      const points = Array.from({ length: seats }, (_, s) => score(r.state, s)), best = Math.max(...points), top = points.filter((p) => p === best).length;
      won += points[seat] === best ? 1 / top : 0; played++;
      results.push(r);
    }
  }
  const share = won / played;
  return { share, played, give: 1.96 * Math.sqrt(share * (1 - share) / played), cost: costOf(results), stuck: results.filter((r) => !r.over).length, refused: results.reduce((n, r) => n + r.refused.length, 0) };
}
