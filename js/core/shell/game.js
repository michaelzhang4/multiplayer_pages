// Runs one match: builds the `api` a game receives, mounts it, forwards state, and cleans up.
import { modal, resultPanel, toast } from '../ui.js';
import { are, names } from './words.js';
import { play } from './sound.js';

export function runMatch({ root, session, match, onState }) {
  const offs = [];
  const channels = new Map();   // side-channel type -> Set of handlers
  const playerSubs = new Set();
  let game = null, result = null, alive = true, latest = null;

  const mates = () => session.players.filter((p) => p.seat !== session.seat && !p.bot && !p.left); // the other people in this match
  const theOthers = () => { const list = mates(); return list.length === 1 ? list[0].name : 'the others'; };
  const missing = () => session.players.filter((p) => !p.connected).map((p) => p.name);
  const guard = (what, fn) => { try { return fn(); } catch (err) { console.error(`[${match.game}] ${what} failed`, err); return undefined; } };

  const api = {
    seat: session.seat,
    other: session.other,
    get players() { return session.players; },
    options: match.options,
    round: match.round,
    dispatch(action) { if (alive) session.dispatch(action); },
    now: () => session.now(),
    send(type, payload, opts) { if (alive) session.send(type, payload, opts); },
    on(type, fn) {
      if (!channels.has(type)) channels.set(type, new Set());
      channels.get(type).add(fn);
      return () => channels.get(type).delete(fn);
    },
    onPlayers(fn) { playerSubs.add(fn); return () => playerSubs.delete(fn); },
    toast,
    sound: play,
    result(info) {
      if (!alive) return;
      result ??= resultPanel(root.parentElement, { seats: match.seats, onAgain: () => api.rematch(), onNext: (options) => api.rematch(options), onChange: () => api.lobby() });
      result.set(info);
    },
    rematch(options) {
      const outcome = session.rematch(options);
      if (outcome === 'asked') toast(`Asked ${theOthers()} to restart`);
      if (outcome === 'soon') toast(`Waiting for ${names(session.awaited.map((p) => p.name))}`);
      if (outcome === 'offline') toast(missing().length ? `${names(missing())} ${are(missing().length)} not connected right now` : 'You need other people for that', { tone: 'bad' });
    },
    async lobby() {
      if (session.match && !session.match.over) {
        const { length } = mates(), ok = await modal({
          title: 'Leave this game?', body: `${length ? `${length > 1 ? 'All of you go' : `You and ${theOthers()} both go`} back to the game list. ` : ''}This game is not kept.`,
          actions: [{ label: 'Keep playing', value: false }, { label: 'Leave game', value: true, danger: true, testid: 'confirm-lobby' }],
        });
        if (!ok) return;
      }
      if (alive) session.toLobby();
    },
  };

  offs.push(session.on('state', (state, info) => {
    latest = state;
    onState?.(state, info);
    guard('update', () => game?.update(state, info));
  }));
  offs.push(session.on('side', (type, payload, seat) => { for (const fn of [...(channels.get(type) ?? [])]) guard(`on(${type})`, () => fn(payload, seat)); }));
  offs.push(session.on('table', (players) => { // those of the next match come a moment before this one goes, and there may be more of them, or fewer
    if (session.match?.id === match.id) for (const fn of [...playerSubs]) guard('onPlayers', () => fn(players));
  }));

  game = guard('mount', () => match.def.mount(root, api));

  return {
    api,
    /** What the game itself calls it to go on without these seats, if that is more than usual: "End the game". Else null. */
    goOnText(seats) {
      const text = guard('goOn', () => match.def.goOn?.(latest, seats));
      return typeof text === 'string' && text ? text : null;
    },
    destroy() {
      alive = false;
      for (const off of offs) off();
      guard('destroy', () => game?.destroy?.());
      result?.remove();
      root.replaceChildren();
    },
  };
}
