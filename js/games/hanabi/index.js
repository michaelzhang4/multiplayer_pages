import { isOver, reduce, setup, view } from './logic.js';
import { mount } from './view.js';

export default {
  id: 'hanabi',
  styles: new URL('./style.css', import.meta.url).href,
  predict: false, // hidden hands: each player only ever receives their own view
  options: [
    { key: 'fuses', label: 'Fuses', type: 'select', default: '3',
      choices: [
        { value: '3', label: '3 (standard)', hint: 'The third misplay ends the show.' },
        { value: 'none', label: 'No limit', hint: 'Misplays cost the card and are counted, nothing more.' },
      ] },
  ],
  rules: [
    'Build five fireworks together, one per colour, each from 1 up to 5.',
    'You see your partner\'s cards but never your own.',
    'On your turn do one thing: give a clue, discard a card, or play a card.',
    'A clue costs a token and names one colour or one number. It marks every matching card in your partner\'s hand.',
    'Discarding returns a clue token. So does completing a 5. You can hold 8 at most.',
    'A card that doesn\'t fit is lost and burns a fuse. The third one ends the show.',
    'Each colour has three 1s, two each of 2, 3 and 4, and a single 5.',
    'There is no final round. When the deck is empty you keep playing until you reach the best score still possible.',
    'Losing every copy of a card lowers that best score. Under each firework, filled numbers are discarded and outlined ones are played.',
  ],
  logic: { setup, reduce, view, isOver },
  mount,
};
