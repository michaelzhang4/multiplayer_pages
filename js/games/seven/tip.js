// The card with the full text. It opens when the mouse rests on something, when the keyboard gets there, and when a finger taps it, right beside what it
// belongs to. It takes no clicks itself, and goes as soon as anybody does something else.
import { clamp, el, render } from '../../core/dom.js';

const REST_MS = 140, LEAVE_MS = 80, GAP = 8; // moving on to the next thing must not flicker

/** @param {HTMLElement} root   everything happens in here, and the card stays inside */
export function createTips(root, id) {
  const box = el('div', { class: 'sb-tip', id, role: 'tooltip', hidden: true });
  const known = new WeakMap(); // element -> what makes the children of its card. It is asked each time, so that the numbers are those of the moment
  let shown = null, wanted = null, timer = 0, was = null;

  const find = (target) => { for (let n = target; n && n !== root; n = n.parentElement) if (known.has(n)) return n; return null; };

  function open(node) {
    clearTimeout(timer);
    if (shown && shown !== node) shown.removeAttribute('aria-describedby');
    const parts = node?.getClientRects().length ? known.get(node)?.() : null;
    if (!parts) return close();
    shown = node;
    render(box, parts);
    box.hidden = false;
    node.setAttribute('aria-describedby', id);
    const r = root.getBoundingClientRect(), a = node.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, above = a.top - r.top - h - GAP;
    box.style.left = `${clamp(a.left + a.width / 2 - r.left - w / 2, GAP, Math.max(GAP, r.width - w - GAP))}px`;
    box.style.top = `${above >= GAP ? above : clamp(a.bottom - r.top + GAP, GAP, Math.max(GAP, r.height - h - GAP))}px`;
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

  root.addEventListener('pointermove', (ev) => { if (ev.pointerType !== 'touch') aim(find(ev.target)); });
  root.addEventListener('pointerleave', (ev) => { if (ev.pointerType !== 'touch') aim(null); });
  root.addEventListener('pointerdown', (ev) => { was = shown; if (ev.pointerType === 'touch') { wanted = null; close(); } }, true);
  root.addEventListener('click', (ev) => { // a second tap on the same thing closes its card again
    if (ev.defaultPrevented) return close(); // it was a move
    const node = find(ev.target);
    if (node && !(ev.detail && was === node && ev.pointerType === 'touch')) open(node); else if (ev.detail) close();
  });
  root.addEventListener('focusin', (ev) => { const node = find(ev.target); if (node && ev.target.matches(':focus-visible')) open(node); });
  root.addEventListener('focusout', () => { if (shown && shown !== wanted) close(); });

  return {
    node: box, close,
    set(node, about) { known.set(node, about); return node; },
    get isOpen() { return !!shown; },
    /** Something on the screen has changed: the open card says how it is now, or goes with what it belonged to. */
    refresh() { if (shown) open(shown); },
    stop() { clearTimeout(timer); },
  };
}
