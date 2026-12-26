// One room from connecting to leaving: transport, session, and which screen is on (lobby, game or a message).
import { PALETTE } from '../../config.js';
import { GAMES } from '../../games/registry.js';
import { el, render } from '../dom.js';
import { getProfile } from '../profile.js';
import { claimOf } from '../copies.js';
import { createSession } from '../session.js';
import { createTalk } from '../talk.js';
import { modal, toast } from '../ui.js';
import { createAttention } from './attention.js';
import { createChat } from './chat.js';
import { env, goTo, reloadFresh } from './env.js';
import { flagsReady, flagStyles } from './flags.js';
import { runMatch } from './game.js';
import { howToPlay } from './guide.js';
import { createRoom } from './home.js';
import { forgetRoom, identify, rememberFriend } from './identity.js';
import { copyLink } from './invite.js';
import { loadGame } from './loader.js';
import { createLobby } from './lobby.js';
import { createReactions, float } from './reactions.js';
import { play } from './sound.js';
import { local, tab } from './storage.js';
import { createTopbar } from './topbar.js';

const AWAY_BANNER_MS = 1500;
const DECIDE_MS = 700; // a button that takes somebody's place does not count before: perhaps the click was meant for what has just been there

function messageScreen(title, text, actions) {
  const since = performance.now(), press = (a) => (e) => { if (!a.decide || performance.now() - since > DECIDE_MS) a.run(e); };
  return el('main', { class: 'page message', 'data-testid': 'message' },
    el('div', { class: 'message-card panel' }, el('h1', {}, title), el('p', {}, text),
      el('div', { class: 'message-actions' }, actions.map((a, i) => el('button', { type: 'button', class: `btn${a.primary ?? i === 0 ? ' btn--primary' : ''}`, 'data-testid': a.testid, onclick: press(a) }, a.label)))));
}

