// The flights: real airports, with the tracks, extra boards and ability cards of the original. Every space of an approach, from where we start to the
// airport itself, is one word: how many planes wait there, one "d" for each time the traffic die falls when a round starts there, and in brackets the
// positions the axis may have when the plane leaves it (minus leans towards the pilot).

/** How hard a flight is, and the altitudes, in thousands of feet, that bring a reroll. */
export const LEVELS = Object.freeze({
  green: { name: 'Easy', rerolls: [6, 2] }, yellow: { name: 'Tricky', rerolls: [6, 2] }, red: { name: 'Hard', rerolls: [6] }, black: { name: 'Heroic', rerolls: [6] },
});

const AIRPORTS = {
  YUL: 'Montréal', LHR: 'London', HND: 'Tokyo', OSL: 'Oslo', ATL: 'Atlanta', PRG: 'Prague', TGU: 'Tegucigalpa', GIG: 'Rio de Janeiro', KEF: 'Keflavík', KUL: 'Kuala Lumpur', PBH: 'Paro',
};

const WORD = /^(\d)(d*)(?:\[([-\d,]+)\])?$/;
function space(word) {
  const [, planes, dice, curve] = WORD.exec(word);
  return Object.freeze({ planes: Number(planes), dice: dice.length, curve: curve ? Object.freeze(curve.split(',').map(Number)) : null });
}

/**
 * boards: 'fuel' (kerosene), 'leak' (kerosene that leaks), 'intern', 'wind', 'ice' (ice brakes), 'clock' (a minute for each round).
 * cards: how many ability cards the crew chooses. more: what else sets a flight apart from its level, `rerolls` or the round it begins in (`first`).
 */
function flight(code, level, track, boards = '', cards = 0, more = {}) {
  return [`${code.toLowerCase()}-${level}`, Object.freeze({
    code, name: AIRPORTS[code], level, rerolls: LEVELS[level].rerolls, first: 0, spaces: Object.freeze(track.split(' ').map(space)), boards: Object.freeze(boards ? boards.split(' ') : []), cards, ...more,
  })];
}

export const FLIGHTS = Object.freeze(Object.fromEntries([
  flight('YUL', 'green', '0 0 1 2 1 3 2'),
  flight('LHR', 'green', '0d 1 1d 2 2d 2'),
  flight('HND', 'green', '0dd 1 1[-1,0] 2 1[-2,-1] 0[-2,-1,0] 2 1'),
  flight('OSL', 'green', '0dd 0 1 0d 1 1 1 0', 'fuel'),
  flight('ATL', 'green', '0dddd 0 0d 0 1d 2d 1 2', 'intern'),
  flight('PRG', 'green', '0d 0[-1,0] 1d 1[1,2] 0 1d 1 1', 'fuel', 2),

  flight('LHR', 'yellow', '1dd 1 1d 2d 1d 2', 'intern'),
  flight('TGU', 'yellow', '0ddd 1[-2,-1] 1[-1,0] 1[-2,-1] 1', 'fuel', 2),
  flight('GIG', 'yellow', '0dd 0 2 1d 2d 3 1', 'wind', 1),
  flight('KEF', 'yellow', '0dd 0 1d 1 1d 0', 'ice', 1),
  flight('PRG', 'yellow', '0 0 1 3d 0 3d 2 3', 'leak', 2),
  flight('KUL', 'yellow', '0dd 0[1,2] 1 1d[0,1] 0[1,2] 1 1[1,2] 1', 'fuel', 1),
  flight('ATL', 'yellow', '0d 1d 0[-1,0,1] 2dd 2d 1 3[1,2] 1', 'leak', 1),

  flight('PBH', 'red', '0ddd 1 1[-2,-1] 1d[-2,-1,0] 1[1,2] 1', 'fuel clock', 2),
  flight('HND', 'red', '1ddd 0[-1,0] 1 1d[-2,-1] 1d[-1,0] 2d 1[-2,-1] 1', 'fuel intern', 1),
  flight('GIG', 'red', '0ddd 1 2d 2 1d 1 2', 'wind leak', 2),
  flight('OSL', 'red', '1ddd 0 1d 0 0d 1 0d 0', 'leak ice', 2),
  flight('TGU', 'red', '0ddd 1[-2,-1] 1dd[-1,0] 1[-2,-1] 2', 'fuel wind', 2),

  flight('KEF', 'black', '0dd 0[-2,-1,0] 2d 1[0,1,2] 1[-1,0,1] 0', 'wind ice', 2),
  flight('KUL', 'black', '0ddd 0[0,1] 1d 0[-2] 1[-1,0] 1d[0,1] 1[1,2] 1', 'fuel clock', 2),
  flight('PBH', 'black', '1ddd 0 1d[-2,-1] 1d[-2,-1] 1d[2] 1', 'fuel clock', 2),
]));
export const DEFAULT_FLIGHT = 'yul-green';

/** The flight the options of the lobby name: a level, and under the name of each level the airport chosen there. */
export function flightOf(options) {
  const id = options?.[options?.level];
  return typeof id === 'string' && Object.hasOwn(FLIGHTS, id) ? id : DEFAULT_FLIGHT;
}
