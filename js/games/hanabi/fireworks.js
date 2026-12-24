// The big moments over the table: every finished colour has its own kind of firework, and a card that fits gets a sparkle.
// The clock is that of the sounds in core/sound.js: the rocket climbs for .55 s, then it bursts.
// Every part is painted once, glow included, and then only moved, scaled and faded: the compositor does the work.
import { RINGS, polar, star } from './art.js';

const CLIMB = 550;
const OUT = 'cubic-bezier(.08,.72,.22,1)', SINK = 'cubic-bezier(.3,.1,.6,1)';

// ---------------------------------------------------------------- shapes, in a box from -50 to 50 like the ones on the table

/** Light: the shape in its colour, a wide soft glow below it and a white-hot core on top. */
const glow = (shape) => `${[13, 9.5, 6.5, 4].map((w) => `<g class="hb-halo" style="--w:${w}">${shape}</g>`).join('')}${shape}<g class="hb-core">${shape}</g>`;
const layer = (shape) => `<svg class="hb-part" viewBox="-50 -50 100 100">${glow(shape)}</svg>`;
const thread = (d, w) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const GLINT = 'M0-5Q.5-.5 5 0 .5.5 0 5-.5.5-5 0-.5-.5 0-5Z';
const glint = `<svg class="hb-glint" viewBox="-5 -5 10 10"><path d="${GLINT}" fill="currentColor"/></svg>`;
/** A seventh of a sky full of tiny lights, much wider than the burst itself. */
const FIELDS = 7;
const field = (n) => `<svg class="hb-part hb-stars" viewBox="-50 -50 100 100">${Array.from({ length: 15 }, (_, i) => {
  const k = i * FIELDS + n, [x, y] = polar(k * 137.5, 74 * Math.sqrt((k + 0.5) / (15 * FIELDS))), size = [0.95, 0.42, 0.6, 0.36, 0.5][k % 5];
  return `<path d="${GLINT}" fill="currentColor" transform="translate(${(x * 1.12).toFixed(1)} ${(y * 0.88).toFixed(1)}) scale(${size})"/>`;
}).join('')}</svg>`;
const drop = '<i class="hb-drop"></i>';

/** A palm frond: a bowed stem with a light at its tip and leaves on both sides. */
function frond([x1, y1, x2, y2, x3, y3]) {
  let leaves = '';
  for (let t = 0.24; t < 0.97; t += 0.08) {
    const u = 1 - t, x = 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, y = 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
    const a = Math.atan2(3 * u * u * y1 + 6 * u * t * (y2 - y1) + 3 * t * t * (y3 - y2), 3 * u * u * x1 + 6 * u * t * (x2 - x1) + 3 * t * t * (x3 - x2)), long = 11.5 - 6 * t;
    for (const side of [-0.7, 0.7]) leaves += `M${x.toFixed(1)} ${y.toFixed(1)}l${(Math.cos(a + side) * long).toFixed(1)} ${(Math.sin(a + side) * long).toFixed(1)}`;
  }
  return `${thread(`M0 0C${x1} ${y1} ${x2} ${y2} ${x3} ${y3}`, 2.5)}<g class="hb-leaf">${thread(leaves, 1.3)}</g><circle cx="${x3}" cy="${y3}" r="2.6" fill="currentColor"/>`;
}
const FRONDS = [[-15, -20, -44, -18, -47, 23], [-8, -30, -31, -41, -40, -9], [-1, -20, 1, -31, 4, -42], [8, -30, 31, -41, 40, -9], [15, -20, 44, -18, 47, 23]];

/** Long threads that hang from the star. */
const STRANDS = [0, 1, 2].map((n) => Array.from({ length: 7 }, (_, i) => {
  const a = (i * 3 + n) / 20 * 2 - 1, x = 49 * Math.sin(a * 1.45), top = -20 - 18 * Math.cos(a * 1.3), end = 44 - 20 * a * a - ((i * 7 + n * 5) % 4) * 4;
  return `M${(x * 0.16).toFixed(1)} ${(top * 0.55).toFixed(1)}C${(x * 0.6).toFixed(1)} ${(top - 6).toFixed(1)} ${x.toFixed(1)} ${(top + 4).toFixed(1)} ${x.toFixed(1)} ${end.toFixed(1)}`;
}).join(''));

