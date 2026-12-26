import { away, isOver, reduce, setup, view } from './logic.js';
import { mount } from './view.js';

export default {
  id: 'hanabi',
  styles: new URL('./style.css', import.meta.url).href,
  predict: false, // hidden hands: each player only ever receives their own view
  options: [
    { key: 'fuses', label: 'Fuses', type: 'select', default: '3',
      choices: [
        { value: '3', label: '3 (standard)' },
        { value: 'none', label: 'No limit' },
      ] },
  ],
  guide: () => import('./guide.js'),
  logic: { setup, reduce, view, isOver, away },
  mount,
};
