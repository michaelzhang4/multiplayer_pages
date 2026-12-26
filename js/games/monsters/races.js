// The race of an arena: whoever has so much of something first gets the prize. Then it rests until the turn goes to the other player, both
// start again at 0, and so on until the battle ends. Which race an arena has, how far it goes and what it brings is in arenas.js. In here is
// what can be counted, and the words for it.
//
// sign       from art.js, or the letter of a gem
// goal(n)    what there is to do, as it follows 'First to'
// count(e, seat)   what one step of an action brings `seat`, whose turn it is. The steps are listed in logic.js
// counts     what one might ask about it, for the card of the arena
// oneTurn    it has to be done within a single turn, so every turn begins at 0
import { phraseFor, times } from './effects.js';
import { ROSTER } from './roster.js';

export const RACES = {
  attacks: { sign: 'sword', goal: (n) => `attack ${times(n)}`, count: (e) => (e.t === 'fire' && ROSTER[e.id].moves[e.k].does.some((x) => x.hit || x.payback || x.echo) ? 1 : 0), counts: 'A move counts once, however often it hits' },
  fruit: { sign: 'B', goal: (n) => `spend berries ${times(n)}`, count: (e) => (e.t === 'evolve' || e.t === 'redeem' ? 1 : 0), counts: 'Evolving and the reward both count' },
  burst: { sign: 'burst', goal: (n) => `deal ${n} damage in one turn`, count: (e, seat) => (e.t === 'hit' && e.seat !== seat ? e.n : 0), counts: 'What a shield takes counts too', oneTurn: true },
  gems: { sign: 'gems', goal: (n) => `collect ${n} gems`, count: (e) => (e.t === 'clear' ? new Set(e.groups.flatMap(([, cells]) => cells)).size : 0), counts: 'What a move collects counts too' }, // a rainbow gem can be in two groups at once
  large: { sign: 'four', goal: (n) => `make ${n === 1 ? 'a match' : `${n} matches`} of 4 or more`, count: (e) => (e.t === 'clear' && e.by === 'match' ? e.groups.filter(([, cells]) => cells.length > 3).length : 0), counts: 'Matches that follow by themselves count too' },
  shield: { sign: 'shield', goal: (n) => `gain ${n} shield`, count: (e, seat) => (e.t === 'shield' && e.seat === seat ? e.n : 0), counts: 'Shield from the arena counts too' },
  health: { sign: 'heart', goal: (n) => `gain ${n} health`, count: (e, seat) => ((e.t === 'heal' || e.t === 'max') && e.seat === seat ? e.n : 0), counts: 'Healing at full health does not count' },
};

/** 'First to attack 5 times' */
export const goalOf = ({ by, n }) => `First to ${RACES[by].goal(n)}`;
/** 'First to attack 5 times: 14 damage' */
export const raceLine = (race) => `${goalOf(race)}: ${phraseFor(race.prize)}`;
