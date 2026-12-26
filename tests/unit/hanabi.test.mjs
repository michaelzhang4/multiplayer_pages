import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../js/core/rng.js';
import {
  COPIES, RANKS, SUITS, away, handSize, isOver, legal, maxScore, reduce, score, setup, suitMax, touched, view,
} from '../../js/games/hanabi/logic.js';
import { botAction } from '../e2e/hanabi-bot.mjs';

// ---------------------------------------------------------------- helpers

const start = (seed = 1, options = { fuses: '3' }, startingSeat = 0, seats = undefined) => setup({ seed: String(seed), options, startingSeat, seats });
const act = (state, action, seat = state.turn) => reduce(state, action, { seat, now: 0 });
const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
const c = (code, id) => ({ id, suit: SUITS.find((s) => s[0] === code[0]), rank: Number(code[1]) });
const blank = () => ({ suit: null, rank: null });

/** A position from short codes, newest card first: place({ hands: ['r1 r2', 'b5'], deck: 'g1', fireworks: { red: 2 }, discard: 'w5' }). As many play as there are hands. */
function place({ hands, deck = '', discard = '', fireworks = {}, ...rest }) {
  let id = 0;
  const cards = (codes) => codes.split(' ').filter(Boolean).map((code) => c(code, id++));
  return freeze({
    ...start(1, { fuses: '3' }, 0, hands.length), turn: 0,
    hands: hands.map((h) => cards(h).map((x) => ({ ...x, know: blank() }))),
    deck: cards(deck), discard: cards(discard),
    fireworks: { red: 0, yellow: 0, green: 0, blue: 0, white: 0, ...fireworks },
    ...rest,
  });
}

/** Every action the rules could conceivably accept, and nothing else that is well formed. */
function candidates(state) {
  const many = state.hands.length > 2, clues = [...SUITS.map((value) => ({ type: 'clue', kind: 'colour', value })), ...RANKS.map((value) => ({ type: 'clue', kind: 'rank', value }))];
  return [
    ...state.hands[state.turn].flatMap(({ id }) => [{ type: 'play', card: id }, { type: 'discard', card: id }]),
    ...(many ? state.hands.flatMap((_, to) => clues.map((c) => ({ ...c, to }))) : clues),
    { type: 'pass' },
  ];
}
const quickActions = (state, can) => candidates(state).filter((a) => can[a.type]
  && (a.type !== 'clue' || (a.to !== state.turn && touched(state.hands[a.to ?? 1 - state.turn], a.kind, a.value).length)));
const legalActions = (state) => candidates(state).filter((a) => act(state, a) !== state);

const allCards = (s) => [...s.deck, ...s.hands.flat(), ...s.discard];