/** `as`: the pages have settled who leads here. `byHand`: the player has, with "Play here", and `after` is when the other page was born. */
export async function openRoom(app, code, { signal, reopen, as = null, byHand = false, after = 0 }) {
  if (!as) render(app, messageScreen('Opening the room…', 'One moment.', []));
  const { role, clientId, home, floor, release, lost } = await identify(code, as);
  await flagsReady;
  if (signal.aborted) return release();

  let transport;
  try {
    const { createTransport } = await import(env.net === 'local' ? '../net/local.js' : '../net/index.js');
    if (signal.aborted) return release(); // the player went elsewhere meanwhile
    transport = createTransport({ room: code, role, clientId, mode: env.net, lag: env.lag, home, byHand, after,
      claim: () => (role === 'host' ? session.stamp : claimOf(local, code)), names: () => session.players.map((p) => p.name) });
  } catch (err) {
    console.error(err);
    release();
    if (!signal.aborted) render(app, messageScreen('The connection could not start', 'Check your internet connection and try again.', [{ label: 'Try again', testid: 'retry', run: () => reopen() }, { label: 'Go home', testid: 'go-home', run: () => goTo(null) }]));
    return undefined;
  }

  const session = createSession({
    transport, role, room: code, profile: getProfile(), loadGame, palette: PALETTE.map((c) => c.hex), flags: flagStyles().map((f) => f.id),
    gameIds: GAMES.map((g) => g.id), storage: local, seed: env.seed, home, floor,
  });
  const talk = createTalk({ session, storage: tab });
  const debug = { session, transport, talk, api: null, state: null };
  if (env.debug) window.__mp = debug;

  let screen = null;   // { destroy }
  let running = null;  // match in progress: { api, destroy, banner, prompt }
  let closed = false;  // the host ended the room, or another page has my place for good
  let outdated = false; // the two pages run different versions of the site
  let bannerTimer = 0;
  const attention = createAttention();
  const partner = () => session.players[session.other];

  // The screens change, what is said stays: these three live as long as the room.
  const reactions = createReactions(talk), chat = createChat({ session, talk });
  const view = el('div', { class: 'screen' }), floats = el('div', { class: 'floats' });
  const root = el('div', { class: 'room' }, view, floats, chat.node);
  render(app, root);

  // ---- screens

  function show(build) {
    screen?.destroy?.();
    screen = null;
    reactions.close();
    screen = build();
    root.dataset.screen = screen.kind;
  }

  const showMessage = (title, text, actions) => show(() => { render(view, messageScreen(title, text, actions)); return { kind: 'message' }; });

  const showLobby = () => show(() => {
    const lobby = createLobby({ session, code, reactions, chat, onLeave: leave });
    render(view, lobby.head, lobby.node);
    return { kind: 'lobby', destroy: lobby.destroy };
  });

  const showMatch = (match) => show(() => {
    const bar = createTopbar({ session, reactions, chat, onHelp: () => howToPlay(match.game), onRestart: restart, onLobby: () => running?.api.lobby(), onLeave: leave });
    const banner = el('div', { class: 'banner', role: 'status', 'data-testid': 'partner-away', hidden: true });
    const prompt = el('div', { class: 'prompt panel', role: 'alertdialog', 'aria-label': 'Restart?', 'data-testid': 'ask', hidden: true });
    const board = el('div', { class: 'game-root', dataset: { game: match.game } });
    render(view, bar.node, banner, el('main', { class: 'stage' }, board, prompt));
    // Whose turn it is comes from the game (`mp:seat`). What the first paint says is no news, so it makes no sound.
    let quiet = false;
    board.addEventListener('mp:seat', (e) => { if (e.detail?.seat === session.seat) attention.turn(e.detail.mark === 'turn', quiet); });
    const run = runMatch({ root: board, session, match, onState: (s, info) => { debug.state = s; quiet = info.initial; queueMicrotask(() => { quiet = false; }); } });
    running = { ...run, banner, prompt };
    debug.api = run.api;
    paintBanner();
    return { kind: 'match', destroy() { run.destroy(); bar.destroy(); attention.turn(false); clearTimeout(bannerTimer); running = null; debug.api = null; debug.state = null; } };
  });

  /** Back to the lobby or the game after a message took the screen. */
  function showCurrent() {
    if (!session.match) return showLobby();
    showMatch(session.match);
    return session.repaint(); // the view was just built and has not seen the state yet
  }

  // ---- actions

  async function restart() {
    if (!session.match) return;
    if (!session.match.over) {
      const yes = await modal({
        title: 'Restart this game?', body: `${partner().name} has to agree before a new one is set up.`,
        actions: [{ label: 'Keep playing', value: false }, { label: 'Ask to restart', value: true, primary: true, testid: 'confirm-restart' }],
      });
      if (!yes) return;
    }
    running?.api.rematch();
  }

  async function leave() {
    if (partner().connected || session.match) {
      const yes = await modal({
        title: 'Leave the room?', body: session.isHost ? 'You made this room, so leaving closes it for both of you.' : 'You can come back with the same link while the room is open.',
        actions: [{ label: 'Stay', value: false }, { label: 'Leave room', value: true, danger: true, testid: 'confirm-leave' }],
      });
      if (!yes) return;
    }
    session.leave();
    talk.forget();
    forgetRoom(code, session.isHost ? session.stamp : 0);
    release();
    goTo(null);
  }

  // ---- notices

  function paintBanner() {
    clearTimeout(bannerTimer);
    if (!running) return;
    if (partner().connected) { running.banner.hidden = true; return; }
    bannerTimer = setTimeout(() => {
      if (!running || partner().connected) return;
      render(running.banner, el('span', {}, `${partner().name} is not connected. The game stays as it is.`),
        el('button', { type: 'button', class: 'btn btn--small', 'data-testid': 'banner-copy', onclick: () => copyLink(code) }, 'Copy link again'));
      running.banner.hidden = false;
    }, AWAY_BANNER_MS);
  }

  session.on('version', () => {
    outdated = true;
    showMessage('Refresh to play together', 'You and your partner have different versions of this page. Both of you, press Refresh.', [
      { label: 'Refresh', testid: 'refresh', run: (e) => { e.currentTarget.disabled = true; reloadFresh(); } }, { label: 'Go home', testid: 'go-home', run: () => goTo(null) }]);
  });
  session.on('joined', () => {
    if (outdated) { outdated = false; showCurrent(); } // the partner has refreshed and we match again
    const text = `${partner().name} is here`;
    attention.note(text);
    play('turn');
    if (screen?.kind !== 'match') toast(text, { tone: 'good' });
    if (session.isHost && env.auto && !session.match) {
      session.pick(env.auto);
      if (env.opts) session.setOptions(env.auto, env.opts);
      session.start();
    }
  });
  session.on('left', () => {
    if (!session.isHost) {
      closed = true;
      talk.forget();
      forgetRoom(code);
      session.close();
      release();
      showMessage(`${partner().name} closed the room`, 'Thanks for playing. You can make a new room and send the link back.', [
        { label: 'Make a room', testid: 'create-room', run: createRoom }, { label: 'Go home', testid: 'go-home', run: () => goTo(null) }]);
      return;
    }
    toast(`${partner().name} left the room`);
  });
  session.on('match', (match) => {
    if (closed || outdated || session.status.phase === 'full') return; // a message stands: a stored match that is on the table only now must not hide it
    if (match) showMatch(match); else showLobby();
  });
  session.on('ask', (ask) => {
    if (!running) return;
    const { prompt } = running;
    prompt.hidden = !ask;
    if (!ask) return;
    const answer = (yes) => { prompt.hidden = true; session.answer(yes); };
    render(prompt, el('p', {}, `${partner().name} wants to restart.`), el('div', { class: 'prompt-actions' },
      el('button', { type: 'button', class: 'btn btn--small', 'data-testid': 'ask-no', onclick: () => answer(false) }, 'Keep playing'),
      el('button', { type: 'button', class: 'btn btn--primary btn--small', 'data-testid': 'ask-yes', onclick: () => answer(true) }, 'Restart')));
    play('turn');
  });
  session.on('answer', ({ yes }) => { if (!yes) toast(`${partner().name} wants to keep playing`); });
  session.on('notice', ({ kind, retry }) => {
    if (kind !== 'load-failed') return;
    toast('The game could not be loaded. Check your connection.', { tone: 'bad', ms: 5000 });
    if (retry) setTimeout(() => session.resync(), 3000);
  });
  for (const type of ['react', 'sticker']) talk.on(type, ({ seat, ...what }) => { if (screen?.kind !== 'message' && float(floats, session.players[seat], what)) play('pop'); });
  talk.on('chat', ({ news }) => { if (news) { attention.note(`${partner().name} wrote`); play('pop'); } });

  // ---- colours and connection

  function paintColors() {
    const root = document.documentElement.style;
    const [a, b] = session.players;
    root.setProperty('--p0', a.color);
    root.setProperty('--p1', b.color);
    root.setProperty('--me', session.players[session.seat].color);
    root.setProperty('--partner', partner().color);
  }
  session.on('players', () => { paintColors(); paintBanner(); });

  session.on('status', (s) => {
    if (closed) return;
    if (s.phase === 'full' && s.moved === 'browser' && role === 'guest') {
      stop('in another browser', s.at);
    } else if (s.phase === 'full' && s.moved) {
      moved(`in another ${s.moved}`, s.at);
    } else if (s.phase === 'full') {
      const [host, guest] = s.names ?? [], me = (name, as) => ({ label: `I am ${name}`, testid: `i-am-${as}`, primary: false, decide: true, run: () => reopen({ as, byHand: true, after: s.at }) });
      showMessage('This room is full', guest ? `${host} and ${guest} are playing here. Are you one of them?` : 'Two people are already playing here.', [
        ...(guest ? [me(host, 'host'), me(guest, 'guest')] : []), { label: 'Go home', testid: 'go-home', primary: true, run: () => goTo(null) }]);
    } else if (outdated) {
      // Keep that message until the partner is back with the same version.
    } else if (s.phase === 'failed' && !session.match) { // a running game stays on screen, with a note that the partner is away
      showMessage('Could not connect', s.detail || 'Your browsers could not reach each other.', [
        { label: 'Try again', testid: 'retry', run: () => reopen() }, { label: 'Go home', testid: 'go-home', run: () => goTo(null) }]);
    } else if (screen?.kind === 'message') showCurrent();
  });

  // ---- another page of this room

  /** This page has lost its place: the game goes on in a newer tab, or in the browser that leads now. */
  function moved(where, since = 0) {
    showMessage(`This game is open ${where}`, 'It goes on there.', [
      { label: 'Play here', testid: 'play-here', run: () => reopen({ as: role, byHand: true, after: since }) }, { label: 'Go home', testid: 'go-home', run: () => goTo(null) }]);
  }
  /** The same, and this page does not wait until it gets its place back. */
  function stop(where, since) {
    if (closed) return;
    closed = true;
    session.close({ save: false });
    moved(where, since);
  }
  lost(() => stop('in another tab'));
  if (!env.role) {
    transport.on('lead', () => { if (!closed) reopen({ as: 'host' }); }); // nobody leads: somebody has to
    transport.on('yield', () => { if (!closed) reopen({ as: 'guest' }); }); // the one who leads is alone and waits for me
    transport.on('peer', ({ own }) => { if (role === 'host' && !own) rememberFriend(code); });
  }

  paintColors();
  if (!session.match) showLobby();

  return {
    close() {
      screen?.destroy?.();
      reactions.close();
      chat.destroy();
      talk.close();
      attention.destroy();
      session.close();
      release();
      if (window.__mp === debug) delete window.__mp;
    },
  };
}
