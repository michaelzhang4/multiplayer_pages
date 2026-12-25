// The pieces on the table: a whole animal with its two numbers and its two lines of text, a half that waits, and the small signs.
import { el, render } from '../../core/dom.js';
import { CHICK_SVG, animalSVG } from '../_animals/animals.js';
import { nameOf, whatWords, whenWords } from './about.js';
import { LIMIT, isChick } from './fight.js';
import { BODIES, HEADS } from './halves.js';

const sign = (body, box = '0 0 32 32') => `<svg viewBox="${box}" aria-hidden="true" focusable="false">${body}</svg>`;
const EDGE = 'stroke="#241d33" stroke-width="2.6" stroke-linejoin="round"';
export const SIGNS = {
  hp: sign(`<path d="M16 29.500C6.500 22 2 16.500 2 11 2 6.500 5.400 3.500 9.300 3.500c2.900 0 5.400 1.600 6.700 4 1.300-2.400 3.800-4 6.700-4C26.600 3.500 30 6.500 30 11c0 5.500-4.500 11-14 18.500Z" fill="#d8344f" ${EDGE}/>`),
  atk: sign(`<path d="M16 1.500 19.700 7 26 5.200 25.300 11.700 31 15 26.300 19.400 28 25.700 21.600 25.900 19 31 16 27.400 13 31 10.400 25.900 4 25.700 5.700 19.400 1 15 6.700 11.700 6 5.200 12.300 7Z" fill="#e88a1a" ${EDGE}/>`),
  guard: sign(`<path d="M16 2 28 6v9c0 8-5.500 12.500-12 15C9.500 27.500 4 23 4 15V6Z" fill="#5b8fd8" ${EDGE}/>`),
  heart: sign(`<path d="M16 28C7 21 3 16 3 11c0-4 3-6.500 6.300-6.500 2.900 0 5.400 1.600 6.700 4 1.300-2.400 3.800-4 6.700-4C26 4.500 29 7 29 11c0 5-4 10-13 17Z" fill="#ff6272" ${EDGE}/>`),
  lost: sign(`<path d="M16 28C7 21 3 16 3 11c0-4 3-6.500 6.300-6.500 2.900 0 5.400 1.600 6.700 4 1.300-2.400 3.800-4 6.700-4C26 4.500 29 7 29 11c0 5-4 10-13 17Z" fill="none" stroke="#8d87a8" stroke-width="2.600" stroke-dasharray="4 3.500"/>`),
  tick: sign('<path d="m6 17 7 7L27 8" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'),
  cross: sign('<path d="m8 8 16 16M24 8 8 24" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>'),
};

/** Only one half, cut out of the drawing of a whole animal. */
export const halfSVG = (kind, id, seat, flip = false) => {
  const heads = kind === 'heads', left = heads !== flip; // a head lies on the left, unless it looks to the right
  return animalSVG(heads ? id : null, heads ? null : id, { owners: [seat, seat], flip }).replace('viewBox="0 0 520 300"', `viewBox="${left ? 14 : 236} 6 270 282"`);
};
const stars = (lv) => (lv > 1 ? el('i', { class: 'hv-stars' }, '★'.repeat(lv)) : null);

/** A number on its sign: attack below the body, health below the head. */
function badge(kind) {
  const value = el('span'), node = el('b', { class: `hv-num is-${kind}` }, el('i', { html: SIGNS[kind] }), value);
  return { node, set(n) { if (value.textContent === String(n)) return; value.textContent = n; node.classList.toggle('is-wide', String(n).length > 1); } };
}

/**
 * One animal on the table.
 * @param {0 | 1} side                 0 stands on our side and looks right, 1 is one of theirs
 * @param {[number, number] | null} seats  who owns heads and who owns bodies, for the borders of ours
 */
