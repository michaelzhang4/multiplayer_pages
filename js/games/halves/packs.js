// The packs you fight. They are made of the halves that are in this run, so what you beat is what you can take.
import { createRng } from '../../core/rng.js';
import { HEADS } from './halves.js';

/**
 * Three kinds of packs in each round, about equally hard: a few big animals, a mixed lot, many small ones. The numbers are the levels of
 * their heads and of their bodies. Measured with dev/halves-bots.mjs.
 */
export const ROUNDS = [
  [{ heads: [2, 2], bodies: [2, 2] }, { heads: [2, 1, 1], bodies: [1, 1, 1] }, { heads: [1, 1, 1], bodies: [2, 1, 1] }],
  [{ heads: [3, 3, 2], bodies: [3, 2, 2] }, { heads: [2, 2, 2, 1], bodies: [2, 2, 2, 1] }, { heads: [2, 2, 1, 1, 1], bodies: [2, 1, 1, 1, 1] }],
];

const line = (...all) => all.map(([head, hl, body, bl]) => ({ head, hl, body, bl }));
/** The three bosses. Each has something against one way of playing. */
export const BOSSES = {
  sharks: { name: 'Sharks', line: line(['shark', 3, 'crocodile', 3], ['shark', 2, 'lion', 2], ['shark', 2, 'elephant', 2], ['shark', 2, 'gecko', 2], ['shark', 1, 'porcupine', 2]) },
  oysters: { name: 'Oysters', line: line(['oyster', 3, 'gecko', 2], ['oyster', 2, 'elephant', 2], ['oyster', 2, 'skunk', 2], ['oyster', 2, 'porcupine', 2], ['oyster', 1, 'lion', 2]) },
  hedgehogs: { name: 'Hedgehogs', line: line(['hedgehog', 3, 'lion', 2], ['wolf', 2, 'beaver', 1], ['hedgehog', 2, 'pangolin', 1], ['wolf', 1, 'monkey', 2], ['hedgehog', 1, 'elephant', 2]) },
};
export const BOSS_IDS = Object.keys(BOSSES);

/** One pack of a kind. No head and no body is in it twice, and the healthy ones tend to stand in front. */
export function packOf(kind, rng, pool) {
  const heads = rng.shuffle(pool.heads), bodies = rng.shuffle(pool.bodies), hl = rng.shuffle(kind.heads), bl = rng.shuffle(kind.bodies);
  const pack = hl.map((_, i) => ({ head: heads[i], hl: hl[i], body: bodies[i], bl: bl[i] }));
  const eager = new Map(pack.map((x) => [x, HEADS[x.head].hp[x.hl - 1] + (rng.next() - 0.5) * 8]));
  return pack.sort((a, b) => eager.get(b) - eager.get(a));
}

/** The three packs to choose from in round 0 or 1: one of each kind. */
export function offersFor({ seed, pool }, round) {
  const rng = createRng(`halves:${seed}:packs:${round}`);
  return rng.shuffle(ROUNDS[Math.min(round, ROUNDS.length - 1)]).map((kind) => packOf(kind, rng, pool));
}
