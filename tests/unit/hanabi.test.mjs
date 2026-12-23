import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import {
  COPIES, MAX_CLUES, RANKS, SUITS, isLastCopy, isOver, legal, maxScore, possible, reduce, score, setup, suitMax, touched, view,
} from '../../js/games/hanabi/logic.js';
import { botAction } from '../e2e/hanabi-bot.mjs';

// ---------------------------------------------------------------- helpers

const start = (seed = 1, options = { fuses: '3' }, startingSeat = 0) => setup({ seed: String(seed), options, startingSeat });
const act = (state, action, seat = state.turn) => reduce(state, action, { seat, now: 0 });
const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
const c = (code, id) => ({ id, suit: SUITS.find((s) => s[0] === code[0]), rank: Number(code[1]) });
const blank = () => ({ suit: null, rank: null, notSuits: [], notRanks: [] });

/** A position from short codes: place({ hands: ['r1 r2', 'b5'], deck: 'g1', fireworks: { red: 2 }, discard: 'w5' }) */
function place({ hands, deck = '', discard = '', fireworks = {}, ...rest }) {
  let id = 0;
  const cards = (codes) => codes.split(' ').filter(Boolean).map((code) => c(code, id++));
  return freeze({
    ...start(), turn: 0,
    hands: hands.map((h) => cards(h).map((x) => ({ ...x, know: blank() }))),
    deck: cards(deck), discard: cards(discard),
    fireworks: { red: 0, yellow: 0, green: 0, blue: 0, white: 0, ...fireworks },
    ...rest,
  });
}

/** Every action the rules could conceivably accept, and nothing else that is well formed. */
function candidates(state) {
  return [
    ...state.hands[state.turn].flatMap(({ id }) => [{ type: 'play', card: id }, { type: 'discard', card: id }]),
    ...SUITS.map((value) => ({ type: 'clue', kind: 'colour', value })),
    ...RANKS.map((value) => ({ type: 'clue', kind: 'rank', value })),
    { type: 'pass' },
  ];
}
const quickActions = (state, can) => candidates(state).filter((a) => can[a.type]
  && (a.type !== 'clue' || touched(state.hands[1 - state.turn], a.kind, a.value).length));
const legalActions = (state) => candidates(state).filter((a) => act(state, a) !== state);

const allCards = (s) => [...s.deck, ...s.hands[0], ...s.hands[1], ...s.discard];

function invariants(s) {
  const n = score(s), max = maxScore(s);
  assert.equal(allCards(s).length + n, 50, 'cards are conserved');
  assert.ok(s.clues >= 0 && s.clues <= 8);
  assert.ok(n <= max);
  assert.equal(s.log.length, s.last.n + 1);
  assert.equal(isOver(s), n === max || (s.fuseLimit !== null && s.strikes >= s.fuseLimit), 'over exactly when it should be');
  if (s.deck.length) for (const h of s.hands) assert.equal(h.length, 5);
  for (const h of s.hands) {
    for (let i = 1; i < h.length; i++) assert.ok(h[i].id > h[i - 1].id, 'oldest first, newest last');
    for (const card of h) { // clue information is never wrong
      const p = possible(card.know);
      assert.ok(p.suits.includes(card.suit) && p.ranks.includes(card.rank));
    }
  }
}

// ---------------------------------------------------------------- setup

test('deck: 50 cards, 3-2-2-2-1 in five suits, 5 dealt to each player', () => {
  const s = start('deal');
  assert.equal(allCards(s).length, 50);
  assert.deepEqual(s.hands.map((h) => h.length), [5, 5]);
  assert.equal(s.deck.length, 40);
  assert.equal(new Set(allCards(s).map((x) => x.id)).size, 50);
  for (const suit of SUITS) for (const rank of RANKS) {
    assert.equal(allCards(s).filter((x) => x.suit === suit && x.rank === rank).length, COPIES[rank]);
  }
  assert.equal(s.clues, 8); assert.equal(s.fuseLimit, 3); assert.equal(maxScore(s), 25); assert.equal(s.over, null);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s, 'plain JSON');
});

test('setup: deterministic by seed, different across seeds, startingSeat goes first', () => {
  assert.deepEqual(start('a'), start('a'));
  assert.notDeepEqual(start('a').hands, start('b').hands);
  assert.equal(start(1, {}, 0).turn, 0);
  assert.equal(start(1, {}, 1).turn, 1);
  assert.equal(setup({ seed: 'x' }).turn, 0, 'missing options are tolerated');
});

