// Small chip that says when the browsers are not connected. While they are, or if the match needs nobody else, there is nothing to say and it is gone.
import { el, render } from '../dom.js';

const WORDS = { connecting: 'Connecting', waiting: 'Waiting', reconnecting: 'Reconnecting', full: 'Room full', failed: 'Not connected' };

export function connectionChip(session) {
  const node = el('span', { class: 'chip conn', role: 'status', 'data-testid': 'connection' });
  const paint = () => {
    const { phase, detail } = session.status;
    node.hidden = phase === 'connected' || (session.seat !== null && !session.players.some((p) => !p.me && !p.bot && !p.passed));
    if (phase === node.dataset.phase && (detail ?? '') === node.title) return;
    node.dataset.phase = phase;
    node.dataset.tone = phase === 'failed' || phase === 'full' ? 'bad' : 'wait';
    node.title = detail ?? '';
    render(node, el('span', { class: 'conn-dot' }), el('span', { class: 'conn-text' }, WORDS[phase] ?? WORDS.connecting));
  };
  const offs = [session.on('status', paint), session.on('players', paint)];
  paint();
  return { node, destroy() { for (const off of offs) off(); } };
}
