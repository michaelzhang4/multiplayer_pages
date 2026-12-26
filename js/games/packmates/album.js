// The album: which pets you two have had, which wild ones you have met, which trophies you have won, and how far you came on each level. It is kept in this
// browser alone. What is stored may be old, broken or made up, so it is read like something from a stranger, and without any storage it lasts until the page is
// closed. The book itself is in moments/book.js and only comes when somebody opens it.
import { el } from '../../core/dom.js';
import { TROPHIES } from './art/things.js';
import { IDS, PETS, WILD, WILD_IDS, formOf, isPet, isWild } from './roster.js';
import { runOf } from './moments/awards.js';

const KEY = 'mp.packmates.album', LEVELS = 5, DAYS = 9;
export const ALL = IDS.length * 3 + WILD_IDS.length + TROPHIES.length;
const int = (v, a, b) => (Number.isInteger(v) && v >= a && v <= b ? v : null), object = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
/** An entry is one word: `cinderpaw.2` for a form, `beamouth`, `lighthouse`. */
const ENTRIES = new Set([...IDS.flatMap((id) => [1, 2, 3].map((form) => `${id}.${form}`)), ...WILD_IDS, ...TROPHIES]);

/** @returns {{ have: Set<string>, levels: Record<number, { won: number, best: number }>, run: string, fresh: Set<string>, told: string }}   told: the last run that has been counted */
export function readAlbum(text) {
  let v = {};
  try { v = object(JSON.parse(text ?? '{}')); } catch { /* not ours: an empty album */ }
  const words = (list) => new Set((Array.isArray(list) ? list.slice(0, 400) : []).filter((w) => ENTRIES.has(w))), levels = {};
  for (let n = 1; n <= LEVELS; n++) { const l = object(object(v.levels)[n]), won = int(l.won, 0, 1e6) ?? 0, best = int(l.best, 0, DAYS) ?? 0; if (won || best) levels[n] = { won, best }; }
  const have = words(v.have), run = typeof v.run === 'string' ? v.run.slice(0, 24) : '';
  return { have, levels, run, fresh: new Set([...words(v.fresh)].filter((w) => have.has(w))), told: typeof v.told === 'string' ? v.told.slice(0, 24) : '' };
}
let open = false; // the book lies over everything, also over the next run
let memory = null; // for a browser that keeps nothing: as long as the page lives, over many runs
const read = () => { let text = memory; try { text = localStorage.getItem(KEY) ?? memory; } catch { /* no storage here */ } return readAlbum(text); };
const written = ({ have, levels, run, fresh, told }) => JSON.stringify({ v: 1, have: [...have], levels, run, fresh: [...fresh], told });

/** What a state shows that belongs into the album. */
export function seenIn(state) {
  const out = new Set();
  for (const t of state.teams ?? []) for (const p of t.line ?? []) if (isPet(p.id)) out.add(`${p.id}.${formOf(p.steps)}`);
  for (const f of (state.battle?.foes?.boards ?? []).flat()) if (isWild(f?.id)) {
    out.add(f.id);
    if (state.battle.won === true && WILD[f.id].trophy) out.add(WILD[f.id].trophy);
  }
  return out;
}

/**
 * Whom these two have not met yet. First the starters, because one of them is where the next run begins, then the bosses, all other pets, and at last the
 * last forms.
 * @returns {{ what: 'starter' | 'boss' | 'pet' | 'last' | '', ids: string[], form: number }}
 */
export function unmet() {
  const { have } = read(), met = (id) => [1, 2, 3].some((form) => have.has(`${id}.${form}`));
  const [what, ids] = [
    ['starter', IDS.filter((id) => PETS[id].tier === 0 && !met(id))], ['boss', WILD_IDS.filter((id) => WILD[id].kind === 'boss' && !have.has(id))],
    ['pet', IDS.filter((id) => !met(id))], ['last', IDS.filter((id) => !have.has(`${id}.3`))],
  ].find(([, list]) => list.length) ?? ['', []];
  return { what, ids, form: what === 'last' ? 3 : 1 };
}

/** @param {{ draw, load, sound }} o   the same as for `createMoments` */
export function createAlbum({ draw, load, sound = () => {} }) {
  let last = null, dead = false;
  const buttons = new Set();
  const write = (a) => { memory = written(a); try { localStorage.setItem(KEY, memory); } catch { /* full, or not allowed: the memory has it */ } for (const b of buttons) paint(b); };
  const paint = (b) => { const a = read(); b.lastChild.textContent = `${a.have.size} / ${ALL}`; };

  const album = {
    /** Looks at a new state. Most of the time there is nothing new, and then this costs nothing. */
    note(state) {
      if (dead || !state || state.phase === 'starter') return;
      const sign = `${state.day}|${state.phase}|${state.battle?.won}|${state.teams.map((t) => t.line.map((p) => p.id + formOf(p.steps))).join()}`;
      if (sign === last) return;
      last = sign;
      const a = read(), run = runOf(state), added = [...seenIn(state)].filter((w) => !a.have.has(w)), ended = state.phase === 'over' && a.told !== run;
      if (!added.length && !ended) return;
      if (added.length && a.run !== run) { a.run = run; a.fresh.clear(); }
      for (const w of added) { a.have.add(w); a.fresh.add(w); }
      if (ended) { const l = a.levels[state.level] ?? { won: 0, best: 0 }; a.levels[state.level] = { won: l.won + (state.won === true ? 1 : 0), best: Math.max(l.best, Math.min(DAYS, state.day + 1)) }; a.told = run; }
      write(a);
    },
    /** How many entries this run has brought. */
    freshIn(state) { const a = read(); return a.run === runOf(state) ? a.fresh.size : 0; },
    /** The furthest this browser has come on a level before: a fight from 1 to 9, 0 when it has never been tried. */
    best: (level) => read().levels[level]?.best ?? 0,
    /** The book, over everything. Nothing happens when it is open already, or cannot be loaded. The promise: it is closed again. Only the reader closes it, even if a new run has begun in the meantime. */
    async open() {
      if (open || dead) return;
      open = true;
      try {
        const { openBook } = await import('./moments/book.js');
        if (dead) return;
        const shown = read();
        await openBook({ album: shown, draw, load, sound }).closed;
        const a = read(); for (const w of shown.fresh) a.fresh.delete(w); write(a); // whoever has looked at it has seen what is new
      } catch (e) { console.error('album', e); } finally { open = false; }
    },
    /** A button that opens it and says how full it is. Put it wherever you like. */
    button() {
      const b = el('button', { type: 'button', class: 'pmm-album-button', 'data-testid': 'pm-album', 'aria-label': 'Album', onclick: () => album.open() },
        el('i', { html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6C9 3.800 5.500 3.600 3 4.300V19C5.500 18.300 9 18.500 12 20.600C15 18.500 18.500 18.300 21 19V4.300C18.500 3.600 15 3.800 12 6ZM12 6V20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/></svg>' }), el('span', {}, 'Album'), el('b'));
      buttons.add(b); paint(b);
      return b;
    },
    stop() { dead = true; buttons.clear(); },
  };
  return album;
}
