// What moves, evolutions and arenas can do. The roster only names these effects with their numbers, for example [{ hit: 8 }, { shield: 5 }],
// and the rules, the words on the cards and the full text all come from here, so a card can never promise something else than it does.
//
// words(e, a)   the text on the card, as short as possible: 50 letters at most for a move and 38 for an evolution, or a phone has no room for it
// full(e, a)    everything it does, in sentences, in the order it happens. See `sentencesFor` for `a`
// did(e, a)     what it did, once it has happened: goes on after 'Evolving ...'. An effect that lasts has `since` instead: what
//               has been so from then on. Everything an evolution does once needs one of the two. See `pastFor`
// run(c, e)     c is the turn in progress, see `turn()` in logic.js: c.me and c.foe are the players, c.mon the acting monster
// idle(at, e)   optional: true while it would do nothing at all. A move that is idle in every part cannot be used
// after(at, e)  optional: how things stand after it, as far as a number of a later effect depends on that
//
// How things stand is always `at`: { me, foe, move: { used, paid }, cells or board }. `move`: how often this move was used before, and what is paid for it.
// Only what Encore repeats has `was` there as well: how much there was of everything that it counts.
import { CELLS, GEMS, GEM_NAMES, H, ICE, LARGE, RAINBOW, SWAPS, W, gemAt, isFrozen } from './board.js';

export const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
/** '1 turn', '2 swaps' */
export const count = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;
/** '1 swap less in your next turn'. It adds up, down to none. */
export const fewer = (n, own) => `${n < SWAPS ? `${count(n, 'swap')} less` : 'no swaps'} in ${own} next turn`;
/** '1 fire and 2 water' */
export const gemsIn = (charge) => and(Object.entries(charge).map(([g, n]) => `${n} ${GEM_NAMES[g]}`));
export const and = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list.join(''));
const large = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const total = (charge) => Object.values(charge).reduce((a, b) => a + b, 0);
const chargeOf = (player) => player.team.reduce((sum, mon) => sum + total(mon.charge), 0);
/** ': 18 now', as soon as there is a battle to count in. */
const now = (a, value) => (a.at ? `: ${value(a.at)} now` : '');
/** How many gems of a colour are on the board, or in its lowest so many rows. */
const gemsOn = ({ cells, board }, gem, low = H) => { const at = cells ? (i) => gemAt(cells, i) : (i) => board[i].toUpperCase(); let n = 0; for (let i = CELLS - low * W; i < CELLS; i++) if (at(i) === gem) n++; return n; };
/** How many gems are frozen. */
const iceOn = ({ cells, board }) => (cells ? cells.filter(isFrozen).length : board.replace(/[^a-z]/g, '').length);
const lowest = (n) => (n > 1 ? `the ${n} lowest rows` : 'the bottom row');

// ---------------------------------------------------------------- numbers that depend on the moment

/**
 * Wherever an effect has a number it can have { base, plus, per } instead: `base`, and `plus` more for each of what `per` names, or for every `of` of them.
 * The letter of a gem counts those on the board, or with `low` those in its lowest so many rows.
 * now(at)   how many there are
 * one, each 'per ...' on a card, and 'for each ...' in a sentence
 * many(n)   so many of them: '15 charge'
 * whole, all   the same for all of it: 'damage equal to ...', 'as much damage as ...'. share: 'x% ...'
 * tail(e)   what stands behind the number of the moment on a card
 * rule(a)   a sentence that belongs to it
 */
const PER = {
  /** Charge that the move uses up. */
  charge: { now: ({ move }) => total(move.paid), one: () => 'charge used', each: () => 'charge it uses', many: (n) => `${n} charge`, tail: () => ', uses all charge', rule: (a) => (a.copied ? 'The charge is copied, so none is used up.' : 'It always uses all the charge there is.') },
  /** How often it was used before, in a row if a turn without it starts that again: `streak` beside it. */
  used: { now: ({ move }) => move.used, one: ({ streak }) => (streak ? 'use in a row' : 'use') },
  /** Spikes that this move has shot, see `shoot`. */
  shot: { now: ({ move }) => move.shot ?? 0, one: () => 'spike', each: () => 'spike it shoots', many: (n) => count(n, 'spike'), rule: (a) => a.copied && 'The spikes are copied, so none are used up.' },
  spikes: { now: ({ me }) => me.spikes, one: () => 'spike', whole: () => 'your spikes', all: (a) => `${a.you} ${a.have} spikes` },
  shield: { now: ({ me }) => me.shield, one: () => 'shield', whole: () => 'your shield', each: (a) => `point of ${a.your} shield`, all: (a) => `${a.your} shield`, tail: () => ' with your shield', rule: (a) => !a.copied && `${a.Your} shield stays.` },
  /** `plus` is a percentage of it. */
  max: { now: ({ me }) => me.max, share: 'of your max health', all: (a) => `of ${a.your} maximum health`, tail: () => ', grows with max health' },
  /** Health that both players together are away from their maximum. */
  missing: { now: ({ me, foe }) => me.max - me.hp + foe.max - foe.hp, one: () => 'missing health', each: () => 'health the two players are missing', tail: ({ plus, of }) => `, +${plus} per ${of} missing health` },
  /** Maximum health that came in this battle. */
  gained: { now: ({ me }) => me.gained, whole: () => 'all max health gained', all: (a) => `all the maximum health ${a.you} gained in this battle` },
  burn: { now: ({ foe }) => foe.burn, one: () => 'burn', whole: () => 'all burn', all: (a) => `all the burn on ${a.foe}`, rule: (a) => !a.copied && 'The burn stays.' },
  /** What every hit of the next attack gets on top. */
  bonus: { now: ({ me }) => me.next + me.rage, whole: () => 'your bonus per hit', all: (a) => `every hit of ${a.your} next attack gets on top`, tail: (x) => `, ${inWords(x)}` },
  /** Matches in this turn. While it is not its turn a player has none. */
  matched: { now: ({ me }) => me.matched, one: () => 'match this turn', each: () => 'match of this turn', many: (n) => `${n} match${n === 1 ? '' : 'es'} this turn`, tail: ({ plus }) => `, +${plus} per match` },
  ice: { now: iceOn, one: () => 'frozen gem', each: () => 'frozen gem on the board', many: (n) => count(n, 'frozen gem') },
};
const gemsIn1 = (n, gem, low) => `${count(n, `${GEM_NAMES[gem]} gem`)}${low ? ` in ${lowest(low)}` : ''}`;
const perOf = (key) => PER[key] ?? { now: (at, { low }) => gemsOn(at, key, low), many: (n, { low }) => gemsIn1(n, key, low) };
/** What a number counts, after 'per' on a card and after 'for' in a sentence: '2 leaf gems', 'every 2 leaf gems on the board'. `e`: the effect it belongs to. */
const oneOf = (x, e = x) => { const { one } = PER[x.per] ?? {}; return one ? `${x.of > 1 ? `${x.of} ` : ''}${one(e)}` : gemsIn1(x.of ?? 1, x.per, x.low).replace(/^1 /, ''); };
const everyOne = (x, a) => { const { each } = PER[x.per] ?? {}; return each ? `${x.of > 1 ? `every ${x.of}` : 'each'} ${each(a)}` : `every ${oneOf(x)}${x.low ? '' : ' on the board'}`; };
/** How much there is of what a number counts. What Encore repeats is as strong as it was. */
const countOf = (x, at) => at.move?.was?.[x.per] ?? perOf(x.per).now(at, x);
/** All that the numbers of an effect count, and what there can be of that. */
export const counted = (e, at) => Object.fromEntries(Object.values(e).filter((x) => x?.per).map((x) => [x.per, countOf(x, at)]));
export const COUNTED = [...Object.keys(PER), ...GEMS];
/** What `per` adds to a number right now. */
const share = (x, at) => { const n = countOf(x, at) / (perOf(x.per).share ? 100 : 1); return x.plus * (x.of ? Math.floor(n / x.of) : n); };
/** A number of an effect right now. */
export const amount = (x, at) => (typeof x === 'object' ? Math.round(x.base + share(x, at)) : x);
/** The same for words: null while nobody can know it yet. */
const known = (x, a) => (typeof x !== 'object' ? x : a.at ? amount(x, a.at) : null);
/** Does a number of this effect depend on that? */
export const depends = (e, per) => Object.values(e).some((x) => x?.per === per);
/** '5% of your max health', 'your bonus per hit', '4, +3 per charge used' */
function inWords(x) {
  const { base, plus, per } = x, { share: part, whole } = perOf(per);
  if (part) return `${base ? `${base} and ` : ''}${plus}% ${part}`;
  return whole && !base ? `${plus > 1 ? `${times(plus)} ` : ''}${whole()}` : `${base}, +${plus} per ${oneOf(x)}`;
}

