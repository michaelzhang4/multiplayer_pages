import { isOver, reduce, setup, view } from './logic.js';
import { mount } from './view.js';

export default {
  id: 'monsters',
  styles: new URL('./style.css', import.meta.url).href,
  predict: true, // nothing is hidden, so my own move shows at once
  options: [
    { key: 'health', label: 'Health', type: 'select', default: 'normal',
      choices: [
        { value: 'short', label: 'Short' },
        { value: 'normal', label: 'Normal' },
        { value: 'long', label: 'Long' },
      ] },
  ],
  guide: () => import('./guide.js'),
  logic: { setup, reduce, view, isOver },
  mount,
};
