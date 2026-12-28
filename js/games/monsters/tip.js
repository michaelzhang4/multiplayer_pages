// The card with the full text. It comes only when asked for: the mouse rests on something, the keyboard gets there, or a finger stays
// on it. It never lies over what it explains, takes no clicks, and goes as soon as anybody does something else. Some open with a click as
// well. Such a card stays until the next press, wherever that is, and that press does nothing else.
import { el, render } from '../../core/dom.js';

const REST_MS = 150, LEAVE_MS = 90; // moving on to the next button must not flicker
const HOLD_MS = 380, SLIP = 10;     // a finger that stays this long, and does not move further than this
const GAP = 10, EDGE = 6;
const WIDE = 440, SLIM = 340, TIGHT = 240; // px: a card that leaves something free is as wide as this below it and beside it, and beside it only from this width on

/**
 * @param {object} o
 * @param {HTMLElement} o.root                everything happens in here, and the card stays inside
 * @param {(content: any) => any} o.draw      makes children for the card out of what `about` returned
 * @param {() => void} o.onHold               a finger has opened a card: whatever it was holding is let go
 */
export function createTips({ root, id, draw, onHold }) {
  const box = el('div', { class: 'mm-tip', id, role: 'tooltip', hidden: true });
  const known = new WeakMap(); // element -> { about, by, beside, clear, click, free, tone }
  let shown = null;            // the element whose card is open
  let wanted = null;           // the element the pointer is on
  let press = null;            // a finger that is down: { x, y }
  let swallow = false;         // the click at the end of a long press does nothing
  let stays = false;           // the open card was asked for with a click
  let covers = false;          // it lies over what should stay in sight, for want of room
  let timer = 0;

  /**
   * Gives an element a card.
   * @param {() => any} about            asked each time, so that the numbers are those of the moment
   * @param {'mouse' | 'other'} [o.by]   only for the mouse, or only for keyboard and fingers
   * @param {boolean} [o.beside]         better beside it than above
   * @param {() => Element} [o.clear]    what the card must not cover, if that is more than the element itself
   * @param {boolean} [o.click]          a click opens it as well, and then it stays. For a button
   * @param {() => Element[]} [o.free]   what should stay in sight while it is open, most of all the first one
   * @param {string} [o.tone]            colour of its edge
   */
  function set(node, about, o = {}) { known.set(node, { about, ...o }); return node; }

  function find(target, by) {
    for (let n = target; n && n !== root; n = n.parentElement) { const k = known.get(n); if (k && (k.by ?? by) === by) return n; }
    return null;
  }

  /** The place of an element. One without a box of its own (display: contents) is as large as its children. */
  function area(node) {
    let boxes = [node.getBoundingClientRect()];
    if (!boxes[0].width) boxes = [...node.children].map((n) => n.getBoundingClientRect());
    const r = root.getBoundingClientRect(), edge = (f, k) => f(...boxes.map((b) => b[k]));
    return { left: edge(Math.min, 'left') - r.left, right: edge(Math.max, 'right') - r.left, top: edge(Math.min, 'top') - r.top, bottom: edge(Math.max, 'bottom') - r.top };
  }

  function place(dense = false) {
    const { clear, beside, free } = known.get(shown);
    if (free) return leave(free());
    box.classList.toggle('is-dense', dense);
    const at = area(shown), keep = clear ? area(clear()) : at, W = root.clientWidth, H = root.clientHeight, w = box.offsetWidth, h = box.offsetHeight;
    const cx = (at.left + at.right) / 2, cy = (at.top + at.bottom) / 2, into = (v, size, all) => Math.max(EDGE, Math.min(all - EDGE - size, v));
    const sides = {
      above: { x: into(cx - w / 2, w, W), y: keep.top - GAP - h, room: keep.top - GAP - EDGE - h },
      below: { x: into(cx - w / 2, w, W), y: keep.bottom + GAP, room: H - EDGE - keep.bottom - GAP - h },
      right: { x: keep.right + GAP, y: into(cy - h / 2, h, H), room: W - EDGE - keep.right - GAP - w },
      left: { x: keep.left - GAP - w, y: into(cy - h / 2, h, H), room: keep.left - GAP - EDGE - w },
    };
    const order = beside ? ['right', 'left', 'above', 'below'] : ['above', 'below', 'right', 'left'];
    const fits = order.find((s) => sides[s].room >= 0), side = fits ?? order.reduce((a, b) => (sides[b].room > sides[a].room ? b : a));
    if (!fits && !dense) return place(true); // a very long one is written smaller
    const x = Math.round(into(sides[side].x, w, W)), y = Math.round(into(sides[side].y, h, H)), flat = side === 'above' || side === 'below';
    box.dataset.side = side;
    box.style.translate = `${x}px ${y}px`;
    const size = flat ? w : h; // the notch points at the middle of the element, as far as the card reaches
    box.style.setProperty('--at', `${Math.max(20, Math.min(size - 20, flat ? cx - x : cy - y))}px`);
  }

  /**
   * Puts the card where it leaves the first of these free: to the left of it, or at the bottom if that is too narrow. Without enough room for
   * either it covers as little as possible. To the left it also stays below all the others if it can.
   */
  function leave([first, ...others]) {
    const W = root.clientWidth, H = root.clientHeight, most = W - 2 * EDGE, at = area(shown), keep = area(first), left = Math.min(at.left, keep.left) - GAP - EDGE;
    const high = (w) => { box.classList.toggle('is-slim', w < TIGHT); box.style.maxWidth = `${w}px`; return box.offsetHeight; };
    const room = H - EDGE - GAP - keep.bottom;
    let wide = Math.min(WIDE, most), slim = Math.min(left, SLIM);
    if (high(wide) > room) wide = most;
    const over = high(wide) - room; // so far it would reach over it from the bottom
    while (high(slim) > H - 2 * EDGE && slim < most) slim += 10;
    const beside = slim <= left + GAP, under = beside ? left < TIGHT && over <= 0 : W < H || over < (keep.bottom - keep.top) / 2;
    if (under) high(wide);
    const w = box.offsetWidth, h = box.offsetHeight, low = H - EDGE - h, below = Math.max(at.top, ...others.map((n) => area(n).bottom + EDGE));
    const x = Math.round(Math.max(EDGE, under ? Math.min(W - EDGE - w, at.left) : EDGE + left - w)), y = Math.round(under ? low : below <= low ? below : Math.max(EDGE, Math.min(low, at.top)));
    covers = under ? over > 0 : !beside;
    box.dataset.side = 'free';
    box.style.translate = `${x}px ${y}px`;
  }

  function fill() {
    const about = shown.isConnected && known.get(shown).about();
    if (!about) return false;
    render(box, draw(about));
    box.style.setProperty('--tone', known.get(shown).tone ?? 'var(--soft)');
    return true;
  }

  function open(node, stay = false) {
    if (shown !== node) close();
    clearTimeout(timer);
    shown = node;
    if (!fill()) return close();
    box.hidden = false;
    box.classList.toggle('is-free', !!known.get(node).free);
    if (known.get(node).click) node.setAttribute('aria-expanded', 'true'); else node.setAttribute('aria-describedby', id);
    place();
    if (stay && !stays) { stays = true; addEventListener('pointerdown', away, true); }
  }

  function close() {
    clearTimeout(timer);
    if (stays) { stays = false; removeEventListener('pointerdown', away, true); }
    if (shown && known.get(shown).click) shown.setAttribute('aria-expanded', 'false');
    shown?.removeAttribute('aria-describedby');
    shown = null;
    box.hidden = true;
    box.style.maxWidth = '';
    box.classList.remove('is-free', 'is-slim', 'is-dense');
    covers = false;
  }

  /** The press that ends a card which stays, anywhere on the page. Its click must not reach anything either. */
  function away(ev) {
    ev.preventDefault();
    ev.stopImmediatePropagation();
    close();
    const eat = (e) => { if (!e.detail) return; e.preventDefault(); e.stopImmediatePropagation(); done(); }; // detail is 0 for a key
    const done = () => { removeEventListener('click', eat, true); removeEventListener('pointerdown', done, true); };
    addEventListener('click', eat, true);
    addEventListener('pointerdown', done, true);
  }

  function aim(node) {
    if (node === wanted) return;
    wanted = node;
    if (stays) return;
    clearTimeout(timer);
    timer = setTimeout(() => (node ? open(node) : close()), node ? REST_MS : LEAVE_MS);
  }

  const on = (type, run) => root.addEventListener(type, run, true);
  on('pointerover', (ev) => { if (ev.pointerType !== 'touch' && !ev.buttons) aim(find(ev.target, 'mouse')); });
  root.addEventListener('pointerleave', (ev) => { if (ev.pointerType !== 'touch') aim(null); });
  on('focusin', (ev) => { const node = find(ev.target, 'other'); if (node && ev.target.matches(':focus-visible')) open(node); });
  on('focusout', (ev) => { if (shown && shown !== wanted && find(ev.target, 'other') === shown) close(); }); // not when a finger moves the focus here from somewhere else
  on('pointerdown', (ev) => {
    if (!(shown?.contains(ev.target) && known.get(shown).click)) close(); // else its click makes the open card stay
    swallow = false;
    const node = ev.pointerType === 'touch' ? find(ev.target, 'other') : null;
    if (!node) return;
    press = { x: ev.clientX, y: ev.clientY };
    timer = setTimeout(() => { press = null; swallow = true; onHold?.(); open(node, known.get(node).click); }, HOLD_MS);
  });
  const lift = () => { if (press) { press = null; clearTimeout(timer); } };
  on('pointermove', (ev) => { if (press && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > SLIP) lift(); });
  on('pointerup', lift);
  on('pointercancel', lift);
  on('click', (ev) => {
    if (swallow) { swallow = false; ev.preventDefault(); ev.stopImmediatePropagation(); return; }
    const node = find(ev.target, 'other');
    if (!node || !known.get(node).click) return;
    if (shown === node && !ev.detail) close(); else open(node, true); // a key that is pressed again closes it
  });
  on('contextmenu', (ev) => { if (press || swallow) ev.preventDefault(); });

  return {
    node: box, set, close,
    get isOpen() { return !!shown; },
    /** Something is about to happen there: a card in front of it goes. */
    giveWay() { if (covers) close(); },
    /** Something on the screen has changed: the open card follows, or goes with what it belongs to. */
    refresh() { if (!shown) return; if (fill() && area(shown).right > 0) place(); else close(); },
    /** A click closed the card, and now it has something new to say: it comes back if the mouse still rests there. */
    again(node) { if (wanted === node && !shown) { clearTimeout(timer); timer = setTimeout(() => open(node), REST_MS); } },
    stop() { close(); },
  };
}
