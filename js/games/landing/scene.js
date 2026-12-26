// The view through the windscreen: a small camera flying over a real ground plane. Every light has a place in the world, in metres
// from the runway threshold, and is projected again whenever the camera moves. Everything is SVG.
import { createRng } from '../../core/rng.js';
import { clamp } from '../../core/dom.js';
import { CLOUDS, boatSVG, hangarSVG, lighthouseSVG, pineSVG, planeRearSVG, terminalSVG, towerSVG, twinsSVG } from './art.js';

const NS = 'http://www.w3.org/2000/svg';
const add = (parent, tag, attrs = {}, html = '') => {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (html) node.innerHTML = html;
  parent.append(node);
  return node;
};
const f1 = (n) => Math.round(n * 10) / 10;

const RUNWAY = 620, HALF = 15, NEAR = 3;
/** Distance to the threshold for the spaces still to fly, and height for the thousands of feet still to go. */
const DISTANCE = [66, 160, 270, 400, 560, 750, 970, 1210, 1470, 1740];
const HEIGHT = [11, 30, 46, 63, 81, 99, 117];
const pick = (list, at) => { const i = clamp(Math.floor(at), 0, list.length - 2), t = clamp(at, 0, list.length - 1) - i; return list[i] + (list[i + 1] - list[i]) * t; };
export const BANK = 7.5; // degrees the horizon turns for each mark of the axis

/**
 * What each airport looks like, in a few strokes. Sea is the side with water: -1 left, 1 right, 0 both, null none. `cone`: one high mountain far away,
 * as [place across the view, height]. `humps`: steep round hills, as [place, height, half their width]. `trees`: how many firs stand beside the runway.
 */
const SCENERY = {
  YUL: { name: 'MONTRÉAL', sea: null, ridge: [.055, .03], trees: 60, ground: ['#28345a', '#141c31'], extras: [['hangar', -100, 330, 1], ['hangar', -156, 350, 1]] },
  LHR: { name: 'HEATHROW', sea: null, ridge: [.022, .014], trees: 14, crowd: 1.7, ground: ['#27315a', '#141b30'], extras: [['hangar', -100, 330, 1], ['hangar', 112, 420, 1.1], ['hangar', 166, 440, 1.1]] },
  HND: { name: 'HANEDA', sea: 1, ridge: [.03, .02], cone: [-.36, .15], crowd: 1.4, ground: ['#26345a', '#141c33'], extras: [['boat', 190, 420, 2.4], ['boat', 330, 760, 3], ['boat', 120, -160, 1.6], ['boat', 250, -520, 2], ['hangar', -142, 300, 1], ['hangar', -196, 330, 1]] },
  OSL: { name: 'OSLO', sea: null, ridge: [.05, .036], trees: 130, crowd: .7, snow: true, ground: ['#2b385c', '#151e33'], extras: [['hangar', -100, 330, 1]] },
  ATL: { name: 'ATLANTA', sea: null, ridge: [.018, .012], trees: 34, crowd: 2, ground: ['#2a3355', '#151b2e'], extras: [['hangar', -100, 330, 1], ['hangar', -156, 350, 1], ['hangar', 112, 420, 1.1], ['hangar', 166, 440, 1.1]] },
  PRG: { name: 'PRAHA', sea: null, ridge: [.034, .024], trees: 46, crowd: 1.3, ground: ['#2b3558', '#151c30'], extras: [['hangar', -100, 330, 1], ['hangar', 112, 420, 1.1]] },
  TGU: { name: 'TONCONTÍN', sea: null, ridge: [.125, .085], trees: 26, crowd: 1.6, ground: ['#2d3452', '#161b2c'], extras: [['hangar', -100, 330, .8]] },
  GIG: { name: 'GALEÃO', sea: 1, ridge: [.045, .02], humps: [[-.34, .15, .1], [-.2, .085, .13], [.3, .12, .09]], crowd: 1.7, ground: ['#28345a', '#141c31'], extras: [['boat', 190, 420, 2.4], ['boat', 120, -160, 1.6], ['boat', 330, 760, 3], ['hangar', -142, 300, 1]] },
  KEF: { name: 'KEFLAVÍK', sea: 1, ridge: [.05, .02], snow: true, crowd: .45, ground: ['#2a3150', '#13182a'], extras: [['lighthouse', 150, 300, 1.2], ['boat', 250, -520, 2], ['hangar', -142, 300, 1]] },
  KUL: { name: 'KUALA LUMPUR', sea: null, ridge: [.05, .032], crowd: 1.5, ground: ['#27365a', '#131d30'], extras: [['twins', 250, 900, 2], ['hangar', -100, 330, 1], ['hangar', -156, 350, 1]] },
  PBH: { name: 'PARO', sea: null, ridge: [.24, .15], trees: 84, crowd: .4, snow: true, ground: ['#263454', '#121b2d'], extras: [] },
};

