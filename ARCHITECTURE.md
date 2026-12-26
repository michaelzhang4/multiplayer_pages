# Architecture

Games for up to four people on a static site. No build step, no backend, no accounts, no stats.
Somebody opens a room and sends the link, and whoever has it can play. Everything is plain ES modules served from the repo root by GitHub Pages.

This document is the **contract** between modules. If code and contract disagree, fix one of them in the same change.

## Layout

```
index.html                 entry point (all URLs relative: the site lives under /<repo>/)
css/tokens.css             design tokens (names are contract)
css/app.css                shell styles + shared component classes
js/main.js                 boot
js/start.js                beside it: starts the site again if old and new files do not fit together, see "Versions"
js/config.js               APP_NAME, player colour palette, PROTOCOL (see "Versions")
js/core/rng.js             seeded RNG (deterministic)            createRng(seed), randomId()
js/core/dom.js             el(), render(), clamp()
js/core/ui.js              toast(), modal(), openDialog(), result panel
js/core/guide-art.js       signs for the pictures in "How to play"
js/core/sound.js           sound effects: made with WebAudio, or a recording where one fits better
js/core/clips.js           which effect plays which recording in sounds/*.wav (sources: sounds/SOURCES.md)
js/core/session.js         who is in a room, which page runs it, and the match they play, see "Rooms" and "Sync"
js/core/copy.js            what every page keeps of its room, and which of two copies counts
js/core/people.js          the four places: names, colours and flags, no two alike
js/core/bots.js            who sits on the seats that nobody takes: their names and colours, see "Bots"
js/core/values.js          checks for what other pages send, and the hash of a state
js/core/talk.js            reactions, stickers and chat between the pages, see "Talk"
js/core/emoji.js           the emoji on offer, and the check that something is one
js/core/picture.js         reads PNG, GIF, WebP and JPEG by their bytes and copies nothing but the image
js/core/overlay.js         shared drawing + the live cursors of the others over any board
js/core/flags.js           player flag/emblem artwork
js/core/shell/*            home, lobby, bench, top bar, game host, the panels for reactions and chat, the stickers of this browser
js/core/net/connection.js  createTransport(): WebRTC (Trystero) + encrypted relay fallback, a link to every other page of the room
js/core/net/config.js      relay lists, STUN/TURN servers (add your own TURN here)
js/core/net/local.js       BroadcastChannel transport for dev/tests (?net=local)
js/core/net/old.js         tells pages from before rooms were for four that they have to refresh
js/vendor/*                pre-bundled third-party code, committed (never hand-edited)
js/games/registry.js       list of games: one line per game
js/games/_template/        smallest complete game for two, copy it to start a new one (listed only with ?debug=1)
js/games/_cards/           smallest complete game for two to four, with hidden cards, bots, and somebody who is gone (listed only with ?debug=1)
js/games/<id>/index.js     game definition (default export)
js/games/<id>/logic.js     pure rules: no DOM, no Date, no Math.random; runs in Node
js/games/<id>/view.js      rendering + input
js/games/<id>/guide.js     the pages of "How to play"
js/games/<id>/bot.js       what a bot does next, in games that have one
js/games/<id>/style.css    styles, every selector scoped under .g-<id>
dev/serve.mjs              static dev server        node dev/serve.mjs 5173 [--prefix=/multiplayer_pages]
dev/harness.html           one to four people side by side in one page (one iframe each, local transport), and up to three bots
tests/unit/*.test.mjs      node --test. world.mjs has the pages of a room in virtual time: they find, lose and leave each other in any order. storm.mjs makes up
                           whole evenings of that kind by itself: node tests/unit/storm.mjs 1 2000, with `sleep` at the end for phones that fall
                           asleep, and with `bots` or `botssleep` for one to four people against bots. net-storm.mjs does the same with the real
                           connection underneath. bot-play.mjs plays whole matches with a bot on every seat, measures what they cost and lets
                           two kinds of them play against each other
tests/e2e/*.mjs            Playwright, launch with { channel: 'chrome' }. run.mjs runs all of them, flow.mjs plays the whole site,
                           rooms.mjs is about one, three and four in a room, also with bots, guide.mjs reads every guide, sound.mjs measures how loud every
                           effect is, hover.mjs and comeback.mjs check what is said about hovering and about a partner who comes back
                           below, in every game, comeback.mjs also the ways back into a room from other tabs and browsers, over the
                           relays in broker.mjs, net.mjs is about the connection, some of it over the public relays, talk.mjs is about
                           reactions, stickers and chat, also through a relay with a packet limit, iphone.mjs imitates an iPhone: the clock and
                           the camera over the page, and Safari's rules for sound,
                           loading.mjs refuses files, as the server does it now and then, release.mjs has old files in the cache of the browser and
                           new ones on the server. With --webkit it runs in the engine of Safari
tests/fixtures/*           pictures with a place, a camera or a text hidden in them, and a writer of moving GIFs
```

