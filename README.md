# Tandem

Games for up to four friends in the browser. Somebody opens a room and sends the link, and whoever has it can play.
If nobody else is around, press "Play alone".
No accounts, no stats, no backend: static files on GitHub Pages, and the browsers talk to each other.

For up to four:

- **Minesweeper**: clear the field, alone or together. With friends everybody has one life, and you draw on the board to show what you mean.
- **Hanabi**: you see everybody's cards except your own. Give hints and build all five fireworks.
- **Draw and Guess**: one draws, everybody else guesses. Fill the wall with your pictures.
- **Lantern Rush**: spot three lantern cards that belong together before the others do.
- **Seven or Bust**: one more card, or stay? The same number twice and you are bust.
- **Spice Caravan**: collect traders who turn mustard into chilli, bay and cloves, and deliver what the night market orders.

For two:

- **Word Spies**: 25 words and a different key for each of you. One-word clues, sent in the game.
- **Land the Plane**: two pilots, eight dice and 21 flights, and no talking once you have rolled.
- **Metal Market**: collect six metals and sell them before the price drops.
- **Monster Match**: match gems to power your two monsters, evolve each of them up to twice and win the battle. In each of the six arenas a match of four or five does something else to the board.
- **Packmates**: raise two teams side by side, out of 38 kinds of pets, trade pets and relics, and win nine fights together, through the sea, the volcano and the sky. Three hearts for both.

With three or four people in the room, the games for two are closed until two are left.

On your own, with "Play alone" on the start page:

- **By yourself**: Minesweeper and Lantern Rush.
- **Against bots**: Metal Market and Monster Match against one, Lantern Rush, Seven or Bust and Spice Caravan against up to three. They play like a friend
  who knows the game well.

A friend can come in at any time, with the same link, and take the seat of a bot. And with two or three of you, bots can fill the table in those last three
games. They are always opponents: the games you play together have none.

Beside every game: reactions with any emoji or your own stickers, and a small chat.

## Stickers from WhatsApp

No web page can open the sticker collection of WhatsApp, but the picture files work. React > Add takes them, once: they stay in that browser.

- **Android**: Add > Files > internal storage > Android > media > com.whatsapp > WhatsApp > Media > WhatsApp Stickers. The newest `STK-….webp` are
  the ones you got last.
- **iPhone**: send the stickers to yourself, then export that chat with its media, save it to Files and open the zip. Add > Choose Files.
- **Computer**: in WhatsApp Web, right-click a sticker > Save image as, then add the file or drop it on the page. Copy image and Paste works too,
  but a moving sticker then stands still.

As of December 2026. Some of WhatsApp's own animated packs are not picture files (`.was`), those cannot be added.

## Run it locally

```
node dev/serve.mjs 5173
```

- `http://localhost:5173/` is the site. Open the invite link in a second tab and press "Join as another player" to play both seats.
- `http://localhost:5173/dev/harness.html?game=minesweeper` shows both players side by side, without a network.
  Add `&seats=4` for four players, `&seats=1&bots=3` for one against three bots, `&lag=150` to feel a slow connection, `&seed=1` for the
  same deal every time.
- `node dev/serve.mjs 5173 --prefix=/multiplayer_pages` serves it under a sub-path, like GitHub Pages does.

Tests: `npm install` once, then `npm test` (rules and sync) and `npm run test:e2e` (real browsers, needs Chrome).
The site itself needs no install and no build.

## Publish on GitHub Pages

1. Push to the `main` branch.
2. In the repository: Settings > Pages > Build and deployment > Deploy from a branch > `main`, `/ (root)` > Save.
3. After a minute the site is at `https://<user>.github.io/<repo>/`.

## Add a game

1. Copy `js/games/_template/` (a complete tic-tac-toe) to `js/games/<id>/`, or `js/games/_cards/` for a game that three and four can play, too.
2. Add one entry to `js/games/registry.js`.
3. Open `dev/harness.html?game=<id>`.

A game is a set of pure functions (`setup`, `reduce`, `view`, `isOver`) plus a `mount()` that draws. If people play against each other,
a `bot.js` can take the seats that stay free. Sync, reconnecting, rematches, the lobby and the result panel come with the shell. The full contract is in [ARCHITECTURE.md](ARCHITECTURE.md).

## How the connection works

- The room code is the part of the link after `#`. Browsers never send that part to a server.
- The browsers find each other through public relays. The relays see only hashes and encrypted data.
- Then they connect directly with WebRTC. If a network blocks that, play continues through the encrypted relay, a little slower.
- One of the browsers runs the game. It does not matter which one: when it is closed, another one goes on. Every browser keeps the room for 30 days, so
  with the same link you go on where you stopped, also in another browser or on another day.

### Add a TURN server

A TURN server helps when two players are behind strict networks. Add yours to `TURN_SERVERS` in `js/core/net/config.js`:

```js
{ urls: ['turn:turn.example.com:3478'], username: 'user', credential: 'secret' }
```

Everything in this repository is public, so use credentials that are limited or short-lived.

## Change the look

The name and the player colours are in `js/config.js`. Colours, fonts and radii are in `css/tokens.css`.

## Credits

- Display font: Bricolage Grotesque, SIL Open Font License (`assets/fonts/OFL-bricolage-grotesque.txt`).
- Recorded sounds: Kenney, Creative Commons Zero (`sounds/SOURCES.md`). The other sounds are made in the browser.
