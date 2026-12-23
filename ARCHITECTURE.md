# Architecture

Two-player games on a static site. No build step, no backend, no accounts, no stats.
One player creates a room, sends the link, and both play. Everything is plain ES modules served from the repo root by GitHub Pages.

This document is the **contract** between modules. If code and contract disagree, fix one of them in the same change.

## Layout

```
index.html                 entry point (all URLs relative: the site lives under /<repo>/)
css/tokens.css             design tokens (names are contract)
css/app.css                shell styles + shared component classes
js/main.js                 boot
js/config.js               APP_NAME, player colour palette, PROTOCOL (see "Versions")
js/core/rng.js             seeded RNG (deterministic)            createRng(seed), randomId()
js/core/dom.js             el(), render(), clamp()
js/core/ui.js              toast(), modal(), result panel
js/core/sound.js           synthesised sound effects (WebAudio, no files)
js/core/session.js         host-authoritative game sync over a transport
js/core/overlay.js         shared drawing + live partner cursor over any board
js/core/flags.js           player flag/emblem artwork
js/core/shell/*            home, lobby, top bar, game host
js/core/net/index.js       createTransport(): WebRTC (Trystero) + encrypted relay fallback
js/core/net/config.js      relay lists, STUN/TURN servers (add your own TURN here)
js/core/net/local.js       BroadcastChannel transport for dev/tests (?net=local)
js/vendor/*                pre-bundled third-party code, committed (never hand-edited)
js/games/registry.js       list of games: one line per game
js/games/_template/        smallest complete game, copy it to start a new one (listed only with ?debug=1)
js/games/<id>/index.js     game definition (default export)
js/games/<id>/logic.js     pure rules: no DOM, no Date, no Math.random; runs in Node
js/games/<id>/view.js      rendering + input
js/games/<id>/style.css    styles, every selector scoped under .g-<id>
dev/serve.mjs              static dev server        node dev/serve.mjs 5173 [--prefix=/multiplayer_pages]
dev/harness.html           both players side by side in one page (two iframes, local transport)
tests/unit/*.test.mjs      node --test
tests/e2e/*.mjs            Playwright, launch with { channel: 'chrome' }. run.mjs runs all of them, flow.mjs plays the whole site
```

## Adding a game

1. Create `js/games/<id>/` with `index.js`, `logic.js`, `view.js`, `style.css`.
2. Add one entry to `js/games/registry.js`.
3. Open `dev/harness.html?game=<id>` to play both seats.

### Registry entry (light, loaded up front)

```js
{ id: 'minesweeper', name: 'Co-op Minesweeper', tagline: 'One board, two lives.', icon: '💣',
  minutes: '5–15', mode: 'Co-op', load: () => import('./minesweeper/index.js') }
```

### Game definition (default export of `js/games/<id>/index.js`)

```js
export default {
  id: 'minesweeper',
  styles: new URL('./style.css', import.meta.url).href,   // loaded before mount()
  predict: true,          // see "Sync"
  options: [              // rendered by the lobby; either player may edit
    { key: 'size', label: 'Board', type: 'select', default: 'medium',
      choices: [{ value: 'small', label: 'Small', hint: '9×9 · 10 mines' }] },
    { key: 'w', label: 'Width', type: 'range', min: 8, max: 40, step: 1, default: 20, showIf: (o) => o.size === 'custom' },
    { key: 'x', label: 'Something', type: 'toggle', default: false, hint: 'one short sentence' },
  ],
  rules: ['Each string is one short bullet.', 'Shown by the "How to play" button.'],
  logic: { setup, reduce, view, isOver },
  mount(root, api) { return { update(state, info) {}, destroy() {} }; },
};
```

### Logic (pure, synchronous, deterministic)

```ts
setup({ seed: string, options: object, startingSeat: 0 | 1 }) => state
reduce(state, action, { seat: 0 | 1, now: number }) => state   // SAME reference if illegal or no-op
view(state, seat) => redactedState                             // only used when predict === false
isOver(state) => boolean
```

