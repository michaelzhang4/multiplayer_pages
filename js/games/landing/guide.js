// The pages of "How to play": one for each instrument, drawn with the instruments themselves. What changes on a page swings from its
// old place to the new one again and again (.lp-g-was, .lp-g-dash, .lp-g-go in style.css); without motion the new place is what you see.
import { arrow, cross, frame, label, picture, pointer, tick } from '../../core/guide-art.js';
import { CLOUDS, TILT_STEP, airportSVG, axisDialSVG, cupSVG, fanSVG, gearSVG, leverSVG, pipsSVG, planeTopSVG, polar, rerollSVG, speedAngle, speedDialSVG, speedMarks, towerSVG, wavesSVG, wingSVG, yokeSVG } from './art.js';

const PANEL = '#1b2236', AMBER = '#ffc65c', PAPER = '#f5f0e6', INK = '#1a1c27';
const r1 = (v) => Math.round(v * 10) / 10;
const css = (o) => `style="${Object.entries(o).map(([k, v]) => `${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${v}`).join(';')}"`;
const each = (list, fn) => list.map(fn).join('');

// ---------------------------------------------------------------- pieces of the cockpit

/** One of the game's own drawings at x, y: its top left corner, or its middle for the round ones. */
const put = (svg, x, y, k = 1, cls = '') => svg.replace(/^<svg class="([^"]*)"[^>]*>/, (_, own) => `<g class="${own} ${cls}" transform="translate(${r1(x)} ${r1(y)}) scale(${k})">`).replace(/<\/svg>$/, '</g>');
const plate = (x, y, w, h, r = 14) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#262f49" stroke="#3b4668" stroke-width="2"/>`;
/** Another plane, with its middle at x, y. */
const plane = (x, y, size, color = PAPER) => `<g color="${color}">${put(planeTopSVG, x - size / 2, y - size / 2, size / 24)}</g>`;

/** A die as it lies in the tray, `s` wide: the number, and the front edge below it. 0 is a die that shows nothing. */
function die(x, y, s, value, role = 'pilot') {
  const front = value === 2 ? 1 : value === 5 ? 6 : 5;
  return `<g class="lp-cut is-${role}" transform="translate(${r1(x)} ${r1(y)}) scale(${s / 100})"><rect class="edge" y="30" width="100" height="90" rx="14"/>${value ? `<g transform="translate(0 97) scale(1 .22)">${pipsSVG(front)}</g>` : ''}
    <rect class="top" x="1.500" y="1.500" width="97" height="97" rx="19"/>${value ? pipsSVG(value) : ''}</g>`;
}

/** A slot, `s` wide: with the numbers it takes, or its switch once that is on, or the die that lies in it. `sign`: a drawing on 100 x 100. */
function slot(x, y, s, { role = 'pilot', takes = '', on = false, value = 0, sign = '' } = {}) {
  return `<g class="lp-cell is-${role} ${on ? 'is-on' : ''}" transform="translate(${x} ${y}) scale(${s / 100})">${takes ? '<rect class="led" x="27" y="-17" width="46" height="9" rx="4.500"/>' : ''}
    <rect class="well" x="2" y="2" width="96" height="96" rx="${role === 'copilot' ? 33 : 20}"/>${sign}${on ? put(leverSVG, 8, 8, 2.1) : takes ? `<text class="print" x="50" y="65">${takes}</text>` : ''}</g>
    ${value ? die(x + s * .15, y + s * .1, s * .7, value, role === 'copilot' ? role : 'pilot') : ''}`;
}