// ---------------------------------------------------------------- gems off the board

/** The square of 3×3 cells around a cell, moved in from the edge so that all of it is on the board. */
const around = (at) => { const fit = (x, most) => Math.max(0, Math.min(most - 3, x - 1)), left = fit(at % W, W), top = fit(Math.floor(at / W), H); return Array.from({ length: 9 }, (_, i) => (top + Math.floor(i / 3)) * W + left + (i % 3)); };
const EVERYWHERE = Array.from({ length: W * H }, (_, i) => i);
/** One of so many columns or rows, anywhere but not `own`. */
const another = (own, most, r) => { const x = r(most - 1); return x < own ? x : x + 1; };
/**
 * Which gems a move or an arena takes off the board. They count for whoever takes them. `r(n)` is a random whole number below n, `taken` is for
 * afterwards. `place` is the cell of the match that has set off the arena; moves have none.
 */
const PATTERNS = {
  column: { words: () => 'collects a column', taken: () => 'a random column', full: () => `Takes a random column off the board: ${H} gems.`, cells: ({ r }) => { const x = r(W); return Array.from({ length: H }, (_, y) => y * W + x); } },
  /** From the arena: the column of the match, and another one anywhere. */
  columns: {
    words: ({ n }) => (n === 1 ? 'collects the column' : `collects ${n} columns`), full: ({ n }) => (n === 1 ? 'You collect the whole column of the match.' : `You collect ${n} whole columns: that of the match and a random one.`),
    cells: ({ r, place }, { n }) => { const own = place % W, other = n === 1 ? own : another(own, W, r); return EVERYWHERE.filter((i) => i % W === own || i % W === other); },
  },
  /** For a move anywhere and next to each other, for the arena where the match was, and another one anywhere. */
  rows: {
    words: ({ n }, { placed }) => (n === 1 ? `collects ${placed ? 'the' : 'a'} row` : `collects ${n} rows`), taken: ({ n }) => (n === 1 ? 'a random row' : `${n} rows`),
    full: ({ n }, { placed }) => (placed ? (n === 1 ? 'You collect the whole row of the match.' : `You collect ${n} whole rows: that of the match and a random one.`)
      : n === 1 ? `Takes a random row off the board: ${W} gems.` : `Takes ${n} rows next to each other off the board: ${n * W} gems.`),
    cells({ r, place }, { n }) {
      if (place === undefined) { const y = r(H + 1 - n); return Array.from({ length: n * W }, (_, i) => y * W + i); }
      const own = Math.floor(place / W), other = n === 1 ? own : another(own, H, r);
      return EVERYWHERE.filter((i) => [own, other].includes(Math.floor(i / W)));
    },
  },
  /** From the arena: the gems around the match, and as many somewhere else, where the two share as few as possible. */
  blast: {
    words: ({ n }) => (n === 1 ? 'collects 3×3 gems' : `collects 3×3 gems ${times(n)}`), full: ({ n }) => (n === 1 ? 'You collect the 3×3 gems around the match.' : 'You collect the 3×3 gems around the match, and 3×3 more somewhere else.'),
    cells({ r, place }, { n }) {
      const first = around(place);
      if (n === 1) return first;
      const all = EVERYWHERE.map(around), shared = all.map((square) => square.filter((i) => first.includes(i)).length), least = Math.min(...shared), far = all.filter((_, i) => shared[i] === least);
      return [...new Set([...first, ...far[r(far.length)]])];
    },
  },
  /** So many gems anywhere, of one colour if it is named. */
  some: {
    words: ({ n, gem }) => `collects ${count(n, `${gem ? `${GEM_NAMES[gem]} ` : ''}gem`)}`, taken: ({ n, gem }) => count(n, `random ${gem ? `${GEM_NAMES[gem]} ` : ''}gem`),
    full: ({ n, gem }) => `Takes ${count(n, `random ${gem ? `${GEM_NAMES[gem]} ` : ''}gem`)} off the board${gem ? (n > 1 ? ', or as many as there are' : ', if there is one') : ''}.`, cells: ({ some, cells }, { n, gem }) => some(n, (i) => !gem || gemAt(cells, i) === gem),
  },
  /** The square with the most gems of a colour, n cells wide and high. */
  area: {
    words: ({ n, gem }) => `collects ${n}×${n} gems, mostly ${GEM_NAMES[gem]}`, taken: ({ n }) => `a ${n}×${n} square`, full: ({ n, gem }) => `Takes a ${n}×${n} square off the board, the one with the most ${GEM_NAMES[gem]} gems.`,
    cells: ({ cells, r }, { n, gem }) => {
      let best = [], most = -1;
      for (let y = 0; y <= H - n; y++) for (let x = 0; x <= W - n; x++) {
        const square = Array.from({ length: n * n }, (_, i) => (y + Math.floor(i / n)) * W + x + (i % n)), good = square.filter((i) => [gem, '*'].includes(gemAt(cells, i))).length;
        if (good > most) { most = good; best = []; }
        if (good === most) best.push(square);
      }
      return best[r(best.length)];
    },
  },
  ice: { words: () => 'shatters all ice', taken: () => 'every frozen gem', full: (_, a) => `Takes every frozen gem off the board${now(a, iceOn)}.`, cells: ({ cells }) => EVERYWHERE.filter((i) => isFrozen(cells[i])) },
  colour: { words: ({ gem }, { short }) => `collects all ${GEM_NAMES[gem]}${short ? '' : ' gems'}`, taken: ({ gem }) => `every ${GEM_NAMES[gem]} gem`, full: ({ gem }, a) => `Takes every ${GEM_NAMES[gem]} gem off the board${now(a, (at) => gemsOn(at, gem))}.`, cells: ({ cells }, { gem }) => EVERYWHERE.filter((i) => gemAt(cells, i) === gem) },
};

