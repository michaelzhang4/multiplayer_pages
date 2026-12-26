// The others are in the middle of a game. Whoever comes in sees at once what it is, who plays, and why there is nothing to do yet. They can chat, and are in the next one.
// Or they take the seat of a bot. A friend who has never been here can say their name, but nobody has to.
import { GAMES } from '../../games/registry.js';
import { arrange, el, render } from '../dom.js';
import { adoptAssigned, getWish } from '../profile.js';
import { modal } from '../ui.js';
import { connectionChip } from './connection.js';
import { flagIcon } from './flags.js';
import { howToPlay } from './guide.js';
import { icon } from './icons.js';
import { playersOf } from './loader.js';
import { nameField } from './profile-editor.js';
import { cover } from './shelf.js';
import { howMany } from './words.js';

/** @param {{ field?: HTMLElement }} o  the one for the name from the bench before, if the others have only begun their next match: perhaps somebody is typing in it */
export function createBench({ session, match, reactions, chat, field, onLeave }) {
  const game = GAMES.find((g) => g.id === match.game), chip = connectionChip(session);
  const head = el('header', { class: 'lobby-head' }, chip.node, el('span', { class: 'spacer' }), reactions.button, reactions.node, chat.button,
    el('button', { type: 'button', class: 'btn btn--ghost btn--small', 'data-testid': 'leave-room', onclick: onLeave }, icon('leave'), 'Leave room'));
  const people = () => session.players.filter((p) => !p.bot), only = () => (people().length === 1 ? people()[0].name : null);
  const it = el('button', { type: 'button', class: 'btn btn--ghost', 'data-testid': 'i-play', onclick: whoAmI }), title = el('h1'), players = el('ul', { class: 'bench-players' }), next = el('p', { class: 'waiting', role: 'status', 'data-testid': 'bench-next' });
  const name = field ?? (!getWish().name && nameField((profile) => { session.setProfile(profile); paint(); }));
  const rows = session.players.map((_, seat) => ({ // made once: a button must not go away under a finger because something else has changed
    name: el('span', { class: 'bench-name' }), sit: el('button', { type: 'button', class: 'btn btn--small', 'data-testid': `sit-${seat}`, onclick: () => session.sit(seat) }), node: el('li', { class: 'bench-player', 'data-testid': `bench-${seat}` }),
  }));
  const node = el('main', { class: 'page message', 'data-testid': 'bench' }, el('div', { class: 'message-card bench panel' },
    cover(game), title, players, name, next,
    el('div', { class: 'message-actions' }, el('button', { type: 'button', class: 'btn', 'data-testid': 'how-to-play', onclick: () => howToPlay(match.game) }, icon('help'), 'How to play'), it)));

  /** Their other page is still open, on another device. */
  async function whoAmI() {
    const seat = await modal({
      title: 'Who are you?', body: 'You go on here, and your other page stops.', testid: 'who-am-i',
      actions: [{ label: 'Cancel', value: null }, ...people().map((p) => ({ label: p.name, value: p.seat, testid: `i-am-${p.seat}` }))],
    });
    if (seat !== null) session.claimSeat(seat);
  }

  function paint() {
    if (session.match?.id !== match.id) return; // the next one is about to begin, and there may be more people in it
    const over = Boolean(session.match?.over), me = session.people[session.place], nameless = !getWish().name; // who has not said a name is perhaps one of them, in another browser
    if (me) adoptAssigned(me); // a name is kept together with the colour
    title.textContent = only() ? `${only()} ${over ? 'has just played' : 'is playing'} ${game.name}` : `They ${over ? 'have just played' : 'are playing'} ${game.name}`;
    it.textContent = only() ? `I am ${only()}` : 'I am one of them'; // somebody else may take the seat of a bot
    const here = session.people.filter((p) => p?.connected).length, [, most] = playersOf(match.game);
    session.players.forEach((p, seat) => {
      const { name, sit, node } = rows[seat];
      node.classList.toggle('away', !p.connected);
      name.textContent = p.name;
      sit.textContent = nameless && !p.bot ? `I am ${p.name}` : 'Take this seat';
      sit.hidden = p.bot ? over : p.connected || (over && !nameless);
      arrange(node, [flagIcon(p.flag, p.color), name, sit]);
    });
    next.textContent = here > most ? `This game is for ${howMany(playersOf(match.game))}. The next one can be for all of you.` : 'You are in the next one.';
  }
  render(players, rows.map((r) => r.node));
  const off = session.on('players', paint);
  paint();
  return { head, node, field: name, destroy() { off(); chip.destroy(); } };
}
