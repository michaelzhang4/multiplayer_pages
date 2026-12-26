import { isOver, reduce, setup, view } from './logic.js';
import { mount } from './view.js';

export default {
  id: 'metals',
  styles: new URL('./style.css', import.meta.url).href,
  predict: false, // hidden hands: each player only ever receives their own view
  options: [
    { key: 'match', label: 'Match', type: 'select', default: 'three',
      choices: [
        { value: 'three', label: 'Best of three' },
        { value: 'one', label: 'One round' },
      ] },
  ],
  guide: () => import('./guide.js'),
  bot: () => import('./bot.js'),
  logic: { setup, reduce, view, isOver },
  mount,
};
