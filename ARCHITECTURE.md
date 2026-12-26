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
js/core/ui.js              toast(), modal(), openDialog(), result panel
js/core/guide-art.js       signs for the pictures in "How to play"
js/core/sound.js           sound effects: made with WebAudio, or a recording where one fits better
js/core/clips.js           which effect plays which recording in sounds/*.wav (sources: sounds/SOURCES.md)
js/core/session.js         host-authoritative game sync over a transport
js/core/copies.js          what a browser keeps of a room, see "Coming back"
js/core/talk.js            reactions, stickers and chat between the two pages, see "Talk"
js/core/emoji.js           the emoji on offer, and the check that something is one
js/core/picture.js         reads PNG, GIF, WebP and JPEG by their bytes and copies nothing but the image
js/core/overlay.js         shared drawing + live partner cursor over any board
js/core/flags.js           player flag/emblem artwork
js/core/shell/*            home, lobby, top bar, game host, the panels for reactions and chat, the stickers of this browser
js/core/net/index.js       createTransport(): WebRTC (Trystero) + encrypted relay fallback
js/core/net/config.js      relay lists, STUN/TURN servers (add your own TURN here)
js/core/net/local.js       BroadcastChannel transport for dev/tests (?net=local)
js/vendor/*                pre-bundled third-party code, committed (never hand-edited)
js/games/registry.js       list of games: one line per game
js/games/_template/        smallest complete game, copy it to start a new one (listed only with ?debug=1)
js/games/<id>/index.js     game definition (default export)
js/games/<id>/logic.js     pure rules: no DOM, no Date, no Math.random; runs in Node
js/games/<id>/view.js      rendering + input
js/games/<id>/guide.js     the pages of "How to play"
js/games/<id>/style.css    styles, every selector scoped under .g-<id>
dev/serve.mjs              static dev server        node dev/serve.mjs 5173 [--prefix=/multiplayer_pages]
dev/harness.html           both players side by side in one page (two iframes, local transport)
tests/unit/*.test.mjs      node --test
tests/e2e/*.mjs            Playwright, launch with { channel: 'chrome' }. run.mjs runs all of them, flow.mjs plays the whole site,
                           guide.mjs reads every guide, sound.mjs measures how loud every effect is, hover.mjs and comeback.mjs check
                           what is said about hovering and about a partner who comes back below, in every game, comeback.mjs also the
                           ways back into a room from other tabs and browsers, over the relays in broker.mjs, talk.mjs is about
                           reactions, stickers and chat, also through a relay with a packet limit, iphone.mjs imitates an iPhone: the clock and
                           the camera over the page, and Safari's rules for sound,
                           loading.mjs refuses files, as the server does it now and then
tests/fixtures/*           pictures with a place, a camera or a text hidden in them, and a writer of moving GIFs
```

## Adding a game

1. Create `js/games/<id>/` with `index.js`, `logic.js`, `view.js`, `style.css`.
2. Add one entry to `js/games/registry.js`.
3. Open `dev/harness.html?game=<id>` to play both seats.

### Registry entry (light, loaded up front)

```js
{ id: 'minesweeper', name: 'Minesweeper', icon: '💣', load: () => import('./minesweeper/index.js') }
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
  guide: () => import('./guide.js'),   // the pages of "How to play", see "Guide"
  logic: { setup, reduce, view, isOver },
  mount(root, api) { return { update(state, info) {}, destroy() {} }; },
};
```

### Guide ("How to play")

`js/games/<id>/guide.js` default-exports 5 to 9 pages. The shell (`js/core/shell/guide.js`) loads them when somebody opens "How to play", in the
lobby or in a match, and shows them one at a time: the picture as large as the window allows, the words below it or, in a low window, beside it.
Buttons, dots, arrow keys and swipes turn the pages. A game without a guide lists its `rules`, an array of sentences.

```js
import { arrow, picture, pointer } from '../../core/guide-art.js';
export default [
  { title: 'Give a clue', text: 'Name one colour or one number. Every card in your partner\'s hand that matches is marked.', art: () => picture(`…`) },
];
```

- One page explains one thing, in the order a new player needs it: the goal, a turn, the special cases, how it ends.
- The picture explains and the text confirms. `art` returns an SVG string of 480 × 270, made from the game's real pieces (reuse its art functions),
  few and large. Show an action as before → after, or with the pointer on the thing to click.
- Title: at most 4 words. Text: at most 2 short sentences and 30 words. Say exactly what happens, in the words the screen uses.
- Inside a picture: numbers and a few labels, never below 18 units, because a phone shows it about 320 px wide.
- `js/core/guide-art.js` has the signs every guide uses: `picture`, `arrow`, `ring`, `frame`, `pointer`, `tick`, `cross`, `label`.
- The picture sits in an element with the class `g-<id>`, so the game's own CSS applies, except for the layout of that element itself. It may loop a
  short CSS animation, but it has to make sense while it stands still (`prefers-reduced-motion`).
- During a match the game's own drawings are on the same page. An `id` in a picture must be unique in it, and either new or exactly what the game
  means by it. Everything a picture refers to has to be inside it. Leave the outer 4 units free of text.
- The drawing code also runs in Node, for the tests: no `document` without a fallback.
- `tests/unit/guide.test.mjs` checks these limits. `tests/e2e/guide.mjs` opens every page on four screens, in the lobby and in a match, and leaves
  its pictures in `.tmp/guide/`.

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
api.sound(name)                 // win lose card … and the sounds of each game's own world (EFFECTS in js/core/sound.js). No name: silence. See "Sound"
api.result({ tone: 'win' | 'lose' | 'neutral', title, subtitle, next }) // standard end panel: Play again / Change game / View board
                                // next: { label, options } adds a button: the same game again with these options changed, say the next level
api.rematch(options)            // game over: restarts for both at once, with these options changed. Mid-game: asks the partner first, only without options
api.lobby()                     // back to game selection for both (confirms if mid-game)
```

`volatile` messages may be dropped or thinned; use them for cursors and hover. Everything else is reliable and ordered.

**Sound.** The shell clicks for every button (`js/core/shell/sound.js`), in the games too, unless it is `aria-disabled` or the game answers at once. So a
game plays only what belongs to its own world, and never `click` itself. A move that is not allowed makes no sound, because you see it: `api.sound()`
without a name says that this was the answer, so the shell stays silent too. Keep sounds low and soft, above all those that follow a click: no hiss, no
beeps, nothing that slides upwards. `tests/e2e/sound.mjs` measures how loud each one is.

**Whose turn it is.** A game with turns shows it in its own world, not in a small label:
1. You see it without reading. On your turn the light of the scene is on your side; on your partner's turn it is on theirs, and your controls go
   quiet. Both states look finished.
2. The words "Your turn" stand on an object of that world (a lantern, a neon sign, a cockpit light), in the display font, at least 26 px on a desktop
   and 19 px on a phone, close to where you act and always in the same place. On your partner's turn it says "Ben's turn", in their colour and quieter.
3. When the turn comes to you, that object wakes up once, within 700 ms. It covers nothing and delays no click. With reduced motion it only changes.
4. No other text, no advice, and nothing that keeps blinking.

**Hovering.** What moves under the mouse has to stay under it: a card that rises away from a pointer at its lower edge drops back, rises again,
and trembles. Either let it grow (`scale`), or let the place it rose from still belong to it (`:hover::after` below it).

**Pressing.** A click is lost if its button leaves the page before the mouse lets go, even if the same one or an equal one takes its place at
once. And your partner may do something at any moment. So where both can act at the same time, do not draw what can be pressed anew with every
change of the state: keep the element and change what is different, or remember what it was drawn from. A flag such as "this click was the end of a
drag" is for the mouse only: a click by keyboard has `detail` 0 and always counts.

### Lifecycle

- `mount(root, api)` runs once per match. `root` is a positioned element filling everything under the top bar; `root` never causes
  page scroll. Support 360×640 through 2560×1440; size from `root` (ResizeObserver or container queries), not `window`.
- **Edges of an iPhone.** The shell keeps `root` clear of the clock and the camera. The line at the lower edge is up to you: anything to press there
  gets `env(safe-area-inset-bottom)`.
- **`root` changes its size during a match**: the chat opens beside it in a wide window and below it in a high one. It never leaves less than
  360×592, or 600 px of width in a wide window; where there is no room for that, the chat lies over a part of `root`, which keeps its size.
- **Keys and focus.** Listen for keys on `document` in the bubbling phase only. What is typed in the chat or in the reactions stops before it gets
  there. If you put the focus on a field of yours when a turn begins, the chat takes it back while somebody is writing in it.
- **Phone keyboard.** While it is open, the shell shrinks `root` to the part of the page that can still be seen (`js/core/shell/keyboard.js`,
  visualViewport), about half of its height. A game that follows the size of `root` needs nothing else: make its layout work down to about
  360×300. Text fields need a font size of at least 16 px, or iPhones zoom in. A button that belongs to a field keeps the keyboard open by
  calling `preventDefault()` on `mousedown`. CSS can ask for `:root[data-keyboard]`. An open chat makes way for the keyboard of a game, and
  the game for the keyboard of the chat.
- `update(state, info)` follows immediately, then after every change. `info = { initial, pending }`: `initial` is true on first paint and
  after a resync (render, but play no effects); `pending` is the number of my actions the host has not confirmed yet. A resync also comes when
  the partner's page has reloaded, usually with what is already on screen. Then nothing of mine may be lost: a raised card stays raised, a line
  I am drawing goes on, and clicks keep counting.
- `state` is the full state if `predict`, otherwise `view(state, api.seat)`.
- Optional: show a player's situation in the top bar by dispatching, from inside `root`,
  `new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark: 'alive' | 'ghost' | 'turn' | null, label } })`.
- **Whose turn it is.** Dispatch that event with `mark: 'turn'` for whoever may act (both, if both may) and `null` for whoever may not, after
  every change. When my own seat gets it, the shell plays the `turn` chime 0.6 s later, after your own effects, and while the tab is hidden
  its title says "Your turn" (`js/core/shell/attention.js`). The first paint is silent. A game never plays `turn` itself. To call somebody
  whose mark already was `turn` once more, dispatch `null` first.
- Optional: give one element the attribute `data-result-dock` and the result panel appears there, beside the final position, instead of
  over it.
- A rematch calls `destroy()` and mounts a fresh instance. `destroy()` must remove every global listener, timer and observer.

## Sync

Whoever made the room is the **host** (seat 0), and that page holds the authoritative state. The guest is seat 1.

- `predict: true` (all information is shared; e.g. minesweeper): both sides run `reduce`. My action shows instantly, the host fixes the
  global order, and the guest rebases unconfirmed actions on top of confirmed state.
- `predict: false` (hidden information or turn-based; e.g. Hanabi): the host reduces and sends each seat `view(state, seat)`.

No results, history or analytics are stored. What people write to each other stays in their tab until the room ends, see "Talk".

### Coming back

Whoever has the link can come back at any time, in any browser and any tab, and the game goes on with the same sides.

- **Two stores, one number.** The host stores the whole match (`localStorage`, `mp:room:<code>`). A moment after a change, or at once when the page is
  hidden, the guest gets a copy to keep (`mp:copy:<code>`), scrambled, because the partner's hidden cards are in it. Both carry a `stamp` that only
  grows: the larger one is the newer game. A host who meets a guest with a newer copy borrows it and goes on from there. When the host closes the room
  both are deleted, otherwise 30 days after they were written. If a browser has no space left, the oldest rooms go first (`js/core/copies.js`).
- **What fits.** A copy may have 60,000 characters, because the relays refuse large packets: that is a state of about 40,000. The largest table there
  can be is a full wall in Draw and Guess with 49,600, every other game stays below 16,000. A larger copy is not sent, the guest keeps the last one,
  and the console says so. What a game stores by itself has to come back another day as well, so it belongs into `localStorage`: the ink of Draw and
  Guess does.
- **Who leads.** Whoever made the room or led it last (`mp:host:<code>`), unless this browser has a newer game in which it was the guest. Two guests
  without a host wait until he cannot just be reloading (`leadNew`, `leadLeft` and `leadLost` in `js/core/net/config.js`). Then the one who was not
  the guest in the newest game leads. Of two hosts one steps back: whoever has no partner, or else the older game.
- **Tabs.** Each place belongs to one tab of a browser, and the newest one gets it (`js/core/shell/identity.js`). Only somebody who tries a new room
  alone, with two tabs, gets both places.
- **Another page has my place.** It says where the game is open and offers "Play here". If my old page is still awake on another device, the room is
  full: the message names the two players, and I can say which one I am.

### Versions

Browsers keep files from GitHub Pages for about ten minutes, so after a deploy two friends can run different versions. **Raise `PROTOCOL` in
`js/config.js` whenever two versions could no longer play together**: a changed message, rule or state. The first message each way carries it
(`hello` and `hi` as `v`; the answer to a different number is `{ t: 'version', v }`, a shape that must never change). If the numbers differ, no
game data is exchanged, both players are asked to refresh, and the session emits `version`. The Refresh button fetches every file again past the
browser cache. A running match goes on if it is the guest who had the older version. A host who comes back with a new number drops it, because the
state of one version may not fit the rules of another; the chosen game, its options and the guest stay. A guest's copy from before is not used either.

Trust model: friends. The host's machine necessarily knows hidden information; the UI never shows it.

## Transport (`js/core/net`)

```ts
createTransport({ room: string, role: 'host' | 'guest', clientId: string, mode: 'auto' | 'p2p' | 'relay' | 'local', lag?: number,
  claim?, home?, byHand?, after?, names? }): Transport   // for "Coming back", see connection.js

transport.send(msg, { volatile = false } = {})     // msg: JSON value, to the one partner
transport.on('message', (msg) => {}): off
transport.on('peer', ({ clientId, own }) => {}): off     // a partner page instance appeared (first join OR after its reload). own: a tab of my own browser
transport.on('lead', () => {}): off                 // guest: there is no host, and it is up to this page to come back as one
transport.on('yield', () => {}): off                // host: another page leads and has no partner yet: come back as its guest
transport.on('status', (status) => {}): off
transport.status: { phase, path, rtt, detail }     // 'full' adds moved: 'tab' | 'browser' | null (I play there), names (who plays here), at (for `after`)
transport.close()

phase: 'connecting' | 'waiting' | 'connected' | 'reconnecting' | 'full' | 'failed'
path:  'p2p' | 'relay' | 'local' | null       rtt: ms | null       detail: short human-readable sentence
```

- Non-volatile messages arrive exactly once and in order, across path switches (relay ↔ p2p) and short dropouts, while both pages stay loaded.
- `peer` starts a new stream: anything unacknowledged from before it is discarded, and the session layer re-syncs from a snapshot.
- One partner at a time. A second guest gets `phase: 'full'` while the first is connected; if the first is gone, the newcomer takes the seat.
  Whoever has the copy of the newest game gets it from somebody who came without one, and anybody gets it from a second tab of the host's browser.
  The same `clientId` always gets its seat back: somebody who was already told `full` waits a few seconds after a player vanishes, because that is
  usually a reload.
- A relay can fail in one direction only. Whoever notices (messages stay unconfirmed, or the partner says it lost us) sends on every relay,
  backups included, until the main ones get through again.
- The room code lives in the URL fragment (never sent to any server). Topic names and encryption keys are derived from it by hashing.
  Relays only ever see opaque hashes and ciphertext: no player names, no project name.

## Talk (`js/core/talk.js`)

Reactions, stickers and chat belong to the room. They work in the lobby and in every game, also in those whose rules ask for silence, and no game
hears of them.

```ts
const talk = createTalk({ session, storage })      // storage: sessionStorage. No DOM in here, it also runs in Node
talk.react('😛')                                   // shows here at once, and there if somebody is there
talk.sticker({ id, type, bytes, moving })          // one from js/core/shell/stickers.js
talk.say(text): boolean                            // false if there is nothing to send
talk.log: { id, seat, text, name?, sent? }[]       // sent, on mine: the partner's page has confirmed it
talk.unread, talk.read(), talk.forget()            // forget: the room is gone, and with it what was said
talk.on('react' | 'sticker' | 'chat', fn): off
```

Everything travels as `session.tell(kind, payload)`, beside the messages of the game. The kinds are listed at the top of the file.

- **Reactions.** The emoji itself is sent, and `isEmoji()` decides on arrival whether it is one. What somebody uses most comes first in their
  panel (`localStorage`, `mp.reactions`).
- **Stickers** are picture files that were picked, pasted, dropped or inserted by a phone keyboard. They stay in this browser (IndexedDB `mp`, at
  most 60) until they are removed. `picture.js` copies only the parts of a file that make up the image, once when it is added and once more when it
  arrives, so a place, a camera or anything behind the end stays behind.
- **Limits of a sticker**: PNG, GIF, WebP or JPEG by its bytes, 500 KB, 1024 px, 600 frames. A still one is made smaller to 512 px and about
  120 KB. A moving one that fits stays as it is; a larger one becomes a smaller WebP of its first 5 seconds where the browser has `ImageDecoder`,
  and is refused with a reason where it has not.
- **On its way.** Using one sends its id and size. A page that does not know it asks for the pieces: 12,000 characters each, four on their way at a
  time, 30 ms apart, so a move of the game never waits behind a long queue. It then stays in the memory of that page, and the id is enough. Each
  use lets the partner fetch it once, and nobody can fetch one that was not used. Through the public relays 185 KB took 1.0 s and 494 KB 2.3 s
  (December 2026; the MQTT brokers returned packets of 100,000 bytes, the backup relays state 131,072 and more).
- **Chat.** The last 200 messages, up to 500 characters each, in `sessionStorage` (`mp:chat:<seat>`). They survive a rematch, another game and a
  refresh. They end with the room: for whoever leaves it, for both when the host does, and when that tab opens another one. A message says "Not sent
  yet" until the partner's page has confirmed it. If that page was away it goes out again, and one that arrives twice is recognised by its id.
- **Too much at once.** What arrives together is stored and painted together, ten times a second. At most 13 things float at a time, one sticker of
  each player among them.

## URLs

- `./` home. `./#r=<code>` a room.
- Dev query params: `?net=local|auto|p2p|relay`, `&role=host|guest`, `&cid=<clientId>`, `&name=<name>`, `&lag=<ms>` (local transport),
  `&auto=<gameId>` (host starts it once both are in), `&opts=<json>`, `&seed=<seed>`, `&debug=1` (exposes `window.__mp`).
- `window.__mp = { session, transport, talk, api, state }` in debug: `state` is always the latest state passed to `update`.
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
  is the second lock: no inline scripts or handlers, no code from elsewhere. A picture counts only after `picture.js` has read its bytes: never
  SVG, whatever it is called. The same goes for the state in `reduce` and `view`, because a host can go on from the copy of the guest: a number
  that says how often a loop runs is checked first. `tests/e2e/safety.mjs` plays a hostile partner.
- Never rely on colour alone. Keyboard focus visible. Respect `prefers-reduced-motion`.
- `data-testid` on every control a test needs.
- UI copy: plain, short, sentence case. Say what a button does.
- No hand-holding. Controls stay on screen in one place and a move takes one click. Show what happened, not advice, inferred notes,
  instructions or captions. Help belongs in "How to play".
