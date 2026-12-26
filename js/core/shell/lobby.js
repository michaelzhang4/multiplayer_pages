// The room between games: who is here, the invite link, which game, its options, how many bots, start. Whoever wants to play alone sees only the games.
import { APP_NAME, PALETTE } from '../../config.js';
import { GAMES, listGames } from '../../games/registry.js';
import { arrange, el, render } from '../dom.js';
import { MOST } from '../people.js';
import { adoptAssigned, getProfile } from '../profile.js';
import { toast } from '../ui.js';
import { connectionChip } from './connection.js';
import { env, roomLink } from './env.js';
import { flagIcon, flagStyles } from './flags.js';
import { howToPlay } from './guide.js';
import { icon } from './icons.js';
import { canShare, copyLink, invite, shareLink } from './invite.js';
import { loadGame, peopleFor, playersOf } from './loader.js';
import { optionsForm } from './options.js';
import { profileEditor } from './profile-editor.js';
import { lampScene } from './scene.js';
import { cover, gameButton } from './shelf.js';
import { names, number } from './words.js';

const SLOW_MS = 12000;
const colorName = (hex) => PALETTE.find((c) => c.hex === hex)?.name ?? 'another colour';

/** @param {{ isSolo: () => boolean }} o  somebody plays alone: then there are only the games, and nothing asks for anybody else */
export function createLobby({ session, code, isSolo, reactions, chat, onLeave }) {
  const offs = [], opened = Date.now();
  let shownGame = null, form = null, def = null;

  // ---- who is here
  const scene = lampScene(el('h1', { class: 'wordmark wordmark--small' }, APP_NAME));
  const clash = el('p', { class: 'hint', hidden: true });
  const editor = profileEditor((profile) => session.setProfile(profile));
  const mySeat = el('section', { class: 'seat seat--mine', 'data-testid': 'my-seat' }, el('h2', {}, 'Your seat'), editor, clash);
  const others = el('section', { class: 'seat seat--others', 'aria-live': 'polite', 'data-testid': 'other-seats' });
  const table = el('div', { class: 'table waiting-first' }, mySeat, others);

  const link = el('input', { type: 'text', class: 'input link', readonly: true, value: roomLink(code), 'aria-label': 'Invite link', 'data-testid': 'invite-link', onfocus: (e) => e.target.select() });
  const copy = el('button', { type: 'button', class: 'btn btn--primary btn--big', 'data-testid': 'copy-link', onclick: () => copyLink(code) }, icon('copy'), 'Copy link');
  const share = canShare() && el('button', { type: 'button', class: 'btn btn--big', 'data-testid': 'share-link', onclick: () => shareLink(code) }, icon('share'), 'Share');
  const waiting = el('p', { class: 'waiting', role: 'status', 'data-testid': 'waiting' });
  const alone = el('div', { class: 'invite' }, link, el('div', { class: 'invite-actions' }, copy, share), waiting);
  const more = el('p', { class: 'hint' });
  const inviteMore = el('div', { class: 'invite-more' }, el('button', { type: 'button', class: 'btn btn--small', 'data-testid': 'copy-link-more', onclick: () => copyLink(code) }, icon('copy'), 'Copy link'), more);

  const person = (p, big) => el('div', { class: `who${big ? '' : ' who--small'}${p.connected ? '' : ' away'}`, 'data-testid': `person-${p.place}` }, flagIcon(p.flag, p.color, `flag ${big ? 'flag--big' : 'flag--mid'}`),
    el('p', { class: 'who-name', 'data-testid': 'partner-name' }, p.name), !p.connected && el('span', { class: 'who-away' }, 'away'));

  function paintSeats() {
    const me = session.people[session.place], all = session.people.filter((p) => p && !p.me && !p.left), here = all.filter((p) => p.connected), away = all.filter((p) => !p.connected);
    const wanted = getProfile();
    scene.light([me?.color ?? wanted.color, ...here.map((p) => p.color)]);
    mySeat.style.setProperty('--c', me?.color ?? wanted.color);
    others.style.setProperty('--c', here[0]?.color ?? 'transparent');
    table.classList.toggle('waiting-first', !here.length && !isSolo()); // on phones the invite comes first
    table.hidden = isSolo();
    for (const x of [head, node]) x.classList.toggle('is-solo', isSolo());
    leaveWord.textContent = isSolo() ? 'Leave' : 'Leave room';

    if (me && adoptAssigned(me)) editor.repaint();
    const { color, flag } = getProfile(), sameColor = me && me.color !== color, sameFlag = me && !!flag && me.flag !== flag;
    const holder = (key, value) => here.find((p) => p[key] === value)?.name ?? 'Somebody';
    clash.hidden = !here.length || !(sameColor || sameFlag);
    if (!clash.hidden) {
      render(clash, sameColor && [`${holder('color', color)} already has ${colorName(color)}, so here you play in `, el('strong', { style: { color: me.color } }, colorName(me.color)), '. '],
        sameFlag && `${holder('flag', flag)} has the same flag, so yours is the ${flagStyles().find((f) => f.id === me.flag)?.name.toLowerCase() ?? 'next one'} here.`);
    }

    const free = MOST - 1 - all.length, slow = Date.now() - opened > SLOW_MS, one = all.length === 1;
    const title = !all.length ? 'The other seats' : one ? 'Your partner' : 'The others';
    render(waiting, away.length ? `${names(away.map((p) => p.name))} dropped out. The same link brings ${one ? 'them' : 'them all'} back.`
      : session.status.old ? 'An older version of this page is open somewhere. Refresh it there to play together.'
      : session.status.phase === 'connecting' && slow ? 'Still connecting. Check your internet connection, and keep this tab open.' : 'Nobody else is here yet.');
    render(more, free > 0 && `${number(free)} more can join.`.replace(/^./, (c) => c.toUpperCase()));
    const parts = [el('h2', {}, title), all.length > 0 && el('div', { class: 'people' }, all.map((p) => person(p, one))), here.length ? free > 0 && inviteMore : alone];
    arrange(others, parts.filter(Boolean)); // the link stays selected, and a click on its button is not lost
  }

  // ---- game choice
  const games = listGames(env.debug);
  function pick(id) {
    if (session.fits(id) > 0) { toast(`${GAMES.find((g) => g.id === id).name} is for ${number(playersOf(id)[1])}.`); return; }
    session.pick(id);
  }
  const pickButtons = new Map(games.map((g) => [g.id, gameButton(g, pick)])), boxes = el('div', { class: 'boxes' }, [...pickButtons.values()]);
  /** While some are closed, the open ones stand first: on a phone one would have to look for them. */
  function sortBoxes() {
    const isClosed = (b) => b.classList.contains('is-closed'), all = [...pickButtons.values()], wanted = [...all.filter((b) => !isClosed(b)), ...all.filter(isClosed)];
    if (wanted.every((b, i) => boxes.children[i] === b)) return;
    const was = wanted.map((b) => b.getBoundingClientRect());
    arrange(boxes, wanted);
    if (!node?.isConnected || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    wanted.forEach((b, i) => {
      const now = b.getBoundingClientRect(), x = was[i].x - now.x, y = was[i].y - now.y;
      if (x || y) b.animate([{ translate: `${x}px ${y}px` }, { translate: '0 0' }], { duration: 380, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    });
  }
  const detail = el('div', { class: 'detail' });
  const start = el('button', { type: 'button', class: 'btn btn--primary btn--big start', 'data-testid': 'start-game', onclick: () => session.start() });
  const botsForm = optionsForm([{ key: 'bots', label: 'Bots', type: 'select', default: '0', choices: Array.from({ length: MOST }, (_, i) => ({ value: String(i), label: String(i || 'None') })) }], ({ bots }) => session.setBots(session.lobby.game, Number(bots)));
  const botsRow = el('div', { class: 'bots' }, botsForm.node), botsButtons = [...botsRow.querySelectorAll('button')];
  /** How many bots sit down with us. It looks like an option of the game. Only what fits is offered, and if there is no choice there is nothing. The buttons stay the same ones. */
  function paintBots(game) {
    const { n, least, most } = session.bots(game);
    botsRow.hidden = least === most;
    botsButtons.forEach((b, i) => { b.hidden = i < least || i > most; });
    botsForm.set({ bots: String(n) });
  }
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
    render(detail, plain ? cover(GAMES.find((g) => g.id === id)) : form.node, botsRow);
    paintGame();
  }

  function paintGame() {
    const { game, options, starting } = session.lobby, fits = game ? session.fits(game) : -1, [min, most] = playersOf(game);
    for (const [id, button] of pickButtons) {
      const closed = session.fits(id) > 0;
      button.hidden = isSolo() && id !== game && peopleFor(id)[0] > 1; // while somebody waits for a friend they can choose what the two will play
      button.setAttribute('aria-pressed', id === game);
      button.classList.toggle('is-closed', closed);
      if (closed) button.setAttribute('aria-disabled', true); else button.removeAttribute('aria-disabled');
    }
    sortBoxes();
    if (game !== shownGame) openBox(game);
    else form?.set(options[game]);
    if (game) paintBots(game);
    const { n, least, most: extra } = session.bots(game), only = n > 0 && least === extra; // there is no choice, so the button says it
    start.disabled = fits !== 0 || starting || !def;
    rulesButton.disabled = !def;
    render(start, starting ? 'Setting up…' : isSolo() && !only ? 'Start game' : fits > 0 ? `This one is for ${number(most)}` : fits === 0 ? (only ? `Play against ${n > 1 ? `${number(n)} bots` : 'a bot'}` : 'Start game') : most === 2 ? 'Start when you are both here' : min > 2 ? `Start when ${number(min)} are here` : 'Start when somebody is here');
  }

  const chip = connectionChip(session);
  const leaveWord = el('span'), inviteButton = el('button', { type: 'button', class: 'btn btn--ghost btn--small lobby-invite', 'data-testid': 'invite', onclick: () => invite(code) }, icon('share'), 'Invite');
  const head = el('header', { class: 'lobby-head' }, chip.node, el('span', { class: 'spacer' }), reactions.button, reactions.node, chat.button, inviteButton,
    el('button', { type: 'button', class: 'btn btn--ghost btn--small', 'data-testid': 'leave-room', onclick: onLeave }, icon('leave'), leaveWord));
  const node = el('main', { class: 'page lobby', onscroll: () => head.classList.toggle('is-over', node.scrollTop > 24) },
    scene.node,
    table,
    el('section', { class: 'choose', 'aria-label': 'Choose a game' },
      el('div', { class: 'choose-list' }, el('h2', {}, 'Pick a game'), boxes),
      el('div', { class: 'choose-detail panel' }, detail, el('div', { class: 'start-row' }, rulesButton, start))));

  const paint = () => { paintSeats(); paintGame(); };
  for (const type of ['players', 'status', 'lobby']) offs.push(session.on(type, paint));
  const slowTimer = setTimeout(paint, SLOW_MS + 100);
  paint();
  /** Is the name of whoever sits there on the screen right now? The bar with the button may lie over it. */
  function shows(place) {
    const row = others.querySelector(`[data-testid="person-${place}"]`)?.getBoundingClientRect(), top = head.getBoundingClientRect().bottom, bar = start.parentElement.getBoundingClientRect();
    if (!row) return false;
    const y = row.y + row.height / 2;
    return y > top && y < innerHeight && !(y > bar.top && row.x < bar.right && row.right > bar.x && getComputedStyle(start.parentElement).position === 'sticky');
  }
  return { head, node, shows, destroy() { clearTimeout(slowTimer); chip.destroy(); for (const off of offs) off(); } };
}
