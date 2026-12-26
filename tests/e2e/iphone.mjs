// The site on an iPhone: under the clock and the camera, and with the rules that Safari has for sound. There is no iPhone here, so what is special about
// it is imitated: Chrome keeps the edges of the screen free, and the audio starts only for a lifted finger, stops when you leave, and is mute on silent.
//   node tests/e2e/iphone.mjs [name-filter] [--headed]     exits 1 if anything fails
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { onlyNamed } from './named.mjs';

const filters = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const server = await startServer(0), base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: !process.argv.includes('--headed') });

const HIGH = { size: [402, 874], edges: { top: 62, bottom: 34, left: 0, right: 0 } }, LOW = { size: [874, 402], edges: { top: 0, bottom: 21, left: 62, right: 62 } };
const APP = { size: [402, 812], edges: { top: 0, bottom: 34, left: 0, right: 0 } }; // from the Home Screen: it begins below the clock, and Safari blurs its upper edge

/** Safari's side of the audio. window.phone says what is going on, and counts what can be heard. */
const phone = () => {
  const world = window.phone = { silent: true, call: false, heard: 0, open: new Set() };
  window.GestureEvent = class {};
  const session = { type: 'auto' };
  Object.defineProperty(navigator, 'audioSession', { value: session });
  let lifted = false;
  for (const type of ['pointerdown', 'touchstart']) addEventListener(type, () => { lifted = false; }, true);
  for (const type of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(type, () => { lifted = true; setTimeout(() => { lifted = false; }); }, true);
  window.AudioContext = class extends AudioContext {
    #state = 'suspended'; #allowed = false; #clock = 0; #since = 0;
    constructor(options) { super(options); world.open.add(this); }
    get state() { return this.#state; }
    get currentTime() { return this.#clock + (this.#since ? (performance.now() - this.#since) / 1000 : 0); }
    halt(state) { this.#clock = this.currentTime; this.#since = 0; this.#state = state; }
    resume() {
      this.#allowed ||= lifted;
      if (!this.#allowed || this.#state === 'interrupted') return new Promise(() => {}); // neither yes nor no
      return new Promise((done) => setTimeout(() => {
        if (this.#state === 'suspended') { this.#state = 'running'; if (!world.call || session.type !== 'playback') this.#since = performance.now(); }
        done();
      }, 60));
    }
    suspend() { this.halt('suspended'); return Promise.resolve(); }
    close() { this.halt('closed'); world.open.delete(this); return super.close(); }
    createBufferSource() {
      const node = super.createBufferSource(), start = node.start.bind(node);
      node.start = (...when) => { if (this.#since && (session.type === 'playback' || !world.silent)) world.heard++; start(...when); };
      return node;
    }
  };
  world.halt = (state) => { for (const ctx of world.open) ctx.halt(state); };
  world.leave = (state) => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); world.halt(state); };
  world.back = () => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); };
};

let rooms = 0;
async function visit(t, { size, edges }, { game, alone, sound } = {}) {
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, isMobile: true, hasTouch: true });
  t.contexts.push(context);
  if (sound) await context.addInitScript(phone);
  const code = `iphone${++rooms}room`.replace(/[01]/g, '7');
  const open = async (query, hash = '') => {
    const page = await context.newPage();
    page.on('pageerror', (e) => t.problems.push(e.stack ?? e.message));
    const all = Object.fromEntries(Object.entries(edges).flatMap(([side, px]) => [[side, px], [`${side}Max`, px]]));
    await (await context.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets: all });
    await page.goto(`${base}?net=local&debug=1&seed=7&${query}${hash}`);
    await page.evaluate(() => { // what the styles say about iPhones only
      for (const sheet of document.styleSheets) for (const [i, rule] of [...sheet.cssRules].entries()) {
        if (!(rule instanceof CSSSupportsRule) || !rule.conditionText.includes('touch-callout')) continue;
        const inside = [...rule.cssRules].map((r) => r.cssText).join('\n');
        sheet.deleteRule(i); sheet.insertRule(`@media all { ${inside} }`, i);
      }
    });
    return page;
  };
  if (alone) return open('');
  const host = await open(`role=host&cid=host&name=Michelle${game ? `&auto=${game}` : ''}`, `#r=${code}`);
  await open('role=guest&cid=guest&name=Benjamin', `#r=${code}`);
  await host.waitForFunction((game) => window.__mp?.session.partnerOnline && (!game || window.__mp.state), !!game, { timeout: 30000 });
  await host.bringToFront();
  return host;
}

/** What there is to press or to read has to stay clear of the clock and the camera, and something solid has to be pinned to the upper edge. */
async function clear(page, { size, edges }, what) {
  await page.waitForTimeout(350);
  const under = await page.evaluate(({ top, left, right, width }) => [...document.querySelectorAll('button, a, input, h1, h2, h3, p, .tag, .toast, [role="textbox"]')].filter((node) => {
    const r = node.getBoundingClientRect();
    if (!node.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || r.bottom <= 0 || !r.width) return false;
    return r.top < top - 1 || r.left < left - 1 || r.right > width - right + 1;
  }).map((node) => `${node.tagName} ${node.className} "${node.textContent.slice(0, 30)}" at ${Math.round(node.getBoundingClientRect().left)}, ${Math.round(node.getBoundingClientRect().top)}`), { ...edges, width: size[0] });
  assert.deepEqual(under, [], `${what}: under the edge of the screen`);
  // WebKit looks four pixels below the upper edge, in the middle, and goes up from there to the first pinned element with a colour. A ::before counts as its parent.
  const pinned = await page.evaluate(() => {
    if (document.querySelector('dialog[open]')) return 'behind a dialog';
    for (let node = document.elementFromPoint(innerWidth / 2, 4); node; node = node.parentElement) {
      const s = getComputedStyle(node);
      if (!['fixed', 'sticky'].includes(s.position) || s.backgroundColor === 'rgba(0, 0, 0, 0)') continue;
      return node.offsetWidth >= innerWidth * .9 && node.offsetHeight >= 12 && /^rgb\(/.test(s.backgroundColor) ? 'solid' : `${node.className}: ${node.offsetWidth} × ${node.offsetHeight}, ${s.backgroundColor}`;
    }
    return 'nothing';
  });
  assert.ok(['solid', 'behind a dialog'].includes(pinned), `${what}: pinned to the upper edge: ${pinned}`);
}

const everywhere = (shape) => async (t) => {
  const home = await visit(t, shape, { alone: true });
  await clear(home, shape, 'home');
  const lobby = await visit(t, shape);
  await clear(lobby, shape, 'lobby');
  await lobby.getByTestId('react').tap(); await clear(lobby, shape, 'lobby with reactions');
  await lobby.keyboard.press('Escape');
  await lobby.getByTestId('chat').tap(); await clear(lobby, shape, 'lobby with chat');
  const game = await visit(t, shape, { game: 'monsters' });
  await clear(game, shape, 'game');
  await game.getByTestId('react').tap(); await clear(game, shape, 'game with reactions');
  await game.keyboard.press('Escape');
  if (await game.getByTestId('menu').isVisible()) { await game.getByTestId('menu').tap(); await clear(game, shape, 'game with its menu'); }
  await game.getByTestId('how-to-play').tap(); await clear(game, shape, 'guide');
  await game.keyboard.press('Escape');
  await game.evaluate(async () => (await import(new URL('js/core/ui.js', location.href).href)).toast('A word from the site')); await clear(game, shape, 'game with a message');
};

const TESTS = {
  'under the clock and the camera': everywhere(HIGH),
  'from the Home Screen': everywhere(APP),
  'on its side': everywhere(LOW),
  async 'flag and colour behind a button'(t) {
    const flagOn = (node) => node.locator('.flag').first().innerHTML(), id = (page, name) => page.getByTestId(name);
    const choose = async (page, color, flag) => {
      for (const name of [`color-${color}`, `flag-${flag}`]) assert.equal(await id(page, name).isVisible(), false, `${name} is put away at first`);
      await id(page, 'profile-look').tap();
      await id(page, `color-${color}`).tap(); await id(page, `flag-${flag}`).tap();
      const mine = await flagOn(id(page, `flag-${flag}`));
      assert.equal(await flagOn(id(page, 'profile-look')), mine, 'the button shows what I have chosen');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'nothing sticks out on the right');
      await id(page, 'profile-look').tap();
      await id(page, `flag-${flag}`).waitFor({ state: 'hidden' });
      return mine;
    };
    const home = await visit(t, HIGH, { alone: true }), first = await choose(home, 'lilac', 'crown');
    await id(home, 'profile-name').focus(); await home.keyboard.press('Tab');
    assert.equal(await home.evaluate(() => document.activeElement.dataset.testid), 'create-room', 'the keyboard does not stop at what is put away');
    await home.reload();
    assert.equal(await flagOn(id(home, 'profile-look')), first, 'after a refresh I still have it');
    assert.equal(await id(home, 'color-lilac').isVisible(), false, 'and the choices are put away again');
    const host = await visit(t, HIGH), guest = host.context().pages().find((p) => p !== host), mine = await choose(host, 'lime', 'cat');
    await guest.bringToFront();
    await guest.waitForFunction((svg) => [...document.querySelectorAll('.who .flag')].some((f) => f.innerHTML === svg), mine, { timeout: 8000 });
  },
  async 'sound'(t) {
    const page = await visit(t, HIGH, { game: '_template', sound: true }), button = page.getByTestId('menu');
    /** How many of so many taps can be heard. */
    const taps = async (n) => { const before = await page.evaluate(() => window.phone.heard); for (let i = 0; i < n; i++) { await button.tap(); await page.waitForTimeout(560); } return await page.evaluate(() => window.phone.heard) - before; };
    const change = (what) => page.evaluate(`(${what})(window.phone)`);
    assert.equal(await taps(3), 3, 'on silent, from the very first tap');
    for (const state of ['interrupted', 'running']) {
      await change(`(p) => { p.leave('${state}'); p.back(); }`);
      assert.equal(await taps(3), 3, `after another app, when the audio says "${state}" and stands still`);
    }
    await change(`(p) => p.halt('running')`);
    assert.ok(await taps(5) >= 2, 'after an interruption without leaving the page');
    await change(`(p) => { p.call = true; p.silent = false; p.halt('running'); }`);
    assert.ok(await taps(6) >= 2, 'during a call');
    assert.equal(await page.evaluate(() => window.phone.open.size), 1, 'only one audio is open, the others were closed');
    await page.evaluate(async () => (await import(new URL('js/core/sound.js', location.href).href)).sound.setMuted(true));
    assert.equal(await taps(2), 0, 'with the sound turned off');
    assert.deepEqual(await page.evaluate(() => [...window.phone.open].map((ctx) => ctx.state)), ['suspended'], 'and then it lets go of the speaker');
  },
  async 'the sound ends with the room'(t) {
    const page = await visit(t, HIGH, { alone: true, sound: true }), id = (name) => page.getByTestId(name);
    const now = () => page.evaluate(() => ({ open: window.phone.open.size, type: navigator.audioSession.type, heard: window.phone.heard }));
    const tap = async (button) => { await button.tap(); await page.waitForTimeout(560); };
    const home = async () => { for (const name of ['profile-look', 'profile-look']) await tap(id(name)); return now(); };
    assert.deepEqual(await home(), { open: 0, type: 'auto', heard: 0 }, 'the start page leaves the music of other apps alone');
    for (let round = 1; round < 3; round++) {
      await tap(id('create-room'));
      const first = await now();
      assert.deepEqual([first.open, first.type], [1, 'playback'], 'the press that makes a room starts the audio');
      await tap(id('profile-look')); await tap(id('profile-look'));
      const inside = await now();
      assert.ok(inside.heard >= first.heard + 2, `two taps in the room are heard: ${first.heard}, then ${inside.heard}`);
      await id('leave-room').tap();
      await id('confirm-leave').or(id('create-room')).first().waitFor(); // nobody is asked who is alone in there
      if (await id('confirm-leave').isVisible()) await id('confirm-leave').tap();
      await id('create-room').waitFor();
      await page.waitForTimeout(400);
      const { heard } = await now();
      assert.deepEqual(await home(), { open: 0, type: 'auto', heard }, 'whoever leaves gets the speaker back, and taps are quiet');
    }
  },
};

let failed = 0;
await Promise.all(onlyNamed(Object.entries(TESTS), filters).map(async ([name, run]) => {
  const t = { contexts: [], problems: [] };
  try { await run(t); assert.deepEqual(t.problems, []); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${String(e.message).slice(0, 900)}`); }
  await Promise.all(t.contexts.map((c) => c.close()));
}));
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
