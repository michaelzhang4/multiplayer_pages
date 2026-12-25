import { isOver, reduce, setup, view } from './logic.js';
import { mount } from './view.js';

export default {
  id: 'headstails',
  styles: new URL('./style.css', import.meta.url).href,
  predict: false, // each of the two may read only one half of the opponent, so a page gets its own view of the state
  options: [],
  guide: () => import('./guide.js'),
  logic: { setup, reduce, view, isOver },
  mount,
};
