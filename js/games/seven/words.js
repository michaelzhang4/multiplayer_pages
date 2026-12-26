// Everything that is said in words. Names are what somebody has typed, so all of this only ever ends up in text nodes.
import { BONUS, COPIES, KNOT, PATCH, PLUS, PUMP, TWICE, isNumber } from './logic.js';

const THINGS = { [KNOT]: 'Knot', [PUMP]: 'Pump', [PATCH]: 'Patch' };
const COUNT = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const cardName = (card) => THINGS[card] ?? (card === TWICE ? '×2' : isNumber(card) ? String(card) : `+${PLUS[card]}`);
const one = (card) => (isNumber(card) ? `${card === 8 || card === 11 ? 'an' : 'a'} ${card}` : cardName(card));

/** What somebody has to decide with a special card in their hand. */
export const question = (card) => ({ [KNOT]: 'Who has to stay?', [PUMP]: 'Who takes three cards?', [PATCH]: 'Who gets the spare Patch?' })[card] ?? '';

/**
 * What has just happened, in one short sentence.
 * @param {object} step     see logic.js
 * @param {object} o        name(seat), me: my own seat, sum: what the hand of this seat is worth now, round
 */
export function news(step, { name, me, sum, round }) {
  const { k, seat, card, as } = step, mine = seat === me, who = mine ? 'You' : name(seat), whom = mine ? 'you' : name(seat), is = (a, b) => (mine ? a : b);
  switch (k) {
    case 'card': return as === 'double' ? `Two ${card}s: ${whom} ${is('are', 'is')} out`
      : as === 'saved' ? `A second ${card}: the Patch saves ${whom}`
        : as === 'patch' ? `${who} ${is('have', 'has')} a Patch`
          : as === 'special' ? `${who} ${is('turn', 'turns')} up a ${cardName(card)}`
            : as === 'kept' ? `A ${cardName(card)}, for after the Pump`
              : `${who} ${is('take', 'takes')} ${one(card)}`;
    case 'give': return card === KNOT ? `The Knot: ${whom} ${is('stay', 'stays')} with ${sum}`
      : card === PUMP ? `The Pump: ${whom} ${is('take', 'takes')} three cards` : `The spare Patch goes to ${whom}`;
    case 'drop': return `The ${cardName(card)} goes away unused`;
    case 'stay': return `${who} ${is('stay', 'stays')} with ${sum}`;
    case 'leave': return `${who} ${is('are', 'is')} away`;
    case 'back': return `${who} ${is('are', 'is')} back for the next round`;
    case 'shuffle': return 'The used cards are the new pile';
    case 'end': return step.seven === null ? `Round ${round} is over` : `Seven for ${step.seven === me ? 'you' : name(step.seven)}: ${BONUS} points more`;
    case 'round': return `Round ${step.round}`;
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
  if (card === KNOT) return { title: 'Knot', text: 'Whoever gets it has to stay, with the points they have.' };
  if (card === PUMP) return { title: 'Pump', text: 'Whoever gets it takes three cards, one after the other. A double or the seventh number ends it.' };
  if (card === PATCH) return { title: 'Patch', text: 'Saves you from one double: both cards go away. Nobody can have two of them.' };
  if (card === TWICE) return { title: '×2', text: 'The numbers count twice. Plus cards and the bonus do not.' };
  if (!isNumber(card)) return { title: cardName(card), text: `${PLUS[card]} points more. It is no number, so it is never a double.` };
  const all = COPIES[card];
  return { title: `Number ${card}`, text: all === 1 ? `The only ${card} in the game.` : `The game has ${COUNT[all]} of them. ${left ? `${left} ${left === 1 ? 'is' : 'are'} still in the pile.` : 'None is left in the pile.'}` };
}
export const SEVENTH = { title: 'The seventh number', text: `Seven different numbers end the round for everybody, and bring ${BONUS} points more.` };
