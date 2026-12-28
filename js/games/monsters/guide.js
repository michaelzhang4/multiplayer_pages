// The pages of "How to play", drawn with the game's own monsters, gems and signs. The numbers in them come from the rules.
import { arrow, frame, label, picture, pointer } from '../../core/guide-art.js';
import { moveCard } from './about.js';
import { ARENAS, ARENA_IDS } from './arenas.js';
import { SIGNS, TONES, gemSVG, gemSheet } from './art.js';
import { times, wordsFor } from './effects.js';
import { BERRY_HEALS, EVOLVE_COST, FIRST_STRIKE, LARGE, RED_MOON, SWAPS, USES } from './logic.js';
import { heap } from './piles.js';
import { ROSTER, askOf, effectsOf, movesOf } from './roster.js';
import { lightOf } from './scenes.js';
import { signsOf } from './signs.js';
import { COIN } from './tray.js';
import beatkin from './art/beatkin.js';
import cinderpaw from './art/cinderpaw.js';
import coilbit from './art/coilbit.js';
import inkpip from './art/inkpip.js';
import narlet from './art/narlet.js';
import nebkit from './art/nebkit.js';
import snaplet from './art/snaplet.js';
import voidling from './art/voidling.js';
import voltray from './art/voltray.js';
import cinderpaw3 from '../packmates/art/pets/cinderpaw.3.js';
import snaplet2 from '../packmates/art/pets/snaplet.2.js';
import snaplet3 from '../packmates/art/pets/snaplet.3.js';
import voltray3 from '../packmates/art/pets/voltray.3.js';

const ART = { beatkin: [beatkin.base], cinderpaw: [cinderpaw.base, null, cinderpaw3.final], coilbit: [coilbit.base], inkpip: [inkpip.base], narlet: [narlet.base], nebkit: [nebkit.base], snaplet: [snaplet.base, snaplet2.evolved, snaplet3.final], voidling: [voidling.base], voltray: [voltray.base, null, voltray3.final] };
const INK = '#1b1636', AMBER = '#ffc65c', SHEET = 'mmg';
const each = (list, fn) => list.map(fn).join('');

// ---------------------------------------------------------------- pieces

/** One of the game's own drawings, `s` wide, with its middle at x, y. */
const put = (svg, x, y, s, more = '') => svg.replace('<svg ', `<svg x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" ${more} `);
const gem = (g, x, y, s = 46, empty = false) => put(gemSVG(SHEET, g, empty), x, y, s);
const sign = (key, x, y, s, color = AMBER) => put(SIGNS[key], x, y, s, `color="${color}"`);
/** One swap, as it lies in the tray under the board. */
const coin = (x, y, s) => put(COIN, x, y, s);
/** A heap of gems, `s` large each, its lower left corner at x, y. The front row comes last, and what is more than `keep` is about to fade. */
const pile = (g, n, x, y, s, keep = n) => { const { at, width } = heap(n, 5); return `${each(at.map((p, i) => [...p, i >= keep]).reverse(), ([a, b, over]) => put(gemSVG(SHEET, g), x + (a + 0.5) * s, y - (b + 0.5) * s, s, over ? 'opacity=".4"' : ''))}${label(x + (width + 0.15) * s, y + 5, n, { size: 26, color: '#fff' })}`; };

let drawn = 0;
/** A monster in its first, second or last form, `s` wide, standing at x, y. Theirs look to the left. */
function monster(id, form, x, y, s, theirs = false) {
  const svg = ART[id][form](`${SHEET}${++drawn}`).replace('<svg ', `<svg width="${s}" height="${s}" `);
  return `<g transform="translate(${x + (theirs ? s / 2 : -s / 2)} ${y - s * 0.93})${theirs ? ' scale(-1 1)' : ''}"><g class="mm-live">${svg}</g></g>`;
}
const rock = (x, y, w) => `<g transform="translate(${x} ${y})"><path d="M${-w / 2} 0C${-w * 0.42} ${w * 0.14} ${-w * 0.16} ${w * 0.17} 0 ${w * 0.17}C${w * 0.16} ${w * 0.17} ${w * 0.42} ${w * 0.14} ${w / 2} 0Z" fill="#2a2453" stroke="${INK}" stroke-width="3"/><ellipse rx="${w / 2}" ry="${w * 0.085}" fill="#7fa3bd" stroke="${INK}" stroke-width="3"/><ellipse rx="${w * 0.3}" ry="${w * 0.04}" fill="${INK}" opacity=".3"/></g>`;

