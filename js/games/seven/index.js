import { away, isOver, reduce, setup, view } from './logic.js';
import { mount } from './view.js';

export default {
  id: 'seven',
  styles: new URL('./style.css', import.meta.url).href,
  predict: false, // nobody's page may know which card comes next
  options: [
    { key: 'goal', label: 'Play to', type: 'select', default: '200', choices: [
      { value: '100', label: '100', hint: 'about 5 rounds' },
      { value: '200', label: '200', hint: 'about 9 rounds' },
    ] },
  ],
  guide: () => import('./guide.js'),
  logic: { setup, reduce, view, isOver, away },
  bot: () => import('./bot.js'),
  mount,
};
