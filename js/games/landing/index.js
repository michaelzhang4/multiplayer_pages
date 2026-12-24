import { AIRPORTS, DEFAULT_AIRPORT, isOver, reduce, setup, view } from './logic.js';
import { mount } from './view.js';

export default {
  id: 'landing',
  styles: new URL('./style.css', import.meta.url).href,
  predict: false, // hidden dice: each player only ever receives their own view
  options: [
    { key: 'airport', label: 'Airport', type: 'select', default: DEFAULT_AIRPORT,
      choices: Object.entries(AIRPORTS).map(([value, { name, traffic }]) => ({
        value, label: name, hint: `${traffic.length - 1} spaces to fly, ${traffic.reduce((a, b) => a + b, 0)} planes in the way`,
      })) },
  ],
  guide: () => import('./guide.js'),
  logic: { setup, reduce, view, isOver },
  mount,
};
