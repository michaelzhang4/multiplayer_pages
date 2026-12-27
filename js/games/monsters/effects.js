// What moves, evolutions and arenas can do. The roster only names these effects with their numbers, for example [{ hit: 8 }, { shield: 5 }],
// and the rules, the words on the cards and the full text all come from here, so a card can never promise something else than it does.
//
// words(e, about)   the text on the card, as short as possible. `about`: { quick: name of the quick move, extra: damage added to every
//            hit, first: damage added to the first one, twice: every hit counts double }
// each(e)    optional: the same for a last form, which brings it every turn, if that can be said shorter
// full(e, a) everything it does, in sentences, in the order it happens. See `sentencesFor` for `a`
// did(e, a)  what it did, once it has happened: goes on after 'Evolving ...'. An effect that lasts has `since` instead: what
//            has been so from then on. Everything an evolution does needs one of the two. See `pastFor`
// run(c, e)  c is the turn in progress, see `turn()` in logic.js: c.me and c.foe are the players, c.mon the acting monster
// idle(c, e) optional: true while it would do nothing at all. A move that is idle in every part cannot be used.
import { GEMS, GEM_NAMES, H, ICE, RAINBOW, W, gemAt, isFrozen } from './board.js';

export const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
/** '1 turn', '2 swaps' */
export const count = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;
/** 'your next turn', 'each of your next 3 turns' */
export const coming = (n, own) => (n === 1 ? `${own} next turn` : `each of ${own} next ${n} turns`);
/** '1 swap less in your next turn'. It adds up, but one is always left. */
export const fewer = (n, own) => `${count(n, 'swap')} less in ${own} next turn${n > 1 ? ', but at least one' : ''}`;
const total = (charge) => Object.values(charge).reduce((a, b) => a + b, 0);
const chargeOf = (player) => player.team.reduce((sum, mon) => sum + total(mon.charge), 0);
/** ': 18 now', as soon as there is a battle to count in. */
const now = (a, value) => (a.owner ? `: ${value(a)} now` : '');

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
  bottom: { words: () => 'collects the bottom row', taken: () => 'the bottom row', full: () => `Takes the bottom row off the board: ${W} gems.`, cells: () => Array.from({ length: W }, (_, x) => (H - 1) * W + x) },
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
  random: { words: ({ n }) => `collects ${n} gems`, taken: ({ n }) => `${n} random gems`, full: ({ n }) => `Takes ${n} random gems off the board.`, cells: ({ some }, { n }) => some(n, () => true) },
  /** The square with the most gems this player can use, n cells wide and high. */
  area: {
    words: ({ n }) => `collects ${n}×${n} gems`, taken: ({ n }) => `a ${n}×${n} square`, full: ({ n }, { you }) => `Takes a ${n}×${n} square off the board, the one with the most gems ${you} can use.`,
    cells: ({ cells, me, r }, { n }) => {
      const wanted = new Set([...me.team.flatMap((mon) => Object.keys(mon.charge)), 'B', '*']);
      let best = [], most = -1;
      for (let y = 0; y <= H - n; y++) for (let x = 0; x <= W - n; x++) {
        const square = Array.from({ length: n * n }, (_, i) => (y + Math.floor(i / n)) * W + x + (i % n));
        const good = square.filter((i) => wanted.has(gemAt(cells, i))).length;
        if (good > most) { most = good; best = []; }
        if (good === most) best.push(square);
      }
      return best[r(best.length)];
    },
  },
  colour: { words: ({ gem }) => `collects all ${GEM_NAMES[gem]} gems`, taken: ({ gem }) => `every ${GEM_NAMES[gem]} gem`, full: ({ gem }, a) => `Takes every ${GEM_NAMES[gem]} gem off the board${now(a, ({ board }) => [...board.toUpperCase()].filter((c) => c === gem).length)}.`, cells: ({ cells }, { gem }) => cells.flatMap((_, i) => (gemAt(cells, i) === gem ? [i] : [])) },
};

