// The 24 halves of Heads and Tails: what a head listens for, what a tail does. Data only, so that the rules (fight.js), the texts
// (words.js) and the bots all read the same numbers. The ids are those of the shared drawings, js/games/_animals/animals.js.
import { HEADS as HEAD_IDS, TAILS as TAIL_IDS } from '../_animals/animals.js';

export { HEAD_IDS, TAIL_IDS };

/** What can happen in a fight, and wake whoever listens for it. An opponent's head listens for the same thing as yours. */
export const EVENTS = ['start', 'slow', 'end', 'shield', 'break', 'heal', 'hit', 'third', 'big', 'hurt', 'stop', 'saved'];

export const BIG = 10; // one of our hits from this number on wakes the Shark

/**
 * on     the event that wakes it
 * plus   everything its tail does is so much stronger
 * cost   coins
 */
export const HEADS = {
  rooster: { on: 'start', plus: 0, cost: 4 },
  owl: { on: 'end', plus: 0, cost: 3 },
  hedgehog: { on: 'hurt', plus: 0, cost: 5 },
  wolf: { on: 'hit', plus: 0, cost: 4 },
  tortoise: { on: 'shield', plus: 0, cost: 2 },
  cat: { on: 'heal', plus: 3, cost: 3 },
  woodpecker: { on: 'third', plus: 3, cost: 3 },
  oyster: { on: 'break', plus: 6, cost: 3 },
  shark: { on: 'big', plus: 2, cost: 3 },
  vulture: { on: 'stop', plus: 0, cost: 5 },
  possum: { on: 'saved', plus: 12, cost: 3 },
  sloth: { on: 'slow', plus: 10, cost: 4 },
};

/**
 * does   'hit' the opponent, 'shield' or 'heal' us, or 'echo': whatever another animal did last, once more
 * n      the number; `times` for several hits
 * up     what a second and a third copy add to n
 * grow   so much more each time it has acted in this fight
 * each   so much more for every animal that acted before it in this chain
 * slam   and then it hits for all the shield we have, which uses it up
 * pierce goes straight through a shield
 * rouse  everyone after it in this chain is so much stronger
 * pull   wakes the next animal, whatever that one listens for
 * hush   the opponent's abilities stay quiet for the rest of the round
 */
export const TAILS = {
  crocodile: { does: 'hit', n: 5, up: 4, pierce: true, cost: 3 },
  scorpion: { does: 'hit', n: 8, up: 3, cost: 5 },
  porcupine: { does: 'hit', n: 2, times: 3, up: 1, cost: 4 },
  elephant: { does: 'hit', n: 3, grow: 2, up: 3, cost: 4 },
  lion: { does: 'hit', n: 2, rouse: 4, up: 3, cost: 3 },
  monkey: { does: 'hit', n: 2, pull: true, up: 2, cost: 5 },
  skunk: { does: 'shield', n: 3, hush: true, up: 3, cost: 3 },
  pangolin: { does: 'shield', n: 4, up: 5, cost: 2 },
  beaver: { does: 'shield', n: 5, slam: true, up: 3, cost: 4 },
  gecko: { does: 'heal', n: 3, up: 3, cost: 2 },
  hen: { does: 'heal', n: 2, each: 2, up: 3, cost: 3 },
  lyrebird: { does: 'echo', n: 0, up: 2, cost: 5 },
};

export const NAP = 2;   // the Sloth acts in every second round
export const RISE = 20; // health we get up with, thanks to the Possum
export const MOST = 3; // copies that make a half stronger
export const HEAD_UP = 3; // what a second and a third copy of a head add to whatever its tail does
