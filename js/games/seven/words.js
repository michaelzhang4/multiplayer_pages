// Everything that is said in words. Names are what somebody has typed, so all of this only ever ends up in text nodes.
import { BONUS, COPIES, FLIP_THREE, FREEZE, PLUS, SECOND_CHANCE, TWICE, isNumber } from './logic.js';

const SPECIAL = { [FREEZE]: 'Freeze', [FLIP_THREE]: 'Flip Three', [SECOND_CHANCE]: 'Second Chance' };
const COUNT = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const cardName = (card) => SPECIAL[card] ?? (card === TWICE ? '×2' : isNumber(card) ? String(card) : `+${PLUS[card]}`);
const one = (card) => (isNumber(card) ? `${card === 8 || card === 11 ? 'an' : 'a'} ${card}` : cardName(card));

/** A long name may be broken in the middle, where there is no other way: that is what a soft hyphen is for. */
export const breakable = (name) => name.replace(/[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}]{9,}/gu, (word) => { const all = [...word], half = Math.ceil(all.length / 2); return `${all.slice(0, half).join('')}\u00ad${all.slice(half).join('')}`; });

/** The large words for the big moments, and what comes after them. */
export const SHOUT = { bust: 'Bust!', seven: 'Flip 7!', freeze: 'Freeze!', three: 'Flip three!', chance: 'Second chance!' };

/** What somebody has to decide with a special card in their hand. */
export const question = (card) => ({ [FREEZE]: 'Who has to stay?', [FLIP_THREE]: 'Who takes three cards?', [SECOND_CHANCE]: 'Who gets this one?' })[card] ?? '';

/** How somebody stands in this round, in a word. */
export const standing = (out) => ({ stay: 'stayed', freeze: 'frozen', bust: 'no points', away: 'away' })[out] ?? 'this round';

/**
 * What has just happened, in one short sentence.
 * @param {object} step     see logic.js
 * @param {object} o        name(seat), me: my own seat, sum: what the hand of this seat is worth now
 */
export function news(step, { name, me, sum }) {
  const { k, seat, card, as } = step, mine = seat === me, who = mine ? 'You' : name(seat), whom = mine ? 'you' : name(seat), is = (a, b) => (mine ? a : b);
  switch (k) {
    case 'card': return as === 'double' ? `Two ${card}s: ${whom} ${is('are', 'is')} bust`
      : as === 'saved' ? `Two ${card}s: the Second Chance saves ${whom}`
        : as === 'chance' ? `${who} ${is('have', 'has')} a Second Chance`
          : as === 'special' ? `${who} ${is('turn', 'turns')} up a ${cardName(card)}`
            : as === 'kept' ? `A ${cardName(card)}, for after the Flip Three`
              : `${who} ${is('take', 'takes')} ${one(card)}`;
    case 'give': return card === FREEZE ? `Freeze: ${whom} ${is('stay', 'stays')} with ${sum}`
      : card === FLIP_THREE ? `Flip Three: ${whom} ${is('take', 'takes')} three cards` : `The Second Chance goes to ${whom}`;
    case 'drop': return `The ${cardName(card)} goes away unused`;
    case 'stay': return `${who} ${is('stay', 'stays')} with ${sum}`;
    case 'leave': return `${who} ${is('are', 'is')} away`;
    case 'back': return `${who} ${is('are', 'is')} back for the next round`;
    case 'shuffle': return 'The used cards are the new pile';
    case 'end': return step.seven === null ? '' : `Flip 7: ${BONUS} points more for ${step.seven === me ? 'you' : name(step.seven)}`;
    default: return '';
  }
}

/** How a round's points come about: (5 + 11) × 2 + 4. */
export function formula({ cards, extras, out }) {
  if (out === 'bust') return 'Bust: no points in this round.';
  const plus = extras.filter((card) => card !== TWICE).map((card) => PLUS[card]), twice = extras.includes(TWICE), sum = cards.join(' + ');
  const parts = [...(cards.length ? [twice ? `(${sum}) × 2` : sum] : []), ...plus, ...(cards.length >= 7 ? [`${BONUS} for seven`] : [])];
  return parts.length ? parts.join(' + ') : 'Nothing yet.';
}

/** The full text of a card: { title, text }. `left`: how many of it are in the pile. */
export function about(card, left) {
  if (card === FREEZE) return { title: 'Freeze', text: 'Whoever gets it has to stay: the points count, and the round is over for them.' };
  if (card === FLIP_THREE) return { title: 'Flip Three', text: 'Whoever gets it takes three cards, one after the other. A double or the seventh number ends it. A Freeze or another Flip Three among them waits until all three are there.' };
  if (card === SECOND_CHANCE) return { title: 'Second Chance', text: 'Saves you from one double: both cards go away. Nobody can have two of them, so the next one goes to somebody else.' };
  if (card === TWICE) return { title: '×2', text: 'The numbers count twice. Plus cards and the bonus do not.' };
  if (!isNumber(card)) return { title: cardName(card), text: `${PLUS[card]} points more. It is no number, so it is never a double.` };
  const all = COPIES[card];
  return { title: `Number ${card}`, text: all === 1 ? `The only ${card} in the game.` : `The game has ${COUNT[all]} of them. ${left ? `${left} ${left === 1 ? 'is' : 'are'} still in the pile.` : 'None is left in the pile.'}` };
}
export const SEVENTH = { title: 'Flip 7', text: `Seven different numbers end the round for everybody, and bring ${BONUS} points more.` };
