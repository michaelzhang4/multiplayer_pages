// The chat of a room: a button for the bar at the top, and a panel beside or below the game. It belongs to the room and not to the screen that is on,
// so a half-written line, the focus and a phone keyboard survive a rematch and a change of game.
import { el } from '../dom.js';
import { TEXT_MAX } from '../talk.js';
import { icon } from './icons.js';
import { keepKeys } from './keyboard.js';

const BY_HAND_MS = 700; // so soon after a press outside of the chat or Tab, a change of focus is what the person wanted

export function createChat({ session, talk }) {
  const badge = el('span', { class: 'badge', 'aria-hidden': 'true', hidden: true });
  const button = el('button', { type: 'button', class: 'icon-btn chat-button', title: 'Chat', 'aria-expanded': 'false', 'data-testid': 'chat', onclick: () => toggle(!isSeen()) }, icon('chat'), badge);
  const list = el('div', { class: 'chat-log', role: 'log', 'aria-label': 'Messages', tabindex: 0, 'data-testid': 'chat-log' });
  const away = el('p', { class: 'chat-away', role: 'status', 'data-testid': 'chat-away' });
  const line = el('input', { type: 'text', class: 'input', maxlength: TEXT_MAX, placeholder: 'Message', 'aria-label': 'Message', autocomplete: 'off', enterkeyhint: 'send', 'data-testid': 'chat-line' });
  const node = el('aside', { class: 'chat', 'aria-label': 'Chat', tabindex: -1, 'data-testid': 'chat-panel', hidden: true },
    el('header', { class: 'chat-head' }, el('h2', {}, 'Chat'), el('span', { class: 'spacer' }), el('button', { type: 'button', class: 'icon-btn', title: 'Close', 'aria-label': 'Close chat', 'data-testid': 'chat-close', onclick: () => toggle(false) }, icon('close'))),
    list, away,
    el('form', { class: 'chat-form', onsubmit: (e) => { e.preventDefault(); if (talk.say(line.value)) line.value = ''; } }, line,
      el('button', { type: 'submit', class: 'icon-btn', title: 'Send', 'aria-label': 'Send', 'data-testid': 'chat-send', onmousedown: (e) => e.preventDefault() }, icon('send')))); // the phone keyboard stays open

  // ---- what is in it
  const rows = new Map(); // message id -> its element
  let atEnd = true;       // false while somebody reads further up
  const toEnd = () => { list.scrollTop = list.scrollHeight; atEnd = true; };
  list.addEventListener('scroll', () => { atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 48; });
  const isSeen = () => node.getClientRects().length > 0; // open, and not behind the keyboard of a game

  function paint() {
    if (isSeen()) talk.read();
    const { log, unread } = talk, here = new Set(log.map((m) => m.id)), follow = atEnd || (!rows.has(log.at(-1)?.id) && log.at(-1)?.seat === session.seat);
    badge.hidden = !unread;
    badge.textContent = unread > 9 ? '9+' : unread;
    button.setAttribute('aria-label', unread ? `Chat, ${unread} new` : 'Chat');
    for (const [id, row] of rows) if (!here.has(id)) { row.remove(); rows.delete(id); }
    log.forEach((m, i) => {
      const mine = m.seat === session.seat;
      if (!rows.has(m.id)) {
        rows.set(m.id, el('div', { class: 'msg', dataset: { seat: m.seat, mine }, 'data-testid': 'chat-message' }, !mine && log[i - 1]?.seat !== m.seat && el('b', { class: 'msg-name' }, m.name), el('p', { dir: 'auto' }, m.text)));
        list.append(rows.get(m.id));
      }
      const row = rows.get(m.id), late = row.querySelector('.msg-late');
      if (mine && !m.sent && !late) row.append(el('span', { class: 'msg-late', 'data-testid': 'chat-late' }, 'Not sent yet'));
      if (m.sent) late?.remove();
    });
    if (follow) toEnd();
  }
  function paintPartner() {
    node.toggleAttribute('data-away', !session.partnerOnline);
    away.textContent = session.partnerOnline ? '' : 'Your partner is not connected.';
  }

  function toggle(open) {
    const inside = node.contains(document.activeElement);
    node.hidden = !open;
    button.setAttribute('aria-expanded', open);
    if (!open) { if (inside) button.focus({ preventScroll: true }); return; }
    claim(true);
    // On a phone the focus would open the keyboard over what there is to read. If it is open already, it now writes here.
    if (matchMedia('(pointer: fine)').matches || document.documentElement.hasAttribute('data-keyboard')) line.focus({ preventScroll: true });
    paint();
    toEnd();
  }
  /** A phone keyboard leaves room for the game or for the chat: for the one that had the focus last. */
  const claim = (mine) => node.toggleAttribute('data-typing', mine);
  const onFocus = (e) => { if (e.target !== button) claim(node.contains(e.target)); };
  document.addEventListener('focusin', onFocus);

  // ---- the keyboard
  let byHand = -Infinity;
  keepKeys(node);
  node.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') byHand = performance.now();
    if (e.key === 'Escape' && !e.isComposing) toggle(false);
  });

  // Some games put the focus on their own line when a turn begins. Nobody is interrupted by that in the middle of a word.
  const onPress = (e) => { byHand = node.contains(e.target) || button.contains(e.target) ? -Infinity : performance.now(); };
  line.addEventListener('blur', (e) => {
    if (!e.relatedTarget?.closest('.game-root') || performance.now() - byHand < BY_HAND_MS) return;
    queueMicrotask(() => line.focus({ preventScroll: true }));
  });
  for (const type of ['pointerdown', 'pointerup']) document.addEventListener(type, onPress, true);

  const size = new ResizeObserver(() => { if (!isSeen()) return; if (talk.unread) paint(); if (atEnd) toEnd(); });
  size.observe(list);
  const offs = [talk.on('chat', paint), session.on('players', paintPartner), session.on('status', paintPartner)];
  paint();
  paintPartner();
  return {
    button, node,
    destroy() { size.disconnect(); for (const off of offs) off(); document.removeEventListener('focusin', onFocus); for (const type of ['pointerdown', 'pointerup']) document.removeEventListener(type, onPress, true); },
  };
}
