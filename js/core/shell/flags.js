// Lazy wrapper around core/flags.js, so the shell also works before that module has loaded.
import { el } from '../dom.js';

let mod = { FLAG_STYLES: [], flagSVG: () => '' };
export const flagsReady = import('../flags.js').then((m) => { mod = m; }, (err) => console.warn('No flag artwork', err));

export const flagStyles = () => mod.FLAG_STYLES;
export function flagIcon(id, color, className = 'flag') {
  let svg = '';
  try { svg = mod.flagSVG(id, color); } catch { /* unknown flag: draw nothing */ }
  return el('span', { class: className, html: svg, 'aria-hidden': 'true' });
}