/** The board, as rows of gems, its top left corner at x, y. */
function board(rows, x, y, c, over = () => '') {
  const w = rows[0].length, h = rows.length;
  return `<rect x="${x - 6}" y="${y - 6}" width="${w * c + 12}" height="${h * c + 12}" rx="15" fill="${INK}" stroke="#6f63b8" stroke-width="2"/>
    ${each([...rows.join('')], (g, i) => { const cx = x + (i % w) * c, cy = y + Math.floor(i / w) * c; return `<rect x="${cx}" y="${cy}" width="${c}" height="${c}" fill="${(i % w + Math.floor(i / w)) % 2 ? '#453d80' : '#3b346f'}"/>`; })}
    ${each([...rows.join('')], (g, i) => over(i, x + (i % w + 0.5) * c, y + (Math.floor(i / w) + 0.5) * c) || gem(g, x + (i % w + 0.5) * c, y + (Math.floor(i / w) + 0.5) * c, c * 0.84))}`;
}

/** A health bar with its number on the cap, and a shield at the end of it. Theirs is mirrored. */
function health(x, y, w, n, share, side, shield = 0) {
  const cap = 66, room = w - cap - 5, mine = side === 'mine', at = (from, size) => (mine ? x + cap + from : x + w - cap - from - size), green = room * share, wide = shield ? 32 : 0;
  return `<rect x="${x}" y="${y}" width="${w}" height="32" rx="16" fill="${INK}" stroke="var(--${side})" stroke-width="3"/><rect x="${at(0, room)}" y="${y + 5}" width="${room}" height="22" rx="11" fill="#3a2350"/>
    ${green > 11 ? `<rect x="${at(0, green)}" y="${y + 5}" width="${green}" height="22" rx="11" fill="#5fd873"/>` : ''}
    ${shield ? `<rect x="${at(room - wide, wide)}" y="${y + 5}" width="${wide}" height="22" rx="11" fill="#e4ebf8"/><text x="${at(room - wide / 2, 0)}" y="${y + 22.5}" text-anchor="middle" font-size="18" font-weight="800" fill="${INK}" style="font-family:var(--font-display, system-ui)">${shield}</text>` : ''}
    ${sign('heart', at(-47, 0), y + 16.5, 18, '#ff8d9e')}${label(at(-20, 0), y + 23, n, { size: 21, color: '#fff' })}`;
}

const broken = (text, most) => text.split(' ').reduce((all, word) => (all.length && all.at(-1).length + word.length < most ? [...all.slice(0, -1), `${all.at(-1)} ${word}`] : [...all, word]), []);
/** Breaks a text into lines of at most `most` letters, all of them about as long. */
function wrap(text, most) {
  const { length } = broken(text, most);
  while (most > 1 && broken(text, most - 1).length === length) most--;
  return broken(text, most);
}

