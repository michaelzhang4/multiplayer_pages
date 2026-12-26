// What the card says about each part of the cockpit: its rule in full, in a sentence or two, with the numbers of the moment. First the title.
import { LAST_ROUND, holdUpTo, oneUpTo, spaceOf, stopUpTo } from './logic.js';

const HOW_MANY = ['no', 'one', 'two', 'three'], TIMES = ['', 'once', 'twice', 'three times'];
const and = (list, word = 'and') => (list.length > 1 ? `${list.slice(0, -1).join(', ')} ${word} ${list.at(-1)}` : list[0] ?? '');

/** The positions of the axis a curve allows, in words: "level, or one or two to the left". */
export function positions(curve) {
  const side = (list, name) => list.length && `${and(list.sort().map((n) => HOW_MANY[n]), 'or')} to the ${name}`;
  return [curve.includes(0) && 'level', side(curve.filter((t) => t < 0).map((t) => -t), 'left'), side(curve.filter((t) => t > 0), 'right')].filter(Boolean).join(', or ');
}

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
    const stop = stopUpTo(state);
    return ['Engines', 'Each of us puts a die here every round. The sum is our speed.',
      state.round === LAST_ROUND ? (stop ? `On the runway the brakes stop us up to speed ${stop}.` : 'On the runway nothing stops us without a brake.') : `Up to ${holdUpTo(state)} we stay where we are, up to ${oneUpTo(state)} we fly one space, above that two.`];
  },
  gear: () => ['Gear', 'Each part that comes down moves the pilot\'s marker on the speed dial up by one. All three have to be down for the landing.'],
  flaps: () => ['Flaps', 'From left to right. Each one moves the co-pilot\'s marker on the speed dial up by one. All four have to be out for the landing.'],
  brakes: () => ['Brakes', 'From left to right. They work in the last round: with one we stop up to speed 2, with two up to 4, with three up to 6.'],
  radio: () => ['Radio', 'Sends one plane away, as many spaces ahead as the die says. 1 is our own space.'],
  coffee: () => ['Coffee', 'Any die makes one, and there is room for three. Each of us can use them: one coffee changes a die by one as it is put down.'],
  reroll: (state) => [state.rerolls === 1 ? 'One reroll' : `${state.rerolls || 'No'} rerolls`, 'Either of us can use one at any time. Then we both may roll any of the dice we still hold again, once.'],
};
