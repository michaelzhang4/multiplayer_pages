// Not used any more since a room is for four, and here for one release only, like js/core/copies.js: old pages in the cache still ask for it.
// createTransport(): one reliable channel to one partner. See ARCHITECTURE.md, "Transport".
//   auto   direct WebRTC when possible, encrypted public relay otherwise (switches on the fly)
//   p2p    direct only (tests)      relay  relay only (tests)      local  two tabs of one browser (development)
import { createConnection } from './connection.js';
import { createEmitter } from './emitter.js';

export function createTransport(options) {
  return options.mode === 'local' ? createLocal(options) : createConnection(options);
}

/** The development transport is a separate module, loaded only when asked for. */
function createLocal(options) {
  const events = createEmitter();
  let inner = null;
  let closed = false;
  let failure = null;
  import('./local.js').then(({ createLocalTransport }) => {
    if (closed) return;
    inner = createLocalTransport(options);
    for (const type of ['message', 'peer', 'status']) inner.on(type, (value) => events.emit(type, value));
    events.emit('status', inner.status);
  }).catch((err) => {
    console.error(err);
    failure = { phase: 'failed', path: null, rtt: null, detail: 'The local transport could not be loaded' };
    events.emit('status', failure);
  });
  return {
    get status() { return inner?.status ?? failure ?? { phase: 'connecting', path: 'local', rtt: null, detail: 'Connecting…' }; },
    on: events.on,
    send(msg, opts) { inner?.send(msg, opts); },
    close() { closed = true; inner?.close(); events.clear(); },
  };
}