test('ids say nothing about identity: the same id is a different card in different deals', () => {
  const seen = new Set();
  for (let i = 0; i < 60; i++) { const x = allCards(start(i)).find((y) => y.id === 7); seen.add(x.suit + x.rank); }
  assert.ok(seen.size > 15);
});

// ---------------------------------------------------------------- clues

test('clue: marks every match, records what was ruled out, costs a token', () => {
  const s = place({ hands: ['w1', 'r1 r3 b3 g4 y5'], deck: 'w2' });
  const a = act(s, { type: 'clue', kind: 'colour', value: 'red' });
  assert.equal(a.clues, 7);
  assert.equal(a.turn, 1);
  assert.deepEqual(a.hands[1].map((x) => x.know.suit), ['red', 'red', null, null, null]);
  assert.deepEqual(a.hands[1].map((x) => x.know.notSuits), [[], [], ['red'], ['red'], ['red']]);
  assert.deepEqual(a.last, { n: 1, seat: 0, type: 'clue', kind: 'colour', value: 'red', cards: [1, 2], slots: [0, 1] });
  const b = act({ ...a, turn: 0 }, { type: 'clue', kind: 'rank', value: 3 });
  assert.deepEqual(b.hands[1][1].know, { suit: 'red', rank: 3, notSuits: [], notRanks: [] });
  assert.deepEqual(b.hands[1][3].know, { suit: null, rank: null, notSuits: ['red'], notRanks: [3] });
  assert.deepEqual(possible(b.hands[1][3].know), { suits: ['yellow', 'green', 'blue', 'white'], ranks: [1, 2, 4, 5] });
  const again = act({ ...b, turn: 0 }, { type: 'clue', kind: 'rank', value: 3 });
  assert.deepEqual(again.hands[1][3].know.notRanks, [3], 'repeating a clue does not repeat the note');
});

test('clue: must touch a card and needs a token', () => {
  const s = place({ hands: ['w1', 'r1 r3'], deck: 'w2' });
  assert.equal(act(s, { type: 'clue', kind: 'colour', value: 'blue' }), s);
  assert.equal(act(s, { type: 'clue', kind: 'rank', value: 2 }), s);
  const dry = place({ hands: ['w1', 'r1 r3'], deck: 'w2', clues: 0 });
  assert.equal(act(dry, { type: 'clue', kind: 'rank', value: 1 }), dry);
});

test('clue knowledge stays with its card and a new card starts blank', () => {
  let s = place({ hands: ['r1 r2 b1', 'g1 g2 g3'], deck: 'w1 w2', turn: 1 });
  s = act(s, { type: 'clue', kind: 'colour', value: 'red' });
  s = act(s, { type: 'play', card: 0 });
  assert.deepEqual(s.hands[0].map((x) => x.id), [1, 2, 6]);
  assert.equal(s.hands[0][0].know.suit, 'red');
  assert.deepEqual(s.hands[0][2].know, blank());
});

// ---------------------------------------------------------------- play and discard

test('discard: returns a token, not allowed at 8, replacement joins at the end', () => {
  const full = place({ hands: ['r1 r2', 'b1'], deck: 'w1 w2' });
  assert.equal(act(full, { type: 'discard', card: 0 }), full);
  const s = act(place({ hands: ['r1 r2', 'b1'], deck: 'w1 w2', clues: 3 }), { type: 'discard', card: 0 });
  assert.equal(s.clues, 4);
  assert.deepEqual(s.discard, [{ id: 0, suit: 'red', rank: 1 }]);
  assert.deepEqual(s.hands[0].map((x) => x.id), [1, 3]);
  assert.deepEqual(s.deck.map((x) => x.id), [4]);
});

test('play: extends the firework; a misplay costs a fuse and the card', () => {
  const s = place({ hands: ['r1 r3', 'b1'], deck: 'w1 w2' });
  const good = act(s, { type: 'play', card: 0 });
  assert.equal(good.fireworks.red, 1); assert.equal(good.strikes, 0); assert.equal(good.discard.length, 0); assert.equal(good.last.ok, true);
  const bad = act(s, { type: 'play', card: 1 });
  assert.equal(bad.fireworks.red, 0); assert.equal(bad.strikes, 1); assert.equal(bad.last.ok, false);
  assert.deepEqual(bad.discard, [{ id: 1, suit: 'red', rank: 3 }]);
  assert.equal(bad.hands[0].length, 2);
  assert.equal(bad.clues, 8, 'a misplay returns no token');
});

