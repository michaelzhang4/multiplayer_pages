// Every game on the site: one entry per game. The heavy code loads only when a game is chosen.
// `cover` is optional trusted SVG for the game box (viewBox 0 0 64 64). Without it the box shows `icon`.

const MINES = '<svg viewBox="0 0 64 64"><g fill="#3b4359"><rect x="6" y="6" width="16" height="16" rx="3"/><rect x="24" y="6" width="16" height="16" rx="3"/><rect x="42" y="24" width="16" height="16" rx="3"/><rect x="6" y="42" width="16" height="16" rx="3"/></g><g fill="#1a1f2b"><rect x="42" y="6" width="16" height="16" rx="3"/><rect x="6" y="24" width="16" height="16" rx="3"/><rect x="24" y="24" width="16" height="16" rx="3"/><rect x="24" y="42" width="16" height="16" rx="3"/><rect x="42" y="42" width="16" height="16" rx="3"/></g><path d="M11 9.500v9M11 9.500l7 2.600-7 2.600" stroke="var(--p0)" stroke-width="2" fill="var(--p0)" stroke-linejoin="round"/><path d="M47 27.500v9M47 27.500h7v5h-7" stroke="var(--p1)" stroke-width="2" fill="var(--p1)" stroke-linejoin="round"/><circle cx="32" cy="32" r="4.600" fill="#f5f0e6"/><path d="M32 25v14M25 32h14" stroke="#f5f0e6" stroke-width="1.800" stroke-linecap="round"/><g font-family="Segoe UI, system-ui, sans-serif" font-weight="800" font-size="11" text-anchor="middle"><text x="50" y="18" fill="#6db3ff">1</text><text x="14" y="36" fill="#6fd694">2</text><text x="32" y="54" fill="#6db3ff">1</text></g></svg>';

const FIREWORKS = '<svg viewBox="0 0 64 64" fill="none" stroke-linecap="round" stroke-width="2.600"><g stroke="#ff6f61"><path d="M32 26V9"/><path d="M32 26 20 14"/></g><g stroke="#ffc65c"><path d="M32 26 44 14"/><path d="M32 26h16"/></g><g stroke="#6fd694"><path d="M32 26 44 38"/></g><g stroke="#6db3ff"><path d="M32 26H16"/><path d="M32 26 20 38"/></g><path d="M32 26v29" stroke="#f5f0e6" stroke-dasharray="1 5"/><g fill="#f5f0e6" stroke="none"><circle cx="32" cy="6" r="1.800"/><circle cx="17.500" cy="11.500" r="1.800"/><circle cx="46.500" cy="11.500" r="1.800"/><circle cx="52" cy="26" r="1.800"/><circle cx="12" cy="26" r="1.800"/><circle cx="46.500" cy="40.500" r="1.800"/><circle cx="17.500" cy="40.500" r="1.800"/></g></svg>';

const TICTACTOE = '<svg viewBox="0 0 64 64" fill="none" stroke-linecap="round" stroke-width="4"><path d="M24 9v46M40 9v46M9 24h46M9 40h46" stroke="#3b4359" stroke-width="2.500"/><path d="m11 11 8 8m0-8-8 8" stroke="var(--p0)"/><circle cx="32" cy="32" r="4.800" stroke="var(--p1)"/><path d="m45 45 8 8m0-8-8 8" stroke="var(--p0)"/></svg>';

export const GAMES = [
  { id: 'minesweeper', name: 'Co-op Minesweeper', tagline: 'One board, two lives.', icon: '💣', cover: MINES,
    minutes: '5–15', mode: 'Co-op', load: () => import('./minesweeper/index.js') },
  { id: 'hanabi', name: 'Hanabi', tagline: 'You see every hand but your own.', icon: '🎆', cover: FIREWORKS,
    minutes: '20–30', mode: 'Co-op', load: () => import('./hanabi/index.js') },
  { id: '_template', name: 'Tic-tac-toe', tagline: 'The template for new games.', icon: '⭕', cover: TICTACTOE,
    minutes: '1', mode: 'Versus', debug: true, load: () => import('./_template/index.js') },
];

/** Entries marked `debug` are listed only with ?debug=1. */
export const listGames = (debug = false) => GAMES.filter((g) => debug || !g.debug);
