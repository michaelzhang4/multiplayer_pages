import { away, endsWithout, isOver, reduce, setup, view } from './logic.js';
import { mount } from './view.js';

export default {
  id: 'drawguess',
  styles: new URL('./style.css', import.meta.url).href,
  predict: false, // hidden information: whoever guesses never receives the word
  options: [
    { key: 'drawings', label: 'Drawings', type: 'select', default: '10',
      choices: [{ value: '6', label: '6' }, { value: '10', label: '10' }, { value: '16', label: '16' }] },
    { key: 'twists', label: 'Twists', type: 'select', default: 'some',
      choices: [{ value: 'off', label: 'Off' }, { value: 'some', label: 'Some' }, { value: 'always', label: 'Always' }] },
    { key: 'timer', label: 'Timer', type: 'select', default: 'off',
      choices: [{ value: 'off', label: 'Off' }, { value: '90', label: '90 s' }, { value: '60', label: '60 s' }] },
  ],
  guide: () => import('./guide.js'),
  logic: { setup, reduce, view, isOver, away },
  goOn: (state, seats) => (endsWithout(state, seats) ? 'End the game' : null),
  mount,
};
