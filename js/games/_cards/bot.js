// The smallest bot, see "Bots" in ARCHITECTURE.md. It plays by three rules, and knows what a person on its seat sees and nothing else.
/** What this seat does next: { action, after }, or null if there is nothing for it to do. */
export default function bot(state, seat, { random }) {
  const { hand, table } = state; // the hand is in order, the lowest card first
  if (state.over || state.turn !== seat || !hand.length) return null;
  const enough = hand.find((card) => card > Math.max(...table)), isLast = table.every((card, i) => i === seat || card !== null || state.away[i] || !state.left[i]);
  // Nothing to win: away with the lowest. The last one takes the round with the lowest card that is enough. Everybody else plays the highest one, if it is a good one.
  const card = enough === undefined ? hand[0] : isLast ? enough : hand.at(-1) > 13 ? hand.at(-1) : hand[0];
  return { action: { type: 'play', card }, after: 900 + 600 * random() };
}
