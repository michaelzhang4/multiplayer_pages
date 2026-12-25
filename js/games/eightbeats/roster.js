// The pieces of Eight Beats: twelve monsters for the players, eight relics, twelve enemies. Only numbers and names, the rules are in beats.js.
// Drawings and names of the monsters are Monster Match's. After a change here run dev/eightbeats-bots.mjs: it tries every plan and plays whole runs.
//
// A move   len     beats it takes; it lands on the last one
//          dmg     damage of every strike     times   strikes, 1 if left out
//          late    more damage per strike for every beat that has passed when it lands
//          alone   more per strike if nothing else hits on that beat
//          chain   more per strike if the partner hit on the beat before
//          rest    more per strike after a free beat in one's own row
//          next    damage again on the beats after it, one number per beat
//          pierce  the whole hit on its beat goes through in full
//          boost   whatever hits on the next beat counts double
//          push    the next attack comes so many beats later
//          wall    a wall on its beat and the next so many, it stops one attack
//          cut     so much off the next attack
//          stoke   more per strike for the partner's next hit
import { ROSTER as MATCH } from '../monsters/roster.js';

export const BEATS = 8;
const QUICK = 2, BIG = 4;
export const EVOLVED_BIG = 3; // beats of a big move once its monster has evolved

const move = (name, len, does) => ({ name, len, ...does });
const pair = (quick, does, big, more) => [move(quick, QUICK, does), move(big, BIG, more)];

export const MONSTERS = {
  cinderpaw: pair('Magma Maul', { dmg: 6 }, 'Volcano Slam', { dmg: 22 }),
  finlet: pair('Toothy Nip', { dmg: 8 }, 'Tidal Chomp', { dmg: 14, next: [14] }),
  sporling: pair('Twig Slash', { dmg: 4, times: 2 }, 'Thorn Volley', { dmg: 5, times: 4 }),
  coilbit: pair('Static Shell', { dmg: 3, cut: 8 }, 'Coil Cannon', { dmg: 26 }),
  nebkit: pair('Star Scratch', { dmg: 4, alone: 6 }, 'Comet Call', { dmg: 0, late: 4 }),
  embercrow: pair('Cheeky Peck', { dmg: 4, next: [4] }, 'Midnight Dive', { dmg: 14, next: [5, 5, 5] }),
  inkpip: pair('Ink Squirt', { cut: 14 }, 'Anchor Drop', { dmg: 18, push: 2 }),
  twigator: pair('Bark Bite', { dmg: 4, rest: 6 }, 'Log Roll', { dmg: 24 }),
  voltray: pair('Tail Zap', { dmg: 4, chain: 7 }, 'Storm Glide', { dmg: 16, boost: 1 }),
  snipkin: pair('Sand Wall', { wall: 4 }, 'Castle Crush', { dmg: 16, wall: 4 }),
  narlet: pair('Cold Front', { push: 2 }, 'Frost Charge', { dmg: 22, pierce: 1 }),
  kilnling: pair('Stoke', { stoke: 6 }, 'Furnace Ram', { dmg: 24 }),
};
export const IDS = Object.keys(MONSTERS);
export const isMonster = (id) => typeof id === 'string' && Object.hasOwn(MONSTERS, id);
/** Those whose quick move does no damage. Everybody starts with one of them and two of the others. */
export const HELPERS = IDS.filter((id) => !MONSTERS[id][0].dmg), HITTERS = IDS.filter((id) => MONSTERS[id][0].dmg);
/** The name of a monster, of the players' or of the enemy's side. */
export const nameOf = (id, evolved) => MATCH[id].names[evolved ? 1 : 0];

/** They count for both players, whoever has them. */
export const RELICS = {
  fork: { name: 'Tuning Fork' },
  encore: { name: 'Encore' },
  drum: { name: 'Drum', every: 3 },
  metronome: { name: 'Metronome', on: [4, 8], n: 6 },
  hourglass: { name: 'Hourglass' },
  icicle: { name: 'Icicle', n: 6 },
  mirror: { name: 'Mirror' },
  whistle: { name: 'Whistle', n: 2 },
};
export const RELIC_IDS = Object.keys(RELICS);
export const isRelic = (id) => typeof id === 'string' && Object.hasOwn(RELICS, id);