test('completing a 5 returns a token, but never above 8', () => {
  const at = (clues) => act(place({ hands: ['r5', 'b1 b1'], deck: 'w1', fireworks: { red: 4 }, clues }), { type: 'play', card: 0 });
  assert.equal(at(2).clues, 3); assert.equal(at(2).last.token, true);
  assert.equal(at(8).clues, 8); assert.equal(at(8).last.token, false); assert.equal(at(8).last.complete, true);
});

// ---------------------------------------------------------------- maximum and ending

test('maximum: a lost rank blocks everything above it, a spare copy does not', () => {
  const max = (discard, fireworks) => maxScore(place({ hands: ['w1', 'w1'], deck: 'w2', discard, fireworks }));
  assert.equal(max(''), 25);
  assert.equal(max('r5'), 24);
  assert.equal(max('r3'), 25, 'one of two 3s');
  assert.equal(max('r3 r3'), 22, '3, 4 and 5 are gone');
  assert.equal(max('r1 r1'), 25);
  assert.equal(max('r1 r1 r1'), 20);
  assert.equal(max('r3 r3 r5'), 22, 'not counted twice');
  assert.equal(max('r2 r2', { red: 2 }), 25, 'copies of a rank already played do not matter');
  assert.equal(max('r3 r3 b5 g1 g1 g1'), 16);
  assert.equal(suitMax(place({ hands: ['w1', 'w1'], discard: 'b2 b2', fireworks: { blue: 1 } }), 'blue'), 1);
});

test('last copy: needed, reachable, and the only one left', () => {
  const s = place({ hands: ['w1', 'w1'], discard: 'r3 b2 b2 y1 y1', fireworks: { green: 5 } });
  const is = (code) => isLastCopy(s, c(code));
  assert.equal(is('r3'), true); assert.equal(is('r5'), true); assert.equal(is('y1'), true);
  assert.equal(is('r2'), false, 'two left'); assert.equal(is('g5'), false, 'already played'); assert.equal(is('b3'), false, 'unreachable');
});

test('no final round: play goes on long after the last card is drawn', () => {
  let s = place({ hands: ['r1 r2 r3', 'b1 b2 b3'], deck: 'w1' });
  const order = [0, 3, 1, 4, 2, 5];
  for (const card of order) { s = act(s, { type: 'play', card }); assert.equal(s.over, null); }
  assert.equal(s.deck.length, 0);
  assert.equal(score(s), 6);
  assert.deepEqual(s.hands.map((h) => h.length), [1, 0], 'hands shrink');
  assert.equal(act(s, { type: 'play', card: 6 }).fireworks.white, 1);
});

const nearly = { red: 5, yellow: 5, green: 5, blue: 5, white: 4 };
test('ends the moment the score equals the maximum: 25', () => {
  const s = act(place({ hands: ['w5', 'r1'], fireworks: nearly }), { type: 'play', card: 0 });
  assert.deepEqual(s.over, { reason: 'perfect', score: 25, max: 25 });
  assert.equal(isOver(s), true);
  assert.equal(act(s, { type: 'play', card: 1 }), s, 'nothing is accepted afterwards');
});

test('ends when a discard or a misplay lowers the maximum to the score', () => {
  const over = { reason: 'maximum', score: 24, max: 24 };
  assert.deepEqual(act(place({ hands: ['w5', 'r1'], fireworks: nearly, clues: 1 }), { type: 'discard', card: 0 }).over, over);
  const s = place({ hands: ['b5 w4', 'r1'], fireworks: { red: 5, yellow: 5, green: 5, blue: 3, white: 5 }, discard: 'b4' });
  assert.equal(s.over, null);
  const lost = act({ ...s, hands: [[{ ...s.hands[0][0], rank: 4, know: blank() }, s.hands[0][1]], s.hands[1]], clues: 0 }, { type: 'discard', card: 0 });
  assert.deepEqual(lost.over, { reason: 'maximum', score: 23, max: 23 });
  const mis = act(place({ hands: ['w5', 'r1'], fireworks: { ...nearly, white: 3 }, discard: 'w4' }), { type: 'play', card: 0 });
  assert.equal(mis.over, null, 'one white 4 is still out there: 24 is possible');
  assert.equal(maxScore(mis), 24);
});