const healthBefore = (me, turns) => me.past.at(-1 - turns) ?? me.past[0] ?? 0;
const turned = ({ paint, n }) => {
  const [a, s] = n === 1 ? ['a ', ''] : ['', 's'];
  if (paint === 'same') return `${count(n, 'random gem')} into the kind you matched`;
  return `${count(n, 'random gem')} into ${a}${paint === '*' ? `rainbow gem${s}, which match${s ? '' : 'es'} with any colour` : `${GEM_NAMES[paint]} gem${s}`}`;
};
const large = (text) => text.charAt(0).toUpperCase() + text.slice(1);
/** What a fire comes to on top of the one that is burning already: its turns are added, and the stronger one counts. */
const fire = ({ burn, turns }, on) => ({ burn: on?.burning ? Math.max(on.burn, burn) : burn, turns: Math.min(9, turns + (on?.burning ?? 0)) });
const oneMore = ({ s, me }) => s.overtime > 0 || me.again > 0; // an extra turn, or one that is coming already
const matchesCount = (a) => `If that makes matches, they count for ${a.you} at once.`, theyCount = (a) => `They charge ${a.your} monsters and bring berries, and so do the matches that follow.`;
/** Those two, among all sentences. */
export const EXPLAINS = /^(If that makes matches|They charge)/;
/** Why a hit is stronger than what the roster says. */
function countedIn({ next, rage, first, twice }) {
  const parts = [first > 0 && `+${first} for the first attack of a turn`, next > 0 && `+${next} for the next attack`, rage > 0 && `+${rage} for every attack`].filter(Boolean);
  return [parts.length > 0 && `That includes ${parts.join(', ').replace(/, ([^,]*)$/, ' and $1')}.`, twice && `The red moon has doubled ${parts.length ? 'all of it' : 'it'}.`];
}

