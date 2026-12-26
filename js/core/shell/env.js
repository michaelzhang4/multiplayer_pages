// Everything the shell reads from the address bar.
const q = new URLSearchParams(location.search);

const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };

export const env = {
  debug: q.get('debug') === '1',
  net: ['auto', 'p2p', 'relay', 'local'].includes(q.get('net')) ? q.get('net') : 'auto',
  role: ['host', 'guest'].includes(q.get('role')) ? q.get('role') : null,
  cid: q.get('cid') || null,
  name: q.get('name'),
  lag: Math.max(0, Number(q.get('lag')) || 0),
  auto: q.get('auto') || null,
  opts: parse(q.get('opts')),
  seed: q.get('seed'),
  seat: /^[0-3]$/.test(q.get('seat') ?? '') ? Number(q.get('seat')) : null, // the place I would like
  seats: Math.min(4, Math.max(2, Number(q.get('seats')) || 2)),               // `auto` waits for so many people
};

export const CODE_LENGTH = 12;
const CODE = /^[a-z0-9]{6,32}$/;

/** Room code from a full link, a hash or a bare code. Null if there is none. */
export function parseCode(text) {
  const s = String(text ?? '').trim();
  const inLink = /[#&?]r=([a-z0-9-]+)/i.exec(s);
  const code = (inLink ? inLink[1] : s).toLowerCase().replace(/[\s-]/g, '');
  return CODE.test(code) ? code : null;
}

export const roomFromHash = () => (/[#&]r=/.test(location.hash) ? parseCode(location.hash) : null);

/** Invite link: this page without its query. */
export const roomLink = (code) => `${location.origin}${location.pathname}#r=${code}`;

/**
 * Reload with the newest files. A plain reload may serve scripts from the browser cache, where GitHub Pages lets them
 * stay for ten minutes, so fetch everything this page uses again first.
 */
export async function reloadFresh() {
  const files = new Set(performance.getEntriesByType('resource').map((e) => e.name).filter((url) => url.startsWith(location.origin)));
  await Promise.allSettled([...files].map((url) => fetch(url, { cache: 'reload' })));
  location.reload();
}

/** Go to a room (or home with null), keeping dev parameters. Going home replaces the entry: Back must not reopen a room we left. */
export function goTo(code) {
  const url = `${location.pathname}${location.search}${code ? `#r=${code}` : ''}`;
  history[code ? 'pushState' : 'replaceState'](null, '', url);
  dispatchEvent(new Event('mp:navigate'));
}