export function createBeast(side, seats) {
  const art = el('span', { class: 'hv-art' }), atk = badge('atk'), hp = badge('hp'), shield = el('span'), guard = el('b', { class: 'hv-num hv-guard', hidden: true }, el('i', { html: SIGNS.guard }), shield);
  const taken = el('span', { class: 'hv-taken' }), fig = el('span', { class: 'hv-fig' }, art, atk.node, hp.node, guard, taken);
  const when = el('span', { class: 'hv-line is-when' }), what = el('span', { class: 'hv-line is-what' });
  const pips = el('span', { class: 'hv-pips', 'aria-hidden': 'true' }, Array.from({ length: LIMIT }, () => el('i')));
  const words = el('span', { class: 'hv-words' }, when, what), marks = el('span', { class: 'hv-marks' });
  const node = el('button', { type: 'button', class: `hv-beast ${side ? 'is-theirs' : 'is-ours'}` }, fig, words, pips, marks);
  let drawn = '', said = '';

  const beast = {
    side, node, fig, art, when, what, words, marks, taken, x: null, at: null, small: false, deeds: null, woken: null, owners: null,
    /** Shows this animal. `deeds(size)`: what its halves did, instead of what they can do. `owners`: who takes which half of one of theirs. */
    set(x, { deeds = null, owners = null } = {}) { beast.x = x; beast.deeds = deeds; beast.owners = owners; beast.paint(); },
    paint() {
      const { x } = beast, owners = beast.owners ?? seats ?? [null, null], key = `${x.head} ${x.body} ${owners}`;
      if (key !== drawn) { drawn = key; art.innerHTML = isChick(x) ? CHICK_SVG : animalSVG(x.head, x.body, { owners, flip: !side }); node.classList.toggle('is-chick', isChick(x)); }
      atk.set(x.atk); hp.set(x.hp);
      guard.hidden = !x.guard; shield.textContent = x.guard || '';
      [...pips.children].forEach((p, i) => p.classList.toggle('is-used', i < x.n));
      pips.classList.toggle('is-out', x.n >= LIMIT);
      beast.say();
    },
    /** The two lines of text, as long as the place allows. */
    say() {
      const { x, small, woken } = beast, size = small ? 'tiny' : 'card', chick = isChick(x), did = beast.deeds?.(size);
      node.classList.toggle('has-deeds', !!did);
      const a = chick ? '' : did ? did.head : woken ?? whenWords(x.head, size, !side), b = chick ? '' : did ? did.body : whatWords(x.body, x.bl, size, !side), key = [a, b, x.hl, x.bl].join('|');
      if (key === said) return;
      said = key;
      words.hidden = chick;
      render(when, woken || did ? null : stars(x.hl), a);
      render(what, did ? null : stars(x.bl), b);
    },
    /** What a screen reader says. */
    name(place) {
      const { x } = beast, chick = isChick(x), did = beast.deeds?.('card');
      return [`${side ? 'Theirs' : 'Ours'}, place ${place}: ${nameOf(x)}`, `${x.atk} attack, ${x.hp} health`, chick ? '' : did ? `${did.head}. ${did.body}` : `${whenWords(x.head, 'card', !side)}: ${whatWords(x.body, x.bl, 'card', !side)}`].filter(Boolean).join('. ');
    },
  };
  return beast;
}

/** A half that has no place in the line. */
export function createHalf(kind, half, seat, props) {
  const heads = kind === 'heads', { name } = heads ? HEADS[half.id] : BODIES[half.id];
  return el('button', { type: 'button', class: `hv-half is-${kind}`, 'aria-label': `Waiting: ${name} ${heads ? 'head' : 'body'}. ${heads ? whenWords(half.id) : whatWords(half.id, half.lv)}`, ...props },
    el('span', { class: 'hv-half__art', html: halfSVG(kind, half.id, seat, true) }),
    el('b', { class: `hv-num is-${heads ? 'hp' : 'atk'}` }, el('i', { html: SIGNS[heads ? 'hp' : 'atk'] }), el('span', {}, (heads ? HEADS[half.id].hp : BODIES[half.id].atk)[half.lv - 1])),
    el('span', { class: 'hv-half__words' }, stars(half.lv), heads ? whenWords(half.id, 'tiny') : whatWords(half.id, half.lv, 'tiny')));
}
