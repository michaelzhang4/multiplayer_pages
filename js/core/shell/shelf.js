// Game boxes: the list on the home screen and the picker in the room.
import { el } from '../dom.js';

export const cover = (game) => el('span', { class: 'cover', 'aria-hidden': 'true', ...(game.cover ? { html: game.cover } : {}) }, game.cover ? null : game.icon);

const body = (game) => [cover(game), el('span', { class: 'box-name' }, game.name)];

/** Read-only row. */
export const gameRow = (game) => el('li', { class: 'box' }, body(game));

/** Selectable row. */
export const gameButton = (game, onPick) => el('button', {
  type: 'button', class: 'box box--pick', 'data-testid': `game-${game.id}`, onclick: () => onPick(game.id),
}, body(game));
