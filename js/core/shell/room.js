// One room from connecting to leaving: transport, session, and which screen is on (lobby, game, bench or a message).
import { PALETTE } from '../../config.js';
import { GAMES } from '../../games/registry.js';
import { arrange, el, render } from '../dom.js';
import { getWish } from '../profile.js';
import { createSession } from '../session.js';
import { createTalk } from '../talk.js';
import { modal, toast } from '../ui.js';
import { createAttention } from './attention.js';
import { createBench } from './bench.js';
import { createChat } from './chat.js';
import { env, goTo } from './env.js';
import { reloadFresh } from './fresh.js';
import { flagIcon, flagsReady, flagStyles } from './flags.js';
import { runMatch } from './game.js';
import { howToPlay } from './guide.js';
import { icon } from './icons.js';
import { beSomebodyElse, forgetRoom, identify, keepIdentity } from './identity.js';
import { copyLink, invite } from './invite.js';
import { hasBots, loadGame, playersOf } from './loader.js';
import { createLobby } from './lobby.js';
import { createReactions, float } from './reactions.js';
import { play } from './sound.js';
import { local, tab } from './storage.js';
import { createTopbar } from './topbar.js';
import { are, names } from './words.js';

const AWAY_MS = 1500;       // somebody is gone: nothing is said if they are only refreshing
const GO_ON_MS = 15_000;    // and after this time the others may go on without them
const ARRIVAL_MS = 150;     // whoever comes in meets everybody at once: one sound, one line

const messageScreen = (title, text, actions) => el('main', { class: 'page message', 'data-testid': 'message' },
  el('div', { class: 'message-card panel' }, el('h1', {}, title), text && el('p', {}, text),
    el('div', { class: 'message-actions' }, actions.map((a, i) => el('button', { type: 'button', class: `btn${i === 0 ? ' btn--primary' : ''}`, 'data-testid': a.testid, onclick: a.run }, a.label)))));