const COLOURS = { white: '#fff4dc', amber: '#ffc65c', green: '#6ff0a4', red: '#ff5a4a', blue: '#6db3ff', town: '#f3b765', dim: '#8d9ccb' };
const SIZES = [.55, .85, 1.25, 1.8, 2.6, 3.8, 5.4]; // radii in px a light can have

/** @param {string} airport   its code, like YUL */
export function createScene(airport, calm) {
  const look = SCENERY[airport] ?? SCENERY.YUL, rng = createRng(`landing-scenery-${airport}`);
  const between = (a, b) => a + rng.next() * (b - a);
  const node = document.createElementNS(NS, 'svg');
  node.setAttribute('class', 'lp-world');
  node.setAttribute('aria-hidden', 'true');
  const defs = add(node, 'defs', {}, `
    <linearGradient id="lp-sky" gradientUnits="userSpaceOnUse" x1="0" y1="-400" x2="0" y2="0"><stop offset="0" stop-color="#090e20"/><stop offset=".42" stop-color="#121b3c"/><stop offset=".76" stop-color="#222c5a"/><stop offset=".92" stop-color="#40406e"/><stop offset="1" stop-color="#6b5272"/></linearGradient>
    <linearGradient id="lp-land" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${look.ground[0]}"/><stop offset=".35" stop-color="${look.ground[1]}"/><stop offset="1" stop-color="#0b1020"/></linearGradient>
    <radialGradient id="lp-glow"><stop offset="0" stop-color="#ffcf7a" stop-opacity=".62"/><stop offset=".4" stop-color="#ff9e62" stop-opacity=".22"/><stop offset="1" stop-color="#ff9e62" stop-opacity="0"/></radialGradient>
    <radialGradient id="lp-moonlight"><stop offset="0" stop-color="#dfe6ff" stop-opacity=".22"/><stop offset="1" stop-color="#dfe6ff" stop-opacity="0"/></radialGradient>`);
  const part = (query) => defs.querySelector(query);
  const roll = add(node, 'g'), world = add(roll, 'g');

  // ------------------------------------------------------------ far away: only turns and tilts with us
  const sky = add(world, 'rect', { fill: 'url(#lp-sky)' });
  const stars = add(world, 'path', { class: 'stars' }), bright = [0, 1, 2].map((i) => add(world, 'path', { class: `stars is-bright t${i}` }));
  const moon = add(world, 'g', { class: 'moon' }, '<circle r="150" fill="url(#lp-moonlight)"/><circle r="34" fill="#f5f0e6"/><path d="M34 0A34 34 0 0 1 -14 31 40 40 0 0 0 14 -31 34 34 0 0 1 34 0z" fill="#d6d2d6"/><g fill="#dcd7d4"><circle cx="-12" cy="-10" r="6"/><circle cx="-4" cy="12" r="4"/><circle cx="-20" cy="7" r="3"/></g>');
  const back = add(world, 'path', { class: 'ridge ridge--back' }), snow = add(world, 'path', { class: 'ridge ridge--snow' }), front = add(world, 'path', { class: 'ridge ridge--front' });
  const glow = add(world, 'ellipse', { fill: 'url(#lp-glow)' });
  const ground = add(world, 'rect', { fill: 'url(#lp-land)' });
  const fields = [add(world, 'path', { class: 'field' }), add(world, 'path', { class: 'field is-low' })];
  const shore = add(world, 'path', { class: 'shore' }), glints = add(world, 'path', { class: 'glints' });

  // ------------------------------------------------------------ the ground: lights and runway
  const asphalt = add(world, 'path', { class: 'asphalt' }), paint = add(world, 'path', { class: 'paint' });
  const buckets = {}; // colour -> per size { halo, core }
  const lamps = add(world, 'g', { class: 'lamps' });
  for (const [name, colour] of Object.entries(COLOURS)) {
    buckets[name] = SIZES.map((r) => ({
      halo: r > 1 ? add(lamps, 'path', { stroke: colour, 'stroke-width': f1(r * 5.2), opacity: .17 }) : null,
      core: add(lamps, 'path', { stroke: colour, 'stroke-width': f1(r * 2), opacity: name === 'dim' ? .7 : 1 }), had: false,
    }));
  }
  const lights = []; // [x, z, colour, size]
  const light = (x, z, colour, size = 1) => lights.push([x, z, colour, size]);
  for (let z = 0; z <= RUNWAY; z += 20) for (const x of [-HALF, HALF]) light(x, z, z > RUNWAY - 170 ? 'amber' : 'white', 1.5);
  for (let z = 12; z < RUNWAY; z += 14) light(0, z, z > RUNWAY - 120 ? 'red' : 'white', .5);
  for (let x = -HALF - 4; x <= HALF + 4; x += 2.7) { light(x, -1, 'green', 1.05); light(x, RUNWAY + 2, 'red', 1.25); }
  for (let z = -300; z < 0; z += 22) for (let x = -2; x <= 2; x++) light(x * 1.7, z, 'white', 1);
  for (let x = -9; x <= 9; x += 1.6) light(x, -150, 'white', .9);
  for (let z = 24; z < 440; z += 26) for (const x of [-8, -6.4, -4.8, 4.8, 6.4, 8]) light(x, z, 'white', .6);
  for (let i = 0; i < 4; i++) light(-HALF - 9 - i * 3, 55, i < 2 ? 'red' : 'white', 1.3);
  for (let z = 0; z < RUNWAY; z += 26) { light(46, z, 'blue', .7); light(60, z, 'blue', .6); }
  const dry = (x, z) => (look.sea === null ? true : look.sea === 0 ? Math.hypot(x / 1.3, z - 320) < 380 : x * -look.sea > 34 + 26 * Math.sin(z / 170));
  const towns = look.sea === 0 ? [[110, 300, 40, 26], [-90, 210, 36, 16], [140, 480, 50, 18]] : [[230, 260, 90, 46], [420, 900, 160, 40], [260, -420, 120, 34], [620, 420, 170, 40], [160, -950, 110, 26], [-300, 700, 130, 34], [-420, -300, 150, 34], [340, -1450, 130, 24], [-240, -1050, 120, 24], [90, 760, 60, 24], [150, -640, 60, 34], [300, -180, 80, 40], [210, -1230, 80, 26], [430, -820, 120, 34], [-170, -520, 70, 24], [260, 1540, 110, 36], [560, 1900, 170, 40], [-330, 1760, 130, 30], [180, 2280, 120, 34]];
  for (const [cx, cz, spread, count] of towns) for (let i = 0; i < count * (look.crowd ?? 1); i++) {
    const a = between(0, 6.283), r = spread * Math.sqrt(-2 * Math.log(1 - rng.next() * .95)) * .7, x = cx + Math.cos(a) * r * 1.3, z = cz + Math.sin(a) * r;
    if (dry(x, z) && (Math.abs(x) > 70 || z > RUNWAY + 60 || z < -340)) light(x, z, rng.next() < .7 ? 'town' : 'dim', between(.6, 1.25));
  }
  if (look.sea === null || look.sea) for (let z = -1700; z < 2300; z += 38) { // a road along the shore or the valley
    const x = (look.sea ?? 1) * -1 * (52 + 26 * Math.sin(z / 170)) * (z > -340 && z < RUNWAY + 60 ? 1.7 : 1);
    light(x, z, 'town', .8);
  }
  // Fields, so the dark land has something that moves past as well.
  const plots = [];
  if (look.sea !== 0) for (let z = -1800; z < 2300; z += 105) for (let x = -760; x < 760; x += 118) {
    if (rng.next() < .42 || !dry(x + 50, z + 40) || !dry(x, z) || (Math.abs(x + 50) < 118 && z > -120 && z < RUNWAY + 40)) continue;
    plots.push([x + between(0, 14), x + between(76, 112), z, z + between(60, 98), rng.next() < .55 ? 0 : 1, between(-16, 16)]);
  }
  const waves = look.sea === null ? [] : Array.from({ length: 190 }, () => [between(-700, 700), between(-1700, 2300), between(5, 26)]).filter(([x, z]) => !dry(x, z));

  // ------------------------------------------------------------ things that stand up
  const things = [];
  const stand = (html, x, z, size = 1, y = 0, cls = '') => things.push({ g: null, html, x, z, y, size, cls });
  for (let i = 0; i < (look.trees ?? 0); i++) { const side = rng.next() < .5 ? -1 : 1; stand(pineSVG, side * between(70, 420), between(-1500, 900), between(1, 2.1)); }
  const parts = { boat: boatSVG, hangar: hangarSVG, lighthouse: lighthouseSVG, twins: twinsSVG };
  stand(terminalSVG(look.name), look.sea === -1 ? 118 : -118, RUNWAY + 60, 1.25);
  stand(towerSVG, look.sea === -1 ? 236 : -226, 560, 1.15);
  for (const [kind, x, z, size] of look.extras) stand(parts[kind], x, z, size, 0, kind);
  for (let i = 0; i < 9; i++) stand(CLOUDS[i % CLOUDS.length], (i % 2 ? 1 : -1) * between(60, 330), -1560 + i * 165 + between(-40, 40), between(.5, .95), between(78, 170), 'cloud');
  things.sort((a, b) => b.z - a.z);
  const standing = add(world, 'g');
  for (const t of things) t.g = add(standing, 'g', { class: `thing ${t.cls}`, visibility: 'hidden' }, t.html);

  // ------------------------------------------------------------ the camera
  let W = 1, H = 1, window_ = 1, sized = false; // window_: height of the part that is not behind the panel
  const cam = { d: DISTANCE[6], h: HEIGHT[6], roll: 0, pitch: 0, yaw: 0, s: 0, open: 0, shake: 0, rush: 0, blur: 0 }; // blur: metres a light travels while we look
  let planes = [], frame = 0, stop = null;
  const air = add(world, 'g', { class: 'air' });

  const pose = ({ togo, alt, tilt, space }) => ({ d: pick(DISTANCE, togo) * (alt < 1 ? .3 + .7 * alt : 1), h: pick(HEIGHT, alt), roll: -tilt * BANK, pitch: 0, yaw: 0, s: space, shake: 0, rush: 0, blur: 0 });

  function resize(w, h, visible) {
    if (w === W && h === H && visible === window_ && sized) return;
    W = w; H = h; window_ = visible; sized = w > 0 && h > 0;
    node.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const R = Math.hypot(W, H) * 1.3, f = focal();
    for (const [k, v] of Object.entries({ x: -R, y: -R, width: 2 * R, height: R })) { sky.setAttribute(k, f1(v)); ground.setAttribute(k, f1(k === 'y' ? 0 : v)); }
    const skies = createRng('landing-stars'), spots = Array.from({ length: 250 }, () => [(skies.next() - .5) * 2 * Math.max(W, 700) * .9, -(skies.next() ** .8) * Math.max(window_, 300) * 1.25 - 18]);
    const dots = (from, to) => spots.slice(from, to).map(([x, y]) => `M${f1(x)} ${f1(y)}h0`).join('');
    stars.setAttribute('d', dots(0, 214));
    bright.forEach((p, i) => p.setAttribute('d', dots(214 + i * 12, 226 + i * 12)));
    part('#lp-sky').setAttribute('y1', f1(-window_ * .62));
    moon.setAttribute('transform', `translate(${f1(clamp(-W * .165, -330, -70))} ${f1(-window_ * .29)}) scale(${f1(clamp(f / 400, .5, 1.3))})`);
    const hills = (level, step, seed) => {
      const r = createRng(`landing-ridge-${airport}-${seed}`); let d = `M${f1(-R)} 0`, caps = '';
      for (let x = -R; x < R; x += step * (.7 + r.next() * .6)) {
        const y = -f * level * (.45 + r.next() * .75), w = step * .62;
        d += `L${f1(x)} ${f1(y)}L${f1(x + w)} ${f1(y * .5)}`;
        if (look.snow && y < -f * level * .7) { const k = .2; caps += `M${f1(x)} ${f1(y)}L${f1(x + w * k * 1.6)} ${f1(y + -y * .5 * k * 1.6)}l${f1(-w * .16)} ${f1(-y * .02)}l${f1(-w * .1)} ${f1(-y * .07)}l${f1(-w * .14)} ${f1(y * .06)}l${f1(-w * .1)} ${f1(-y * .04)}z`; }
      }
      return [`${d}L${f1(R)} 0z`, caps];
    };
    let [far, caps] = hills(look.ridge[0], f * .42, 1);
    if (look.cone) { // its slopes get steeper towards the top, and the snow has a ragged edge
      const x = look.cone[0] * Math.min(W, 1500), y = -look.cone[1] * f, p = (u, v) => `${f1(x + u * f)} ${f1(y * v)}`;
      far += `M${p(-.46, 0)}Q${p(-.16, .16)} ${p(-.035, 1)}L${p(.035, 1)}Q${p(.16, .16)} ${p(.46, 0)}z`;
      caps += `M${p(-.035, 1)}L${p(.035, 1)}L${p(.078, .66)}L${p(.05, .72)}L${p(.03, .6)}L${p(.004, .7)}L${p(-.026, .58)}L${p(-.05, .7)}L${p(-.08, .65)}z`;
    }
    for (const [at, height, half] of look.humps ?? []) { const x = at * Math.min(W, 1500), p = (u, v) => `${f1(x + u * half * f)} ${f1(-v * height * f)}`; far += `M${p(-1, 0)}C${p(-.72, .2)} ${p(-.62, 1)} ${p(-.12, 1)}C${p(.34, 1)} ${p(.5, .3)} ${p(1, 0)}z`; }
    back.setAttribute('d', far); snow.setAttribute('d', caps); front.setAttribute('d', hills(look.ridge[1], f * .27, 2)[0]);
    draw();
  }

  const focal = () => clamp(window_ * 1.12, W * .26, W * 1.25);

  function draw() {
    if (!sized) return;
    const f = focal() * (1 + cam.open * .25), jolt = cam.shake ? () => (Math.random() - .5) * cam.shake * f * .02 : () => 0;
    const cy = window_ * .46 + (H * .5 - window_ * .46) * cam.open;
    roll.setAttribute('transform', `translate(${f1(W / 2 + jolt())} ${f1(cy + jolt())}) rotate(${f1(cam.roll)})`);
    const lift = -cam.pitch * f;
    world.setAttribute('transform', `translate(0 ${f1(lift)})`);
    const X = (x, z) => ((x / z) + cam.yaw) * f, Y = (z, y = 0) => ((cam.h - y) / z) * f, wide = W * .75 + 60, deep = H * .9 + Math.abs(lift);

    // lights
    const paths = {};
    for (const [x, z0, colour, size] of lights) {
      const z = z0 + cam.d;
      if (z < NEAR || z > 2600) continue;
      const px = X(x, z), py = Y(z);
      if (px < -wide || px > wide || py > deep) continue;
      const r = clamp((size * .36 * f) / z, .5, 5.4) * (z > 700 ? clamp(1500 / z, .75, 1) : 1);
      let i = 0; while (i < SIZES.length - 1 && SIZES[i] < r * .92) i++;
      const zz = z + cam.blur;
      ((paths[colour] ??= [])[i] ??= []).push(cam.blur > .4 && z < 190 ? `M${f1(px)} ${f1(py)}L${f1(X(x, zz))} ${f1(Y(zz))}` : `M${f1(px)} ${f1(py)}h0`);
    }
    for (const [colour, sizes] of Object.entries(buckets)) sizes.forEach((b, i) => {
      const d = paths[colour]?.[i]?.join('') ?? '';
      if (!d && !b.had) return;
      b.had = !!d; b.core.setAttribute('d', d); b.halo?.setAttribute('d', d);
    });

    // runway, its markings, the water
    const quad = (x1, x2, z1, z2) => { const a = Math.max(z1 + cam.d, .7), b = Math.max(z2 + cam.d, .7); return b <= .7 ? '' : `M${f1(X(x1, a))} ${f1(Y(a))}L${f1(X(x1, b))} ${f1(Y(b))}L${f1(X(x2, b))} ${f1(Y(b))}L${f1(X(x2, a))} ${f1(Y(a))}z`; };
    asphalt.setAttribute('d', quad(-HALF - 2, HALF + 2, -12, RUNWAY + 14) + quad(44, 62, -4, RUNWAY));
    let marks = '';
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) marks += quad(s * (2.4 + i * 1.9), s * (3.5 + i * 1.9), 6, 26);
    for (let z = 44; z < RUNWAY - 20; z += 24) marks += quad(-.3, .3, z, z + 13);
    for (const s of [-1, 1]) marks += quad(s * (HALF - 2.6), s * (HALF - 2.1), 0, RUNWAY);
    for (const z of [70, 130, 190]) for (const s of [-1, 1]) marks += quad(s * 5, s * 8, z, z + 15);
    paint.setAttribute('d', marks);
    if (plots.length) {
      const d = ['', ''];
      for (const [x1, x2, z1, z2, dark, skew] of plots) {
        const a = z1 + cam.d, b = z2 + cam.d;
        if (b < 26 || a > 1500) continue;
        const n = Math.max(a, 16);
        if (Math.min(Math.abs(X(x1, n)), Math.abs(X(x2, n))) > wide * 2.4) continue;
        d[dark] += `M${f1(X(x1, n))} ${f1(Y(n))}L${f1(X(x1 + skew, b))} ${f1(Y(b))}L${f1(X(x2 + skew, b))} ${f1(Y(b))}L${f1(X(x2, n))} ${f1(Y(n))}z`;
      }
      fields.forEach((p, i) => p.setAttribute('d', d[i]));
    }
    if (look.sea) {
      let line = '';
      for (let z = 5400; z >= -1700; z -= z > 2400 ? 500 : 60) { const zz = z + cam.d; if (zz > NEAR * 3) line += `${line ? 'L' : 'M'}${f1(clamp(X(-look.sea * (34 + 26 * Math.sin(z / 170)), zz), -3 * wide, 3 * wide))} ${f1(Math.min(Y(zz), 3 * deep))}`; }
      shore.setAttribute('d', line && `${line}L${look.sea * 4 * wide} ${f1(3 * deep)}L${look.sea * 4 * wide} 0z`);
    }
    if (waves.length) glints.setAttribute('d', waves.map(([x, z0, w]) => { const z = z0 + cam.d; if (z < 8) return ''; const px = X(x, z), py = Y(z); return Math.abs(px) > wide || py > deep ? '' : `M${f1(px)} ${f1(py)}h${f1(clamp((w / z) * f, 1.5, 90))}`; }).join(''));

    // glow over the airport
    const zg = Math.max(cam.d + RUNWAY * .5, 40), rg = clamp((170 / zg) * f, 34, f * .8);
    for (const [k, v] of Object.entries({ cx: X(0, zg), cy: Math.min(Y(zg), 30), rx: rg * 1.9, ry: rg * .8, opacity: clamp(zg / 260, .35, 1) })) glow.setAttribute(k, k === 'opacity' ? Math.round(v * 100) / 100 : f1(v));

    // buildings, trees, clouds
    for (const t of things) {
      const z = t.z + cam.d, k = (t.size * f) / z, px = X(t.x, z), py = Y(z, t.y);
      const seen = z > 14 && z < 2300 && Math.abs(px) < wide + 130 * k && py < deep + 60 * k && !(t.cls === 'cloud' && k > 9);
      if (seen !== t.seen) { t.seen = seen; t.g.setAttribute('visibility', seen ? 'visible' : 'hidden'); }
      if (!seen) continue;
      t.g.setAttribute('transform', `translate(${f1(px)} ${f1(py)}) scale(${Math.round(k * 1000) / 1000})`);
      if (t.cls === 'cloud') t.g.setAttribute('opacity', f1(clamp((z - 40) / 160, 0, .92) * clamp((2300 - z) / 500, 0, 1)));
    }
    for (const p of planes) if (!p.leaving) seat(p, f);
  }

  // ------------------------------------------------------------ other planes
  // Where the planes of one space fly, seen from right behind them: beside the runway, never in front of it.
  const PLACES = [[.62, -.2], [-.6, -.31], [.3, -.42], [-.3, -.5], [.86, -.36]];
  const span = () => clamp(W * .2, 84, 250) / 200;

  function seat(p, f = focal()) {
    const k = Math.max(p.space - cam.s, -.4), far = 1 / (1 + 1.05 * Math.max(k, 0)), [ax, ay] = PLACES[p.nth], side = p.space % 2 ? -1 : 1;
    const reach = Math.min(W * .5, 700), hit = p.space === Math.round(cam.s) && p.nth === 0 ? cam.rush : 0;
    const x = (side * ax * reach * (far * .92 + .05)) * (1 - hit) + cam.yaw * f, y = (ay * window_ * (far * .82 + .1)) * (1 - hit) - 6 + hit * 20, s = span() * far * (1 + hit * 4.6);
    p.at = [x, y, s];
    p.g.setAttribute('transform', `translate(${f1(x)} ${f1(y)}) scale(${Math.round(s * 1000) / 1000})`);
    p.g.style.opacity = k < -.2 ? 0 : 1;
  }

  /** Makes the sky match the number of planes per space. If `fresh`, the ones that are gone turn away and new ones fly in, otherwise that just is so. */
  function traffic(counts, fresh = false) {
    const want = new Set();
    counts.forEach((n, space) => { for (let nth = 0; nth < Math.min(n, PLACES.length); nth++) want.add(`${space}:${nth}`); });
    for (const p of planes.filter((q) => !q.leaving && !want.has(q.id))) if (fresh && !calm.matches) leave(p); else { p.g.remove(); planes = planes.filter((q) => q !== p); }
    for (const id of [...want].sort((a, b) => parseInt(b, 10) - parseInt(a, 10))) {
      if (planes.some((p) => p.id === id && !p.leaving)) continue;
      const [space, nth] = id.split(':').map(Number), g = add(air, 'g', { class: `plane b${(space * 2 + nth) % 4}` }, planeRearSVG);
      const p = { id, space, nth, g, leaving: false, at: [0, 0, 1] };
      planes.push(p);
      const nearer = planes.filter((q) => q !== p && q.space < space).sort((a, b) => b.space - a.space)[0];
      if (nearer) air.insertBefore(g, nearer.g);
      seat(p);
      if (fresh && !calm.matches && space >= cam.s) {
        const [x, y, s] = p.at, from = x < 0 ? -1 : 1, away = Math.min(W * .42, 460);
        g.animate([{ transform: `translate(${x + from * away}px, ${y - window_ * .16}px) rotate(${-from * 26}deg) scale(${s * 1.5})`, opacity: 0 }, { transform: `translate(${x + from * away * .2}px, ${y - 4}px) rotate(${-from * 14}deg) scale(${s * 1.08})`, opacity: 1, offset: .6 }, { transform: `translate(${x}px, ${y}px) rotate(0deg) scale(${s})` }],
          { duration: 1300, easing: 'cubic-bezier(.2,.5,.3,1)' });
      }
    }
  }

  function leave(p) {
    p.leaving = true;
    const [x, y, s] = p.at, side = x < 0 ? -1 : 1, away = Math.min(W * .42, 460);
    const at = (dx, dy, r, k) => `translate(${x + dx}px, ${y + dy}px) rotate(${r}deg) scale(${s * k})`;
    p.g.animate([{ transform: at(0, 0, 0, 1) }, { transform: at(side * away * .12, -6, side * 34, 1.02), offset: .3 }, { transform: at(side * away, -window_ * .3, side * 40, .7), opacity: 0 }],
      { duration: 1500, easing: 'cubic-bezier(.5,0,.7,.6)', fill: 'forwards' }).onfinish = () => { p.g.remove(); planes = planes.filter((q) => q !== p); };
  }

  // ------------------------------------------------------------ movement
  const EASE = { inOut: (t) => (t < .5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2), out: (t) => 1 - (1 - t) ** 3, in: (t) => t * t, line: (t) => t };

  /** Runs the camera through steps { to, ms, ease, then }. A new flight takes over from wherever the last one is. */
  function fly(steps) {
    halt();
    const queue = steps.slice();
    let step = null, from = null, began = 0;
    const next = (now) => { step = queue.shift(); if (!step) { frame = 0; stop = null; return false; } from = { ...cam }; began = now; step.first?.(); return true; };
    const tick = (now) => {
      if (!step && !next(now)) return;
      const t = step.ms > 0 && !calm.matches ? clamp((now - began) / step.ms, 0, 1) : 1, e = EASE[step.ease ?? 'inOut'](t);
      for (const [k, v] of Object.entries(step.to)) cam[k] = from[k] + (v - from[k]) * e;
      draw();
      if (t >= 1) { step.then?.(); step = null; if (!queue.length) { frame = 0; stop = null; return; } }
      frame = requestAnimationFrame(tick);
    };
    stop = () => { cancelAnimationFrame(frame); frame = 0; };
    frame = requestAnimationFrame(tick);
  }
  function halt() { stop?.(); stop = null; }
  function jump(to) { halt(); Object.assign(cam, to); draw(); }

  return { node, defs, cam, pose, resize, traffic, fly, jump, get moving() { return !!stop; }, destroy: halt };
}
