// How long is a game of Seven or Bust, how often is somebody bust, and does it matter who begins? Bots play whole games through the real rules.
//   node dev/seven-bots.mjs [--games=4000] [--seats=2,3,4] [--goal=100,200] [--bots=people] [--from=0]
//   --bots: one name for everybody, or one for each seat, such as counts,gut,gut. `people` mixes careful, gut and brave ones by chance.
//
//   careful   stays with 18 points, or with four numbers
//   gut       stays with 26 points, or with five numbers: what most people do
//   brave     stays with 36 points, or with six numbers
//   seven     wants all seven, and never stays before that
//   counts    knows how many of each card are left, and takes another one as long as that brings more than it costs
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRng } from '../js/core/rng.js';
import { BONUS, FLIP_THREE, FREEZE, PLUS, SECOND_CHANCE, SEVEN, TWICE, canStay, isOver, points, reduce, setup } from '../js/games/seven/logic.js';

const LIMIT = { careful: [18, 4], gut: [26, 5], brave: [36, 6], seven: [1e9, 9] };

/** How likely the next card is one too many. */
export function risk(state, seat) {
  const { cards, chance } = state.hands[seat], all = state.left.reduce((a, b) => a + b, 0);
  return chance || !all ? 0 : cards.reduce((n, card) => n + state.left[card], 0) / all;
}
/** What one more card brings on average, with everything that can be lost taken off. */
function gain(state, seat) {
  const hand = state.hands[seat], now = points(hand), all = state.left.reduce((a, b) => a + b, 0), twice = hand.extras.includes(TWICE) ? 2 : 1;
  let sum = 0;
  state.left.forEach((n, card) => {
    if (!n) return;
    if (card <= 12) sum += n * (hand.cards.includes(card) ? (hand.chance ? 0 : -now) : card * twice + (hand.cards.length === SEVEN - 1 ? BONUS + 10 : 0));
    else if (card === TWICE) sum += n * hand.cards.reduce((a, b) => a + b, 0);
    else if (card < TWICE) sum += n * PLUS[card];
    else if (card === SECOND_CHANCE) sum += n * now * .3;
  });
  return sum / all;
}

/** What this bot does now, as an action without `n`. */
export function choose(state, seat, bot = 'gut') {
  const { ask, hands, score, goal, seats } = state, others = Array.from({ length: seats }, (_, s) => s).filter((s) => s !== seat);
  if (ask) {
    const to = ask.to.filter((s) => s !== seat), most = (list, worth) => list.reduce((a, b) => (worth(b) > worth(a) ? b : a)), standing = (s) => score[s] + points(hands[s]);
    if (ask.card === SECOND_CHANCE) return { type: 'give', to: most(to, (s) => -standing(s)) };
    if (ask.card === FLIP_THREE) { // somebody who is likely to be bust, or myself while that is unlikely
      const full = to.length ? most(to, (s) => risk(state, s)) : seat;
      return { type: 'give', to: ask.to.includes(seat) && hands[seat].cards.length < 2 && risk(state, full) < .3 ? seat : full };
    }
    // A Freeze is good for me when I have a lot and would not go on, and bad for whoever has little
    if (ask.to.includes(seat) && (!to.length || (points(hands[seat]) > 28 && risk(state, seat) > .35))) return { type: 'give', to: seat };
    return { type: 'give', to: most(to, (s) => score[s] - 2 * points(hands[s])) };
  }
  if (!canStay(state, seat)) return { type: 'card' };
  const now = points(hands[seat]), mine = score[seat] + now;
  // Somebody has already stayed with enough to win: then there is nothing to lose
  if (others.some((s) => hands[s].out && hands[s].out !== 'bust' && score[s] + points(hands[s]) >= Math.max(goal, mine))) return { type: 'card' };
  if (bot === 'counts') return { type: gain(state, seat) > 0 ? 'card' : 'stay' };
  if (hands[seat].chance) return { type: 'card' };
  const [enough, full] = LIMIT[bot];
  return { type: now >= enough || hands[seat].cards.length >= full ? 'stay' : 'card' };
}

