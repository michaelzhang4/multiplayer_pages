// Small interface pieces shared by the shell and the games: toasts, dialogs and the result panel.
import { el, render } from './dom.js';

function layer(id, props = {}) {
  let node = document.getElementById(id);
  if (!node) { node = el('div', { id, ...props }); document.body.append(node); }
  return node;
}

/** Short message that goes away by itself. If one with the same `key` is still there, it says this now. */
export function toast(text, { tone = 'info', ms = 2800, key = '' } = {}) {
  const box = layer('toasts', { role: 'status', 'aria-live': 'polite' });
  const node = (key && [...box.children].find((n) => n.dataset.key === key && !n.classList.contains('leaving'))) || el('div', { class: 'toast', dataset: { tone, key }, 'data-testid': 'toast' });
  node.textContent = String(text);
  if (!node.isConnected) { while (box.children.length >= 3) box.firstChild.remove(); box.append(node); }
  clearTimeout(node.goes);
  node.goes = setTimeout(() => { node.classList.add('leaving'); setTimeout(() => node.remove(), 220); }, ms);
}

/**
 * Puts a <dialog> on the page. Esc and a click beside it close it with null.
 * While it is open, neither a key nor that click reaches the game behind it.
 * @returns {{ closed: Promise, close(value): void }}
 */
export function openDialog(dialog) {
  let close = null, pressed = false; // pressed: the current press began beside the dialog
  const closed = new Promise((resolve) => { close = (value = null) => { resolve(value); if (dialog.open) dialog.close(); dialog.remove(); }; });
  const beside = (e) => { const r = dialog.getBoundingClientRect(); return e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); };
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dialog.addEventListener('close', () => close()); // a browser may close it without asking
  dialog.addEventListener('pointerdown', (e) => { pressed = beside(e); });
  dialog.addEventListener('click', (e) => { if (pressed && beside(e)) close(); });
  dialog.addEventListener('keydown', (e) => e.stopPropagation());
  document.body.append(dialog);
  dialog.showModal();
  return { closed, close };
}

/**
 * A question or a short text. Resolves with the chosen action's value, or null when dismissed.
 * modal({ title, body: string | Node | Node[], actions: [{ label, value, primary, danger, testid }] })
 */
export function modal({ title, body = null, actions = [{ label: 'Close', value: null, primary: true }], testid = 'modal' }) {
  const parts = [body].flat().filter(Boolean).map((b) => (b instanceof Node ? b : el('p', {}, b)));
  const titleId = `dlg-${Math.round(performance.now() * 1000)}`;
  const dialog = el('dialog', { class: 'dialog', 'data-testid': testid, 'aria-labelledby': titleId },
    el('h2', { id: titleId }, title),
    el('div', { class: 'dialog-body' }, parts),
    el('div', { class: 'dialog-actions' }, actions.map((a) => el('button', {
      type: 'button', class: `btn${a.primary ? ' btn--primary' : ''}${a.danger ? ' btn--danger' : ''}`,
      'data-testid': a.testid, autofocus: a.primary, onclick: () => close(a.value),
    }, a.label))));
  const { closed, close } = openDialog(dialog);
  return closed;
}

/**
 * End-of-game panel. A game that has an element with `data-result-dock` gets the panel in there, next to its final board,
 * so nothing is covered. Everywhere else it floats, and can be folded away to look at the board and brought back.
 * @param {number} o.seats  so many lamps burn above it, one for everybody who played
 * @returns {{ set(result): void, remove(): void }}
 */
export function resultPanel(host, { onAgain, onNext, onChange, seats = 2 }) {
  const title = el('h2', { 'data-testid': 'result-title' });
  const subtitle = el('p', { class: 'result-sub' });
  const again = el('button', { type: 'button', class: 'btn btn--primary', 'data-testid': 'play-again', onclick: onAgain }, 'Play again');
  let options = null; // of the next one, when the game offers one
  const next = el('button', { type: 'button', class: 'btn', 'data-testid': 'play-next', hidden: true, onclick: () => onNext(options) });
  const actions = el('div', { class: 'result-actions' }, again, next,
    el('button', { type: 'button', class: 'btn', 'data-testid': 'change-game', onclick: onChange }, 'Change game'),
    el('button', { type: 'button', class: 'btn btn--ghost', 'data-testid': 'view-board', onclick: () => fold(true) }, 'View board'));
  const panel = el('section', { class: 'result panel', 'data-testid': 'result', 'aria-live': 'polite' }, el('div', { class: 'result-lamps', 'aria-hidden': 'true' }, Array.from({ length: seats }, (_, i) => el('i', { style: `--c: var(--p${i})` }))), title, subtitle, actions);
  const pill = el('button', { type: 'button', class: 'btn result-pill', 'data-testid': 'show-result', hidden: true, onclick: () => fold(false) });
  const dock = host.querySelector('[data-result-dock]');
  const wrap = el('div', { class: `result-wrap${dock ? ' is-docked' : ''}` }, panel, pill);
  if (dock) { panel.querySelector('[data-testid="view-board"]').hidden = true; dock.hidden = false; }
  (dock ?? host).append(wrap);

  function fold(folded) {
    panel.hidden = folded;
    pill.hidden = !folded;
    (folded ? pill : again).focus({ preventScroll: true });
  }
  return {
    set({ tone = 'neutral', title: t = 'Game over', subtitle: s = '', next: more = null } = {}) {
      wrap.dataset.tone = tone;
      render(title, String(t));
      render(subtitle, String(s ?? ''));
      subtitle.hidden = !s;
      next.hidden = !more;
      actions.classList.toggle('has-next', !!more);
      options = more?.options ?? null;
      render(next, String(more?.label ?? ''));
      render(pill, `${t} · options`);
    },
    fold,
    remove() { wrap.remove(); },
  };
}
