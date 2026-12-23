// Quick emoji that float up on both screens.
import { el } from '../dom.js';

export const REACTIONS = ['👍', '🎉', '😂', '😱', '🤔', '❤️'];
const NAMES = ['Thumbs up', 'Party', 'Laugh', 'Shock', 'Thinking', 'Heart'];

export function reactionBar(session, onPick) {
  let last = 0;
  return el('div', { class: 'reactions panel', role: 'group', 'aria-label': 'Reactions', hidden: true }, REACTIONS.map((e, i) => el('button', {
    type: 'button', class: 'icon-btn', 'aria-label': NAMES[i], 'data-testid': `react-${i}`,
    onclick: () => { const t = performance.now(); if (t - last < 250) return; last = t; session.react(i); onPick?.(); },
  }, e)));
}

export function floatReaction(host, player, index) {
  const emoji = REACTIONS[index];
  if (!emoji || !player || host.querySelectorAll('.float').length > 12) return;
  const node = el('div', { class: 'float', 'data-testid': 'reaction', style: { '--c': player.color, '--x': `${8 + Math.random() * 16}%`, '--drift': `${Math.random() * 40 - 20}px` }, dataset: { seat: player.seat } },
    el('span', { class: 'float-emoji' }, emoji), el('span', { class: 'float-name' }, player.name));
  host.append(node);
  setTimeout(() => node.remove(), 2400);
}
