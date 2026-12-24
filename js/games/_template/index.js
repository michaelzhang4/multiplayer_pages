// Smallest complete game. Copy this folder to js/games/<id>/, rename, and add one line to registry.js.
import * as logic from './logic.js';
import { mount } from './view.js';

export default {
  id: '_template',
  styles: new URL('./style.css', import.meta.url).href,
  predict: true, // everything is visible to both players, so clicks can show before the host confirms them
  options: [
    { key: 'marks', label: 'Marks', type: 'select', default: 'classic',
      choices: [{ value: 'classic', label: 'Classic', hint: 'Crosses and circles' }] },
  ],
  guide: () => import('./guide.js'),
  logic,
  mount,
};
