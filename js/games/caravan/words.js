// Everything Spice Caravan says in words: on the card with the full text, to a screen reader, and as names of the controls.
import { CARDS, ORDERS, SPICES } from './cards.js';

const MANY = ['mustard', 'chillies', 'bay', 'cloves'];
export const list = (parts) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] ?? '');
/** [2, 1, 0, 0] -> '2 mustard and 1 chilli' */
export const goodsWords = (spices) => list(spices.flatMap((n, k) => (n ? [`${n} ${n > 1 ? MANY[k] : SPICES[k]}`] : [])));
export const several = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const often = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** What a trader's card does. */
export function cardWords(id) {
  const card = CARDS[id];
  if (card.kind === 'take') return `Take ${goodsWords(card.get)}`;
  if (card.kind === 'raise') return `Raise spices, ${several(card.steps, 'step')} in all`;
  return `Trade ${goodsWords(card.give)} for ${goodsWords(card.get)}, as often as you like`;
}

export const coinWords = (coin) => (coin === 3 ? 'gold coin, 3 points' : coin === 1 ? 'silver coin, 1 point' : '');
export const orderWords = (id, coin = 0) => `${several(ORDERS[id].points, 'point')}${coin ? ` and a ${coinWords(coin)}` : ''} for ${goodsWords(ORDERS[id].need)}`;

/** One event, without the name of whoever it was. */
export function eventWords(e) {
  if (e.type === 'play') {
    const card = CARDS[e.card];
    if (card.kind === 'take') return `took ${goodsWords(card.get)}`;
    if (card.kind === 'raise') return `raised ${list(e.ups.map((k) => SPICES[k]))}`;
    return `traded ${goodsWords(card.give)} for ${goodsWords(card.get)}${e.times > 1 ? `, ${often(e.times)}` : ''}`;
  }
  if (e.type === 'buy') return `took the trader: ${cardWords(e.card).toLowerCase()}`;
  if (e.type === 'deliver') return `delivered an order: ${orderWords(e.order, e.coin)}`;
  if (e.type === 'rest') return `rested. ${several(e.back, 'card')} back`;
  if (e.type === 'undo') return 'took it back';
  if (e.type === 'away') return 'is away. The game goes on';
  if (e.type === 'back') return 'is back';
  return '';
}
