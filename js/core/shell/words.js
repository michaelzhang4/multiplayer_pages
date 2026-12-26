// How the shell speaks about people and numbers.

/** Ana. Ana and Ben. Ana, Ben and Cem. */
export const names = (list) => (list.length < 2 ? list[0] ?? '' : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
export const are = (n) => (n === 1 ? 'is' : 'are');

const NUMBERS = ['nobody', 'one', 'two', 'three', 'four'];
export const number = (n) => NUMBERS[n] ?? String(n);

/** How many can play a game: "2 players", "2–4 players". */
export const howMany = ([min, max]) => `${min === max ? min : `${min}–${max}`} players`;
