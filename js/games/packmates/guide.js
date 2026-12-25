// The pages of "How to play", drawn with the game's own creatures, signs and lands. The numbers in them come from the rules.
import { arrow, label, picture, pointer, ring } from '../../core/guide-art.js';
import { creature, fit, loadCreature } from './art/creatures.js';
import { landPicture } from './art/lands.js';
import { MORE_SIGNS, PILLOW } from './art/more.js';
import { SIGNS, TABLE, THINGS, egg, landSign, ruleSign, trophy, typeBadge } from './art/things.js';
import { PRICE } from './logic.js';
import { BEATS, PETS, STEPS, TYPES, WILD } from './roster.js';
import { ARROW } from './versus.js';

const INK = '#1b1636', ME = 'var(--p0)', FRIEND = 'var(--p1)';
const CAST = { cinderpaw: [1, 2, 3], finlet: [1, 3], squoak: [1], sporling: [1], fizzlet: [1], tockling: [1], voidling: [1], kilnling: [1], lapup: [1], embercrow: [1], beamouth: [1], rockabilla: [1], moonarch: [1], anchorus: [1], nautilstrom: [1] };
await Promise.all(Object.entries(CAST).flatMap(([id, forms]) => forms.map((form) => loadCreature(id, form))));

const each = (list, fn) => list.map(fn).join('');
const NUMBERS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

// ---------------------------------------------------------------- pieces

let drawn = 0;
/** Somebody in a place `s` wide, with the feet at x, y. Wild ones look to the left. */
function one(id, x, y, s, { form = 1, dim = false } = {}) {
  const w = s * fit(id, form), wild = !PETS[id], svg = creature(id, form, `pmg${++drawn}`).replace('<svg ', `<svg width="${w}" height="${w}" overflow="visible" `);
  return `<g transform="translate(${x + (wild ? w / 2 : -w / 2)} ${y - w * 0.95})${wild ? ' scale(-1 1)' : ''}"${dim ? ' opacity=".4"' : ''}>${svg}</g>`;
}
const put = (svg, x, y, s, color = '#fff') => svg.replace('<svg ', `<svg x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" color="${color}" `);
const sign = (key, x, y, s, color) => put(SIGNS[key], x, y, s, color);
const thing = (key, x, y, s) => put(THINGS[key], x, y, s);
/** Attack and health, as they stand under everybody. */
const numbers = (x, y, atk, hp, s = 40) => `${sign('attack', x - s * 0.5, y, s, '#ff9a3d')}${sign('health', x + s * 0.5, y, s, '#f0446a')}${label(x - s * 0.5, y + s * 0.18, atk, { size: s * 0.5, color: '#fff' })}${label(x + s * 0.5, y + s * 0.15, hp, { size: s * 0.5, color: '#fff' })}`;
/** The steps to the next form: so many are done. */
const steps = (x, y, done, all) => `<rect x="${x - all * 9 - 4}" y="${y - 9}" width="${all * 18 + 8}" height="18" rx="9" fill="${INK}"/>${each(Array.from({ length: all }), (_, i) => `<circle cx="${x + (i - (all - 1) / 2) * 18}" cy="${y}" r="5.500" fill="${i < done ? '#ffd98a' : 'none'}" stroke="#ffd98a" stroke-width="2.500"/>`)}`;
const dark = (x, y, text) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="18" font-weight="800" fill="#17131f" style="font-family:var(--font-display, system-ui)">${text}</text>`;
const flag = (x, y, text, color, w = 66) => `<rect x="${x}" y="${y}" width="${w}" height="26" rx="7" fill="${color}" stroke="${INK}" stroke-width="3"/>${dark(x + w / 2, y + 19, text)}`;
/** Whoever is ready has a tick at their name. */
const set = (x, y, text, color, w) => `<rect x="${x}" y="${y}" width="${w + 26}" height="26" rx="7" fill="${color}" stroke="${INK}" stroke-width="3"/>${dark(x + w / 2, y + 19, text)}${sign('tick', x + w + 9, y + 13, 20, '#17131f')}`;
/** A piece of a land. */
const land = (region, boss, x, y, w, h, part = 'lower') => landPicture({ region, boss, step: 1, part, id: `pmg${++drawn}` }).replace('<svg ', `<svg x="${x}" y="${y}" width="${w}" height="${h}" `);
const boards = (region, boss) => `${land(region, boss, 0, 0, 480, 134, 'upper')}${land(region, boss, 0, 134, 480, 136)}${flag(8, 8, 'Friend', FRIEND)}${flag(8, 142, 'You', ME, 46)}`;
const shop = (y, h) => `<rect y="${y}" width="480" height="${h}" fill="#7d4a30"/><rect y="${y}" width="480" height="5" fill="#b87b4d"/>`;
const price = (x, y, n) => `<rect x="${x - 21}" y="${y - 13}" width="42" height="26" rx="13" fill="${INK}"/>${label(x - 9, y + 7, n, { size: 18, color: '#ffd98a' })}${sign('coin', x + 9, y, 16, '#ffcf4a')}`;
/** The arrow between the two in front: this type hits harder. A wild one's is red and points to the left. */
const strong = (type, x, y, s, wild = false) => `<path transform="translate(${x} ${y}) scale(${(wild ? -s : s) / 48} ${s / 48}) translate(-24 -24)" d="${ARROW}" fill="${wild ? '#ff6b5e' : '#fff6d8'}" stroke="${INK}" stroke-width="${144 / s}" stroke-linejoin="round"/>${put(typeBadge(type), x + (wild ? s : -s) * 0.13, y, s * 0.46)}`;
const card = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="#fff6e4" stroke="${INK}" stroke-width="4"/>`;

