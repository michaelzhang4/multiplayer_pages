// "How to play": six pictures made of the game's own animals and signs. Runs in Node, too.
import { arrow, label, picture, pointer } from '../../core/guide-art.js';
import { animalSVG } from '../_animals/animals.js';
import { sign } from './signs.js';

const BACK = '#2c1a33', PAPER = '#fdf3e3', INK = '#1b1220', GOLD = '#ffc65c', TONES = { hit: '#ff9d5f', shield: '#8dbdff', heal: '#7fdc92', start: '#ffe08a', hurt: '#ff8591', attack: '#ff8591', hidden: '#d6c3c0', pull: PAPER, coin: '#e6b04f' };
const OURS = [0, 1], THEIRS = [null, null], FLOOR = 205;

/** An animal, or one half of it, w units wide. It stands on `floor`. */
const beast = (x, w, head, tail, owners = OURS, floor = FLOOR) => animalSVG(head, tail, { owners }).replace('<svg ', `<svg x="${x}" y="${(floor - (w * 271) / 520).toFixed(1)}" width="${w}" height="${((w * 300) / 520).toFixed(1)}" overflow="visible" `);
const put = (name, x, y, s, color = TONES[name] ?? PAPER) => sign(name).replace('<svg ', `<svg x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" color="${color}" `);
/** A sign with a word or a number beside it, on a card. */
function card(x, y, w, name, text, { lit = false } = {}) {
  return `<rect x="${x}" y="${y}" width="${w}" height="34" rx="9" fill="${lit ? PAPER : '#1b1220'}" stroke="${lit ? GOLD : '#644a62'}" stroke-width="2"/>${put(name, x + 20, y + 17, 22, lit ? '#8a3a16' : undefined)}
    <text x="${x + 37}" y="${y + 23.500}" font-size="18" font-weight="700" fill="${lit ? INK : PAPER}" style="font-family:var(--font-display, system-ui)">${text}</text>`;
}
const place = (x, y, text, hot = false) => `<g><rect x="${x - 38}" y="${y - 14}" width="76" height="28" rx="14" fill="${hot ? GOLD : PAPER}"/><text x="${x}" y="${y + 6.500}" text-anchor="middle" font-size="19" font-weight="800" fill="${INK}" style="font-family:var(--font-display, system-ui)">${text}</text></g>`;
const boards = '<path d="M0 206H480V270H0Z" fill="#5b3929"/><path d="M0 206H480" stroke="#d99a43" stroke-width="3"/>';
const drape = (x, y, w, h) => `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="#8e2c40"/>${[0.14, 0.42, 0.7].map((t) => `<rect x="${x + w * t}" y="${y}" width="${w * 0.12}" height="${h}" fill="#b14255"/>`).join('')}<rect x="${x}" y="${y}" width="${w}" height="6" rx="3" fill="#e6b04f"/>${label(x + w / 2, y + h / 2 + 11, '?', { size: 32 })}</g>`;
const heart = (x, full) => put('heart', x, 34, 30, full ? '#ff6d7a' : '#5d3a4a');

export default [
  {
    title: 'Two halves, two players',
    text: 'One of you owns the heads, the other one the tails. Four animals of both halves fight together against one opponent.',
    art: () => picture(`${boards}${beast(6, 196, 'wolf', null)}${beast(30, 196, null, 'crocodile')}${label(62, 246, 'heads')}${label(172, 246, 'tails')}${arrow(230, 150, 274, 150)}${beast(270, 206, 'wolf', 'crocodile')}`, BACK),
  },
  {
    title: 'When and what',
    text: 'The head says when an animal acts, the tail says what it does. Click two of your own halves and they change places.',
    art: () => picture(`${boards}${beast(100, 280, 'tortoise', 'crocodile')}${label(166, 48, 'when')}${label(316, 48, 'what')}${card(62, 219, 190, 'shield', 'We gain shield')}${card(268, 219, 122, 'hit', 'Hit for 5')}${pointer(170, 122)}`, BACK),
  },
  {
    title: 'One wakes the next',
    text: 'What one animal does can wake another one. The second in a chain is 2 stronger, the third 4, the fourth 6.',
    art: () => picture(`${boards}${beast(6, 146, 'rooster', 'pangolin')}${beast(166, 146, 'tortoise', 'crocodile')}${beast(328, 146, 'wolf', 'gecko')}
      ${arrow(112, 118, 196, 126, { bend: 0.5, color: TONES.shield })}${arrow(274, 118, 358, 122, { bend: 0.5, color: TONES.hit })}
      ${place(76, 84, '1st')}${place(236, 84, '2nd +2')}${place(398, 84, '3rd +4', true)}${card(24, 220, 112, 'shield', '4', { lit: true })}${card(184, 220, 112, 'hit', '5 + 2', { lit: true })}${card(344, 220, 112, 'heal', '3 + 4', { lit: true })}`, BACK),
  },
  {
    title: 'When a chain stops',
    text: 'Every animal acts once in a chain. It stops when nobody else wakes up, and the next round or the next hit can start a new one.',
    art: () => picture(`${boards}<g opacity=".34">${beast(6, 146, 'owl', 'hen')}</g>${beast(166, 146, 'hedgehog', 'scorpion')}${beast(328, 146, 'wolf', 'gecko')}
      ${put('attack', 176, 44, 40)}${arrow(180, 66, 194, 122, { color: TONES.hurt })}${arrow(278, 118, 358, 122, { bend: 0.5, color: TONES.hit })}${place(250, 84, '1st')}${place(398, 84, '2nd +2')}
      ${label(238, 246, 'It attacks')}${put('heal', 384, 239, 32)}${put('stop', 430, 239, 38, '#cba6ff')}`, BACK),
  },
  {
    title: 'Each reads one half',
    text: 'You see only one half of what the opponent can do, your partner sees the other one. Once it has happened, both of you know.',
    art: () => picture(`<path d="M240 0V270" stroke="#644a62" stroke-width="3" stroke-dasharray="7 7"/>${beast(20, 200, 'wolf', null, THEIRS, 154)}${drape(122, 46, 82, 110)}${beast(262, 200, null, 'porcupine', THEIRS, 154)}${drape(278, 46, 82, 110)}
      ${card(34, 176, 172, 'hit', 'When we hit')}${card(268, 176, 184, 'attack', 'It hits for 9')}${label(120, 244, 'you see', { size: 20 })}${label(360, 244, 'your partner sees', { size: 20 })}`, BACK),
  },
  {
    title: 'Half-time and hearts',
    text: 'After three rounds the opponent grows a second head and tail, and each of you may make one exchange. After six rounds a fight is lost and costs a heart.',
    art: () => picture(`${boards}${heart(364, true)}${heart(402, true)}${heart(440, false)}<g opacity=".8">${beast(204, 176, 'owl', 'porcupine', THEIRS, 146)}</g>${beast(176, 220, 'cat', 'elephant', THEIRS)}
      ${[0, 1, 2, 3, 4, 5].map((i) => `<circle cx="${34 + i * 24 + (i > 2 ? 14 : 0)}" cy="34" r="8.500" fill="${i < 3 ? '#ffe08a' : 'none'}" stroke="#ffe08a" stroke-width="3"/>`).join('')}${put('back', 92, 134, 56, GOLD)}${label(92, 246, 'one exchange', { size: 20 })}`, BACK),
  },
];