- State is plain JSON (no `undefined`, `Map`, `Set`, typed arrays, class instances).
- Never mutate the incoming state. Never throw on bad actions: validate everything, return the same reference.
- `now` is the host clock in ms. It is the only time source allowed in logic.
- `options` arrive already defaulted, but clamp numeric ranges anyway.
- Keep `state.last = { n, type, seat, ... }` where `n` increases by one per applied action. Views play sounds/animations when
  `n` grows. A predicted action and its confirmation carry the same `n`, so effects never fire twice.

### `api` (given to `mount`)

```ts
api.seat: 0 | 1                 // me
api.other: 0 | 1                // partner
api.players: Player[]           // live, indexed by seat: { seat, name, color, flag, connected }
api.options                     // options of this match
api.round: number               // 1, 2, 3… increases with each rematch
api.dispatch(action)            // submit an action as my seat
api.now(): number               // estimated host clock; compare with times stored in state
api.send(type, payload, { volatile = false } = {})   // side-channel to the partner, not part of game state
api.on(type, (payload) => {}): off                   // receive it (payload only; it always comes from the partner)
api.onPlayers((players) => {}): off                  // name/colour/connection changed
api.toast(text, { tone: 'info' | 'good' | 'bad', ms })
api.sound(name)                 // click pop flag unflag boom win lose card clue error turn ghost ping
api.result({ tone: 'win' | 'lose' | 'neutral', title, subtitle }) // standard end panel: Play again / Change game / View board
api.rematch()                   // game over: restarts for both at once. Mid-game: asks the partner first
api.lobby()                     // back to game selection for both (confirms if mid-game)
```

`volatile` messages may be dropped or thinned; use them for cursors and hover. Everything else is reliable and ordered.

### Lifecycle

- `mount(root, api)` runs once per match. `root` is a positioned element filling everything under the top bar; `root` never causes
  page scroll. Support 360×640 through 2560×1440; size from `root` (ResizeObserver), not `window`.
- `update(state, info)` follows immediately, then after every change. `info = { initial, pending }`: `initial` is true on first paint and
  after a resync (render, but play no effects); `pending` is the number of my actions the host has not confirmed yet.
- `state` is the full state if `predict`, otherwise `view(state, api.seat)`.
- Optional: show a player's situation in the top bar by dispatching, from inside `root`,
  `new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark: 'alive' | 'ghost' | 'turn' | null, label } })`.
- Optional: give one element the attribute `data-result-dock` and the result panel appears there, beside the final position, instead of
  over it.
- A rematch calls `destroy()` and mounts a fresh instance. `destroy()` must remove every global listener, timer and observer.

## Sync

The room creator's browser is the **host** (seat 0) and holds the authoritative state. The guest is seat 1.

- `predict: true` (all information is shared; e.g. minesweeper): both sides run `reduce`. My action shows instantly, the host fixes the
  global order, and the guest rebases unconfirmed actions on top of confirmed state.
- `predict: false` (hidden information or turn-based; e.g. Hanabi): the host reduces and sends each seat `view(state, seat)`.

The host snapshots the match to `localStorage` so a refresh on either side resumes the game. Snapshots are deleted when the room ends
or after 24 hours. No results, history or analytics are stored.

### Versions

Browsers keep files from GitHub Pages for about ten minutes, so after a deploy two friends can run different versions. **Raise `PROTOCOL` in
`js/config.js` whenever two versions could no longer play together**: a changed message, rule or state. The first message each way carries it
(`hello` and `hi` as `v`; the answer to a different number is `{ t: 'version', v }`, a shape that must never change). If the numbers differ, no
game data is exchanged, both players are asked to refresh, and the session emits `version`. The Refresh button fetches every file again past the
browser cache. A running match is kept.

Trust model: friends. The host's machine necessarily knows hidden information; the UI never shows it.

## Transport (`js/core/net`)

```ts
createTransport({ room: string, role: 'host' | 'guest', clientId: string, mode: 'auto' | 'p2p' | 'relay' | 'local', lag?: number }): Transport

transport.send(msg, { volatile = false } = {})     // msg: JSON value, to the one partner
transport.on('message', (msg) => {}): off
transport.on('peer', ({ clientId }) => {}): off     // a partner page instance appeared (first join OR after its reload)
transport.on('status', (status) => {}): off
transport.status: { phase, path, rtt, detail }
transport.close()

phase: 'connecting' | 'waiting' | 'connected' | 'reconnecting' | 'full' | 'failed'
path:  'p2p' | 'relay' | 'local' | null       rtt: ms | null       detail: short human-readable sentence
```

