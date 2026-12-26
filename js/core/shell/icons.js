// Line icons, 24x24, drawn in the current text colour. Static, trusted markup.
import { el } from '../dom.js';

const PATHS = {
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.500 9.300a2.600 2.600 0 1 1 3.700 2.500c-.8.400-1.200 1-1.200 1.900M12 17h.01"/>',
  sound: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11"/>',
  muted: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"/>',
  restart: '<path d="M19.500 12a7.500 7.500 0 1 1-2.300-5.400M19.500 3.500v4h-4"/>',
  games: '<rect x="4" y="4" width="7" height="7" rx="1.500"/><rect x="13" y="4" width="7" height="7" rx="1.500"/><rect x="4" y="13" width="7" height="7" rx="1.500"/><circle cx="16.500" cy="16.500" r="3.500"/>',
  leave: '<path d="M13 4.500H6.500v15H13M10.500 12H20M16.500 8.500 20 12l-3.500 3.500"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8.500 14c.9 1.500 2.100 2.200 3.500 2.200s2.600-.7 3.500-2.200M9 9.700h.01M15 9.700h.01"/>',
  chat: '<path d="M4.500 6.500a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H11l-4.500 3.500v-3.500a2 2 0 0 1-2-2z"/><path d="M8.500 9h7M8.500 12.200h4.500"/>',
  send: '<path d="M20 4 10.500 13.500M20 4l-6 16-3.500-6.500L4 10z"/>',
  plus: '<path d="M12 5.500v13M5.500 12h13"/>',
  paste: '<path d="M9 5H7a1.500 1.500 0 0 0-1.500 1.500V19A1.500 1.500 0 0 0 7 20.500h10a1.500 1.500 0 0 0 1.500-1.500V6.500A1.500 1.500 0 0 0 17 5h-2"/><rect x="9" y="3.500" width="6" height="3.500" rx="1"/>',
  play: '<path d="M8 5.500v13l10.500-6.500z" fill="currentColor"/>',
  copy: '<rect x="8.500" y="8.500" width="11" height="11" rx="2"/><path d="M15.500 8.500v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
  share: '<path d="M12 14.500v-10M8.500 8 12 4.500 15.500 8M6 12v7h12v-7"/>',
  close: '<path d="M6.500 6.500l11 11M17.500 6.500l-11 11"/>',
  check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  down: '<path d="m7 10 5 5 5-5"/>',
  more: '<path d="M6 12h.01M12 12h.01M18 12h.01"/>',
  heart: '<path d="M12 20.500S4 15.700 4 9.600A4.600 4.600 0 0 1 12 6.800a4.600 4.600 0 0 1 8 2.800c0 6.100-8 10.900-8 10.900z" fill="currentColor"/>',
  ghost: '<path d="M12 3c-4.300 0-7.200 3.200-7.200 7.600v9.800l2.700-1.900 2.200 1.900 2.300-1.900 2.300 1.900 2.200-1.900 2.700 1.900v-9.800C19.200 6.200 16.300 3 12 3z" fill="currentColor"/><path d="M9.300 10.600h.01M14.700 10.600h.01" stroke="#12151d" stroke-width="3"/>',
  turn: '<path d="M12 3v3M5.200 14.500a6.800 6.800 0 0 1 13.600 0z" fill="currentColor"/><path d="M9.500 18.200c.7 1 1.500 1.500 2.500 1.500s1.800-.5 2.500-1.500"/>',
};

export const icon = (name) => el('svg-icon', {
  class: `icon icon--${name}`, 'aria-hidden': 'true',
  html: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${PATHS[name]}</svg>`,
});
