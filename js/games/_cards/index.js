// A small complete game for two to four with something to hide. _template shows the same for two with everything open.
import * as logic from './logic.js';
import { mount } from './view.js';

export default {
  id: '_cards',
  styles: new URL('./style.css', import.meta.url).href,
  predict: false, // the host keeps the hands and sends each player only what view() lets them see
  guide: () => import('./guide.js'),
  bot: () => import('./bot.js'), // plays on the seats that people leave free
  logic,
  /** The words on the button "Go on without …", when it does more than that: nobody else has a card left. Null for the usual ones. */
  goOn: (state, seats) => (state.left.some((n, seat) => n && !state.away[seat] && !seats.includes(seat)) ? null : 'End the game'),
  mount,
};