## Adding a game

1. Create `js/games/<id>/` with `index.js`, `logic.js`, `view.js`, `style.css`.
2. Add one entry to `js/games/registry.js`.
3. Open `dev/harness.html?game=<id>` to play all seats, with `&seats=3` or `4` if more than two can play. `&seats=1&bots=3` is one person against three bots.

### Registry entry (light, loaded up front)

```js
{ id: 'minesweeper', name: 'Minesweeper', icon: '💣', players: [2, 4], load: () => import('./minesweeper/index.js') }
```

`players` says how few and how many can play it. Without it a game is for exactly two, and with `[1, 4]` one can play it alone. `bots: true`: bots may take the
seats that people leave free, see "Bots". The lobby offers whatever works with everybody who is in the room.

### Game definition (default export of `js/games/<id>/index.js`)

```js
export default {
  id: 'minesweeper',
  styles: new URL('./style.css', import.meta.url).href,   // loaded before mount()
  predict: true,          // see "Sync"
  options: [              // rendered by the lobby; everybody may change them
    { key: 'size', label: 'Board', type: 'select', default: 'medium',
      choices: [{ value: 'small', label: 'Small', hint: '9×9 · 10 mines' }] },
    { key: 'w', label: 'Width', type: 'range', min: 8, max: 40, step: 1, default: 20, showIf: (o) => o.size === 'custom' },
    { key: 'x', label: 'Something', type: 'toggle', default: false, hint: 'one short sentence' },
  ],
  guide: () => import('./guide.js'),   // the pages of "How to play", see "Guide"
  logic: { setup, reduce, view, isOver, away },
  goOn: (state, seats) => null,        // optional, see "Somebody is gone"
  bot: () => import('./bot.js'),       // only with `bots: true` in the registry, see "Bots"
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
setup({ seed: string, options: object, startingSeat: number, seats: 1 | 2 | 3 | 4 }) => state   // seats are 0 … seats-1. As many as `players` allows
reduce(state, action, { seat: number, now: number }) => state  // SAME reference if illegal or no-op
view(state, seat) => redactedState                             // only used when predict === false
isOver(state) => boolean
away(state, seat, gone: boolean, { now: number }) => state     // only for games that more than two can play, see "Somebody is gone"
```

- State is plain JSON (no `undefined`, `Map`, `Set`, typed arrays, class instances).
- Never mutate the incoming state. Never throw on bad actions: validate everything, return the same reference.
- `now` is the clock of the room in ms. It is the only time source allowed in logic.
- `options` arrive already defaulted, but clamp numeric ranges anyway. No option is called `seats`: that is where the lobby keeps how many sit at the table.
- Keep `state.last = { n, type, seat, ... }` where `n` increases by one per applied action. Views play sounds/animations when
  `n` grows. A predicted action and its confirmation carry the same `n`, so effects never fire twice.

### Somebody is gone

Phones fall asleep and people have to go. A match of two waits for the other one. With three or four it must not wait for ever: after 15 seconds the
others can press "Go on without Ben", and if Ben has left on purpose the game goes on by itself. Then `away(state, seat, true)` is called. From that
moment the game passes over this seat: their turn is skipped, and a choice they would have to make is made in the simplest harmless way. When Ben is
back, `away(state, seat, false)` follows, and he plays on.

- The state remembers it by itself, as `state.away: boolean[]`. Everybody may be away at once: nothing may loop then.
- `goOn(state, seats)` in `index.js` can give the button other words, if going on without these seats means more than usual, for example that the game
  ends. `state` is what this page is shown. `null` keeps the usual words.

### Bots

