import { away, isOver, reduce, setup, view } from './logic.js';
import { mount } from './view.js';

export default {
  id: 'caravan',
  styles: new URL('./style.css', import.meta.url).href,
  predict: false, // the two piles are a secret: nobody may know which trader or order comes next
  options: [
    { key: 'game', label: 'Length', type: 'select', default: 'full',
      choices: [
        { value: 'short', label: 'Short' },
        { value: 'full', label: 'Full' },
      ] },
  ],
  guide: () => import('./guide.js'),
  bot: () => import('./bot.js'),
  logic: { setup, reduce, view, isOver, away },
  mount,
};
