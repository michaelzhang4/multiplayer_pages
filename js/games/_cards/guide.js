import { arrow, label, picture, pointer } from '../../core/guide-art.js';

const card = (x, y, text) => `<rect x="${x}" y="${y}" width="60" height="84" rx="10" fill="#f4ead6"/>${label(x + 30, y + 52, text, { size: 30, color: '#fff' })}`;

export default [
  { title: 'Play a card', text: 'You take turns. Only you see your hand.', art: () => picture(`${[3, 8, 14, 19].map((c, i) => card(100 + i * 74, 130, c)).join('')}${pointer(300, 180)}`) },
  { title: 'The highest wins', text: 'It takes the round and starts the next one. Most rounds win.', art: () => picture(`${card(90, 60, 8)}${card(210, 60, 19)}${card(330, 60, 11)}${arrow(240, 230, 240, 160)}`) },
];
