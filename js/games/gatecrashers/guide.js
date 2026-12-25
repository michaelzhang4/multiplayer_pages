// The pages of "How to play", drawn with the game's own monsters and signs: the hall on the left, the night on the right, the wall in between.
// The numbers in them come from the rules.
import { arrow, label, picture, pointer, ring, tick } from '../../core/guide-art.js';
import { formsOf, loadMonster } from '../monsters/art.js';
import { INK, SIGNS } from './art.js';
import { BOSS, DAYS, EVOLVE, HEARTS } from './logic.js';
import { KINDS } from './roster.js';

await Promise.all(['beatkin', 'cinderpaw', 'embercrow', 'fusling', 'kilnling', 'snaplet', 'snipkin', 'sporling', 'twigator', 'voidling', 'voltray'].map(loadMonster));

const ME = 'var(--p0)', FRIEND = 'var(--p1)', RED = '#ff6b86', GOLD = '#ffd166';
const WALL = 214, THICK = 52; // the wall stands from x = 214 to 266
const each = (list, fn) => list.map(fn).join('');

// ---------------------------------------------------------------- pieces

let drawn = 0;
/** A monster, `s` wide, with its feet at x, y. Those in a crowd look to the left. */
function monster(id, x, y, s, { crowd = false, evolved = false, dim = false } = {}) {
  const svg = formsOf(id)[evolved ? 'evolved' : 'base'](`gcg${++drawn}`).replace('<svg ', `<svg width="${s}" height="${s}" `);
  return `<g transform="translate(${x + (crowd ? s / 2 : -s / 2)} ${y - s * 0.95})${crowd ? ' scale(-1 1)' : ''}"${dim ? ' opacity=".35"' : ''}>${svg}</g>`;
}
const sign = (key, x, y, s, color) => SIGNS[key].replace('<svg ', `<svg x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" color="${color}" `);
/** Attack and health, as they stand under a monster in the gate. */
const numbers = (x, y, atk, hp, color = '#2b2a63') => `<rect x="${x - 50}" y="${y - 16}" width="100" height="32" rx="16" fill="${color}" stroke="${INK}" stroke-width="4"/>${sign('sword', x - 33, y, 19, '#ffb84d')}${label(x - 13, y + 7, atk, { size: 21, color: '#fff' })}${sign('heart', x + 13, y, 19, RED)}${label(x + 34, y + 7, hp, { size: 21, color: '#fff' })}`;
const banner = (y, text, color) => `<rect x="${WALL + THICK / 2 - 33}" y="${y - 15}" width="66" height="30" rx="8" fill="${color}" stroke="${INK}" stroke-width="4"/><text x="${WALL + THICK / 2}" y="${y + 6.500}" text-anchor="middle" font-size="18" font-weight="800" fill="#17131f" style="font-family:var(--font-display, system-ui)">${text}</text>`;
const hearts = (x, y, n) => sign('heart', x, y, 36, RED) + label(x + 37, y + 10, n, { size: 29, color: '#fff' });

const STARS = [[282, 16], [318, 34], [352, 12], [398, 26], [436, 10], [462, 40], [300, 56], [376, 48]];
/** The castle, with gates at these heights: [from, to]. */
const castle = (gates) => `<rect width="${WALL + 20}" height="270" fill="#a4583f"/><path d="M0 0H54V54H0ZM108 0H162V54H108ZM54 54H108V108H54ZM162 54H216V108H162ZM0 108H54V162H0ZM108 108H162V162H108ZM54 162H108V216H54ZM162 162H216V216H162ZM0 216H54V270H0ZM108 216H162V270H108Z" fill="#b56a48"/>
  <rect x="${WALL}" width="${480 - WALL}" height="270" fill="#1c2358"/><g fill="#dfe6ff">${each(STARS, ([x, y]) => `<circle cx="${x}" cy="${y}" r="1.700"/>`)}</g><path d="M${WALL} 76Q370 62 480 78V270H${WALL}Z" fill="#2a3a78"/>
  <rect x="${WALL}" y="-6" width="${THICK}" height="282" fill="#8b84b5" stroke="${INK}" stroke-width="4"/><path d="M${WALL} 34H${WALL + THICK}M${WALL} 68H${WALL + THICK}M${WALL} 102H${WALL + THICK}M${WALL} 136H${WALL + THICK}M${WALL} 170H${WALL + THICK}M${WALL} 204H${WALL + THICK}M${WALL} 238H${WALL + THICK}" stroke="#5f588d" stroke-width="3"/>
  ${each(gates, ([from, to]) => `<rect x="${WALL - 2}" y="${from}" width="${THICK + 4}" height="${to - from}" fill="#d9824e"/><path d="M${WALL - 4} ${from}h${THICK + 8}M${WALL - 4} ${to}h${THICK + 8}" stroke="${INK}" stroke-width="9"/><path d="M${WALL - 2} ${from}h${THICK + 4}M${WALL - 2} ${to}h${THICK + 4}" stroke="#a7a0cf" stroke-width="4"/>`)}`;
const TWO = [[26, 118], [158, 250]];

// ---------------------------------------------------------------- the pages

const NUMBERS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const page = (id, title, text, draw) => ({ id, title, text, art: () => picture(draw()) });
const [first, last] = Object.keys(BOSS);

