import { LEVEL } from './about.js';
import { LEVELS, isOver, reduce, setup, view } from './logic.js';
import { mount } from './view.js';

export default {
  id: 'packmates',
  styles: new URL('./style.css', import.meta.url).href,
  predict: true, // nothing is hidden, so my own choice shows at once
  options: [
    { key: 'level', label: 'Level', type: 'select', default: '1', choices: Array.from({ length: LEVELS }, (_, i) => ({ value: String(i + 1), label: String(i + 1), hint: LEVEL[i + 1] })) },
  ],
  guide: () => import('./guide.js'),
  logic: { setup, reduce, view, isOver },
  mount,
};
