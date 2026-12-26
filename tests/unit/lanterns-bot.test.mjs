// Lantern Rush, the bot: races come to an end, nobody waits for it, and it sees a trio as soon or as late as people do.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import bot from '../../js/games/lanterns/bot.js';
import game from '../../js/games/lanterns/index.js';
import { CARDS, START_MS, TABLE, face, isTrio } from '../../js/games/lanterns/logic.js';
import { costOf, playOut } from './bot-play.mjs';

const { logic } = game, T0 = 1_000_000;
/** Somebody who sees as well as a bot, but has a page: it has to say when it shows the game, and it is asked whether a click is on its way. */
function person(state, seat, ctx) {
  if (state.phase === 'ready') return state.ready ? null : { action: { type: 'ready' }, after: 0 };
  return state.asked !== null ? { action: { type: 'seen', id: state.asked }, after: 0 } : bot(state, seat, ctx);
}
const trios = (cards) => cards.flatMap((a, i) => cards.slice(i + 1).flatMap((b, k) => cards.slice(i + k + 2).filter((c) => isTrio([a, b, c])).map((c) => [a, b, c])));
const different = ([a, b]) => Object.entries(face(a)).filter(([key, value]) => face(b)[key] !== value).length;
/** What a bot in a race of two is shown: these cards, which have been there for a long time. */
const sight = (table, { seats = 2, up = -1e6 } = {}) => ({ phase: 'play', ready: true, open: null, table, up: table.map(() => up), score: Array(seats).fill(0) });
/** So many seconds after `since` it clicks on average. */
function average(state, n = 4000) {
  const { next } = createRng('average');
  let sum = 0;
  for (let i = 0; i < n; i++) sum += bot(state, 1, { random: next, since: 0, now: 0 }).after;
  return sum / n / 1000;
}
/** Tables of twelve with exactly one trio, by how much is different in it. */
const TABLES = {};
for (const { shuffle } = createRng('tables'), all = Array.from({ length: CARDS }, (_, card) => card); Object.keys(TABLES).length < 4;) {
  const table = shuffle(all).slice(0, TABLE), found = trios(table);
  if (found.length === 1) TABLES[different(found[0])] ??= table;
}

test('races of two, three and four come to an end, without a click that is not allowed', () => {
  const results = [2, 3, 4].flatMap((seats) => [1, 2, 3].map((seed) => {
    const r = playOut({ logic, bots: [person, ...Array(seats - 1).fill(bot)], seed, watch: ({ after }) => assert.notEqual(after.last.type, 'miss') });
    assert.ok(r.over && !r.stuck && !r.refused.length, `${seats} seats, race ${seed}`);
    const { score, table, deck } = r.state;
    assert.equal(score.reduce((a, b) => a + b, 0) * 3 + table.filter((card) => card !== null).length + deck.length, CARDS);
    return r;
  }));
  const { average, asked } = costOf(results);
  assert.ok(asked > 1000 && average < 5, `${average} ms for a question`);
});

test('nobody waits for a bot, but the race waits for a person', () => {
  for (const bots of [1, 2, 3]) {
    const step = (state, seat, action, now = T0) => logic.reduce(state, action, { seat, now });
    let state = logic.setup({ seed: 'wait', seats: bots + 1 });
    for (let seat = 1; seat <= bots; seat++) state = step(state, seat, bot(logic.view(state, seat), seat, { random: () => .5, since: T0 }).action);
    assert.equal(step(state, 1, { type: 'settle' }, T0 + 60_000).phase, 'ready', 'bots do not start without anybody');
    assert.equal(bot(logic.view(state, 1), 1, { random: () => .5, since: T0 }), null);
    state = step(state, 0, { type: 'ready' });
    assert.equal(state.phase, 'play');
    state = step(state, 0, { type: 'seen', id: state.asked.id });
    const cards = trios(state.table)[0], now = T0 + START_MS + 5000, mine = step(state, 0, { type: 'claim', cards, at: now }, now);
    assert.deepEqual([mine.score[0], mine.open.length], [1, 0], 'the trio of the person counts at once');
    const theirs = step(state, bots, { type: 'claim', cards, at: now }, now);
    assert.deepEqual([theirs.score[bots], theirs.open[0].wait], [0, [0]], 'the trio of a bot waits for the person, who may have been earlier');
    assert.equal(step(theirs, 0, { type: 'seen', id: theirs.asked.id }, now + 40).score[bots], 1);
    const taken = step(state, 1, { type: 'ready' }, now); // somebody takes the seat of the bot, and their page shows the game
    assert.deepEqual(step(taken, 0, { type: 'claim', cards, at: now }, now).open[0].wait, [1], 'now it is asked like every other page');
  }
});

test('the more is different, the later it sees a trio, as in the experiments', () => {
  for (const [k, seconds] of [28, 41, 68, 70].entries()) {
    const now = average(sight(TABLES[k + 1], { up: 0 }));
    assert.ok(Math.abs(now / seconds - 1) < .08, `${k + 1} different: ${now.toFixed(1)} s`);
  }
});

test('with fewer cards it is quicker, with more it is slower, and with more seats a little slower', () => {
  const table = TABLES[2], few = [...trios(table)[0], ...table].slice(0, 6), one = average(sight(table));
  assert.equal(trios([...new Set(few)]).length, 1);
  assert.ok(average(sight([...new Set(few)])) < one * .5);
  const { shuffle } = createRng('more'), rest = shuffle(Array.from({ length: CARDS }, (_, card) => card).filter((card) => !table.includes(card)));
  const more = rest.reduce((list, card) => (list.length < 15 && trios([...list, card]).length === 1 ? [...list, card] : list), table);
  assert.equal(more.length, 15);
  assert.ok(average(sight(more)) > one * 1.3);
  assert.ok(average(sight(table, { seats: 4 })) > one * 1.1);
});

test('it clicks nothing before it lies there, and nothing in the first moment', () => {
  playOut({ logic, bots: [person, bot, bot], seed: 'soon', watch: ({ before, seat, action, now }) => {
    if (action.type !== 'claim' || !seat) return;
    assert.ok(now >= Math.max(...before.up.filter((_, place) => before.table[place] !== null)), 'all cards are up');
    for (const card of action.cards) assert.ok(now - before.up[before.table.indexOf(card)] > 600 * different(action.cards) * (before.table.filter((c) => c !== null).length / TABLE) ** 2);
  } });
});

test('it does not begin again when somebody else does something', () => {
  const { next } = createRng('often'), state = sight(TABLES[3]);
  let sum = 0;
  for (let i = 0; i < 1500; i++) for (let since = 0; ; since += 4000) { // every four seconds something happens, and it is asked again
    const { after } = bot(state, 1, { random: next, since, now: since });
    if (after < 4000) { sum += since + after; break; }
  }
  const often = sum / 1500 / 1000, once = average(state);
  assert.ok(Math.abs(often / once - 1) < .1, `${often.toFixed(1)} s instead of ${once.toFixed(1)} s`);
});

test('somebody ordinary has their share against three bots', () => {
  let mine = 0;
  for (let seed = 0; seed < 8; seed++) mine += playOut({ logic, bots: [person, bot, bot, bot], seed: `share${seed}` }).state.score[0];
  assert.ok(mine / 8 > 4, `${mine / 8} trios of about 24`);
});