Bots are opponents, for games in which people play against each other. In a game that is played together nobody is replaced by one. They play like a friend
who knows the game well: weaker than an expert because they do not count cards and look no further than their own move, never because they play badly on
purpose. There is one level. This is what a game has to bring. How many there are, where they sit and who asks them is the business of the room, see "Rooms".

```js
// js/games/<id>/bot.js: pure like logic.js, no DOM, no Date, no Math.random. It never throws, changes nothing it is given, and runs in Node
/** What this seat does next, or null if there is nothing for it to do now. */
export default function bot(state, seat, { random, options, now, since }) { return null /* or */ || { action, after }; }
```

- `state` is what a person on this seat is shown: `view(state, seat)`, or the state itself with `predict`. If there is anything in it that nobody can see on
  the screen, the order of a pile for example, the bot leaves it alone.
- `random()` gives 0 to 1, and for the same position always the same row of numbers. A bot has no memory: the same position, the same answer. Another page may
  have to go on in the middle of a thought, and it comes to the same move.
- `action` goes through `reduce()` like that of a person, `after` so many ms after `since`, the moment this position began. `now` is the clock of the room.
  Whenever the state changes before that, the bot is asked again, and what it had in mind is forgotten.
- The page that runs the room asks, once after each change, one bot after the other, each in a task of its own. So a question must be cheap: 1 ms on average.
- A bot has no page. Nothing in a match may wait for an answer from there: what a person would have to confirm, the bot answers with an action.
- How a round has ended stays there until a person goes on. No bot does that, somebody may still be reading.
- What `reduce()` does not take is written to the console, and that bot is not asked again before something changes.
- `js/games/_cards/bot.js` is the smallest one. `tests/unit/bot-play.mjs` plays whole matches with them in no time, and `bot-games.test.mjs` plays every game
  in a real room, with people who come and go.

### `api` (given to `mount`)

```ts
api.seat: number                // me, 0 … seats-1
api.other: 0 | 1 | null         // the partner, or the bot in their place. Only with two seats: a game that more can play never uses it
api.players: Player[]           // live, one per seat of the match: { seat, name, color, flag, connected, left, passed, bot }
                                // left: gone on purpose. passed: the match goes on without them for now, see "Somebody is gone"
                                // bot: always connected, and its flag is the head of a robot. Nothing is sent to it, see "Bots"
api.options                     // options of this match
api.round: number               // 1, 2, 3… increases with each rematch
api.dispatch(action)            // submit an action as my seat
api.now(): number               // the clock of the room, as well as this page knows it; compare with times stored in state
api.send(type, payload, { volatile = false, to } = {})   // to everybody else in the match, or only to the seat `to`. Not part of the game state
api.on(type, (payload, seat) => {}): off             // receive it. seat: who sent it, never me
api.onPlayers((players) => {}): off                  // name/colour/connection changed
api.toast(text, { tone: 'info' | 'good' | 'bad', ms })
api.sound(name)                 // win lose card … and the sounds of each game's own world (EFFECTS in js/core/sound.js). No name: silence. See "Sound"
api.result({ tone: 'win' | 'lose' | 'neutral', title, subtitle, next }) // standard end panel: Play again / Change game / View board
                                // next: { label, options } adds a button: the same game again with these options changed, say the next level
api.rematch(options)            // game over: restarts for everybody at once, with these options changed. Mid-game: asks the others first, only without options
api.lobby()                     // back to game selection for everybody (confirms if mid-game)
```

`volatile` messages may be dropped or thinned; use them for cursors and hover. Everything else is reliable and ordered.

**Sound.** The shell clicks for every button (`js/core/shell/sound.js`), in the games too, unless it is `aria-disabled` or the game answers at once. So a
game plays only what belongs to its own world, and never `click` itself. A move that is not allowed makes no sound, because you see it: `api.sound()`
without a name says that this was the answer, so the shell stays silent too. Keep sounds low and soft, above all those that follow a click: no hiss, no
beeps, nothing that slides upwards. `tests/e2e/sound.mjs` measures how loud each one is. An iPhone stops the music of other apps for
our sounds and plays them on silent. So there the start page is quiet, and whoever leaves the room gets the speaker back (`soundIn` in `js/main.js`).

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
  after a resync (render, but play no effects); `pending` is the number of my actions that nobody has confirmed yet. A resync also comes when
  another page has taken over, usually with what is already on screen. Then nothing of mine may be lost: a raised card stays raised, a line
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

