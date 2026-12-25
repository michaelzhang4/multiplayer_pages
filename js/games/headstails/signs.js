// The small signs. What a tail does and what a head listens for share one sign, so you can see at a glance what wakes whom.
// Trusted markup, viewBox 0 0 24 24, drawn in currentColor. Also used by the guide, so it runs in Node.
import { HEADS, TAILS } from './halves.js';

const line = (d, w = 2.6) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const full = (d) => `<path d="${d}" fill="currentColor"/>`;
const word = (t, size) => `<text x="12" y="${12 + size * 0.36}" font-size="${size}" font-weight="800" text-anchor="middle" fill="currentColor" style="font-family:var(--font-display,system-ui);letter-spacing:-.04em">${t}</text>`;
const SHIELD = 'M12 1.800 20.500 5v6.200c0 5.200-3.400 9-8.500 11-5.100-2-8.500-5.800-8.500-11V5z', HEART = 'M12 21.500C5 16 1.800 12.400 1.800 8.300A5.300 5.300 0 0 1 12 6a5.300 5.300 0 0 1 10.200 2.300c0 4.100-3.200 7.700-10.200 13.200z';
const crack = (d) => `<path d="${d}" fill="none" stroke="#1b1220" stroke-width="2.600" stroke-linejoin="round" stroke-linecap="round"/>`;

const SIGNS = {
  // what can happen
  start: full('M4.500 17a7.500 7.500 0 0 1 15 0z') + line('M1.500 20.500h21M12 2.500v3.200M3.800 7.200 6 9.200M20.200 7.200 18 9.200', 2.400),
  slow: line('M6 2.500h12M6 21.500h12', 2.800) + full('M7.500 4h9c0 4.200-2.600 5.600-3.400 8 .8 2.400 3.400 3.800 3.400 8h-9c0-4.200 2.600-5.600 3.400-8-.8-2.400-3.400-3.800-3.400-8z'),
  end: full('M14.500 2A10 10 0 1 0 22 15.500 8.600 8.600 0 0 1 14.500 2z'),
  shield: full(SHIELD),
  break: full(SHIELD) + crack('M13.500 1.500 9.500 8l5 4-4 10'),
  heal: full(HEART),
  saved: full(HEART) + crack('M13 5.500 9.500 10l5 3.500-3 8'),
  hit: line('M5 3c1.800 6 1.400 12-1.200 18M12.300 2c1.800 6.700 1.400 13.300-1.200 20M19.600 3c1.800 6 1.400 12-1.200 18', 3.200),
  third: word('3×', 16),
  big: word('10+', 13),
  hurt: full('M12 .8l2.700 6 6-3.200-2.300 6.300 5 2.100-5 2.200 2.300 6.200-6-3.100L12 23.200l-2.700-5.900-6 3.100 2.300-6.200-5-2.200 5-2.100L3.300 3.600l6 3.200z'),
  stop: line('M9.500 7H7a5 5 0 0 0 0 10h2.500M14.500 7H17a5 5 0 0 1 0 10h-2.500M12 2.500v3.500M12 18v3.500', 2.800),
  attack: line('M4 20 19.500 4.500M14 4.500h5.500V10M5 13l6 6', 3),
  // what a tail adds
  echo: line('M4 11a8 8 0 0 1 13.500-4.500L20 9M20 3.500V9h-5.500M20 13a8 8 0 0 1-13.500 4.500L4 15M4 20.500V15h5.500'),
  pull: full('M12 2a6.500 6.500 0 0 1 6.500 6.500V14l2.200 3.300H3.300L5.500 14V8.500A6.500 6.500 0 0 1 12 2zM9.300 19h5.400a2.700 2.700 0 0 1-5.400 0z'),
  rouse: line('M5 12l7-7 7 7M5 20l7-7 7 7', 3.200),
  hush: full('M3 9h4l5-5v16l-5-5H3z') + line('M16 9l5.500 6M21.500 9 16 15'),
  pierce: line('M2 12h18M14.500 6 20.500 12l-6 6', 3) + line('M8 4.500v3.500M8 16v3.500', 2.400),
  grow: full('M3 15h4v6H3zM10 9h4v12h-4zM17 3h4v18h-4z'),
  mute: full('M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z') + crack('M7 12h10'),
  rage: line('M5 12l7-7 7 7M5 20l7-7 7 7', 3.200),
  steal: line('M4 8h13M13 3.500 17.500 8 13 12.500M20 16H7M11 11.500 6.500 16l4.500 4.500'),
  // the frame
  heart: full(HEART),
  coin: '<circle cx="12" cy="12" r="9.500" fill="currentColor"/><circle cx="12" cy="12" r="5.600" fill="none" stroke="#1b1220" stroke-width="2" opacity=".55"/>',
  check: line('M4 12.500 9.500 18 20 6.500', 3.600),
  crown: full('M2.500 6.500 7.500 11 12 3.500 16.500 11l5-4.500L19.500 19h-15z'),
  star: full('M12 1.800l3.100 6.500 7.100.9-5.200 4.900 1.300 7.100L12 17.700l-6.300 3.500L7 14.100 1.800 9.200l7.100-.9z'),
  hidden: line('M3 12c2.500-4.200 5.500-6 9-6s6.500 1.800 9 6c-2.500 4.200-5.500 6-9 6s-6.500-1.800-9-6zM4 20 20 4', 2.400),
  skip: full('M4 4l10 8-10 8zM16 4h4v16h-4z'),
  fast: full('M2 4.500 11 12l-9 7.500zM12 4.500 21 12l-9 7.500z'),
  back: line('M9 14 4 9l5-5M4 9h9.500a6 6 0 0 1 0 12H10', 2.800),
  next: line('M4 12h15M13 6l6 6-6 6', 3),
};

export const sign = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${SIGNS[Object.hasOwn(SIGNS, name) ? name : 'mute']}</svg>`;

/** Which family of colours a sign belongs to; the shape says the same. */
const TONE = { hit: 'hit', third: 'hit', big: 'hit', pierce: 'hit', shield: 'shield', break: 'shield', heal: 'heal', saved: 'heal', start: 'time', slow: 'time', end: 'time', hurt: 'hurt', attack: 'hurt', stop: 'stop' };
export const toneOf = (name) => TONE[name] ?? 'plain';

export const headSign = (id) => HEADS[id].on;
/** The first sign is what a tail does, the second one what it adds. */
export function tailSigns(id) {
  const t = TAILS[id], extra = t.pierce ? 'pierce' : t.times ? 'third' : t.grow || t.each ? 'grow' : t.rouse ? 'rouse' : t.pull ? 'pull' : t.hush ? 'hush' : t.slam ? 'hit' : null;
  return t.times ? [t.does] : [t.does, extra].filter(Boolean);
}
