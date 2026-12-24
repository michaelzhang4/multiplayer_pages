import { isOver, reduce, setup, view } from './logic.js';
import { mount } from './view.js';

export default {
  id: 'wordspies',
  styles: new URL('./style.css', import.meta.url).href,
  predict: false, // two secret keys: each player only ever receives their own
  options: [
    { key: 'turns', label: 'Turns', type: 'select', default: '9',
      choices: [{ value: '9', label: '9 (standard)' }, { value: '10', label: '10' }, { value: '11', label: '11' }] },
  ],
  guide: () => import('./guide.js'),
  logic: { setup, reduce, view, isOver },
  mount,
};
