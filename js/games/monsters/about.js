// The full text about a monster: for each move and for evolving a title, the price, and everything it does, with the numbers of this moment.
// It is written from the same effects as the rules use (effects.js), so it cannot promise something else than what happens.
import { sentencesFor } from './effects.js';
import { EVOLVE_COST, MEAL, RED_MOON, isSpent } from './logic.js';
import { ROSTER, effectsOf } from './roster.js';

/**
 * Whose monster it is, and how things stand. `who`: { seat, mine, name }; `s`: the state on screen, whose numbers count only once
 * the battle has begun.
 */
function standing(s, { seat, mine, name }) {
  if (!s || s.phase === 'pick') return { mine, name };
  const owner = s.players[seat], last = s.lastMove;
  return {
    mine, name, owner, enemy: s.players[1 - seat], board: s.board,
    next: owner.next, rage: owner.rage, extra: owner.next + owner.rage, twice: s.turns >= RED_MOON,
    last: last && { name: ROSTER[last.id].moves[last.k].name, effects: effectsOf(last, last.k) },
  };
}

/** @param {{ id: string, evolved?: boolean, used?: number }} mon */
export function moveCard(mon, k, s, who) {
  const { name, cost, once } = ROSTER[mon.id].moves[k], at = standing(s, who), { held = 0 } = at.owner ?? {};
  return {
    title: name, cost,
    lines: [
      ...sentencesFor(effectsOf(mon, k), { ...at, quick: ROSTER[mon.id].moves[0].name }),
      cost.any && `Costs 1 charge each of ${cost.any} different colours.`,
      once && (isSpent(mon, k) ? 'It works once per turn, and has been used in this one.' : 'It works once per turn.'),
      held > 0 && `Frozen for ${held === 1 ? 'one more turn' : `${held} more turns`}: it cannot be used.`,
    ].filter(Boolean),
  };
}

/** What a click on the monster does: evolving, and after that a meal. */
export function growCard(mon, s, who) {
  const { names, moves, evolve } = ROSTER[mon.id], cost = { B: EVOLVE_COST };
  return mon.evolved
    ? { title: names[1], cost, swap: 1, lines: [`Eats the berries for ${MEAL} charge, always where it lacks the most.`] }
    : { title: names[1], cost, swap: 1, lines: sentencesFor(evolve, { ...standing(s, who), quick: moves[0].name }) };
}

export const allCards = (mon, s, who) => [moveCard(mon, 0, s, who), moveCard(mon, 1, s, who), growCard(mon, s, who)];
