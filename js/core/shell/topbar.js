// Slim bar over a running game. It is the one place that says who is who. A game adds what matters about a player by
// dispatching a bubbling `mp:seat` event from its root: detail = { seat, mark: 'alive' | 'ghost' | 'turn' | null, label }.
import { el, render } from '../dom.js';
import { connectionChip } from './connection.js';
import { flagIcon } from './flags.js';
import { icon } from './icons.js';
import { reactionBar } from './reactions.js';
import { isMuted, setMuted, whenSoundReady } from './sound.js';

const MARKS = { alive: 'heart', ghost: 'ghost', turn: 'turn' };

export function createTopbar({ session, onHelp, onRestart, onLobby, onLeave }) {
  const tags = [0, 1].map((i) => el('span', { class: `tag tag--${i}`, 'data-testid': `player-${i}` }));
  const marks = [{}, {}];
  tags[session.seat].classList.add('is-me');
  const paintPlayers = () => session.players.forEach((p, i) => {
    const { mark, label } = marks[i];
    tags[i].classList.toggle('away', !p.connected);
    tags[i].dataset.mark = mark ?? '';
    tags[i].title = p.connected ? `${p.name}${label ? `: ${label}` : ''}` : `${p.name} is not connected`;
    render(tags[i], flagIcon(p.flag, p.color), el('span', { class: 'tag-name' }, p.name), i === session.seat && el('span', { class: 'tag-you' }, 'you'),
      mark && el('span', { class: 'tag-mark', role: 'img', 'aria-label': label ?? mark }, MARKS[mark] && icon(MARKS[mark])),
      !p.connected && el('span', { class: 'tag-away' }, 'away'));
  });
  const onMark = (e) => {
    const { seat, mark = null, label = '' } = e.detail ?? {};
    if (!marks[seat] || (marks[seat].mark === mark && marks[seat].label === label)) return;
    marks[seat] = { mark, label };
    paintPlayers();
  };
  document.addEventListener('mp:seat', onMark);

  const close = () => { reactions.hidden = true; smile.setAttribute('aria-expanded', false); tools.classList.remove('open'); more.setAttribute('aria-expanded', false); };
  const tool = (name, label, testid, onclick) => el('button', { type: 'button', class: 'icon-btn tool', title: label, 'aria-label': label, 'data-testid': testid, onclick: () => { close(); onclick(); } }, icon(name), el('span', { class: 'tool-label' }, label));

  const reactions = reactionBar(session);
  const smile = el('button', { type: 'button', class: 'icon-btn', title: 'React', 'aria-label': 'React', 'aria-expanded': 'false', 'data-testid': 'react', onclick: () => {
    const open = reactions.hidden; close(); reactions.hidden = !open; smile.setAttribute('aria-expanded', open);
  } }, icon('smile'));

  const soundButton = tool('sound', 'Sound', 'toggle-sound', () => { setMuted(!isMuted()); paintSound(); });
  const paintSound = () => {
    const label = isMuted() ? 'Turn sound on' : 'Turn sound off';
    soundButton.title = label;
    soundButton.setAttribute('aria-label', label);
    render(soundButton, icon(isMuted() ? 'muted' : 'sound'), el('span', { class: 'tool-label' }, label));
  };
  whenSoundReady(paintSound);

  const tools = el('div', { class: 'tools', 'data-testid': 'tools' },
    tool('help', 'How to play', 'how-to-play', onHelp), soundButton,
    tool('restart', 'Restart', 'restart', onRestart), tool('games', 'Change game', 'to-lobby', onLobby), tool('leave', 'Leave room', 'leave-room', onLeave));
  const more = el('button', { type: 'button', class: 'icon-btn more', title: 'Menu', 'aria-label': 'Menu', 'aria-expanded': 'false', 'data-testid': 'menu', onclick: () => {
    const open = !tools.classList.contains('open'); close(); tools.classList.toggle('open', open); more.setAttribute('aria-expanded', open);
  } }, icon('more'));

  const chip = connectionChip(session);
  const node = el('header', { class: 'topbar' }, el('div', { class: 'duo' }, tags), chip.node, el('span', { class: 'spacer' }), smile, more, tools, reactions);

  const outside = (e) => { if (!node.contains(e.target)) close(); };
  const escape = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('keydown', escape);
  const off = session.on('players', paintPlayers);
  paintPlayers();
  paintSound();
  return { node, destroy() { off(); chip.destroy(); document.removeEventListener('mp:seat', onMark); document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', escape); } };
}
