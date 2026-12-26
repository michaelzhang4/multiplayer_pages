import { DEFAULT_FLIGHT, FLIGHTS, isOver, reduce, setup, view } from './logic.js';
import { mount } from './view.js';

/** What a flight asks of the crew, in one line. */
function hint({ spaces }) {
  const planes = spaces.reduce((sum, x) => sum + x.planes, 0), more = [spaces.some((x) => x.dice) && 'the traffic die sends more', spaces.some((x) => x.curve) && 'the approach has curves'].filter(Boolean);
  return `${spaces.length - 1} spaces to fly, ${planes} planes in the way${more.length ? `, ${more.join(', and ')}` : ''}`;
}

export default {
  id: 'landing',
  styles: new URL('./style.css', import.meta.url).href,
  predict: false, // hidden dice: each player only ever receives their own view
  options: [
    { key: 'flight', label: 'Fly to', type: 'select', default: DEFAULT_FLIGHT, choices: Object.entries(FLIGHTS).map(([value, flight]) => ({ value, label: flight.name, hint: hint(flight) })) },
  ],
  guide: () => import('./guide.js'),
  logic: { setup, reduce, view, isOver },
  mount,
};
