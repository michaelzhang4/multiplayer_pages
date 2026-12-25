// Words in the big scenes: names that fall into place letter by letter, and sentences in which the numbers stand out.
import { el } from '../../../core/dom.js';
import { PALETTE } from './light.js';

const FIVE = 'M12 1.2 15.3 8l7.5 1-5.5 5.2 1.4 7.4L12 18 5.3 21.6l1.4-7.4L1.2 9 8.7 8z';
/** A star that brings its own outline, in the colour --ink of the place where it is. */
export const STAR = `<svg viewBox="0 0 24 24" aria-hidden="true" stroke-linejoin="round"><g style="fill:var(--ink);stroke:var(--ink)" stroke-width="4.8"><path d="${FIVE}" transform="translate(0 1.700)"/><path d="${FIVE}"/></g><path d="${FIVE}" fill="currentColor" stroke="currentColor" stroke-width="1.2"/></svg>`;

/** Numbers stand out in a sentence. */
export const figures = (text) => String(text ?? '').split(/([+×]?\d+(?:\/[+]?\d+)?%?)/).map((part, i) => (i % 2 ? el('b', {}, part) : part));

/** The night that falls over the page, in the colours of a type. */
export const night = ({ deep, ink }) => el('div', { class: 'pmm-dim', style: { background: `radial-gradient(ellipse at 50% 42%, ${deep}db, ${ink}f7 78%)` } });

/** The colours of a type for whatever is in this element. */
export const colors = (type) => { const { light, main, dark, deep, ink } = PALETTE[type]; return { '--light': light, '--main': main, '--dark': dark, '--deep': deep, '--ink': ink }; };

const SLAM = (i) => [{ transform: `translateY(-1.1em) scale(2.2) rotate(${i % 2 ? 16 : -16}deg)`, opacity: 0 }, { transform: 'translateY(.06em) scale(1.06, .9)', opacity: 1, offset: 0.55 }, { transform: 'translateY(-.08em) scale(.97, 1.07)', offset: 0.75 }, { transform: 'none' }];
const POP = () => [{ transform: 'translateY(.7em) scale(.3)', opacity: 0 }, { transform: 'translateY(-.16em) scale(1.14)', opacity: 1, offset: 0.6 }, { transform: 'none' }];
/** How wide a word is in the font of names, as a part of its height. */
const ruler = document.createElement('canvas').getContext('2d');
export function wide(text) { ruler.font = '800 100px "Bricolage Grotesque Variable", "Segoe UI", sans-serif'; return ruler.measureText(text).width / 100 + 0.3; }
/** A name as large as the room allows. `play()` when it is on the page: the letters fall (`slam`) or pop up one after the other. */
export function lettered(s, text, { room, high, cls = 'pmm-name', slam = false }) {
  const size = Math.min(high, room / wide(text)), letters = [...text].map((ch) => el('span', {}, ch === ' ' ? ' ' : ch));
  return {
    size, node: el('b', { class: cls, style: { fontSize: `${size.toFixed(1)}px` } }, letters),
    play: (delay = 0) => letters.forEach((n, i) => s.run(n, slam ? SLAM(i) : POP(), { duration: slam ? 380 : 280, delay: delay + i * (slam ? 26 : 20), fill: 'backwards', easing: 'ease-out' })),
  };
}
/** A line on top of the page: whose this is, and who gave the last piece or the last blow. In the colour of that player. `left`: where the words begin on a phone that lies on its side. */
export function banner(s, { side, text }, left = 0) {
  const node = s.add(el('p', { class: `pmm-credit${left ? ' is-low' : ''}`, style: { left: `${left}px` } }, el('span', { 'data-side': side }, text)));
  rise(s, node, 120);
  return node;
}
export const fade = (s, node, ms = 160) => { if (node) s.run(node, [{ opacity: 1 }, { opacity: 0 }], { duration: ms, fill: 'forwards' }); };

/** Something that comes in from below. */
export const rise = (s, node, delay = 0) => s.run(node, [{ transform: 'translateY(14px) scale(.92)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, delay, easing: 'ease-out', fill: 'backwards' });
