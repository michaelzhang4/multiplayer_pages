// The card with the full text. It opens when the mouse rests on something, when the keyboard gets there, and when a finger taps it. It never lies
// over what it explains, takes no clicks, and goes as soon as anybody does something else.
import { el, render } from '../../core/dom.js';

const REST_MS = 140, LEAVE_MS = 80; // moving on to the next one must not flicker
const GAP = 8, EDGE = 6;

/**
 * @param {object} o
 * @param {HTMLElement} o.root             everything happens in here, and the card stays inside
 * @param {string} o.id                    of the card, for aria-describedby
 * @param {(content: any) => any} o.draw   makes children for the card out of what `about` returned
 */
export function createTips({ root, id, draw }) {
  const box = el('div', { class: 'gc-tip', id, role: 'tooltip', hidden: true });
  const known = new WeakMap(); // element -> what there is to say about it
  let shown = null, wanted = null, timer = 0;

  const find = (target) => { for (let n = target; n && n !== root; n = n.parentElement) if (known.has(n)) return n; return null; };

  function place() {
    const r = root.getBoundingClientRect(), b = shown.getBoundingClientRect(), W = root.clientWidth, H = root.clientHeight, w = box.offsetWidth, h = box.offsetHeight;
    const at = { left: b.left - r.left, right: b.right - r.left, top: b.top - r.top, bottom: b.bottom - r.top }, into = (v, size, all) => Math.max(EDGE, Math.min(all - EDGE - size, v));
    const cx = into((at.left + at.right) / 2 - w / 2, w, W), cy = into((at.top + at.bottom) / 2 - h / 2, h, H);
    const sides = [
      { x: cx, y: at.top - GAP - h, room: at.top - GAP - EDGE - h }, { x: cx, y: at.bottom + GAP, room: H - EDGE - at.bottom - GAP - h },
      { x: at.right + GAP, y: cy, room: W - EDGE - at.right - GAP - w }, { x: at.left - GAP - w, y: cy, room: at.left - GAP - EDGE - w },
    ];
    const side = sides.find((s) => s.room >= 0) ?? sides.reduce((a, c) => (c.room > a.room ? c : a));
    box.style.translate = `${Math.round(into(side.x, w, W))}px ${Math.round(into(side.y, h, H))}px`;
  }

  function open(node) {
    clearTimeout(timer);
    if (shown && shown !== node) shown.removeAttribute('aria-describedby');
    shown = node;
    const about = node.isConnected && known.get(node)?.();
    if (!about) return close();
    render(box, draw(about));
    box.hidden = false;
    node.setAttribute('aria-describedby', id);
    place();
  }

  function close() {
    clearTimeout(timer);
    shown?.removeAttribute('aria-describedby');
    shown = null;
    box.hidden = true;
  }

  function aim(node) {
    if (node === wanted) return;
    wanted = node;
    clearTimeout(timer);
    timer = setTimeout(() => (node ? open(node) : close()), node ? REST_MS : LEAVE_MS);
  }

  root.addEventListener('pointerover', (ev) => { if (ev.pointerType !== 'touch' && !ev.buttons) aim(find(ev.target)); }, true);
  root.addEventListener('pointerleave', (ev) => { if (ev.pointerType !== 'touch') aim(null); });
  root.addEventListener('focusin', (ev) => { const node = find(ev.target); if (node && ev.target.matches(':focus-visible')) open(node); }, true);
  root.addEventListener('focusout', (ev) => { if (shown && shown !== wanted && find(ev.target) === shown) close(); }, true);
  root.addEventListener('pointerdown', () => close(), true);

  return {
    node: box, close, open,
    /** Gives an element a card. `about` is asked each time, so that the numbers are those of the moment. */
    set(node, about) { known.set(node, about); return node; },
    get isOpen() { return !!shown; },
    /** Something on the screen has changed: the open card follows, or goes with what it belongs to. */
    refresh() { if (shown) { if (shown.isConnected && shown.getBoundingClientRect().width) open(shown); else close(); } },
    stop() { clearTimeout(timer); },
  };
}
