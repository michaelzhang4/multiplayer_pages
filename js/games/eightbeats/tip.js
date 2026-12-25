// The card with the full text of a piece. It comes when the mouse rests on the piece, when the keyboard gets there, and at a tap.
// On a phone it always opens in the same place, over the enemy, so that the strip stays free; elsewhere next to the piece. It never lies
// over what it explains and takes no clicks.
import { el, render } from '../../core/dom.js';

const REST_MS = 260, LEAVE_MS = 90; // going past something, or on to the next one, must not flicker
const GAP = 8, EDGE = 6;

/**
 * @param {object} o
 * @param {HTMLElement} o.root        the card stays inside
 * @param {() => Element | null} o.dock   where it opens on a phone, or null for "next to the piece"
 */
export function createTips({ root, dock }) {
  const box = el('div', { class: 'eb-tip', id: 'eb-tip', role: 'tooltip', 'data-testid': 'tip', hidden: true });
  const known = new WeakMap(); // element -> () => { title, tag, lines } | null
  let shown = null, wanted = null, timer = 0, by = '';

  const find = (target) => { for (let n = target; n && n !== root; n = n.parentElement) if (known.has(n)) return n; return null; };
  const area = (node) => { const b = node.getBoundingClientRect(), r = root.getBoundingClientRect(); return { left: b.left - r.left, right: b.right - r.left, top: b.top - r.top, bottom: b.bottom - r.top }; };

  function place() {
    const at = area(shown), W = root.clientWidth, H = root.clientHeight, spot = dock(), d = spot && area(spot);
    box.style.width = d ? `${d.right - d.left}px` : '';
    box.style.minHeight = d ? `${d.bottom - d.top}px` : '';
    const w = box.offsetWidth, h = box.offsetHeight, into = (v, size, all) => Math.max(EDGE, Math.min(all - EDGE - size, v));
    const cx = (at.left + at.right) / 2 - w / 2, cy = (at.top + at.bottom) / 2 - h / 2;
    const places = [[cx, at.top - GAP - h], [cx, at.bottom + GAP], [at.right + GAP, cy], [at.left - GAP - w, cy]].map(([x, y]) => [x, y, x, y]);
    if (d) places.unshift([d.left, d.top, d.left, d.top]);
    // The first place that is all inside and leaves the piece itself free. If there is none, the least bad one.
    let best = null, least = Infinity;
    for (const [px, py] of places) {
      const x = into(px, w, W), y = into(py, h, H);
      const over = Math.max(0, Math.min(x + w, at.right) - Math.max(x, at.left)) * Math.max(0, Math.min(y + h, at.bottom) - Math.max(y, at.top));
      if (over < least - 1) { least = over; best = [x, y]; }
      if (!over) break;
    }
    box.style.translate = `${Math.round(best[0])}px ${Math.round(best[1])}px`;
  }

  function fill() {
    const card = shown.isConnected ? known.get(shown)() : null;
    if (!card) return false;
    render(box, el('h3', {}, card.title, card.tag && el('small', {}, card.tag)), card.lines.map((line) => el('p', {}, line)));
    return true;
  }

  function open(node, how) {
    clearTimeout(timer);
    if (shown && shown !== node) shown.removeAttribute('aria-describedby');
    shown = node; by = how;
    if (!fill()) return close();
    box.hidden = false;
    node.setAttribute('aria-describedby', box.id);
    return place();
  }
  function close() {
    clearTimeout(timer);
    shown?.removeAttribute('aria-describedby');
    shown = null;
    box.hidden = true;
  }

  const aim = (node) => {
    if (node === wanted) return;
    wanted = node;
    clearTimeout(timer);
    timer = setTimeout(() => { if (node) open(node, 'mouse'); else if (by === 'mouse') close(); }, node ? REST_MS : LEAVE_MS);
  };
  root.addEventListener('pointerover', (ev) => { if (ev.pointerType === 'mouse' && !ev.buttons) aim(find(ev.target)); });
  root.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') aim(null); });
  root.addEventListener('focusin', (ev) => { const node = find(ev.target); if (node && ev.target.matches(':focus-visible')) open(node, 'focus'); });
  root.addEventListener('focusout', () => { if (by === 'focus') close(); });
  // A tap: the piece explains itself. Another one on the same piece, or anywhere else, puts the card away. A mouse only has to leave.
  root.addEventListener('click', (ev) => {
    if (!ev.detail) return; // the keyboard: the card is open already
    const node = find(ev.target), mouse = ev.pointerType === 'mouse';
    if (node && (mouse || node !== shown || by === 'mouse')) { if (mouse) wanted = node; open(node, mouse ? 'mouse' : 'tap'); } else close();
  }, true);

  return {
    node: box,
    /** @param {() => ({ title: string, tag?: string, lines: string[] } | null)} about   asked each time, so that the numbers are those of the moment */
    set(node, about) { known.set(node, about); return node; },
    close,
    /** The screen has changed: the open card follows, or goes with what it belongs to. */
    refresh() { if (!shown) return; if (fill()) place(); else close(); },
    stop() { clearTimeout(timer); },
  };
}
