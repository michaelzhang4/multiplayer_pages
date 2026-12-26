// Lantern Rush, how a bot plays: it looks for a trio as long as people do, and clicks nothing else. Two groups of students were timed with twelve cards of the
// original and one trio among them (Taatgen and others 2003, Nyamsuren and Taatgen 2013): the more is different, the later they saw it.
import { TABLE, face, third } from './logic.js';

/** So many seconds on average, if one, two, three or all four things are different. Nobody needs less than a tenth of that. */
const SECONDS = [28, 41, 68, 70];

const different = (a, b) => { const [x, y] = [face(a), face(b)]; return Object.keys(x).filter((key) => x[key] !== y[key]).length; };

export default function bot(state, seat, { random, since }) {
  const { phase, ready, open, table, up, score } = state;
  if (phase === 'ready' && !ready) return { action: { type: 'ready', bot: true }, after: 0 };
  if (phase !== 'play' || open) return null;
  // Whether it sees a trio in the next moment is chance, no matter how long it has been looking. So it may think of a new time whenever something happens.
  // With fewer cards there is less to look at. With more seats it takes a little longer, so that people get their share.
  const cards = table.filter((card) => card !== null), due = (card) => up[table.indexOf(card)], calm = Math.max(since, ...cards.map(due));
  const slower = (cards.length / TABLE) ** 2 * (1 + (score.length - 2) / 10);
  let first = null;
  for (const [i, a] of cards.entries()) for (const b of cards.slice(i + 1)) {
    const c = third(a, b);
    if (cards.indexOf(c) <= cards.indexOf(b)) continue;
    const ms = SECONDS[different(a, b) - 1] * 1000 * slower, at = Math.ceil(Math.max(calm, ...[a, b, c].map((card) => due(card) + ms * .1)) - ms * .9 * Math.log(1 - random()));
    if (!first || at < first.at) first = { type: 'claim', cards: [a, b, c], at };
  }
  return first && { action: first, after: first.at - since };
}
