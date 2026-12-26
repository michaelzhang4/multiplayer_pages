// Everything in the cockpit that is a picture, drawn in code. Trusted static markup: numbers are the only thing that goes in.

const n1 = (n) => Math.round(n * 10) / 10;
export const polar = (deg, r) => [n1(Math.sin((deg * Math.PI) / 180) * r), n1(-Math.cos((deg * Math.PI) / 180) * r)];
const arc = (from, to, r) => { const [x, y] = polar(from, r), [u, v] = polar(to, r); return `M${x} ${y}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${u} ${v}`; };
const around = (count, fn) => Array.from({ length: count }, (_, i) => fn((i * 360) / count, i)).join('');

const SPOTS = {
  1: [[50, 50]], 2: [[29, 29], [71, 71]], 3: [[27, 27], [50, 50], [73, 73]], 4: [[29, 29], [71, 29], [29, 71], [71, 71]],
  5: [[27, 27], [73, 27], [50, 50], [27, 73], [73, 73]], 6: [[29, 25], [71, 25], [29, 50], [71, 50], [29, 75], [71, 75]],
};
/** The spots of a die, on 100 x 100. */
export const pipsSVG = (n) => SPOTS[n].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9.800"/>`).join('');

// ---------------------------------------------------------------- small symbols

export const cupSVG = '<svg class="lp-cup" viewBox="0 0 24 24" aria-hidden="true"><path class="steam" d="M8.500 6.500c-1.500-1.600 1.500-2.600 0-4.500M13 6.500c-1.500-1.600 1.500-2.600 0-4.500"/><path class="handle" d="M16.500 11.500h1.800a2.700 2.700 0 0 1 0 5.400h-2.300"/><path class="body" d="M3.800 9h13.400v6.200a5.500 5.500 0 0 1-5.500 5.500H9.300a5.500 5.500 0 0 1-5.500-5.500z"/></svg>';
export const rerollSVG = '<svg class="lp-again" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.600-5.900"/><path d="M20.300 2.600v4.600h-4.600"/><circle cx="12" cy="12" r="2.300"/></svg>';
export const wavesSVG = '<svg class="lp-waves" viewBox="0 0 60 60" aria-hidden="true"><circle class="dot" cx="30" cy="30" r="5"/><path d="M20 40a14 14 0 0 1 0-20M40 20a14 14 0 0 1 0 20"/><path d="M13 47a24 24 0 0 1 0-34M47 13a24 24 0 0 1 0 34"/></svg>';

/** Plane from above, nose to the right: traffic on the approach strip. */
export const planeTopSVG = '<svg class="lp-plane" viewBox="0 0 24 24" aria-hidden="true"><path d="M22.500 12c0-1.100-1.500-1.800-3.300-1.800h-4.500L9.300 2.200H6.900l2.700 8H5.300L3.300 7.700H1.600L2.900 12l-1.300 4.300h1.700l2-2.500h4.300l-2.700 8h2.400l5.400-8h4.500c1.800 0 3.300-.7 3.300-1.800z"/></svg>';

/** The airport on the strip: a runway running away from us, with its lights on. */
export const airportSVG = '<svg class="lp-port" viewBox="0 0 40 28" aria-hidden="true"><path class="road" d="M16.500 3h7L34 27H6z"/><path class="line" d="M20 5v3M20 11v4M20 18.500v6"/><g class="lamps"><circle cx="15" cy="4" r="1.100"/><circle cx="25" cy="4" r="1.100"/><circle cx="12.300" cy="10" r="1.400"/><circle cx="27.700" cy="10" r="1.400"/><circle cx="8.800" cy="17" r="1.700"/><circle cx="31.200" cy="17" r="1.700"/><circle cx="4.600" cy="25.500" r="2.100"/><circle cx="35.400" cy="25.500" r="2.100"/></g></svg>';