// An enemy  hp      health
//           shell   so much off every hit            cap    no hit does more than this
//           fuse    its next attack does so much more for every beat without a hit
//           tock    a hit right after another one, on the very next beat, counts double
//           gulp    it swallows the first, the third, the fifth hit of a round. heals: and heals by as much
//           bars    its plans, one per round. After the last one they start over, and every attack does ANGER more
// A plan is a list of attacks, at beat: [damage, off after so much damage (0: never), off if so much lands on that very beat (0: never)]
export const ANGER = 6;
const bar = (attacks) => Object.entries(attacks).map(([at, a]) => [Number(at), ...[a].flat(), 0, 0].slice(0, 4));

export const ENEMIES = {
  prismite: { look: ['prismite', false], hp: 78, shell: 6, bars: [bar({ 4: 14, 8: [24, 30] }), bar({ 3: 12, 6: 18, 8: 10 })] },
  snaplet: { look: ['snaplet', false], hp: 78, cap: 10, bars: [bar({ 4: 8, 6: 8, 8: 8 }), bar({ 5: 16, 8: 8 })] },
  fusling: { look: ['fusling', false], hp: 100, fuse: 5, bars: [bar({ 4: 4, 8: 4 }), bar({ 6: 6, 8: 6 })] },
  tockling: { look: ['tockling', false], hp: 130, tock: true, bars: [bar({ 3: 10, 6: 14, 8: [22, 50] }), bar({ 4: 16, 7: 20 })] },
  voidling: { look: ['voidling', false], hp: 84, gulp: true, bars: [bar({ 3: 10, 6: 16, 8: [18, 32] }), bar({ 4: 16, 7: 22 })] },
  beatkin: { look: ['beatkin', false], hp: 110, bars: [bar({ 4: [16, 0, 20], 8: [26, 0, 34] }), bar({ 3: [14, 0, 12], 5: 12, 8: [20, 0, 28] })] },
  prismadrake: { look: ['prismite', true], hp: 120, shell: 10, bars: [bar({ 4: 12, 6: 12, 8: [30, 35] }), bar({ 3: 14, 7: [30, 40] })] },
  hydrapetal: { look: ['snaplet', true], hp: 116, cap: 14, bars: [bar({ 3: 10, 5: 12, 7: 12 }), bar({ 4: 16, 8: [30, 60] })] },
  boomconda: { look: ['fusling', true], hp: 150, fuse: 6, bars: [bar({ 4: 8, 8: 8 }), bar({ 7: 16 })] },
  chronowl: { look: ['tockling', true], hp: 170, tock: true, bars: [bar({ 3: 14, 6: 16, 8: 14 }), bar({ 5: 24, 8: [30, 70] })] },
  singulurk: { look: ['voidling', true], hp: 186, gulp: true, heals: true, boss: true, bars: [bar({ 3: 18, 6: [38, 44] }), bar({ 4: 24, 8: 34 }), bar({ 5: [46, 56], 8: 22 })] },
  bassquatch: { look: ['beatkin', true], hp: 260, boss: true, bars: [bar({ 4: [28, 0, 28], 6: 20, 8: [42, 0, 48] }), bar({ 3: [20, 0, 14], 5: [28, 0, 30], 7: [32, 0, 40] }), bar({ 6: [58, 0, 56], 8: 28 })] },
};
export const isEnemy = (id) => typeof id === 'string' && Object.hasOwn(ENEMIES, id);
/** Who may stand where: three fights, then the boss. A run never meets the same kind twice before the boss. */
export const STOPS = [
  ['prismite', 'snaplet', 'fusling'],
  ['tockling', 'voidling', 'beatkin'],
  ['prismadrake', 'hydrapetal', 'boomconda', 'chronowl'],
  ['singulurk', 'bassquatch'],
];
