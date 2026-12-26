// The card with the full text. It opens when the mouse rests on something, when the keyboard gets there, when a finger taps something that cannot be
// used right now, and when it rests on something that can. Every part of the table has one fixed place for it (`data-at`, see style.css), next to
// that part and never on it, so nothing has to be measured and no control is ever covered. It takes no clicks.
import { el, render } from '../../core/dom.js';

const REST_MS = 160, LEAVE_MS = 90; // moving on to the next one must not flicker
const HOLD_MS = 380, SLIP = 10;     // a finger that rests so long, and moves no further than this, asks for the card

/**
 * @param {object} o
 * @param {HTMLElement} o.root   everything happens in here, and the card stays inside
 * @param {string} o.id          of the card, for aria-describedby
 */
export function createTips({ root, id }) {
  const box = el('div', { class: 'cv-tip', id, role: 'tooltip', hidden: true, 'data-testid': 'tip' });
  const known = new WeakMap(); // element -> { about, at }
  let shown = null, wanted = null, timer = 0, hold = 0, at = null, held = false;

  const find = (target) => { for (let n = target; n && n !== root; n = n.parentElement) if (known.has(n)) return n; return null; };

  function open(node) {
    clearTimeout(timer);
    if (shown && shown !== node) shown.removeAttribute('aria-describedby');
    shown = node;
    const what = known.get(node), content = node?.isConnected && what?.about();
    if (!content) return close();
    render(box, content);
    box.dataset.at = what.at;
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

  const mouse = (ev) => ev.pointerType === 'mouse';
  // Only a mouse that moves asks for something: when the table changes under one that rests, nothing opens.
  const onMove = (ev) => {
    if (mouse(ev)) { if (!ev.buttons) aim(find(ev.target)); return; }
    if (at && Math.hypot(ev.clientX - at[0], ev.clientY - at[1]) > SLIP) { clearTimeout(hold); at = null; }
  };
  const onLeave = (ev) => { if (mouse(ev)) aim(null); };
  const onDown = (ev) => {
    held = false;
    const node = find(ev.target);
    if (mouse(ev)) { wanted = node; clearTimeout(timer); return; }
    if (node !== shown) close();
    if (!node) return;
    at = [ev.clientX, ev.clientY];
    clearTimeout(hold);
    hold = setTimeout(() => { if (at) { held = true; open(node); } }, HOLD_MS);
  };
  const onUp = () => { clearTimeout(hold); at = null; };
  /** A finger that has asked for the card has not pressed the button. */
  const onClick = (ev) => { if (held && ev.detail) { held = false; ev.preventDefault(); ev.stopPropagation(); } };
  const onFocus = (ev) => { const node = find(ev.target); if (node && ev.target.matches(':focus-visible')) open(node); };
  const onBlur = (ev) => { if (shown && shown !== wanted && find(ev.target) === shown) close(); };
  const onMenu = (ev) => { if (held || at) ev.preventDefault(); }; // a long press also asks for the menu of the browser
  for (const [type, fn] of [['pointermove', onMove], ['pointerdown', onDown], ['pointerup', onUp], ['pointercancel', onUp], ['click', onClick], ['focusin', onFocus], ['focusout', onBlur], ['contextmenu', onMenu]]) root.addEventListener(type, fn, true);
  root.addEventListener('pointerleave', onLeave);

  return {
    node: box, close, open,
    /** Gives an element a card. `about` is asked each time, so the numbers are those of the moment. `place`: next to which part of the table it opens. */
    set(node, about, place) { known.set(node, { about, at: place }); return node; },
    get shown() { return shown; },
    /** The table has changed: the open card says how it is now, or goes with what it belongs to. */
    refresh() { if (shown) { if (shown.isConnected && shown.getClientRects().length) open(shown); else close(); } },
    stop() { clearTimeout(timer); clearTimeout(hold); },
  };
}