/** One whole game. Returns its last state and what has happened on the way. */
export function game({ seed, seats, goal, bots, first = 0 }) {
  let state = setup({ seed, seats, startingSeat: first, options: { goal: String(goal) } }), now = 0;
  const log = { cards: 0, stays: 0, gives: 0, rounds: 0, hands: 0, busts: 0, sevens: 0, freezes: 0, threes: 0, saved: 0, blind: 0, firsts: Array(seats).fill(0), sum: 0, best: 0, firstTurns: 0 };
  const note = () => { for (const s of state.last.steps) {
    if (s.k === 'card' && s.as === 'saved') log.saved++;
    if (s.k === 'give' && s.card === FREEZE) log.freezes++;
    if (s.k === 'give' && s.card === FLIP_THREE) log.threes++;
    if (s.k === 'end') {
      log.rounds++;
      state.hands.forEach((hand, seat) => { log.hands++; if (hand.out === 'bust') log.busts++; log.sum += s.won[seat]; log.best = Math.max(log.best, s.won[seat]); });
      if (s.seven !== null) log.sevens++;
    }
  } };
  note();
  while (!isOver(state)) {
    const seat = state.ask?.seat ?? state.turn ?? 0, action = state.phase === 'pause' ? { type: 'next' } : choose(state, seat, bots[seat]);
    const next = reduce(state, { ...action, n: state.last.n }, { seat, now: ++now });
    if (next === state) throw new Error(`${JSON.stringify(action)} is not allowed`);
    if (action.type === 'card') { log.cards++; if (risk(state, seat) === 0) log.blind++; }
    if (action.type === 'stay') log.stays++;
    if (action.type === 'give') log.gives++;
    state = next;
    note();
  }
  return { state, log };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
  const GAMES = Number(arg('games', 4000)), from = Number(arg('from', 0)), wanted = arg('bots', 'people').split(','), KINDS = ['careful', 'gut', 'gut', 'brave'];
  const percent = (a, b) => `${(100 * a / b).toFixed(1)} %`, mid = (list) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)], at = (list, q) => list[Math.floor(list.length * q)];
  for (const seats of arg('seats', '2,3,4').split(',').map(Number)) for (const goal of arg('goal', '200,100').split(',').map(Number)) {
    const all = {}, wins = Array(seats).fill(0), rounds = [], minutes = [], clicks = [], margins = [], byBot = {}, rng = createRng(`bots${seats}${goal}`);
    for (let g = from; g < from + GAMES; g++) {
      const first = g % seats, bots = Array.from({ length: seats }, (_, s) => (wanted[0] === 'people' ? rng.pick(KINDS) : wanted[s] ?? wanted[0]));
      const { state, log } = game({ seed: `bots${g}`, seats, goal, bots, first });
      for (const [key, n] of Object.entries(log)) if (typeof n === 'number') all[key] = (all[key] ?? 0) + n;
      wins[(state.winner - first + seats) % seats]++; // counted from whoever began
      for (const [s, b] of bots.entries()) { byBot[b] ??= [0, 0]; byBot[b][1]++; if (s === state.winner) byBot[b][0]++; }
      rounds.push(log.rounds);
      const sorted = state.score.slice().sort((a, b) => b - a);
      margins.push(sorted[0] - sorted[1]);
      clicks.push((log.cards + log.stays + log.gives + log.rounds - 1) / seats);
      // Two seconds and a half to think and click, a little less for a card that cannot go wrong, three and a half to choose somebody, seven between two rounds
      minutes.push((log.cards * 3.1 - log.blind * 1.2 + log.stays * 2.5 + log.gives * 3.5 + log.rounds * 7) / 60);
    }
    const n = GAMES;
    console.log(`\n${seats} players to ${goal}, ${n} games (${wanted.join(', ')})`);
    console.log(`  a game: ${mid(rounds)} rounds in the middle, 80 % between ${at(rounds, .1)} and ${at(rounds, .9)}. About ${mid(minutes).toFixed(1)} minutes, 80 % between ${at(minutes, .1).toFixed(1)} and ${at(minutes, .9).toFixed(1)}. ${mid(clicks).toFixed(0)} clicks for each`);
    console.log(`  a round: ${(all.cards / all.rounds).toFixed(1)} cards after the first deal, ${(all.gives / all.rounds).toFixed(2)} times somebody is chosen, ${(all.sum / all.hands).toFixed(1)} points for each`);
    console.log(`  bust: ${percent(all.busts, all.hands)} of all hands. Seven: ${percent(all.sevens, all.rounds)} of all rounds, ${(all.sevens / n).toFixed(2)} in a game. Saved by a Second Chance ${(all.saved / n).toFixed(2)}, frozen ${(all.freezes / n).toFixed(2)}, three cards for somebody ${(all.threes / n).toFixed(2)} times in a game`);
    console.log(`  whoever begins wins ${percent(wins[0], n)}, then ${wins.slice(1).map((w) => percent(w, n)).join(', ')} (${percent(1, seats)} each would be even). The winner is ${mid(margins)} points ahead`);
    if (Object.keys(byBot).length > 1) console.log(`  won by: ${Object.entries(byBot).map(([b, [w, m]]) => `${b} ${percent(w, m)}`).join(', ')}`);
  }
}
