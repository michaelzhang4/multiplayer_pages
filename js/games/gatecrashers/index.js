import { isOver, reduce, setup, view } from './logic.js';
import { mount } from './view.js';

export default {
  id: 'gatecrashers',
  styles: new URL('./style.css', import.meta.url).href,
  predict: true, // nothing is hidden, so my own choice shows at once
  options: [],
  guide: () => import('./guide.js'),
  logic: { setup, reduce, view, isOver },
  mount,
};
