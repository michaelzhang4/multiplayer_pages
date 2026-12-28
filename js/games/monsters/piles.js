// What somebody has in stock, as heaps of gems with their numbers: one heap for every colour a monster uses, and one for the berries of a
// player. Everything is measured in gems (em), and heaps side by side share the room they have, also up to the name: where it gets tight all gems shrink.
// What nobody can keep lies on top and looks as if it were fading already. Whoever takes every colour has one gem for each instead, with its number.
import { el } from '../../core/dom.js';
import { gemSVG } from './art.js';
import { BERRY, GEM_NAMES } from './board.js';

const DRAWN = 60;              // of one colour, more than anybody ever has; whatever comes on top of that only counts
const ASIDE = 0.64, UP = 0.44; // from one gem to the next in a row, and from row to row
const APART = 0.7, NEAR = 0.36; // between two heaps, and between single gems

/** Where n gems lie: the lowest row first, each next one in the gaps of the row below, at most `rows` high. */
export function heap(n, rows) {
  const holds = (base) => { let all = 0; for (let r = 0; r < Math.min(rows, base); r++) all += base - r; return all; }, at = [];
  let base = 1;
  while (holds(base) < n) base++;
  for (let row = 0, left = n; left > 0; row++) {
    const places = base - row, here = Math.min(places, left), first = Math.floor((places - here) / 2);
    for (let i = 0; i < here; i++) at.push([(first + i + row / 2) * ASIDE, row * UP]);
    left -= here;
  }
  return { at, width: n ? (base - 1) * ASIDE + 1 : 0, height: n ? at.at(-1)[1] + 1 : 0 };
}

function createHeap(sheet, gem, rows, most, onChange) {
  const number = el('b', { class: 'mm-pile__n' }), node = el('span', { class: 'mm-pile', 'data-gem': gem, 'data-n': '0' }, number);
  const gems = []; // the lowest ones first
  let count = 0, wide = 0, high = 0, keep = Infinity;

  function arrange() {
    const { at, width, height } = heap(gems.length, rows);
    gems.forEach((g, i) => { const [x, y] = at[i]; g.style.transform = `translate(${x.toFixed(2)}em, ${(-y).toFixed(2)}em)`; g.style.zIndex = Math.round(20 - y / UP); g.classList.toggle('is-over', i >= keep); }); // the front rows lie in front
    node.style.setProperty('--wide', wide = width);
    high = height;
    onChange();
  }
  const say = (n) => { number.textContent = n || ''; node.dataset.n = n; node.classList.toggle('is-over', most === 1 && n > keep); };
  const coming = () => gems.filter((g) => g.classList.contains('is-coming')).length;
  function more(n) {
    const fresh = Array.from({ length: Math.min(n, most - gems.length) }, () => el('i', { html: gemSVG(sheet, gem) }));
    gems.push(...fresh);
    node.append(...fresh);
    arrange();
    return fresh;
  }

  return {
    node, gem,
    get count() { return count; }, get wide() { return wide; }, get high() { return high; }, get keep() { return keep; },
    /** More than that will be gone when the turn ends. */
    set keep(n) { if (n !== keep) { keep = n; arrange(); } },
    /** Straight to this number. If it is the one that is on its way already, that still lands. */
    set(n) {
      if (n === count && coming()) return;
      for (const g of gems) g.classList.remove('is-coming');
      if (gems.length !== Math.min(n, most)) {
        while (gems.length > n) gems.pop().remove();
        more(n - gems.length);
      }
      say(count = n);
    },
    /** Makes room for n more, still unseen. Gives back the places in the order they fill up; `land(i)` shows one of them. */
    expect(n) {
      const fresh = more(n);
      for (const g of fresh) g.classList.add('is-coming');
      count += n;
      if (most > 1) return { places: fresh, land(i) { fresh[i].classList.remove('is-coming'); say(count - coming()); } };
      let on = n; // still on their way. All of them land on the one that is there
      return { places: Array(n).fill(gems[0]), land() { gems[0]?.classList.remove('is-coming'); say(count - --on); } };
    },
    /** Takes n from the top. `spot` tells where each of them was, and that is what comes back. */
    take(n, spot) {
      const left = Math.max(0, count - n), one = most === 1 && gems[0] && spot(gems[0]), gone = gems.splice(Math.min(gems.length, left)).reverse(), at = one ? Array(count - left).fill(one) : gone.map(spot);
      for (const g of gone) g.remove();
      more(Math.min(most, left) - gems.length);
      say(count = left);
      return at;
    },
  };
}

/**
 * @param {string} sheet     prefix of the gem sheet, see art.js
 * @param {string[]} gems    one heap for each of these
 * @param {number} rows      how high they may get
 * @param {object} [o]
 * @param {boolean} [o.flat]  one gem for each colour, and only its number grows
 */
export function createStock(sheet, gems, rows, { flat = false } = {}) {
  const row = el('span', { class: 'mm-stock__row' }), node = el('span', { class: 'mm-stock' }, row);
  const share = () => { const wide = heaps.map((h) => h.wide).filter(Boolean); row.style.setProperty('--units', Math.max(1, wide.reduce((a, b) => a + b, 0) + (flat ? NEAR : APART) * wide.length).toFixed(2)); row.style.setProperty('--high', Math.max(1, ...heaps.map((h) => h.high)).toFixed(2)); };
  const heaps = gems.map((g) => createHeap(sheet, g, rows, flat ? 1 : DRAWN, () => share()));
  row.append(...heaps.map((h) => h.node));
  node.classList.toggle('is-flat', flat);
  return {
    node,
    /** What can be kept of each colour, as { F: 8 }: whatever is on top of that will be gone when the turn ends. */
    keep(most) { for (const h of heaps) h.keep = most[h.gem] ?? Infinity; },
    /** The heap of one colour; undefined if there is none. */
    heap: (gem) => heaps.find((h) => h.gem === gem),
    /** Straight to these numbers, { F: 5 }. */
    set(counts) { for (const h of heaps) h.set(counts[h.gem] ?? 0); },
    /** '5 fire, 12 electric (2 will fade)', for those who listen. */
    words: () => heaps.filter((h) => h.count).map((h) => `${h.count} ${h.gem === BERRY && h.count > 1 ? 'berries' : GEM_NAMES[h.gem]}${h.count > h.keep ? ` (${h.count - h.keep} will fade)` : ''}`).join(', '),
  };
}