export const EFFECTS = {
  // ---- damage. Every hit of a move takes the bonuses along.
  hit: {
    words({ hit, times: n = 1, leech, plus, grow, feast, pierce }, { extra = 0, first = 0, twice = false }) {
      const f = twice ? 2 : 1;
      return [
        n > 1 ? `${n} hits of\u00a0${(hit + extra) * f}` : `${(hit + extra + first) * f} damage`,
        plus && ` plus ${twice ? 'twice ' : ''}your shield`, pierce && ' through shields', n > 1 && first > 0 && `, first +${first * f}`,
        grow && `, +${grow * f} each use`, feast && `, +${feast * f} per enemy charge eaten`,
        leech && `, ${n > 1 ? 'each heals' : 'heals'} ${leech}`,
      ].filter(Boolean).join('');
    },
    full({ hit, times: n = 1, leech, plus, grow, feast, pierce }, a) {
      const f = a.twice ? 2 : 1, first = a.first * f, each = (hit + a.extra) * f + (n > 1 ? 0 : first), to = a.mine ? '' : ' to you';
      return [
        n > 1 ? `Hits ${times(n)} for ${each} damage each${to}${first ? `, the first time for ${each + first}` : ''}.` : `Deals ${each} damage${to}${plus ? `, plus ${f} for each point of ${a.your} shield${now(a, ({ owner }) => each + owner.shield * f)}` : ''}${feast ? `, plus ${feast * f} for every charge ${a.foes} monsters hold${now(a, ({ enemy }) => each + feast * f * chargeOf(enemy))}` : ''}.`,
        ...countedIn(a),
        feast && 'Then all of that charge is gone.',
        plus && `${a.Your} shield stays.`,
        pierce && 'It goes straight through a shield.',
        leech && `${n > 1 ? 'Every hit heals' : 'Heals'} ${a.you} by ${leech}.`,
        grow && `Every use makes it ${grow * f} stronger until the battle ends.`,
      ];
    },
    did: ({ hit, times: n = 1 }, a) => `dealt at least ${hit * n} damage to ${a.foe}`, // a bonus may have been in it
    run(c, { hit, times: n = 1, leech = 0, plus, feast, pierce = false }) {
      let power = hit + (plus ? c.me.shield : 0);
      if (feast) { power += feast * c.foe.team.reduce((sum, mon) => sum + total(mon.charge), 0); c.drain('all'); }
      for (let i = 0; i < n && !c.over; i++) { c.strike(power, { pierce }); if (leech) c.mend(leech); }
    },
  },
  /** From the arena. It is no attack: no bonus is in it, and none is used up. */
  blast: { words: ({ blast }) => `${blast} damage`, full: ({ blast }, a) => [`Deals ${blast} damage to ${a.foe}.`], run: (c, { blast }) => c.blast(blast) },
  self: { words: ({ self }) => `${self} to yourself`, full: ({ self }, a) => [`${a.You} ${a.take} ${self} damage as well.`], run: (c, { self }) => c.hurt(c.me, self) },
  burn: {
    words: ({ burn, turns }) => `burns ${burn} for ${count(turns, 'turn')}`, each: ({ burn, turns }) => `burns ${burn}${turns > 1 ? ` for ${turns} turns` : ''}`,
    full(e, a) { const { burn, turns } = fire(e, a.enemy); return [`Sets ${a.foe} on fire: ${burn} damage at the start of ${coming(turns, a.their)}.`]; },
    run(c, e) { const { burn, turns } = fire(e, c.foe); c.foe.burn = burn; c.status(c.foe, 'burning', turns); },
    idle: ({ foe }, { burn }) => foe.burning > 8 && foe.burn >= burn,
  },

  // ---- health
  heal: {
    words: ({ heal }) => `heals ${heal}`, full: ({ heal }, a) => [`Heals ${a.you} by ${heal}, up to ${a.own} maximum.`], did: ({ heal }, a) => `healed ${a.you} by ${heal}, up to ${a.own} maximum`,
    run: (c, { heal }) => c.mend(heal), idle: ({ me }) => me.hp >= me.max,
  },
  max: { words: ({ max }) => `+${max} max health`, full: ({ max }, a) => [`Adds ${max} to ${a.your} health and to its maximum.`], did: ({ max }, a) => `added ${max} to ${a.your} health and to its maximum`, run: (c, { max }) => c.grow(max) },
  shield: { words: ({ shield }) => `${shield} shield`, full: ({ shield }, a) => [`Gives ${a.you} ${shield} shield, which takes damage before ${a.own} health does.`], did: ({ shield }, a) => `gave ${a.you} ${shield} shield`, run: (c, { shield }) => c.guard(shield) },
  /** What the enemy's last turn took comes back to me, and goes back to them. */
  payback: {
    words: ({ payback }) => `heals and returns up to ${payback} damage`, each: ({ payback }) => `heals and returns ${payback}`,
    full({ payback }, a) {
      const n = a.owner ? Math.min(payback, a.owner.hurt) : 0;
      return [
        `Heals the damage ${a.you} took since ${a.foes} last turn began, up to ${payback}.`,
        `Deals the same damage to ${a.foe}.`,
        a.owner && (n ? `Right now it heals ${Math.min(n, a.owner.max - a.owner.hp)} and deals ${(n + a.extra + a.first) * (a.twice ? 2 : 1)}.` : 'Right now there is none, so it cannot be used.'),
        ...(n > 0 ? countedIn(a) : []),
      ];
    },
    run(c, { payback }) { const n = Math.min(payback, c.me.hurt); c.me.hurt -= n; c.mend(n); if (n) c.strike(n); }, // what is paid back is gone
    idle: ({ me }) => !me.hurt,
  },
  /** `past` ends with the start of this turn. */
  rewind: {
    words: ({ rewind }) => `back to your health ${count(rewind, 'turn')} ago`,
    full: ({ rewind }, a) => [`Brings ${a.your} health back to what it was ${count(rewind, 'turn')} ago, if that was more${a.owner ? `: ${healthBefore(a.owner, rewind)}` : ''}.`],
    did: ({ rewind }, a) => `brought ${a.your} health back to what it was ${count(rewind, 'turn')} earlier, if that was more`,
    run: (c, { rewind }) => c.mend(healthBefore(c.me, rewind) - c.me.hp),
  },

  // ---- the board
  clear: {
    words: (e, a) => PATTERNS[e.clear].words(e, a), full: (e, a) => [PATTERNS[e.clear].full(e, a), theyCount(a)],
    did: (e) => `collected ${PATTERNS[e.clear].taken(e)}`, run: (c, e) => c.remove(PATTERNS[e.clear].cells(c, e), e.clear),
  },
  paint: {
    words: ({ paint, n }) => `${count(n, 'gem')} ${paint === 'same' ? `turn${n === 1 ? 's' : ''} into that gem` : paint === '*' ? `match${n === 1 ? 'es' : ''} anything` : `turn${n === 1 ? 's' : ''} into ${GEM_NAMES[paint]}`}`,
    each: (e) => (e.paint !== '*' ? EFFECTS.paint.words(e) : e.n === 1 ? 'a rainbow gem' : `${e.n} rainbow gems`),
    full: (e, a) => [`Turns ${turned(e)}.`, matchesCount(a)], did: (e) => `turned ${turned(e)}`,
    run(c, { paint: what, n }) {
      const paint = what === 'same' ? c.tone : what, to = paint === '*' ? RAINBOW : GEMS.indexOf(paint), at = c.some(n, (i) => ![paint, '*'].includes(gemAt(c.cells, i)));
      for (const i of at) c.cells[i] = to;
      c.board('paint', { cells: at, gem: paint });
      c.settle();
    },
  },
  freeze: {
    words: ({ freeze }) => `freezes ${freeze} gems`,
    full: ({ freeze }, a) => [`Freezes ${freeze} random gems until ${a.foes} next turn is over.`, 'Nobody can swap a frozen gem, but it still falls and matches.'],
    run(c, { freeze }) {
      const at = c.some(freeze, (i) => !isFrozen(c.cells[i]) && c.cells[i] !== RAINBOW);
      for (const i of at) c.cells[i] += ICE;
      c.s.iceFor = c.s.players.indexOf(c.foe);
      c.board('ice', { cells: at });
    },
  },
  double: {
    words: () => 'double matches this turn', full: () => ['Until this turn ends every matched gem counts twice, for charge and for berries.'],
    did: () => 'made every matched gem of that turn count twice', run: (c) => c.status(c.me, 'double', 1),
  },

  // ---- the enemy's plans
  steal: {
    words: ({ steal }) => (steal === 'all' ? 'steals all enemy berries' : `steals ${steal === 1 ? 'a berry' : `${steal} berries`}`),
    full: ({ steal }, a) => [steal === 'all' ? `Steals all of ${a.foes} berries${now(a, ({ enemy }) => enemy.berries)}.` : `Steals ${steal} of ${a.foes} berries, if there ${steal === 1 ? 'is one' : 'are any'}.`],
    did: ({ steal }, a) => `stole ${steal === 'all' ? 'all' : `up to ${steal}`} of ${a.foes} berries`,
    run: (c, { steal }) => c.steal(steal === 'all' ? c.foe.berries : steal),
  },
  drain: {
    words: ({ drain }) => (drain === 'all' ? 'empties all enemy charge' : `enemy loses ${drain} charge`),
    full: ({ drain }, a) => [drain === 'all' ? `${a.Foes} monsters lose all their charge${now(a, ({ enemy }) => chargeOf(enemy))}.` : `${a.Foes} monsters lose ${drain} charge, always where there is most of it.`],
    did: ({ drain }, a) => `took ${drain === 'all' ? 'all' : `up to ${drain}`} charge from ${a.foes} monsters`,
    run: (c, { drain }) => c.drain(drain),
  },
  slow: {
    words: ({ slow }) => `enemy gets ${count(slow, 'swap')} less`, full: ({ slow }, a) => [`${a.Foe} ${a.mine ? 'has' : 'have'} ${fewer(slow + (a.enemy?.slow ?? 0), a.their)}.`],
    run: (c, { slow }) => c.status(c.foe, 'slow', c.foe.slow + slow), idle: ({ foe }) => foe.slow > 0, // the last swap stays
  },
  hold: {
    words: ({ hold }) => (hold === 1 ? 'no enemy moves next turn' : `no enemy moves for ${hold} turns`),
    full: ({ hold }, a) => [`For ${hold === 1 ? 'a turn' : `${hold} turns`} ${a.foes} monsters cannot use any moves.`, 'Swapping and evolving still work.'],
    did: ({ hold }, a) => `froze the moves of ${a.foes} monsters for ${count(hold, 'turn')}`,
    run: (c, { hold }) => c.status(c.foe, 'held', Math.min(3, c.foe.held + hold)),
  },

  // ---- my own turns
  swaps: { words: ({ swaps }) => `+${count(swaps, 'swap')} now`, each: ({ swaps }) => `+${count(swaps, 'swap')}`, full: ({ swaps }, a) => [`${a.You} ${a.have} ${count(swaps, 'more swap')} this turn.`], did: ({ swaps }, a) => `gave ${a.you} ${count(swaps, 'more swap')} that turn`, run: (c, { swaps }) => c.swaps(swaps) },
  /** Never two of them, and none out of an extra turn: with that some turns did not end any more. */
  again: {
    words: () => 'another turn',
    full: (_, a) => [`After this turn ${a.you} ${a.have} another one.`, (a.overtime || a.owner?.again > 0) && `${a.overtime ? 'This is an extra turn' : `${a.You} ${a.have} one`} already, so ${a.growing ? 'that brings none' : 'it cannot be used'}.`],
    did: (_, a) => `gave ${a.you} another turn, unless that was an extra one itself`,
    run: (c) => { if (!oneMore(c)) c.status(c.me, 'again', 1); }, idle: oneMore,
  },
  next: { words: ({ next }) => `next attack +${next} per hit`, full: ({ next }, a) => [`Every hit of ${a.your} next attack deals ${next} more damage, whichever monster makes it.`, a.waiting > 0 && `Together with what is waiting already: ${a.waiting + next}.`], run: (c, { next }) => c.status(c.me, 'next', c.me.next + next) },
  rage: { words: ({ rage }) => `+${rage} per hit`, each: ({ rage }) => `+${rage} more per hit`, full: ({ rage }, a) => [`From now on every hit of ${a.your} monsters deals ${rage} more damage.`], since: ({ rage }, a) => `every hit of ${a.your} monsters deals ${rage} more damage`, run: (c, { rage }) => c.status(c.me, 'rage', c.me.rage + rage) },
  fill: { words: () => 'fully charged', full: () => ['Tops up this monster\'s charge until it can pay for either of its moves.'], did: () => 'topped up its charge until it could pay for either of its moves', run: (c) => c.fill() },
  charge: { words: ({ charge }) => `${charge} charge each`, full: ({ charge }, a) => [`Each of ${a.your} monsters gets ${charge} charge, always where it lacks the most.`], run: (c, { charge }) => c.charge(charge) },
  /** Lasting: from now on the quick move strikes this often. See `effectsOf` in roster.js. */
  repeat: { words: ({ repeat }, { quick }) => `${quick} hits ${times(repeat)}`, full: ({ repeat }, { quick }) => [`From now on ${quick} hits ${times(repeat)} at once.`], since: ({ repeat }, { quick }) => `${quick} hits ${times(repeat)} at once`, run() {} },
  echo: {
    words: () => 'repeats the last attack',
    full: (_, a) => ['Repeats the last attack that anybody used, as if it were its own.', ...(a.last ? [`Right now that is ${a.last.name}.`, ...sentencesFor(a.last.effects, a)] : [a.owner && 'Nobody has used one yet, so it cannot be used.'])],
    run: (c) => c.echo(), idle: ({ s }) => !s.lastMove,
  },
};

