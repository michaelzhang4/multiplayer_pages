// Runs one match: builds the `api` a game receives, mounts it, forwards state, and cleans up.
import { modal, resultPanel, toast } from '../ui.js';
import { play } from './sound.js';

export function runMatch({ root, session, match, onState }) {
  const offs = [];
  const channels = new Map();   // side-channel type -> Set of handlers
  const playerSubs = new Set();
  let game = null, result = null, alive = true;

  const partnerName = () => session.players[session.other]?.name ?? 'your partner';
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
      result ??= resultPanel(root.parentElement, { onAgain: () => api.rematch(), onNext: (options) => api.rematch(options), onChange: () => api.lobby() });
      result.set(info);
    },
    rematch(options) {
      const outcome = session.rematch(options);
      if (outcome === 'asked') toast(`Asked ${partnerName()} to restart`);
      if (outcome === 'offline') toast(`${partnerName()} is not connected right now`, { tone: 'bad' });
    },
    async lobby() {
      if (!session.isHost && !session.partnerOnline) { toast(`${partnerName()} is not connected right now`, { tone: 'bad' }); return; }
      if (session.match && !session.match.over) {
        const ok = await modal({
          title: 'Leave this game?', body: `You and ${partnerName()} both go back to the game list. This game is not kept.`,
          actions: [{ label: 'Keep playing', value: false }, { label: 'Leave game', value: true, danger: true, testid: 'confirm-lobby' }],
        });
        if (!ok) return;
      }
      if (alive) session.toLobby();
    },
  };

  offs.push(session.on('state', (state, info) => {
    onState?.(state, info);
    guard('update', () => game?.update(state, info));
  }));
  offs.push(session.on('side', (type, payload) => { for (const fn of [...(channels.get(type) ?? [])]) guard(`on(${type})`, () => fn(payload)); }));
  offs.push(session.on('players', (players) => { for (const fn of [...playerSubs]) guard('onPlayers', () => fn(players)); }));

  game = guard('mount', () => match.def.mount(root, api));

  return {
    api,
    destroy() {
      alive = false;
      for (const off of offs) off();
      guard('destroy', () => game?.destroy?.());
      result?.remove();
      root.replaceChildren();
    },
  };
}
