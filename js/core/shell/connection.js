// Small chip that says when the two browsers are not connected. While they are, there is nothing to say and it is gone.
import { el, render } from '../dom.js';

const WORDS = { connecting: 'Connecting', waiting: 'Waiting', reconnecting: 'Reconnecting', full: 'Room full', failed: 'Not connected' };

export function connectionChip(session) {
  const node = el('span', { class: 'chip conn', role: 'status', 'data-testid': 'connection' });
  const paint = () => {
    const { phase, detail } = session.status;
    if (phase === node.dataset.phase && (detail ?? '') === node.title) return;
    node.hidden = phase === 'connected';
    node.dataset.phase = phase;
    node.dataset.tone = phase === 'failed' || phase === 'full' ? 'bad' : 'wait';
    node.title = detail ?? '';
    render(node, el('span', { class: 'conn-dot' }), el('span', { class: 'conn-text' }, WORDS[phase] ?? WORDS.connecting));
  };
  const off = session.on('status', paint);
  paint();
  return { node, destroy: off };
}