// ---------------------------------------------------------------- pieces of sentences

const turned = ({ paint, n, low }) => {
  const [a, s] = n === 1 ? [paint === 'E' ? 'an ' : 'a ', ''] : ['', 's'];
  if (low) return n === 'all' ? `all of ${lowest(low)} into ${GEM_NAMES[paint]} gems` : `${count(n, 'random gem')} in ${lowest(low)} into ${a}${GEM_NAMES[paint]} gem${s}`;
  if (paint === 'same') return `${count(n, 'random gem')} into the kind you matched`;
  return `${count(n, 'random gem')} into ${a}${paint === '*' ? `rainbow gem${s}, which match${s ? '' : 'es'} with any colour` : `${GEM_NAMES[paint]} gem${s}`}`;
};
/** So many spikes a move shoots. */
const half = ({ spikes }) => Math.ceil(spikes / 2);
const matchesCount = (a) => `If that makes matches, they count for ${a.you} at once.`, theyCount = (a, one) => (one ? `It charges ${a.your} monsters, and so do the matches that follow.` : `They charge ${a.your} monsters and bring berries, and so do the matches that follow.`);
/** Those two, among all sentences. */
export const EXPLAINS = /^(If that makes matches|They charge|It charges|Deep freeze:)| cannot swap a frozen gem/;
/** 'as much as ...' or '5% of ...', for the full text. */
const whole = ({ plus, per }, a) => { const { share: part, all } = perOf(per); return part ? `${plus}% ${all(a)}` : `${plus === 1 ? '' : plus === 2 ? 'twice ' : `${plus} times `}as much as ${all(a)}`; };
/** Why a hit is stronger than what the roster says. */
function countedIn({ hit }, a) {
  const { next, rage, first, twice, at } = a, moving = typeof hit === 'object' && at && !(a.copied && !['charge', 'shot'].includes(hit.per)), own = moving ? Math.round(share(hit, at)) : 0, left = moving && countOf(hit, at), { many, all, share: percent } = moving ? perOf(hit.per) : {};
  const more = [first > 0 && `+${first} for the first attack of a turn`, next > 0 && `+${next} for the next attack`, rage > 0 && `+${rage} for every attack`].filter(Boolean);
  return [
    own > 0 && (many ? (hit.base || more.length ? `That includes ${own} for ${many(left, hit)}.` : `That is for ${many(left, hit)}${left > 1 ? `, ${hit.plus} each` : ''}.`) : hit.base || more.length ? `That includes ${own} for ${percent ? `${hit.plus}% ` : ''}${all(a)}.` : `That is ${whole(hit, a)}.`),
    moving && !own && many && `It deals ${hit.plus} more for ${everyOne(hit, a)}.`,
    more.length > 0 && `${own > 0 ? 'It also includes' : 'That includes'} ${and(more)}.`,
    twice && `The red moon has doubled ${own > 0 || more.length ? 'all of it' : 'it'}.`,
  ];
}
/** What a move brings with every hit, for `n` of them at once. */
const WITH = {
  heal: { words: ({ heal }, n) => `${n > 1 ? 'each heals' : 'heals'} ${typeof heal === 'object' ? inWords(heal) : heal}`, full: ({ heal }, n, a) => `${n > 1 ? 'Every hit heals' : 'Heals'} ${a.you} ${typeof heal === 'object' ? `by ${whole(heal, a)}` : `by ${heal}`}.` },
  paint: { words: ({ paint, n: gems }, n) => `${count(n * gems, 'gem')} turn${n * gems === 1 ? 's' : ''} into ${GEM_NAMES[paint]}`, full: ({ paint, n: gems }, n, a) => [`${n > 1 ? 'Every hit turns' : 'Turns'} ${turned({ paint, n: gems })}.`, matchesCount(a)] },
  burn: { words: ({ burn }, n) => `${n > 1 ? 'each adds ' : ''}${burn} burn`, full: ({ burn }, n, a) => `${n > 1 ? 'Every hit adds' : 'Adds'} ${burn} burn to ${a.foe}.` },
};
/** One pile of burn, and there is no more than this on it. */
export const MAX_BURN = 99;
const heaped = ({ burn }, n) => Math.min(MAX_BURN, burn + n);
/** What the pile of burn on somebody does: it gets smaller, or larger if that is what a monster has brought. */
const burns = (n, a) => `${n} damage at the start of ${a.their} next turn, and ${a.at?.foe.grows ? `${a.at.foe.grows} more` : '1 less'} every turn after that.`;
/** What every hit of an attack brings along: what the move itself says, and the burn that a team adds to all of its hits. */
export const bringsOf = ({ each = [] }, { sparks = 0 } = {}) => (!sparks ? each : each.some((e) => e.burn) ? each.map((e) => (e.burn ? { ...e, burn: e.burn + sparks } : e)) : [...each, { burn: sparks }]);

// ---------------------------------------------------------------- the effects