function invariants(s) {
  const n = score(s), max = maxScore(s);
  assert.equal(allCards(s).length + n, 50, 'cards are conserved');
  assert.ok(s.clues >= 0 && s.clues <= 8);
  assert.ok(n <= max);
  assert.equal(s.log.length, s.last.n + 1);
  const nobodyLeft = !!s.final && !s.away.every(Boolean) && s.final.every((seat) => s.away[seat]);
  assert.equal(isOver(s), n === max || (s.fuseLimit !== null && s.strikes >= s.fuseLimit) || nobodyLeft, 'over exactly when it should be');
  if (s.deck.length) for (const h of s.hands) assert.equal(h.length, handSize(s.hands.length));
  if (s.away) assert.equal(s.final === null, s.deck.length > 0, 'the final round begins with the last card');
  if (s.final) for (const [seat, h] of s.hands.entries()) assert.ok(h.length >= handSize(s.hands.length) - (s.final.includes(seat) ? 0 : 1), 'one last turn, not two');
  if (!s.over && !s.away?.every(Boolean)) assert.ok(!s.away?.[s.turn] && (!s.final || s.final.includes(s.turn)), 'it is up to somebody who is there and has a turn');
  for (const h of s.hands) {
    for (let i = 1; i < h.length; i++) assert.ok(h[i].id < h[i - 1].id, 'newest first');
    for (const { know, suit, rank } of h) assert.ok([null, suit].includes(know.suit) && [null, rank].includes(know.rank), 'told the truth');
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

test('clue: marks every match with what was said, nothing else, and costs a token', () => {
  const s = place({ hands: ['w1', 'r1 r3 b3 g4 y5'], deck: 'w2' });
  const a = act(s, { type: 'clue', kind: 'colour', value: 'red' });
  assert.equal(a.clues, 7);
  assert.equal(a.turn, 1);
  assert.deepEqual(a.hands[1].map((x) => x.know), [{ suit: 'red', rank: null }, { suit: 'red', rank: null }, blank(), blank(), blank()]);
  assert.deepEqual(a.last, { n: 1, seat: 0, type: 'clue', kind: 'colour', value: 'red', cards: [1, 2] });
  const b = act({ ...a, turn: 0 }, { type: 'clue', kind: 'rank', value: 3 });
  assert.deepEqual(b.hands[1].map((x) => x.know), [{ suit: 'red', rank: null }, { suit: 'red', rank: 3 }, { suit: null, rank: 3 }, blank(), blank()]);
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
  assert.deepEqual(s.hands[0].map((x) => x.id), [6, 1, 2]);
  assert.deepEqual(s.hands[0].map((x) => x.know), [blank(), { suit: 'red', rank: null }, blank()]);
});

// ---------------------------------------------------------------- play and discard

test('discard: returns a token, not allowed at 8, the replacement becomes slot 0', () => {
  const full = place({ hands: ['r1 r2', 'b1'], deck: 'w1 w2' });
  assert.equal(act(full, { type: 'discard', card: 0 }), full);
  const s = act(place({ hands: ['r1 r2', 'b1'], deck: 'w1 w2', clues: 3 }), { type: 'discard', card: 0 });
  assert.equal(s.clues, 4);
  assert.deepEqual(s.discard, [{ id: 0, suit: 'red', rank: 1 }]);
  assert.deepEqual(s.hands[0].map((x) => x.id), [3, 1]);
  assert.deepEqual(s.deck.map((x) => x.id), [4]);
  const middle = act(place({ hands: ['r1 r2 r3 r4 r5', 'b1'], deck: 'w1', clues: 3 }), { type: 'discard', card: 2 });
  assert.deepEqual(middle.hands[0].map((x) => x.id), [6, 0, 1, 3, 4], 'the ones before the gap move along, the ones after it stay');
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
  assert.equal(at(2).clues, 3); assert.equal(at(8).clues, 8); assert.equal(at(8).last.complete, true);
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
for (const seats of [2, 3, 4]) test(`view for ${seats}: hides my hand, the deck and the seed, and opens every hand at the end`, () => {
  const random = createRng('leaks'), everybody = Array.from({ length: seats }, (_, seat) => seat);
  let compared = 0;
  for (let game = 0; game < (seats === 2 ? 60 : 30); game++) {
    const first = freeze(start(`leak-${game}`, { fuses: game % 2 ? 'none' : '3' }, game % seats, seats));
    let s = first;
    const actions = [];
    const hinted = new Set(); // cards that were in a hand while it got a clue: touched or not, their owner learned something
    while (!s.over) {
      for (const seat of everybody) {
        const v = view(s, seat), text = JSON.stringify(v);
        assert.deepEqual(JSON.parse(text), v, 'plain JSON');
        assert.ok(!text.includes('seed'));
        assert.equal(v.deck, s.deck.length);
        for (const x of v.hands[seat]) assert.deepEqual(Object.keys(x).sort(), ['id', 'know']);
        const others = s.hands.filter((_, other) => other !== seat).flat();
        assert.deepEqual(v.hands.filter((_, other) => other !== seat).flat(), others, 'I see every other hand, with all that has been said about it');
        const open = new Set([...s.discard, ...others, ...s.log.map((e) => e.card).filter(Boolean)].map((x) => x.id));
        (function walk(o) {
          if (!o || typeof o !== 'object') return;
          if ('rank' in o && 'suit' in o) assert.ok(open.has(o.id), `leaked ${text}`);
          for (const [k, x] of Object.entries(o)) if (k !== 'know') walk(x); // `know` is what I was told, checked in invariants()
        })(v);
      }
      const options = legalActions(s);
      const a = random.pick(options);
      actions.push(a);
      if (a.type === 'clue') for (const x of s.hands[a.to ?? 1 - s.turn]) hinted.add(x.id);
      s = freeze(act(s, a));
      if (s.over || actions.length % 7) continue;
      for (const seat of everybody) {
        const clueless = s.hands[seat].filter((x) => !hinted.has(x.id));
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
    for (const seat of everybody) {
      const v = view(s, seat);
      assert.ok(v.hands.flat().every((x) => x.suit && x.rank), 'every hand open');
      assert.equal(v.deck, s.deck.length);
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
  for (const [seats, least] of [[2, 270], [3, 200], [4, 200]]) {
    let perfect = 0;
    for (let seed = 0; seed < 300; seed++) {
      let s = start(`bot-${seed}`, undefined, 0, seats);
      while (!s.over) { const n = act(s, botAction(s)); assert.notEqual(n, s, 'the bot only makes legal moves'); s = n; }
      if (s.over.reason === 'perfect') { perfect++; assert.equal(score(s), 25); }
    }
    assert.ok(perfect > least, `${perfect} of 300 with ${seats}`);
  }
});

// ---------------------------------------------------------------- three and four

test('three get five cards each, four get four, and two are dealt as ever', () => {
  for (const [seats, size, deck] of [[2, 5, 40], [3, 5, 35], [4, 4, 34]]) {
    for (let first = 0; first < seats; first++) {
      const s = start('deal', {}, first, seats);
      assert.deepEqual(s.hands.map((h) => h.length), Array(seats).fill(size));
      assert.equal(s.deck.length, deck); assert.equal(s.turn, first); assert.equal(allCards(s).length, 50);
      assert.deepEqual(s.hands[first].map((x) => x.id), Array.from({ length: size }, (_, i) => (size - 1 - i) * seats), 'dealt round from whoever begins, newest first');
      assert.deepEqual(JSON.parse(JSON.stringify(s)), s, 'plain JSON');
    }
  }
  for (const odd of [undefined, null, 0, 1, 2, 5, '3', {}]) assert.deepEqual(start('deal', {}, 0, odd), start('deal'));
  for (const odd of [undefined, null, -1, 3, '1', 1.5]) assert.equal(start('deal', {}, odd, 3).turn, 0);
  assert.ok(!('away' in start()) && !('final' in start()), 'for two nothing has been added');
});

test('a hint with three or four is for exactly one person, and everybody can see it on their cards', () => {
  const s = place({ hands: ['w1', 'r1 r3 b3', 'r2 r3 g3', 'r4'], deck: 'w2' });
  const a = act(s, { type: 'clue', kind: 'rank', value: 3, to: 2 });
  assert.deepEqual(a.last, { n: 1, seat: 0, type: 'clue', kind: 'rank', value: 3, cards: [5, 6], to: 2 });
  assert.deepEqual(a.hands.map((h) => h.map((x) => x.know.rank)), [[null], [null, null, null], [null, 3, 3], [null]]);
  assert.equal(a.clues, 7); assert.equal(a.turn, 1);
  for (const seat of [0, 1, 3]) assert.deepEqual(view(a, seat).hands[2], a.hands[2]);
  assert.deepEqual(view(a, 2).hands[2], a.hands[2].map(({ id, know }) => ({ id, know })));
  for (const to of [undefined, null, 0, 4, -1, '2', 1.5, [2], {}, '__proto__']) assert.equal(act(s, { type: 'clue', kind: 'rank', value: 3, to }), s, `to: ${JSON.stringify(to)}`);
  assert.equal(act(s, { type: 'clue', kind: 'rank', value: 4, to: 1 }), s, 'it has to match a card of theirs, not of somebody else');
  const two = place({ hands: ['w1', 'r1'], deck: 'w2' });
  assert.deepEqual(act(two, { type: 'clue', kind: 'rank', value: 1, to: 0 }).last, { n: 1, seat: 0, type: 'clue', kind: 'rank', value: 1, cards: [1] }, 'with two it is clear who is meant');
});

test('with three or four the turn goes round', () => {
  for (const seats of [3, 4]) {
    let s = start('round', { fuses: 'none' }, 1, seats);
    const order = [];
    for (let i = 0; i < 9; i++) { order.push(s.turn); s = act(s, { type: 'play', card: s.hands[s.turn][0].id }); }
    assert.deepEqual(order, Array.from({ length: 9 }, (_, i) => (1 + i) % seats));
  }
});

test('the last card begins the final round: one more turn for everybody, whoever drew it included', () => {
  for (const seats of [3, 4]) {
    let s = start('final', { fuses: 'none' }, 0, seats), turns = 0;
    while (s.deck.length) { assert.equal(s.final, null); s = act(s, { type: 'play', card: s.hands[s.turn].at(-1).id }); }
    const drew = s.last.seat, everybody = Array.from({ length: seats }, (_, i) => i);
    assert.deepEqual(s.final, everybody); assert.equal(s.over, null);
    assert.deepEqual(view(s, 0).final, everybody);
    const order = [];
    while (!s.over) {
      order.push(s.turn); turns++;
      const hint = turns % 2 && s.clues ? candidates(s).find((a) => a.type === 'clue' && a.to !== s.turn && touched(s.hands[a.to], a.kind, a.value).length) : null; // a hint is a turn like any other
      s = act(s, hint ?? { type: 'play', card: s.hands[s.turn][0].id });
    }
    assert.deepEqual(order, everybody.map((i) => (drew + 1 + i) % seats));
    assert.deepEqual(s.over, { reason: 'last', score: score(s), max: maxScore(s) });
    assert.deepEqual(s.final, []);
    assert.equal(act(s, { type: 'play', card: s.hands[s.turn][0]?.id }), s);
  }
});

test('the final round ends early at 25, at the third fuse, and when nothing more can be won', () => {
  const four = (hands, rest) => act(place({ hands, ...rest }), { type: 'play', card: 0 });
  assert.equal(four(['w5', 'r1', 'r1'], { deck: 'b1', fireworks: nearly }).over.reason, 'perfect');
  assert.equal(four(['r5', 'r1', 'r1'], { deck: 'b1', strikes: 2 }).over.reason, 'fuses');
  assert.equal(four(['w5', 'r1', 'r1'], { deck: 'b1', fireworks: { ...nearly, white: 3 }, discard: 'w4' }).over, null);
  assert.deepEqual(four(['w5', 'r1', 'r1'], { deck: 'b1', fireworks: { ...nearly, white: 3 }, discard: 'w4 w4' }).over, { reason: 'maximum', score: 23, max: 23 });
});

// ---------------------------------------------------------------- somebody who has gone

const three = (rest) => place({ hands: ['r1 r2 r3', 'b1 b2 b3', 'g1 g2 g3'], deck: 'w1 w2 w3 w4', ...rest });
const cards = (s) => JSON.stringify([s.hands, s.deck, s.discard, s.fireworks, s.clues, s.strikes]);

test('away: their turn is passed over, costs nothing, and nobody sees anything new', () => {
  const s = three({ turn: 1, clues: 5 });
  const gone = away(s, 1, true);
  assert.equal(gone.turn, 2); assert.deepEqual(gone.away, [false, true, false]); assert.deepEqual(gone.last, { n: 1, seat: 1, type: 'away' });
  assert.equal(cards(gone), cards(s), 'no card, no clue and no fuse is lost');
  for (const seat of [0, 1, 2]) assert.deepEqual(view(gone, seat).hands, view(s, seat).hands);
  let round = act(gone, { type: 'play', card: 6 });
  assert.equal(round.turn, 0);
  round = act(round, { type: 'clue', kind: 'rank', value: 1, to: 1 });
  assert.equal(round.turn, 2, 'passed over again'); assert.equal(round.hands[1][0].know.rank, 1, 'but they can be told something for later');
  assert.equal(act(round, { type: 'play', card: 3 }, 1), round);
  const back = away(round, 1, false);
  assert.equal(back.turn, 2, 'whoever is thinking goes on'); assert.deepEqual(back.last, { n: 4, seat: 1, type: 'back' });
  assert.equal(act(act(back, { type: 'play', card: 7 }), { type: 'play', card: 0 }).turn, 1);
  assert.equal(away(s, 0, true).turn, 1, 'somebody else may go meanwhile');
});

test('away: in the final round their turn waits until everybody else is done', () => {
  const end = () => act(three({ deck: 'w1', turn: 0 }), { type: 'play', card: 0 }); // seat 0 draws the last card
  const play = (s) => act(s, { type: 'play', card: s.hands[s.turn][0].id });
  let s = play(play(away(end(), 1, true))); // seats 2 and 0 have theirs
  assert.deepEqual(s.final, [1]); assert.equal(s.over.reason, 'last', 'only somebody who is gone has a turn left');
  s = play(away(end(), 1, true));
  assert.equal(s.turn, 0);
  s = play(away(s, 1, false));
  assert.equal(s.over, null); assert.equal(s.turn, 1, 'back in time for their last turn');
  assert.equal(play(s).over.reason, 'last');
  s = play(play(end()));
  assert.equal(s.turn, 0);
  assert.equal(away(s, 0, true).over.reason, 'last', 'gone on the very last turn');
  assert.equal(away(s, 1, true).over, null, 'gone after their last turn: nothing changes');
});

test('away: if everybody is gone it waits for whoever comes back first', () => {
  const s = three({ turn: 1 });
  const none = [1, 2, 0].reduce((x, seat) => away(x, seat, true), s);
  assert.equal(none.over, null); assert.deepEqual(none.away, [true, true, true]); assert.equal(cards(none), cards(s));
  for (const seat of [0, 1, 2]) {
    const back = away(none, seat, false);
    assert.equal(back.turn, seat); assert.equal(back.over, null);
    assert.notEqual(act(back, { type: 'play', card: seat * 3 }), back);
  }
});

test('away: only for three or four, and only what makes sense', () => {
  const two = start(), s = freeze(start(1, {}, 0, 3));
  assert.equal(away(two, 1, true), two);
  for (const [seat, gone] of [[0, false], [3, true], [-1, true], ['1', true], [1.5, true], [null, true], [undefined, true], [1, undefined], [1, 1], [1, 'yes']]) assert.equal(away(s, seat, gone), s, `${seat} ${gone}`);
  for (const nothing of [null, undefined]) assert.equal(away(nothing, 0, true), nothing);
  const over = act(place({ hands: ['w5', 'r1', 'r1'], deck: 'b1', fireworks: nearly }), { type: 'play', card: 0 });
  assert.equal(away(over, 1, true), over);
});

test('fuzz with three and four, people coming and going: every game ends, nobody gets a second last turn', () => {
  const random = createRng('fuzz-four'), reasons = {};
  let gaps = 0;
  for (let game = 0; game < 1200; game++) {
    const seats = 3 + (game % 2), good = random.next() < 0.5, restless = game % 3 === 0;
    let s = freeze(start(game, { fuses: game % 5 ? 'none' : '3' }, game % seats, seats));
    for (let step = 0; !s.over; step++) {
      assert.ok(step < 400, 'terminates');
      if (restless && random.next() < 0.12) {
        const seat = Math.floor(random.next() * seats), before = s;
        s = freeze(away(s, seat, !s.away[seat]));
        assert.notEqual(s, before); assert.equal(cards(s), cards(before)); gaps++;
        invariants(s);
        if (s.away.every(Boolean)) s = freeze(away(s, seat, false)); // in a room at least one is there
        continue;
      }
      const flags = legal(s, s.turn), options = game % 6 ? quickActions(s, flags) : legalActions(s);
      assert.ok(options.length, 'never stuck');
      assert.equal(flags.pass, false, 'there is always something to do');
      for (const type of ['clue', 'play', 'discard', 'pass']) assert.equal(flags[type], options.some((o) => o.type === type), type);
      s = freeze(act(s, good && random.next() < 0.8 ? botAction(s) : random.pick(options)));
      invariants(s);
    }
    reasons[s.over.reason] = (reasons[s.over.reason] ?? 0) + 1;
  }
  assert.ok(reasons.last > 100 && reasons.fuses > 10 && reasons.perfect + reasons.maximum > 10 && gaps > 1000, `${JSON.stringify(reasons)}, ${gaps} times somebody came or went`);
});
