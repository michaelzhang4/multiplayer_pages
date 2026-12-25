// Every text about a half, an animal, an opponent or a step of a fight. The numbers come from the same tables the rules use, so a card
// cannot promise something else than what happens. No DOM: also used by the tests.
import { ROUNDS, TEAM, strength } from './fight.js';
import { BIG, HEADS, HEAD_UP, MOST, NAP, RISE, TAILS } from './halves.js';

export const NAMES = {
  hedgehog: 'Hedgehog', vulture: 'Vulture', rooster: 'Rooster', owl: 'Owl', possum: 'Possum', cat: 'Cat', shark: 'Shark', tortoise: 'Tortoise',
  wolf: 'Wolf', woodpecker: 'Woodpecker', oyster: 'Oyster', sloth: 'Sloth',
  hen: 'Hen', porcupine: 'Porcupine', monkey: 'Monkey', elephant: 'Elephant', lion: 'Lion', skunk: 'Skunk', pangolin: 'Pangolin',
  crocodile: 'Crocodile', gecko: 'Gecko', scorpion: 'Scorpion', lyrebird: 'Lyrebird', beaver: 'Beaver',
};

const naps = Array.from({ length: Math.floor(ROUNDS / NAP) }, (_, i) => (i + 1) * NAP);
const rounds = `${naps.slice(0, -1).join(', ')} or ${naps.at(-1)}`; // "2, 4 or 6"

/** What wakes a head, as it stands on an animal: [ours, the opponent's]. The same event, seen from the other side. */
export const WHEN = {
  start: ['When a round starts', 'When a round starts'],
  slow: [`When round ${rounds} starts`, `When round ${rounds} starts`],
  end: ['When a round ends', 'When a round ends'],
  shield: ['When we gain shield', 'When you gain shield'],
  break: ['When our shield breaks', 'When your shield breaks'],
  heal: ['When we heal', 'When you heal'],
  hit: ['When one of us hits', 'When you hit it'],
  third: ['After every third hit', 'After every third hit of yours'],
  big: [`When a hit does ${BIG} or more`, `When you hit it for ${BIG} or more`],
  hurt: ['When we are hit', 'When it hits you'],
  stop: ['When a chain stops', 'When your chain stops'],
  saved: ['When we would be beaten', 'When it would be beaten'],
  pull: ['Woken by the one before', ''],
};

const TIMES = { 2: 'twice', 3: 'three times' };

/** What a tail does now. `n` is its number with the animal's copies, `plus` what comes on top of the first one. */
export function whatOf(tail, { n, times, plus = 0 } = {}) {
  const t = TAILS[tail], base = n ?? t.n, one = base + plus, many = times ?? t.times ?? 1;
  if (t.does === 'echo') return one ? `Repeat the last move, ${one} stronger` : 'Repeat the last move';
  if (t.does === 'heal') return t.each ? `Heal ${one}, ${t.each} more for each before it` : `Heal ${one}`;
  if (t.does === 'shield') return t.slam ? `Gain ${one} shield, then hit with all of it` : t.hush ? `Gain ${one} shield and silence the opponent` : `Gain ${one} shield`;
  if (many > 1) return plus ? `Hit for ${one}, then ${many - 1 === 1 ? 'once' : TIMES[many - 1] ?? `${many - 1} times`} for ${base}` : `Hit ${TIMES[many] ?? `${many} times`} for ${base}`;
  if (t.pierce) return `Hit for ${one}, through shield`;
  if (t.grow) return `Hit for ${one}, ${t.grow} more every time`;
  if (t.rouse) return `Hit for ${one}, the next ones ${t.rouse} stronger`;
  if (t.pull) return `Hit for ${one} and wake the next animal`;
  return `Hit for ${one}`;
}

/** The same while it happens, with the number that it has really become. `did`: what kind of thing it was. */
export function nowOf(unit, n, did) {
  const s = strength(unit), t = TAILS[unit.tail];
  if (t.does === 'echo') return n == null ? 'Nothing to repeat yet' : `Repeat: ${did === 'hit' ? `hit for ${n}` : did === 'shield' ? `gain ${n} shield` : `heal ${n}`}`;
  if (t.each) return `Heal ${n}`;
  if (t.grow) return `Hit for ${n}`;
  return whatOf(unit.tail, { n: s.n, times: s.times, plus: n - s.n });
}

// ---------------------------------------------------------------- full text of a half

const HEAD_TEXT = {
  start: 'Wakes up when a round starts.',
  slow: `Wakes up when a round starts, but only in round ${rounds}.`,
  end: 'Wakes up when a round ends.',
  shield: 'Wakes up when we gain shield.',
  break: 'Wakes up when a hit uses up the last of our shield.',
  heal: 'Wakes up when we heal, even if our health is full.',
  hit: 'Wakes up when one of us hits the opponent.',
  third: 'Wakes up after every third hit of ours, counted through the whole fight.',
  big: `Wakes up when a single hit of ours does ${BIG} or more.`,
  hurt: 'Wakes up when we are hit, even if our shield stops it.',
  stop: 'Wakes up when a chain stops because nobody else does.',
  saved: `Once per fight: when we would be beaten, we get up again with ${RISE} health and it wakes up.`,
};