## Rooms (`js/core/session.js`, `copy.js`, `people.js`)

A room belongs to everybody who has its link. It does not matter who made it, who opened it first, or on which device. There is room for four people.
Every page keeps a copy of all of it: who is here, the lobby, and the match with its whole state. The copy is also in `localStorage` (`mp:room:<code>`,
the last 12 rooms, for 30 days after the last visit). So a match goes on as long as anybody still has it, and no page must stay open for the others.

**One page runs the room**, the host. It puts what people do in order and tells the others. That is a technical matter: nobody on the screen hears of it,
and it has nothing to do with seats. When it goes, another page takes over within a few seconds and goes on from the newest copy anybody has.
- The host claims the room with a number, `term`. The higher one wins, at the same height the smaller page id, and everybody passes it on. So two that
  could not see each other for a while find out quickly which of them it is. If somebody still waits for another host with that number who is gone, the
  one who is there takes a higher one.
- Everybody comes to the same answer who should run it (`rank`): the newest copy first, then rather a computer than a phone, then whoever is here longest.
- Two pages may have no way to each other while a third one hears both. Whoever is told of a host that only others can hear waits two seconds and asks one of
  them to run the room (`lead`): rather one that hears that host than one that has only been told of it, too (`far`), and not the same one again. Then it
  waits for the answer. A page that has been silent for three minutes is given up, but it may still be there for others, and then the same holds.
- Whoever claims the room and does not know that somebody else runs it is told so.
- **What two people have seen together must not disappear because somebody went on alone.** So of two copies the one counts that two of those who play have
  shared last (`shared`), and after that the later one (`beats` in `copy.js`). Every page tells the host how much it has (`got`), so the host knows what
  only its own screen has shown so far, and passes it on (`pong`). A room where nobody has ever played gives way to what an old tab remembers of it, and
  it never replaces a match in the storage.
- To come in, to sit down or to close a result is no move: it makes a copy newer by a hair, so it never beats what others have done elsewhere, or a match
  that waits for them. The same goes for what a bot does, or it would undo what a person has done meanwhile on another page.
- What one person plays alone gives way as soon as others have played in the room after that, but not to an old evening they remember, and not to a lobby
  in which they only sit (`sharedBeside`).
- A new host first asks for every copy that counts more than its own. Until it has looked at those, nobody is told how things stand. A copy is only as new
  as the match in it: whoever has heard that a match has begun, but does not have it yet, does not claim to know the latest.
- Nobody tells a phone that it was asleep, and whoever ran the room before still thinks so. Every page has a pulse of its own: if that has stood still, it
  asks the others before it does anything as the host, and a tap waits for the answer. They may have gone on long ago.
- What people do is numbered by their page, and the match knows the last number of each page (`done`). Whatever is missing goes out again. So a move
  counts exactly once, whoever runs the room by then. A move that changed nothing is forgotten: on another copy it might do something nobody expects any
  more. So is a move for a table that the others have left behind with "Go on without Ben", or that I have played on elsewhere. The same goes for what they
  want in the lobby: a click on Start is a part of the lobby, the next host sees it and goes on.
- A tab that was asleep looks into the storage before it goes on alone: a newer tab of the same person may have played on, and be closed by now.
- States contain times. The clock of the room goes on when another page takes over, and everybody measures how far their own is from it.

**Person, place, seat.** A person is a random id, the same for every tab and every visit of a browser (`mp:me:<code>`). They have a place in the room,
0 to 3, with a name, a colour and a flag of their own. A match has seats, 0 to `seats - 1`: `match.seats` says which place sits where. Games only know
seats.
- The newest page of a person counts. The older one says "Your seat is open somewhere else", and "Play here" brings it back. Two people at one browser
  press "Join as another player" there.
- Whoever comes back gets their seat. In another browser nobody knows them, so the same name is the same person. Without a name they are the one who is
  missing, if exactly one is, after 6 seconds, and they give the seat back if the real one returns within 15. A phone that only wakes up does not count for
  that: it fell silent because somebody has pressed "open in the browser" there. Otherwise they sit on the bench and can say "I am Ann".

