// What the cards say about a monster, short and in full: for each move and for both evolutions a title, the price, and everything it does, with the
// numbers of this moment. Once it has evolved, that is what evolving did, and what it does every turn.
// It is written from the same effects as the rules use (effects.js), so it cannot promise something else than what happens.
import { ARENAS, keepsCharge } from './arenas.js';
import { EXPLAINS, count, everyTurn, gainFor, gemsIn, lastingFor, lastsFor, pastFor, people, phraseFor, sentencesFor, sized, times, wordsFor } from './effects.js';
import { BERRY_HEALS, EVOLVE_COST, FIRST_STRIKE, LARGE, RED_MOON, START_SWAPS, SWAPS, USES, mostOf, surplus } from './logic.js';
import { LAST_FORM, ROSTER, askOf, effectsOf, everyOf, movesOf, priceOf } from './roster.js';
import { signsOf } from './signs.js';

/** What the next hit of a player gets on top. For whoever is not to move it will be the first one of a turn. */
export function bonuses(s, seat) {
  const { next, rage } = s.players[seat], stopped = s.players[1 - seat].bridge === 1 || (s.turn !== seat && s.players[1 - seat].bridge > 0);
  return { next, rage, extra: next + rage, stopped, first: !stopped && (s.turn !== seat || s.fresh) ? FIRST_STRIKE : 0, twice: s.turns >= RED_MOON };
}

/**
 * Whose monster it is, and how things stand, for one of its moves or for all of it. `who`: { seat, mine, name }; `s`: the state on screen, whose
 * numbers count only once the battle has begun. A move that cannot be paid yet is shown as it will be for the least it costs.
 */
function standing(s, { seat, mine, name }, mon, k) {
  if (!s || s.phase === 'pick') return { mine, name };
  const { lastMove: last } = s, ask = k === undefined ? null : askOf(mon, k);
  return {
    mine, name, overtime: s.turn === seat && s.overtime > 0, ...bonuses(s, seat),
    at: { me: s.players[seat], foe: s.players[1 - seat], board: s.board, move: { used: mon.used, paid: ask ? priceOf(mon, k) ?? ask.pay : {} } }, ask: ask?.get && ask,
    last: last && { name: movesOf(last)[last.k].name, effects: effectsOf(last, last.k), move: last },
  };
}

// ---------------------------------------------------------------- the short words. `mon` as it is in the state; without `s` as they are while choosing

/** On a move: '4 hits of 3, 1 more per use'. One that cannot be used again in this turn says that instead. */
export const moveLine = (mon, k, s, seat) => (mon.fired?.[k] >= USES ? `Used ${times(USES)} this turn` : wordsFor(effectsOf(mon, k), standing(s, { seat, mine: true }, mon, k)));
/** What its next evolution brings, and nothing once there is none. */
export const nextLine = (mon, s, seat) => { const { evolved = 0 } = mon; return evolved < LAST_FORM ? gainFor(ROSTER[mon.id].evolve[evolved], { ...standing(s, { seat, mine: true }, mon), moves: movesOf(mon) }) : ''; };
/** What its evolutions have left behind: what comes every turn, and what is different for good. */
export function hasLine(mon) {
  const { evolve, forms } = ROSTER[mon.id], brings = (ending) => everyTurn(everyOf(mon).filter(({ ends }) => ends === ending).flatMap((x) => x.does), ending);
  return [brings(false), brings(true), ...evolve.slice(0, mon.evolved).flatMap((gain, i) => lastsFor(gain, { moves: forms[i].moves }))].filter(Boolean).join('. ');
}

/** What an attack costs its own side right now, because of the other side's spikes: all of its hits, even if that is more than it has left. The hit that ends the battle costs nothing. */
export function stingOf(mon, k, s, seat) {
  const foe = s.players[1 - seat], { extra, first, twice, stopped, at, last } = standing(s, { seat, mine: true }, mon, k);
  if (!foe.spikes) return 0;
  const does = effectsOf(mon, k), real = !does[0].echo ? sized(does, at) : last ? sized(last.effects, { ...at, move: last.move }) : [];
  let cost = 0, left = foe.hp + foe.shield, blow = 0;
  for (const { hit, times = 1, pierce } of real.filter((e) => e.hit !== undefined)) {
    for (let i = 0; i < times; i++, blow++) {
      left -= blow === 0 && stopped ? 0 : (hit + extra + (blow ? 0 : first)) * (twice ? 2 : 1);
      if (!foe.stand && left <= (pierce ? foe.shield : 0)) return cost;
      cost += foe.spikes;
    }
  }
  return cost;
}

// ---------------------------------------------------------------- the full text