test('third fuse ends the show; with no limit misplays are only counted', () => {
  const bad = { hands: ['r5', 'b1'], deck: 'w1 w2', strikes: 2 };
  const s = act(place(bad), { type: 'play', card: 0 });
  assert.equal(s.over.reason, 'fuses'); assert.equal(s.over.score, 0); assert.equal(s.over.max, 24);
  const free = act(place({ ...bad, fuseLimit: null }), { type: 'play', card: 0 });
  assert.equal(free.over, null); assert.equal(free.strikes, 3); assert.equal(free.discard.length, 1);
  assert.equal(start(1, { fuses: 'none' }).fuseLimit, null);
  for (const odd of [undefined, 3, '3', 'x', 0]) assert.equal(start(1, { fuses: odd }).fuseLimit, 3);
});

// ---------------------------------------------------------------- pass, turns, bad input

test('pass: only when nothing else is legal', () => {
  const has = (o) => act(place(o), { type: 'pass' }).last.type === 'pass';
  assert.equal(has({ hands: ['r1', 'b1'], clues: 0 }), false, 'can play or discard');
  assert.equal(has({ hands: ['', 'b1'], clues: 1 }), false, 'can clue');
  assert.equal(has({ hands: ['', 'b1'], clues: 0 }), true, 'no hand, no tokens');
  const s = place({ hands: ['', 'b1'], clues: 0 });
  const after = act(s, { type: 'pass' });
  assert.equal(after.turn, 1); assert.equal(after.clues, 0); assert.deepEqual(legalActions(s), [{ type: 'pass' }]);
  assert.deepEqual(legal(place({ hands: ['', ''], clues: 4 }), 0), { clue: false, play: false, discard: false, pass: true });
});

test('turns alternate; the other seat and malformed actions change nothing', () => {
  const s = freeze(start('turns'));
  const mine = s.hands[0][0].id, theirs = s.hands[1][0].id;
  const rank = s.hands[1][0].rank;
  assert.equal(act(s, { type: 'play', card: mine }).turn, 1);
  assert.equal(act(act(s, { type: 'clue', kind: 'rank', value: rank }), { type: 'play', card: theirs }).turn, 0);
  const bad = [
    null, undefined, 0, '', 'play', [], {}, { type: null }, { type: 'nope' }, { type: 'play' }, { type: 'play', card: null },
    { type: 'play', card: theirs }, { type: 'play', card: String(mine) }, { type: 'play', card: 999 }, { type: 'play', card: {} },
    { type: 'discard', card: mine }, { type: 'pass' }, { type: 'clue' }, { type: 'clue', kind: 'rank' },
    { type: 'clue', kind: 'rank', value: 9 }, { type: 'clue', kind: 'rank', value: String(rank) }, { type: 'clue', kind: 'colour', value: 'pink' },
    { type: 'clue', kind: 'suit', value: 'red' }, { type: 'clue', kind: 'rank', value: [rank] }, { type: '__proto__' }, { type: 'constructor' },
  ];
  for (const a of bad) assert.equal(act(s, a), s, JSON.stringify(a));
  for (const seat of [1, 2, -1, '0', null, undefined]) assert.equal(reduce(s, { type: 'play', card: mine }, { seat, now: 0 }), s);
  assert.equal(reduce(s, { type: 'play', card: mine }), s);
});

// ---------------------------------------------------------------- hidden information