export const EFFECTS = {
  /**
   * An attack, `times` strikes of it. Every one of them takes the bonuses along. `each`: effects that every strike brings. `pierce`: goes past a shield.
   */
  hit: {
    words(e, a) {
      const { hit, times: often = 1, each = [], pierce } = e, { extra = 0, first = 0, twice = false, stopped = false } = a, f = twice ? 2 : 1, per = typeof hit === 'object' && perOf(hit.per);
      if (a.counted) return hit.low ? `eats ${hit.low > 1 ? `${hit.low} rows` : lowest(1)}: ${hit.base ? `${hit.base} damage, +${hit.plus}` : `${hit.plus} damage`} per ${GEM_NAMES[hit.per]} gem` : hit.per === 'shot' ? `shoots half your spikes: ${hit.base} damage, +${hit.plus} each` : `${hit.base} through shields, shatters all ice: +${hit.plus} each`;
      const n = known(often, a) ?? often.base, one = known(hit, a), many = typeof often === 'object', row = n > 1 || many, strength = one === null ? null : one + extra;
      const damage = strength === null ? (per.share ? (hit.base ? `${hit.base} damage, +${hit.plus}% ${per.share}` : `${inWords(hit)} as damage`) : !hit.base ? (per.whole ? `damage equal to ${inWords(hit)}` : `${hit.plus} damage per ${oneOf(hit)}`) : hit.plus === 1 && per.whole ? `${hit.base} damage plus ${per.whole()}` : `${hit.base} damage, +${hit.plus} per ${oneOf(hit)}`)
        : stopped && !(n > 1) ? '0 damage' : `${row ? `${count(n, 'hit')} of\u00a0${strength * f}` : `${(strength + first) * f} damage`}${a.at && per?.tail ? per.tail(hit) : ''}`;
      const begins = strength === null || !row ? '' : n > 1 ? (stopped ? ', first 0' : first ? `, first +${first * f}` : '') : first && !stopped ? ` +${first * f}` : '';
      const brings = stopped && !(n > 1) ? [] : each.some((x) => x.burn) ? bringsOf(e, a.at?.me) : each; // burn from elsewhere is only in the full text, or it would stand on every card
      return [damage, pierce ? ' through shields' : '', begins, many ? `, ${often.plus} more per ${oneOf(often, e)}` : '', ...brings.map((x) => `, ${WITH[kindOf(x)].words(x, n - (stopped ? 1 : 0))}`)].join('');
    },
    full(e, a) {
      const { hit, times: often = 1, pierce, streak } = e, f = a.twice ? 2 : 1, n = known(often, a) ?? often.base, one = known(hit, a), per = typeof hit === 'object' && perOf(hit.per), many = typeof often === 'object', to = a.mine ? '' : ' to you';
      const first = a.first * f, strength = one === null ? null : (one + a.extra) * f + (n > 1 ? 0 : first), spikes = a.at?.foe.spikes ?? 0;
      return [
        strength === null ? (per.share ? (hit.base ? `Deals ${hit.base} damage${to}, and ${whole(hit, a)} on top.` : `Deals ${whole(hit, a)} as damage${to}.`) : hit.base ? `Deals ${hit.base} damage${to}, and ${hit.plus} more for ${everyOne(hit, a)}.` : per.all ? `Deals ${hit.plus === 1 ? 'as' : `${times(hit.plus)} as`} much damage${to} as ${per.all(a)}.` : `Deals ${hit.plus} damage${to} for ${everyOne(hit, a)}.`)
          : n > 1 ? `Hits ${times(n)} for ${strength} damage each${to}${a.stopped ? '' : first ? `, the first time for ${strength + first}` : ''}.` : a.stopped ? `Deals no damage${to} now.` : `Deals ${strength} damage${to}.`,
        ...(a.stopped && n === 1 ? [] : countedIn(e, a)),
        a.stopped && `The first hit in each of ${a.your} turns does nothing at all.`,
        many && !a.copied && (often.per === 'used' ? `Every use makes it hit once more, until ${streak ? 'a turn passes without it' : 'the battle ends'}.` : `It hits ${often.plus === 1 ? 'once' : `${often.plus} times`} more for ${everyOne(often, a)}${n > often.base ? `: ${n - often.base} more now` : ''}.`),
        per?.rule?.(a),
        pierce && 'It goes straight through a shield.',
        ...(a.stopped && n === 1 ? [] : bringsOf(e, a.at?.me).flatMap((x) => WITH[kindOf(x)].full(x, n, a))),
        spikes > 0 && (n > 1 ? `Every hit costs ${a.you} ${spikes} damage because of ${a.foes} spikes, ${n * spikes} in all.` : `It costs ${a.you} ${spikes} damage because of ${a.foes} spikes.`),
      ];
    },
    did: ({ hit, times: n = 1 }, a) => (typeof hit === 'number' && typeof n === 'number' ? `dealt at least ${hit * n} damage to ${a.foe}` : `dealt damage to ${a.foe}`), // a bonus may have been in it
    run(c, e) {
      const { hit, times: often = 1 } = e, one = amount(hit, c), each = bringsOf(e, c.me), strikes = () => {
        for (let i = 0, n = amount(often, c); i < n && !c.over; i++) if (c.strike(one, e) && each.length && !c.over) c.run(each, 'hit');
      };
      if (each.length) c.together(strikes); else strikes();
    },
    after: (at, e) => { const lit = bringsOf(e, at.me).reduce((n, x) => n + (x.burn ?? 0), 0) * (amount(e.times ?? 1, at) - (at.foe.bridge === 1 ? 1 : 0)); return { ...at, me: { ...at.me, next: 0 }, foe: { ...at.foe, burn: heaped(at.foe, lit) } }; },
  },
  /** Damage that is no attack: no bonus is in it, and none is used up. */
  blast: {
    words: ({ blast }, a) => { const n = known(blast, a); return n !== null ? `${n} damage` : blast.base ? `${blast.base} damage, +${blast.plus} per ${oneOf(blast)}` : `${blast.plus} damage per ${oneOf(blast)}`; },
    full: ({ blast }, a) => [typeof blast !== 'object' ? `Deals ${blast} damage to ${a.foe}.` : blast.base ? `Deals ${blast.base} damage to ${a.foe}, and ${blast.plus} more for ${everyOne(blast, a)}.`
      : `Deals ${blast.plus === 1 ? 'as' : `${times(blast.plus)} as`} much damage to ${a.foe} as ${perOf(blast.per).all(a)}.`],
    run: (c, { blast }) => { const n = amount(blast, c); if (n) c.blast(n); },
  },
  /** Paid with health and not with the shield, but never with the last of it. It stands with the price of the move, so not in its short words. A move that does nothing else cannot be used. */
  self: {
    words: () => '', full: ({ self }, a) => [`Costs ${a.you} ${self} health, past ${a.own} shield, but never the last of it.`],
    run: (c, { self }) => c.pay(self), idle: () => true, after: (at, { self }) => ({ ...at, me: { ...at.me, hp: Math.max(1, at.me.hp - self) } }),
  },

  // ---- burn: one pile. It deals as much damage as it is high at the start of a turn, and is 1 lower after that
  /** `spend`: what waits for the next attack is used up for it. */
  burn: {
    words: ({ burn }, a) => { const n = known(burn, a); return n === null && !burn.base ? `burn equal to ${inWords(burn)}` : `${n ?? burn.base} burn${perOf(burn.per).tail?.(burn) ?? ''}`; },
    full({ burn, spend }, a) {
      const n = known(burn, a), { all } = perOf(burn.per), adds = `Adds ${n ?? burn.base} burn to ${a.foe}: ${burns(n ?? burn.base, a)}`;
      if (n === 0) return ['There is no bonus yet, so it cannot be used.'];
      return [
        n === null && all ? `Adds ${burn.plus > 1 ? `${times(burn.plus)} ` : ''}as much burn to ${a.foe} as ${all(a)}.` : adds,
        burn.base > 0 && !a.copied && `That is ${burn.base}, and ${burn.plus} more for ${everyOne(burn, a)}${n !== null ? `: ${n - burn.base} now` : ''}.`,
        n !== null && all && `That is ${whole(burn, a)}.`,
        a.at?.foe.burn > 0 && `Together with what is burning already: ${heaped(a.at.foe, n)}.`,
        spend && `What waits for ${a.your} next attack is used up by that.`,
      ];
    },
    run: (c, { burn, spend }) => { const n = amount(burn, c); if (n) c.burn(c.foe, n, c.from); if (spend && c.me.next) c.status(c.me, 'next', 0); },
    idle: (at, { burn }) => !amount(burn, at), after: (at, { burn, spend }) => ({ ...at, foe: { ...at.foe, burn: heaped(at.foe, amount(burn, at)) }, ...(spend && { me: { ...at.me, next: 0 } }) }),
  },
  /** Lasting: the pile on the enemy gets larger every turn, not smaller. */
  grows: {
    words: () => 'enemy burn grows every turn', full: ({ grows }, a) => [`From now on the burn on ${a.foe} deals its damage and then goes up by ${grows}, not down by 1.`],
    since: ({ grows }, a) => `the burn on ${a.foe} goes up by ${grows} every turn, not down`, run: (c, { grows }) => c.status(c.foe, 'grows', c.foe.grows + grows),
  },
  /** Lasting: every hit of both monsters burns. */
  sparks: {
    words: ({ sparks }) => `every hit adds ${sparks} burn`, full: ({ sparks }, a) => [`From now on every hit of ${a.your} monsters adds ${sparks} burn to ${a.foe}.`],
    since: ({ sparks }, a) => `every hit of ${a.your} monsters adds ${sparks} burn to ${a.foe}`, run: (c, { sparks }) => c.status(c.me, 'sparks', c.me.sparks + sparks),
  },
  /** Lasting: from now on berries burn whoever collects them on the other side. */
  hot: {
    words: ({ hot }, { short }) => (short ? 'enemy berries burn' : `enemy berries: ${hot} burn each`), full: ({ hot }, a) => [`From now on every berry ${a.foe} ${a.mine ? 'collects' : 'collect'} adds ${hot} burn to ${a.mine ? 'them' : 'you'}.`],
    since: ({ hot }, a) => `every berry ${a.foe} ${a.mine ? 'collects' : 'collect'} adds ${hot} burn to ${a.mine ? 'them' : 'you'}`, run: (c, { hot }) => c.status(c.foe, 'hot', c.foe.hot + hot),
  },

  // ---- health
  heal: {
    words: ({ heal }) => `heals ${heal}`, full: ({ heal }, a) => [`Heals ${a.you} by ${heal}, up to ${a.own} maximum.`], did: ({ heal }, a) => `healed ${a.you} by ${heal}, up to ${a.own} maximum`,
    run: (c, { heal }) => c.mend(amount(heal, c)), idle: ({ me }) => me.hp >= me.max,
  },
  max: {
    words: ({ max }, a) => { const n = known(max, a); return n === null ? `${inWords(max)}, again` : `+${n} max health`; },
    full: ({ max }, a) => (typeof max !== 'object' ? [`Adds ${max} to ${a.your} health and to its maximum.`] : [`Adds ${perOf(max.per).all(a)} a second time${now(a, (at) => amount(max, at))}.`]),
    did: ({ max }, a) => `added ${typeof max === 'object' ? 'all the maximum health gained until then a second time' : `${max} to ${a.your} health and to its maximum`}`,
    run: (c, { max }) => c.grow(amount(max, c)),
  },
  shield: { words: ({ shield }) => `${shield} shield`, full: ({ shield }, a) => [`Gives ${a.you} ${shield} shield, which takes damage before ${a.own} health does.`], did: ({ shield }, a) => `gave ${a.you} ${shield} shield`, run: (c, { shield }) => c.guard(shield), after: (at, { shield }) => ({ ...at, me: { ...at.me, shield: at.me.shield + shield } }) },
  /** Lasting, and they add up: every hit of the enemy costs it as much damage as I have of them. */
  spikes: {
    words: ({ spikes }, a) => `+${count(spikes, 'spike')}: ${(a.at?.me.spikes ?? 0) + spikes} damage back per enemy hit`,
    full: ({ spikes }, a) => [`Gives ${a.you} ${count(spikes, 'spike')} for the whole battle.`, `Every hit ${a.foe} ${a.mine ? 'lands' : 'land'} on ${a.you} costs ${a.mine ? 'them' : 'you'} as much damage as ${a.you} ${a.have} spikes${a.at ? `: ${a.at.me.spikes + spikes} then` : ''}.`],
    since: ({ spikes }, a) => `${a.you} ${a.have} ${count(spikes, 'more spike')}`, run: (c, { spikes }) => c.status(c.me, 'spikes', c.me.spikes + spikes, spikes), after: (at, { spikes }) => ({ ...at, me: { ...at.me, spikes: at.me.spikes + spikes } }),
  },
  /** Half of them fly off and are gone. What comes after that can count them: `per: 'shot'`. */
  shoot: {
    words: (_, a) => (a.counted ? '' : a.at.me.spikes ? `shoots ${count(half(a.at.me), 'spike')}` : 'no spikes to shoot'), full: (_, a) => [`Shoots half of ${a.your} spikes, rounded up${now(a, ({ me }) => half(me))}. They are gone after that.`],
    run: (c) => c.shoot(half(c.me)), after: (at) => ({ ...at, me: { ...at.me, spikes: at.me.spikes - half(at.me) }, move: { ...at.move, shot: half(at.me) } }),
  },
  /** Lasting: so many more of them whenever the enemy swaps two gems. */
  ticks: {
    words: ({ ticks }) => `+${count(ticks, 'spike')} per enemy swap`, full: ({ ticks }, a) => [`From now on ${EFFECTS.ticks.since({ ticks }, a)}.`],
    since: ({ ticks }, a) => `${a.you} ${a.get} ${count(ticks, 'spike')} every time ${a.foe} ${a.mine ? 'swaps' : 'swap'} two gems`, run: (c, { ticks }) => c.status(c.me, 'ticks', c.me.ticks + ticks),
  },
  /** Lasting: 1 while it is up. The hit it stops takes it down, 2, until the next turn of the enemy. */
  bridge: {
    words: () => 'first enemy hit each turn does nothing', full: (_, a) => [`From now on the first hit in each of ${a.foes} turns does nothing at all.`], since: (_, a) => `the first hit in each of ${a.foes} turns does nothing at all`,
    run: (c) => c.status(c.me, 'bridge', 1),
  },
  /** Once, whoever would be beaten has so many per cent of its health instead. */
  stand: {
    words: ({ stand }) => `last stand with ${stand}% health`, full: ({ stand }, a) => [`Once in this battle, at 0 health, ${a.you} ${a.mine ? 'are' : 'is'} not beaten, but back with ${stand}% of ${a.own} maximum${now(a, ({ me }) => standsWith(me.max, stand))}.`],
    did: ({ stand }, a) => `gave ${a.you} a last stand: once, at 0 health, ${stand}% of ${a.own} maximum comes back`, run: (c, { stand }) => c.status(c.me, 'stand', stand),
  },

  // ---- the board
  clear: {
    words: (e, a) => (a.counted ? '' : PATTERNS[e.clear].words(e, a)), full: (e, a) => [PATTERNS[e.clear].full(e, a), theyCount(a, e.clear === 'some' && e.n === 1)],
    did: (e) => `collected ${PATTERNS[e.clear].taken(e)}`, run: (c, e) => c.remove(PATTERNS[e.clear].cells(c, e), e.clear),
  },
  /** The lowest row, or so many of them, for damage only: nobody gets anything out of these gems. */
  eat: {
    words: ({ low }, a) => (a.counted ? '' : `eats ${lowest(low)}`), full: ({ low }) => [`Eats ${lowest(low)}: ${low * W} gems.`, 'Nothing it eats charges anybody or brings berries, but the matches that follow do.'],
    did: ({ low }) => `ate ${lowest(low)}`, run: (c, { low }) => c.remove(EVERYWHERE.slice(-low * W), 'eaten'),
  },
  /** `n`: so many gems, or 'all'. `low`: only those in the lowest so many rows. */
  paint: {
    words: ({ paint, n, low }, { short }) => {
      if (low) return n === 'all' ? (short ? `bottom row to ${GEM_NAMES[paint]}` : `${lowest(low)} turns into ${GEM_NAMES[paint]}`) : `${n} ${GEM_NAMES[paint]} in ${lowest(low)}`;
      return paint === '*' ? count(n, 'rainbow gem') : `${count(n, 'gem')} turn${n === 1 ? 's' : ''} into ${paint === 'same' ? 'that gem' : GEM_NAMES[paint]}`;
    },
    full: (e, a) => [`Turns ${turned(e)}.`, matchesCount(a)], did: (e) => `turned ${turned(e)}`,
    run(c, { paint: what, n, low = H }) {
      const paint = what === 'same' ? c.tone : what, to = paint === '*' ? RAINBOW : GEMS.indexOf(paint), at = c.some(n === 'all' ? CELLS : n, (i) => i >= CELLS - low * W && ![paint, '*'].includes(gemAt(c.cells, i)));
      if (!at.length) return;
      for (const i of at) c.cells[i] = to + (to < RAINBOW ? c.cells[i] - (c.cells[i] % ICE) : 0); // ice stays on it, but not on a rainbow gem
      c.board('paint', { cells: at, gem: paint, ...(low < H && { by: 'bottom' }) });
      c.settle();
    },
  },
  /** Ice holds up the enemy only. It is gone when my next turn ends, or stays, see `firm`. Once nothing else can match, I get all of it: see `gifts()` in logic.js. */
  freeze: {
    words: ({ freeze }) => `freezes ${count(freeze, 'gem')}`,
    full: ({ freeze }, a) => [`Freezes ${count(freeze, 'random gem')}${a.firm || a.at?.me.firm ? '' : ` until ${a.every ? 'the next one' : `${a.your} next turn`} is over`}.`, `${a.Foe} cannot swap a frozen gem, but it still falls and matches.`, `Deep freeze: if nothing else could match when ${a.your} turn begins, all frozen gems are ${a.mine ? 'yours' : 'theirs'}.`],
    run(c, { freeze }) {
      const at = c.some(freeze, (i) => !isFrozen(c.cells[i]) && c.cells[i] !== RAINBOW);
      if (!at.length) return;
      for (const i of at) c.cells[i] += ICE;
      c.s.frost = c.s.turn;
      c.board('ice', { cells: at });
    },
  },
  /** Lasting: ice stays until the gem in it is gone. */
  firm: { words: () => 'ice stays', full: () => ['From now on ice does not melt any more. It stays until the gem in it is gone.'], since: () => 'ice stays until the gem in it is gone', run: (c) => c.firm() },
  double: {
    words: () => 'double matches this turn', full: () => ['Until this turn ends every matched gem counts twice, for charge and for berries.'],
    did: () => 'made every matched gem of that turn count twice', run: (c) => c.status(c.me, 'double', 1),
  },

  // ---- charge
  charge: { words: ({ charge }) => `${charge} charge each`, full: ({ charge }, a) => [`Each of ${a.your} monsters gets ${charge} charge, always where it lacks the most.`], run: (c, { charge }) => c.charge(charge) },
  /** As much charge as there are gems of a colour. They stay on the board. */
  tap: {
    words: ({ tap }, a) => (a.at ? `+${gemsOn(a.at, tap)} charge, 1 per ${GEM_NAMES[tap]} gem` : `1 charge per ${GEM_NAMES[tap]} gem`),
    full: ({ tap }, a) => [`Each of ${a.your} monsters that uses ${GEM_NAMES[tap]} gets 1 charge for every ${GEM_NAMES[tap]} gem on the board${now(a, (at) => gemsOn(at, tap))}.`, 'The gems stay where they are.'],
    did: ({ tap }, a) => `gave ${a.your} monsters 1 charge for every ${GEM_NAMES[tap]} gem on the board`, run: (c, { tap }) => c.tap(tap),
  },
  /** Charge of one colour for charge of another: see `askOf` in roster.js for which. */
  trade: {
    words: ({ trade }, a) => (a.ask ? `turns ${gemsIn(a.ask.pay)} into ${gemsIn(a.ask.get)}` : `${trade} of what it has the least of`),
    full: ({ trade }, a) => [`Uses charge it has the most of and brings ${trade} of the colour it has the least of.`, a.ask && `Right now that is ${gemsIn(a.ask.pay)} for ${gemsIn(a.ask.get)}.`], run: (c, { trade }) => c.trade(trade),
  },
  steal: {
    words: ({ steal }) => (steal === 'all' ? 'steals all enemy berries' : `steals ${steal === 1 ? 'a berry' : `${steal} berries`}`),
    full: ({ steal }, a) => [steal === 'all' ? `Steals all of ${a.foes} berries${now(a, ({ foe }) => foe.berries)}.` : `Steals ${steal} of ${a.foes} berries, if there ${steal === 1 ? 'is one' : 'are any'}.`],
    did: ({ steal }, a) => `stole ${steal === 'all' ? 'all' : `up to ${steal}`} of ${a.foes} berries`,
    run: (c, { steal }) => c.steal(steal === 'all' ? c.foe.berries : steal),
  },
  /** `keep`: stolen. My monsters get what they use of it, as far as they have room for it. */
  drain: {
    words: ({ drain, keep }) => (keep ? `steals ${drain === 'all' ? 'all enemy' : drain} charge` : drain === 'all' ? 'empties all enemy charge' : `enemy loses ${drain} charge`),
    full: ({ drain, keep }, a) => [drain === 'all' ? `${a.Foes} monsters lose all their charge${now(a, ({ foe }) => chargeOf(foe))}.` : `${a.Foes} monsters lose ${drain} charge, always where there is most of it.`, keep && `${a.Your} monsters keep what they can use of it.`],
    did: ({ drain, keep }, a) => `${keep ? 'stole' : 'took'} ${drain === 'all' ? 'all' : `up to ${drain}`} charge from ${a.foes} monsters`,
    run: (c, { drain, keep }) => c.drain(drain, keep),
  },

  // ---- the enemy's next turns
  slow: {
    words: ({ slow }) => `enemy gets ${count(slow, 'swap')} less`, full: ({ slow }, a) => { const n = slow + (a.at?.foe.slow ?? 0); return [`${a.Foe} ${a.mine ? 'has' : 'have'} ${fewer(n, a.their)}.`, n < SWAPS ? 'Used again before that, it takes one more.' : 'Moves can still be used.']; },
    run: (c, { slow }) => c.status(c.foe, 'slow', Math.min(SWAPS, c.foe.slow + slow)), idle: ({ foe }) => foe.slow >= SWAPS,
  },
  hold: {
    words: ({ hold }) => (hold === 1 ? 'no enemy moves next turn' : `no enemy moves for ${hold} turns`),
    full: ({ hold }, a) => [`For ${hold === 1 ? 'a turn' : `${hold} turns`} ${a.foes} monsters cannot use any moves.`, 'Swapping and evolving still work.'],
    did: ({ hold }, a) => `froze the moves of ${a.foes} monsters for ${count(hold, 'turn')}`,
    run: (c, { hold }) => c.status(c.foe, 'held', Math.min(3, c.foe.held + hold)),
  },

  // ---- my own turns
  swaps: { words: ({ swaps }) => `+${count(swaps, 'swap')}`, full: ({ swaps }, a) => [`${a.You} ${a.have} ${count(swaps, 'more swap')} this turn.`], did: ({ swaps }, a) => `gave ${a.you} ${count(swaps, 'more swap')} that turn`, run: (c, { swaps }) => c.swaps(swaps) },
  /**
   * Lasting: large matches and those of a chain reaction hurt the enemy, `from` the start of the battle, and every use makes that stronger. It is no attack, so nothing is added to it.
   * An evolution can make it stronger as well: that one has no `from`.
   */
  zaps: {
    words: ({ zaps, from }, { at }) => (from === undefined ? `zaps deal ${zaps} more` : `matches of ${LARGE}+ and chains zap for ${at?.me.zaps ?? from}, +${zaps} per use`),
    full: ({ zaps, from }, a) => (from === undefined ? [`From now on matches of ${LARGE} or more and chain reactions zap ${a.foe} for ${zaps} more damage${a.at ? `: ${a.at.me.zaps + zaps} then` : ''}.`]
      : [`Every match of ${LARGE} or more that ${a.you} ${a.mine ? 'make' : 'makes'} zaps ${a.foe} for ${a.at?.me.zaps ?? from} damage.`, 'So does every match of a chain reaction.',
        `That works from the start of the battle, and every use of this move adds ${zaps} to it${a.at ? `: ${a.at.me.zaps + zaps} then` : ''}.`]),
    since: ({ zaps }, a) => `matches of ${LARGE} or more and chain reactions zap ${a.foe} for ${zaps} more damage`,
    run: (c, { zaps }) => c.status(c.me, 'zaps', c.me.zaps + zaps, zaps), after: (at, { zaps }) => ({ ...at, me: { ...at.me, zaps: at.me.zaps + zaps } }),
  },
  /** Only for what happens once in a battle: with a move that brings it, some turns did not end any more. */
  again: {
    words: () => 'another turn',
    full: (_, a) => [`After this turn ${a.you} ${a.have} another one.`],
    did: (_, a) => `gave ${a.you} another turn`,
    run: (c) => c.status(c.me, 'again', 1),
  },
  next: {
    words: ({ next }) => `next attack +${next} per hit`, full: ({ next }, a) => [`Every hit of ${a.your} next attack deals ${next} more damage, whichever monster makes it.`, a.at?.me.next > 0 && `Together with what is waiting already: ${a.at.me.next + next}.`],
    run: (c, { next }) => c.status(c.me, 'next', c.me.next + next), after: (at, { next }) => ({ ...at, me: { ...at.me, next: at.me.next + next } }),
  },
  rage: {
    words: ({ rage }) => `+${rage} per hit`, each: ({ rage }) => `+${rage} more per hit`, full: ({ rage }, a) => [`${a.every ? 'Every' : 'From now on every'} hit of ${a.your} monsters deals ${rage} more damage${a.every ? ', and that adds up' : ''}.`], since: ({ rage }, a) => `every hit of ${a.your} monsters deals ${rage} more damage`,
    run: (c, { rage }) => c.status(c.me, 'rage', c.me.rage + rage), after: (at, { rage }) => ({ ...at, me: { ...at.me, rage: at.me.rage + rage } }),
  },
  /** With all of its numbers as they were then. Only the bonuses are those of now, of whoever repeats it. */
  echo: {
    words: (_, a) => (a.last ? `repeats ${a.last.name}` : 'repeats the last attack'),
    full: (_, a) => ['Repeats the last attack that anybody used, as strong as it was.', ...(a.last ? [`Right now that is ${a.last.name}.`, ...sentencesFor(a.last.effects, { ...a, copied: true, at: { ...a.at, move: a.last.move } })] : [a.at && 'Nobody has used one yet, so it cannot be used.'])],
    run: (c) => c.echo(), idle: ({ s }) => !s.lastMove,
  },
};

