// Every piece explains itself: when the mouse rests on it, when the keyboard gets there, and when a finger taps it. Where the page has a place
// for the text (`noteFor`), it stands there and covers nothing. Everywhere else it floats beside the piece and takes no clicks.
import { el, render } from '../../core/dom.js';

const REST_MS = 140, LEAVE_MS = 90, READ_MS = 4500, GAP = 10, EDGE = 8;

/**
 * @param {object} o
 * @param {HTMLElement} o.root
 * @param {string} o.id
 * @param {() => [number, number]} o.seats  who owns heads and who owns bodies
 * @param {(node: Element) => HTMLElement | null} o.noteFor
 * @param {() => boolean} o.keeps           the text stays in its place until somebody asks for another one
 */
export function createTips({ root, id, seats, noteFor, keeps }) {
  const box = el('div', { class: 'hv-tip', id, role: 'tooltip', hidden: true });
  const known = new WeakMap(); // element -> asks for its text, so that the numbers are those of the moment
  let shown = null, wanted = null, note = null, timer = 0, reading = 0, kind = 'mouse'; // `shown` explains itself, in `note` or in the box

  const find = (target) => { for (let n = target; n && n !== root; n = n.parentElement) if (known.has(n)) return n; return null; };

  /** `about`: { title, facts, mine, halves: [{ kind, lv, name, facts, text }], notes }, see about.js. */
  const draw = ({ title, facts, mine, halves, notes = [] }) => [
    el('p', { class: 'hv-about__head' }, el('b', {}, title), facts && el('span', {}, facts)),
    halves.map((h) => el('p', { class: `hv-about__half is-${h.kind}`, style: mine ? { '--own': `var(--p${seats()[h.kind === 'heads' ? 0 : 1]})` } : {} }, halves.length > 1 && el('b', {}, h.name, h.lv > 1 && el('i', { class: 'hv-stars' }, '★'.repeat(h.lv)), ' '), h.text)),
    notes.map((n) => el('p', { class: 'hv-about__note' }, n)),
  ];

  function place() {
    const r = root.getBoundingClientRect(), a = shown.getBoundingClientRect(), W = root.clientWidth, H = root.clientHeight, w = box.offsetWidth, h = box.offsetHeight;
    const at = { left: a.left - r.left, right: a.right - r.left, top: a.top - r.top, bottom: a.bottom - r.top }, cx = (at.left + at.right) / 2, cy = (at.top + at.bottom) / 2;
    const into = (v, size, all) => Math.max(EDGE, Math.min(all - EDGE - size, v));
    const sides = {
      right: { x: at.right + GAP, y: into(cy - h / 2, h, H), room: W - EDGE - at.right - GAP - w }, left: { x: at.left - GAP - w, y: into(cy - h / 2, h, H), room: at.left - GAP - EDGE - w },
      above: { x: into(cx - w / 2, w, W), y: at.top - GAP - h, room: at.top - GAP - EDGE - h }, below: { x: into(cx - w / 2, w, W), y: at.bottom + GAP, room: H - EDGE - at.bottom - GAP - h },
    };
    const order = cx < W / 2 ? ['right', 'left', 'above', 'below'] : ['left', 'right', 'above', 'below'], side = order.find((s) => sides[s].room >= 0) ?? 'below';
    box.style.translate = `${Math.round(into(sides[side].x, w, W))}px ${Math.round(into(sides[side].y, h, H))}px`;
  }

  function open(node) {
    clearTimeout(timer);
    const about = node.isConnected && known.get(node)?.();
    if (!about) return close();
    const to = noteFor(node);
    if (note && note !== to) render(note);
    if (shown !== node) shown?.removeAttribute('aria-describedby');
    shown = node; note = to;
    node.setAttribute('aria-describedby', note?.id ?? id);
    render(note ?? box, draw(about));
    box.hidden = !!note;
    if (!note) place();
    clearTimeout(reading);
    if (note && !keeps()) reading = setTimeout(close, READ_MS);
  }
  function close() {
    clearTimeout(timer); clearTimeout(reading);
    shown?.removeAttribute('aria-describedby');
    if (note) render(note);
    shown = null; wanted = null; note = null;
    box.hidden = true;
  }
  /** The mouse has left: a text beside the piece goes away. One in its own place stays, unless the place is needed. */
  const leave = () => { if (!note || !keeps()) close(); };
  function aim(node) {
    if (node === wanted) return;
    wanted = node;
    clearTimeout(timer);
    timer = node ? setTimeout(() => open(node), REST_MS) : setTimeout(leave, LEAVE_MS);
  }

  const on = (type, run) => root.addEventListener(type, run, true);
  on('pointerover', (ev) => { if (ev.pointerType !== 'touch' && !ev.buttons) aim(find(ev.target)); });
  root.addEventListener('pointerleave', (ev) => { if (ev.pointerType !== 'touch') aim(null); });
  on('pointerdown', (ev) => { kind = ev.pointerType; if (!note) close(); });
  on('click', (ev) => { const node = find(ev.target); if (node && (kind === 'touch' || noteFor(node) || !ev.detail)) open(node); });
  on('focusin', (ev) => { const node = find(ev.target); if (node && ev.target.matches(':focus-visible')) open(node); });
  on('focusout', () => { if (shown && !note && shown !== wanted) close(); });

  return {
    node: box, close, open,
    set(node, about) { known.set(node, about); return node; },
    /** Something floats over the page, and Escape closes it. */
    get isOpen() { return !!shown && !note; },
    /** The place for the text is not in use, so something else may stand there. */
    get isFree() { return !note; },
    /** A new decision: the place for the text shows this piece until somebody asks for another one. */
    begin(node) { close(); if (node && noteFor(node)) open(node); },
    /** Something on the table has changed: the open text follows, or goes with its piece. */
    refresh() { if (shown) { if (shown.isConnected) open(shown); else close(); } },
    stop() { clearTimeout(timer); clearTimeout(reading); },
  };
}
