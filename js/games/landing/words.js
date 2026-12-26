// What the card says about each part of the cockpit: its rule in full, in a sentence or two, with the numbers of the moment. First the title.
import { ICE_SPEED, IDLE_BURN, LAST_ROUND, MAX_COFFEE, MAX_REROLLS, hasBoard, holdUpTo, oneUpTo, spaceOf, spareRerolls, stopUpTo, windOf } from './logic.js';

const HOW_MANY = ['no', 'one', 'two', 'three'], TIMES = ['', 'once', 'twice', 'three times', 'four times'];
const and = (list, word = 'and') => (list.length > 1 ? `${list.slice(0, -1).join(', ')} ${word} ${list.at(-1)}` : list[0] ?? '');
export const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/** The positions of the axis a curve allows, in words: "level, or one or two to the left". */
export function positions(curve) {
  const side = (list, name) => list.length && `${and(list.sort().map((n) => HOW_MANY[n]), 'or')} to the ${name}`;
  return [curve.includes(0) && 'level', side(curve.filter((t) => t < 0).map((t) => -t), 'left'), side(curve.filter((t) => t > 0), 'right')].filter(Boolean).join(', or ');
}

/** The ability cards: what they are called, and what they do. */
export const CARD_TEXTS = {
  anticipation: ['Anticipation', 'Every round, whoever starts may roll one die again before placing the first.'],
  adaptation: ['Adaptation', 'Once in the flight, each of us may turn a die upside down: 1 and 6, 2 and 5, 3 and 4.'],
  mastery: ['Mastery', 'Two equal dice on the engines bring a reroll.'],
  synchronisation: ['Synchronisation', 'A die on the gear and one on the flaps: the traffic die falls, and the co-pilot places it on any free slot.'],
  together: ['Working Together', 'Once a round, one of my dice for one of yours.'],
  control: ['Control', 'Two equal dice on the axis bring a coffee.'],
};
/** What has become of a card, seen from my seat. */
const SO_FAR = {
  anticipation: (state) => state.spent.includes('anticipation') && 'Used for this round.',
  adaptation: (state, me) => (state.flipped[me] ? 'You have used yours.' : state.flipped[1 - me] && 'Your partner has used theirs.'),
  mastery(state) { const left = spareRerolls(state); return `There are ${HOW_MANY[MAX_REROLLS]} rerolls in all, those at the altitudes included: ${left ? `${HOW_MANY[left]} ${left > 1 ? 'are' : 'is'} left to win` : 'none is left to win now'}.`; },
  synchronisation: (state) => state.spent.includes('synchronisation') && 'It has fallen in this round.',
  together: (state) => state.spent.includes('together') && 'Used for this round.',
  control: (state) => state.coffee === MAX_COFFEE && 'The cups are full.',
};

export const ABOUT = {
  /** `i` counts from the start of the approach, the title from where we are. */
  space(state, i) {
    const { dice, curve } = spaceOf(state, i), n = state.traffic[i], here = i === state.pos, end = i === state.traffic.length - 1;
    if (i < state.pos) return null;
    return [
      end ? 'The airport' : here ? 'Our space' : `Space ${i - state.pos + 1}`,
      end && 'Be here at 0 ft, and never fly past it.',
      n > 0 && (end ? `${n === 1 ? 'One plane' : `${n} planes`} to send away before we land.` : `${n === 1 ? 'One plane' : `${n} planes`}. ${n === 1 ? 'It has' : 'They have'} to be gone before we fly on from ${here ? 'here' : 'there'}.`),
      curve && `A curve: we only fly on from ${here ? 'here' : 'there'} with the axis ${positions(curve)}.`,
      dice > 0 && `Each round that starts ${here ? 'here' : 'there'}, the traffic die falls${dice > 1 ? ` ${TIMES[dice]}` : ''}: it brings a plane 2 to 5 spaces ahead, our own being 1.`,
    ];
  },
  altitude: () => ['Altitude', 'Every round takes us down by 1000 ft. At 0 ft we land.', 'The colour says who starts the round, the arrow brings a reroll.'],
  axis(state) {
    const { curve } = spaceOf(state);
    return ['Axis', 'Each of us puts a die here every round. The plane tilts towards the higher one by the difference and stays tilted. Three marks to a side, and it rolls over.',
      curve && state.round < LAST_ROUND ? `To fly on from here it has to be ${positions(curve)}.` : 'For the landing it has to be level.'];
  },
  engine(state) {
    const stop = stopUpTo(state), wind = windOf(state);
    return ['Engines', `Each of us puts a die here every round. The sum is our speed${wind ? `, and the wind makes it ${Math.abs(wind)} ${wind > 0 ? 'more' : 'less'}` : ''}.`,
      state.round < LAST_ROUND ? `Up to ${holdUpTo(state)} we stay where we are, up to ${oneUpTo(state)} we fly one space, above that two.`
        : hasBoard(state, 'ice') ? `On the ice we stop up to speed ${ICE_SPEED}, with all four brakes out.` : stop ? `On the runway the brakes stop us up to speed ${stop}.` : 'On the runway nothing stops us without a brake.'];
  },
  gear: () => ['Gear', 'Each part that comes down moves the pilot\'s marker on the speed dial up by one. All three have to be down for the landing.'],
  flaps: () => ['Flaps', 'From left to right. Each one moves the co-pilot\'s marker on the speed dial up by one. All four have to be out for the landing.'],
  brakes: () => ['Brakes', 'From left to right. They work in the last round: with one we stop up to speed 2, with two up to 4, with three up to 6.'],
  ice: () => ['Ice brakes', 'From left to right. Each takes two dice of its number in the same round: the upper one from the pilot, the lower one from either of us.', `All four have to be out for the landing. Then we stop up to speed ${ICE_SPEED}.`],
  radio: () => ['Radio', 'Sends one plane away, as many spaces ahead as the die says. 1 is our own space.'],
  coffee: () => ['Coffee', 'Any die makes one, and there is room for three. Each of us can use them: one coffee changes a die by one as it is put down.'],
  fuel: (state) => ['Fuel', ...(hasBoard(state, 'leak') ? ['The tank leaks. Each round it loses the difference between our two engine dice, and one more.']
    : [`Once a round, a die from either of us can go here: it burns as much as it shows. A round without one burns ${IDLE_BURN}.`]), `${state.fuel < 1 ? 'Nothing' : state.fuel} is left. Below 0 the flight is over.`],
  intern: () => ['Intern', 'Any die here, except one like the number on your side: you get that number, and put it down at once as if it were a die.', 'No coffee changes it, and it makes none. All six have to be used before we land.'],
  wind: (state) => ['Wind', 'After each round\'s axis, our nose turns by the tilt, one number to that side for each mark. The number in the middle goes on top of the engines.', `Now that is ${signed(windOf(state))}.`],
  clock: () => ['One minute', 'It starts when we have both rolled. When it is over the round ends at once, and no more dice are placed.'],
  reroll: (state) => [state.rerolls === 1 ? 'One reroll' : `${state.rerolls || 'No'} rerolls`, 'Either of us can use one at any time. Then we both may roll any of the dice we still hold again, once.'],
  card: (state, card, me) => [...CARD_TEXTS[card], SO_FAR[card](state, me)],
};
