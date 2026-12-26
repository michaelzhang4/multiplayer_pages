// Can you hear it? Renders every sound effect and measures how loud it is, also the way a laptop or phone plays it.
//   node tests/e2e/sound.mjs [--levels]     exits 1 if an effect is too quiet or too loud; --levels prints fresh LEVELS for js/core/sound.js
import { chromium } from 'playwright';
import { startServer } from '../../dev/serve.mjs';

// Decibels in the loudest tenth of a second. Music and videos sit around -16.
const BIG = new Set(['burstRed', 'burstYellow', 'burstGreen', 'burstBlue', 'boom', 'win', 'lose', 'cheer', 'evolve', 'bloom', 'thump', 'touchdown', 'sting', 'bass', 'ping', 'ding1', 'ding2', 'ding3', 'ding4', 'ding5',
  'grown', 'gather', 'glory', 'arriveSea', 'arriveVolcano', 'arriveSky', 'roar', 'trophy', 'wham', 'thunder', 'quake', 'heartbeat', 'bust', 'liftoff']);
const SMALL = new Set(['burstWhite', 'error', 'swap', 'coin', 'jelly', 'passer', 'morse', 'toggle', 'clink', 'crack', 'egg', 'quack', 'twinkle', 'snore', 'knot', 'spice', 'grind', 'cloth', 'camp']);
const QUIET = new Set(['click', 'flag', 'unflag', 'pop', 'card']); // heard all the time, everywhere
const target = (name) => (BIG.has(name) ? -19 : QUIET.has(name) ? -30 : SMALL.has(name) || /^(gem|puff|creak)\d/.test(name) ? -25 : -22);
const SLACK = 4, PEAK = -.4;

const server = await startServer(0), base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome' }), page = await browser.newPage();
await page.goto(base);
const measure = () => page.evaluate(async () => {
  const Real = OfflineAudioContext, rate = 48000, db = (v, k) => k * Math.log10(v || 1e-12);
  Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { hasBeenActive: true } });
  let made = null;
  window.AudioContext = class { constructor() { made = new Real(1, rate * 3.8, rate); Object.defineProperty(made, 'state', { get: () => 'running' }); return made; } };
  const read = (d) => {
    let peak = 0, best = 0, sum = 0;
    for (let i = 0; i < d.length; i++) { peak = Math.max(peak, Math.abs(d[i])); sum += d[i] ** 2; if (i >= rate / 10) sum -= d[i - rate / 10] ** 2; best = Math.max(best, sum / (rate / 10)); }
    return { peak: db(peak, 20), loud: db(best, 10) };
  };
  await (await import(new URL('js/core/clips.js', location.href).href)).ready;
  const file = (q) => new URL(`js/core/sound.js${q}`, location.href).href, { names } = (await import(file(''))).sound;
  const jobs = names.flatMap((name) => [0, 1, 2].map((i) => ({ name, i }))); // three times each, because every play differs a little
  for (const job of jobs) { // the press that wakes the audio, and the effect one second later: only then the limiter has settled
    const { sound } = await import(file(`?${job.name}${job.i}`));
    made = null;
    window.dispatchEvent(new Event('pointerdown'));
    job.ctx = made;
    made?.suspend(1).then(() => { sound.play(job.name); job.ctx?.resume(); });
  }
  const hear = async (job) => {
    if (!job.ctx) return;
    const full = await job.ctx.startRendering(), hp = new Real(1, full.length, rate), src = hp.createBufferSource(), cut = [hp.createBiquadFilter(), hp.createBiquadFilter()];
    for (const f of cut) { f.type = 'highpass'; f.frequency.value = 350; }
    src.buffer = full; src.connect(cut[0]).connect(cut[1]).connect(hp.destination); src.start();
    job.all = read(full.getChannelData(0));
    job.small = read((await hp.startRendering()).getChannelData(0)).loud;
    job.ctx = null;
  };
  const queue = [...jobs];
  await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await hear(queue.pop()); }));
  const mid = (list) => list.sort((x, y) => x - y)[1], out = {};
  for (const name of names) {
    const t = jobs.filter((j) => j.name === name && j.all);
    out[name] = t.length === 3 ? { peak: Math.max(...t.map((j) => j.all.peak)), loud: mid(t.map((j) => j.all.loud)), small: mid(t.map((j) => j.small)) } : null;
  }
  return out;
});
const found = await measure();

// Every button clicks, once. A game that answers with a sound of its own does not get a second one on top.
const both = await browser.newContext(), clicks = await both.newPage(), heardBy = (p) => p.evaluate(async () => (await import(new URL('js/core/sound.js', location.href).href)).sound.asked);
await clicks.goto(`${base}?net=local&debug=1&role=host&cid=A&auto=_template#r=soundcheck234`);
const guest = await both.newPage();
await guest.goto(`${base}?net=local&debug=1&role=guest&cid=B#r=soundcheck234`);
for (const p of [clicks, guest]) await p.waitForFunction(() => window.__mp?.state, null, { timeout: 15000 });
await clicks.bringToFront();
const answers = async (what, act) => { const before = await heardBy(clicks); await act(); await clicks.waitForTimeout(350); return [what, await heardBy(clicks) - before]; };
const once = [
  await answers('a button in the top bar', () => clicks.getByTestId('how-to-play').click()),
  await answers('a button in a dialog', () => clicks.locator('dialog button').last().click()),
  await answers('a move in a game', () => clicks.locator('.g-_template button, .g-template button').first().click()),
];
await browser.close();
server.close();

/** What the ear gets: small speakers count in full, deep notes on good ones only when they stand out. */
const heard = (m) => Math.max(m.small, m.loud - 9);
if (process.argv.includes('--levels')) {
  const now = Object.fromEntries([...(await (await import('node:fs/promises')).readFile(new URL('../../js/core/sound.js', import.meta.url), 'utf8')).match(/const LEVELS = \{([^}]*)\}/)[1].matchAll(/(\w+): ([\d.]+)/g)].map((m) => [m[1], Number(m[2])]));
  console.log(`const LEVELS = { ${Object.entries(found).map(([n, m]) => `${n}: ${Math.min(30, (now[n] ?? 2) * 10 ** ((target(n) - heard(m)) / 20)).toPrecision(2) * 1}`).join(', ')} };`);
}
let failed = 0;
for (const [what, n] of once) if (n !== 1) { failed++; console.log(`FAIL  ${what} made ${n} sounds instead of one`); }
for (const [name, m] of Object.entries(found)) {
  const off = m ? heard(m) - target(name) : -99, bad = !m || Math.abs(off) > SLACK || m.peak > PEAK;
  if (bad) failed++;
  if (bad || process.argv.includes('--all')) console.log(`${bad ? 'FAIL' : 'ok  '}  ${name.padEnd(10)} ${m ? `${off > 0 ? '+' : ''}${off.toFixed(0)} dB off, peak ${m.peak.toFixed(0)}` : 'makes no sound'}`);
}
console.log(failed ? `\n${failed} checks FAILED` : `\nAll ${Object.keys(found).length} effects can be heard`);
process.exit(failed ? 1 : 0);