export default [
  page('goal', 'Hold both gates', `Whoever is still standing outside when a battle ends gets in and costs a heart. Hold out for ${NUMBERS[DAYS]} days with the hearts you share.`, () =>
    castle(TWO) + monster('beatkin', 62, 116, 78) + monster('twigator', 150, 116, 82) + monster('kilnling', 362, 112, 74, { crowd: true, dim: true }) + tick(362, 74, 1.7)
    + monster('snipkin', 60, 250, 78, { dim: true }) + monster('voidling', 322, 250, 88, { crowd: true }) + monster('sporling', 424, 250, 78, { crowd: true })
    + banner(34, 'You', ME) + banner(166, 'Friend', FRIEND) + arrow(288, 214, 140, 214) + hearts(112, 184, '-1') + hearts(406, 26, HEARTS)),

  page('hire', 'Hire from your friend', 'Take one from the crowd at your friend\'s gate. It calms down and joins your line, and everybody you leave attacks your friend.', () =>
    castle(TWO) + monster('fusling', 56, 116, 72) + monster('snaplet', 140, 116, 80) + monster('beatkin', 150, 250, 78)
    + monster('voidling', 300, 250, 66, { crowd: true }) + monster('cinderpaw', 392, 250, 78, { crowd: true }) + monster('sporling', 452, 250, 58, { crowd: true }) + monster('twigator', 344, 178, 78, { crowd: true })
    + banner(34, 'You', ME) + banner(166, 'Friend', FRIEND) + arrow(302, 122, 184, 84, { bend: 0.24 }) + ring(344, 142, 42) + arrow(286, 226, 196, 226)),

  page('line', 'Put them in order', 'The two in front hit each other at the same time, until one side is gone. Tap two in your line and they change places.', () =>
    castle([[40, 232]]) + monster('twigator', 46, 118, 74) + monster('beatkin', 46, 236, 74) + arrow(46, 146, 46, 126) + arrow(46, 142, 46, 164) + pointer(70, 92)
    + monster('snaplet', 164, 190, 126) + monster('voidling', 330, 190, 126, { crowd: true }) + numbers(162, 214, 6, 4, '#5a2c4d') + numbers(332, 214, 5, 8) + label(150, 62, '-5', { size: 38, color: '#ff8a7a' }) + label(338, 62, '-6', { size: 38, color: '#ff8a7a' })
    + monster('sporling', 436, 232, 62, { crowd: true })),

  page('evolve', 'Two of a kind', `A second one of a kind makes yours evolve. It gets ${EVOLVE} more attack and health, and most of them also get better at what they do.`, () => {
    const { atk, hp } = KINDS.fusling;
    return `<rect width="480" height="270" fill="#a4583f"/><path d="M0 0H80V90H0ZM160 0H240V90H160ZM320 0H400V90H320ZM80 90H160V180H80ZM240 90H320V180H240ZM400 90H480V180H400ZM0 180H80V270H0ZM160 180H240V270H160ZM320 180H400V270H320Z" fill="#b56a48"/>`
      + monster('fusling', 74, 186, 104) + numbers(74, 212, atk, hp, '#5a2c4d') + label(136, 150, '+', { size: 44 }) + monster('fusling', 194, 186, 104) + arrow(254, 136, 306, 136) + monster('fusling', 386, 196, 172, { evolved: true }) + numbers(386, 220, atk + EVOLVE, hp + EVOLVE, '#5a2c4d');
  }),

  page('across', 'Across the wall', 'Some of them help or harm at the other gate. Point at a monster or tap it to read what it can do.', () => {
    const curve = 'M84 184C16 128 40 34 128 56';
    return castle(TWO) + `<rect width="480" height="270" fill="#0b0926" opacity=".55"/>` + monster('beatkin', 58, 116, 70, { dim: true }) + monster('snipkin', 166, 250, 76, { dim: true })
      + `<g fill="none" stroke-linecap="round"><path d="${curve}" stroke="#ff9f1c" stroke-width="16" opacity=".55"/><path d="${curve}" stroke="#fff0b8" stroke-width="6"/></g>`
      + monster('embercrow', 88, 252, 88) + monster('twigator', 160, 118, 94) + monster('voidling', 322, 118, 88, { crowd: true }) + monster('kilnling', 322, 250, 78, { crowd: true, dim: true })
      + `<circle cx="38" cy="112" r="21" fill="${GOLD}" stroke="${INK}" stroke-width="4"/>${sign('howl', 38, 112, 27, INK)}` + arrow(206, 76, 276, 76) + label(330, 30, '-4', { size: 30, color: '#ff8a7a' });
  }),

  page('return', 'They come back', `On days ${first} and ${last} whoever took your hearts comes back evolved, and nobody can be hired. All of them come to one gate, which you defend together.`, () =>
    castle([[26, 246]]) + monster('beatkin', 48, 122, 66) + monster('twigator', 132, 122, 76, { evolved: true }) + monster('fusling', 48, 244, 64) + monster('snipkin', 134, 244, 72)
    + monster('voltray', 312, 128, 96, { crowd: true, evolved: true }) + monster('voidling', 418, 128, 88, { crowd: true, evolved: true }) + monster('snaplet', 312, 250, 92, { crowd: true, evolved: true }) + monster('sporling', 418, 250, 84, { crowd: true, evolved: true })
    + banner(76, 'You', ME) + banner(196, 'Friend', FRIEND) + sign('crown', 366, 26, 42, GOLD)),
];
