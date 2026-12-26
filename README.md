# Tandem

Two-player games in the browser. One player makes a room, sends the link, and both play.
No accounts, no stats, no backend: static files on GitHub Pages, and the two browsers talk to each other.

Games so far:

- **Minesweeper**: clear the field together, one life each, and draw on the board to show what you mean.
- **Hanabi**: you see only your partner's cards. Give hints and build all five fireworks.
- **Word Spies**: 25 words and a different key for each of you. One-word clues, sent in the game.
- **Land the Plane**: two pilots, eight dice, no talking once they are rolled.
- **Metal Market**: collect six metals and sell them before the price drops.
- **Draw and Guess**: take turns drawing and hang ten pictures together.
- **Monster Match**: match gems to power your two monsters, evolve each of them up to twice and win the battle. Each of the six arenas has a race of its own and asks for another plan.
- **Lantern Rush**: spot three lantern cards that belong together before your partner does.
- **Packmates**: raise two teams of little creatures side by side, trade pets and relics, and win nine fights together, through the sea, the volcano and the sky. Three hearts for both.
- **Seven or Bust**: one more card, or stay? The same number twice and your balloon bursts.
- **Spice Caravan**: collect traders who turn mustard into chilli, bay and cloves, and deliver what the night market orders.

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

- `http://localhost:5173/` is the site. Open the invite link in a second tab to play both seats.
- `http://localhost:5173/dev/harness.html?game=minesweeper` shows both players side by side, without a network.
  Add `&lag=150` to feel a slow connection, `&seed=1` for the same deal every time.
- `node dev/serve.mjs 5173 --prefix=/multiplayer_pages` serves it under a sub-path, like GitHub Pages does.

Tests: `npm install` once, then `npm test` (rules and sync) and `npm run test:e2e` (real browsers, needs Chrome).
The site itself needs no install and no build.

## Publish on GitHub Pages

1. Push to the `main` branch.
2. In the repository: Settings > Pages > Build and deployment > Deploy from a branch > `main`, `/ (root)` > Save.
3. After a minute the site is at `https://<user>.github.io/<repo>/`.

## Add a game

1. Copy `js/games/_template/` (a complete tic-tac-toe) to `js/games/<id>/`.
2. Add one entry to `js/games/registry.js`.
3. Open `dev/harness.html?game=<id>`.

A game is a set of pure functions (`setup`, `reduce`, `view`, `isOver`) plus a `mount()` that draws. Sync, reconnecting,
rematches, the lobby and the result panel come with the shell. The full contract is in [ARCHITECTURE.md](ARCHITECTURE.md).

## How the connection works

- The room code is the part of the link after `#`. Browsers never send that part to a server.
- Both browsers find each other through public relays. The relays see only hashes and encrypted data.
- Then they connect directly with WebRTC. If a network blocks that, play continues through the encrypted relay, a little slower.
  The chip in the top bar says which one is in use.
- The player who made the room runs the game. Both browsers keep it for 30 days: with the same link the two go on where they stopped, also in
  another browser. When the host presses Leave, the room closes.

### Add a TURN server

A TURN server helps when both players are behind strict networks. Add yours to `TURN_SERVERS` in `js/core/net/config.js`:

```js
{ urls: ['turn:turn.example.com:3478'], username: 'user', credential: 'secret' }
```

Everything in this repository is public, so use credentials that are limited or short-lived.

## Change the look

The name and the player colours are in `js/config.js`. Colours, fonts and radii are in `css/tokens.css`.

## Credits

- Display font: Bricolage Grotesque, SIL Open Font License (`assets/fonts/OFL-bricolage-grotesque.txt`).
- Recorded sounds: Kenney, Creative Commons Zero (`sounds/SOURCES.md`). The other sounds are made in the browser.
