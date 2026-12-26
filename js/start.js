// Looks after the start of the site, beside main.js and never in its way. GitHub Pages lets a browser keep every file for ten minutes. So just after a release a page may start with the
// old site, or mix old files with new ones, and if those do not fit together nothing appears at all. Then everything is fetched again and the page starts once more: by itself only at the
// very start, before anybody has touched it, and only once, so nothing goes round in circles.
//
// This file can be older than the others, too, or newer. So it imports nothing up here, hardly ever changes, and counts on four things that stay as they are:
//   js/main.js starts the site      js/config.js says PROTOCOL = <number>      js/core/shell/fresh.js has reloadFresh(may)      #app is empty until the site is there
const SOON_MS = 5000, ONCE_MS = 600_000, KEY = 'mp:start';

let touched = false;
for (const what of ['pointerdown', 'keydown']) addEventListener(what, () => { touched = true; }, true);
const untouched = () => !touched && (document.activeElement ?? document.body) === document.body; // a click may have come before this file

/** By itself at most once in ten minutes, and never where that cannot be remembered. */
function once() {
  try {
    if (Math.abs(Date.now() - Number(sessionStorage.getItem(KEY))) < ONCE_MS) return false;
    sessionStorage.setItem(KEY, Date.now());
    return sessionStorage.getItem(KEY) !== null;
  } catch { return false; }
}

const again = async (may) => (await import('./core/shell/fresh.js')).reloadFresh(may);

function say(app) {
  app.innerHTML = '<main class="page message" data-testid="message"><div class="message-card panel"><h1>The page could not start</h1><p>Check your internet connection and try again.</p>'
    + '<div class="message-actions"><button type="button" class="btn btn--primary" data-testid="retry">Try again</button></div></div></main>';
  const button = app.querySelector('button');
  button.onclick = () => { button.disabled = true; again().catch(() => location.reload()); };
}

async function look() {
  if (document.readyState === 'loading') await new Promise((ok) => { document.addEventListener('readystatechange', ok, { once: true }); });
  const app = document.getElementById('app');
  try { await import('./main.js'); } catch {
    if (!app.firstChild && !(navigator.onLine && untouched() && once() && await again(untouched).catch(() => false))) say(app);
    return;
  }
  // It has started. Is that still the newest version? In a room nobody is disturbed: whoever meets a newer page there is asked to refresh.
  const may = () => untouched() && performance.now() < SOON_MS && !/[#&]r=/.test(location.hash);
  if (!may()) return;
  const [{ PROTOCOL }, newest] = await Promise.all([import('./config.js'), fetch(new URL('config.js', import.meta.url), { cache: 'no-store' }).then((res) => res.text())]);
  if (Number(/PROTOCOL = (\d+)/.exec(newest)?.[1]) > PROTOCOL && may() && once()) await again(may);
}
look().catch(() => {});
