import { specialOf } from './about.js';
import { ARENAS, ARENA_IDS } from './arenas.js';
import { phraseFor } from './effects.js';
import { isOver, reduce, setup, view } from './logic.js';
import { raceLine } from './races.js';
import { mount } from './view.js';

export default {
  id: 'monsters',
  styles: new URL('./style.css', import.meta.url).href,
  predict: true, // nothing is hidden, so my own move shows at once
  options: [
    { key: 'health', label: 'Health', type: 'select', default: 'normal',
      choices: [
        { value: 'short', label: 'Short' },
        { value: 'normal', label: 'Normal' },
        { value: 'long', label: 'Long' },
      ] },
    { key: 'arena', label: 'Arena', type: 'select', default: 'random',
      choices: [{ value: 'random', label: 'Random' }, ...ARENA_IDS.map((id) => ({ value: id, label: ARENAS[id].name, hint: [raceLine(ARENAS[id].race), `Reward: ${phraseFor(ARENAS[id].reward)}`, ...specialOf(id).map(([, x]) => x)].map((x) => `${x}.`).join(' ') }))] },
  ],
  guide: () => import('./guide.js'),
  bot: () => import('./bot.js'),
  logic: { setup, reduce, view, isOver },
  mount,
};
