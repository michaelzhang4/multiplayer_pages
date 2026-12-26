// Files past the browser's cache. GitHub Pages lets a browser keep every file for ten minutes, so just after a release it still has older ones.
// js/start.js counts on reloadFresh(may), and one of the two files can be older than the other. So that one stays as it is, and nothing is imported here.
const KEPT_MS = 600_000, KEY = 'mp:version';
/** What a file needs: `from './x.js'`, `import './x.js'`, `@import url("x.css")`, or only when somebody wants it: `import('./x.js')`. */
const NEEDS = /\b(?:from|import)\s*(\()?\s*['"](\.[^'"]*\.js)['"]|@import\s+(?:url\()?['"]?([^'")]+\.css)/g;

/** Until that is done, but not longer. Whatever has not come by then is not waited for. */
const within = (ms, work) => Promise.race([work, new Promise((ok) => { setTimeout(ok, ms); })]);

/** Reload with the newest files: everything this page uses is fetched again first. `may` is asked at the last moment. @returns {Promise<boolean>} is it reloading? */
export async function reloadFresh(may = () => true) {
  const files = new Set(performance.getEntriesByType('resource').map((e) => e.name).filter((url) => url.startsWith(location.origin)));
  await within(8000, Promise.allSettled([...files].map((url) => fetch(url, { cache: 'reload' }).then((res) => res.blob()))));
  if (!may()) return false;
  location.reload();
  return true;
}

/** Since when this browser runs version `v`, and which games it has fetched again since then, now also `game`. Null if it cannot remember that. */
function memory(v, game) {
  try {
    const now = Date.now();
    let [version, at, ...has] = (localStorage.getItem(KEY) ?? '').split(' ');
    if (Number(version) !== v || !(Number(at) <= now)) [at, has] = [now, []];
    if (game) has = [...new Set([...has, game])];
    localStorage.setItem(KEY, [v, at, ...has].join(' '));
    return { has, recent: now - Number(at) < KEPT_MS };
  } catch { return null; }
}

/** These files and what they need, but none of `seen`. @returns {Promise<string[]>} what they need only later */
async function fetchAgain(urls, seen) {
  const later = [];
  await Promise.all(urls.map(async function one(url) {
    if (seen.has(url)) return;
    seen.add(url);
    const res = await fetch(url, { cache: 'no-cache' }), text = await res.text(), now = [];
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    for (const [, asked, js, css] of text.matchAll(NEEDS)) (asked ? later : now).push(new URL(js ?? css, url).href);
    await Promise.all(now.map(one));
  }));
  return later;
}

/** Does the server answer at all? A browser throws its copy of a file away when it asks for it again and gets nothing. So this first request goes past the cache. */
async function answers(url) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 3000), res = await fetch(url, { cache: 'no-store', signal: stop.signal });
  clearTimeout(timer);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
}

/**
 * A game is loaded later than the page. So it may still come out of the cache when the page itself is new already, with the rules of before. For ten minutes after this browser has first
 * run version `v`, the files of a game are therefore fetched again before it opens, each game once. No page has to be reloaded for that.
 * @returns {(game: string, urls: string[]) => Promise<void>} never fails, and does not wait for long
 */
export function renewal(v) {
  const running = new Map();
  memory(v);
  return async (game, urls) => {
    const { has, recent } = memory(v) ?? {};
    if (!recent || has.includes(game)) return;
    if (!running.has(game)) {
      const seen = new Set(performance.getEntriesByType('resource').map((e) => e.name)); // what this page has already it keeps
      const work = answers(urls[0]).then(() => fetchAgain(urls, seen));
      work.then((later) => fetchAgain(later, seen)).then(() => memory(v, game), () => {}); // its guide and its bots: nobody waits for those
      running.set(game, within(4000, work.catch(() => {})));
    }
    await running.get(game);
  };
}
