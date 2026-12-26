// How a flight can end. Every ending is a short camera ride (see scene.js: `fly`) and the picture that stays afterwards.
// d: metres to the runway threshold (negative once we are past it), h: height, roll and pitch: how the plane lies, shake: rough ground.

import { ICE_SPEED, hasBoard, stopUpTo } from './logic.js';

const LAND = { h: 2.6, pitch: .04 };
const side = (tilt) => (tilt < 0 ? -1 : 1);
const LANDED = (s) => [...approach(s, { roll: 0 }), { to: { d: -300, shake: .5, pitch: .015, blur: 9 }, ms: 1250, ease: 'line' }, { to: { d: -463, shake: 0, pitch: 0, blur: 0 }, ms: 1900, ease: 'out' }];

/** Down onto the runway, the same for every ending that gets that far. */
const approach = (s, extra = {}) => [
  { to: { open: 1, d: 6, h: 5.5, pitch: .02, ...extra }, ms: 1300, ease: 'in', first: () => s.swing(0) },
  { to: { d: -34, ...LAND, shake: 1, blur: 7, ...extra }, ms: 260, ease: 'line', then: () => { s.smoke(); s.sound('touchdown'); } },
];

export const ENDINGS = {
  landed: {
    title: 'Landed', line: 'Safe on the ground.',
    steps: LANDED,
    still: () => ({ d: -463, h: LAND.h }),
  },
  spin: {
    title: 'Rolled over', line: 'The axis tilted too far.',
    steps: (s) => [
      { to: { open: 1, roll: -side(s.tilt) * 34, pitch: -.05 }, ms: 800, ease: 'in', first: () => s.swing(s.tilt) },
      { to: { roll: -side(s.tilt) * 205, pitch: -.42, h: 34, shake: .6 }, ms: 1700, ease: 'in', then: () => { s.mark('is-dark'); s.sound('boom'); } },
    ],
    still: ({ tilt, mark }) => { mark('is-dark'); return { roll: -side(tilt) * 205, pitch: -.3, h: 34 }; },
  },
  curve: {
    title: 'Off course', line: 'The axis was not in a position this curve allows.',
    steps: (s) => { const to = s.tilt > 0 ? 1 : -1; return [{ to: { open: 1, yaw: -to * .16 }, ms: 900, ease: 'in' }, { to: { yaw: -to * .5, h: 22, shake: .7, blur: 5 }, ms: 900, ease: 'in', then: () => { s.mark('is-hit'); s.mark('is-dark'); s.sound('boom'); } }, { to: { roll: -to * 24, pitch: -.1, shake: 0, blur: 0 }, ms: 900, ease: 'out' }]; },
    still: ({ tilt, mark }) => { const to = tilt > 0 ? 1 : -1; mark('is-hit'); mark('is-dark'); return { yaw: -to * .5, roll: -to * 24, pitch: -.1, h: 22 }; },
  },
  collision: {
    title: 'Collision', line: 'There was still a plane in this space.',
    steps: (s) => [{ to: { open: 1 }, ms: 600 }, { to: { rush: 1, roll: 9, shake: .4 }, ms: 620, ease: 'in', then: () => { s.mark('is-hit'); s.mark('is-dark'); s.sound('boom'); } }, { to: { roll: 17, pitch: -.12, shake: 0, rush: 1.6 }, ms: 1000, ease: 'out' }],
    still: ({ mark }) => { mark('is-hit'); mark('is-dark'); return { roll: 17, pitch: -.12, rush: 1.6 }; },
  },
  overshoot: {
    title: 'Too far', line: 'You flew past the airport.',
    steps: () => [{ to: { open: 1, d: 0, blur: 8 }, ms: 900, ease: 'in' }, { to: { d: -1150, blur: 0 }, ms: 2300, ease: 'out' }],
    still: () => ({ d: -1150 }),
  },
  axis: {
    title: 'Out of control', line: 'The axis was left empty.',
    steps: (s) => [{ to: { open: 1, roll: 12 }, ms: 900 }, { to: { roll: -26, pitch: -.16 }, ms: 1200 }, { to: { roll: 62, pitch: -.4, h: 28 }, ms: 1400, ease: 'in', then: () => { s.mark('is-dark'); s.sound('boom'); } }],
    still: ({ mark }) => { mark('is-dark'); return { roll: 62, pitch: -.3, h: 28 }; },
  },
  engines: {
    title: 'Engines out', line: 'The engines were left without a speed.',
    steps: (s) => [{ to: { open: 1 }, ms: 700, then: () => s.mark('is-out') }, { to: { h: 7, pitch: -.07, roll: 4 }, ms: 2400, ease: 'in', then: () => { s.mark('is-dark'); s.sound('boom'); } }],
    still: ({ mark }) => { mark('is-out'); mark('is-dark'); return { h: 7, pitch: -.07, roll: 4 }; },
  },
  time: {
    title: 'Time is up', line: 'The axis and the engines were not all set after a minute.',
    steps: (s) => [{ to: { open: 1, roll: -9 }, ms: 800 }, { to: { roll: 21, pitch: -.12, yaw: .1 }, ms: 1100 }, { to: { roll: -48, pitch: -.36, h: 26 }, ms: 1300, ease: 'in', then: () => { s.mark('is-dark'); s.sound('boom'); } }],
    still: ({ mark }) => { mark('is-dark'); return { roll: -48, pitch: -.3, h: 26 }; },
  },
  fuel: {
    title: 'Out of fuel', line: 'There was not enough left in the tank.',
    steps: (s) => [{ to: { open: 1, pitch: .03 }, ms: 800, then: () => s.mark('is-out') }, { to: { h: 18, pitch: -.05, roll: -5 }, ms: 1700 }, { to: { h: 5, pitch: .02, roll: -8, shake: .5 }, ms: 1300, ease: 'in', then: () => { s.mark('is-dark'); s.sound('boom'); } }, { to: { shake: 0 }, ms: 250 }],
    still: ({ mark }) => { mark('is-out'); mark('is-dark'); return { h: 5, pitch: .02, roll: -8 }; },
  },
  short: {
    title: 'Down too early', line: 'You reached 0 ft before the airport.',
    steps: (s) => [{ to: { open: 1, h: 14 }, ms: 1000, ease: 'in' }, { to: { h: 2.2, shake: 1.4 }, ms: 700, ease: 'line', then: () => { s.smoke(); s.sound('boom'); } }, { to: { h: 1.7, roll: 7, shake: 0 }, ms: 1200, ease: 'out', then: () => s.mark('is-dim') }],
    still: ({ mark }) => { mark('is-dim'); return { h: 1.7, roll: 7 }; },
  },
  overrun: {
    title: 'Too fast', line: (state) => (hasBoard(state, 'ice') ? `Speed ${state.speed}, and on ice you stop up to ${ICE_SPEED}.` : state.brakes ? `Speed ${state.speed}, and the brakes stop you up to ${stopUpTo(state)}.` : `Speed ${state.speed}, and no brakes.`),
    steps: (s) => [...approach(s, { roll: 0 }), { to: { d: -640, shake: .9, pitch: 0, blur: 13 }, ms: 1300, ease: 'line' }, { to: { d: -735, shake: 2, roll: -8, pitch: -.03, blur: 0 }, ms: 900, ease: 'out', then: () => { s.smoke(); s.sound('boom'); } }, { to: { shake: 0 }, ms: 300, then: () => s.mark('is-dim') }],
    still: ({ mark }) => { mark('is-dim'); return { d: -735, h: LAND.h, roll: -8, pitch: -.03 }; },
  },
  traffic: {
    title: 'Runway not clear', line: 'There was still a plane on the approach.',
    steps: (s) => [{ to: { open: 1, d: 6, h: 6 }, ms: 1300, ease: 'in' }, { to: { rush: 1, shake: .5 }, ms: 620, ease: 'in', then: () => { s.mark('is-hit'); s.mark('is-dark'); s.sound('boom'); } }, { to: { roll: 12, shake: 0 }, ms: 900, ease: 'out' }],
    still: ({ mark }) => { mark('is-hit'); mark('is-dark'); return { d: 6, h: 6, roll: 12, rush: 1 }; },
  },
  gear: {
    title: 'Belly landing', line: 'The gear was not all down.',
    steps: (s) => [...approach(s), { to: { h: 1.3, shake: 1.8, d: -60 }, ms: 260, ease: 'line', then: () => { s.sparks(46); s.sound('boom'); } }, { to: { d: -300, shake: .8, roll: 4, blur: 0 }, ms: 1700, ease: 'out', first: () => s.sparks(40) }, { to: { shake: 0 }, ms: 250, then: () => s.mark('is-dim') }],
    still: ({ mark }) => { mark('is-dim'); return { d: -300, h: 1.3, roll: 4 }; },
  },
  flaps: {
    title: 'Hard landing', line: 'The flaps were not all out.',
    steps: (s) => [...approach(s), { to: { h: 11, d: -120, shake: 0, pitch: .09 }, ms: 520, ease: 'out' }, { to: { h: 2, d: -210, shake: 2, pitch: -.02 }, ms: 420, ease: 'in', then: () => { s.smoke(); s.mark('is-hit'); s.sound('boom'); } }, { to: { d: -400, shake: .5, roll: 3, blur: 0 }, ms: 1300, ease: 'out' }, { to: { shake: 0 }, ms: 250, then: () => s.mark('is-dim') }],
    still: ({ mark }) => { mark('is-hit'); mark('is-dim'); return { d: -400, h: 2, roll: 3 }; },
  },
  tilt: {
    title: 'Wing first', line: 'The axis was not level.',
    steps: (s) => [{ to: { open: 1, d: 6, h: 5.5, roll: -side(s.tilt) * 11 }, ms: 1300, ease: 'in', first: () => s.swing(s.tilt) }, { to: { d: -40, ...LAND, shake: 1.6 }, ms: 280, ease: 'line', then: () => { s.sparks(50, side(s.tilt)); s.sound('touchdown'); } },
      { to: { d: -170, blur: 0, yaw: -side(s.tilt) * .5, shake: 1, roll: -side(s.tilt) * 15 }, ms: 1100, ease: 'out', then: () => s.sound('boom') }, { to: { shake: 0 }, ms: 300, then: () => s.mark('is-dim') }],
    still: ({ tilt, mark }) => { mark('is-dim'); return { d: -170, h: LAND.h, yaw: -side(tilt) * .5, roll: -side(tilt) * 15 }; },
  },
  ice: {
    title: 'Slid away', line: 'The ice brakes were not all out.',
    steps: (s) => [...approach(s, { roll: 0 }), { to: { d: -260, yaw: .12, shake: .3, blur: 9, pitch: 0 }, ms: 1200, ease: 'line' }, { to: { d: -520, yaw: -.62, roll: 3, blur: 4 }, ms: 1500, ease: 'line' }, { to: { d: -640, yaw: -.95, roll: 6, shake: 1.5, blur: 0 }, ms: 900, ease: 'out', then: () => { s.smoke(); s.sound('boom'); } }, { to: { shake: 0 }, ms: 300, then: () => s.mark('is-dim') }],
    still: ({ mark }) => { mark('is-dim'); return { d: -640, h: LAND.h, yaw: -.95, roll: 6 }; },
  },
  intern: {
    title: 'Training not done', line: ({ interns }) => `The intern still had ${interns.length === 1 ? 'a number' : `${interns.length} numbers`} to place.`,
    steps: (s) => [...LANDED(s), { to: {}, ms: 250, then: () => s.mark('is-dim') }],
    still: ({ mark }) => { mark('is-dim'); return { d: -463, h: LAND.h }; },
  },
};

/** Did this flight get as far as the runway? */
export const touchdown = (state) => ['landed', 'overrun', 'traffic', 'gear', 'flaps', 'tilt', 'ice', 'intern'].includes(state.over?.reason);