/** Two players' worlds that differ only in cards `seat` has never learned anything about must look identical to them. */
test('view: hides my hand, the deck and the seed, and shows everything at the end', () => {
  const random = createRng('leaks');
  let compared = 0;
  for (let game = 0; game < 60; game++) {
    const first = freeze(start(`leak-${game}`, { fuses: game % 2 ? 'none' : '3' }, game % 2));
    let s = first;
    const actions = [];
    while (!s.over) {
      for (const seat of [0, 1]) {
        const v = view(s, seat), text = JSON.stringify(v);
        assert.deepEqual(JSON.parse(text), v, 'plain JSON');
        assert.ok(!text.includes('seed') && !text.includes('undrawn'));
        assert.equal(v.deck, s.deck.length);
        for (const x of v.hands[seat]) assert.deepEqual(Object.keys(x).sort(), ['id', 'know']);
        for (const x of v.hands[1 - seat]) assert.ok(x.suit && x.rank);
        const open = new Set([...s.discard, ...s.hands[1 - seat], ...s.log.map((e) => e.card).filter(Boolean)].map((x) => x.id));
        (function walk(o) {
          if (!o || typeof o !== 'object') return;
          if ('rank' in o && 'suit' in o && !('notSuits' in o)) assert.ok(open.has(o.id), `leaked ${text}`);
          Object.values(o).forEach(walk);
        })(v);
      }
      const options = legalActions(s);
      const a = random.pick(options);
      actions.push(a);
      s = freeze(act(s, a));
      if (s.over || actions.length % 7) continue;
      for (const seat of [0, 1]) {
        const clueless = s.hands[seat].filter((x) => JSON.stringify(x.know) === JSON.stringify(blank()));
        const hidden = [...clueless, ...s.deck].map((x) => x.id);
        const faces = Object.fromEntries(allCards(first).map((x) => [x.id, x]));
        const mixed = random.shuffle(hidden);
        const swap = Object.fromEntries(hidden.map((id, i) => [id, faces[mixed[i]]]));
        const recast = (x) => (swap[x.id] ? { ...x, suit: swap[x.id].suit, rank: swap[x.id].rank } : x);
        let twin = { ...first, deck: first.deck.map(recast), hands: first.hands.map((h) => h.map(recast)) };
        for (const b of actions) twin = act(twin, b);
        // My own actions and the public result are the same, so the whole view has to be, log included.
        if (twin.last.n === s.last.n && !twin.over) { assert.deepEqual(view(twin, seat), view(s, seat)); compared++; }
      }
    }
    for (const seat of [0, 1]) {
      const v = view(s, seat);
      assert.ok(v.hands.flat().every((x) => x.suit && x.rank), 'both hands open');
      assert.equal(v.undrawn.length, s.deck.length);
    }
  }
  assert.ok(compared > 200, `only ${compared} twins compared`);
});

// ---------------------------------------------------------------- fuzz

test('fuzz: thousands of random games terminate, never get stuck, never mutate', () => {
  const random = createRng('fuzz');
  const reasons = {};
  let passes = 0, emptyDeckTurns = 0;
  for (let game = 0; game < 3000; game++) {
    let s = freeze(start(game, { fuses: game % 3 ? 'none' : '3' }, game % 2));
    // Different temperaments reach different corners: reckless, hoarding, chatty.
    const taste = random.pick([{ play: 4, discard: 1, clue: 1 }, { play: 1, discard: 6, clue: 1 }, { play: 1, discard: 1, clue: 6 }, { play: 1, discard: 1, clue: 1 }]);
    const good = random.next() < 0.5;
    for (let step = 0; !s.over; step++) {
      assert.ok(step < 200, 'terminates');
      const flags = legal(s, s.turn);
      // Every sixth game tries each conceivable action for real; the rest trust `legal`, which those games prove right.
      const options = game % 6 ? quickActions(s, flags) : legalActions(s);
      assert.ok(options.length, 'never stuck');
      for (const type of ['clue', 'play', 'discard', 'pass']) assert.equal(flags[type], options.some((o) => o.type === type), type);
      if (flags.pass) { assert.equal(options.length, 1); passes++; }
      if (!s.deck.length) emptyDeckTurns++;
      const smart = good && random.next() < 0.7;
      const weighted = options.flatMap((o) => Array(taste[o.type] ?? 1).fill(o));
      s = freeze(act(s, smart ? botAction(s) : random.pick(weighted)));
      invariants(s);
    }
    reasons[s.over.reason] = (reasons[s.over.reason] ?? 0) + 1;
  }
  assert.ok(reasons.maximum && reasons.fuses && reasons.perfect, JSON.stringify(reasons));
  assert.ok(passes > 10 && emptyDeckTurns > 1000, `${passes} passes, ${emptyDeckTurns} turns after the deck ran out`);
});

test('a cheating bot reaches 25 on most seeds and the perfect show is recognised', () => {
  let perfect = 0;
  for (let seed = 0; seed < 300; seed++) {
    let s = start(`bot-${seed}`);
    while (!s.over) { const n = act(s, botAction(s)); assert.notEqual(n, s, 'the bot only makes legal moves'); s = n; }
    if (s.over.reason === 'perfect') { perfect++; assert.equal(score(s), 25); }
  }
  assert.ok(perfect > 270, `${perfect} of 300`);
});
