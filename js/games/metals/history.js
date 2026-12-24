// Past trades: the moves of this round, newest first. The panel stays open until it is closed. It only holds what both
// players saw happen, so what a bonus was worth to my partner arrives when the round is over.
import { el, render } from '../../core/dom.js';
import { bubbleSVG } from './art.js';
import { JELLY } from './logic.js';
import { minis, sum, words } from './words.js';

const icon = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const CLOCK = icon('M4.500 12a7.500 7.500 0 1 0 2.300-5.400M4.500 3.500v4h4M12 8v4.300l3 1.800'), CROSS = icon('M7 7l10 10M17 7L7 17');
let kept = false; // open in the last match of this visit, so it opens again in the next one

const VERB = { take: 'took', gather: 'took', swap: 'swapped', sell: 'sold' };

/** `nameOf(seat)` may be text a stranger chose: it only ever becomes a text node. */
export function createHistory({ me, nameOf, onToggle }) {
  let log = [];
  const list = el('ol', { class: 'mm-log', tabindex: '0', 'data-testid': 'history-list' });
  const close = el('button', { class: 'mm-close', type: 'button', 'aria-label': 'Close', 'data-testid': 'history-close', html: CROSS, onclick: () => toggle(false) });
  const panel = el('section', { class: 'mm-past', id: 'mm-past', 'aria-label': 'Past trades', 'data-testid': 'history', hidden: !kept }, el('header', {}, el('h2', {}, 'Past trades'), close), list);
  const button = el('button', { class: 'mm-clock', type: 'button', title: 'Past trades', 'aria-label': 'Past trades', 'aria-expanded': String(kept), 'aria-controls': 'mm-past', 'data-testid': 'history-button', html: CLOCK, onclick: () => toggle(panel.hidden) });

  function row(move, fresh) {
    const cards = move.type === 'swap' ? move.gave : Array(move.type === 'take' ? 1 : move.count).fill(move.type === 'gather' ? JELLY : move.metal);
    return el('li', { class: `mm-entry ${move.seat === me ? 'is-me' : 'is-partner'}${fresh ? ' is-fresh' : ''}` },
      el('span', { class: 'mm-spoken' }, `${nameOf(move.seat)} ${words(move)}`),
      el('span', { class: 'mm-deed', 'aria-hidden': 'true' }, el('b', { class: 'mm-whose' }, nameOf(move.seat)), el('span', {}, el('span', {}, VERB[move.type]), minis(cards)), move.type === 'swap' && el('span', {}, el('span', {}, 'for'), minis(move.took))),
      move.type === 'sell' && el('b', { class: 'mm-gain', 'aria-hidden': 'true' }, `+${sum(move.coins)}`),
      move.type === 'sell' && move.bonus && el('span', { class: 'mm-bonus', 'aria-hidden': 'true', html: bubbleSVG(move.bonus.size, move.bonus.value) }));
  }

  /** `fresh`: the last move of the list just happened, so it slides in above the others. */
  function paint(moves, fresh = false) {
    log = moves;
    if (panel.hidden) return;
    if (!log.length) return render(list, el('li', { class: 'mm-none' }, 'No trades yet'));
    return render(list, log.map((move, i) => row(move, fresh && i === log.length - 1)).reverse());
  }

  function toggle(open) {
    const inside = panel.contains(document.activeElement);
    kept = open;
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    onToggle(open);
    paint(log);
    if (open) list.scrollTop = 0;
    else if (inside) button.focus({ preventScroll: true });
  }

  return { panel, button, paint, rename: () => paint(log), isOpen: () => !panel.hidden, close: () => toggle(false) };
}
