// The others are in the middle of a game. Whoever comes in sees at once what it is, who plays, and why there is nothing to do yet. They can chat, and are in the next one.
import { GAMES } from '../../games/registry.js';
import { el, render } from '../dom.js';
import { modal } from '../ui.js';
import { connectionChip } from './connection.js';
import { flagIcon } from './flags.js';
import { howToPlay } from './guide.js';
import { icon } from './icons.js';
import { playersOf } from './loader.js';
import { cover } from './shelf.js';
import { howMany } from './words.js';

/** @param {{ nameless: boolean }} o  somebody who has not said a name is probably one of them, in another browser */
export function createBench({ session, match, reactions, chat, nameless, onLeave }) {
  const game = GAMES.find((g) => g.id === match.game), chip = connectionChip(session);
  const head = el('header', { class: 'lobby-head' }, chip.node, el('span', { class: 'spacer' }), reactions.button, reactions.node, chat.button,
    el('button', { type: 'button', class: 'btn btn--ghost btn--small', 'data-testid': 'leave-room', onclick: onLeave }, icon('leave'), 'Leave room'));
  const title = el('h1'), players = el('ul', { class: 'bench-players' }), next = el('p', { class: 'waiting', role: 'status', 'data-testid': 'bench-next' });
  const node = el('main', { class: 'page message', 'data-testid': 'bench' }, el('div', { class: 'message-card bench panel' },
    cover(game), title, players, next,
    el('div', { class: 'message-actions' }, el('button', { type: 'button', class: 'btn', 'data-testid': 'how-to-play', onclick: () => howToPlay(match.game) }, icon('help'), 'How to play'),
      el('button', { type: 'button', class: 'btn btn--ghost', 'data-testid': 'i-play', onclick: whoAmI }, 'I am one of them'))));

  /** Their other page is still open, on another device. */
  async function whoAmI() {
    const seat = await modal({
      title: 'Who are you?', body: 'You go on here, and your other page stops.', testid: 'who-am-i',
      actions: [{ label: 'Cancel', value: null }, ...session.players.map((p) => ({ label: p.name, value: p.seat, testid: `i-am-${p.seat}` }))],
    });
    if (seat !== null) session.claimSeat(seat);
  }

  function paint() {
    const over = Boolean(session.match?.over);
    title.textContent = `They ${over ? 'have just played' : 'are playing'} ${game.name}`;
    const here = session.people.filter((p) => p?.connected).length, [, most] = playersOf(match.game);
    render(players, session.players.map((p) => el('li', { class: `bench-player${p.connected ? '' : ' away'}`, 'data-testid': `bench-${p.seat}` }, flagIcon(p.flag, p.color), el('span', { class: 'bench-name' }, p.name),
      !p.connected && (nameless || !over) && el('button', { type: 'button', class: 'btn btn--small', 'data-testid': `sit-${p.seat}`, onclick: () => session.sit(p.seat) }, nameless ? `I am ${p.name}` : 'Take this seat'))));
    next.textContent = here > most ? `This game is for ${howMany(playersOf(match.game))}. The next one can be for all of you.` : 'You are in the next one.';
  }
  const off = session.on('players', paint);
  paint();
  return { head, node, destroy() { off(); chip.destroy(); } };
}
