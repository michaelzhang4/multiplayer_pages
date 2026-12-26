// The chat of a room: a button for the bar at the top, and a panel beside or below the game. It belongs to the room and not to the screen that is on,
// so a half-written line, the focus and a phone keyboard survive a rematch and a change of game.
import { el } from '../dom.js';
import { TEXT_MAX } from '../talk.js';
import { icon } from './icons.js';
import { keepKeys } from './keyboard.js';
import { are, names } from './words.js';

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
  const rows = new Map(); // who and message id -> its element
  let atEnd = true;       // false while somebody reads further up
  const toEnd = () => { list.scrollTop = list.scrollHeight; atEnd = true; };
  list.addEventListener('scroll', () => { atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 48; });
  const isSeen = () => node.getClientRects().length > 0; // open, and not behind the keyboard of a game

  function paint() {
    if (isSeen()) talk.read();
    const { log, unread } = talk, keys = log.map((m) => `${m.mine ? 'me' : m.place} ${m.id}`), here = new Set(keys), follow = atEnd || (log.at(-1)?.mine && !rows.has(keys.at(-1)));
    badge.hidden = !unread;
    badge.textContent = unread > 9 ? '9+' : unread;
    button.setAttribute('aria-label', unread ? `Chat, ${unread} new` : 'Chat');
    for (const [key, row] of rows) if (!here.has(key)) { row.remove(); rows.delete(key); }
    log.forEach((m, i) => {
      const before = log[i - 1], first = !before || before.mine || before.place !== m.place;
      if (!rows.has(keys[i])) {
        rows.set(keys[i], el('div', { class: 'msg', dataset: { place: m.place, mine: m.mine }, 'data-testid': 'chat-message' }, !m.mine && first && el('b', { class: 'msg-name' }, m.name), el('p', { dir: 'auto' }, m.text)));
        list.append(rows.get(keys[i]));
        paintColor(rows.get(keys[i]));
      }
      const row = rows.get(keys[i]), late = row.querySelector('.msg-late');
      if (m.mine && !m.sent && !late) row.append(el('span', { class: 'msg-late', 'data-testid': 'chat-late' }, 'Not sent yet'));
      if (m.sent) late?.remove();
    });
    if (follow) toEnd();
  }
  function paintColor(row) { const p = row.dataset.mine === 'true' ? session.people[session.place] : session.people[row.dataset.place]; if (p) row.style.setProperty('--c', p.color); }
  function paintPeople() {
    const others = session.people.filter((p) => p && !p.me && !p.left), gone = others.filter((p) => !p.connected);
    node.toggleAttribute('data-away', !session.partnerOnline);
    away.textContent = !others.length ? 'Nobody else is here.' : gone.length ? `${names(gone.map((p) => p.name))} ${are(gone.length)} not connected.` : '';
    for (const row of rows.values()) paintColor(row);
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
  const offs = [talk.on('chat', paint), session.on('players', paintPeople), session.on('status', paintPeople)];
  paint();
  paintPeople();
  return {
    button, node,
    destroy() { size.disconnect(); for (const off of offs) off(); document.removeEventListener('focusin', onFocus); for (const type of ['pointerdown', 'pointerup']) document.removeEventListener(type, onPress, true); },
  };
}