**The bench.** Whoever comes in during a match sees what is played and by whom, can chat, and takes part in the next one. Whoever has no name yet can say it
there. For those who play nothing happens, except for a line that says who is here. If a seat is empty, or a bot sits on it, somebody on the bench can take it.

**One person.** A room of one is a room like any other, and its link works. "Play alone" on the start page makes one, and this browser remembers what it
is for (`identity.js`). As long as nobody else has ever been in it there is nobody to wait for: the page runs the room at once, also without a connection,
the lobby has only the games that one person can play, and there is no chat and no mark about the connection. When somebody comes in it is an ordinary
room for good.

**Bots in a room.** In some games they take the seats that nobody has. They belong to the match and not to the room, which has four places for people: in
`match.seats` the numbers from 4 on are bots (`bots.js`). They have no page, they are never away, and they are never the host.
- How many there are is a part of the lobby, like an option of the chosen game. It is kept as the number of seats at the table, so whoever comes in takes the
  seat of a bot, and with friends there is none unless somebody wants one. Whoever takes the seat of a bot in the middle of a match keeps it: if they leave,
  no bot comes back.
- Start and "Play again" carry how many bots were on the button, and there are never more than that. If they are meant for somebody who is only refreshing the
  page, no bot takes that seat.
- The host asks them (`think`) and carries out what they do, like every other move. Only on its page do they have anything in mind. If another page has to take
  over it asks again, and they begin to think from that moment on. The same goes for a page that was asleep.
- They stand still while nobody who plays is looking. Every page says with its pings whether it is in the background. Browsers slow down the timers of such a
  page, so if it runs the room for others, their messages wake the bots, too.
- A bot is no witness: what somebody plays alone is never `shared`. Yet it is not lost when a friend comes in who remembers a later evening than this browser
  does. If nothing is running in that copy, the match of the one who plays goes on. A match that waits for both of them comes first.

**When somebody is gone.**

| | in a match of two | in a match of three or four |
|---|---|---|
| closed the page, lost the connection | the match waits, for as long as it takes | the same, and after 15 seconds "Go on without Ben" |
| pressed "Leave room" | the match is over for both, the other one is in the lobby | it goes on without them by itself. When fewer than two are left, bots included, it is over |
| comes back | goes on where they were | plays again from now on |

One person alone, or against bots only, has nobody who would go on without them. The match waits until they open the room again, unless they press "Leave".

Start and "Play again" wait up to 15 seconds for somebody who has only just gone. Most likely they are refreshing the page, and it is meant for the same people.

Leaving a match of two is final for that match, also for the copy of a phone that was asleep at that moment (`ended`). A match that is over stays on the
screen until somebody presses a button: people look at the result together, and one of them always leaves first. The link stays good in every case.

**How many can play** stands in the registry (`players`, `bots`). The box of a game says how many people that means: "2 players", or "1–2 players" where a
bot can take the other seat. With three or four people, a game for two is closed, and the others stand first. The game that was chosen stays chosen when
somebody comes in.

## Sync

- `predict: true` (all information is shared; e.g. minesweeper): every page runs `reduce`. My action shows instantly, the host fixes the global order,
  and everybody else puts their unconfirmed actions on top of the confirmed state.
- `predict: false` (hidden information or turn-based; e.g. Hanabi): the host reduces, and each screen gets `view(state, seat)` only.

In both cases the other pages replay every step on their own copy, and a hash shows whether it is the same. If it is not, they ask for the whole state.

No results, history or analytics are stored. What people write to each other stays in their tab until they leave, see "Talk". What a game stores by itself
has to come back another day as well, so it belongs into `localStorage`: the ink of Draw and Guess does.

Trust model: friends. Every copy knows hidden information, or nobody could go on without the others. The screen never shows it, and in the storage it is
scrambled, so that nobody reads it by accident.

### Versions

Browsers keep files from GitHub Pages for about ten minutes, so after a deploy friends can run different versions. **Raise `PROTOCOL` in
`js/config.js` whenever two versions could no longer play together**: a changed message, rule or state. The first message each way carries it
(`hello` as `v`; the answer to a different number is `{ t: 'version', v }`, a shape that must never change). If the numbers differ, no game data is
exchanged, everybody is asked to refresh, and the session emits `version`. The Refresh button fetches every file again past the browser cache. A match of
another version is not taken over, because its state may not fit the rules of today; the people, the chosen game and its options stay. If the files of the
connection do not fit the rest, a page fetches everything again by itself, once: they are the last to load, so they can be older in the cache.

