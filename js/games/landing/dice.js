// Dice are real cubes: six faces in CSS 3D, so they can tumble, turn to another number and be picked up.
import { el } from '../../core/dom.js';
import { pipsSVG } from './art.js';

const face = (n) => `<svg viewBox="0 0 100 100" aria-hidden="true">${pipsSVG(n)}</svg>`;

/** How the cube has to turn so that a number faces us: rotateX, rotateY. Opposite sides add up to seven. */
const TURN = { 0: [0, 0], 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [0, 180] };
const turn = ([x, y], dx = 0, dy = 0) => `rotateX(${x + dx}deg) rotateY(${y + dy}deg)`;

/** Values are 1 to 6, and 0 for a die that shows nothing. @returns {{ node: HTMLElement, value: number, show(value: number, how?: 'turn' | 'roll' | null, delay?: number): void }} */
export function createDie(value = 0, cls = '') {
  const cube = el('span', { class: 'lp-cube' }, [1, 2, 3, 4, 5, 6].map((n) => el('i', { class: `f${n}`, html: face(n) })));
  const hop = el('span', { class: 'lp-hop' }, el('span', { class: 'lp-lean' }, cube));
  const node = el('span', { class: `lp-die ${cls}` }, el('span', { class: 'lp-cast' }), hop);
  const die = {
    node,
    value: 0,
    show(to, how = null, delay = 0) {
      const from = die.value;
      die.value = to;
      node.dataset.value = to;
      node.classList.toggle('is-blank', !to);
      cube.style.transform = turn(TURN[to]);
      if (!how) return;
      if (how === 'turn') { cube.animate([{ transform: turn(TURN[from]) }, { transform: turn(TURN[to]) }], { duration: 260, easing: 'cubic-bezier(.3,1.500,.5,1)' }); return; }
      const wild = () => (1 + Math.floor(Math.random() * 2)) * 360 * (Math.random() < .5 ? -1 : 1);
      const ms = 620 + Math.random() * 260;
      cube.animate([{ transform: turn(TURN[to], wild() + 90, wild()) }, { transform: turn(TURN[to]) }], { duration: ms, delay, easing: 'cubic-bezier(.15,.6,.3,1)', fill: 'backwards' });
      hop.animate([
        { transform: `translate(${Math.random() * 60 - 30}%, -130%)` }, { transform: 'translate(0, 0)', offset: .48, easing: 'ease-out' },
        { transform: 'translate(4%, -26%)', offset: .68, easing: 'ease-in' }, { transform: 'translate(0, 0)', offset: .86 }, { transform: 'none' },
      ], { duration: ms, delay, easing: 'ease-in', fill: 'backwards' });
    },
  };
  die.show(value);
  return die;
}
