// Boot: home screen, or the room in the address bar.
import { APP_NAME } from './config.js';
import { purgeSnapshots } from './core/copies.js';
import { roomFromHash } from './core/shell/env.js';
import { flagsReady } from './core/shell/flags.js';
import { renderHome } from './core/shell/home.js';
import { purgeIdentities } from './core/shell/identity.js';
import { followKeyboard } from './core/shell/keyboard.js';
import { openRoom } from './core/shell/room.js';
import { local } from './core/shell/storage.js';

const app = document.getElementById('app');
let open = null; // { code, abort, room }

async function route({ force = false, how = {} } = {}) {
  const code = roomFromHash();
  if (!force && open && open.code === code) return;
  open?.abort.abort();
  open?.room?.close();
  document.querySelectorAll('dialog[open]').forEach((d) => d.remove());
  const mine = open = { code, abort: new AbortController(), room: null };
  document.title = APP_NAME;
  await flagsReady;
  if (mine.abort.signal.aborted) return;
  if (!code) { renderHome(app); return; }
  const room = await openRoom(app, code, { signal: mine.abort.signal, reopen: (next) => route({ force: true, how: next }), ...how });
  if (mine.abort.signal.aborted) room?.close(); else mine.room = room;
}

addEventListener('hashchange', () => route());
addEventListener('popstate', () => route());
addEventListener('mp:navigate', () => route());
followKeyboard();
purgeSnapshots(local);
purgeIdentities();
route();
