// Reactions, stickers and chat the way two people use them: in the lobby and in games, after a refresh, with the partner away, on a phone with its
// keyboard open, and through a relay that refuses large packets.
//   node tests/e2e/talk.mjs [name-filter] [--jobs=4] [--headed]     exits 1 if anything fails. Nothing leaves this computer.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';
import { createParser, encodePublish } from '../../js/core/net/mqtt.js';
import { LIMITS, readPicture } from '../../js/core/picture.js';
import { gif } from '../fixtures/gif.mjs';

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const filters = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const server = await startServer(0), base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: !process.argv.includes('--headed') });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

// ---------------------------------------------------------------- people and files

/** What floats up is gone after a moment, and a busy computer looks too late. So each page writes down what it showed, and what was under it. */
const record = () => {
  window.floated = [];
  new MutationObserver((all) => {
    for (const { addedNodes } of all) for (const node of addedNodes) {
      if (!node.classList?.contains('float')) continue;
      const what = node.firstChild, r = what.getBoundingClientRect(), under = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      window.floated.push({ node, kind: node.dataset.testid, seat: Number(node.dataset.seat), emoji: what.textContent, name: node.lastChild.textContent, src: what.src, size: Math.min(what.offsetWidth, what.offsetHeight),
        under: under?.closest('.floats, .stage, .page')?.className, stickers: document.querySelectorAll('.float--sticker').length, animation: getComputedStyle(node).animationName });
    }
  }).observe(document, { childList: true, subtree: true });
};

let rooms = 0;
/** Two people in one room. On the local network they share a browser, so also the stickers in it. `route`: each has a browser of their own, and its connections go there. */
async function pair(t, { game, size = [1280, 800], touch = false, query = '', route, reducedMotion = 'no-preference', before } = {}) {
  const code = `talkroom${++rooms}`.replace(/[01]/g, '7');
  const settings = { viewport: { width: size[0], height: size[1] }, hasTouch: touch, isMobile: touch, reducedMotion };
  const context = async () => { const c = await browser.newContext(settings); t.contexts.add(c); await c.addInitScript(record); if (before) await c.addInitScript(before); if (route) await c.routeWebSocket(/^wss:/, route); return c; };
  const shared = route ? null : await context();
  const open = async (role) => {
    const page = await (shared ?? await context()).newPage(), id = (testid) => page.locator(`[data-testid="${testid}"]`);
    page.on('pageerror', (e) => t.problems.push(`[${role}] ${e.stack ?? e.message}`));
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/WebSocket/.test(m.text())) t.problems.push(`[${role}] ${m.type()}: ${m.text()}`); });
    await page.goto(`${base}?net=${route ? 'relay' : 'local'}&debug=1&seed=talk&role=${role}&cid=${role}&name=${role === 'host' ? 'Ann' : 'Ben'}${game && role === 'host' ? `&auto=${game}` : ''}${query}#r=${code}`);
    return {
      page, id, role,
      click: (testid) => id(testid).first().click({ timeout: 8000 }),
      see: (testid, timeout = 15000) => id(testid).first().waitFor({ state: 'visible', timeout }),
      gone: (testid, timeout = 15000) => id(testid).first().waitFor({ state: 'hidden', timeout }),
      until: (fn, value, timeout = 15000) => page.waitForFunction(fn, value, { timeout, polling: 50 }),
      /** The next reaction or sticker that came up here, also if it is gone by now. Its element stays in window.lastFloat. */
      next: async (kind) => (await page.waitForFunction((kind) => { const at = window.floated.findIndex((f) => f.kind === kind); if (at < 0) return null; const { node, ...rest } = window.floated.splice(at, 1)[0]; window.lastFloat = node; return rest; }, kind, { timeout: 30000, polling: 50 })).jsonValue(),
      press: (key) => page.keyboard.press(key),
      focused: () => page.evaluate(() => document.activeElement?.dataset.testid ?? document.activeElement?.tagName),
      messages: () => page.$$eval('[data-testid="chat-message"] p', (all) => all.map((p) => p.textContent)),
      box: (testid) => id(testid).first().boundingBox(),
      online: () => page.waitForFunction(() => window.__mp?.session.partnerOnline, null, { timeout: 30000 }),
      ready() { return game ? page.waitForFunction(() => window.__mp?.state && window.__mp.session.partnerOnline, null, { timeout: 30000 }) : this.online(); },
    };
  };
  const host = await open('host'), guest = await open('guest'), both = [host, guest];
  for (const p of both) await p.ready();
  return { host, guest, both, open };
}