/** @param {{ signal: AbortSignal, after: number, reopen: (after?: number) => void }} o  after: this page counts as opened later than that, see session.js */
export async function openRoom(app, code, { signal, after, reopen }) {
  render(app, messageScreen('Opening the room…', 'One moment.', []));
  const { pid, wanted, alone, fresh } = identify(code), home = { label: 'Go home', testid: 'go-home', run: () => goTo(null) };
  await flagsReady;
  if (signal.aborted) return undefined;

  let transport;
  try {
    const { createTransport } = await import(env.net === 'local' ? '../net/local.js' : '../net/connection.js');
    if (signal.aborted) return undefined; // the player went elsewhere meanwhile
    transport = createTransport({ room: code, mode: env.net, lag: env.lag });
  } catch (err) {
    console.error(err);
    if (signal.aborted) return undefined;
    // Just after a release the browser may still have older files of the connection than of the rest: fetching all of them again helps. By itself the page does that only once.
    const retry = () => (navigator.onLine ? reloadFresh() : reopen());
    if (navigator.onLine && performance.getEntriesByType('navigation')[0]?.type !== 'reload') retry();
    else render(app, messageScreen('The connection could not start', 'Check your internet connection and try again.', [{ label: 'Try again', testid: 'retry', run: retry }, home]));
    return undefined;
  }

  const session = createSession({
    transport, room: code, pid, wanted, after, alone: alone || fresh, first: env.role ? env.role === 'host' : null, phone: matchMedia('(pointer: coarse)').matches,
    profile: getWish(), loadGame, palette: PALETTE.map((c) => c.hex), flags: flagStyles().map((f) => f.id),
    gameIds: GAMES.map((g) => g.id), seatsOf: playersOf, hasBots, storage: local, seed: env.seed,
  });
  const talk = createTalk({ session, storage: tab });
  const debug = { session, transport, talk, api: null, state: null };
  if (env.debug) window.__mp = debug;

  let screen = null;    // { kind, destroy }
  let running = null;   // match in progress: { api, destroy, banner, prompt }
  let outdated = false; // the pages run different versions of the site
  let arrived = [], arrivals = 0, bannerTimer = 0; // arrived: { place, name }
  let greeted = { names: [], until: 0 };           // the message about it that is on
  const missed = new Set();                        // places of players without whom the others went on
  const since = new Map(); // seat -> when that player was gone
  const attention = createAttention();
  const nameOf = (place) => session.people[place]?.name ?? 'Somebody';
  const isSolo = () => alone && session.people.every((p) => !p || p.me);                               // it was made to play alone, and nobody else has come in
  const mates = () => session.players.filter((p) => p.seat !== session.seat && !p.bot && !p.left);      // the other people in the match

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
    const lobby = createLobby({ session, code, isSolo, reactions, chat, onLeave: leave });
    render(view, lobby.head, lobby.node);
    return { kind: 'lobby', shows: lobby.shows, destroy: lobby.destroy };
  });

  /** Others are playing, and I came too late for this one. */
  function showBench(match) {
    const field = screen?.field, typing = field && field === document.activeElement;
    show(() => {
      const bench = createBench({ session, match, reactions, chat, field, onLeave: leave });
      render(view, bench.head, bench.node);
      return { kind: 'bench', field: bench.field, destroy: bench.destroy };
    });
    if (typing) field.focus();
  }

  const showMatch = (match) => show(() => {
    const bar = createTopbar({ session, isSolo, reactions, chat, onHelp: () => howToPlay(match.game), onInvite: () => invite(code), onRestart: restart, onLobby: () => running?.api.lobby(), onLeave: leave });
    const banner = el('div', { class: 'banner', role: 'status', 'data-testid': 'partner-away', hidden: true }), goOn = el('button', { type: 'button', class: 'btn btn--small btn--primary', 'data-testid': 'go-on' });
    const link = el('button', { type: 'button', class: 'btn btn--small banner-copy', title: 'Copy link again', 'aria-label': 'Copy link again', 'data-testid': 'banner-copy', onclick: () => copyLink(code) }, icon('copy'), el('span', {}, 'Copy link again'));
    const prompt = el('div', { class: 'prompt panel', role: 'alertdialog', 'aria-label': 'Restart?', 'data-testid': 'ask', hidden: true });
    const board = el('div', { class: 'game-root', dataset: { game: match.game, seats: match.seats } });
    render(view, bar.node, banner, el('main', { class: 'stage' }, board, prompt));
    // Whose turn it is comes from the game (`mp:seat`). What the first paint says is no news, so it makes no sound.
    let quiet = false;
    board.addEventListener('mp:seat', (e) => { if (e.detail?.seat === session.seat) attention.turn(e.detail.mark === 'turn', quiet); });
    const run = runMatch({ root: board, session, match, onState: (s, info) => { debug.state = s; quiet = info.initial; queueMicrotask(() => { quiet = false; }); running?.reword?.(); } });
    running = { ...run, banner, link, goOn, prompt, reword: null };
    debug.api = run.api;
    since.clear();
    missed.clear();
    paintBanner();
    return { kind: 'match', destroy() { run.destroy(); bar.destroy(); attention.turn(false); clearTimeout(bannerTimer); running = null; debug.api = null; debug.state = null; } };
  });

  /** What there is to see now: the game I play, the one the others play, or the lobby. */
  function showCurrent(match = session.match) {
    if (!match) return showLobby();
    if (match.seat === null) return showBench(match);
    return showMatch(match);
  }
  /** Back from a message. The session has told all about the match before, so it says the state once more. */
  const backToRoom = () => { showCurrent(); session.repaint(); };

  // ---- actions

  async function restart() {
    if (!session.match) return;
    const others = mates();
    if (!session.match.over && (session.partnerOnline || !others.length)) {
      const yes = await modal({
        title: 'Restart this game?', body: others.length ? `${others.length === 1 ? `${others[0].name} has` : 'Everybody has'} to agree before a new one is set up.` : 'This one is not kept.',
        actions: [{ label: 'Keep playing', value: false }, { label: others.length ? 'Ask to restart' : 'Restart', value: true, primary: true, testid: 'confirm-restart' }],
      });
      if (!yes) return;
    }
    running?.api.rematch();
  }

  async function leave() {
    const { match } = session, playing = match && match.seat !== null && !match.over;
    if (session.partnerOnline || match) {
      const yes = await modal({
        title: isSolo() ? 'Leave this game?' : 'Leave the room?',
        body: !playing ? 'You can come back with the same link.' : match.seats === 2 || !mates().length ? 'This ends the match. If you want to go on with it another time, just close the page.' : 'The others can go on without you. You can come back with the same link.',
        actions: [{ label: 'Stay', value: false }, { label: isSolo() ? 'Leave' : 'Leave room', value: true, danger: true, testid: 'confirm-leave' }],
      });
      if (!yes) return;
    }
    session.leave();
    talk.forget();
    forgetRoom(code);
    goTo(null);
  }

  // ---- notices

  /** Who is missing from the match, how to get them back, and after a while how to go on. */
  function paintBanner() {
    clearTimeout(bannerTimer);
    const now = performance.now(), gone = session.players.filter((p) => !p.connected && !p.passed);
    for (const seat of since.keys()) if (!gone.some((p) => p.seat === seat)) since.delete(seat);
    for (const { seat } of gone) if (!since.has(seat)) since.set(seat, now);
    if (!running) return;
    const isNews = session.players.length === 2 || session.match.over; // that somebody has left. Otherwise it goes on without them in a moment
    const { banner, link, goOn } = running, missing = gone.filter((p) => (p.left && isNews) || now - since.get(p.seat) >= AWAY_MS);
    const able = missing.filter((p) => session.canGoOn(p.seat)), ready = able.filter((p) => p.left || now - since.get(p.seat) >= GO_ON_MS);
    const waits = [...gone.filter((p) => !missing.includes(p)).map((p) => AWAY_MS - now + since.get(p.seat)), ...able.filter((p) => !ready.includes(p)).map((p) => GO_ON_MS - now + since.get(p.seat))];
    if (waits.length) bannerTimer = setTimeout(paintBanner, Math.min(...waits) + 20);
    banner.hidden = !missing.length;
    running.reword = null;
    if (!missing.length) return;
    const [left, away] = [true, false].map((x) => missing.filter((p) => p.left === x).map((p) => p.name));
    const text = [left.length && `${names(left)} left the room.`, away.length && `${names(away)} ${are(away.length)} not connected.`, session.players.length === 2 && !session.match.over && 'The game stays as it is.'];
    if (ready.length) {
      goOn.onclick = () => { for (const p of ready) session.goOn(p.seat); };
      running.reword = () => { goOn.textContent = running.goOnText(ready.map((p) => p.seat)) ?? `Go on without ${ready.length > 1 ? 'them' : names(ready.map((p) => p.name))}`; };
      running.reword();
    }
    arrange(banner, [el('span', {}, text.filter(Boolean).join(' ')), link, ...(ready.length ? [goOn] : [])]); // the buttons stay the same ones: somebody may be pressing one of them
  }

  /** `auto` in the address: start as soon as enough people are here, once. */
  let auto = Boolean(env.auto) && env.role !== 'guest';
  function autoStart() {
    if (!auto || session.match || session.people.filter((p) => p?.connected).length < env.seats) return;
    session.pick(env.auto);
    if (env.opts) session.setOptions(env.auto, env.opts);
    if (env.bots) session.setBots(env.auto, env.bots);
    session.start();
  }

  function welcome() {
    const all = arrived, playing = screen?.kind === 'match', isPlayer = (x) => session.players.some((p) => p.place === x.place);
    // Of the players themselves the banner tells, unless the others have gone on without them. On the bench and in the lobby one sees them.
    const new_ = all.filter((x) => (playing ? !isPlayer(x) || missed.delete(x.place) : screen?.kind === 'bench' ? !isPlayer(x) : !screen?.shows?.(x.place)));
    const here = (list) => `${names(list.map((x) => x.name))} ${are(list.length)} here`;
    arrived = [];
    arrivals = 0;
    attention.note(here(all));
    if (new_.length < all.length || !playing) play('turn'); // whoever comes to watch does not disturb a game
    if (!new_.length || (env.auto && !playing)) return; // that match starts at once, and nothing should lie over it
    if (performance.now() > greeted.until) greeted.names = [];
    greeted.names.push(...new_.filter((x) => !greeted.names.some((y) => y.place === x.place)));
    greeted.until = performance.now() + 2500;
    toast(here(greeted.names), { tone: 'good', key: 'arrivals' }); // friends who come one after the other share one line
  }

  session.on('version', () => {
    outdated = true;
    showMessage('Refresh to play together', 'You have different versions of this page. Everybody, press Refresh.', [{ label: 'Refresh', testid: 'refresh', run: (e) => { e.currentTarget.disabled = true; reloadFresh(); } }, home]);
  });
  session.on('identity', (id) => keepIdentity(code, id));
  session.on('joined', (who) => {
    if (outdated) { outdated = false; backToRoom(); } // somebody has refreshed and we match again
    arrived.push(who);
    arrivals ||= setTimeout(welcome, ARRIVAL_MS);
  });
  session.on('players', autoStart);
  session.on('left', ({ name }) => toast(`${name} left the room`));
  session.on('match', (match) => { auto &&= !match; if (!outdated && !said) showCurrent(match); }); // a message stays: whoever has given the seat to another tab is not in the room
  session.on('ask', (ask) => {
    if (!running) return;
    const { prompt } = running;
    prompt.hidden = !ask;
    if (!ask) return;
    const answer = (yes) => { prompt.hidden = true; session.answer(yes); };
    render(prompt, el('p', {}, `${nameOf(ask.place)} wants to restart.`), el('div', { class: 'prompt-actions' },
      el('button', { type: 'button', class: 'btn btn--small', 'data-testid': 'ask-no', onclick: () => answer(false) }, 'Keep playing'),
      el('button', { type: 'button', class: 'btn btn--primary btn--small', 'data-testid': 'ask-yes', onclick: () => answer(true) }, 'Restart')));
    play('turn');
  });
  session.on('answer', ({ yes, place }) => { if (!yes) toast(`${nameOf(place)} wants to keep playing`); });
  session.on('notice', ({ kind, retry }) => {
    if (kind !== 'load-failed') return;
    toast('The game could not be loaded. Check your connection.', { tone: 'bad', ms: 5000 });
    if (retry) setTimeout(() => session.resync(), 3000);
  });
  for (const type of ['react', 'sticker']) {
    talk.on(type, ({ place, ...what }) => {
      const side = session.people.filter((p) => p && !p.left).findIndex((p) => p.place === place);
      if (side >= 0 && screen?.kind !== 'message' && float(floats, session.people[place], side, what)) play('pop');
    });
  }
  talk.on('chat', ({ news }) => { if (news) { attention.note(`${nameOf(talk.log[talk.log.length - 1].place)} wrote`); play('pop'); } });

  // ---- colours and connection

  /** By seat in a match, by place in the lobby. */
  function paintColors() {
    const root = document.documentElement.style, list = session.match ? session.players : session.people, partner = session.players[session.other];
    for (let i = 0; i < 4; i++) if (list[i]) root.setProperty(`--p${i}`, list[i].color); else root.removeProperty(`--p${i}`);
    root.setProperty('--me', session.people[session.place]?.color ?? getWish().color ?? PALETTE[0].hex);
    if (partner) root.setProperty('--partner', partner.color); else root.removeProperty('--partner');
  }
  session.on('players', (players) => { for (const p of players) if (p.passed) missed.add(p.place); paintColors(); paintBanner(); });

  /** What the room says to somebody who is not in it. */
  const messages = {
    full: () => showMessage('This room is full', 'Four people are here. As soon as one of them leaves, you are in.', [home]),
    moved: () => showMessage('Your seat is open somewhere else', 'You opened this room again, in another tab or on another device.', [
      { label: 'Play here', testid: 'play-here', run: () => reopen(session.newest) }, { label: 'Join as another player', testid: 'somebody-else', run: () => { beSomebodyElse(code); reopen(); } }]),
    choose: () => show(() => {
      const { seats } = session.offer;
      render(view, el('main', { class: 'page message', 'data-testid': 'message' }, el('div', { class: 'message-card panel' }, el('h1', {}, 'Whose seat do you take?'),
        el('div', { class: 'message-seats' }, seats.map((s) => el('button', { type: 'button', class: 'btn btn--big', 'data-testid': `take-${s.seat}`, onclick: () => session.sit(s.seat) }, flagIcon(s.flag, s.color), s.name))),
        el('div', { class: 'message-actions' }, el('button', { type: 'button', class: 'btn btn--ghost', 'data-testid': home.testid, onclick: home.run }, home.label)))));
      return { kind: 'message' };
    }),
    failed: (s) => showMessage('Could not connect', s.detail || 'Your browsers could not reach each other.', [{ label: 'Try again', testid: 'retry', run: () => reopen() }, home]),
  };
  let said = null; // the message that is on
  session.on('status', (s) => {
    if (outdated) return; // keep that message until somebody is here with the same version
    const what = messages[s.phase] && !(s.phase === 'failed' && (session.match || isSolo())) ? s.phase : null; // a running game stays on screen, with a note who is missing. And whoever plays alone needs nobody
    if (what && what !== said) messages[what](s);
    else if (!what && screen?.kind === 'message') backToRoom();
    said = what;
  });

  paintColors();
  if (!session.match) showLobby();

  return {
    close() {
      clearTimeout(arrivals);
      screen?.destroy?.();
      reactions.close();
      chat.destroy();
      talk.close();
      attention.destroy();
      session.close();
      if (window.__mp === debug) delete window.__mp;
    },
  };
}
