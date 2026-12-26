// A die as you see it from above: one face and its shadow. It can drop in spinning, and turn to another number.
import { el } from '../../core/dom.js';
import { pipsSVG } from './art.js';

const face = (n) => (n ? `<svg viewBox="0 0 100 100" aria-hidden="true">${pipsSVG(n)}</svg>` : '');
/** A number of the intern is written, not counted. */
export const digit = (n) => (n ? `<b>${n}</b>` : '');

/** Values are 1 to 6, and 0 for a die that shows nothing. @returns {{ node: HTMLElement, value: number, show(value: number, how?: 'turn' | 'roll' | null, delay?: number): void }} */
export function createDie(value = 0, cls = '', draw = face) {
  const top = el('span', { class: 'lp-top' });
  const node = el('span', { class: `lp-die ${cls}` }, el('span', { class: 'lp-cast' }), top);
  let flick = 0;
  const die = {
    node,
    value: 0,
    show(to, how = null, delay = 0) {
      die.value = to;
      node.dataset.value = to;
      clearTimeout(flick);
      top.innerHTML = draw(to);
      if (how === 'turn') top.animate([{ transform: 'scale(.84)' }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.3,1.700,.5,1)' });
      if (how !== 'roll') return;
      const ms = 620 + Math.random() * 260, spin = (240 + Math.random() * 200) * (Math.random() < .5 ? -1 : 1);
      top.animate([
        { transform: `translate(${Math.random() * 60 - 30}%, -130%) rotate(${spin}deg)` }, { transform: `translate(0, 0) rotate(${spin * .3}deg)`, offset: .48, easing: 'ease-out' },
        { transform: `translate(4%, -26%) rotate(${spin * .1}deg)`, offset: .68, easing: 'ease-in' }, { transform: 'none', offset: .86 }, { transform: 'none' },
      ], { duration: ms, delay, easing: 'ease-in', fill: 'backwards' });
      if (!to) return;
      // Until it lies still, other numbers fly past.
      const still = performance.now() + delay + ms * .72;
      let n = to;
      const tumble = () => {
        if (performance.now() >= still) { top.innerHTML = face(to); return; }
        n = 1 + (n + Math.floor(Math.random() * 5)) % 6;
        top.innerHTML = face(n);
        flick = setTimeout(tumble, 70);
      };
      tumble();
    },
  };
  die.show(value);
  return die;
}
