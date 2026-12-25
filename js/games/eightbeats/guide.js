// The pages of "How to play", drawn with the game's own pieces. The numbers in the pictures come from roster.js.
import { arrow, label, picture } from '../../core/guide-art.js';
import { formsOf, loadMonster } from '../monsters/art.js';
import { FACES, INK, PAPER, RELIC_ART, SIGNS } from './art.js';
import { BEATS, ENEMIES, MONSTERS } from './roster.js';

await Promise.all(['beatkin', 'cinderpaw', 'coilbit', 'finlet', 'narlet', 'prismite', 'snaplet', 'snipkin', 'voidling'].map(loadMonster)); // a page draws them at once

const NIGHT = '#123b41', RED = '#b92f24', LINE = '#cdb27c', HEAD = '#e9d5a9', GOLD = '#ffcb57', DEAD = '#d8c399';
const each = (list, fn) => list.map(fn).join('');
const upTo = (n) => Array.from({ length: n }, (_, i) => i);
let drawn = 0;

// ---------------------------------------------------------------- pieces

/** A drawing of ours, `s` large, its middle at x, y. */
const put = (svg, x, y, s, color = '') => svg.replace('<svg ', `<svg x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}"${color && ` color="${color}"`} `);
const sign = (id, x, y, s, color = INK) => put(SIGNS[id], x, y, s, color);
const monster = (id, evolved, x, y, s) => put(formsOf(id)[evolved ? 'evolved' : 'base'](`ebg${++drawn}`), x, y, s);
const face = (id, evolved, x, y, s) => { const [fx, fy, fs] = FACES[id][evolved ? 1 : 0]; return put(formsOf(id)[evolved ? 'evolved' : 'base'](`ebg${++drawn}`).replace(/viewBox="[^"]*"/, `viewBox="${fx} ${fy} ${fs} ${fs}"`), x, y, s); };
/** Ink on paper, without the dark rim of label(). */
const text = (x, y, words, size = 22, color = INK, anchor = 'middle') => `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" font-weight="800" fill="${color}" style="font-family:var(--font-display, system-ui)">${words}</text>`;

/** An empty piece of the strip: `n` beats, `c` wide each, from beat `first` on. `next` leaves room for the next round. */
function paper(x, y, c, n, h, { first = 1, next = 0 } = {}) {
  return `<rect x="${x}" y="${y}" width="${c * n + next}" height="${h}" fill="${PAPER}"/><rect x="${x}" y="${y}" width="${c * n + next}" height="26" fill="${HEAD}"/>${next ? `<rect x="${x + c * n}" y="${y}" width="${next}" height="${h}" fill="${HEAD}"/><path d="M${x + c * n} ${y}v${h}" stroke="#a98951" stroke-width="2.500" stroke-dasharray="6 5"/>` : ''}
    ${each(upTo(n), (i) => `${i ? `<path d="M${x + i * c} ${y}v${h}" stroke="${LINE}" stroke-width="1.500"/>` : ''}${text(x + (i + 0.5) * c, y + 19.5, first + i, 18, '#7d5a33')}`)}`;
}
/** An attack of the enemy, the middle of its upper edge at x, y. */
function attack(x, y, n, { w = 50, h = 34, note = '', kind = 'crack', state = '' } = {}) {
  const off = state === 'off', back = off ? DEAD : state === 'stopped' ? '#8d8371' : RED, ink = off ? '#6b4d31' : '#fff', big = h > 50, size = big ? 29 : 21, base = y + (note || off ? (big ? 31 : 24) : h / 2 + size * 0.36), wide = size * 0.62 * String(n).length;
  // "off" stands 0.025 beside the middle. Exactly there, it starts between two quarters of a pixel, and Chrome does not always draw it the same.
  return `<path d="M${x - w / 2} ${y}h${w}v${h}h${7 - w / 2}l-7 9l-7 -9h${7 - w / 2}z" fill="${back}"/>${sign(state === 'stopped' ? 'shield' : 'sword', x - wide / 2 - 2, base - size * 0.35, size * 0.72, ink)}${text(x + size * 0.36, base, n, size, ink)}
    ${off || state === 'stopped' ? `<path d="M${x + size * 0.36 - wide / 2 - 2} ${base - size * 0.35}h${wide + 4}" stroke="${ink}" stroke-width="3"/>` : ''}${off ? text(x + 0.025, base + 23, 'off', 19, '#4c3420') : note ? `${sign(kind, x - 16, base + 16, 17, '#ffe3b8')}${text(x + 10, base + 22.5, note, 19, '#ffe3b8')}` : ''}`;
}
/** A move on the strip: it begins at x, takes `len` beats of `c`, and its number stands on the last. `side` is mine or theirs. */
function block(x, y, c, len, h, side, id, stamp, evolved = false) {
  const left = x + 2, cut = x + (len - 1) * c, right = x + len * c - 2, s = Math.min(h - 6, c - 6);
  return `<path d="M${cut} ${y}H${right - 8}q8 0 8 8v${h - 16}q0 8 -8 8H${cut}z" fill="var(--${side})"/><path d="M${cut} ${y}H${left + 8}q-8 0 -8 8v${h - 16}q0 8 8 8H${cut}z" fill="var(--${side})"/><path d="M${cut} ${y}H${left + 8}q-8 0 -8 8v${h - 16}q0 8 8 8H${cut}z" fill="#fff" opacity=".45"/>
    <path d="M${left + 8} ${y}H${right - 8}q8 0 8 8v${h - 16}q0 8 -8 8H${left + 8}q-8 0 -8 -8v${16 - h}q0 -8 8 -8zM${cut} ${y}v${h}" fill="none" stroke="${INK}" stroke-width="2.500"/>${face(id, evolved, left + s / 2 + 3, y + h / 2, s)}${SIGNS[stamp] ? sign(stamp, cut + c / 2 - 1, y + h / 2, 25) : text(cut + c / 2 - 1, y + h / 2 + 8, stamp, 23)}`;
}
/** What lands on a beat. Both at once: a burst behind it. */
const burst = (x, y, r) => `<path d="M${each(upTo(24), (i) => { const a = (i * Math.PI) / 12, d = i % 2 ? r * 0.76 : r * (1 + 0.08 * (i % 3)); return `${i ? 'L' : ''}${(x + Math.cos(a) * d * 1.15).toFixed(1)} ${(y + Math.sin(a) * d).toFixed(1)}`; })}Z" fill="${GOLD}"/>`;
const hit = (x, y, n, both = false) => `${both ? burst(x, y, 21) : ''}${text(x, y + 8, n, 23)}`;
const bricks = (x, y, w, n) => `<rect x="${x}" y="${y}" width="${w * n}" height="12" fill="#d5793f" stroke="#5a3018" stroke-width="2.500"/><path d="M${x} ${y + 6}h${w * n}${each(upTo(n * 2), (i) => `M${x + (i + 0.5) * (w / 2)} ${y + (i % 2 ? 6 : 0)}v6`)}" stroke="#5a3018" stroke-width="2"/>`;
const medal = (x, y, r, inner, rim = '#a8702a') => `<circle cx="${x}" cy="${y}" r="${r}" fill="#d8ecdf" stroke="${INK}" stroke-width="7"/><circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${rim}" stroke-width="4"/>${inner}`;

const big = (id) => MONSTERS[id][1].dmg, quick = (id) => MONSTERS[id][0].dmg;
const [first] = ENEMIES.prismite.bars, shell = ENEMIES.prismite.shell, called = first.find((a) => a[2] > 0), beatOne = ENEMIES.bassquatch.bars.flat().find((a) => a[3] > 0);

// ---------------------------------------------------------------- pages

/** The whole strip: both rows below the enemy's plan, and the needle on beat 4. */
function strip() {
  const c = 55, x = 20, at = (b) => x + (b - 0.5) * c, start = (b) => x + (b - 1) * c;
  return picture(`${paper(x, 16, c, BEATS, 238)}<rect x="${x}" y="104" width="440" height="42" fill="#fff8e6"/><path d="M${x} 104h440M${x} 146h440M${x} 200h440" stroke="${LINE}" stroke-width="2"/>
    <rect x="${start(4)}" y="16" width="${c}" height="238" fill="#e9b653" opacity=".45"/><path d="M${start(4)} 12v246M${start(5)} 12v246" stroke="#a8702a" stroke-width="3.500"/>
    ${each(first, ([b, n]) => attack(at(b), 48, n))}${hit(at(4), 125, big('coilbit') + quick('cinderpaw'), true)}${hit(at(7), 125, quick('finlet'))}
    ${block(start(1), 149, c, 4, 48, 'theirs', 'coilbit', big('coilbit'))}${block(start(3), 203, c, 2, 48, 'mine', 'cinderpaw', quick('cinderpaw'))}${block(start(6), 203, c, 2, 48, 'mine', 'finlet', quick('finlet'))}`, NIGHT);
}

/** A quick move and a big one, each landing on its last beat, and the moon after the big one. */
function lengths() {
  const c = 74, x = 22;
  return picture(`${paper(x, 18, c, 5, 234)}<path d="M${x} 134h${5 * c}" stroke="${LINE}" stroke-width="2"/>
    ${block(x, 68, c, 2, 58, 'mine', 'cinderpaw', quick('cinderpaw'))}${block(x, 172, c, 4, 58, 'mine', 'cinderpaw', big('cinderpaw'))}
    ${arrow(x + 1.5 * c + 78, 97, x + 2 * c + 8, 97)}${arrow(x + 3.5 * c, 140, x + 3.5 * c, 166)}
    ${medal(428, 201, 33, face('cinderpaw', false, 428, 201, 52))}<circle cx="450" cy="176" r="15" fill="${INK}"/>${sign('moon', 450, 176, 19, '#cfe3ff')}`, NIGHT);
}

/** The same two moves on one beat, and on two. */
function together() {
  const c = 48, y = 92, draw = (x, inner) => `${paper(x, y, c, 4, 160)}<rect x="${x}" y="${y + 26}" width="${4 * c}" height="42" fill="#fff8e6"/><path d="M${x} ${y + 68}h${4 * c}M${x} ${y + 114}h${4 * c}" stroke="${LINE}" stroke-width="2"/>${inner}`;
  const a = quick('finlet'), b = quick('cinderpaw'), left = 22, right = 266, theirs = (x) => block(x, y + 71, c, 2, 40, 'theirs', 'finlet', a), mine = (x) => block(x, y + 117, c, 2, 40, 'mine', 'cinderpaw', b);
  return picture(`${monster('prismite', false, 240, 48, 88)}
    ${draw(left, `${hit(left + 3.5 * c, y + 47, a + b - shell, true)}${text(left + 1.4 * c, y + 55, `${a} + ${b} − ${shell}`, 19, '#7a4a22')}${theirs(left + 2 * c)}${mine(left + 2 * c)}`)}
    ${draw(right, `${hit(right + 1.5 * c, y + 47, a - shell)}${hit(right + 3.5 * c, y + 47, b - shell)}${theirs(right)}${mine(right + 2 * c)}`)}`, NIGHT);
}

/** The two ways to call an attack off. */
function calledOff() {
  return picture(`${attack(76, 26, called[1], { w: 106, h: 70, note: called[2] })}${arrow(142, 62, 178, 62)}${medal(240, 66, 42, face('prismite', false, 240, 66, 66))}${label(240, 122, `−${called[2]}`, { size: 25, color: '#fff' })}${arrow(302, 62, 338, 62)}${attack(404, 26, called[1], { w: 106, h: 70, state: 'off' })}
    <path d="M24 137H456" stroke="#2c6a72" stroke-width="3"/>
    ${attack(76, 158, beatOne[1], { w: 106, h: 70, note: beatOne[3], kind: 'target' })}${arrow(142, 194, 178, 194)}${burst(240, 196, 44)}${text(240, 206, beatOne[3], 31)}${arrow(302, 194, 338, 194)}${attack(404, 158, beatOne[1], { w: 106, h: 70, state: 'off' })}`, NIGHT);
}

/** A wall under an attack, and an attack that leaves the round. */
function wallsAndPushes() {
  const c = 50, x = 90, wall = MONSTERS.snipkin[0].wall, late = 6 * c;
  return picture(`${paper(x, 14, c, 6, 112)}${bricks(x + c, 84, c, wall + 1)}${attack(x + 3.5 * c, 44, first[0][1], { state: 'stopped' })}${medal(48, 70, 30, face('snipkin', false, 48, 70, 46))}
    ${paper(x, 144, c, 6, 112, { first: 3, next: 72 })}<rect x="${x + late - c + 5}" y="176" width="${c - 10}" height="40" rx="6" fill="none" stroke="${RED}" stroke-width="2.500" stroke-dasharray="6 5"/>${sign('push', x + late - c / 2, 196, 22, RED)}${attack(x + late + 36, 176, first[1][1])}${arrow(x + late - 4, 238, x + late + 40, 238)}${medal(48, 200, 30, face('narlet', false, 48, 200, 46))}`, NIGHT);
}

/** The five stops, the shared health, and what a win brings. */
function run() {
  const stops = [face('prismite', false, 56, 62, 46), face('voidling', false, 142, 62, 46), face('snaplet', true, 228, 62, 46), sign('tent', 314, 60, 34, '#7b4a1c'), face('beatkin', true, 412, 64, 64)];
  const card = (x, inner) => `<rect x="${x}" y="142" width="104" height="104" rx="14" fill="#fdf3da" stroke="${INK}" stroke-width="4"/>${inner}`;
  return picture(`<path d="M56 62H412" stroke="#a8702a" stroke-width="7"/>${each(stops, (inner, i) => medal([56, 142, 228, 314, 412][i], i === 4 ? 64 : 62, i === 4 ? 40 : 30, inner, i === 4 ? RED : undefined))}${sign('crown', 412, 22, 32, '#ffd34e')}
    ${sign('heart', 62, 194, 58, '#ff6a5a')}${card(120, monster('narlet', false, 172, 194, 88))}${card(236, put(RELIC_ART.drum, 288, 194, 74))}${card(352, put(RELIC_ART.fork, 404, 194, 74))}`, NIGHT);
}

export default [
  { title: 'Eight beats', text: 'The enemy shows its next eight beats. You both write your monsters’ moves underneath, then everything plays at once.', art: strip },
  { title: 'Where moves land', text: 'A quick move takes two beats, a big one four, and lands on the last. After a big move a monster has only its quick one for a round.', art: lengths },
  { title: 'One beat, one hit', text: `What lands on the same beat counts as one hit. This shell takes its ${shell} off only once.`, art: together },
  { title: 'Attacks called off', text: 'A broken heart says how much health the enemy has to lose before the attack. A target says how much has to land on the attack’s very beat.', art: calledOff },
  { title: 'Walls and pushes', text: 'A wall stops one attack of any size. An attack that is pushed past beat eight comes in the next round.', art: wallsAndPushes },
  { title: 'The run', text: 'You share one health through three enemies and a boss. After a win you each pick a monster or a relic, and before the boss you rest or evolve.', art: run },
];