/** What somebody has after its last stand. */
export const standsWith = (max, percent) => Math.max(1, Math.round((max * percent) / 100));
/** All the damage that a pile of burn has in it. */
export const pile = (n) => (n * (n + 1)) / 2;

// ---------------------------------------------------------------- what an evolution changes for good

const both = ({ k }, a) => (k === undefined ? 'both moves' : a.moves?.[k].name ?? 'this move');
const does = ({ k }) => (k === undefined ? '' : 's');
/** The same change in every effect of a move, and in what every hit of it brings. */
const inAll = (effects, change) => effects.map((e) => change(e.each ? { ...e, each: inAll(e.each, change) } : e));
const moved = (form, k, change) => ({ ...form, moves: form.moves.map((move, i) => (k === undefined || k === i ? change(move) : move)) });
const raised = (x, { by = 0, plus = 0, per, of }) => (typeof x === 'object' ? { ...x, base: x.base + by, plus: x.plus + plus } : per ? { base: x + by, plus, per, of } : x + by);
/** Where the short words stand nobody can see what a move is called. */
const which = ({ k }) => ['quick move', 'big move'][k] ?? 'both moves';
/** What stands on the card for a number that is raised, by its name: [short, sentence]. `u.k`: one move only, otherwise both. */
const RAISED = {
  times(u, a) {
    const { times: had = 1 } = a.moves?.[u.k]?.does.find((e) => 'hit' in e) ?? {}, name = both(u, a);
    if (u.plus) return [`${which(u)}: +${count(u.plus, 'hit')} per ${oneOf(u)}`, `${name} hits ${times(u.plus)} more for ${everyOne(u, a)}${now(a, (at) => `${share(u, at)} more`)}`];
    return had === 1 && u.k !== undefined ? [`${which(u)}: ${1 + u.by} hits`, `${name} hits ${times(1 + u.by)} at once`] : [`${which(u)}: ${count(u.by, 'more hit')}`, `${name} hit${does(u)} ${u.by === 1 ? 'once more' : `${u.by} more times`}`];
  },
  heal: (u, a) => (u.k === undefined ? [`every hit heals ${u.by} more`, `every hit of both moves heals ${a.you ?? 'you'} by ${u.by} more`] : [`${which(u)} heals ${u.by} more`, `${both(u, a)} heals ${a.you ?? 'you'} by ${u.by} more`]),
  hit: (u, a) => {
    const name = both(u, a), { per, plus: had } = a.moves?.[u.k]?.does.find((e) => 'hit' in e)?.hit ?? {};
    if (!u.plus) return [`${which(u)}: +${u.by} per hit`, `every hit of ${name} deals ${u.by} more damage`];
    if (per && perOf(per).whole) { const n = had + u.plus; return [`${which(u)} ×${n}`, `${name} deals ${times(n)} as much damage as ${perOf(per).all(a)}`]; }
    return [`${a.short ? '' : `${which(u)}: `}+${u.plus} per charge`, `${name} deals ${u.plus} more damage for ${everyOne({ per }, a)}`];
  },
  /** Rows at the bottom, for a move that eats them. */
  low: (u, a) => { const n = (a.moves?.[u.k]?.does.find((e) => 'low' in e)?.low ?? 1) + u.by; return [`${which(u)}: ${n} rows`, `${both(u, a)} eats ${lowest(n)}`]; },
};
/**
 * on(form, u)   changes what a monster is, see `forms` in roster.js
 * words(u, a)   on the card. `a.moves`: its two moves as they were before
 * since(u, a)   what has been so from then on, as part of a sentence
 */
