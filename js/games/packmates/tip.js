// The card with the full text. It opens when the mouse rests on something, when the keyboard gets there, and when a finger taps it. Every kind of thing has
// one fixed place for it (`data-at`, see style.css), so nobody has to look for the card, and nothing has to be measured. It takes no clicks, and goes as
// soon as anybody does something else.
import { el, render } from '../../core/dom.js';

const REST_MS = 140, LEAVE_MS = 80; // moving on to the next one must not flicker
const SPOT = 6;                    // so many pixels a mouse has to move until it points at something new

/**
 * @param {object} o
 * @param {HTMLElement} o.root             everything happens in here, and the card stays inside
 * @param {string} o.id                    of the card, for aria-describedby
 * @param {(content: any) => any} o.draw   makes children for the card out of what `about` returned
 * @param {() => boolean} o.busy           somebody holds something with the keyboard: then the card of whoever gets the focus would be in the way
 */
export function createTips({ root, id, draw, busy = () => false }) {
  const box = el('div', { class: 'pm-tip', id, role: 'tooltip', hidden: true });
  const known = new WeakMap(); // element -> { about, at }
  let shown = null, wanted = null, timer = 0;

  const find = (target) => { for (let n = target; n && n !== root; n = n.parentElement) if (known.has(n)) return n; return null; };

  function open(node) {
    clearTimeout(timer);
    if (shown && shown !== node) shown.removeAttribute('aria-describedby');
    shown = node;
    const { about, at } = known.get(node) ?? {}, words = node?.isConnected && about?.();
    if (!words) return close();
    render(box, draw(words));
    box.dataset.at = typeof at === 'function' ? at() : at;
    box.hidden = false;
    node.setAttribute('aria-describedby', id);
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

  // Only a mouse that moves asks for something. `pointerover` also comes when the page changes under one that rests: then what was open goes, and nothing opens
  let mx = NaN, my = NaN, rested = null; // where the mouse is, and where it was when the page changed under it
  const free = (ev) => ev.pointerType !== 'touch' && !ev.buttons;
  root.addEventListener('pointerover', (ev) => { if (free(ev) && ev.clientX === mx && ev.clientY === my && find(ev.target) !== wanted) { rested = [mx, my]; aim(null); } }, true);
  root.addEventListener('pointermove', (ev) => {
    if (!free(ev)) return;
    mx = ev.clientX; my = ev.clientY;
    if (rested && Math.hypot(mx - rested[0], my - rested[1]) < SPOT) return;
    rested = null;
    aim(find(ev.target));
  }, true);
  root.addEventListener('pointerleave', (ev) => { if (ev.pointerType !== 'touch') aim(null); });
  root.addEventListener('focusin', (ev) => { const node = find(ev.target); if (node && !busy() && ev.target.matches(':focus-visible')) open(node); }, true);
  root.addEventListener('focusout', (ev) => { if (shown && shown !== wanted && find(ev.target) === shown) close(); }, true);
  // A finger on the card only closes it: whatever lies below was not meant
  let covers = false;
  root.addEventListener('pointerdown', (ev) => {
    const b = shown && ev.pointerType === 'touch' && box.getBoundingClientRect();
    covers = !!b && ev.clientX >= b.left && ev.clientX <= b.right && ev.clientY >= b.top && ev.clientY <= b.bottom;
    close();
  }, true);
  root.addEventListener('click', (ev) => { if (covers && ev.detail) { covers = false; ev.stopPropagation(); } }, true);

  return {
    node: box, close, open,
    /** Gives an element a card. `about` is asked each time, so that the numbers are those of the moment. `at`: where it opens, a name or a function that says it. */
    set(node, about, at = 'top') { known.set(node, { about, at }); return node; },
    get isOpen() { return !!shown; },
    /** The finger that is on the screen has met the card, and nothing else. */
    get covers() { return covers; },
    /** Something on the screen has changed: the open card says how it is now, or goes with what it belongs to. */
    refresh() { if (shown) { if (shown.isConnected && shown.getClientRects().length) open(shown); else close(); } },
    stop() { clearTimeout(timer); },
  };
}