Old and new files also meet in one browser. A refresh only asks for `index.html` again and takes the rest out of the cache, and what it asks for later
may be older than what it has. Two things look after that:

- `js/start.js` runs beside `main.js`. If the site could not start, it fetches everything again and starts once more. If that does not help it says so, with
  a button. On the start page it also asks the server for `js/config.js`, and does the same if the `PROTOCOL` in there is higher: only in the first five
  seconds, and only if nobody has clicked or typed. By itself it does this once in ten minutes, never in a room for being old, and never where the browser
  cannot remember that it has.
- For ten minutes after a browser has first run a new `PROTOCOL`, the files of a game are fetched again before it opens (`js/core/shell/fresh.js`). If they
  have not changed that is one short answer for each, and if there is no answer at all the game opens after three seconds with what there is.

`start.js` can be ten minutes old itself, or the only new file. So it imports nothing at the top, hardly ever changes, and counts on four things that have to
stay as they are: `js/main.js` starts the site, `js/config.js` says `PROTOCOL = <number>`, `js/core/shell/fresh.js` exports `reloadFresh(may)`, and `#app` is
empty until the site is there.

Pages from before rooms were for four speak another language. `js/core/net/old.js` answers them just far enough that they ask to be
refreshed. The new pages go on, and their lobby says that such a page is open somewhere.

## Transport (`js/core/net`)

```ts
createTransport({ room: string, me?: string, mode: 'auto' | 'p2p' | 'relay' }): Transport    // connection.js, or createLocalTransport({ room, lag, me }) in local.js

transport.me: string                               // the id of this page: a new one with every load
transport.links: { id, live, path, rtt }[]         // every page this one is connected to
transport.send(msg, { to, volatile = false } = {}) // msg: JSON value. to: one page, otherwise all
transport.on('message', (msg, from) => {}): off
transport.on('peer', ({ id }) => {}): off          // another page is here. Both start afresh with each other
transport.on('link', ({ id, live, silent }) => {}) // it does not answer any more, or it does again. silent: ms since its last sign of life
transport.on('gone', ({ id, why }) => {}): off     // why: 'bye' it was closed, 'lost' it has been away for too long
transport.on('status', (status) => {}): off
transport.status: { phase, path, rtt, detail, old } // all links in one word. old: a page from before rooms were for four is open somewhere
transport.check(id)                                // somebody waits for the answer: is it still there?
transport.close()

phase: 'connecting' | 'waiting' | 'connected' | 'reconnecting' | 'failed'
path:  'p2p' | 'relay' | 'local' | null       rtt: ms | null       detail: short human-readable sentence
```

- There are no roles: every page has a link of its own to every other one. Of two, the page with the smaller id names their pairing, so both always
  mean the same one. No name is used twice: a page that slept for ten minutes still has its old stream, but the other one gave it up after three. It
  refuses the old name, and the two start afresh.
- Non-volatile messages arrive exactly once and in order, across path switches (relay ↔ p2p) and short dropouts, while both pages stay loaded.
- `peer` starts a new stream: anything unconfirmed from before it is discarded, and the session tells the other page how things stand.
- A direct connection is tried with everybody. Whoever cannot have one is reached through the relays, and the others still talk directly.
- A relay can fail in one direction only. Whoever notices (messages stay unconfirmed, or the other page says it lost us) sends on every relay,
  backups included, until the main ones get through again.
- A line can be slow. Something counts as lost only after a few times as long as this line usually takes, and the first repeat takes the other relays.
- Relays refuse large packets. What is large is packed (`crypto.js`), if the other page can unpack it, and a message of more than 48,000 characters goes out
  in pieces of 30,000 (`stream.js`). So there is no limit for the state of a game, but a small one arrives sooner.
- The room code lives in the URL fragment (never sent to any server). Topic names and encryption keys are derived from it by hashing. Each page listens
  to one topic of the room and to an inbox with a random name. Relays only ever see such names and ciphertext: no player names, no project name.
- `old.js` tells pages from before rooms were for four that they have to refresh, see "Versions".

## Talk (`js/core/talk.js`)