const swing = (to, from) => `lp-g-was" ${css({ transform: to, '--was': from })}`;
function axis(x, y, k, tilt, was = tilt) {
  return put(axisDialSVG(), x, y, k).replace('class="pointer"', `class="pointer ${swing(`rotate(${tilt * TILT_STEP}deg)`, `rotate(${was * TILT_STEP}deg)`)}`).replace('class="ball"', `class="ball ${swing(`rotate(${-tilt * 11}deg)`, `rotate(${-was * 11}deg)`)}`);
}
/** The speed dial with this many switches on, and how it was just before. `final`: as it looks in the last round. `small`: without numbers. */
function dial(x, y, k, now, was = now) {
  const marks = ({ gear = 0, flaps = 0, brakes = 0, speed = null }) => speedMarks({ hold: 4 + gear, one: 8 + flaps, stop: brakes * 2, speed });
  const { zones, turns } = marks(now), old = marks(was);
  let svg = put(speedDialSVG(), x, y, k).replace(/class="dot" data-speed="(\d+)"/g, (all, v) => (v > 4 + (now.gear ?? 0) ? all.replace('dot', 'dot is-off') : all)).replace('y="8.500"></text>', `y="8.500">${now.speed ?? ''}</text>`);
  for (const [cls, dashes] of Object.entries(zones)) svg = svg.replaceAll(`class="zone ${cls}"`, `class="zone ${cls} lp-g-dash" ${css({ ...dashes, '--was': old.zones[cls].strokeDasharray, '--from': old.zones[cls].strokeDashoffset })}`);
  for (const [cls, deg] of Object.entries(turns)) svg = svg.replace(new RegExp(`class="((?:bug )?${cls})"`), (_, own) => `class="${own} ${swing(`rotate(${deg}deg)`, `rotate(${old.turns[cls]}deg)`)}`);
  if (now.small) svg = svg.replace(/<text.*?<\/text>/g, '');
  return now.final ? `<g class="is-final">${svg}</g>` : svg;
}
/** An arrow along the rim of the speed dial. */
const along = (x, y, k, from, to) => { const [[a, b], [c, d]] = [from, to].map((v) => polar(speedAngle(v), 80 * k)); return arrow(x + a, y + b, x + c, y + d, { bend: -.16 }); };

