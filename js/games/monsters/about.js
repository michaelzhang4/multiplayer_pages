// The full text about a monster: for each move and for both evolutions a title, the price, and everything it does, with the numbers of this moment.
// Once it has evolved, that is what evolving did, what it does every turn, and what berries still bring.
// It is written from the same effects as the rules use (effects.js), so it cannot promise something else than what happens.
import { ARENAS, homeOf, keepsCharge, swapsToGrow } from './arenas.js';
import { GEM_NAMES } from './board.js';
import { EXPLAINS, atHome, count, pastFor, people, phraseFor, sentencesFor } from './effects.js';
import { EVOLVE_COST, FIRST_STRIKE, HEAD_START, RED_MOON, REWARD_FROM, START_SWAPS, SWAPS, idle, surplus } from './logic.js';
import { RACES, goalOf } from './races.js';
import { LAST_FORM, ROSTER, effectsOf } from './roster.js';
import { signsOf } from './signs.js';

/** What the next hit of a player gets on top. For whoever is not to move it will be the first one of a turn. */
export function bonuses(s, seat) {
  const { next, rage } = s.players[seat];
  return { next, rage, extra: next + rage, first: s.turn !== seat || s.fresh ? FIRST_STRIKE : 0, twice: s.turns >= RED_MOON };
}

/**
 * Whose monster it is, and how things stand. `who`: { seat, mine, name }, and `arena` as long as there is no state; `s`: the state on
 * screen, whose numbers count only once the battle has begun.
 */
function standing(s, { seat, mine, name, arena }) {
  const home = homeOf(s?.arena ?? arena);
  if (!s || s.phase === 'pick') return { mine, name, home };
  const owner = s.players[seat], last = s.lastMove;
  return {
    mine, name, home, owner, enemy: s.players[1 - seat], board: s.board, overtime: s.turn === seat && s.overtime > 0, ...bonuses(s, seat),
    last: last && { name: ROSTER[last.id].moves[last.k].name, effects: effectsOf(last, last.k) },
  };
}

/** @param {{ id: string, evolved?: number, used?: number }} mon */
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

const priceIn = (arena) => ({ cost: { B: EVOLVE_COST }, swap: swapsToGrow(arena) });

/** What evolving for the first time will do, for its price, or what it did. Before the battle there is no state yet, but `who.arena`. */
export function evolveCard({ id, evolved }, s, who) {
  const { names: [, title], moves: [{ name: quick }], evolve } = ROSTER[id], arena = s?.arena ?? who.arena;
  return evolved ? { title, lines: pastFor(evolve, { ...who, quick, home: homeOf(arena) }) } : { title, ...priceIn(arena), lines: sentencesFor(evolve, { ...standing(s, who), quick, growing: true }) };
}

/** What its last form will bring, now and every turn, or what it brings. That is about turns to come, so no number of the moment is in it. */
export function lastCard({ id, evolved }, s, who) {
  const { names: { [LAST_FORM]: title }, every } = ROSTER[id], arena = s?.arena ?? who.arena, { mine, name } = who, does = sentencesFor(every, { mine, name }), always = `at the start of each of ${people(mine, name).your} turns:`;
  if (evolved === LAST_FORM) return { title, lines: [`A${always.slice(1)}`, ...does] };
  return { title, ...priceIn(arena), lines: [`Now, and ${always}`, ...does, `Plus the reward of the arena: ${phraseFor(ARENAS[arena].reward)}.`] };
}

/** What berries bring once a monster has its last form. */
export function redeemCard(arena, s, who) {
  const { name: title, reward } = ARENAS[arena], at = standing(s, who), lines = sentencesFor(reward, at);
  return { title, ...priceIn(arena), lines: at.owner && idle(reward, { s, me: at.owner, foe: at.enemy }) ? [...lines, 'Right now it would do nothing, so it cannot be used.'] : lines };
}

/** What is so there and nowhere else, as [sign or gem, words]. */
export function specialOf(arena) {
  const { home, health, keeps, free } = ARENAS[arena];
  return [
    home && [home, atHome(home)], health && ['heart', `Everybody has ${health} more health here`],
    keeps && ['charge', `Monsters keep charge for up to ${keeps} big moves here`], free && ['swap', 'Evolving and the reward take no swap here'],
  ].filter(Boolean);
}

const signed = (title, lines) => ({ title, signs: lines.map(([sign]) => sign), lines: lines.map(([, words]) => `${words}.`) });
/** The arena: its race, the prize, its reward, and what is special about it. Every line has its sign, and says first what one has to know. */
export function arenaCard(arena) {
  const { name, race, reward, free } = ARENAS[arena];
  return signed(name, [
    [RACES[race.by].sign, `${goalOf(race)}. ${RACES[race.by].counts}`],
    [signsOf(race.prize)[0][0], `Prize: ${phraseFor(race.prize)}. Both start again next turn`],
    [signsOf(reward)[0][0], `Reward: ${phraseFor(reward)}. For a match of ${REWARD_FROM} or more, a second evolution, and then for ${EVOLVE_COST} berries${free ? '' : ' and a swap'}`],
    ...specialOf(arena),
  ]);
}

/** Is its own colour at home there? One that takes every colour has none of its own. */
export const isAtHome = (id, arena) => ROSTER[id].gems.length < 3 && ROSTER[id].gems.includes(homeOf(arena));
export const homeCard = (arena) => signed(ARENAS[arena].name, [[homeOf(arena), atHome(homeOf(arena))]]);

/** How the battle begins, as a title and what makes up for it. `mine`: whether I start; `name`: of the other one. */
export const startLine = (mine, name) => [mine ? 'You start' : `${name} starts`,
  [START_SWAPS < SWAPS && `with ${count(START_SWAPS, 'swap')}`, HEAD_START > 0 && `${mine ? `${name} has` : 'you have'} ${HEAD_START} more health`].filter(Boolean).join(', ')];

/** Charge that will not be there any more in the next turn. Where a monster keeps more of it than elsewhere, that is said before anything is lost. */
function chargeCard(mon, s) {
  const over = Object.entries(surplus(s.arena, mon)).map(([g, n]) => `${n} ${GEM_NAMES[g]}`), most = keepsCharge(s.arena), rule = most > 1 ? `Here a monster keeps charge for up to ${most} big moves.` : 'A monster keeps no more than its big move costs.';
  if (over.length) return [{ title: 'Too much charge', lines: [`${over.join(' and ')} will fade when the turn ends.`, rule] }];
  return most > 1 ? [{ title: 'Charge', lines: [rule] }] : [];
}

/** Several of them on one: what gems off the board are good for is explained once. */
const together = (cards) => { const said = new Set(); return cards.map((card) => ({ ...card, lines: card.lines.filter((x) => !EXPLAINS.test(x) || (!said.has(x) && said.add(x))) })); };
/** All about a click on the monster, and about what lies at its feet. */
export const growCards = (mon, s, who) => together([evolveCard(mon, s, who), lastCard(mon, s, who), ...(mon.evolved === LAST_FORM ? [redeemCard(s.arena, s, who)] : []), ...(s ? chargeCard(mon, s) : [])]);
export const allCards = (mon, s, who) => together([moveCard(mon, 0, s, who), moveCard(mon, 1, s, who), ...growCards(mon, s, who)]);
