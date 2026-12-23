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
  copy: '<rect x="8.500" y="8.500" width="11" height="11" rx="2"/><path d="M15.500 8.500v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
  share: '<path d="M12 14.500v-10M8.500 8 12 4.500 15.500 8M6 12v7h12v-7"/>',
  check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  more: '<path d="M6 12h.01M12 12h.01M18 12h.01"/>',
};

export const icon = (name) => el('svg-icon', {
  class: `icon icon--${name}`, 'aria-hidden': 'true',
  html: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${PATHS[name]}</svg>`,
});
