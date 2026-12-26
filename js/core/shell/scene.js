// The lamps over the table: the picture that says who is here. There is a lamp for everybody, and it is lit in their colour while they are there.
import { el } from '../dom.js';

const LAMP = (i) => `<svg viewBox="0 0 400 420" aria-hidden="true">
  <defs><linearGradient id="beam${i}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="currentColor" stop-opacity=".5"/><stop offset=".45" stop-color="currentColor" stop-opacity=".16"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/>
  </linearGradient></defs>
  <path class="beam" d="M150 118h100l150 302H0z" fill="url(#beam${i})"/>
  <path class="cord" d="M200-160V62"/>
  <path class="shade" d="M193 60h14v8c26 4 43 22 46 50H147c3-28 20-46 46-50z"/>
  <ellipse class="bulb" cx="200" cy="118" rx="24" ry="5.500"/>
</svg>`;

export function lampScene(title) {
  const lamps = [0, 1, 2, 3].map((i) => el('div', { class: 'lamp', html: LAMP(i), hidden: i > 1 })), [me, second, third, fourth] = lamps;
  const node = el('div', { class: 'scene' }, el('div', { class: 'lamps' }, third, me), title, el('div', { class: 'lamps' }, second, fourth));
  return {
    node,
    /** @param {(string|null)[]} colors  of everybody who is here, me first. Two lamps are always there, more of them only for more people */
    light(colors) {
      node.toggleAttribute('data-many', colors.length > 2);
      lamps.forEach((lamp, i) => {
        lamp.hidden = i > 1 && !colors[i];
        lamp.classList.toggle('on', !!colors[i]);
        if (colors[i]) lamp.style.setProperty('--c', colors[i]);
      });
    },
  };
}
