// The opponents. Each is an animal of the same halves: its head says when, its tail says what. At half-time it grows a second pair.
import { HEADS } from './halves.js';

/** How hard each stop is; the last one is the boss. `power` is what an ability does when it comes about once a round. */
export const LEVELS = [
  { hp: 80, attack: 8, power: 6 },
  { hp: 125, attack: 11, power: 8 },
  { hp: 165, attack: 14, power: 10 },
  { hp: 210, attack: 17, power: 12 },
  { hp: 340, attack: 18, power: 14 },
];

/** How strong an ability is, by its trigger: what comes more often does less each time. */
const WEIGHT = { start: 0.8, end: 0.8, hurt: 0.8, slow: 2, shield: 1, heal: 1, hit: 0.5, third: 0.9, big: 1.1, break: 1.2, stop: 0.5 };

/** What a tail does for the opponent. `k` is its share of the power, `on` lists the events it goes with, if not all of them do. */
export const FOE_TAILS = {
  scorpion: { does: 'hit', k: 1 },
  crocodile: { does: 'hit', k: 0.85, pierce: true },
  porcupine: { does: 'hit', k: 0.4, times: 3 },
  pangolin: { does: 'shield', k: 1.3 },
  gecko: { does: 'heal', k: 1.3 },
  lion: { does: 'rage', k: 0.3, on: ['start', 'end', 'shield', 'heal', 'third', 'big', 'break', 'slow'] },
  skunk: { does: 'mute', on: ['shield', 'heal', 'third', 'big'] },
  monkey: { does: 'steal', on: ['start', 'end', 'heal', 'hit', 'third', 'stop'] },
  lyrebird: { does: 'echo', on: ['shield', 'big', 'third', 'end'] },
};
export const FOE_HEADS = ['rooster', 'owl', 'hedgehog', 'wolf', 'tortoise', 'cat', 'woodpecker', 'oyster', 'shark', 'vulture', 'sloth'];

export const fits = (head, tail) => FOE_HEADS.includes(head) && Object.hasOwn(FOE_TAILS, tail) && (FOE_TAILS[tail].on?.includes(HEADS[head].on) ?? true);

/** The ability of a head and a tail at a stop. */
export function ability(head, tail, power) {
  const { does, k, times, pierce } = FOE_TAILS[tail], on = HEADS[head].on;
  return { head, tail, on, does, n: k ? Math.max(1, Math.round(k * power * WEIGHT[on])) : 0, ...(times ? { times } : {}), ...(pierce ? { pierce: true } : {}) };
}

export const BOSSES = [
  { id: 'a', pairs: [['wolf', 'pangolin'], ['rooster', 'porcupine']], attack: 19, times: 1, hp: 325 },
  { id: 'b', pairs: [['shark', 'gecko'], ['hedgehog', 'lion']], attack: 11, times: 2, hp: 345 },
  { id: 'c', pairs: [['vulture', 'scorpion'], ['tortoise', 'skunk']], attack: 17, times: 1, hp: 345 },
];

function animal(rng, power, not = []) {
  for (;;) {
    const head = rng.pick(FOE_HEADS), tail = rng.pick(Object.keys(FOE_TAILS));
    if (fits(head, tail) && !not.includes(head) && !not.includes(tail)) return ability(head, tail, power);
  }
}

/** Two to choose from: different heads, different tails, and one that attacks once against one that attacks twice, or the same. */
export function candidates(rng, stop) {
  const { hp, attack, power } = LEVELS[stop], used = [];
  return [0, 1].map(() => {
    const first = animal(rng, power, used);
    used.push(first.head, first.tail);
    const next = animal(rng, power, [first.head, first.tail]);
    const times = rng.int(3) === 0 ? 2 : 1, tough = rng.int(3) - 1; // tougher and weaker, or the other way round
    return {
      hp: Math.round(hp * (1 + tough * 0.12)), attack: Math.max(1, Math.round((attack * (times === 2 ? 0.62 : 1)) * (1 - tough * 0.15))), times,
      abilities: [first], next, known: [false, false], met: false,
    };
  });
}

export function boss(rng) {
  const b = rng.pick(BOSSES), { power } = LEVELS[4];
  const [first, next] = b.pairs.map(([h, t]) => ability(h, t, power));
  return { hp: b.hp, attack: b.attack, times: b.times, abilities: [first], next, known: [false, false], met: false, boss: b.id };
}