/** The effect an entry of the roster names: the first key that is one. */
export const kindOf = (e) => Object.keys(e).find((k) => Object.hasOwn(EFFECTS, k));

/** The words for a list of effects, as they follow a colon. */
export const phraseFor = (effects, about = {}) => effects.map((e) => EFFECTS[kindOf(e)].words(e, about)).join(', ');
/** The same on their own, first letter large. */
export const wordsFor = (effects, about) => large(phraseFor(effects, about));
/** What a last form brings: 'Every turn: heals 5'. */
export const everyTurn = (effects) => `Every turn: ${effects.map((e) => { const { each, words } = EFFECTS[kindOf(e)]; return (each ?? words)(e, {}); }).join(', ')}`;

/** Both players, as the reader calls them: on the card of an enemy monster `you` is my partner and `foe` is me. `own` and `their` stand for `your` and `foes`. */
export const people = (mine, name) => (mine
  ? { mine, you: 'you', You: 'You', your: 'your', Your: 'Your', own: 'your', have: 'have', take: 'take', foe: 'the enemy', Foe: 'The enemy', foes: 'the enemy\'s', Foes: 'The enemy\'s', their: 'their' }
  : { mine, you: name, You: name, your: `${name}'s`, Your: `${name}'s`, own: 'their', have: 'has', take: 'takes', foe: 'you', Foe: 'You', foes: 'your', Foes: 'Your', their: 'your' });

