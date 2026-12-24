// "How to play": 5 to 8 pages (this game needs fewer). ARCHITECTURE.md, "Guide", says what makes a good one.
import { arrow, frame, picture, pointer } from '../../core/guide-art.js';

const SIDE = 74, STEP = 84; // a square, and from one to the next
const at = (cell, left) => [left + (cell % 3) * STEP, 14 + Math.floor(cell / 3) * STEP];

const cross = (x, y) => `<path d="M${x + 20} ${y + 20}l34 34m0-34l-34 34" stroke="var(--p0)" stroke-width="9" stroke-linecap="round"/>`;
const circle = (x, y) => `<circle cx="${x + 37}" cy="${y + 37}" r="19" fill="none" stroke="var(--p1)" stroke-width="9"/>`;

/** A board from nine characters: x, o, or anything else for an empty square. */
const board = (marks, left = 116) => [...marks].map((mark, i) => {
  const [x, y] = at(i, left);
  return `<rect x="${x}" y="${y}" width="${SIDE}" height="${SIDE}" rx="12" fill="#2b3247"/>${mark === 'x' ? cross(x, y) : mark === 'o' ? circle(x, y) : ''}`;
}).join('');

const small = (marks, x) => `<g transform="translate(${x} 53) scale(.65)">${board(marks, 0)}</g>`;

export default [
  { title: 'Claim a square', text: 'You take turns. Click an empty square to put your mark on it.', art: () => picture(`${board('....x.o..')}${pointer(336, 60)}`) },
  { title: 'Three in a row', text: 'Three of your marks in a row win: across, down or diagonal.', art: () => picture(`${board('x.oox...x')}${frame(110, 8, 86, 86)}${frame(194, 92, 86, 86)}${frame(278, 176, 86, 86)}`) },
  { title: 'Play again', text: 'The other player starts the next round.', art: () => picture(`${small('xoxoxoo.x', 34)}${arrow(212, 135, 266, 135)}${small('....o....', 284)}`) },
];
