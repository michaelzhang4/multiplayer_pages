// The flights: real airports, and the tracks of the original. Every space of an approach, from where we start to the airport itself, is one word:
// how many planes wait there, one "d" for each time the traffic die falls when a round starts there, and in brackets the positions the axis may
// have when the plane leaves it (minus leans towards the pilot).

const WORD = /^(\d)(d*)(?:\[([-\d,]+)\])?$/;
function space(word) {
  const [, planes, dice, curve] = WORD.exec(word);
  return Object.freeze({ planes: Number(planes), dice: dice.length, curve: curve ? Object.freeze(curve.split(',').map(Number)) : null });
}
const flight = (code, name, level, track) => Object.freeze({ code, name, level, spaces: Object.freeze(track.split(' ').map(space)) });

export const FLIGHTS = Object.freeze({
  'yul-green': flight('YUL', 'Montréal', 'green', '0 0 1 2 1 3 2'),
  'lhr-green': flight('LHR', 'London Heathrow', 'green', '0d 1 1d 2 2d 2'),
  'hnd-green': flight('HND', 'Tokyo Haneda', 'green', '0dd 1 1[-1,0] 2 1[-2,-1] 0[-2,-1,0] 2 1'),
});
export const DEFAULT_FLIGHT = 'yul-green';

/** The altitudes, in thousands of feet, that bring a reroll. The harder flights have the other side of the altitude track. */
export const REROLLS_AT = Object.freeze({ green: [6, 2], yellow: [6, 2], red: [6], black: [6] });
