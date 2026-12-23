import { LIMITS, isOver, reduce, setup, view } from './logic.js';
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
      { value: 'custom', label: 'Custom', hint: 'Set your own' },
    ] },
    { key: 'w', label: 'Width', type: 'range', min: LIMITS.w[0], max: LIMITS.w[1], step: 1, default: 16, showIf: custom },
    { key: 'h', label: 'Height', type: 'range', min: LIMITS.h[0], max: LIMITS.h[1], step: 1, default: 16, showIf: custom },
    { key: 'mines', label: 'Mines', type: 'range', min: LIMITS.mines[0], max: LIMITS.mines[1], step: 1, default: 40, showIf: custom },
    { key: 'noGuess', label: 'No guessing', type: 'toggle', default: false, hint: 'Boards you can finish by logic alone. Very dense custom boards may still need luck.' },
  ],
  rules: [
    'You share one board and both play at the same time. Open every tile that has no mine.',
    'A number tells you how many mines touch that tile.',
    'Click to open, right-click to flag. On a phone, tap to open and hold to flag.',
    'Click an open number that has all its flags to open the tiles around it.',
    'The first tile you open is always safe.',
    'You each have one life. Hit a mine and you become a ghost: you can still watch, point and draw.',
    'You win if either of you clears the board. You lose when both of you are out.',
    'Press D to draw on the board, F to flag, arrow keys and Space to play from the keyboard.',
  ],
  logic: { setup, reduce, view, isOver },
  mount,
};