// ---------------------------------------------------------------- the five fireworks
// Each is a list of parts: [markup, when it starts, how long it lasts, keyframes, easing, style].
// Times count from the start of the rocket. `u` turns the units of the drawings into pixels.

const rnd = (a, b) => a + Math.random() * (b - a);
const pct = (v) => `${v.toFixed(1)}%`;
/** Opens to full size quickly, hangs, then sinks a little as it fades. */
const unfold = (from = 0.04, sink = 5, hold = 0.62) => [
  { transform: `scale(${from})`, opacity: 1, easing: OUT }, { transform: 'scale(1)', opacity: 1, offset: 0.34, easing: SINK },
  { transform: `translateY(${pct(sink * 0.4)}) scale(1.03)`, opacity: 0.85, offset: hold, easing: SINK }, { transform: `translateY(${pct(sink)}) scale(1.06)`, opacity: 0 }];
/** A small light at x, y: comes up, turns a little, goes out. */
const wink = (html, x, y, size, at, ms, u) => [html, at, ms, [{ transform: 'scale(.1) rotate(-30deg)', opacity: 0 }, { transform: 'scale(1)', opacity: 1, offset: 0.3 }, { transform: 'scale(.2) rotate(40deg)', opacity: 0 }], 'ease-out',
  `left:${(x * u - size / 2).toFixed(1)}px;top:${(y * u - size / 2).toFixed(1)}px;width:${size.toFixed(1)}px;height:${size.toFixed(1)}px`];