/** `cost` is what it asks for right now, see `askOf`; `all` and `get` are there as well. */
export function moveCard(mon, k, s, who) {
  const at = standing(s, who, mon, k), { pay: cost, ...more } = askOf(mon, k), held = at.at?.me.held ?? 0, used = mon.fired?.[k] ?? 0;
  return {
    title: movesOf(mon)[k].name, cost, ...more,
    lines: [
      ...sentencesFor(effectsOf(mon, k), at),
      at.at && s.turn === who.seat && USES < Infinity && (used > 0 || !who.all) && `Used ${used} of ${USES} this turn${used < USES ? '' : ', so it cannot be used again before the next one'}.`,
      held > 0 && `Frozen for ${held === 1 ? 'one more turn' : `${held} more turns`}: it cannot be used.`,
    ].filter(Boolean),
  };
}

/** What becoming that form will bring, for its price, or what it did and what is so since then. What comes every turn is about turns to come, so no number of the moment is in it. */
function formCard(mon, form, s, who) {
  const { names: { [form]: title }, evolve: { [form - 1]: gain }, forms: { [form - 1]: { moves } } } = ROSTER[mon.id], { mine, name } = who;
  const does = sentencesFor(gain.every, { mine, name, every: true, firm: s?.players[who.seat]?.firm > 0 }), always = `at the ${gain.ends ? 'end' : 'start'} of each of ${people(mine, name).your} turns:`, every = (begin) => (does.length ? [begin, ...does] : []);
  if (mon.evolved >= form) return { title, lines: [...pastFor(gain, { ...who, moves }), ...every(`A${always.slice(1)}`)] };
  const at = { ...standing(s, who, mon), moves, growing: true };
  return { title, cost: { B: EVOLVE_COST[form - 1] }, swap: 1, lines: [...sentencesFor(gain.once, at), ...lastingFor(gain.always, at), ...every(`${gain.ends || (gain.later && !gain.once.length) ? 'From now on' : gain.later ? 'Then' : 'Now, and'} ${always}`)] };
}
export const evolveCard = (mon, s, who) => formCard(mon, 1, s, who);
export const lastCard = (mon, s, who) => formCard(mon, LAST_FORM, s, who);

/** The berries of a player: what they are for, and what they do once there is nothing left to evolve. */
export function berryCard({ mine, name }, full) {
  const { you, your } = people(mine, name);
  return full ? { title: 'Berries heal', lines: [`Both of ${your} monsters have their last form: every berry ${you} ${mine ? 'collect' : 'collects'} heals ${you} by ${BERRY_HEALS}.`] }
    : { title: 'Berries', lines: [`${EVOLVE_COST[0]} berries and a swap evolve a monster, ${EVOLVE_COST[1]} do it a second time.`, `Once both of ${your} monsters have their last form, every berry heals ${you} by ${BERRY_HEALS}.`] };
}

/** What is so there and nowhere else, as [sign, words]. */
export function specialOf(arena) {
  const { keeps } = ARENAS[arena];
  return [keeps && ['charge', `Monsters keep ${keeps} times as much charge here`]].filter(Boolean);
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

/** How much charge it can keep, and what will not be there any more in the next turn. `team`: the one it is in. */
function chargeCard(mon, arena, team) {
  const most = mostOf(arena, mon, team), each = Object.values(most), same = each.length > 2 && new Set(each).size === 1, over = mon.charge ? surplus(arena, mon, team) : {}, lost = Object.keys(over).length > 0;
  const keeps = `When the turn ends it keeps up to ${same ? `${each[0]} of every colour` : gemsIn(most)}${keepsCharge(arena) > 1 ? ', more than anywhere else' : ''}.`;
  return { title: lost ? 'Too much charge' : 'Charge', lines: [...(lost ? [`${gemsIn(over)} will fade when the turn ends.`] : []), keeps] };
}

/** Several of them on one: what gems off the board are good for is explained once. */
const together = (cards) => { const said = new Set(); return cards.map((card) => ({ ...card, lines: card.lines.filter((x) => !EXPLAINS.test(x) || (!said.has(x) && said.add(x))) })); };
/** All about a click on the monster, and about what lies at its feet. While choosing there is no `s`, but `who.arena` can say where it will be. */
export const growCards = (mon, s, who) => together([evolveCard(mon, s, who), lastCard(mon, s, who), chargeCard(mon, s?.arena ?? who.arena, s?.players[who.seat]?.team)]);
export const allCards = (mon, s, who) => together([...[0, 1].map((k) => moveCard(mon, k, s, { ...who, all: true })), ...growCards(mon, s, who)]);