const TAIL_TEXT = {
  crocodile: (n) => `Hits for ${n}, straight through any shield.`,
  scorpion: (n) => `Hits for ${n}.`,
  porcupine: (n, t) => `Hits ${TIMES[t.times]} for ${n}. Whatever makes it stronger goes on the first hit.`,
  elephant: (n, t) => `Hits for ${n}, and for ${t.grow} more each time it has acted in this fight.`,
  lion: (n, t) => `Hits for ${n}. Everyone who acts after it in this chain is ${t.rouse} stronger.`,
  monkey: (n) => `Hits for ${n} and wakes the animal with the next number, whatever that one waits for.`,
  skunk: (n) => `Gains ${n} shield. The opponent's abilities do nothing for the rest of the round.`,
  pangolin: (n) => `Gains ${n} shield.`,
  beaver: (n) => `Gains ${n} shield, then hits for as much as we have. That uses the shield up.`,
  gecko: (n) => `Heals ${n}.`,
  hen: (n, t) => `Heals ${n}, and ${t.each} more for every animal that acted before it in this chain.`,
  lyrebird: (n) => `Does once more what another animal did last, with the same numbers${n ? ` and ${n} on top` : ''}.`,
};

/** @returns {{ title: string, lines: string[] }} */
export function headCard(id, lv = 1) {
  const plus = HEADS[id].plus + HEAD_UP * (lv - 1);
  return { title: NAMES[id], lines: [HEAD_TEXT[HEADS[id].on], plus ? `Whatever its tail does is ${plus} stronger.` : '', copies(lv)].filter(Boolean) };
}
export function tailCard(id, lv = 1) {
  const t = TAILS[id];
  return { title: NAMES[id], lines: [TAIL_TEXT[id](t.n + t.up * (lv - 1), t), copies(lv)].filter(Boolean) };
}
export const cardOf = (part, id, lv) => (part === 0 ? headCard : tailCard)(id, lv);
const copies = (lv) => (lv > 1 ? `Made of ${lv} copies${lv >= MOST ? ', as strong as it gets' : ''}.` : '');

/** The short text of one half alone, for the bench and the offer. */
export function shortOf(part, id, lv = 1) {
  if (part === 1) return whatOf(id, { n: TAILS[id].n + TAILS[id].up * (lv - 1) });
  const plus = HEADS[id].plus + HEAD_UP * (lv - 1);
  return WHEN[HEADS[id].on][0] + (plus ? `, ${plus} stronger` : '');
}

/** What another copy would change, for the offer. */
export function upgrade(part, id, lv) {
  const copy = `${ordinal(lv + 1)} copy: `;
  if (part === 0) { const from = HEADS[id].plus + HEAD_UP * (lv - 1); return `${copy}${from + HEAD_UP} stronger${from ? ` instead of ${from}` : ''}`; }
  const t = TAILS[id], from = t.n + t.up * (lv - 1);
  return `${copy}${from + t.up}${t.does === 'echo' ? ' stronger' : ''}${from ? ` instead of ${from}` : ''}`;
}

/** The short text of an animal's two halves, with its own numbers. */
export function textsOf(unit) {
  const { n, times, plus } = strength(unit);
  return { when: WHEN[HEADS[unit.head].on][0], what: whatOf(unit.tail, { n, times, plus }) };
}

/** What a tail makes happen, so what it can wake. */
export const causes = (tail) => ({ hit: ['hit', 'third', 'big'], shield: ['shield'], heal: ['heal'], echo: [] })[TAILS[tail].does].concat(TAILS[tail].slam ? ['hit', 'third', 'big'] : []);
/** Whether this tail can wake this head. */
export const fits = (tail, head) => causes(tail).includes(HEADS[head].on);

// ---------------------------------------------------------------- the opponent

export const foeWhen = (head) => WHEN[HEADS[head].on][1];
export function foeWhat({ tail, n, times }) {
  switch (tail) {
    case 'crocodile': return `It hits you for ${n}, through shield`;
    case 'porcupine': return `It hits you ${TIMES[times] ?? `${times} times`} for ${n}`;
    case 'pangolin': return `It gains ${n} shield`;
    case 'gecko': return `It heals ${n}`;
    case 'lion': return `Its hits get ${n} stronger`;
    case 'skunk': return 'It ends your chain';
    case 'monkey': return 'It takes your shield';
    case 'lyrebird': return 'It repeats your last move';
    default: return `It hits you for ${n}`;
  }
}
export const attackText = ({ attack, times }) => `Hits you for ${attack}${times > 1 ? `, ${TIMES[times] ?? `${times} times`}` : ''} in every round.`;

// ---------------------------------------------------------------- a fight

const LAST = { hit: 'The hit', shield: 'The shield', heal: 'The healing', hurt: 'Being hit', none: 'That' };
/** Why a chain is over. `last`: what happened at the end of it. */
export function whyStopped({ k, muted, last }) {
  if (muted) return 'It ended the chain';
  if (k >= TEAM) return 'All four have acted';
  return `${LAST[last] ?? LAST.none} wakes nobody else`;
}

/** What came of a fight, for the line under the stage. */
export function outcomeText({ won, why }, now) {
  if (won) return `In round ${now.round}, with ${now.hp} health left.`;
  return why === 'time' ? `${ROUNDS} rounds are over, and it has ${now.foe.hp} health left.` : `Your health was used up in round ${now.round}. It has ${now.foe.hp} left.`;
}

export const ordinal = (k) => ['', '1st', '2nd', '3rd', '4th'][k] ?? `${k}th`;
