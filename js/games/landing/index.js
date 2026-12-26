import { LEVELS } from './flights.js';
import { DEFAULT_FLIGHT, FLIGHTS, isOver, reduce, setup, view } from './logic.js';
import { landedAt } from './log.js';
import { mount } from './view.js';

const BOARDS = { fuel: 'fuel', leak: 'a fuel leak', intern: 'an intern', wind: 'wind', ice: 'ice on the runway', clock: 'one minute a round' };
/** What a flight asks of the crew, in one line. */
function hint({ spaces, boards, cards }) {
  const planes = spaces.reduce((sum, x) => sum + x.planes, 0);
  return [`${spaces.length - 1} spaces`, `${planes} planes`, spaces.some((x) => x.dice) && 'traffic dice', spaces.some((x) => x.curve) && 'curves', ...boards.map((b) => BOARDS[b]), cards > 0 && `${cards} ability card${cards > 1 ? 's' : ''}`].filter(Boolean).join(', ');
}
/** Its name in the lobby, with a tick once we have landed there. */
const choice = ([value, flight]) => ({ value, get label() { return landedAt(value) ? `${flight.name} ✓` : flight.name; }, hint: hint(flight) });

export default {
  id: 'landing',
  styles: new URL('./style.css', import.meta.url).href,
  predict: false, // hidden dice: each player only ever receives their own view
  options: [
    { key: 'level', label: 'Level', type: 'select', default: FLIGHTS[DEFAULT_FLIGHT].level, choices: Object.entries(LEVELS).map(([value, { name }]) => ({ value, label: name })) },
    ...Object.keys(LEVELS).map((level) => {
      const there = Object.entries(FLIGHTS).filter(([, flight]) => flight.level === level);
      return { key: level, label: 'Fly to', type: 'select', default: there[0][0], choices: there.map(choice), showIf: (values) => values.level === level };
    }),
  ],
  guide: () => import('./guide.js'),
  logic: { setup, reduce, view, isOver },
  mount,
};