const SHOWS = {
  /** Peony: one big round burst, then it crackles. */
  red: (u) => [
    ...[[1, 2], [3, 4], [5]].map((rings, i) => [layer(rings.map(RINGS.red).join('')), CLIMB, 1800 + i * 110, unfold(0.03, 6, 0.56)]),
    ...Array.from({ length: 32 }, (_, i) => { const [x, y] = polar(i * 137.5, rnd(22, 56)); return wink(glint, x, y, rnd(6, 12) * u, 850 + i * 32, 340, u); }),
  ],
  /** Willow: the star opens softly, then golden rain comes down from it. */
  yellow: (u) => [
    ...[18, 31, 44].map((r, i) => [layer(`<polygon points="${star(r, r * 0.44)}" fill="${i ? 'none' : 'currentColor'}" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>`), CLIMB, 880 + i * 90,
      [{ transform: 'scale(.05)', opacity: 0.4, easing: 'cubic-bezier(.2,.6,.3,1)' }, { transform: 'scale(1)', opacity: 0.95, offset: 0.5 }, { transform: 'translateY(3%) scale(1.03)', opacity: 0 }]]),
    ...STRANDS.map((d, i) => [layer(thread(d, 1.3)), CLIMB + 80 + i * 90, 2050 - i * 60, [
      { transform: 'translateY(-4%) scale(.3,.16)', opacity: 0, easing: 'cubic-bezier(.16,.6,.4,1)' }, { transform: 'translateY(-2%) scale(.8,.55)', opacity: 0.9, offset: 0.25, easing: 'cubic-bezier(.2,.5,.6,1)' },
      { transform: 'translateY(4%) scale(1,1.02)', opacity: 0.8, offset: 0.7, easing: 'linear' }, { transform: 'translateY(13%) scale(1.02,1.1)', opacity: 0 }]]),
    ...Array.from({ length: 24 }, (_, i) => {
      const x = -46 + ((i * 41) % 93), y = -26 * Math.cos(x / 34) + rnd(-4, 12), fall = rnd(28, 54);
      return [drop, 660 + i * 45, rnd(850, 1150), [{ transform: 'translateY(0) scaleY(.3)', opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0.9, offset: 0.7 }, { transform: `translateY(${(fall * u).toFixed(0)}px) scaleY(1)`, opacity: 0 }], 'cubic-bezier(.4,.1,.9,.8)',
        `left:${(x * u).toFixed(1)}px;top:${(y * u).toFixed(1)}px;width:${(u * 1.6).toFixed(1)}px;height:${(u * 11).toFixed(1)}px`];
    }),
  ],
  /** Palm: the trail of the rocket stays as the trunk, then five fronds snap open, one after the other. */
  green: (u) => [
    [layer('<circle r="4.6" fill="currentColor"/>'), CLIMB, 1900, unfold(0.2, 3, 0.7)],
    ...FRONDS.map((curve, i) => {
      const side = i < 2 ? 1 : i > 2 ? -1 : 0, at = 720 + i * 115;
      return [layer(frond(curve)), at, 2650 - at, [
        { transform: `rotate(${side * 34}deg) scale(.08)`, opacity: 1, easing: 'cubic-bezier(.1,.8,.3,1.25)' }, { transform: 'none', opacity: 1, offset: 0.14, easing: 'ease-in-out' },
        { transform: `rotate(${side * -3}deg) translateY(1%)`, opacity: 1, offset: 0.6, easing: 'ease-in' }, { transform: `rotate(${side * -9}deg) translateY(6%)`, opacity: 0 }]];
    }),
    ...Array.from({ length: 9 }, (_, i) => { const tip = FRONDS[i % 5]; return wink(glint, tip[4] + rnd(-7, 7), tip[5] + rnd(2, 16), 4.6 * u, 1400 + i * 60, 420, u); }),
  ],
  /** Rings: two bangs, two sets of rings, and the outer one keeps turning while it hums. */
  blue: () => [
    [layer([1, 2, 3].map(RINGS.blue).join('')), CLIMB, 1950, unfold(0.04, 0, 0.7)],
    [layer(RINGS.blue(4)), 790, 1800, [{ transform: 'scale(.3)', opacity: 1, easing: OUT }, { transform: 'scale(1)', opacity: 1, offset: 0.24 },
      ...Array.from({ length: 8 }, (_, k) => ({ transform: `scale(${k % 2 ? 0.988 : 1.016})`, opacity: 1 - k * 0.03, offset: 0.3 + k * 0.05 })), { transform: 'scale(1.05)', opacity: 0 }]],
    [layer(RINGS.blue(5)), 790, 1800, [{ transform: 'rotate(-40deg) scale(.3)', opacity: 1, easing: OUT }, { transform: 'rotate(0) scale(1)', opacity: 1, offset: 0.26, easing: 'linear' }, { transform: 'rotate(22deg) scale(1.02)', opacity: 0.9, offset: 0.68 }, { transform: 'rotate(38deg) scale(1.07)', opacity: 0 }]],
  ],
  /** Glitter: a dry crack throws crosses out, then the sky is full of tiny lights. */
  white: (u) => [
    [layer(RINGS.white(1) + RINGS.white(2) + RINGS.white(3)), CLIMB, 480, [{ transform: 'scale(.08)', opacity: 1, easing: OUT }, { transform: 'scale(1.1)', opacity: 1, offset: 0.4 }, { transform: 'scale(1.25)', opacity: 0 }]],
    [layer(RINGS.white(4)), CLIMB + 60, 1000, unfold(0.1, 2, 0.6)],
    [layer(RINGS.white(5)), CLIMB + 130, 1150, unfold(0.1, 2, 0.6)],
    ...Array.from({ length: FIELDS }, (_, i) => [field(i), 680 + i * 60, 1880 - i * 30, [
      { transform: 'scale(.55)', opacity: 0, easing: OUT }, { transform: 'scale(.98)', opacity: 1, offset: 0.16 },
      ...[0.3, 0.44, 0.58, 0.72].map((offset, k) => ({ opacity: (k + i) % 2 ? 1 : 0.15, offset, easing: 'ease-in-out' })), { transform: 'translateY(4%) scale(1.04)', opacity: 0 }]]),
  ],
};

// ---------------------------------------------------------------- on stage

/**
 * @param {HTMLElement} stage  positioned element that covers the game and takes no clicks
 * @param {() => boolean} calm  the player prefers reduced motion: shapes fade in and out where they are
 */