/** How often a move can still be used in this turn, on its left edge: a light for each, the holes on top. */
const uses = (x, y, left) => each(Array(USES).fill(0), (_, i) => { const at = y + (i - (USES - 1) / 2) * 23, on = i >= USES - left; return `<circle cx="${x}" cy="${at}" r="9" fill="${on ? '#ffeec2' : '#131130'}" stroke="${INK}" stroke-width="4"/>${on ? `<circle cx="${x - 2}" cy="${at - 2.5}" r="3" fill="#fff"/>` : `<circle cx="${x}" cy="${at}" r="6.2" fill="none" stroke="#a79fc9" stroke-width="2"/>`}`; });
/** A move as it lies below its monster. `full`: how many of its marks are filled, `left`: how often it can still be used. It is as high as its text needs. */
function move(id, k, x, y, w, full, { first = 0, on = false, marks = 17, left = USES } = {}) {
  const words = wrap(wordsFor(effectsOf({ id }, k), { first }), (w - 22) / 9.4), h = 62 + words.length * 22, tone = TONES[ROSTER[id].gems[0]], list = Object.entries(askOf({ id }, k).pay).flatMap(([g, n]) => Array(n).fill(g));
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="13" fill="${on ? tone.dark : '#2b2558'}" stroke="${on ? AMBER : '#4d4489'}" stroke-width="${on ? 4 : 2.5}"/>${on ? `<rect x="${x + 4}" y="${y + 4}" width="${w - 8}" height="${h - 8}" rx="10" fill="${tone.main}" opacity=".55"/>` : ''}
    ${label(x + 15, y + 25, movesOf({ id })[k].name, { size: 19, color: '#fff', anchor: 'start' })}${each(words, (line, i) => label(x + 15, y + 48 + i * 22, line, { size: 18, color: on ? '#fff' : '#c9c3ea', anchor: 'start' }))}
    ${each(list, (g, i) => gem(g, x + 14 + marks / 2 + i * (marks + 1.5), y + h - 17, marks, i >= full))}${uses(x, y + h / 2, left)}`;
}

const glow = (x, y, r, color, power = 0.55) => `<radialGradient id="${SHEET}-l${++drawn}"><stop offset="0" stop-color="${color}" stop-opacity="${power}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient><circle cx="${x}" cy="${y}" r="${r}" fill="url(#${SHEET}-l${drawn})"/>`;
const rays = (x, y, r, color) => `<path d="${each(Array.from({ length: 12 }, (_, i) => (i * Math.PI) / 6), (a) => `M${x} ${y}L${x + Math.cos(a) * r} ${y + Math.sin(a) * r}L${x + Math.cos(a + 0.24) * r} ${y + Math.sin(a + 0.24) * r}Z`)}" fill="${color}" opacity=".28"/>`;
const number = (x, y, text, color, size = 44) => label(x, y, text, { size, color });
/** Who it belongs to: a square is me and a circle my partner, as in the arena. */
const badge = (x, y, n, side) => `${side === 'mine' ? `<rect x="${x - 17}" y="${y - 17}" width="34" height="34" rx="9" fill="var(--mine)" stroke="${INK}" stroke-width="4"/>` : `<circle cx="${x}" cy="${y}" r="18" fill="var(--theirs)" stroke="${INK}" stroke-width="4"/>`}<text x="${x}" y="${y + 8}" text-anchor="middle" font-size="23" font-weight="800" fill="#14161c" style="font-family:var(--font-display, system-ui)">${n}</text>`;
/** What comes first and what second. */
const step = (n, x, y) => `<circle cx="${x}" cy="${y}" r="15" fill="${AMBER}" stroke="${INK}" stroke-width="4"/><text x="${x}" y="${y + 7}" text-anchor="middle" font-size="20" font-weight="800" fill="${INK}">${n}</text>`;
/** Any sign of the game, or a gem. */
const symbol = (key, x, y, s, color) => (SIGNS[key] ? sign(key, x, y, s, color) : gem(key, x, y, s * 1.08));
/** Signs with their numbers side by side, the middle of them at x, y, with a dot for every turn. '>' leads from one to the next. */
function signs(all, x, y, color, s = 1) {
  const wide = (p) => (p === '>' ? 9 : 31 + p[1].length * 12.5 + (p[2] ? 3 + p[2] * 9 : 0)) * s;
  let next = x - (all.reduce((n, p) => n + wide(p), 0) + (all.length - 1) * 12 * s) / 2;
  return each(all, (p) => {
    const at = next, [key, text, dots = 0] = p;
    next += wide(p) + 12 * s;
    if (p === '>') return `<path d="M${at} ${y - 7 * s}l${8 * s} ${7 * s}l${-8 * s} ${7 * s}" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
    return `${symbol(key, at + 13 * s, y, 25 * s, color)}${label(at + 30 * s, y + 8 * s, text, { size: 22 * s, color: '#fff', anchor: 'start' })}${each(Array(dots).fill(0), (_, i) => `<circle cx="${at + (37 + text.length * 12.5 + i * 9) * s}" cy="${y}" r="${3 * s}" fill="${color}"/>`)}`;
  });
}
const plate = (x, y, w, h, color) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="15" fill="#2b2558" ${color ? `stroke="${color}" stroke-width="2.500"` : ''}/>`;
/** Every arena on a plate of its own: its name, and above that whatever `about` draws at x, y. */
const arenas = (about) => each(ARENA_IDS, (id, i) => { const x = 8 + (i % 3) * 157, y = 126 + Math.floor(i / 3) * 71, light = lightOf(id); return `${plate(x, y, 150, 64, light)}${about(ARENAS[id], x + 75, y + 20, light)}${label(x + 75, y + 53, ARENAS[id].name, { size: 18, color: light })}`; });

const NIGHT = `<defs><linearGradient id="${SHEET}-sky" x2="0" y2="1"><stop offset="0" stop-color="#0c0d2b"/><stop offset=".62" stop-color="#3a2f72"/><stop offset=".8" stop-color="#6d4684"/></linearGradient></defs><rect width="480" height="270" fill="url(#${SHEET}-sky)"/>
  <path d="M0 176L40 138L78 168L120 122L166 172L204 144L250 176L296 130L340 170L386 138L430 172L480 146V270H0Z" fill="#241d52"/><path d="M0 200Q240 226 480 200V270H0Z" fill="#26365a"/><ellipse cx="240" cy="244" rx="230" ry="32" fill="none" stroke="#a9c8ea" stroke-opacity=".3" stroke-width="3"/>
  <path d="${each([[30, 96], [96, 104], [180, 84], [232, 112], [262, 70], [318, 96], [396, 104], [452, 88], [208, 58], [150, 110]], ([x, y]) => `M${x} ${y}h0`)}" stroke="#fff" stroke-width="2.500" stroke-linecap="round" opacity=".7"/>`;
const page = (title, text, art) => ({ title, text, art: () => { drawn = 0; return picture(gemSheet(SHEET) + art(), '#1a163a'); } });

// ---------------------------------------------------------------- pages

export default [
  page('The goal', 'Your two monsters share one health bar, and so do your partner\'s. Whoever runs out of health first loses.', () => `${NIGHT}
    ${health(14, 20, 212, 64, 0.55, 'mine')}${health(254, 20, 212, 0, 0, 'theirs')}
    ${rock(92, 236, 132)}${rock(192, 206, 96)}${rock(412, 236, 124)}${rock(308, 206, 104)}
    ${monster('voltray', 2, 194, 210, 124)}${monster('cinderpaw', 2, 92, 242, 164)}
    <g opacity=".5" transform="rotate(9 308 200)">${monster('narlet', 0, 308, 214, 112, true)}</g><g opacity=".5" transform="rotate(-9 412 236)">${monster('snaplet', 1, 410, 246, 150, true)}</g>
    ${frame(248, 14, 224, 44, undefined, 22)}`),

  page('Pick two each', 'One picks, the other takes two, the first takes one more. Whoever picked second starts.', () => {
    const order = { cinderpaw: [1, 'mine'], nebkit: [2, 'theirs'], voltray: [4, 'mine'], inkpip: [3, 'theirs'] };
    return each(['cinderpaw', 'nebkit', 'snaplet', 'beatkin', 'voltray', 'inkpip'], (id, i) => {
      const x = 9 + (i % 3) * 156, y = 9 + Math.floor(i / 3) * 129, tone = TONES[ROSTER[id].gems[0]], [n, side] = order[id] ?? [];
      return `<g${n ? '' : ' opacity=".45"'}><rect x="${x}" y="${y}" width="150" height="123" rx="15" fill="${tone.dark}" stroke="${n ? `var(--${side})` : INK}" stroke-width="5"/><circle cx="${x + 75}" cy="${y + 66}" r="52" fill="${tone.light}" opacity=".5"/><ellipse cx="${x + 75}" cy="${y + 110}" rx="48" ry="7" fill="${INK}" opacity=".45"/>${monster(id, 0, x + 75, y + 115, 126)}</g>${n ? badge(x + 24, y + 24, n, side) : ''}`;
    }) + pointer(268, 214);
  }),

  page('Swap any neighbours', `You have ${SWAPS} swaps a turn, for any two neighbouring gems, whether they match or not. Three or more in a line count.`, () => {
    // Two swaps that match nothing and then four: the first only brings the gem into place.
    const c = 50, top = 42;
    return `${board(['WEFL', 'FLFF', 'CWEW'], 14, top, c)}${arrow(140, top + 10, 90, top + 8, { bend: -0.75 })}${step(1, 114, 19)}${arrow(74, top + 32, 74, top + 82, { bend: -0.5 })}${step(2, 44, top + 50)}
      ${arrow(225, top + 1.5 * c, 249, top + 1.5 * c)}${glow(364, top + 1.5 * c, 150, TONES.F.main, 0.5)}${board(['WLEL', 'FFFF', 'CWEW'], 264, top, c)}<rect x="260" y="${top + c - 4}" width="${4 * c + 8}" height="${c + 8}" rx="14" fill="none" stroke="#fff" stroke-width="4.500"/>
      <path d="M${114 - SWAPS * 30} ${top + 3 * c + 7}h${SWAPS * 60}l-9 44q-3 9 -12 9h${42 - SWAPS * 60}q-9 0 -12 -9Z" fill="#241f4b" stroke="#6f63b8" stroke-width="2.500" stroke-linejoin="round"/>${each(Array(SWAPS).fill(0), (_, i) => coin(114 + (i - (SWAPS - 1) / 2) * 48, top + 3 * c + 36, 42))}`;
  }),

  page('Charge and attack', `Matched gems charge your monsters: click a full move to use it, ${times(USES)} a turn at most. When your turn ends, most monsters keep only what their big move costs.`, () => `${NIGHT}
    ${each([0, 1, 2], (i) => gem('E', 30 + i * 43, 32, 42))}${arrow(20, 62, 30, 152, { bend: 0.35 })}
    ${rock(92, 226, 148)}${monster('coilbit', 0, 98, 232, 158)}${pile('E', ROSTER.coilbit.full.E + 2, 8, 258, 32, ROSTER.coilbit.full.E)}
    ${move('coilbit', 0, 176, 44, 164, 99, { on: true, left: USES - 1 })}${move('coilbit', 1, 176, 164, 164, 99, { on: true, marks: 12.5 })}
    ${arrow(344, 92, 376, 112, { bend: 0.25 })}${rock(414, 236, 118)}${monster('narlet', 0, 412, 242, 146, true)}${number(418, 84, `−${ROSTER.coilbit.moves[0].does[0].hit}`, '#ffe14d', 52)}${pointer(298, 116)}`),

  page('Stronger attacks', `Your first attack each turn deals ${FIRST_STRIKE} more damage. From turn ${RED_MOON} the red moon doubles every attack.`, () => `${NIGHT}${glow(394, 92, 130, '#ff5a46', 0.75)}
    ${rock(66, 236, 116)}${monster('coilbit', 0, 70, 242, 132)}${sign('sword', 46, 78, 32)}${number(86, 90, `+${FIRST_STRIKE}`, '#ffe14d', 36)}
    ${move('coilbit', 0, 142, 24, 156, 99, { first: FIRST_STRIKE, on: true })}${step(1, 137, 21)}${move('coilbit', 0, 142, 150, 156, 99, { on: true })}${step(2, 137, 147)}
    <circle cx="394" cy="92" r="54" fill="#ff7a5e"/>${each([[-19, 14, 11], [17, -16, 14], [13, 27, 8]], ([x, y, r]) => `<circle cx="${394 + x}" cy="${92 + y}" r="${r}" fill="#d9543f"/>`)}
    ${label(394, 176, RED_MOON, { size: 26, color: '#ffb3a0' })}${number(394, 240, '×2', '#ffe14d', 58)}`),

  page('Evolve with berries', `Evolving costs ${EVOLVE_COST[0]} berries and a swap, the second time ${EVOLVE_COST[1]}, and always brings something new. With both in their last form, every berry heals you by ${BERRY_HEALS}.`, () => {
    const y = 240, price = (x, n, wide = 38 + n * 18) => `<rect x="${x - wide / 2}" y="${y - 18}" width="${wide}" height="36" rx="18" fill="#b82f78" stroke="${AMBER}" stroke-width="3"/>${each(Array(n).fill(0), (_, i) => gem('B', x - wide / 2 + 16 + i * 18, y - 1, 18))}${coin(x + wide / 2 - 19, y, 27)}`;
    return `
    ${rays(382, 112, 460, TONES.L.light)}${glow(382, 116, 140, TONES.L.light, 0.6)}
    ${rock(66, 190, 104)}${monster('snaplet', 0, 66, 196, 112)}${pointer(84, 140)}${price(60, EVOLVE_COST[0])}${arrow(111, y, 129, y)}
    ${rock(206, 190, 118)}${monster('snaplet', 1, 208, 197, 142)}${price(208, EVOLVE_COST[1])}${arrow(286, y, 313, y)}
    ${rock(382, 198, 184)}${monster('snaplet', 2, 379, 205, 202)}<rect x="318" y="${y - 18}" width="132" height="36" rx="18" fill="${INK}" stroke="${AMBER}" stroke-width="3"/>${signs([['B', ''], '>', ['heart', `+${BERRY_HEALS}`]], 384, y, AMBER)}`;
  }),

  page('Burn, shields and spikes', 'Burn deals its number as damage at the start of your turn, then drops by 1. Shields take hits and burn, and spikes hurt whoever attacks you.', () => {
    const burn = (x, y, n) => `<rect x="${x}" y="${y - 17}" width="66" height="34" rx="17" fill="#d9472b" stroke="#ffc08f" stroke-width="3"/>${sign('flame', x + 21, y, 24, '#fff3d6')}${label(x + 45, y + 8, n, { size: 23, color: '#fff' })}`;
    const meet = (y, own, taken) => `${plate(246, y, 226, 122)}${rock(300, y + 106, 78)}${rock(428, y + 106, 74)}${monster('coilbit', 0, 302, y + 110, 72)}${monster('snaplet', 0, 428, y + 110, 70, true)}${health(254, y + 9, 126, 60, 0.4, 'mine', own.shield)}${arrow(424, y + 25, 396, y + 25)}${sign('sword', 446, y + 24, 30)}${taken}`;
    const spiked = (y, n) => `${each([0, 1, 2, 3], (i) => `<path d="M${324 + i * 14} ${y + 8}l5 -12l5 12Z" fill="${AMBER}" stroke="${INK}" stroke-width="2.500" stroke-linejoin="round"/>`)}<circle cx="352" cy="${y + 64}" r="17" fill="${INK}" stroke="${AMBER}" stroke-width="3"/>${sign('spikes', 352, y + 63, 24)}${label(372, y + 82, n, { size: 21, color: '#fff' })}`;
    return `${plate(8, 8, 226, 254)}${burn(22, 44, 5)}${health(96, 28, 126, 60, 0.7, 'mine')}
      ${arrow(56, 74, 56, 178)}<rect x="82" y="82" width="126" height="34" rx="12" fill="var(--mine)" stroke="${INK}" stroke-width="3"/><text x="145" y="106" text-anchor="middle" font-size="22" font-weight="800" fill="#14161c" style="font-family:var(--font-display, system-ui)">Your turn</text>${number(145, 164, '−5', '#ffe14d', 46)}
      ${burn(22, 212, 4)}${health(96, 196, 126, 55, 0.6, 'mine')}
      ${meet(8, { shield: 10 }, '')}${meet(140, {}, `${spiked(140, 2)}${number(428, 232, '−2', '#ffe14d', 34)}`)}`;
  }),

  page('Four, five or more', 'A match of four gives one more swap and sets off the arena. Five or more do the same, with twice as much from the arena.', () => {
    const [first] = ARENA_IDS, light = lightOf(first), row = (n, g, y) => `${plate(8, y - 25, 464, 51)}${each(Array(n).fill(g), (_, i) => gem(g, 38 + i * 42, y, 40))}${arrow(256, y, 288, y)}${number(316, y + 9, '+1', AMBER, 25)}${coin(347, y, 34)}${signs(signsOf(ARENAS[first].power[n > LARGE ? 'five' : 'four']), 416, y, light, 1.15)}`;
    return `${row(LARGE, 'W', 33)}${row(LARGE + 1, 'L', 90)}
      ${arenas(({ power: { four, five } }, x, y, color) => `${signs(signsOf(four), x - 34, y, color, 0.94)}<path d="M${x} ${y - 11}v22" stroke="${color}" stroke-width="2.500" stroke-linecap="round" opacity=".6"/>${signs(signsOf(five), x + 36, y, color, 0.94)}`)}`;
  }),

  page('Read every detail', 'Rest on a move, a monster, a sign or the bar of the arena to read everything about it. On a phone, keep your finger on it.', () => {
    const { title, lines } = moveCard({ id: 'voidling' }, 1, null, { mine: true }), rows = lines.flatMap((line) => wrap(line, 36)), h = 46 + rows.length * 24, tone = TONES.C;
    return `${NIGHT}${rock(82, 238, 134)}${monster('voidling', 0, 84, 244, 176)}
      ${move('voidling', 1, 176, 157, 238, 99, { on: true, marks: Math.min(18, 214 / askOf({ id: 'voidling' }, 1).pay.C - 1.5) })}
      <path d="M283 ${8 + h}L295 ${21 + h}L307 ${8 + h}Z" fill="${tone.main}" stroke="${tone.main}" stroke-width="5" stroke-linejoin="round"/><rect x="118" y="10" width="352" height="${h}" rx="15" fill="#1c1739" stroke="${tone.main}" stroke-width="4"/>
      ${label(134, 39, title, { size: 23, color: '#fff', anchor: 'start' })}${label(424, 39, `${askOf({ id: 'voidling' }, 1).pay.C}+`, { size: 22, color: '#fff' })}${gem('C', 448, 31, 24)}
      ${each(rows, (row, i) => label(134, 65 + i * 24, row, { size: 18, color: '#e6e1fb', anchor: 'start' }))}${pointer(386, 217)}`;
  }),
];