// ---------------------------------------------------------------- the pages

const page = (id, title, text, draw) => ({ id, title, text, art: () => picture(draw()) });
const Word = (n) => NUMBERS[n].replace(/^./, (c) => c.toUpperCase());

export default [
  page('begin', 'Your first morning', 'Drag a pet to your side, or onto one of its kind: it grows. Anything can go over to your friend, and when both press Ready, the fight begins.', () =>
    land('sea', 'beamouth', 0, 0, 480, 88, 'upper') + land('sea', 'beamouth', 0, 88, 480, 90) + shop(176, 94) + set(8, 8, 'Friend', FRIEND, 66) + set(8, 96, 'You', ME, 42)
    + `<ellipse cx="62" cy="160" rx="34" ry="9" fill="#ffffff80" stroke="${INK}" stroke-width="4"/>` + one('finlet', 176, 172, 88) + one('tockling', 214, 84, 74)
    + one('cinderpaw', 62, 264, 86) + one('finlet', 176, 264, 84) + one('squoak', 290, 264, 86) + each([106, 222, 334], (x) => price(x, 200, PRICE))
    + arrow(62, 184, 62, 150) + arrow(176, 186, 176, 156) + label(232, 138, '+1', { size: 26, color: '#ffe08a' }) + arrow(290, 184, 290, 60)
    + `<rect x="364" y="194" width="108" height="42" rx="13" fill="#8fe39b" stroke="${INK}" stroke-width="3"/>${sign('tick', 384, 215, 22, '#17131f')}${dark(424, 221, 'Ready')}` + pointer(452, 224)),

  page('goal', 'Three lands', 'Three fights wait in each land, the last against its boss, and you share your hearts. Each land has its gift, its boss\'s rule and stronger pets in the shop.', () =>
    each([['sea', 'beamouth'], ['volcano', 'rockabilla'], ['sky', 'moonarch']], ([region, boss], i) => `<svg x="${i * 160}" y="0" width="160" height="270" overflow="hidden">${land(region, boss, 0, 0, 160, 270)}${one(boss, 84, 236, 150)}</svg><rect x="${i * 160 + 36}" y="8" width="88" height="46" rx="14" fill="${INK}"/>${put(landSign(region), i * 160 + 59, 31, 36)}${put(ruleSign(WILD[boss].rule), i * 160 + 101, 31, 36)}`)
    + each([160, 320], (x) => `<path d="M${x} 0V270" stroke="${INK}" stroke-width="5"/>${arrow(x - 24, 246, x + 26, 246)}`) + `<rect x="8" y="230" width="96" height="34" rx="17" fill="${INK}"/>` + each([28, 56, 84], (x) => sign('health', x, 247, 24, '#ff5d7a'))),

  page('match', 'Matches make them evolve', `${Word(STEPS[1])} matches bring the second form, ${NUMBERS[STEPS[2] - STEPS[1]]} more the last one, each with an egg for your friend. Both pets' matches count: two second forms make a last one.`, () =>
    land('volcano', 'rockabilla', 0, 0, 480, 270) + one('cinderpaw', 56, 214, 104) + steps(56, 236, 1, 2) + arrow(98, 160, 130, 160) + one('cinderpaw', 184, 214, 122, { form: 2 }) + steps(184, 236, 2, 3) + arrow(240, 160, 272, 160) + one('cinderpaw', 354, 218, 158, { form: 3 })
    + label(114, 130, '+1', { size: 24, color: '#ffe08a' }) + label(256, 130, '+1', { size: 24, color: '#ffe08a' }) + put(egg('dark', 'whole', `pmg${++drawn}`), 440, 80, 60) + arrow(392, 92, 412, 84)),

  page('share', 'Share everything', 'Everything can go over to your friend, a pet or relic once a day. When both sides are full, drop a pet onto one of theirs to offer a swap.', () =>
    boards('sea', 'beamouth') + one('tockling', 110, 118, 84) + one('finlet', 196, 118, 104, { form: 3 }) + one('sporling', 100, 254, 84) + one('kilnling', 196, 254, 86)
    + arrow(204, 184, 204, 122, { bend: -0.2 }) + thing('honey', 300, 210, 46) + arrow(286, 182, 240, 108, { bend: 0.2 }) + sign('coin', 366, 210, 40, '#ffcf4a') + arrow(366, 182, 366, 98) + thing('spear', 432, 210, 46) + arrow(432, 180, 432, 98)),

  page('types', 'Who beats whom', 'Every type is strong against two others: its hits do double damage to them. An arrow between the two in front shows who hits harder.', () =>
    each(TYPES, (type, i) => { const x = i < 4 ? 20 : 256, y = 14 + (i < 4 ? i : i - 4 + 0.5) * 61; return `<rect x="${x}" y="${y}" width="204" height="54" rx="15" fill="#2c2862"/>${put(typeBadge(type), x + 32, y + 27, 44)}${arrow(x + 68, y + 27, x + 98, y + 27)}${each(BEATS[type], (other, k) => put(typeBadge(other), x + 128 + k * 44, y + 27, 34))}`; })),

  page('clash', 'The two in front', 'The first pet and the first wild one hit each other at the same time. Whoever falls makes room for the next, and a fifth pet rests.', () =>
    land('sea', 'beamouth', 0, 0, 480, 270) + PILLOW.replace('<svg ', '<svg x="8" y="128" width="64" height="40" ') + one('tockling', 40, 154, 58) + one('sporling', 84, 214, 88) + one('cinderpaw', 172, 200, 140, { form: 2 }) + one('nautilstrom', 356, 214, 214) + numbers(168, 226, 6, 9) + numbers(350, 232, 4, 33)
    + strong('water', 250, 110, 62, true) + label(172, 60, '-8', { size: 36, color: '#ff8a7a' }) + label(352, 40, '-6', { size: 30, color: '#ffffff' })),

  page('help', 'Nobody is alone', 'Whoever has beaten their wild ones runs over to help. When a line falls, its wild ones go over, too.', () =>
    boards('volcano', 'rockabilla') + one('fizzlet', 104, 118, 84) + one('cinderpaw', 196, 118, 100, { form: 2 }) + arrow(214, 122, 214, 184, { bend: -0.2 }) + one('finlet', 118, 254, 88) + one('anchorus', 372, 254, 128) + ring(340, 64, 30, '#7ddc8f') + sign('tick', 340, 64, 34, '#7ddc8f')),

  page('night', 'Overnight', 'A moon shows what a pet gets in the evening, when both are ready. Eggs and pinned goods stay for tomorrow, your coins do not.', () =>
    land('sea', 'beamouth', 0, 0, 480, 178) + `<rect width="480" height="178" fill="#141238" opacity=".62"/><circle cx="404" cy="46" r="26" fill="#ffe9ad"/><circle cx="415" cy="39" r="22" fill="#2b3157"/>` + one('tockling', 140, 166, 108) + one('finlet', 268, 166, 112)
    + `<rect x="232" y="112" width="92" height="30" rx="15" fill="#cfd8ff" stroke="${INK}" stroke-width="3"/>${put(MORE_SIGNS.evening, 250, 127, 22, '#1c2358')}${dark(290, 134, '+1/+1')}` + arrow(178, 92, 226, 92, { bend: 0.3 })
    + shop(176, 94) + put(egg('leaf', 'whole', `pmg${++drawn}`), 92, 224, 66) + one('cinderpaw', 224, 262, 82) + put(SIGNS.pin, 262, 200, 30, '#ff8a7a') + sign('coin', 364, 224, 50, '#ffcf4a') + `<path d="M338 250 390 198" stroke="${INK}" stroke-width="13" stroke-linecap="round"/><path d="M338 250 390 198" stroke="#ff6b5e" stroke-width="7" stroke-linecap="round"/>`),

  page('spoils', 'After the fight', 'You each take one of four things, and the pet that did the most grows. Halfway through a boss fight, change places and give a snack.', () =>
    `<rect width="480" height="270" fill="#35305f"/>` + sign('star', 168, 32, 34, '#ffd23f') + one('finlet', 218, 56, 52) + label(290, 41, '+1/+1', { size: 24, color: '#ffe08a' }) + each([0, 1, 2, 3], (i) => card(20 + i * 113, 80, 101, 128)) + put(TABLE.coins, 70, 140, 74) + put(egg('water', 'whole', `pmg${++drawn}`), 183, 140, 76) + put(trophy('pearl', `pmg${++drawn}`), 296, 140, 84) + put(TABLE.honeypot, 409, 140, 74)
    + flag(163, 196, 'You', ME, 46) + flag(263, 196, 'Friend', FRIEND)),
];
