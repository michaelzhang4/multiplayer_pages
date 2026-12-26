// The card with the full text. It opens when the mouse rests on something, when a finger taps it, and on a control only after a longer rest: whoever is
// about to put a die down needs no card. It lies beside what it belongs to, takes no clicks, and goes as soon as anybody does something else.
import { clamp, el, render } from '../../core/dom.js';

const REST_MS = 160, CONTROL_MS = 700, LEAVE_MS = 90, HOLD_MS = 420; // moving on to the next thing must not flicker
const SLIP = 10, GAP = 8;

/** @param {HTMLElement} root   everything happens in here, and the card stays inside */
export function createTips(root, id) {
  const box = el('div', { class: 'lp-tip', id, role: 'tooltip', hidden: true, 'data-testid': 'tip' });
  const known = new WeakMap(); // element -> { about, control }. `about` is asked each time, so the numbers are those of the moment
  let shown = null, wanted = null, timer = 0, hold = 0, at = null, held = false, touch = false, was = null;

  const find = (target) => { for (let n = target; n && n !== root; n = n.parentElement) if (known.has(n)) return n; return null; };

  function open(node) {
    clearTimeout(timer);
    if (shown && shown !== node) shown.removeAttribute('aria-describedby');
    const said = node?.getClientRects().length ? known.get(node)?.about() : null;
    if (!said) return close();
    shown = node;
    const [title, ...lines] = said;
    render(box, el('b', {}, title), lines.filter(Boolean).map((line) => el('p', {}, line)));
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
    timer = setTimeout(() => (node ? open(node) : close()), !node ? LEAVE_MS : known.get(node).control ? CONTROL_MS : REST_MS);
  }

  const onMove = (ev) => { // only a mouse that moves asks for something: when the panel changes under one that rests, nothing opens
    if (ev.pointerType === 'mouse') { if (!ev.buttons) aim(find(ev.target)); return; }
    if (at && Math.hypot(ev.clientX - at[0], ev.clientY - at[1]) > SLIP) { clearTimeout(hold); at = null; }
  };
  const onDown = (ev) => {
    const node = find(ev.target);
    touch = ev.pointerType !== 'mouse'; held = false; was = shown;
    if (node !== shown || known.get(node)?.control) close();
    if (!touch) { wanted = node; clearTimeout(timer); return; }
    if (!node) return;
    at = [ev.clientX, ev.clientY];
    clearTimeout(hold);
    hold = setTimeout(() => { if (at) { held = true; open(node); } }, HOLD_MS);
  };
  const onUp = () => { clearTimeout(hold); at = null; };
  const onClick = (ev) => {
    if (!ev.detail) return;
    if (held) { held = false; ev.preventDefault(); ev.stopPropagation(); return; } // a finger that has asked for the card has not pressed the button
    const node = find(ev.target);
    if (touch && node && !known.get(node).control) { if (was === node) close(); else open(node); }
  };
  const onMenu = (ev) => { if (held || at) ev.preventDefault(); }; // a long press also asks for the menu of the browser
  const heard = [['pointermove', onMove], ['pointerdown', onDown], ['pointerup', onUp], ['pointercancel', onUp], ['click', onClick], ['contextmenu', onMenu]];
  for (const [type, fn] of heard) root.addEventListener(type, fn, true);
  root.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') aim(null); });

  return {
    node: box, close,
    /** Gives an element a card: `about()` returns its title and its sentences, or null. A `control` answers a click with something of its own. */
    set(node, about, control = false) { known.set(node, { about, control }); return node; },
    get isOpen() { return !!shown; },
    /** The cockpit has changed: the open card says how it is now, or goes with what it belonged to. */
    refresh() { if (shown) open(shown); },
    stop() { clearTimeout(timer); clearTimeout(hold); },
  };
}
