// Seven or Bust, how a bot plays: like a friend at the table, with a few plain rules. It goes by what lies on the table and by the points of everybody.
// How many of each card are left in the pile it does not look up, and it does not remember what went by in the rounds before.
import { BONUS, COPIES, FREEZE, SECOND_CHANCE, SEVEN, canStay, points } from './logic.js';
import { lasts } from './pace.js';

const ALL = COPIES.reduce((a, b) => a + b, 0);
const CARD = 9; // what one more card is worth to it, by rule of thumb. So it stays at about 25 points, later with low numbers

/** How likely the next card is a double, by eye: there are twelve 12s, and those that lie on the table cannot come any more. */
function danger(hands, seat) {
  const open = hands.flatMap(({ cards }) => cards), out = hands[seat].cards.map((card) => COPIES[card] - open.filter((c) => c === card).length);
  return hands[seat].chance ? 0 : out.reduce((a, b) => a + b, 0) / (ALL - open.length);
}

/** Whoever comes first by `worth`. If others are as good as equal, chance decides. */
function pick(seats, worth, random) {
  const most = Math.max(...seats.map(worth)), same = seats.filter((s) => worth(s) > most - 5);
  return same[Math.floor(random() * same.length)];
}

export default function bot(state, seat, { random }) {
  const { phase, turn, ask, hands, score, goal, last } = state;
  if (phase !== 'play' || (ask?.seat ?? turn) !== seat) return null; // the break between two rounds is ended by a person
  const plan = (action, think) => ({ action: { ...action, n: last.n }, after: Math.round(lasts(last) + think + 250 * random()) });
  const have = points(hands[seat]), total = (s) => score[s] + points(hands[s]), wins = (s) => total(s) >= goal;

  if (ask) {
    const others = ask.to.filter((s) => s !== seat), to = (worth) => plan({ type: 'give', to: pick(others, worth, random) }, 500);
    if (ask.card === SECOND_CHANCE) return to((s) => -total(s)); // to whoever is last
    // Whoever is frozen keeps what they have. So it goes to whoever is ahead and has little in front of them, and never makes somebody win
    if (ask.card === FREEZE) return to((s) => (wins(s) ? -goal : score[s] - points(hands[s])));
    // Three cards are welcome while there is nothing to lose. Otherwise they go to whoever has the most to lose
    if (hands[seat].cards.length < 2) return plan({ type: 'give', to: seat }, 500);
    return to((s) => (wins(s) ? goal : 0) + (hands[s].chance ? 0 : points(hands[s])));
  }

  if (!canStay(state, seat)) return plan({ type: 'card' }, 100);
  const best = Math.max(...score.map((_, s) => (s === seat ? 0 : total(s)))), risk = danger(hands, seat);
  if (best >= goal && best >= total(seat)) return plan({ type: 'card' }, 250); // to stay would be to lose
  if (wins(seat)) return plan({ type: 'stay' }, 250);
  if (!risk) return plan({ type: 'card' }, 100);
  // One more card as long as it is likely to bring more than it costs. With six numbers it may be the seventh
  const feel = (1 - risk) * (CARD + (hands[seat].cards.length === SEVEN - 1 ? BONUS : 0)) / (risk * have) * (.85 + .3 * random());
  return plan({ type: feel > 1 ? 'card' : 'stay' }, feel > .7 && feel < 1.4 ? 600 : 250); // a close thing takes longer
}