const fixture = (name) => readFileSync(new URL(`../fixtures/${name}`, import.meta.url));
const file = (name, buffer = fixture(name), mimeType = 'application/octet-stream') => ({ name, mimeType, buffer: Buffer.from(buffer) });
const add = (p, ...files) => p.id('sticker-file').setInputFiles(files);
/** A file in the hands of the page, given to it as `paste` or `drop`. */
const hand = (p, testid, event, { name, buffer, type }) => p.id(testid).evaluate((node, { b64, name, type, event }) => {
  const data = new DataTransfer();
  data.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name, { type }));
  const E = event === 'paste' ? ClipboardEvent : DragEvent, e = new E(event, { bubbles: true, cancelable: true, clipboardData: data, dataTransfer: data });
  node.dispatchEvent(e);
  return e.defaultPrevented;
}, { b64: buffer.toString('base64'), name, type, event });
/** The next sticker that came up, as the bytes the page has. */
const shown = async (p) => {
  const { src } = await p.next('sticker-shown');
  assert.match(src, /^data:image\/(png|gif|webp|jpeg);base64,/);
  return Buffer.from(src.slice(src.indexOf(',') + 1), 'base64');
};
const count = (p) => p.page.evaluate(() => { const { transport: t } = window.__mp, real = t.send.bind(t); window.told = []; t.send = (m, o) => { if (m?.t === 'tell') window.told.push(m.k); return real(m, o); }; });
const told = (p, kind) => p.page.evaluate((k) => window.told.filter((x) => x === k).length, kind);
const say = async (p, text) => { await p.id('chat-line').fill(text); await p.press('Enter'); };
/** Chrome on a computer has no keyboard on the screen, so the part of the page that can be seen is told to be smaller, as phones do. */
const keyboard = (p, px) => p.page.evaluate((px) => { Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => innerHeight - px }); visualViewport.dispatchEvent(new Event('resize')); }, px);

/** An MQTT broker in place of the public ones. It hangs up on whoever sends a packet above the limit, as they do. */
function broker(limit) {
  const clients = new Set(), it = { sizes: [], hungUp: 0 };
  it.join = (ws) => {
    if (!/emqx|hivemq/.test(ws.url())) return ws.close();
    const me = { topics: new Set(), url: ws.url(), send: (...bytes) => ws.send(Buffer.from(bytes)), pass: (bytes) => ws.send(Buffer.from(bytes)) };
    clients.add(me);
    const parse = createParser((type, body) => {
      const name = (at) => { const n = (body[at] << 8) | body[at + 1]; return [Buffer.from(body.subarray(at + 2, at + 2 + n)).toString(), at + 2 + n]; };
      if (type === 1) me.send(0x20, 2, 0, 0);
      if (type === 12) me.send(0xd0, 0);
      if (type === 8) { const list = []; for (let at = 2; at < body.length;) { const [topic, end] = name(at); list.push(topic); at = end + 1; } for (const topic of list) me.topics.add(topic); me.send(0x90, 2 + list.length, body[0], body[1], ...list.map(() => 0)); }
      if (type === 10) me.topics.delete(name(2)[0]);
      if (type === 3) {
        it.sizes.push(body.length);
        if (body.length > limit) { it.hungUp++; clients.delete(me); return ws.close(); }
        const [topic, end] = name(0);
        for (const c of clients) if (c.url === me.url && c.topics.has(topic)) c.pass(encodePublish(topic, body.slice(end)));
      }
      return undefined;
    });
    ws.onMessage((data) => parse(new Uint8Array(typeof data === 'string' ? Buffer.from(data) : data)));
    ws.onClose(() => clients.delete(me));
    return undefined;
  };
  return it;
}

// ---------------------------------------------------------------- what they do

