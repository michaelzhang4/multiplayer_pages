// The extra boards of the harder flights: fuel, the intern and the wind. Each is a plate of its own with what it takes and what it shows.
// (The brakes for ice take the place of the usual ones, see view.js, and the cards have a file of their own.)
import { el } from '../../core/dom.js';
import { FUEL, IDLE_BURN, RING, hasBoard, windOf } from './logic.js';
import { dropSVG } from './art.js';
import { signed } from './words.js';

const REACH = 28; // how far the tape of the wind goes to each side. No flight turns us further

/**
 * @param {(id: string, back?: string, sign?: string) => HTMLElement} makeSlot
 * @returns {{ nodes: HTMLElement[], about: [HTMLElement, string][], token(value: number): DOMRect | undefined, paint(state: object, fresh: boolean): void }}
 */
export function createBoards(first, makeSlot) {
  const nodes = [], about = [], paints = [], tokens = new Map(), ice = hasBoard(first, 'ice');
  const label = (text) => el('h3', { class: 'lp-label' }, text);
  /** The fuel stands on the pilot's side, the others on the co-pilot's, and so does the fuel where the ice brakes need the room. */
  function board(kind, right, show, ...content) {
    const node = el('section', { class: `lp-group lp-board lp-board--${kind} ${right || ice ? 'is-right' : 'is-left'}`, 'aria-label': show.getAttribute('data-name') }, content);
    nodes.push(node); about.push([show, kind]);
  }

  if (first.fuel !== null) {
    const count = el('b', { class: 'lp-fuel__count' }), cells = Array.from({ length: FUEL }, () => el('i')), leak = hasBoard(first, 'leak');
    const gauge = el('div', { class: 'lp-fuel', role: 'img', 'data-testid': 'fuel', 'data-name': 'Fuel' }, label('Fuel'), count, el('span', { class: 'lp-tank' }, cells));
    board('fuel', false, gauge, leak ? el('span', { class: 'lp-drop', html: dropSVG }) : makeSlot('fuel', '', `<b>−${IDLE_BURN}</b>`), gauge);
    let was = null;
    paints.push((state, fresh) => {
      const { fuel } = state, idle = leak || state.placed.fuel || state.over ? 0 : IDLE_BURN; // what this round costs if nobody does anything
      count.textContent = signed(fuel).replace('+', '');
      cells.forEach((cell, i) => { cell.className = i >= fuel ? '' : i >= fuel - idle ? 'is-idle' : 'is-on'; });
      gauge.setAttribute('aria-label', `Fuel ${fuel} of ${FUEL}`);
      if (fresh && was !== null && fuel < was) { gauge.dataset.burnt = `−${was - fuel}`; gauge.classList.remove('is-burning'); void gauge.offsetWidth; gauge.classList.add('is-burning'); }
      was = fuel;
    });
  }

  if (hasBoard(first, 'intern')) {
    for (const value of first.interns) tokens.set(value, el('span', { class: 'lp-token', 'data-value': value }, el('b', {}, String(value))));
    const row = el('span', { class: 'lp-tokens' }, [...tokens.values()]), show = el('div', { class: 'lp-interns', role: 'img', 'data-testid': 'interns', 'data-name': 'Intern' }, label('Intern'), row);
    board('intern', true, show, makeSlot('intern-p'), show, makeSlot('intern-c'));
    paints.push(({ interns }) => {
      for (const [value, node] of tokens) { // the others stay where they are
        node.classList.toggle('is-gone', !interns.includes(value));
        node.classList.toggle('is-pilot', value === interns[0]); node.classList.toggle('is-copilot', value === interns.at(-1));
      }
      show.classList.toggle('is-done', !interns.length);
      show.setAttribute('aria-label', interns.length ? `Still to place: ${interns.join(', ')}. The pilot gets ${interns[0]}, the co-pilot ${interns.at(-1)}` : 'All numbers are placed');
    });
  }

  if (first.wind !== null) {
    const spread = (wind) => (wind > RING / 2 ? wind - RING : wind), around = (at) => ((at % RING) + RING) % RING;
    const cells = Array.from({ length: 2 * REACH + 1 }, (_, i) => el('span', {}, signed(windOf({ wind: around(i - REACH) })))), tape = el('span', { class: 'lp-tape' }, cells), show = el('div', { class: 'lp-wind', role: 'img', 'data-testid': 'wind', 'data-name': 'Wind' }, label('Wind'), el('span', { class: 'lp-tape__window' }, tape, el('i', { class: 'lp-tape__now' })));
    board('wind', true, show, show);
    let at = spread(first.wind); // counted on around the ring, so the tape never runs all the way back
    paints.push((state) => {
      at += spread(around(state.wind - at));
      if (Math.abs(at) > REACH) at = spread(state.wind);
      tape.style.setProperty('--at', at);
      cells.forEach((cell, i) => cell.classList.toggle('is-now', i - REACH === at));
      show.dataset.wind = windOf(state);
      show.setAttribute('aria-label', `Wind ${signed(windOf(state))}`);
    });
  }

  return { nodes, about, token: (value) => tokens.get(value)?.getBoundingClientRect(), paint(state, fresh) { for (const paint of paints) paint(state, fresh); } };
}
