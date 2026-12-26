// Fetch a game's code and stylesheet once.
import { PROTOCOL } from '../../config.js';
import { GAMES } from '../../games/registry.js';
import { el } from '../dom.js';
import { renewal } from './fresh.js';

const AGAIN_MS = [1000, 4000]; // the server refuses a file now and then: so long after each failure it is asked for again
const defs = new Map(), renew = renewal(PROTOCOL);
const fileOf = (id, name) => new URL(`../../games/${id}/${name}`, import.meta.url).href;

/** How few and how many can play a game. Two, if it says nothing. @returns {[number, number]} */
export const playersOf = (id) => GAMES.find((g) => g.id === id)?.players ?? [2, 2];
export const hasBots = (id) => GAMES.find((g) => g.id === id)?.bots === true;
/** The same for people: where there are bots, one is enough. */
export const peopleFor = (id) => { const [min, max] = playersOf(id); return [hasBots(id) ? 1 : min, max]; };

/** `ask(n)` until it works. `n` counts the times it did not. */
async function patiently(ask) {
  for (let n = 0; ; n++) {
    try { return await ask(n); } catch (err) {
      if (n === AGAIN_MS.length) throw err;
      await new Promise((ok) => { setTimeout(ok, AGAIN_MS[n]); });
    }
  }
}

/** Without it a game cannot be played, so a game never opens before it is there. */
const loadStyle = (href) => patiently((n) => new Promise((resolve, reject) => {
  const link = el('link', { rel: 'stylesheet', href: n ? `${href}?again=${n}` : href }); // another address: a browser may remember that one has failed
  link.addEventListener('load', resolve);
  link.addEventListener('error', () => { link.remove(); reject(new Error(`Stylesheet missing: ${href}`)); });
  document.head.append(link);
}));

export async function loadGame(id) {
  const entry = GAMES.find((g) => g.id === id);
  if (!entry) throw new Error(`Unknown game: ${id}`);
  if (!defs.has(id)) await renew(id, [fileOf(id, 'index.js'), fileOf(id, 'style.css')]);
  if (!defs.has(id)) {
    const task = patiently(entry.load).then(async ({ default: def }) => { if (def.styles) await loadStyle(def.styles); return def.bot ? { ...def, bot: () => patiently(def.bot) } : def; });
    task.catch(() => defs.delete(id)); // allow a retry
    defs.set(id, task);
  }
  return defs.get(id);
}
