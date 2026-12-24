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
- **Monster Match**: match gems to power your two monsters, evolve them and win the battle.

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
- The player who made the room runs the game. If either page is refreshed, the game resumes. If the host leaves, the room closes.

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