export const ALWAYS = {
  /** A number of its moves goes up, by `by`, or by `plus` for each of what it depends on. `k`: only of the quick (0) or of the big (1) one. */
  more: {
    on: (form, u) => moved(form, u.k, (move) => ({ ...move, does: inAll(move.does, (e) => (u.more in e ? { ...e, [u.more]: raised(e[u.more], u) } : u.more === 'times' && 'hit' in e ? { ...e, times: raised(1, u) } : e.hit?.[u.more] ? { ...e, hit: { ...e.hit, [u.more]: raised(e.hit[u.more], u) } } : e)) })),
    words: (u, a) => RAISED[u.more](u, a)[0], since: (u, a) => RAISED[u.more](u, a)[1],
  },
  /** So many times as much room for charge, for both monsters of a team: see `roomOf` in roster.js. */
  store: { on: (form, { store }) => ({ ...form, room: store }), words: ({ store }) => `both keep ${times(store)} as much charge`, since: ({ store }, a) => `both of ${a.your} monsters keep up to ${times(store)} as much charge when a turn ends` },
};

// ---------------------------------------------------------------- texts

/** The effect an entry of the roster names: the first key that is one. */
export const kindOf = (e, table = EFFECTS) => Object.keys(e).find((k) => Object.hasOwn(table, k));
/** Is this an attack? Only an attack has a first strike and bonuses, only an attack counts as hits, and only an attack can be repeated. */
export const attacks = (effects) => effects.some((e) => 'hit' in e);

