// The full text about a monster: for each move and for both evolutions a title, the price, and everything it does, with the numbers of this moment.
// Once it has evolved, that is what evolving did, and what it does every turn.
// It is written from the same effects as the rules use (effects.js), so it cannot promise something else than what happens.
import { ARENAS, keepsCharge } from './arenas.js';
import { GEM_NAMES } from './board.js';
import { EXPLAINS, count, pastFor, people, phraseFor, sentencesFor } from './effects.js';
import { BERRY_HEALS, EVOLVE_COST, FIRST_STRIKE, LARGE, RED_MOON, START_SWAPS, SWAPS, surplus } from './logic.js';
import { LAST_FORM, ROSTER, effectsOf } from './roster.js';
import { signsOf } from './signs.js';

/** What the next hit of a player gets on top. For whoever is not to move it will be the first one of a turn. */
export function bonuses(s, seat) {
  const { next, rage } = s.players[seat];
  return { next, rage, extra: next + rage, first: s.turn !== seat || s.fresh ? FIRST_STRIKE : 0, twice: s.turns >= RED_MOON };
}

/**
 * Whose monster it is, and how things stand. `who`: { seat, mine, name }; `s`: the state on screen, whose numbers count only once the
 * battle has begun.
 */
function standing(s, { seat, mine, name }) {
  if (!s || s.phase === 'pick') return { mine, name };
  const owner = s.players[seat], last = s.lastMove;
  return {
    mine, name, owner, enemy: s.players[1 - seat], board: s.board, overtime: s.turn === seat && s.overtime > 0, ...bonuses(s, seat),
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

/** What a click on a monster of that form costs: berries, and a swap. */
const priceOf = (form) => ({ cost: { B: EVOLVE_COST[form] }, swap: 1 });

/** What evolving for the first time will do, for its price, or what it did. */
export function evolveCard({ id, evolved }, s, who) {
  const { names: [, title], moves: [{ name: quick }], evolve } = ROSTER[id];
  return evolved ? { title, lines: pastFor(evolve, { ...who, quick }) } : { title, ...priceOf(0), lines: sentencesFor(evolve, { ...standing(s, who), quick, growing: true }) };
}

/** What its last form will bring, now and every turn, or what it brings. That is about turns to come, so no number of the moment is in it. */
export function lastCard({ id, evolved }, s, who) {
  const { names: { [LAST_FORM]: title }, every } = ROSTER[id], { mine, name } = who, does = sentencesFor(every, { mine, name }), always = `at the start of each of ${people(mine, name).your} turns:`;
  if (evolved === LAST_FORM) return { title, lines: [`A${always.slice(1)}`, ...does] };
  return { title, ...priceOf(1), lines: [`Now, and ${always}`, ...does] };
}

/** The berries of a player: what they are for, and what they do once there is nothing left to evolve. */
export function berryCard({ mine, name }, full) {
  const { you, your } = people(mine, name);
  return full ? { title: 'Berries heal', lines: [`Both of ${your} monsters have their last form: every berry ${you} ${mine ? 'collect' : 'collects'} heals ${you} by ${BERRY_HEALS}.`] }
    : { title: 'Berries', lines: [`${EVOLVE_COST[0]} berries and a swap evolve a monster, ${EVOLVE_COST[1]} do it a second time.`, `Once both of ${your} monsters have their last form, every berry heals ${you} by ${BERRY_HEALS}.`] };
}

/** What is so there and nowhere else, as [sign, words]. */
export function specialOf(arena) {
  const { keeps } = ARENAS[arena];
  return [keeps && ['charge', `Monsters keep charge for up to ${keeps} big moves here`]].filter(Boolean);
}

/** What a match of four and one of five or more set off, as [sign, words]. */
export const powerLines = (arena) => [['four', LARGE], ['five', LARGE + 1]].map(([key, n]) => { const does = ARENAS[arena].power[key]; return [signsOf(does)[0][0], `Match ${n}: ${phraseFor(does, { placed: true })}`]; });
/** The arena in a line, for the lobby. */
export const arenaLine = (arena) => [...powerLines(arena), ...specialOf(arena)].map(([, words]) => `${words}.`).join(' ');

const signed = (title, lines) => ({ title, signs: lines.map(([sign]) => sign), lines: lines.map(([, words]) => `${words}.`) });
/** The arena: its power, what sets it off, and what is special about it. Every line has its sign, and says first what one has to know. */
export function arenaCard(arena) {
  const { name, power: { name: called, four, five } } = ARENAS[arena], says = (does) => sentencesFor(does, { placed: true })[0].replace(/\.$/, ''), [[sign]] = signsOf(four);
  return signed(`${name}: ${called}`, [
    [sign, `Match ${LARGE}. ${says(four)}`],
    [sign, `Match ${LARGE + 1} or more. ${says(five)}`],
    ['swap', `One more swap. Both bring that as well`],
    ...specialOf(arena),
  ]);
}

/** How the battle begins, as a title and what makes up for it. `mine`: whether I start; `name`: of the other one. */
export const startLine = (mine, name) => [mine ? 'You start' : `${name} starts`, START_SWAPS < SWAPS ? `with ${count(START_SWAPS, 'swap')}` : ''];

/** Charge that will not be there any more in the next turn. Where a monster keeps more of it than elsewhere, that is said before anything is lost. */
function chargeCard(mon, s) {
  const over = Object.entries(surplus(s.arena, mon)).map(([g, n]) => `${n} ${GEM_NAMES[g]}`), most = keepsCharge(s.arena), rule = most > 1 ? `Here a monster keeps charge for up to ${most} big moves.` : 'A monster keeps no more than its big move costs.';
  if (over.length) return [{ title: 'Too much charge', lines: [`${over.join(' and ')} will fade when the turn ends.`, rule] }];
  return most > 1 ? [{ title: 'Charge', lines: [rule] }] : [];
}

/** Several of them on one: what gems off the board are good for is explained once. */
const together = (cards) => { const said = new Set(); return cards.map((card) => ({ ...card, lines: card.lines.filter((x) => !EXPLAINS.test(x) || (!said.has(x) && said.add(x))) })); };
/** All about a click on the monster, and about what lies at its feet. */
export const growCards = (mon, s, who) => together([evolveCard(mon, s, who), lastCard(mon, s, who), ...(s ? chargeCard(mon, s) : [])]);
export const allCards = (mon, s, who) => together([moveCard(mon, 0, s, who), moveCard(mon, 1, s, who), ...growCards(mon, s, who)]);