/** The strip with the spaces ahead. The first one is ours. `planes`: how many others in each. */
function strip(x, y, w, h, planes, { airport = -1, size = 26 } = {}) {
  const c = w / planes.length;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#0c101b"/>${airport < 0 ? '' : put(airportSVG, x + (airport + .5) * c - h * .62, y + h * .07, h * .031)}<path d="M${x} ${y}h${w}v${h}h${-w}z${each(planes.slice(1), (_, i) => `M${r1(x + (i + 1) * c)} ${y}v${h}`)}" fill="none" stroke="#38436b" stroke-width="2"/>
    ${each(planes, (count, i) => (count ? plane(x + (i + .5) * c + 4, y + h / 2 + 4, size) : ''))}${each(planes, (_, i) => (i < 6 ? label(x + i * c + 13, y + 22, i + 1, { color: i ? '#a9b4da' : AMBER }) : ''))}<rect x="${x + 1.5}" y="${y + 1.5}" width="${r1(c - 3)}" height="${h - 3}" rx="5" fill="none" stroke="${AMBER}" stroke-width="3.500"/>`;
}

const STARS = [[130, 88], [196, 12], [250, 84], [268, 24], [312, 60], [338, 18], [434, 92], [462, 30], [404, 120], [300, 100], [214, 96], [158, 118], [446, 150], [360, 128]];
const NIGHT = `<defs><linearGradient id="lp-g-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a1024"/><stop offset=".5" stop-color="#17214a"/><stop offset=".82" stop-color="#353a6c"/><stop offset="1" stop-color="#775a70"/></linearGradient></defs><rect width="480" height="212" fill="url(#lp-g-sky)"/>
  <path d="${each(STARS, ([x, y]) => `M${x} ${y}h0`)}" stroke="#e8ecff" stroke-width="2.600" stroke-linecap="round" opacity=".8"/><circle cx="392" cy="52" r="23" fill="${PAPER}"/><circle cx="385" cy="46" r="4.500" fill="#dcd7d4"/><circle cx="391" cy="60" r="3" fill="#dcd7d4"/>
  <path d="M100 212L150 184L188 204L236 176L290 206L340 182L392 208L436 188L480 204V270H100z" fill="#182040"/><path d="M0 211H480V270H0z" fill="#121a33"/>
  <g opacity=".9">${put(`<svg class="thing cloud">${CLOUDS[0]}</svg>`, 214, 148, .34)}${put(`<svg class="thing cloud">${CLOUDS[1]}</svg>`, 434, 116, .26)}</g><g class="thing" transform="translate(456 212) scale(1.05)">${towerSVG}</g>
  <path d="M366 214H480" stroke="#0a0e1a" stroke-width="8"/><path d="${each([...Array(9).keys()], (i) => `M${376 + i * 12.5} 212h0`)}" stroke="#fff4dc" stroke-width="5" stroke-linecap="round"/>`;

/** One row of the altimeter: whose colour stands there starts the round. */
const rung = (y, round) => `<text x="71" y="${y + 7}" text-anchor="end" font-size="20" font-weight="600" fill="#c3cbe6" style="font-family:var(--font-body)">${round < 6 ? `${6 - round}000` : 0}</text>${round % 2 ? `<rect x="82" y="${y - 6}" width="12" height="12" rx="3" fill="var(--copilot)"/>` : `<circle cx="88" cy="${y}" r="6.500" fill="var(--pilot)"/>`}`;

// ---------------------------------------------------------------- the pages

export default [
  {
    title: 'One plane, two pilots',
    text: 'You fly one plane together. Seven rounds take it from 6000 ft to 0: be at the airport by then, but never fly past it.',
    art: () => picture(`${NIGHT}<rect x="6" y="8" width="104" height="216" rx="10" fill="#0b1020" opacity=".86"/>${each([...Array(7).keys()], (i) => rung(29 + i * 29.5, i))}<g class="lp-g-go is-stepping" style="--to:translate(0,177px)">${frame(10, 15, 96, 28, AMBER, 7)}</g>${label(117, 35, 'Pilot starts', { size: 18, color: 'var(--pilot)', anchor: 'start' })}${label(117, 65, 'Co-pilot starts', { size: 18, color: 'var(--copilot)', anchor: 'start' })}
      ${strip(136, 232, 336, 34, Array(8).fill(0), { airport: 6 })}${cross(451, 249, .8)}${arrow(292, 58, 396, 191)}<g class="lp-g-go" style="--to:translate(120px,152px)"><g transform="rotate(52 276 37)">${plane(276, 37, 50, '#fff')}</g></g>`),
  },
  {
    title: 'Roll, then take turns',
    text: 'Each round you both roll four dice in secret. Then take turns: drag one onto a slot in your colour with its number, or click the slot.',
    art: () => picture(`${plate(10, 8, 300, 128)}${plate(320, 8, 150, 128)}${label(26, 30, 'Pilot', { anchor: 'start' })}${label(336, 30, 'Co-pilot', { anchor: 'start' })}
      ${each(['1 2', '3 4', '5 6'], (takes, i) => slot(24 + i * 72, 52, 60, { takes }))}${slot(240, 52, 60)}${label(270, 90, 'any', { color: '#aab3d2' })}${slot(334, 52, 56, { role: 'copilot', takes: '2 3' })}${slot(402, 52, 56, { role: 'copilot', takes: '4 5' })}
      <rect x="10" y="150" width="300" height="112" rx="18" fill="#1c1a1d" stroke="${AMBER}" stroke-width="3" stroke-opacity=".8"/><rect x="320" y="150" width="150" height="112" rx="18" fill="#10151f" stroke="#35405f" stroke-width="3"/>
      ${each([6, 1, 4], (v, i) => die(100 + i * 69, 174, 54, v))}${each([0, 1, 2, 3], (i) => die(342 + (i % 2) * 64, 164 + Math.floor(i / 2) * 47, 36, 0, 'copilot'))}
      <rect x="20" y="160" width="72" height="88" rx="17" fill="none" stroke="${AMBER}" stroke-width="4"/>${arrow(66, 158, 118, 116, { bend: -.2 })}<g class="lp-g-go" style="--to:translate(85.500px,-61.300px) scale(.724)">${die(27, 165, 58, 3)}</g>${pointer(150, 98)}`, PANEL),
  },
  {
    title: 'Axis',
    text: 'Both of you must place here every round: the plane tilts towards the higher die by the difference, and stays tilted. At a red cross it rolls over.',
    art: () => picture(`${plate(10, 10, 460, 250, 20)}${put(yokeSVG, 18, 76, 1.16)}${put(yokeSVG, 346, 76, 1.16)}${slot(38, 88, 76, { value: 2 })}${slot(366, 88, 76, { role: 'copilot', value: 4 })}
      ${axis(240, 132, 1.75, 2, 0)}${arrow(248, 16, 316, 42, { bend: .16 })}${label(240, 254, '4 − 2 = 2', { size: 24 })}`, PANEL),
  },
  {
    title: 'Engines',
    text: 'Both of you must place here every round, and the sum is your speed. On the dial, dots mean stay, one line one space ahead, two lines two.',
    art() {
      const samples = ['<g stroke="none"><circle cx="386" r="3.200"/><circle cx="402" r="3.200"/><circle cx="418" r="3.200"/></g>', '<path d="M382 0h40" stroke-width="5"/>', '<path d="M382 -4.500h40M382 4.500h40" stroke-width="4"/>'];
      return picture(`${plate(8, 10, 350, 250, 20)}${put(fanSVG, 48, 135, .86)}${put(fanSVG, 318, 135, .86)}${slot(18, 105, 60, { value: 3 })}${slot(288, 105, 60, { role: 'copilot', value: 4 })}${dial(183, 135, 1.48, { speed: 7 }, {})}
        ${each(samples, (sample, n) => { const y = 34 + n * 84, color = ['#8d99c8', PAPER, AMBER][n]; return `<g transform="translate(0 ${y})" fill="${color}" stroke="${color}" stroke-linecap="round">${sample}</g>${each([0, 1, 2], (i) => `<rect x="${370 + i * 34}" y="${y + 14}" width="32" height="32" rx="5" fill="#0c101b" stroke="#38436b" stroke-width="2"/>`)}${plane(386 + n * 34, y + 30, 24)}${n ? arrow(376, y + 30, 364 + n * 34, y + 30) : ''}`; })}`, PANEL);
    },
  },
  {
    title: 'Radio',
    text: 'Never leave a space while another plane is in it. The radio sends one away at the distance on the die, and 1 is your own space.',
    art: () => picture(`${strip(10, 44, 460, 86, [0, 0, 0, 1, 1], { airport: 4, size: 44 })}<g opacity=".3">${plane(244, 91, 44)}</g><g class="${swing('translate(292px,30px) rotate(-38deg)', 'translate(244px,91px)')}>${plane(0, 0, 44)}</g>
      ${plate(212, 152, 258, 108, 18)}<g class="lp-g-call">${put(wavesSVG, 341 - 90, 206 - 90, 3, 'lp-g-waves')}</g>${slot(305, 170, 72, { role: 'copilot', value: 3 })}${arrow(304, 176, 262, 116, { bend: .16 })}
      ${strip(12, 166, 176, 80, [1, 0], { size: 40 })}${arrow(84, 210, 154, 210)}${cross(102, 210, 1.2)}`, PANEL),
  },
  {
    title: 'Gear and flaps',
    text: 'Each gear switch moves the pilot\'s marker up, each flap the co-pilot\'s: you can fly faster without going further. Flaps go from left to right.',
    art: () => picture(`${plate(8, 10, 212, 118)}${plate(8, 142, 212, 118)}${label(114, 36, 'Gear')}${label(114, 168, 'Flaps')}${each(['1 2', '3 4', '5 6'], (takes, i) => slot(20 + i * 65, 58, 58, { takes, on: !i }))}${each(['1 2', '2 3', '4 5', '5 6'], (takes, i) => slot(16 + i * 50, 192, 47, { role: 'copilot', takes, on: !i }))}
      ${dial(352, 137, 1.48, { gear: 1, flaps: 1 }, {})}${along(352, 137, 1.48, 4.4, 5.7)}${along(352, 137, 1.48, 8.3, 9.6)}`, PANEL),
  },
  {
    title: 'Coffee and rerolls',
    text: 'Any die makes a coffee you both can use: each changes a die by one as it is placed. A reroll lets you both roll dice you still hold again.',
    art: () => picture(`${plate(8, 10, 226, 250, 18)}${plate(246, 10, 226, 250, 18)}
      ${slot(28, 22, 66, { role: 'both', value: 2 })}${arrow(108, 56, 146, 56)}${put(cupSVG, 158, 22, 2.5, 'is-full')}
      ${die(28, 112, 62, 4)}${each(['−', '+'], (sign, i) => `<rect x="${23 + i * 37}" y="194" width="35" height="34" rx="9" fill="#3d4a72"/><text x="${40.5 + i * 37}" y="219" text-anchor="middle" font-size="26" font-weight="700" fill="${PAPER}">${sign}</text>`)}${arrow(106, 148, 142, 148)}${put(cupSVG, 104, 92, 1.7, 'is-full')}${die(154, 112, 62, 5)}${pointer(86, 219)}
      <g transform="translate(359 62)"><circle r="40" fill="#3a4670" stroke="#5667a0" stroke-width="6"/><g color="${PAPER}">${put(rerollSVG, -25, -25, 2.1)}</g><circle cx="31" cy="-28" r="16" fill="${AMBER}"/><text x="31" y="-21" text-anchor="middle" font-size="20" font-weight="800" fill="${INK}">1</text></g>${pointer(368, 72)}
      ${die(268, 146, 62, 1)}${arrow(346, 182, 380, 182)}${die(390, 146, 62, 6)}`, PANEL),
  },
  {
    title: 'Brakes',
    text: 'In the last round the plane stays put, and your speed has to be lower than the red marker. Each brake moves it up, from left to right.',
    art: () => picture(`${plate(8, 10, 212, 118)}${label(114, 36, 'Brakes')}${each(['2', '4', '6'], (takes, i) => slot(20 + i * 65, 58, 58, { takes, on: i < 2 }))}
      ${plate(8, 142, 212, 118)}${die(28, 166, 58, 1)}${label(104, 205, '+', { size: 30 })}${die(122, 166, 58, 2, 'copilot')}${dial(352, 137, 1.48, { brakes: 2, speed: 3, final: true }, { brakes: 1 })}`, PANEL),
  },
  {
    title: 'Safe landing',
    text: 'You land when gear and flaps are all green, no other plane is left, the axis is level and your speed is low enough. Anything less is a crash.',
    art() {
      const tiles = {
        Gear: `<g class="lp-status is-out">${put(gearSVG, 27, 6, 1.5).replaceAll('class="leg"', 'class="leg is-down"')}</g>`, Flaps: `<g class="lp-status is-out">${put(wingSVG, 8, 18, 1.08).replace('class="flap"', `class="flap" ${css({ transform: 'rotate(44deg)' })}`)}</g>`,
        'No planes': put(airportSVG, 31, 16, 2.2), Axis: axis(75, 49, .74, 0), Speed: dial(75, 49, .64, { brakes: 3, speed: 3.5, final: true, small: true }),
      };
      return picture(`${each(Object.entries(tiles), ([name, body], i) => { const x = 8 + (i % 3) * 157, y = 8 + Math.floor(i / 3) * 130; return `${plate(x, y, 150, 124)}<g transform="translate(${x} ${y})">${body}${label(75, 114, name)}<g class="lp-g-pop" style="--i:${i}">${tick(131, 20, .8)}</g></g>`; })}
        <rect x="322" y="138" width="150" height="124" rx="14" fill="${AMBER}"/><g transform="rotate(8 397 200)">${plane(397, 200, 98, INK)}</g>`, PANEL);
    },
  },
];