/** Goes through a list of effects, each with how things stand after the ones before it. */
function inOrder(effects, a, look) {
  let { at } = a;
  return effects.map((e) => { const said = look(e, at === a.at ? a : { ...a, at }); if (at) at = EFFECTS[kindOf(e)].after?.(at, e) ?? at; return said; });
}
/** The same effects with every number as it is right now. */
export const sized = (effects, at) => inOrder(effects, { at }, (e, a) => (Object.values(e).some((x) => x?.per) ? Object.fromEntries(Object.entries(e).map(([key, x]) => [key, x?.per ? amount(x, a.at) : x])) : e));

/** The words for a list of effects, as they follow a colon. `counted`: a hit that counts what the move collects or shoots says both at once, as long as there is nothing to count. */
export const phraseFor = (effects, a = {}) => inOrder(effects, { ...a, counted: !a.at && effects.some((e) => e.hit?.low || ['ice', 'shot'].includes(e.hit?.per)) }, (e, about) => EFFECTS[kindOf(e)].words(e, about)).filter(Boolean).join(', ');
/** The same on their own, first letter large. */
export const wordsFor = (effects, a) => large(phraseFor(effects, a));
/** What comes with every turn, as it begins or as it `ends`: 'Every turn: heals 5'. It is about all of them, so no number of the moment is in it. */
export const everyTurn = (effects, ends) => (effects.length ? `${ends ? 'As your turn ends' : 'Every turn'}: ${effects.map((e) => { const { each, words } = EFFECTS[kindOf(e)]; return (each ?? words)(e, {}); }).join(', ')}` : '');
/** What an evolution brings, as it stands in the roster. `a.moves`: the moves before it. */
export function gainFor({ once, every, always, later, ends }, a = {}) {
  if (once.length + always.length === 0) return everyTurn(every, ends);
  const about = { ...a, short: once.length + always.length + every.length > 1 }, all = [...inOrder(once, about, (e, x) => EFFECTS[kindOf(e)].words(e, x)), ...always.map((u) => ALWAYS[kindOf(u, ALWAYS)].words(u, about))];
  const [e] = every, less = later && every.length === 1 && e.paint && e.paint === once.at(-1)?.paint; // '4 rainbow gems, then 1 every turn'
  return large([...all, ...(less ? [`then ${e.n} every turn`] : every.length ? [`${later ? 'then ' : ''}every turn ${phraseFor(every)}`] : [])].join(', '));
}

