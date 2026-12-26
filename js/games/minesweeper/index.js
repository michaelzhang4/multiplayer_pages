import { LIMITS, away, endsWithout, isOver, reduce, setup, view } from './logic.js';
import { mount } from './view.js';

const custom = (o) => o.size === 'custom';

export default {
  id: 'minesweeper',
  styles: new URL('./style.css', import.meta.url).href,
  predict: true,
  options: [
    { key: 'size', label: 'Board', type: 'select', default: 'medium', choices: [
      { value: 'small', label: 'Small', hint: '9×9 · 10 mines' },
      { value: 'medium', label: 'Medium', hint: '16×16 · 40 mines' },
      { value: 'large', label: 'Large', hint: '30×16 · 99 mines' },
      { value: 'marathon', label: 'Marathon', hint: '40×22 · 180 mines' },
      { value: 'custom', label: 'Custom' },
    ] },
    { key: 'w', label: 'Width', type: 'range', min: LIMITS.w[0], max: LIMITS.w[1], step: 1, default: 16, showIf: custom },
    { key: 'h', label: 'Height', type: 'range', min: LIMITS.h[0], max: LIMITS.h[1], step: 1, default: 16, showIf: custom },
    { key: 'mines', label: 'Mines', type: 'range', min: LIMITS.mines[0], max: LIMITS.mines[1], step: 1, default: 40, showIf: custom },
    { key: 'noGuess', label: 'No guessing', type: 'toggle', default: false, hint: 'Boards you can finish by logic alone. Very dense custom boards may still need luck.' },
  ],
  guide: () => import('./guide.js'),
  logic: { setup, reduce, view, isOver, away },
  /** The words on the button "Go on without …", if it means something else here. */
  goOn: (state, seats) => (endsWithout(state, seats) ? 'End the game' : null),
  mount,
};
