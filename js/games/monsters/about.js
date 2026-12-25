// The full text about a monster: for each move and for evolving a title, the price, and everything it does, with the numbers of this moment.
// Once a monster has evolved, that is what evolving did, and what its berries bring from then on: the reward of the arena.
// It is written from the same effects as the rules use (effects.js), so it cannot promise something else than what happens.
import { ARENAS } from './arenas.js';
import { pastFor, sentencesFor } from './effects.js';
import { EVOLVE_COST, RED_MOON, REWARD_FROM, idle } from './logic.js';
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
  const { name, cost } = ROSTER[mon.id].moves[k], at = standing(s, who), { held = 0 } = at.owner ?? {};
  return {
    title: name, cost,
    lines: [
      ...sentencesFor(effectsOf(mon, k), { ...at, quick: ROSTER[mon.id].moves[0].name }),
      held > 0 && `Frozen for ${held === 1 ? 'one more turn' : `${held} more turns`}: it cannot be used.`,
    ].filter(Boolean),
  };
}

const PRICE = { cost: { B: EVOLVE_COST }, swap: 1 };

/** What evolving will do, for its price, or what it did. */
export function evolveCard({ id, evolved }, s, who) {
  const { names: [, title], moves: [{ name: quick }], evolve } = ROSTER[id];
  return evolved ? { title, lines: pastFor(evolve, { ...who, quick }) } : { title, ...PRICE, lines: sentencesFor(evolve, { ...standing(s, who), quick }) };
}

/** What four berries bring once a monster has evolved. */
export function redeemCard(arena, s, who) {
  const { name: title, reward } = ARENAS[arena], at = standing(s, who), lines = sentencesFor(reward, at);
  return { title, ...PRICE, lines: at.owner && idle(reward, { s, me: at.owner, foe: at.enemy }) ? [...lines, 'Right now it would do nothing, so it cannot be used.'] : lines };
}

/** The arena: its reward, and when it gives it. */
export const arenaCard = (arena) => ({
  title: ARENAS[arena].name,
  lines: [...sentencesFor(ARENAS[arena].reward), `Every match of ${REWARD_FROM} or more gems gives this, and an evolved monster gets it for ${EVOLVE_COST} berries and a swap.`],
});

/** All about a click on the monster. */
export const growCards = (mon, s, who) => [evolveCard(mon, s, who), ...(mon.evolved ? [redeemCard(s.arena, s, who)] : [])];
export const allCards = (mon, s, who) => [moveCard(mon, 0, s, who), moveCard(mon, 1, s, who), ...growCards(mon, s, who)];
