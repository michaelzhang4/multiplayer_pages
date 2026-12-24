// What moves and evolutions can do. The roster only names these effects with their numbers, for example [{ hit: 8 }, { shield: 5 }],
// and the rules, the words on the cards and the full text all come from here, so a card can never promise something else than it does.
//
// words(e, about)   the text on the card, as short as possible. `about`: { quick: name of the quick move, extra: damage added to every
//            hit, twice: every hit counts double }
// full(e, a) everything it does, in sentences, in the order it happens. See `sentencesFor` for `a`
// run(c, e)  c is the turn in progress, see `turn()` in logic.js: c.me and c.foe are the players, c.mon the acting monster
// idle(c)    optional: true while it would do nothing at all. A move that is idle in every part cannot be used.
import { CELLS, GEMS, GEM_NAMES, H, ICE, RAINBOW, W, gemAt, isFrozen } from './board.js';

const times = (n) => (n === 2 ? 'twice' : `${n} times`);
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

/** Which gems a move takes off the board. They count for whoever takes them. `r(n)` is a random whole number below n. */
const PATTERNS = {
  column: { words: () => 'collects a column', full: () => `Takes a random column off the board: ${H} gems.`, cells: ({ r }) => { const x = r(W); return Array.from({ length: H }, (_, y) => y * W + x); } },
  bottom: { words: () => 'collects the bottom row', full: () => `Takes the bottom row off the board: ${W} gems.`, cells: () => Array.from({ length: W }, (_, x) => (H - 1) * W + x) },
  rows: {
    words: ({ n }) => (n === 1 ? 'collects a row' : `collects ${n} rows`),
    full: ({ n }) => (n === 1 ? `Takes a random row off the board: ${W} gems.` : `Takes ${n} rows next to each other off the board: ${n * W} gems.`),
    cells: ({ r }, { n }) => { const y = r(H + 1 - n); return Array.from({ length: n * W }, (_, i) => y * W + i); },
  },
  random: { words: ({ n }) => `collects ${n} gems`, full: ({ n }) => `Takes ${n} random gems off the board.`, cells: ({ some }, { n }) => some(n, () => true) },
  /** The square with the most gems this player can use, n cells wide and high. */
  area: {
    words: ({ n }) => `collects ${n}×${n} gems`, full: ({ n }, { you }) => `Takes a ${n}×${n} square off the board, the one with the most gems ${you} can use.`,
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
  colour: { words: ({ gem }) => `collects all ${GEM_NAMES[gem]} gems`, full: ({ gem }, a) => `Takes every ${GEM_NAMES[gem]} gem off the board${now(a, ({ board }) => [...board.toUpperCase()].filter((c) => c === gem).length)}.`, cells: ({ cells }, { gem }) => cells.flatMap((_, i) => (gemAt(cells, i) === gem ? [i] : [])) },
};

const healthBefore = (me, turns) => me.past.at(-1 - turns) ?? me.past[0] ?? 0;
const matchesCount = (a) => `If that makes matches, they count for ${a.you} at once.`;
/** Why a hit is stronger than what the roster says. */
function countedIn({ next, rage, twice }) {
  const parts = [next > 0 && `+${next} for the next attack`, rage > 0 && `+${rage} for every attack`, twice && 'the double damage of the red moon'].filter(Boolean);
  return parts.length ? `That includes ${parts.join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : '';
}

export const EFFECTS = {
  // ---- damage. Every hit of a move takes the bonuses along.
  hit: {
    words({ hit, times: n = 1, leech, plus, grow, feast, pierce }, { extra = 0, twice = false }) {
      const f = twice ? 2 : 1;
      return [
        n > 1 ? `${n} hits of ${(hit + extra) * f}` : `${(hit + extra) * f} damage`,
        plus && ` plus ${twice ? 'twice ' : ''}your shield`, pierce && ' through shields',
        grow && `, +${grow * f} each use`, feast && `, +${feast * f} per enemy charge eaten`,
        leech && `, ${n > 1 ? 'each heals' : 'heals'} ${leech}`,
      ].filter(Boolean).join('');
    },
    full({ hit, times: n = 1, leech, plus, grow, feast, pierce }, a) {
      const f = a.twice ? 2 : 1, each = (hit + a.extra) * f, to = a.mine ? '' : ' to you';
      return [
        n > 1 ? `Hits ${times(n)} for ${each} damage each${to}.` : `Deals ${each} damage${to}${plus ? `, plus ${f} for each point of ${a.your} shield${now(a, ({ owner }) => each + owner.shield * f)}` : ''}${feast ? `, plus ${feast * f} for every charge ${a.foes} monsters hold${now(a, ({ enemy }) => each + feast * f * chargeOf(enemy))}` : ''}.`,
        countedIn(a),
        feast && 'Then all of that charge is gone.',
        plus && `${a.Your} shield stays.`,
        pierce && 'It goes straight through a shield.',
        leech && `${n > 1 ? 'Every hit heals' : 'Heals'} ${a.you} by ${leech}.`,
        grow && `Every use makes it ${grow * f} stronger until the battle ends.`,
      ];
    },
    run(c, { hit, times: n = 1, leech = 0, plus, feast, pierce = false }) {
      let power = hit + (plus ? c.me.shield : 0);
      if (feast) { power += feast * c.foe.team.reduce((sum, mon) => sum + total(mon.charge), 0); c.drain('all'); }
      for (let i = 0; i < n && !c.over; i++) { c.strike(power, { pierce }); if (leech) c.mend(leech); }
    },
  },
  self: { words: ({ self }) => `${self} to yourself`, full: ({ self }, a) => [`${a.You} ${a.take} ${self} damage as well.`], run: (c, { self }) => c.hurt(c.me, self) },
  burn: {
    words: ({ burn, turns }) => `burns ${burn} for ${count(turns, 'turn')}`,
    full: ({ burn, turns }, a) => [`Sets ${a.foe} on fire: ${burn} damage at the start of ${coming(Math.min(9, turns + (a.enemy?.burning ?? 0)), a.their)}.`],
    run(c, { burn, turns }) { c.foe.burn = burn; c.status(c.foe, 'burning', Math.min(9, c.foe.burning + turns)); },
  },

  // ---- health
  heal: { words: ({ heal }) => `heals ${heal}`, full: ({ heal }, a) => [`Heals ${a.you} by ${heal}, up to ${a.own} maximum.`], run: (c, { heal }) => c.mend(heal) },
  max: { words: ({ max }) => `+${max} max health`, full: ({ max }, a) => [`Adds ${max} to ${a.your} health and to its maximum.`], run: (c, { max }) => c.grow(max) },
  shield: { words: ({ shield }) => `${shield} shield`, full: ({ shield }, a) => [`Gives ${a.you} ${shield} shield, which takes damage before ${a.own} health does.`], run: (c, { shield }) => c.guard(shield) },
  /** What the enemy's last turn took comes back to me, and goes back to them. */
  payback: {
    words: ({ payback }) => `heals and returns up to ${payback} damage`,
    full({ payback }, a) {
      const n = a.owner ? Math.min(payback, a.owner.hurt) : 0;
      return [
        `Heals the damage ${a.you} took since ${a.foes} last turn began, up to ${payback}.`,
        `Deals the same damage to ${a.foe}.`,
        a.owner && (n ? `Right now it heals ${Math.min(n, a.owner.max - a.owner.hp)} and deals ${(n + a.extra) * (a.twice ? 2 : 1)}.` : 'Right now there is none, so it cannot be used.'),
        n > 0 && countedIn(a),
      ];
    },
    run(c, { payback }) { const n = Math.min(payback, c.me.hurt); c.me.hurt -= n; c.mend(n); if (n) c.strike(n); }, // what is paid back is gone
    idle: ({ me }) => !me.hurt,
  },
  /** `past` ends with the start of this turn. */
  rewind: {
    words: ({ rewind }) => `back to your health ${count(rewind, 'turn')} ago`,
    full: ({ rewind }, a) => [`Brings ${a.your} health back to what it was ${count(rewind, 'turn')} ago, if that was more${a.owner ? `: ${healthBefore(a.owner, rewind)}` : ''}.`],
    run: (c, { rewind }) => c.mend(healthBefore(c.me, rewind) - c.me.hp),
  },

  // ---- the board
  clear: { words: (e) => PATTERNS[e.clear].words(e), full: (e, a) => [PATTERNS[e.clear].full(e, a), `They charge ${a.your} monsters and bring berries, as if ${a.you} had matched them.`], run: (c, e) => c.remove(PATTERNS[e.clear].cells(c, e), e.clear) },
  paint: {
    words: ({ paint, n }) => (paint === '*' ? `${n} gems match anything` : `${n} gems turn into ${GEM_NAMES[paint]}`),
    full: ({ paint, n }, a) => [`Turns ${n} random gems into ${paint === '*' ? 'rainbow gems, which match with any colour' : `${GEM_NAMES[paint]} gems`}.`, matchesCount(a)],
    run(c, { paint, n }) {
      const to = paint === '*' ? RAINBOW : GEMS.indexOf(paint), at = c.some(n, (i) => ![paint, '*'].includes(gemAt(c.cells, i)));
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
  shuffle: { words: () => 'shuffles', full: (_, a) => ['Shuffles all gems on the board.', matchesCount(a)], run(c) { c.cells = c.some(CELLS, () => true).map((i) => c.cells[i]); c.board('shuffle'); c.settle(); } },
  double: { words: () => 'double gems this turn', full: () => ['Until this turn ends every gem counts twice, for charge and for berries.'], run: (c) => c.status(c.me, 'double', 1) },

  // ---- the enemy's plans
  steal: {
    words: ({ steal }) => (steal === 'all' ? 'steals all enemy berries' : `steals ${steal === 1 ? 'a berry' : `${steal} berries`}`),
    full: ({ steal }, a) => [steal === 'all' ? `Steals all of ${a.foes} berries${now(a, ({ enemy }) => enemy.berries)}.` : `Steals ${steal} of ${a.foes} berries, if there ${steal === 1 ? 'is one' : 'are any'}.`],
    run: (c, { steal }) => c.steal(steal === 'all' ? c.foe.berries : steal),
  },
  drain: {
    words: ({ drain }) => (drain === 'all' ? 'empties all enemy charge' : `enemy loses ${drain} charge`),
    full: ({ drain }, a) => [drain === 'all' ? `${a.Foes} monsters lose all their charge${now(a, ({ enemy }) => chargeOf(enemy))}.` : `${a.Foes} monsters lose ${drain} charge, always where there is most of it.`],
    run: (c, { drain }) => c.drain(drain),
  },
  slow: { words: ({ slow }) => `enemy gets ${count(slow, 'swap')} less`, full: ({ slow }, a) => [`${a.Foe} ${a.mine ? 'has' : 'have'} ${fewer(slow + (a.enemy?.slow ?? 0), a.their)}.`], run: (c, { slow }) => c.status(c.foe, 'slow', c.foe.slow + slow) },
  hold: {
    words: ({ hold }) => (hold === 1 ? 'no enemy moves next turn' : `no enemy moves for ${hold} turns`),
    full: ({ hold }, a) => [`For ${hold === 1 ? 'a turn' : `${hold} turns`} ${a.foes} monsters cannot use any moves.`, 'Swapping and evolving still work.'],
    run: (c, { hold }) => c.status(c.foe, 'held', Math.min(3, c.foe.held + hold)),
  },

  // ---- my own turns
  swaps: { words: ({ swaps }) => `+${count(swaps, 'swap')} now`, full: ({ swaps }, a) => [`${a.You} ${a.have} ${count(swaps, 'more swap')} this turn.`], run: (c, { swaps }) => c.swaps(swaps) },
  haste: { words: ({ haste }) => `+1 swap for ${count(haste, 'turn')}`, full: ({ haste }, a) => [`${a.You} ${a.have} 1 more swap in ${coming(Math.min(6, haste + (a.owner?.haste ?? 0)), a.own)}.`], run: (c, { haste }) => c.status(c.me, 'haste', Math.min(6, c.me.haste + haste)) },
  again: { words: () => 'another turn', full: (_, a) => [`After this turn ${a.you} ${a.have} another one.`], run: (c) => c.status(c.me, 'again', c.me.again + 1) },
  next: { words: ({ next }) => `next attack +${next} per hit`, full: ({ next }, a) => [`Every hit of ${a.your} next attack deals ${next} more damage, whichever monster makes it.`, a.waiting > 0 && `Together with what is waiting already: ${a.waiting + next}.`], run: (c, { next }) => c.status(c.me, 'next', c.me.next + next) },
  rage: { words: ({ rage }) => `+${rage} per hit`, full: ({ rage }, a) => [`From now on every hit of ${a.your} monsters deals ${rage} more damage.`], run: (c, { rage }) => c.status(c.me, 'rage', c.me.rage + rage) },
  fill: { words: () => 'fully charged', full: () => ['Tops up this monster\'s charge until it can pay for either of its moves.'], run: (c) => c.fill() },
  /** Lasting: from now on the quick move strikes this often. See `effectsOf` in roster.js. */
  repeat: { words: ({ repeat }, { quick }) => `${quick} hits ${times(repeat)}`, full: ({ repeat }, { quick }) => [`From now on ${quick} hits ${times(repeat)} at once.`], run() {} },
  echo: {
    words: () => 'repeats the last attack',
    full: (_, a) => ['Repeats the last attack that anybody used, as if it were its own.', ...(a.last ? [`Right now that is ${a.last.name}.`, ...sentencesFor(a.last.effects, a)] : [a.owner && 'Nobody has used one yet, so it cannot be used.'])],
    run: (c) => c.echo(), idle: ({ s }) => !s.lastMove,
  },
};

/** The effect an entry of the roster names: the first key that is one. */
export const kindOf = (e) => Object.keys(e).find((k) => Object.hasOwn(EFFECTS, k));

/** The words for a list of effects, first letter large. */
export function wordsFor(effects, about = {}) {
  const text = effects.map((e) => EFFECTS[kindOf(e)].words(e, about)).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Both players, as the reader calls them: on the card of an enemy monster `you` is my partner and `foe` is me. `own` and `their` stand for `your` and `foes`. */
export const people = (mine, name) => (mine
  ? { mine, you: 'you', You: 'You', your: 'your', Your: 'Your', own: 'your', have: 'have', take: 'take', foe: 'the enemy', Foe: 'The enemy', foes: 'the enemy\'s', Foes: 'The enemy\'s', their: 'their' }
  : { mine, you: name, You: name, your: `${name}'s`, Your: `${name}'s`, own: 'their', have: 'has', take: 'takes', foe: 'you', Foe: 'You', foes: 'your', Foes: 'Your', their: 'your' });

/**
 * Everything a list of effects does, one sentence each, with the numbers of this moment. `a`:
 *   mine, name          is it one of the reader's own monsters? If not, whose is it?
 *   owner, enemy, board   whose monster it is, the other player and the gems, as in the state. Missing while choosing
 *   extra, next, rage, twice   damage added to every hit, the two parts of it, and whether the red moon doubles it all
 *   quick, last         name of the quick move; the last attack that was used, as { name, effects }
 */
export function sentencesFor(effects, a = {}) {
  const about = { extra: 0, next: 0, rage: 0, twice: false, ...a, ...people(a.mine ?? true, a.name) };
  about.waiting ??= about.next; // of the bonus for the next attack, what these effects have not used up themselves
  return effects.flatMap((e) => {
    const said = EFFECTS[kindOf(e)].full(e, about).filter(Boolean);
    if (e.hit || e.payback) about.waiting = 0;
    return said;
  });
}
