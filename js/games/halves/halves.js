// Twelve heads and twelve bodies. A head brings health and says when its animal reacts, a body brings attack and says what it does then.
// The arrays hold the numbers for one, two and three of a kind. What the words mean exactly is in fight.js.
import { HEADS as HEAD_IDS, TAILS as BODY_IDS } from '../_animals/animals.js';

export { BODY_IDS, HEAD_IDS };

export const HEADS = {
  hedgehog: { name: 'Hedgehog', hp: [7, 11, 16], when: 'hurt' },           // it is hurt and survives
  vulture: { name: 'Vulture', hp: [4, 8, 12], when: 'friendFalls' },
  rooster: { name: 'Rooster', hp: [9, 14, 20], when: 'start' },
  owl: { name: 'Owl', hp: [6, 9, 13], when: 'aheadReacts' },               // the animal in front of it reacts
  possum: { name: 'Possum', hp: [8, 12, 17], when: 'falls' },
  cat: { name: 'Cat', hp: [8, 12, 17], when: 'stronger' },                  // its attack or its health goes up
  shark: { name: 'Shark', hp: [6, 9, 13], when: 'enemyFalls' },
  tortoise: { name: 'Tortoise', hp: [9, 14, 20], when: 'front' },          // it comes to the front of the line, or starts there
  wolf: { name: 'Wolf', hp: [7, 11, 16], when: 'aheadHurt' },               // the animal in front of it is hurt and survives
  woodpecker: { name: 'Woodpecker', hp: [4, 7, 11], when: 'secondClash' }, // after every second clash
  oyster: { name: 'Oyster', hp: [4, 7, 11], when: 'enemyReacts' },
  sloth: { name: 'Sloth', hp: [11, 17, 24], when: 'afterStop' },           // the fight goes on after the stop
};

export const BODIES = {
  hen: { name: 'Hen', atk: [1, 3, 5], what: 'chick', n: [1, 3, 5] },             // an n/n chick steps in front
  porcupine: { name: 'Porcupine', atk: [2, 3, 4], what: 'last', n: [3, 5, 7] },  // n damage to their last animal
  monkey: { name: 'Monkey', atk: [3, 5, 7], what: 'behind', n: [1, 2, 3] },      // the n animals behind it react too
  elephant: { name: 'Elephant', atk: [1, 2, 3], what: 'front', n: [6, 9, 12] },  // n damage to their front
  lion: { name: 'Lion', atk: [1, 2, 3], what: 'roar', n: [1, 2, 3] },            // all friends +n attack
  skunk: { name: 'Skunk', atk: [3, 4, 6], what: 'stink', n: [2, 3, 4] },         // their front loses n attack, never the last one
  pangolin: { name: 'Pangolin', atk: [2, 3, 4], what: 'guard', n: [1, 2, 3] },   // our front blocks the next n blows
  crocodile: { name: 'Crocodile', atk: [4, 6, 8], what: 'drag', n: [2, 3, 4] },  // drags their last animal to the front, n damage
  gecko: { name: 'Gecko', atk: [3, 4, 6], what: 'grow', n: [3, 5, 7] },          // +n health for itself
  scorpion: { name: 'Scorpion', atk: [1, 2, 3], what: 'sting', n: [1, 1, 1] },   // whoever has the most health over there loses half of it
  lyrebird: { name: 'Lyrebird', atk: [3, 5, 7], what: 'copy', n: [1, 1, 1] },    // does what the animal in front of it does
  beaver: { name: 'Beaver', atk: [2, 3, 4], what: 'feed', n: [2, 3, 4] },        // all friends +n health
};

export const isHead = (id) => typeof id === 'string' && Object.hasOwn(HEADS, id);
export const isBody = (id) => typeof id === 'string' && Object.hasOwn(BODIES, id);
export const MAX_LEVEL = 3;