export function createFireworks(stage, calm) {
  const at = (cls, x, y, html, style = '') => { const node = document.createElement('div'); node.className = cls; node.style.cssText = `left:${x}px;top:${y}px;${style}`; node.innerHTML = html; stage.append(node); return node; };

  /** Colour `suit` is finished: from `start` a rocket climbs to `x`, `y` and opens there, `size` wide. Resolves when it has really started on screen. */
  function launch(suit, start, { x, y }, size) {
    const dx = start.x - x, dy = start.y - y, palm = suit === 'green', trail = palm ? 2600 : 900, ease = 'cubic-bezier(.2,.6,.4,1)';
    const lean = `rotate(${Math.atan2(-dx, dy).toFixed(3)}rad)`, long = Math.hypot(dx, dy);
    const parts = [
      // The table behind it gets a little darker for as long as it burns.
      ['<i class="hb-shade"></i>', 200, 2300, [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }]],
      ...calm() ? [
        [layer(palm ? thread('M0 0V46', 2.6) + FRONDS.map(frond).join('') : [1, 2, 3, 4, 5].map(RINGS[suit]).join('')), CLIMB, 2000, [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], 'ease-in-out'],
      ] : [
        // The palm keeps the trail of the rocket as its trunk.
        [`<i class="hb-trail${palm ? ' is-trunk' : ''}"></i>`, 0, trail, [{ transform: `${lean} scaleY(0)`, opacity: 1, easing: ease }, { transform: `${lean} scaleY(1)`, opacity: 1, offset: CLIMB / trail },
          { transform: `${lean} scaleY(1)`, opacity: 1, offset: palm ? 0.68 : 0.62 }, { transform: `${lean} scaleY(1)`, opacity: 0 }], 'linear', `left:${dx}px;top:${dy - long}px;height:${long}px`],
        ['<i class="hb-rocket"></i>', 0, CLIMB, [{ transform: `translate(${dx}px, ${dy}px) scale(.6)`, opacity: 1 }, { transform: 'none', opacity: 1 }], ease],
        ['<i class="hb-bloom"></i>', CLIMB - 20, 700, [{ transform: 'scale(.15)', opacity: 0 }, { transform: 'scale(.8)', opacity: suit === 'yellow' ? 0.4 : 0.7, offset: 0.14 }, { transform: 'scale(1)', opacity: 0 }], 'ease-out'],
        ...SHOWS[suit](size / 100),
      ],
    ];
    const show = at(`hb-show suit-${suit}`, x, y, parts.map(([html, , , , , style = '']) => html.replace(/^<(\w+)/, `<$1 style="${style}"`)).join(''), `--d:${size}px`);
    let last = 0;
    parts.forEach(([, delay, duration, frames, easing = 'linear'], i) => { show.children[i].animate(frames, { delay, duration, easing }); last = Math.max(last, delay + duration); });
    const run = show.animate([], { duration: last });
    run.onfinish = () => show.remove();
    return run.ready;
  }

  /** A card fits: a ring runs out from its firework and lights fly off, more of them the higher the number. */
  function sparkle(suit, { x, y }, size, rank) {
    if (calm()) return;
    const count = 5 + rank * 2, turn = rnd(0, 360);
    const show = at(`hb-show suit-${suit}`, x, y, `<i class="hb-wave"></i>${glint.repeat(count)}`, `--d:${size}px`);
    show.children[0].animate([{ transform: 'scale(.25)', opacity: 0.9 }, { transform: 'scale(1.15)', opacity: 0 }], { duration: 520, easing: OUT });
    for (let i = 0; i < count; i++) {
      const [dx, dy] = polar(turn + (i * 360) / count + rnd(-9, 9), size * rnd(0.4, 0.62)), w = size * rnd(0.09, 0.15), node = show.children[i + 1];
      node.style.cssText = `left:${-w / 2}px;top:${-w / 2}px;width:${w}px;height:${w}px`;
      node.animate([{ transform: 'scale(.3)', opacity: 1, easing: OUT }, { transform: `translate(${dx}px, ${dy}px) rotate(60deg)`, opacity: 1, offset: 0.55, easing: 'ease-in' }, { transform: `translate(${dx * 1.06}px, ${dy * 1.06 + size * 0.08}px) rotate(110deg) scale(.1)`, opacity: 0 }],
        { duration: rnd(560, 760), delay: i % 3 * 30 });
    }
    show.animate([], { duration: 860 }).onfinish = () => show.remove();
  }

  return { launch, sparkle };
}