Reactions, stickers and chat belong to the room. They work in the lobby, on the bench and in every game, also in those whose rules ask for silence,
and no game hears of them.

```ts
const talk = createTalk({ session, storage })      // storage: sessionStorage. No DOM in here, it also runs in Node
talk.react('😛')                                   // shows here at once, and there if somebody is there
talk.sticker({ id, type, bytes, moving })          // one from js/core/shell/stickers.js
talk.say(text): boolean                            // false if there is nothing to send
talk.log: { id, place, text, mine, name?, sent? }[] // name: of the others. sent, on mine: somebody has it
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
  use lets everybody fetch it once, and nobody can fetch one that was not used. Through the public relays 185 KB took 1.0 s and 494 KB 2.3 s
  (December 2026; the MQTT brokers returned packets of 100,000 bytes, the backup relays state 131,072 and more).
- **Chat.** The last 200 messages, up to 500 characters each, in `sessionStorage` (`mp:chat:<person>`). They survive a rematch, another game and a
  refresh, and they are gone for whoever leaves the room or opens another one in that tab. A message goes to each of the others alone and says "Not sent
  yet" until their pages have confirmed it. If one was away it goes out again, and one that arrives twice is recognised by its id. Whoever comes in later
  does not get what was said before.
- **Too much at once.** What arrives together is stored and painted together, ten times a second. At most 13 things float at a time, one sticker of
  each person among them.

## URLs

- `./` home. `./#r=<code>` a room.
- Dev query params: `?net=local|auto|p2p|relay`, `&role=host|guest` (which of two pages runs the room, if both can), `&cid=<person>`, `&name=<name>`,
  `&seat=0…3` (the place I would like), `&lag=<ms>` (local transport), `&auto=<gameId>` (starts it once `&seats=1…4` people are in, with `&bots=0…3`),
  `&opts=<json>`, `&seed=<seed>`, `&debug=1` (exposes `window.__mp`).
- `window.__mp = { session, transport, talk, api, state }` in debug: `state` is always the latest state passed to `update`.
- `dev/harness.html?game=<id>&seats=4&lag=80&seed=1&opts={...}` embeds one page per player (`?role=host&cid=A&seat=0`, `?role=guest&cid=B&seat=1` …). ✕ closes one,
  ↻ refreshes it, or opens it again with the link. `&seats=1&bots=3` is one person against three bots.

## Overlay (`js/core/overlay.js`)

```ts
const overlay = createOverlay({
  api,
  board,      // element whose box is the coordinate space (0,0)-(1,1); everybody sees marks over the same squares at any zoom
  surface,    // positioned element the canvas covers (contains board; default: board). Marks may extend outside the board
  toolbar,    // element to fill with drawing tools
  hotkey: 'd' // tap toggles the pen, hold draws only while held
});
overlay.mode                  // 'off' | 'pen' | 'erase'
overlay.setMode(mode)
overlay.onMode(fn): off
overlay.setGhost(seat, bool)  // draws that player's cursor as a ghost; if it is me, plain dragging draws (I cannot play any more)
overlay.ping(x, y)            // ripple at board coordinates, visible to everybody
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

Runtime variables on `:root`: `--p0` … `--p3` (player colours by seat), `--me`, and `--partner` in a match of two.

## House rules

- Vanilla ES modules, modern evergreen browsers. No framework, no runtime CDN requests.
- Everything from another page is untrusted, including the state a host sends: names and text go into text nodes only, and a value
  from the state enters markup only after checking it against a fixed list or as a number. The Content-Security-Policy in `index.html`
  is the second lock: no inline scripts or handlers, no code from elsewhere. A picture counts only after `picture.js` has read its bytes: never
  SVG, whatever it is called. The same goes for the state in `reduce`, `view` and `away`, because a page can go on from the copy of another one: a
  number that says how often a loop runs is checked first. `tests/e2e/safety.mjs` plays a hostile partner.
- Never rely on colour alone. Keyboard focus visible. Respect `prefers-reduced-motion`.
- `data-testid` on every control a test needs.
- UI copy: plain, short, sentence case. Say what a button does.
- No hand-holding. Controls stay on screen in one place and a move takes one click. Show what happened, not advice, inferred notes,
  instructions or captions. Help belongs in "How to play".