/** The traffic die before it falls: a plane instead of a number. */
export const skyDieSVG = '<svg viewBox="0 0 100 100" aria-hidden="true"><path transform="translate(50 50) rotate(-45) scale(3.300) translate(-12 -12)" d="M22.500 12c0-1.100-1.500-1.800-3.300-1.800h-4.500L9.300 2.200H6.900l2.700 8H5.300L3.300 7.700H1.600L2.900 12l-1.300 4.300h1.700l2-2.500h4.300l-2.700 8h2.400l5.400-8h4.500c1.800 0 3.300-.7 3.300-1.800z"/></svg>';

/** The five positions of the axis from left to right: an arrow where this curve lets the plane go on, a cross where it does not. */
export const curveSVG = (allowed) => `<svg class="lp-curve" viewBox="0 0 60 12" aria-hidden="true">${[-2, -1, 0, 1, 2].map((t) => { const x = 30 + t * 12; return allowed.includes(t) ? `<path class="go" d="M${x} 1l5.200 9.500h-10.400z"/>` : `<path class="no" d="M${x - 2.6} 3.700l5.200 5.200M${x + 2.6} 3.700l-5.200 5.200"/>`; }).join('')}</svg>`;

/** What leaks out of the tank. */
export const dropSVG = '<svg class="lp-leak" viewBox="0 0 40 40" aria-hidden="true"><path class="tank" d="M7 4h26v9a4 4 0 0 1-4 4h-6.500M7 4v9a4 4 0 0 0 4 4h6"/><path class="drip" d="M20 14c3.600 5 6 8.300 6 12.200a6 6 0 0 1-12 0C14 22.300 16.400 19 20 14z"/><path class="puddle" d="M9 37h22"/></svg>';