/** What of that lasts and is no gift of every turn, as short words. */
export const lastsFor = ({ once, always }, a = {}) => [...once.filter((e) => EFFECTS[kindOf(e)].since).map((e) => EFFECTS[kindOf(e)].words(e, a)), ...always.map((u) => ALWAYS[kindOf(u, ALWAYS)].words(u, a))].map(large);

/** Both players, as the reader calls them: on the card of an enemy monster `you` is my partner and `foe` is me. `own` and `their` stand for `your` and `foes`. */
export const people = (mine, name) => (mine
  ? { mine, you: 'you', You: 'You', your: 'your', Your: 'Your', own: 'your', have: 'have', get: 'get', take: 'take', foe: 'the enemy', Foe: 'The enemy', foes: 'the enemy\'s', Foes: 'The enemy\'s', their: 'their' }
  : { mine, you: name, You: name, your: `${name}'s`, Your: `${name}'s`, own: 'their', have: 'has', get: 'gets', take: 'takes', foe: 'you', Foe: 'You', foes: 'your', Foes: 'Your', their: 'your' });

/**
 * Everything a list of effects does, one sentence each, with the numbers of this moment. `a`:
 *   mine, name          is it one of the reader's own monsters? If not, whose is it?
 *   at                  how things stand, see the head of this file. Missing while choosing
 *   extra, next, rage, first, twice   damage added to every hit, the two parts of it, damage added to the first hit, and whether the red
 *                       moon doubles it all
 *   stopped             whether the first hit will do nothing, because the enemy has its bridge up
 *   every               whether it is about every turn
 *   firm                whether ice stays by now, for what comes every turn
 *   placed              whether a match says where on the board it happens
 *   ask                 what Glint would trade, see `askOf` in roster.js
 *   last                the last attack that was used, as { name, effects, move }
 */
export function sentencesFor(effects, a = {}) {
  return inOrder(effects, { extra: 0, next: 0, rage: 0, first: 0, twice: false, ...a, ...people(a.mine ?? true, a.name) }, (e, about) => EFFECTS[kindOf(e)].full(e, about).filter(Boolean)).flat();
}
/** The same for what an evolution changes for good. */
export const lastingFor = (always, a = {}) => always.map((u) => `From now on ${ALWAYS[kindOf(u, ALWAYS)].since(u, { ...a, ...people(a.mine ?? true, a.name) })}.`);

/** What an evolution did, once it has happened: first what is over, then what lasts. No number of the moment is in it. `a`: mine, name and moves, as above. */
export function pastFor({ once, always }, a = {}) {
  const about = { ...a, ...people(a.mine ?? true, a.name) }, all = (when) => once.flatMap((e) => EFFECTS[kindOf(e)][when]?.(e, about) ?? []), did = all('did');
  const since = [...all('since'), ...always.map((u) => ALWAYS[kindOf(u, ALWAYS)].since(u, about))];
  return [...(did.length ? [`Evolving ${and(did)}.`] : []), ...since.map((x) => `Since ${did.length ? 'then' : 'evolving,'} ${x}.`)];
}
