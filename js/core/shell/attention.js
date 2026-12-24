// Calls a player who may be looking elsewhere: a chime when it becomes their turn, and the tab title while the tab is hidden.
import { APP_NAME } from '../../config.js';
import { play } from './sound.js';

const CHIME_MS = 600; // after the game's own effects for the move that ended the other turn

export function createAttention() {
  let turn = false, note = '', chime = 0;
  const paint = () => {
    const text = document.hidden ? (turn ? 'Your turn' : note) : '';
    document.title = text ? `● ${text}` : APP_NAME;
  };
  const onVisibility = () => { if (!document.hidden) note = ''; paint(); };
  document.addEventListener('visibilitychange', onVisibility);

  return {
    /** Something worth a look. Forgotten once the tab has been seen. */
    note(text) { if (document.hidden) { note = text; paint(); } },
    /** @param {boolean} quiet  the page was just painted: the player can see whose turn it is */
    turn(mine, quiet = false) {
      if (mine === turn) return;
      turn = mine;
      clearTimeout(chime);
      if (mine && (!quiet || document.hidden)) chime = setTimeout(play, document.hidden ? 0 : CHIME_MS, 'turn');
      paint();
    },
    destroy() {
      clearTimeout(chime);
      document.removeEventListener('visibilitychange', onVisibility);
      document.title = APP_NAME;
    },
  };
}