/**
 * Everything a list of effects does, one sentence each, with the numbers of this moment. `a`:
 *   mine, name          is it one of the reader's own monsters? If not, whose is it?
 *   owner, enemy, board   whose monster it is, the other player and the gems, as in the state. Missing while choosing
 *   extra, next, rage, first, twice   damage added to every hit, the two parts of it, damage added to the first hit, and whether the red
 *                       moon doubles it all
 *   overtime, growing   whether this is an extra turn; whether it is about evolving, which is possible even if it brings nothing
 *   placed              whether a match says where on the board it happens
 *   quick, last         name of the quick move; the last attack that was used, as { name, effects }
 */
export function sentencesFor(effects, a = {}) {
  const about = { extra: 0, next: 0, rage: 0, first: 0, twice: false, ...a, ...people(a.mine ?? true, a.name) };
  about.waiting ??= about.next; // of the bonus for the next attack, what these effects have not used up themselves
  return effects.flatMap((e) => {
    const said = EFFECTS[kindOf(e)].full(e, about).filter(Boolean);
    if (e.hit || e.payback) about.waiting = 0;
    return said;
  });
}

/** What evolving did, once it has happened: first what is over, then what lasts. No number of the moment is in it. `a`: mine, name and quick, as above. */
export function pastFor(effects, a = {}) {
  const about = { ...a, ...people(a.mine ?? true, a.name) }, all = (when) => effects.flatMap((e) => EFFECTS[kindOf(e)][when]?.(e, about) ?? []), did = all('did');
  return [...(did.length ? [`Evolving ${did.join(' and ')}.`] : []), ...all('since').map((x) => `Since ${did.length ? 'then' : 'evolving,'} ${x}.`)];
}
