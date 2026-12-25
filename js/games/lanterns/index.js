import { isOver, reduce, setup, view } from './logic.js';
import { mount } from './view.js';

export default {
  id: 'lanterns',
  styles: new URL('./style.css', import.meta.url).href,
  predict: false, // the deck stays with the host, and so does a trio until it is certain that nobody was earlier
  guide: () => import('./guide.js'),
  logic: { setup, reduce, view, isOver },
  mount,
};
