// Small interface pieces shared by the shell and the games: toasts, dialogs and the result panel.
import { el, render } from './dom.js';

function layer(id, props = {}) {
  let node = document.getElementById(id);
  if (!node) { node = el('div', { id, ...props }); document.body.append(node); }
  return node;
}

/** Short message that goes away by itself. */
export function toast(text, { tone = 'info', ms = 2800 } = {}) {
  const box = layer('toasts', { role: 'status', 'aria-live': 'polite' });
  const node = el('div', { class: 'toast', dataset: { tone }, 'data-testid': 'toast' }, String(text));
  while (box.children.length >= 3) box.firstChild.remove();
  box.append(node);
  setTimeout(() => { node.classList.add('leaving'); setTimeout(() => node.remove(), 220); }, ms);
}

/**
 * Dialog built on <dialog>. Resolves with the chosen action's value, or null when dismissed.
 * modal({ title, body: string | Node | Node[], actions: [{ label, value, primary, danger, testid }] })
 */
export function modal({ title, body = null, actions = [{ label: 'Close', value: null, primary: true }], testid = 'modal', wide = false }) {
  const parts = [body].flat().filter(Boolean).map((b) => (b instanceof Node ? b : el('p', {}, b)));
  const titleId = `dlg-${Math.round(performance.now() * 1000)}`;
  const dialog = el('dialog', { class: `dialog${wide ? ' dialog--wide' : ''}`, 'data-testid': testid, 'aria-labelledby': titleId },
    el('h2', { id: titleId }, title),
    el('div', { class: 'dialog-body' }, parts),
    el('div', { class: 'dialog-actions' }, actions.map((a) => el('button', {
      type: 'button', class: `btn${a.primary ? ' btn--primary' : ''}${a.danger ? ' btn--danger' : ''}`,
      'data-testid': a.testid, autofocus: a.primary, onclick: () => finish(a.value),
    }, a.label))));
  let finish = () => {};
  const done = new Promise((resolve) => {
    finish = (value) => { resolve(value); if (dialog.open) dialog.close(); dialog.remove(); };
  });
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); });
  dialog.addEventListener('pointerdown', (e) => { if (e.target === dialog) finish(null); }); // click on the backdrop
  document.body.append(dialog);
  dialog.showModal();
  done.close = () => finish(null);
  return done;
}

/** "How to play" for a game definition. */
export const rulesList = (rules = []) => el('ul', { class: 'rules' }, rules.map((r) => el('li', {}, r)));

/**
 * End-of-game panel. A game that has an element with `data-result-dock` gets the panel in there, next to its final board,
 * so nothing is covered. Everywhere else it floats, and can be folded away to look at the board and brought back.
 * @returns {{ set(result): void, remove(): void }}
 */
export function resultPanel(host, { onAgain, onChange }) {
  const title = el('h2', { 'data-testid': 'result-title' });
  const subtitle = el('p', { class: 'result-sub' });
  const again = el('button', { type: 'button', class: 'btn btn--primary', 'data-testid': 'play-again', onclick: onAgain }, 'Play again');
  const panel = el('section', { class: 'result panel', 'data-testid': 'result', 'aria-live': 'polite' }, el('div', { class: 'result-lamps', 'aria-hidden': 'true' }), title, subtitle,
    el('div', { class: 'result-actions' }, again,
      el('button', { type: 'button', class: 'btn', 'data-testid': 'change-game', onclick: onChange }, 'Change game'),
      el('button', { type: 'button', class: 'btn btn--ghost', 'data-testid': 'view-board', onclick: () => fold(true) }, 'View board')));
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
    set({ tone = 'neutral', title: t = 'Game over', subtitle: s = '' } = {}) {
      wrap.dataset.tone = tone;
      render(title, String(t));
      render(subtitle, String(s ?? ''));
      subtitle.hidden = !s;
      render(pill, `${t} · options`);
    },
    fold,
    remove() { wrap.remove(); },
  };
}