- Non-volatile messages arrive exactly once and in order, across path switches (relay ↔ p2p) and short dropouts, while both pages stay loaded.
- `peer` starts a new stream: anything unacknowledged from before it is discarded, and the session layer re-syncs from a snapshot.
- One partner at a time. A second guest gets `phase: 'full'` while the first is connected; if the first is gone, the newcomer takes the seat.
  The same `clientId` always gets its seat back: somebody who was already told `full` waits a few seconds after a player vanishes, because that is
  usually a reload.
- A relay can fail in one direction only. Whoever notices (messages stay unconfirmed, or the partner says it lost us) sends on every relay,
  backups included, until the main ones get through again.
- The room code lives in the URL fragment (never sent to any server). Topic names and encryption keys are derived from it by hashing.
  Relays only ever see opaque hashes and ciphertext: no player names, no project name.

## URLs

- `./` home. `./#r=<code>` a room.
- Dev query params: `?net=local|auto|p2p|relay`, `&role=host|guest`, `&cid=<clientId>`, `&name=<name>`, `&lag=<ms>` (local transport),
  `&auto=<gameId>` (host starts it once both are in), `&opts=<json>`, `&seed=<seed>`, `&debug=1` (exposes `window.__mp`).
- `window.__mp = { session, transport, api, state }` in debug: `state` is always the latest state passed to `update`.
- `dev/harness.html?game=<id>&lag=80&seed=1&opts={...}` embeds host (left, `?role=host&cid=A`) and guest (right, `?role=guest&cid=B`).

## Overlay (`js/core/overlay.js`)

```ts
const overlay = createOverlay({
  api,
  board,      // element whose box is the coordinate space (0,0)-(1,1); both players see marks over the same squares at any zoom
  surface,    // positioned element the canvas covers (contains board; default: board). Marks may extend outside the board
  toolbar,    // element to fill with drawing tools
  hotkey: 'd' // tap toggles the pen, hold draws only while held
});
overlay.mode                  // 'off' | 'pen' | 'erase'
overlay.setMode(mode)
overlay.onMode(fn): off
overlay.setGhost(seat, bool)  // draws that player's cursor as a ghost; if it is me, plain dragging draws (I cannot play any more)
overlay.ping(x, y)            // ripple at board coordinates, visible to both
overlay.clear()
overlay.destroy()
```

When mode is `off` and I am not a ghost the overlay never intercepts pointer events. Cursor sharing always runs.

## Flags (`js/core/flags.js`)

```ts
FLAG_STYLES: { id, name }[]            // at least 8, distinguishable by SHAPE as well as colour
flagSVG(id, color): string             // trusted inline SVG markup, viewBox 0 0 24 24, readable at 16px
```

## Shared component classes (`css/app.css`)

`.btn` `.btn--primary` `.btn--ghost` `.btn--danger` `.icon-btn` `.panel` `.chip` `.kbd` `.segmented` (radio-like button group, active = `[aria-pressed="true"]`)

Runtime variables on `:root`: `--p0`, `--p1` (player colours by seat), `--me`, `--partner`.

## House rules

- Vanilla ES modules, modern evergreen browsers. No framework, no runtime CDN requests.
- Everything from the partner's page is untrusted, including the state a host sends: names and text go into text nodes only, and a value
  from the state enters markup only after checking it against a fixed list or as a number. The Content-Security-Policy in `index.html`
  is the second lock: no inline scripts or handlers, no code from elsewhere. `tests/e2e/safety.mjs` plays a hostile partner.
- Never rely on colour alone. Keyboard focus visible. Respect `prefers-reduced-motion`.
- `data-testid` on every control a test needs.
- UI copy: plain, short, sentence case. Say what a button does.
- No hand-holding. Controls stay on screen in one place and a move takes one click. Show what happened, not advice, inferred notes,
  instructions or captions. Help belongs in "How to play".