const scenarios = {
  async 'a reaction: one tap to open, one to send, and both see it'(t) {
    const { host, guest, both } = await pair(t);
    for (const [from, i, emoji, name] of [[guest, 1, '😛', 'Ben'], [host, 2, '😜', 'Ann']]) {
      assert.equal(await from.id('reactions').isVisible(), false);
      await from.click('react');
      await from.click(`react-${i}`);
      for (const p of both) { const f = await p.next('reaction'); assert.deepEqual([f.emoji, f.name, f.seat, f.under], [emoji, name, from === guest ? 1 : 0, 'page lobby']); }
      for (const p of both) await p.gone('reaction');
      await from.press('Escape');
      assert.equal(await from.id('reactions').isVisible(), false);
      assert.equal(await from.focused(), 'react', 'the focus is back on the button');
    }
  },

  async 'any emoji: from the list, typed, or pasted; what is used most comes first, also after a refresh'(t) {
    const { host, guest } = await pair(t);
    const lands = async (emoji) => { assert.equal((await host.next('reaction')).emoji, emoji); }; // one after the other, and nothing in between
    await guest.click('react');
    await guest.click('emoji-🍕'); await lands('🍕');
    await guest.click('react-any');
    await guest.page.keyboard.insertText('🐦‍🔥'); await lands('🐦‍🔥'); // newer than most phones, and not in the list
    await guest.page.keyboard.insertText('👍🏽 and 🇧🇷!'); await lands('👍🏽'); await lands('🇧🇷');
    await guest.page.keyboard.insertText('just words <b>'); await sleep(400);
    await guest.until(() => !document.querySelector('[data-testid="react-any"]').textContent);
    assert.equal(await host.page.evaluate(() => window.floated.length), 0, 'words go nowhere');
    await guest.id('react-any').evaluate((node) => { const d = new DataTransfer(); d.setData('text/plain', 'ha 🦖'); d.setData('text/html', '<img src=x onerror="window.pwned=1">🦖'); node.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: d })); });
    await lands('🦖');
    for (let i = 0; i < 2; i++) { await sleep(300); await guest.click('emoji-🦖'); await lands('🦖'); }
    assert.equal(await guest.id('react-0').innerText(), '😂', 'nothing moves under the finger while the panel is open');
    await guest.click('react'); await guest.click('react');
    assert.equal(await guest.id('react-0').innerText(), '🦖');
    await guest.page.reload(); await guest.online();
    await guest.click('react');
    assert.equal(await guest.id('react-0').innerText(), '🦖');
    assert.equal(await guest.page.evaluate(() => window.pwned), undefined);
  },

  async 'the panel from the keyboard, and the game behind it hears nothing'(t) {
    const { host, guest } = await pair(t, { game: 'minesweeper' });
    const pen = () => guest.page.locator('[data-testid=overlay-pen]').getAttribute('aria-pressed');
    await guest.id('react').focus();
    await guest.press('Enter'); await guest.press('Tab');
    assert.equal(await guest.focused(), 'react-0');
    await guest.page.evaluate(() => { window.heard = []; for (const type of ['keydown', 'keypress', 'keyup']) document.addEventListener(type, (e) => window.heard.push(`${type} ${e.key}`)); });
    for (const [key, at] of [['ArrowRight', 1], ['ArrowDown', 8], ['ArrowLeft', 7], ['ArrowUp', 0], ['ArrowUp', 0]]) { await guest.press(key); assert.equal(await guest.focused(), `react-${at}`, key); }
    for (const key of ['d', 'f', 'z']) await guest.press(key);
    assert.equal(await pen(), 'false');
    await guest.press('Enter');
    assert.equal((await host.next('reaction')).emoji, '😂');
    await guest.click('react-any'); await guest.page.keyboard.type('dad z');
    assert.deepEqual([await guest.page.evaluate(() => window.heard), await pen()], [[], 'false'], 'not one key got out');
    await guest.press('Escape');
    assert.equal(await guest.focused(), 'react');
    await guest.press('d');
    assert.equal(await pen(), 'true', 'and now it does');
    assert.equal(await guest.page.evaluate(() => window.__mp.state.phase), 'ready');
  },

  async 'beside the panel: a mouse plays on, a finger only closes it'(t) {
    const opened = (p) => p.page.locator('[data-cell][data-state="open"]').count();
    await Promise.all([true, false].map(async (touch) => {
      const { guest } = await pair(t, { game: 'minesweeper', touch, size: touch ? [390, 844] : [1280, 800] });
      await guest.click('react'); await guest.see('reactions');
      const panel = await guest.box('reactions'), cell = await guest.page.evaluate((bottom) => { const r = [...document.querySelectorAll('[data-cell]')].map((n) => n.getBoundingClientRect()).find((r) => r.top > bottom + 20 && r.left > 60); return [r.x + r.width / 2, r.y + r.height / 2]; }, touch ? panel.y + panel.height : 300);
      const tap = () => (touch ? guest.page.touchscreen.tap(...cell) : guest.page.mouse.click(...cell));
      await tap();
      await guest.gone('reactions');
      await sleep(500);
      assert.equal(await opened(guest) > 0, !touch);
      if (touch) { await tap(); await guest.until(() => document.querySelector('[data-cell][data-state="open"]')); }
    }));
  },

  async 'stickers from a file, the clipboard, a drop and the keyboard of an iPhone; they stay, and can be removed'(t) {
    const slowStore = () => { const open = IDBFactory.prototype.open; IDBFactory.prototype.open = function (...args) { const real = open.apply(this, args), slow = { get result() { return real.result; } }; real.onupgradeneeded = () => slow.onupgradeneeded(); real.onsuccess = () => setTimeout(() => slow.onsuccess(), 1000); return slow; }; };
    const { host, guest } = await pair(t, { before: slowStore });
    const thumbs = () => guest.page.locator('[data-sticker]').count(), all = (n) => guest.until((n) => document.querySelectorAll('[data-sticker]').length === n, n);
    await guest.click('react');
    assert.deepEqual([await guest.id('sticker-add').isVisible(), await guest.id('sticker-remove').isVisible()], [true, false], 'before the store has answered');
    await add(guest, file('moving.webp'), file('photo.jpg')); await all(2);
    assert.equal(await guest.page.locator('.sticker-moves').count(), 1);
    await add(guest, file('moving.webp')); await sleep(600);
    assert.equal(await thumbs(), 2, 'the same picture again is the same sticker');

    assert.ok(await hand(guest, 'react-any', 'paste', { name: 'image.png', buffer: fixture('still.png'), type: 'image/png' }), 'the picture does not land in the field'); await all(3);
    assert.ok(await hand(guest, 'reactions', 'drop', { name: 'STK-20261224.webp', buffer: fixture('still.webp'), type: '' })); await all(4);
    await guest.page.evaluate((b64) => { navigator.clipboard.read = async () => [{ types: ['text/html', 'image/png'], getType: async (type) => new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type }) }]; }, Buffer.from(gif({ width: 40, height: 40, frames: 2 })).toString('base64'));
    await guest.click('sticker-paste'); await all(5);
    // iOS 18 and later: a sticker from the keyboard stands in the field as an image of its own.
    await guest.id('react-any').evaluate((node, b64) => { const img = document.createElement('img'); img.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/gif' })); node.append(img); node.dispatchEvent(new InputEvent('input', { bubbles: true })); }, Buffer.from(gif({ width: 60, height: 40, frames: 1 })).toString('base64'));
    await all(6);
    assert.equal(await guest.id('react-any').evaluate((n) => n.childNodes.length), 0);

    const first = await guest.id('sticker-0').getAttribute('data-sticker');
    await guest.click('sticker-0');
    assert.equal(readPicture(await shown(host)).width, 60);
    await guest.click('sticker-remove');
    await guest.click('sticker-0'); await all(5);
    assert.ok(!(await guest.page.locator('[data-sticker]').evaluateAll((l) => l.map((n) => n.dataset.sticker))).includes(first));
    await guest.click('sticker-remove');
    await guest.page.reload(); await guest.online();
    await guest.click('react'); await all(5);
    assert.equal(await host.page.evaluate(() => window.floated.length), 0, 'removing sends nothing');
  },

  async 'what is no picture, too large or one too many gets a plain answer'(t) {
    const { guest } = await pair(t);
    const says = async (text) => { await guest.until((s) => [...document.querySelectorAll('.toast')].some((n) => n.textContent.includes(s)), text); };
    await guest.click('react');
    await add(guest, file('notes.png', '<!doctype html><script>window.pwned = 1</script>')); await says('That is not a picture.');
    await add(guest, file('drawing.webp', '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script>window.pwned = 1</script></svg>', 'image/webp')); await sleep(400);
    await add(guest, file('drawing.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>', 'image/svg+xml')); await sleep(400);
    await add(guest, file('film.gif', Buffer.alloc(20_000_001), 'image/gif')); await says('That file is too large.');
    const wide = Buffer.from(gif({ width: 2, height: 2, frames: 1 })); wide.writeUInt16LE(20000, 6); wide.writeUInt16LE(20000, 8);
    await add(guest, file('wide.gif', wide, 'image/gif')); await says('That picture is too large.');
    assert.equal(await guest.page.locator('[data-sticker]').count(), 0);
    await hand(guest, 'reactions', 'drop', { name: 'list.txt', buffer: Buffer.from('milk'), type: 'text/plain' }); await says('That is not a picture file.');
    assert.match(guest.page.url(), /net=local/, 'and a dropped file does not replace the page');

    await guest.page.evaluate(async () => { // as many as there is room for, put straight into the store
      const db = await new Promise((ok) => { const r = indexedDB.open('mp', 1); r.onsuccess = () => ok(r.result); });
      const tx = db.transaction(['stickers'], 'readwrite');
      for (let i = 0; i < 60; i++) tx.objectStore('stickers').put({ id: `s${i}`, at: i, moving: false, thumb: 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=' });
      await new Promise((ok) => { tx.oncomplete = ok; });
      db.close();
    });
    await add(guest, file('photo.jpg')); await says('There is room for 60 stickers. Remove one first.');
    assert.equal(await guest.page.evaluate(() => window.pwned), undefined);
  },

  async 'a sticker travels once, keeps moving, and leaves its place and camera at home'(t) {
    const { host, guest } = await pair(t);
    await count(guest);
    await guest.click('react');
    await add(guest, file('photo.jpg'), file('moving.webp'));
    await guest.see('sticker-1');
    assert.ok(fixture('photo.jpg').includes('SECRET') && fixture('moving.webp').includes('SECRET'));
    await guest.click('sticker-0');
    const moving = await shown(host);
    assert.deepEqual([readPicture(moving).type, readPicture(moving).frames], ['image/webp', 3]);
    assert.ok(moving.equals(await shown(guest)), 'both see the same');
    await sleep(500);
    await guest.click('sticker-1');
    const photo = await shown(host);
    await host.until(() => { const img = window.lastFloat.querySelector('img'); return img.naturalWidth === 30 && img.naturalHeight === 48; }); // it lay on its side, and its metadata said so
    for (const picture of [moving, photo]) for (const word of ['SECRET', 'SecretCam', 'Exif', 'EXIF', 'XMP', '2026:12:24']) assert.ok(!picture.includes(word), word);
    const kept = Buffer.from(await guest.page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('mp', 1); r.onsuccess = () => { const q = r.result.transaction('pictures').objectStore('pictures').getAll(); q.onsuccess = () => ok(q.result.map((p) => [...p.bytes]).flat()); }; })));
    assert.ok(kept.length > 100 && !kept.includes('SECRET'), 'nor is it kept here');
    assert.deepEqual([await told(guest, 'sticker'), await told(guest, 'piece')], [2, 2]);

    for (let i = 0; i < 3; i++) { await sleep(400); await guest.click('sticker-0'); assert.ok(moving.equals(await shown(host))); }
    assert.deepEqual([await told(guest, 'sticker'), await told(guest, 'piece')], [5, 2], 'a short word is enough from then on');
    await host.page.reload(); await host.online(); await guest.online();
    await guest.click('sticker-0');
    assert.ok(moving.equals(await shown(host)));
    assert.equal(await told(guest, 'piece'), 3, 'a page that was opened anew needs it again');
  },

  async 'a sticker is large, takes no clicks and goes by itself; one at a time and side'(t) {
    const { host, guest } = await pair(t, { game: 'minesweeper' });
    await guest.click('react');
    await add(guest, file('still.png'), file('moving.webp'));
    await guest.see('sticker-1');
    await guest.click('sticker-0');
    const first = await host.next('sticker-shown');
    assert.ok(first.size > 150, `${first.size} px`);
    assert.equal(first.under, 'stage', 'a click on it is a click into the game');
    await sleep(300); await guest.click('sticker-1');
    assert.equal((await host.next('sticker-shown')).stickers, 1);
    await host.gone('sticker-shown');
    assert.equal(await host.page.locator('.floats > *').count(), 0);
  },

  async 'a large moving picture is made smaller and still moves'(t) {
    const { host, guest } = await pair(t), large = gif({ width: 700, height: 500, frames: 12, ms: 100 });
    assert.ok(large.length > 4_000_000);
    await guest.click('react');
    await add(guest, file('large.gif', large, 'image/gif'));
    await guest.see('sticker-0', 40000);
    await guest.click('sticker-0');
    const got = await shown(host), picture = readPicture(got);
    assert.ok(got.length <= LIMITS.bytes && picture.frames >= 5 && picture.width >= 128, `${got.length} bytes, ${picture.width} x ${picture.height}, ${picture.frames} frames`);
    assert.ok(Math.abs(picture.width / picture.height - 1.4) < .03);
  },

  async 'through a relay that refuses large packets, between two browsers'(t) {
    const relay = broker(50_000), { host, guest, both } = await pair(t, { route: relay.join });
    assert.equal(await guest.page.evaluate(() => window.__mp.transport.status.path), 'relay');
    const large = gif({ width: 300, height: 290, frames: 5 });
    assert.ok(large.length > LIMITS.bytes * .9 && large.length <= LIMITS.bytes);
    await guest.click('react');
    await add(guest, file('large.gif', large, 'image/gif'));
    await guest.see('sticker-0', 20000);
    await host.click('react');
    assert.equal(await host.page.locator('[data-sticker]').count(), 0, 'my stickers are not in the browser of my partner');
    await guest.click('chat'); await host.click('chat');
    await guest.click('react');
    const at = Date.now();
    await guest.click('sticker-0');
    await guest.id('chat-line').focus(); await say(guest, 'What do you think?');
    await host.until(() => document.querySelectorAll('[data-testid="chat-message"]').length === 1);
    const chatAt = Date.now() - at;
    assert.equal(readPicture(await shown(host)).frames, 5);
    t.note(`${Math.round(large.length / 1000)} KB in ${Date.now() - at} ms, the message beside it in ${chatAt} ms, largest packet ${Math.max(...relay.sizes)} bytes`);
    await say(host, '😂');
    for (const p of both) await p.until(() => document.querySelectorAll('[data-testid="chat-message"]').length === 2 && !document.querySelector('[data-testid="chat-late"]'));
    assert.equal(relay.hungUp, 0);
    await host.page.reload(); await host.online(); await guest.online();
    assert.deepEqual(await host.page.evaluate(() => window.__mp.talk.log.map((m) => m.text)), ['What do you think?', '😂']);
  },

  async 'the chat: closed at first, shows that something is new, and stays the same through a rematch, another game and a refresh'(t) {
    const { host, guest, both } = await pair(t);
    for (const p of both) assert.equal(await p.id('chat-panel').isVisible(), false);
    await host.click('chat');
    assert.equal(await host.focused(), 'chat-line');
    await say(host, 'Hello <b>Ben</b>'); await say(host, '   '); await say(host, 'Mines?');
    await guest.until(() => document.querySelector('.badge').textContent === '2' && document.querySelector('.badge').checkVisibility());
    assert.deepEqual([await guest.id('chat').getAttribute('aria-label'), await guest.id('chat-panel').isVisible(), await guest.focused()], ['Chat, 2 new', false, 'BODY']);
    await guest.click('chat');
    assert.deepEqual(await guest.messages(), ['Hello <b>Ben</b>', 'Mines?']);
    assert.equal(await guest.page.locator('.msg b:not(.msg-name)').count(), 0);
    assert.equal(await guest.page.locator('.badge').isVisible(), false);
    await say(guest, 'Yes!');
    await guest.id('chat-line').pressSequentially('And after that Han');

    await host.click('start-game');
    for (const p of both) await p.until(() => window.__mp.state);
    assert.deepEqual([await guest.id('chat-line').inputValue(), await guest.focused()], ['And after that Han', 'chat-line'], 'a half-written line survives the start of a game');
    await guest.id('chat-line').pressSequentially('abi'); await guest.press('Enter');
    const all = ['Hello <b>Ben</b>', 'Mines?', 'Yes!', 'And after that Hanabi'];
    const same = async () => { for (const p of both) { await p.until((n) => document.querySelectorAll('[data-testid="chat-message"]').length === n, all.length); assert.deepEqual(await p.messages(), all); } };
    await same();
    await host.page.evaluate(() => window.__mp.api.rematch()); await guest.see('ask'); await guest.click('ask-yes');
    for (const p of both) await p.until(() => window.__mp.api?.round === 2);
    await same();
    await host.page.evaluate(() => { window.__mp.session.pick('hanabi'); }); await host.click('to-lobby'); await host.click('confirm-lobby');
    await host.see('start-game'); await host.click('game-hanabi'); await host.until(() => !document.querySelector('[data-testid="start-game"]').disabled); await host.click('start-game');
    for (const p of both) await p.until(() => window.__mp.state?.hands);
    await same();

    for (const p of both) { await p.page.reload(); await p.until(() => window.__mp?.state); }
    for (const p of both) { await p.online(); assert.equal(await p.id('chat-panel').isVisible(), false); await p.click('chat'); }
    await same();
    await say(host, 'Still here'); all.push('Still here'); await same();
    assert.equal(await guest.page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('mp:chat')).length), 1);
  },

  async 'gone with the room, for the one who leaves and for the one who stays'(t) {
    const { host, guest } = await pair(t);
    await host.click('chat'); await say(host, 'Bye'); await guest.until(() => window.__mp.talk.log.length === 1); await host.until(() => window.__mp.talk.log[0].sent);
    await host.click('leave-room'); await host.click('confirm-leave');
    await host.see('create-room');
    await guest.see('go-home');
    for (const p of [host, guest]) assert.deepEqual(await p.page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('mp:chat'))), []);
    assert.equal(await guest.id('chat-panel').isVisible(), false);
  },

  async 'nobody there: the chat says so, and sends it once the partner is back'(t) {
    const { host, guest, open } = await pair(t, { game: 'hanabi' });
    await host.click('chat'); await say(host, 'One'); await guest.until(() => window.__mp.talk.log.length === 1);
    await host.until(() => window.__mp.talk.log[0].sent);
    assert.equal(await host.id('chat-away').innerText(), '');
    await guest.page.close();
    await host.until(() => document.querySelector('[data-testid="chat-away"]').textContent === 'Your partner is not connected.');
    await say(host, 'Two'); await say(host, 'Three');
    await sleep(1500);
    assert.deepEqual(await host.id('chat-late').allInnerTexts(), ['Not sent yet', 'Not sent yet']);
    await host.page.reload(); await host.until(() => window.__mp?.state); // even a refresh does not lose them
    await host.click('chat');
    assert.deepEqual([await host.messages(), await host.id('chat-late').count()], [['One', 'Two', 'Three'], 2]);
    const again = await open('guest'); await again.online();
    await again.until(() => window.__mp.talk.log.length === 2);
    await host.until(() => !document.querySelector('[data-testid="chat-late"]') && !document.querySelector('[data-testid="chat-away"]').textContent);
    await again.click('chat');
    assert.deepEqual(await again.messages(), ['Two', 'Three'], 'in order, and each of them once');
  },

  async 'what is typed in the chat never reaches the game (Minesweeper)'(t) {
    const { guest } = await pair(t, { game: 'minesweeper' });
    const look = () => guest.page.evaluate(() => JSON.stringify([window.__mp.state, document.querySelector('[data-testid=overlay-pen]').getAttribute('aria-pressed'), document.querySelector('[data-testid=ms-status]').textContent]));
    await guest.id('board').focus();
    const before = await look();
    await guest.page.evaluate(() => { window.heard = []; for (const type of ['keydown', 'keyup', 'keypress']) for (const target of [window, document]) target.addEventListener(type, (e) => window.heard.push(`${type} ${e.key}`)); });
    await guest.click('chat');
    await guest.page.keyboard.type('dad fled 123 zz');
    for (const key of ['ArrowLeft', 'ArrowUp', 'Space', 'Delete', 'Backspace', 'Control+z', 'Tab', 'Shift+Tab', 'Enter', 'Escape']) await guest.press(key);
    assert.deepEqual((await guest.page.evaluate(() => window.heard)).filter((k) => !/Escape/.test(k) || /keydown/.test(k)), [], 'not one key got out');
    assert.equal(await look(), before);
    assert.deepEqual([await guest.id('chat-panel').isVisible(), await guest.focused()], [false, 'chat'], 'Escape closes it');
    await guest.press('d');
    assert.notEqual(await look(), before, 'and outside of the chat the game listens as before');
  },

  async 'the chat keeps the focus when a game wants it, and gives it when I do (Draw and Guess)'(t) {
    const g = await pair(t, { game: 'drawguess' });
    const artist = g.both[await g.host.page.evaluate(() => window.__mp.state.artist)], guesser = g.both.find((p) => p !== artist);
    await guesser.click('chat');
    await guesser.id('chat-line').pressSequentially('Take your ');
    await artist.page.evaluate(() => window.__mp.api.dispatch({ type: 'pick', deal: window.__mp.state.deal, card: 0 }));
    await guesser.until(() => window.__mp.state.phase === 'draw' && !document.querySelector('[data-testid="dg-input"]').disabled); // here the game takes the focus
    await sleep(900);
    await guesser.id('chat-line').evaluate((n) => { if (document.activeElement !== n) throw new Error(`the focus went to ${document.activeElement?.outerHTML.slice(0, 80)}`); });
    await guesser.page.keyboard.type('time');
    assert.deepEqual([await guesser.id('chat-line').inputValue(), await guesser.id('dg-input').inputValue()], ['Take your time', '']);
    await guesser.press('Enter');
    assert.deepEqual(await guesser.page.evaluate(() => window.__mp.state.guesses), []);
    await guesser.click('dg-input'); await guesser.page.keyboard.type('a boat');
    assert.equal(await guesser.id('dg-input').inputValue(), 'a boat', 'a click into the game is enough');
    await guesser.press('Enter');
    await artist.until(() => window.__mp.state.guesses.length === 1);
    assert.deepEqual(await guesser.messages(), ['Take your time']);
  },

  async 'on a phone with its keyboard open'(t) {
    const g = await pair(t, { game: 'drawguess', touch: true, size: [390, 844] }), KEYS = 336, seen = 844 - KEYS;
    const artist = g.both[await g.host.page.evaluate(() => window.__mp.state.artist)], me = g.both.find((p) => p !== artist);
    await artist.page.evaluate(() => { for (let i = 0; i < 30; i++) window.__mp.talk.say(`Message ${i}`); });
    await me.click('chat');
    assert.notEqual(await me.focused(), 'chat-line', 'opening it to read does not open the keyboard');
    const inside = async (testid, within = seen) => { const b = await me.box(testid); assert.ok(b && b.y >= 44 && b.y + b.height <= within + 1 && b.x >= 0 && b.x + b.width <= 391, `${testid}: ${JSON.stringify(b)}`); };
    await inside('chat-line', 844);
    await me.click('chat-line'); await keyboard(me, KEYS);
    for (const testid of ['chat-line', 'chat-send']) await inside(testid);
    const last = () => me.page.evaluate(() => { const r = [...document.querySelectorAll('[data-testid="chat-message"]')].at(-1).getBoundingClientRect(), l = document.querySelector('[data-testid="chat-log"]').getBoundingClientRect(); return r.top >= l.top - 1 && r.bottom <= l.bottom + 1; });
    assert.ok(await last(), 'the newest message is in view above the keyboard');
    await me.page.keyboard.type('On my way'); await me.click('chat-send');
    assert.equal(await me.focused(), 'chat-line', 'sending with the button keeps the keyboard open');
    await me.until(() => [...document.querySelectorAll('[data-testid="chat-message"]')].at(-1).textContent.startsWith('On my way'));
    assert.ok(await last());

    // The keyboard of the game: the chat makes room, and counts what it misses.
    await keyboard(me, 0);
    await artist.page.evaluate(() => window.__mp.api.dispatch({ type: 'pick', deal: window.__mp.state.deal, card: 0 }));
    await me.until(() => window.__mp.state.phase === 'draw');
    await me.click('dg-input'); await keyboard(me, KEYS);
    assert.equal(await me.id('chat-panel').isVisible(), false);
    await inside('dg-input');
    await artist.page.evaluate(() => window.__mp.talk.say('Look!'));
    await me.until(() => document.querySelector('.badge').checkVisibility() && document.querySelector('.badge').textContent === '1');
    await me.click('chat'); // while I am typing a guess: the keyboard now writes to the chat
    assert.deepEqual([await me.id('chat-panel').isVisible(), await me.focused()], [true, 'chat-line']);
    await inside('chat-line'); assert.ok(await last());
    await me.click('chat');
    assert.equal(await me.id('chat-panel').isVisible(), false, 'and the same button closes it');
    await me.click('chat'); await me.click('chat-line');
    await me.id('chat-line').evaluate((n) => n.blur()); // "Done" on an iPhone: the keyboard needs a moment to go away
    assert.equal(await me.id('chat-panel').isVisible(), true);
    await keyboard(me, 0);
    await me.see('chat-panel'); await inside('chat-line', 844);
    await me.click('dg-input'); await keyboard(me, KEYS);
    await artist.page.evaluate(() => window.__mp.talk.say('Look again!'));
    await me.until(() => document.querySelector('.badge').checkVisibility());
    await keyboard(me, 0);
    await me.see('chat-panel');
    await me.until(() => !document.querySelector('.badge').checkVisibility()); // it is on the screen again, so it is read

    await me.click('react'); await me.click('react-any'); await keyboard(me, KEYS);
    for (const testid of ['react-any', 'react-0']) await inside(testid);
  },

  async 'every size: the bar, the panel and the chat fit, and the game stays large enough'(t) {
    const sizes = [[360, 640], [390, 844], [412, 915], [844, 390], [768, 1024], [1024, 768], [1280, 800], [1920, 1080], [2560, 1440]];
    await Promise.all([null, 'minesweeper', 'hanabi', 'monsters', 'wordspies'].map(async (game) => {
      const { host, guest } = await pair(t, { game });
      await guest.click('react'); await add(guest, file('photo.jpg'), file('moving.webp')); await guest.see('sticker-1'); await guest.click('react');
      await host.page.evaluate(() => { for (const s of ['Hello', 'A message with a very_long_word_that_does_not_fit_into_one_line_of_the_chat_on_any_phone', '😂']) window.__mp.talk.say(s); });
      await guest.until(() => window.__mp.talk.unread === 3);
      for (const [w, h] of sizes) {
        await guest.page.setViewportSize({ width: w, height: h });
        await guest.page.evaluate(() => new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); }));
        const where = `${game ?? 'lobby'} at ${w} x ${h}`;
        const fits = async (testid) => { const b = await guest.box(testid); assert.ok(b && b.x >= 0 && b.y >= 0 && b.x + b.width <= w + .5 && b.y + b.height <= h + .5, `${testid}, ${where}: ${JSON.stringify(b)}`); return b; };
        const bar = [];
        for (const testid of ['react', 'chat', game ? (w <= 720 ? 'menu' : 'leave-room') : 'leave-room']) bar.push(await fits(testid));
        bar.reduce((a, b) => { assert.ok(b.x >= a.x + a.width - .5, `buttons on top of each other, ${where}`); return b; });
        assert.ok(bar.every((b) => b.width >= 40 && b.height >= 36), `large enough for a finger, ${where}: ${JSON.stringify(bar)}`);
        if (game) { const names = await guest.page.evaluate(() => Math.max(...[...document.querySelectorAll('.tag')].map((n) => n.getBoundingClientRect().right))); assert.ok(names <= bar[0].x + .5, `the names run into the buttons, ${where}`); }
        const roomy = await guest.page.evaluate(() => { const r = document.querySelector('.stage')?.getBoundingClientRect(); return r && [r.width, r.height]; });

        await guest.click('react');
        for (const testid of ['reactions', 'react-0', 'react-13', 'react-any']) await fits(testid);
        await guest.press('Escape');
        await guest.click('chat');
        const line = await fits('chat-line'); await fits('chat-send'); await fits('chat-close');
        assert.ok(line.width >= 120, where);
        assert.ok(await guest.page.evaluate(() => { const l = document.querySelector('[data-testid="chat-log"]'); return l.clientHeight >= 130 && l.scrollWidth <= l.clientWidth; }), `messages, ${where}`);
        assert.equal(await guest.page.evaluate(() => document.documentElement.scrollWidth > innerWidth || (document.querySelector('.page.lobby') ?? document.body).scrollWidth > innerWidth), false, `nothing to scroll sideways, ${where}`);
        if (game) {
          const [sw, sh] = await guest.page.evaluate(() => { const r = document.querySelector('.stage').getBoundingClientRect(); return [r.width, r.height]; });
          assert.ok((sw === roomy[0] && sh === roomy[1]) || (w > h ? sw >= 600 && sh >= 340 : sw >= 360 && sh >= 590), `${sw} x ${sh} left of ${roomy}, ${where}`);
        }
        await guest.click('chat-close');
      }
    }));
  },

  async 'with reduced motion a sticker stands still and nothing floats'(t) {
    const { host, guest } = await pair(t, { reducedMotion: 'reduce' });
    await guest.click('react'); await add(guest, file('moving.webp')); await guest.see('sticker-0');
    await guest.click('sticker-0'); await sleep(300); await guest.click('react-0');
    const sticker = await host.next('sticker-shown');
    await host.until(() => window.lastFloat.querySelector('canvas')?.width === 24); // its first picture, painted once
    assert.deepEqual([sticker.src, sticker.animation, (await host.next('reaction')).animation], [undefined, 'none', 'none']);
    await host.gone('sticker-shown'); await host.gone('reaction');
  },

  async 'a browser that stores nothing'(t) {
    const { host, guest } = await pair(t, { before: () => { for (const name of ['indexedDB', 'sessionStorage', 'localStorage']) Object.defineProperty(window, name, { get() { throw new DOMException('blocked', 'SecurityError'); } }); } });
    await guest.click('react');
    await add(guest, file('moving.webp')); await guest.see('sticker-0');
    await guest.until(() => [...document.querySelectorAll('.toast')].some((n) => n.textContent === 'This browser keeps it only until you close the page.'));
    await guest.click('sticker-0'); await host.next('sticker-shown'); await sleep(300);
    await guest.click('react-3'); await host.next('reaction');
    await guest.click('chat'); await say(guest, 'Private window'); await host.until(() => window.__mp.talk.unread === 1);
    await guest.click('react'); await guest.click('sticker-remove'); await guest.click('sticker-0');
    await guest.until(() => !document.querySelector('[data-sticker]'));
  },
};

