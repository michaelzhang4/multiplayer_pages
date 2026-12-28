// The swaps left in this turn, as coins in a tray on the lower edge of the board: one coin each, a hole where one has been used up, and an anchor in it if the
// enemy has taken that one.
import { el } from '../../core/dom.js';
import { INK } from './art.js';
import { SWAPS } from './logic.js';
import { PATHS } from './shapes.js';

const DRAWN = 30; // whatever comes on top of that only counts
const GLANCE = 5; // so many can be counted at a glance; from there on the number stands beside them
const ARROWS = 'M13.500 20H32M27.500 14.500L33 20L27.500 25.500M34.500 28.500H16M20.500 23L15 28.500L20.500 34';
export const COIN = `<svg class="mm-coin__on" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20.500" fill="#f0a63a" stroke="${INK}" stroke-width="4"/><circle cx="24" cy="22.800" r="17.600" fill="#ffd469"/><path d="M9.500 19A15.500 15.500 0 0 1 35 11.500" stroke="#fff6d0" stroke-width="3" stroke-linecap="round" fill="none"/><path d="${ARROWS}" transform="translate(0 -.8)" stroke="${INK}" stroke-width="3.800" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>`;
const HOLE = '<svg class="mm-coin__off" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20" fill="#0b0a1c" stroke="#6f63b8" stroke-opacity=".75" stroke-width="2.500"/><path d="M8 19A17 17 0 0 1 40 19" stroke="#000" stroke-opacity=".7" stroke-width="5" fill="none"/></svg>';
const HELD = `<svg class="mm-coin__held" viewBox="0 0 48 48" aria-hidden="true"><path d="${PATHS.anchor}" transform="translate(24 24) scale(16.500)" fill="#c3cce8" stroke="${INK}" stroke-width=".34" stroke-linejoin="round" paint-order="stroke"/></svg>`;

export function createTray() {
  const row = el('span', { class: 'mm-tray__coins' }), number = el('b', { class: 'mm-tray__n' }), node = el('p', { class: 'mm-tray', role: 'img', 'data-testid': 'swaps' }, row, number);
  let left = -1, held = 0;

  /** Shows n coins, and an anchor for each of the `less` that somebody holds. Gives back the places whose coin is new. */
  function set(n, less = 0) {
    if (n === left && less === held) return [];
    const places = Math.min(DRAWN, Math.max(SWAPS, n + less)), fresh = [];
    while (row.children.length > places) row.lastChild.remove();
    while (row.children.length < places) row.append(el('i', { class: 'mm-coin', html: HOLE + COIN + HELD }));
    [...row.children].forEach((c, i) => { const on = i < n; if (on && !c.classList.contains('is-left')) fresh.push(c); c.classList.toggle('is-left', on); c.classList.toggle('is-held', !on && i >= places - less); });
    left = n; held = less;
    node.dataset.n = n;
    node.style.setProperty('--n', places);
    number.textContent = n > GLANCE ? n : '';
    node.setAttribute('aria-label', `${n} ${n === 1 ? 'swap' : 'swaps'} left${less ? `, ${less} held by anchors` : ''}`);
    return fresh;
  }
  return { node, set, /** The coin that goes next. */ get last() { return row.children[left - 1] ?? row.lastChild; } };
}

/** The same coin for the canvas, `r` large. It turns over on its way. */
export const coinPiece = (r, turns = 1) => (c, k) => {
  c.scale(Math.max(0.12, Math.abs(Math.cos(k * turns * Math.PI))) * (r / 24), r / 24);
  c.beginPath(); c.arc(0, 0, 20.5, 0, Math.PI * 2); c.lineWidth = 4; c.strokeStyle = INK; c.stroke(); c.fillStyle = '#f0a63a'; c.fill();
  c.beginPath(); c.arc(0, -1.2, 17.6, 0, Math.PI * 2); c.fillStyle = '#ffd469'; c.fill();
  c.translate(-24, -24.8); c.lineWidth = 3.8; c.lineCap = c.lineJoin = 'round'; c.stroke(new Path2D(ARROWS));
};
