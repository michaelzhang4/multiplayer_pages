// Two lamps over one table: the picture that says who is here. A lamp is lit in its player's colour when that seat is taken.
import { el } from '../dom.js';

const LAMP = (seat) => `<svg viewBox="0 0 400 420" aria-hidden="true">
  <defs><linearGradient id="beam${seat}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="currentColor" stop-opacity=".5"/><stop offset=".45" stop-color="currentColor" stop-opacity=".16"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/>
  </linearGradient></defs>
  <path class="beam" d="M150 118h100l150 302H0z" fill="url(#beam${seat})"/>
  <path class="cord" d="M200-60V62"/>
  <path class="shade" d="M193 60h14v8c26 4 43 22 46 50H147c3-28 20-46 46-50z"/>
  <ellipse class="bulb" cx="200" cy="118" rx="24" ry="5.500"/>
</svg>`;

export function lampScene(title) {
  const lamps = [0, 1].map((seat) => el('div', { class: `lamp lamp--${seat}`, html: LAMP(seat) }));
  const node = el('div', { class: 'scene' }, lamps[0], title, lamps[1]);
  return {
    node,
    /** @param {[boolean, boolean]} on */
    light(on) { lamps.forEach((lamp, i) => lamp.classList.toggle('on', !!on[i])); },
  };
}
