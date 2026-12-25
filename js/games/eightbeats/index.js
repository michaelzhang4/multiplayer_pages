import { isOver, reduce, setup, view } from './logic.js';
import { mount } from './view.js';

export default {
  id: 'eightbeats',
  styles: new URL('./style.css', import.meta.url).href,
  predict: true, // nothing is hidden, so my own move shows at once
  options: [],   // a demo: one difficulty
  guide: () => import('./guide.js'),
  logic: { setup, reduce, view, isOver },
  mount,
};