// ---------------------------------------------------------------- runner

const todo = Object.entries(scenarios).filter(([name]) => !filters.length || filters.some((f) => name.includes(f))), started = Date.now();
let failed = 0;
async function worker() {
  for (let next = todo.shift(); next; next = todo.shift()) {
    const [name, run] = next, t = { problems: [], contexts: new Set(), notes: [], note(text) { this.notes.push(text); } }, at = Date.now();
    let error = null;
    try { await run(t); } catch (err) { error = err; }
    if (error && arg('shots')) { let n = 0; for (const c of t.contexts) for (const p of c.pages()) await p.screenshot({ path: `${arg('shots')}/fail-${name.slice(0, 24).replace(/\W+/g, '-')}-${++n}.png` }).catch(() => {}); }
    for (const c of t.contexts) await c.close().catch(() => {});
    if (error || t.problems.length) failed++;
    console.log(`${error || t.problems.length ? 'FAIL' : 'PASS'}  ${name}  (${Date.now() - at} ms)`);
    for (const line of t.notes) console.log(`      ${line}`);
    if (error) console.log(`      ${String(error.stack ?? error).split('\n').slice(0, 14).join('\n      ').slice(0, 2500)}`);
    for (const p of new Set(t.problems)) console.log(`      problem: ${p}`);
  }
}
await Promise.all(Array.from({ length: Number(arg('jobs') ?? 4) }, worker));
console.log(`\n${failed ? `${failed} scenario(s) FAILED` : 'All scenarios passed'} in ${Math.round((Date.now() - started) / 1000)} s`);
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
