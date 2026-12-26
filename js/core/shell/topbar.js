// Slim bar over a running game. It is the one place that says who is who. A game adds what matters about a player by
// dispatching a bubbling `mp:seat` event from its root: detail = { seat, mark: 'alive' | 'ghost' | 'turn' | null, label }.
import { el, render } from '../dom.js';
import { MOST } from '../people.js';
import { connectionChip } from './connection.js';
import { flagIcon } from './flags.js';
import { icon } from './icons.js';
import { isMuted, setMuted, whenSoundReady } from './sound.js';

const MARKS = { alive: 'heart', ghost: 'ghost', turn: 'turn' };

/** @param {{ isSolo: () => boolean }} o  somebody plays alone, and has never heard of a room */
export function createTopbar({ session, isSolo, reactions, chat, onHelp, onInvite, onRestart, onLobby, onLeave }) {
  const many = session.players.length > 2, { id } = session.match;
  const tags = session.players.map((_, i) => el('span', { class: `tag tag--${i}`, 'data-testid': `player-${i}` }));
  const marks = tags.map(() => ({ label: '' })), rows = tags.map((_, i) => el('li', { 'data-testid': `who-${i}` }));
  tags[session.seat].classList.add('is-me');
  // With three or four a narrow window has room for the flags only, or for a part of the names. Whoever touches them, or points at them, gets all of it.
  const who = el('ul', { class: 'who-list panel', 'data-testid': 'who-is-who', hidden: true });
  const showWho = (on) => { who.hidden = !on; duo.setAttribute('aria-expanded', on); };
  const isCut = () => tags.some((tag) => { const name = tag.querySelector('.tag-name'); return !name.offsetWidth || name.scrollWidth > name.clientWidth; });
  const duo = !many ? el('div', { class: 'duo' }, tags) : el('button', {
    type: 'button', class: 'duo duo--many', 'aria-expanded': 'false', 'aria-label': 'Who is who', 'data-testid': 'who', onclick: (e) => { if (e.detail === 0 || !matchMedia('(hover: hover)').matches) showWho(who.hidden); },
    onpointerenter: (e) => { if (e.pointerType === 'mouse' && isCut()) showWho(true); }, onpointerleave: (e) => { if (e.pointerType === 'mouse') showWho(false); },
  }, tags);

  const paintPlayers = () => session.match?.id === id && session.players.forEach((p, i) => { // those of the next match come a moment before this bar goes
    const { mark, label } = marks[i];
    tags[i].classList.toggle('away', !p.connected);
    tags[i].dataset.mark = mark ?? '';
    if (!many) tags[i].title = p.connected ? `${p.name}${label ? `: ${label}` : ''}` : `${p.name} is not connected`;
    else render(rows[i], flagIcon(p.flag, p.color), el('span', { class: 'who-list-name' }, p.name), i === session.seat && el('span', { class: 'tag-you' }, 'you'), el('span', { class: 'who-list-says' }, p.left ? 'left' : !p.connected ? 'not connected' : mark ? label : ''));
    render(tags[i], flagIcon(p.flag, p.color), el('span', { class: 'tag-says' }, el('span', { class: 'tag-name' }, p.name), i === session.seat && el('span', { class: 'tag-you' }, 'you'),
      mark && el('span', { class: 'tag-mark', role: 'img', 'aria-label': label ?? mark }, MARKS[mark] && icon(MARKS[mark])),
      !p.connected && el('span', { class: 'tag-away' }, 'away')));
  });
  const onMark = (e) => {
    const { seat, mark = null, label = '' } = e.detail ?? {};
    if (!marks[seat] || (marks[seat].mark === mark && marks[seat].label === label)) return;
    marks[seat] = { mark, label };
    paintPlayers();
  };
  document.addEventListener('mp:seat', onMark);

  const close = () => { tools.classList.remove('open'); more.setAttribute('aria-expanded', false); };
  const label = (button, name, words) => { if (button.title === words) return; button.title = words; button.setAttribute('aria-label', words); render(button, icon(name), el('span', { class: 'tool-label' }, words)); };
  const tool = (name, words, testid, onclick) => { const button = el('button', { type: 'button', class: 'icon-btn tool', 'data-testid': testid, onclick: () => { close(); onclick(); } }); label(button, name, words); return button; };

  const soundButton = tool('sound', 'Sound', 'toggle-sound', () => { setMuted(!isMuted()); paintSound(); });
  const inviteButton = tool('share', 'Invite', 'invite', onInvite), leaveButton = tool('leave', 'Leave room', 'leave-room', onLeave);
  const paintSound = () => label(soundButton, isMuted() ? 'muted' : 'sound', isMuted() ? 'Turn sound on' : 'Turn sound off');
  whenSoundReady(paintSound);

  const tools = el('div', { class: 'tools', 'data-testid': 'tools' },
    tool('help', 'How to play', 'how-to-play', onHelp), soundButton, inviteButton, tool('restart', 'Restart', 'restart', onRestart), tool('games', 'Change game', 'to-lobby', onLobby), leaveButton);
  const more = el('button', { type: 'button', class: 'icon-btn more', title: 'Menu', 'aria-label': 'Menu', 'aria-expanded': 'false', 'data-testid': 'menu', onclick: () => {
    const open = !tools.classList.contains('open'); close(); tools.classList.toggle('open', open); more.setAttribute('aria-expanded', open);
  } }, icon('more'));

  const chip = connectionChip(session);
  render(who, rows);
  const node = el('header', { class: 'topbar' }, duo, many && who, chip.node, el('span', { class: 'spacer' }), reactions.button, reactions.node, chat.button, more, tools);

  const outside = (e) => { if (!tools.contains(e.target) && !more.contains(e.target)) close(); if (!duo.contains(e.target)) showWho(false); };
  const escape = (e) => { if (e.key === 'Escape') { close(); showWho(false); } };
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('keydown', escape);
  function paintRoom() {
    node.classList.toggle('is-solo', session.people.every((p) => !p || p.me)); // nobody else has been here yet
    label(leaveButton, 'leave', isSolo() ? 'Leave' : 'Leave room');
    inviteButton.hidden = session.people.filter((p) => p && !p.left).length >= MOST;
  }
  const offs = [session.on('table', paintPlayers), session.on('players', paintRoom)];
  paintPlayers();
  paintRoom();
  paintSound();
  return { node, destroy() { for (const off of offs) off(); chip.destroy(); document.removeEventListener('mp:seat', onMark); document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', escape); } };
}