/** The ability cards: what it takes, and what comes of it. */
const PAIR = (sign) => `<rect x="2.500" y="2.500" width="7" height="7" rx="1.900"/><rect x="14.500" y="2.500" width="7" height="7" rx="1.900"/><path d="${sign}"/>`, icon = (body) => `<svg class="lp-ability__icon" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
export const CARD_ICONS = {
  anticipation: icon('<rect x="3" y="9.500" width="11.500" height="11.500" rx="3"/><circle class="full" cx="8.750" cy="15.250" r="1.900"/><path d="M10 4.700a8.300 8.300 0 0 1 10 7.600M22.500 9.300l-2.500 3.300-3.300-2.400"/>'),
  adaptation: icon('<rect x="7.200" y="7.200" width="9.600" height="9.600" rx="2.600"/><circle class="full" cx="12" cy="12" r="1.700"/><path d="M3.300 19V6M1 8.500L3.300 6l2.300 2.500M20.700 5v13M18.400 15.500l2.300 2.500 2.300-2.500"/>'),
  mastery: icon(`${PAIR('M11 4.800h2M11 7.200h2')}<path d="M16.300 18.400a4.500 4.500 0 1 1-1.500-4.200M15.600 11.700v3h-3"/>`),
  synchronisation: icon(`${PAIR('M10.700 6h2.600M12 4.700v2.600')}<rect class="full" x="7" y="12.500" width="10" height="10" rx="2.600"/><path class="cut" d="M9.600 20l1.800-2.300-2-.9M14.700 14.800l-3.300 2.900.5 2.600M14.700 14.800l-1.800 3.600"/>`),
  together: icon('<rect x="2" y="8.200" width="7.600" height="7.600" rx="2"/><rect class="full" x="14.400" y="8.200" width="7.600" height="7.600" rx="2"/><path d="M6 5.200c3.200-3 8.800-3 12 0M18.300 2v3.400h-3.400M18 18.800c-3.200 3-8.800 3-12 0M5.700 22v-3.400h3.400"/>'),
  control: icon(`${PAIR('M11 4.800h2M11 7.200h2')}<path d="M6.500 13.500h9v4a4 4 0 0 1-4 4h-1a4 4 0 0 1-4-4zM15.500 14.700h1.200a1.900 1.900 0 0 1 0 3.800h-1.300"/>`),
};

// ---------------------------------------------------------------- behind the wells

/** Control yoke: the axis wells sit between its horns. */
export const yokeSVG = '<svg class="lp-yoke" viewBox="0 0 100 100" aria-hidden="true"><path class="horn" d="M12 18v36c0 21 13 30 38 30s38-9 38-30V18"/><path class="grip" d="M12 16v24M88 16v24"/><path class="column" d="M50 84v14"/></svg>';

/** Fan of an engine: the engine wells sit in its middle. */
export const fanSVG = `<svg class="lp-fan" viewBox="-50 -50 100 100" aria-hidden="true"><circle class="duct" r="48"/><g class="blades">${around(14, (d) => `<path d="M-2 -20Q5 -32 -1 -45L7 -44Q12 -31 4 -20Z" transform="rotate(${n1(d)})"/>`)}</g></svg>`;

/** Rocker of a switch: tips over when the switch goes on. */
export const leverSVG = '<svg class="lp-lever" viewBox="0 0 40 40" aria-hidden="true"><rect class="base" x="11" y="15" width="18" height="10" rx="5"/><g class="stick"><path d="M20 20V7"/><circle cx="20" cy="6.500" r="5"/></g></svg>';

// ---------------------------------------------------------------- progress pictures

/** The plane from the front. Each leg comes down with its switch. */
export const gearSVG = `<svg class="lp-legs" viewBox="0 0 64 60" aria-hidden="true">
  <g class="leg" data-leg="0"><path d="M19 30v15"/><rect x="14.500" y="42" width="9" height="13" rx="3.500"/></g>
  <g class="leg" data-leg="1"><path d="M32 34v12"/><rect x="28" y="44" width="8" height="12" rx="3.500"/></g>
  <g class="leg" data-leg="2"><path d="M45 30v15"/><rect x="40.500" y="42" width="9" height="13" rx="3.500"/></g>
  <path class="hull" d="M1 22.500l22 1.500a9.500 9.500 0 0 1 18 0l22-1.500v2.300L40.500 32a9.500 9.500 0 0 1-17 0L1 24.800zM30.900 6h2.200l.9 13h-4z"/><circle class="hull" cx="14" cy="29" r="4"/><circle class="hull" cx="50" cy="29" r="4"/>
  <path class="glass" d="M26 24.500a6.800 6.800 0 0 1 12 0z"/></svg>`;

/** A wing seen from its tip. The flap bends further down with every switch. */
export const wingSVG = `<svg class="lp-wing" viewBox="0 0 120 56" aria-hidden="true"><path class="air" d="M4 15C22 4 52 2 78 10S108 18 117 17"/>
  <path class="hull" d="M8 26C8 17 22 13 38 13c18 0 34 4 46 9.500v7C66 33 28 34 16 32.500 10 31.500 8 29.500 8 26z"/><g class="flap"><path class="hull" d="M83 22.500l28 7.500c1.500.5 1.500 2 0 2L83 30.500a4 4 0 0 1 0-8z"/></g><circle class="hinge" cx="84" cy="26.500" r="2.200"/></svg>`;

// ---------------------------------------------------------------- dials

export const TILT_STEP = 19; // degrees on the axis scale per mark

export function axisDialSVG() {
  // Each mark is a line, or in a curve an arrow or a cross, like on the strip.
  const marks = [-2, -1, 0, 1, 2].map((t) => {
    const [x, y] = polar(t * TILT_STEP, 47), [u, v] = polar(t * TILT_STEP, t ? 40 : 37.5);
    return `<g class="spot" data-tilt="${t}"><path class="mark${t ? '' : ' is-level'}" d="M${x} ${y}L${u} ${v}"/><g transform="rotate(${t * TILT_STEP}) translate(0 -44)"><path class="go" d="M0 5.500l-6.200 -10.500h12.400z"/><path class="no" d="M-3 -3l6 6M3 -3l-6 6"/></g></g>`;
  }).join('');
  const stops = [-3, 3].map((t) => { const [x, y] = polar(t * TILT_STEP, 43.5); return `<path class="stop" d="M${x - 3.6} ${y - 3.6}l7.200 7.200M${x + 3.6} ${y - 3.6}l-7.200 7.200"/>`; }).join('');
  return `<svg class="lp-dial lp-dial--axis" viewBox="-60 -60 120 120" aria-hidden="true"><defs><clipPath id="lp-ball"><circle r="49"/></clipPath></defs>
    <circle class="bezel" r="58.500"/><g clip-path="url(#lp-ball)"><g class="ball"><rect class="sky" x="-90" y="-110" width="180" height="110"/><rect class="land" x="-90" y="0" width="180" height="110"/>
    <path class="horizon" d="M-60 0H60"/><path class="ladder" d="M-9 -13H9M-15 -24H15M-9 13H9M-15 24H15"/></g></g>
    <path class="scale" d="${arc(-3.6 * TILT_STEP, 3.6 * TILT_STEP, 47)}"/>${marks}${stops}
    <g class="pointer"><path d="M0 -38.500l6.500 11.500h-13z"/></g><path class="craft" d="M-36 0h20l5 6M36 0h-20l-5 6"/><circle class="craft-dot" r="3"/></svg>`;
}

/** Speed scale: 2 to 12, with room for a marker before the 2 and after the 12. */
export const speedAngle = (v) => (v - 7) * 27;
const FROM = speedAngle(1.5), TO = speedAngle(12.5);

/** Where everything on the speed dial belongs: the zones as CSS for their dashes, the markers and the needle in degrees. */
export function speedMarks({ hold, one, stop, speed }) {
  const brake = stop ? stop + .5 : 1.5, to = speed === null ? .6 : Math.min(13, Math.max(1, speed)), dash = (from, to) => ({ strokeDasharray: `${Math.max(to - from, 0)} 40`, strokeDashoffset: `${1.5 - from}` });
  return {
    zones: { one: dash(hold + .5, one + .5), two: dash(one + .5, 12.5), safe: dash(1.5, brake), over: dash(brake, 12.5) },
    turns: { 'bug--gear': speedAngle(hold + .5), 'bug--flaps': speedAngle(one + .5), 'bug--brakes': speedAngle(brake), needle: speedAngle(to) }, // with the wind, a speed can lie beside the scale
  };
}

/**
 * The ring says how far the plane goes at a speed by its number of lines: dots for none, one line, two lines.
 * pathLength is in steps of speed, so the zones are set with stroke-dasharray.
 */
export function speedDialSVG() {
  const ring = (cls, r) => `<path class="zone ${cls}" pathLength="11" d="${arc(FROM, TO, r)}"/>`;
  const numbers = Array.from({ length: 11 }, (_, i) => { const [x, y] = polar(speedAngle(i + 2), 41); return `<text data-speed="${i + 2}" x="${x}" y="${n1(y + 4.6)}">${i + 2}</text>`; }).join('');
  const dots = Array.from({ length: 11 }, (_, i) => { const [x, y] = polar(speedAngle(i + 2), 56); return `<circle class="dot" data-speed="${i + 2}" cx="${x}" cy="${y}" r="1.700"/>`; }).join('');
  const bug = (cls, shape) => `<g class="bug ${cls}">${shape}</g>`;
  return `<svg class="lp-dial lp-dial--speed" viewBox="-70 -70 140 140" aria-hidden="true"><circle class="bezel" r="68.500"/><circle class="face" r="64"/>
    ${dots}${ring('one', 56)}${ring('two', 53.4)}${ring('two', 58.6)}${ring('safe', 56)}${ring('over', 56)}${numbers}
    ${bug('bug--brakes', '<path d="M-4.500 -62.500h9v13h-9z"/><path class="ink" d="M-1.500 -60v8M1.500 -60v8"/>')}
    ${bug('bug--gear', '<path d="M0 -48.500l-6.500 -10.500v-7h13v7z"/>')}${bug('bug--flaps', '<path d="M0 -48.500l-6.500 -10.500v-7h13v7z"/>')}
    <g class="needle"><path d="M-3.400 0L-1 -47h2L3.400 0z"/></g><circle class="hub" r="18.500"/><text class="readout" y="8.500"></text></svg>`;
}

// ---------------------------------------------------------------- outside the window

/** Another plane, seen from behind. Wingspan 200, centre at 0 0. */
export const planeRearSVG = `<path class="tail" d="M-2.500 -8L-1 -46h4.500L5 -8zM-36 -14.500L36 -14.500l-2 5h-68z"/>
  <path class="wing" d="M-100 -9L-13 3h26l87 -12v4L14 16h-28L-100 -5z"/><circle class="wing" cx="-40" cy="13" r="8"/><circle class="wing" cx="40" cy="13" r="8"/><ellipse class="body" cy="3" rx="13.500" ry="15"/>
  <circle class="hot" cx="-40" cy="13" r="4.200"/><circle class="hot" cx="40" cy="13" r="4.200"/>
  <g class="nav"><circle class="halo red" cx="-99" cy="-7" r="13"/><circle class="red" cx="-99" cy="-7" r="4.500"/><circle class="halo green" cx="99" cy="-7" r="13"/><circle class="green" cx="99" cy="-7" r="4.500"/></g>
  <g class="strobe"><circle class="halo white" cx="1" cy="-46" r="14"/><circle class="white" cx="1" cy="-46" r="4.500"/></g>`;

const windows = (x, y, cols, rows, dx, dy, w, h, off = []) => Array.from({ length: cols * rows }, (_, i) => (off.includes(i) ? '' : `<rect x="${x + (i % cols) * dx}" y="${y + Math.floor(i / cols) * dy}" width="${w}" height="${h}"/>`)).join('');

/** Buildings by the runway: units are metres, y grows downwards from the ground at 0. `name` is the airport's. */
export const terminalSVG = (name) => `<path class="wall" d="M-62 0v-15q31 -9 62 -9t62 9V0z"/><path class="roof" d="M-65 -14q32 -10 65 -10t65 10v2.400q-32 -9.600 -65 -9.600t-65 9.600z"/>
  <g class="lit">${windows(-56, -10, 14, 1, 8.200, 0, 6, 7, [4, 9])}</g><rect class="sign" x="-30" y="-33.500" width="60" height="9" rx="1.500"/><text class="sign-text" y="-27">${name}</text>`;
export const towerSVG = '<path class="wall" d="M-3.200 0L-2.400 -34h4.800L3.200 0z"/><path class="wall" d="M-7 -34h14l1.500 3h-17z"/><path class="lit" d="M-7.500 -42.500h15L6.500 -34.500h-13z"/><path class="wall" d="M-8.500 -45h17v2.800h-17zM-.5 -54h1v9h-1z"/><g class="beacon"><circle class="halo red" cy="-54.500" r="4.500"/><circle class="red" cy="-54.500" r="1.400"/></g>';
export const hangarSVG = '<path class="wall" d="M-20 0v-9q20 -13 40 0V0z"/><path class="lit" d="M-13 0v-7.500h26V0z"/><path class="wall" d="M-7 0v-7.500h1.400V0zM5.600 0v-7.500H7V0z"/>';
export const lighthouseSVG = '<path class="wall" d="M-26 0q8 -9 20 -9h16q12 1 18 9z"/><path class="pale" d="M-4 -8L-2.600 -38h5.200L4 -8z"/><path class="band" d="M-3.500 -18h7l-.4 -7h-6.200zM-2.900 -31h5.800l-.3 -5h-5.200z"/><path class="lit" d="M-2.600 -44h5.200v6h-5.200z"/><path class="wall" d="M-3.600 -44L0 -48.500 3.600 -44zM-3.800 -38h7.600v1.300h-7.600z"/>';
export const twinsSVG = `<path class="wall" d="M-9 0V-60L-6 -78L-3 -60V0zM3 0V-60L6 -78L9 -60V0zM-3 -36H3v3H-3z"/><g class="lit">${windows(-7.600, -56, 2, 7, 2.300, 7.500, 1.200, 3.600, [3, 8])}${windows(4.400, -56, 2, 7, 2.300, 7.500, 1.200, 3.600, [5, 10])}</g>`;
export const pineSVG = '<path class="tree" d="M0 -15l4 7h-2l3.500 6H.7V0H-.7v-2h-4.800l3.500 -6h-2z"/>';
export const boatSVG = '<path class="wall" d="M-9 -2.500h18L6.500 1h-13z"/><path class="wall" d="M-3 -6h6v3.500h-6z"/><rect class="lit" x="-2" y="-5.300" width="4" height="1.700"/><path class="wall" d="M-.3 -12h.6v6h-.6z"/><circle class="halo white" cy="-12.500" r="2.500"/><circle class="white" cy="-12.500" r=".8"/>';

/** Flat clouds, about 200 wide: a body and a lighter back. */
export const CLOUDS = [
  '<path class="back" d="M-88 12c-4 -16 14 -25 27 -19 5 -20 36 -26 47 -9 14 -14 42 -8 44 11 17 -7 38 1 36 17z"/><path class="front" d="M-100 18c0 -11 13 -15 23 -11 8 -15 33 -16 42 -3 13 -10 36 -6 41 7 16 -8 42 -5 47 7 18 -3 40 0 42 8 0 5 -195 6 -195 -8z"/>',
  '<path class="back" d="M-60 8c0 -14 19 -20 30 -12 9 -16 41 -15 46 2 14 -6 34 0 33 14z"/><path class="front" d="M-104 14c4 -10 24 -12 36 -7 10 -11 36 -12 47 -1 16 -9 45 -6 52 5 18 -5 56 -3 66 9 2 6 -205 6 -201 -6z"/>',
  '<path class="front" d="M-110 6c14 -8 46 -9 62 -4 16 -9 62 -10 78 0 20 -5 62 -3 80 5 0 6 -222 7 -220 -1z"/>',
];

/** The windscreen after a crash: long cracks from the point of impact, with short ones branching off. Drawn from -100 to 100. */
export const crackSVG = (() => {
  let long = '', fine = '';
  const wobble = (i, k) => Math.sin(i * 12.9 + k * 7.7) * 4.5; // fixed, so both players see the same glass
  for (let i = 0; i < 13; i++) {
    const deg = i * 27.7 + Math.sin(i * 5.1) * 10, reach = i % 3 === 1 ? 46 : 150;
    long += 'M0 0';
    for (let r = 9 + (i % 4) * 3, k = 0; r < reach; r *= 1.55, k++) {
      const at = deg + wobble(i, k), [x, y] = polar(at, r);
      long += `L${x} ${y}`;
      if (k && (i + k) % 2) { const [u, v] = polar(at + (k % 2 ? 17 : -19), r * 1.42), [s, t] = polar(at + (k % 2 ? 21 : -15), r * 1.8); fine += `M${x} ${y}L${u} ${v}${k > 1 ? `L${s} ${t}` : ''}`; }
    }
  }
  for (let i = 0; i < 9; i++) { const [x, y] = polar(i * 40 + 8, 7 + (i % 3) * 2.4), [u, v] = polar(i * 40 + 44, 8.5 + (i % 2) * 2.6); fine += `M${x} ${y}L${u} ${v}`; }
  return `<svg class="lp-crack" viewBox="-100 -100 200 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path class="fine" d="${fine}"/><path d="${long}"/></svg>`;
})();

/** Two dice on strings below the windscreen's upper edge. They hang straight down whatever the plane does. */
const pip = (x, y) => `<circle cx="${x}" cy="${y}" r="1.700"/>`;
export const charmSVG = `<svg class="lp-charm" viewBox="-24 0 48 70" aria-hidden="true"><path class="string" d="M0 0L-9 34M0 0L8 45"/>
  <g transform="translate(-10 42) rotate(-9)"><rect class="die0" x="-8" y="-8" width="16" height="16" rx="3.500"/>${pip(-4, -4)}${pip(0, 0)}${pip(4, 4)}</g>
  <g transform="translate(9 53) rotate(7)"><rect class="die1" x="-8" y="-8" width="16" height="16" rx="3.500"/>${pip(-4, -4)}${pip(4, -4)}${pip(0, 0)}${pip(-4, 4)}${pip(4, 4)}</g></svg>`;
