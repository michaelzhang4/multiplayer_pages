// The room between games: who is here, the invite link, which game, its options, start.
import { APP_NAME, PALETTE } from '../../config.js';
import { GAMES, listGames } from '../../games/registry.js';
import { el, render } from '../dom.js';
import { adoptAssigned, getProfile } from '../profile.js';
import { connectionChip } from './connection.js';
import { env, roomLink } from './env.js';
import { flagIcon, flagStyles } from './flags.js';
import { howToPlay } from './guide.js';
import { icon } from './icons.js';
import { canShare, copyLink, shareLink } from './invite.js';
import { loadGame } from './loader.js';
import { optionsForm } from './options.js';
import { profileEditor } from './profile-editor.js';
import { lampScene } from './scene.js';
import { cover, gameButton } from './shelf.js';

const SLOW_MS = 12000;
const colorName = (hex) => PALETTE.find((c) => c.hex === hex)?.name ?? 'another colour';

export function createLobby({ session, code, reactions, chat, onLeave }) {
  const { seat: me, other } = session;
  const offs = [];
  const opened = Date.now();
  let shownGame = null, form = null, def = null;

  // ---- seats
  const scene = lampScene(el('h1', { class: 'wordmark wordmark--small' }, APP_NAME));
  const clash = el('p', { class: 'hint', hidden: true });
  const editor = profileEditor((profile) => session.setProfile(profile));
  const seats = [0, 1].map((i) => el('section', { class: `seat seat--${i}`, 'data-testid': `seat-${i}` }));
  render(seats[me], el('h2', {}, 'Your seat'), editor, clash);

  const table = el('div', { class: 'table waiting-first' }, seats);

  const invite = el('div', { class: 'invite' },
    el('input', { type: 'text', class: 'input link', readonly: true, value: roomLink(code), 'aria-label': 'Invite link', 'data-testid': 'invite-link', onfocus: (e) => e.target.select() }),
    el('div', { class: 'invite-actions' },
      el('button', { type: 'button', class: 'btn btn--primary btn--big', 'data-testid': 'copy-link', onclick: () => copyLink(code) }, icon('copy'), 'Copy link'),
      canShare() && el('button', { type: 'button', class: 'btn btn--big', 'data-testid': 'share-link', onclick: () => shareLink(code, APP_NAME) }, icon('share'), 'Share')),
    el('p', { class: 'waiting', role: 'status', 'data-testid': 'waiting' }));

  function paintSeats() {
    const players = session.players;
    const partner = players[other];
    const here = partner.connected;
    scene.light(players.map((p) => p.connected));
    seats.forEach((node, i) => node.classList.toggle('on', players[i].connected));
    table.classList.toggle('waiting-first', session.isHost && !here); // on phones the invite comes first

    const mine = players[me];
    if (here && adoptAssigned(mine)) editor.repaint();
    const wanted = getProfile();
    const sameColor = mine.color !== wanted.color;
    const sameFlag = !!wanted.flag && mine.flag !== wanted.flag;
    clash.hidden = !here || !(sameColor || sameFlag);
    render(clash,
      sameColor && [`${partner.name} already has ${colorName(wanted.color)}, so here you play in `, el('strong', { style: { color: mine.color } }, colorName(mine.color)), '. '],
      sameFlag && `You both picked the same flag, so yours is the ${flagStyles().find((f) => f.id === mine.flag)?.name.toLowerCase() ?? 'next one'} here.`);

    const slow = Date.now() - opened > SLOW_MS;
    if (here) {
      render(seats[other], el('h2', {}, 'Your partner'),
        el('div', { class: 'who' }, flagIcon(partner.flag, partner.color, 'flag flag--big'),
          el('div', {}, el('p', { class: 'who-name', 'data-testid': 'partner-name' }, partner.name))));
      return;
    }
    if (session.isHost) {
      const phase = session.status.phase;
      const text = phase === 'reconnecting' ? `${partner.name} dropped out. The same link brings them back.`
        : phase === 'connecting' && slow ? 'Still connecting. Check your internet connection, and keep this tab open.'
          : 'Waiting for your partner…';
      if (!seats[other].contains(invite)) render(seats[other], el('h2', {}, 'The other seat'), invite);
      render(invite.lastChild, text);
      return;
    }
    render(seats[other], el('h2', {}, 'Your partner'), el('p', { class: 'waiting', role: 'status', 'data-testid': 'waiting' }, session.status.phase === 'reconnecting' ? `${partner.name} dropped out. Waiting for them to come back.` : 'Connecting…'),
      slow && el('p', { class: 'hint' }, 'This is taking a while. Ask your partner to open the room and keep the tab open.'));
  }

  // ---- game choice
  const games = listGames(env.debug);
  const pickButtons = new Map(games.map((g) => [g.id, gameButton(g, (id) => session.pick(id))]));
  const detail = el('div', { class: 'detail' });
  const start = el('button', { type: 'button', class: 'btn btn--primary btn--big start', 'data-testid': 'start-game', onclick: () => session.start() });
  const rulesButton = el('button', { type: 'button', class: 'btn', 'data-testid': 'how-to-play', onclick: () => howToPlay(shownGame) }, icon('help'), 'How to play');

  async function openBox(id) {
    shownGame = id; def = null; form = null;
    detail.classList.remove('detail--cover');
    render(detail, el('p', { class: 'hint' }, 'Loading…'));
    let loaded = null;
    try { loaded = await loadGame(id); } catch (err) { console.error(err); }
    if (shownGame !== id) return;
    if (!loaded) {
      render(detail, el('p', { class: 'hint' }, 'This game could not be loaded.'), el('button', { type: 'button', class: 'btn', onclick: () => openBox(id) }, 'Try again'));
      return;
    }
    def = loaded;
    form = optionsForm(def.options, (values) => session.setOptions(id, values));
    form.set(session.lobby.options[id]);
    const plain = !def.options?.length; // nothing to set: the box itself lies there
    detail.classList.toggle('detail--cover', plain);
    render(detail, plain ? cover(GAMES.find((g) => g.id === id)) : form.node);
    paintGame();
  }

  function paintGame() {
    const { game, options, starting } = session.lobby;
    for (const [id, button] of pickButtons) button.setAttribute('aria-pressed', id === game);
    if (game !== shownGame) openBox(game);
    else form?.set(options[game]);
    const both = session.partnerOnline;
    start.disabled = !both || starting || !def;
    rulesButton.disabled = !def;
    render(start, starting ? 'Setting up…' : both ? 'Start game' : 'Start when you are both here');
  }

  const chip = connectionChip(session);
  const head = el('header', { class: 'lobby-head' }, chip.node, el('span', { class: 'spacer' }), reactions.button, reactions.node, chat.button,
    el('button', { type: 'button', class: 'btn btn--ghost btn--small', 'data-testid': 'leave-room', onclick: onLeave }, icon('leave'), 'Leave room'));
  const node = el('main', { class: 'page lobby', onscroll: () => head.classList.toggle('is-over', node.scrollTop > 24) },
    scene.node,
    table,
    el('section', { class: 'choose', 'aria-label': 'Choose a game' },
      el('div', { class: 'choose-list' }, el('h2', {}, 'Pick a game'), el('div', { class: 'boxes' }, [...pickButtons.values()])),
      el('div', { class: 'choose-detail panel' }, detail, el('div', { class: 'start-row' }, rulesButton, start))));

  const paint = () => { paintSeats(); paintGame(); };
  for (const type of ['players', 'status', 'lobby']) offs.push(session.on(type, paint));
  const slowTimer = setTimeout(paint, SLOW_MS + 100);
  paint();
  return { head, node, destroy() { clearTimeout(slowTimer); chip.destroy(); for (const off of offs) off(); } };
}
