// Fetch a game's code and stylesheet once.
import { GAMES } from '../../games/registry.js';
import { el } from '../dom.js';

const styles = new Map();
const defs = new Map();

function loadStyle(href) {
  if (!href) return Promise.resolve();
  if (!styles.has(href)) {
    styles.set(href, new Promise((resolve) => {
      const link = el('link', { rel: 'stylesheet', href });
      link.addEventListener('load', resolve);
      link.addEventListener('error', () => { console.error('Stylesheet missing:', href); resolve(); });
      document.head.append(link);
    }));
  }
  return styles.get(href);
}

export function loadGame(id) {
  const entry = GAMES.find((g) => g.id === id);
  if (!entry) return Promise.reject(new Error(`Unknown game: ${id}`));
  if (!defs.has(id)) {
    const task = entry.load().then(async (m) => { await loadStyle(m.default.styles); return m.default; });
    task.catch(() => defs.delete(id)); // allow a retry
    defs.set(id, task);
  }
  return defs.get(id);
}
