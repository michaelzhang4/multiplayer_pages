// Small chip that says how the two browsers are connected.
import { el, render } from '../dom.js';

const PATHS = { p2p: 'Direct', relay: 'Relay', local: 'Local' };

export function connectionLabel({ phase, path, rtt }) {
  if (phase === 'connected') return { tone: 'ok', text: PATHS[path] ?? 'Connected', ms: Number.isFinite(rtt) ? `${Math.round(rtt)} ms` : '' };
  const text = { connecting: 'Connecting', waiting: 'Waiting', reconnecting: 'Reconnecting', full: 'Room full', failed: 'Not connected' }[phase] ?? 'Connecting';
  return { tone: phase === 'failed' || phase === 'full' ? 'bad' : 'wait', text, ms: '' };
}

export function connectionChip(session) {
  const node = el('span', { class: 'chip conn', role: 'status', 'data-testid': 'connection' });
  const paint = () => {
    const s = session.status;
    const { tone, text, ms } = connectionLabel(s);
    node.dataset.tone = tone;
    node.dataset.phase = s.phase;
    node.dataset.path = s.path ?? '';
    node.title = s.detail ?? '';
    render(node, el('span', { class: 'conn-dot' }), el('span', { class: 'conn-text' }, text), ms && el('span', { class: 'conn-ms' }, ms));
  };
  const off = session.on('status', paint);
  paint();
  return { node, destroy: off };
}
