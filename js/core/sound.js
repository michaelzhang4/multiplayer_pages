// Sound effects. The everyday ones are recordings (clips.js), everything else is made here from tones and noise.
import { clipFor } from './clips.js';

const STORE = 'mp.muted';
const THROTTLE = { pop: 42, click: 25, ping: 90, card: 40, turn: 400, coin: 60 }; // ms between two of the same

let ctx = null, out = null, hiss = null;
let muted = false;
try { muted = localStorage.getItem(STORE) === '1'; } catch { /* storage blocked, or not in a browser */ }
const last = {};
let purse = 0; // coins in quick succession climb a scale
let asked = 0;

const APPLE = 'GestureEvent' in globalThis; // Safari, and every browser on an iPhone
let away = false, fails = 0, pulse = { at: 0, clock: 0 }; // was the page left since the context was made, how many did not start, and when was its clock read

/** The context is only created once the page has seen a gesture; before that browsers block audio anyway. */
function wakeAudio() {
  const Ctx = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!Ctx) return false;
  if (!ctx) {
    if (globalThis.navigator?.userActivation?.hasBeenActive === false) return false;
    // 'playback' is heard on an iPhone that is on silent, but may be refused during a call. Then the ordinary kind has its turn.
    try { if (navigator.audioSession) navigator.audioSession.type = fails > 1 ? 'auto' : 'playback'; } catch { /* only Safari has it */ }
    ctx = new Ctx({ latencyHint: 'interactive' });
    away = false; pulse = { at: performance.now(), clock: ctx.currentTime };
    const limit = ctx.createDynamicsCompressor(); // keeps overlapping effects from adding up to a crackle
    limit.threshold.value = -9; limit.knee.value = 6; limit.ratio.value = 14; limit.attack.value = .002; limit.release.value = .12;
    const half = ctx.createGain(), round = ctx.createWaveShaper(); // rounds off what is too sudden for the limiter, instead of clipping it
    half.gain.value = .5;
    round.curve = Float32Array.from({ length: 2049 }, (_, i) => { const x = (i - 1024) / 512, a = Math.abs(x); return a < .6 ? x : Math.sign(x) * (.6 + .34 * Math.tanh((a - .6) / .34)); });
    out = ctx.createGain();
    out.connect(limit).connect(half).connect(round).connect(ctx.destination);
  }
  return true;
}

/** An iPhone stops the audio when you go to another app, and often it does not come back: it stays "interrupted", or says "running" while its clock
 *  stands still. Only a new context helps then (WebKit bugs 263627 and 276016). */
function stuck() {
  if (away) return true;
  const now = performance.now();
  if (now - pulse.at < 500) return false;
  const still = ctx.currentTime === pulse.clock;
  pulse = { at: now, clock: ctx.currentTime };
  return still;
}

// The press already starts the audio: the limiter swallows most of its first tenth of a second, and by the time of the click that is over.
// On an iPhone a finger may only start it when it is lifted.
function rouse(e) {
  try {
    if (muted || (APPLE && e.type === 'pointerdown' && e.pointerType !== 'mouse')) return;
    if (APPLE && ctx && stuck()) { fails = away ? 0 : fails % 2 + 1; ctx.close()?.catch?.(() => {}); ctx = null; }
    if (wakeAudio() && ctx.state !== 'running') ctx.resume()?.catch?.(() => {});
  } catch { /* audio unavailable */ }
}
if (globalThis.document) {
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(type, rouse, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) away = true; });
}

/** Chance only where the real thing is irregular too, like dice or crackling. Everything else sounds the same every time. */
const vary = (v, by = 0) => v * (1 + (Math.random() * 2 - 1) * by);

let level = 1; // of the effect that is being built
function recording(buffer) {
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = buffer; g.gain.value = level;
  src.connect(g).connect(out);
  src.start();
}
function shape(gain, t, dur, peak, attack) {
  gain.setValueAtTime(.0001, t);
  gain.exponentialRampToValueAtTime(peak * level, t + attack);
  gain.exponentialRampToValueAtTime(.0001, t + dur);
}
function tone(f, { to = f, type = 'sine', at = 0, dur = .1, gain = .2, attack = .005, wobble = 0 } = {}) {
  // Laptops and phones cannot play a deep sine. An overtone lets the ear fill it in.
  if (type === 'sine' && Math.min(f, to) < 260) tone(f * 3, { to: to * 3, type: 'triangle', at, dur: dur * .8, gain: gain * .3, attack });
  const t = ctx.currentTime + at, osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f, t);
  if (to !== f) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  shape(g.gain, t, dur, gain, attack);
  osc.connect(g).connect(out);
  if (wobble) {
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    lfo.frequency.value = 6.5; depth.gain.value = wobble;
    lfo.connect(depth).connect(osc.frequency);
    lfo.start(t); lfo.stop(t + dur);
  }
  osc.start(t); osc.stop(t + dur + .02);
}
function noise({ from = 1000, to = from, type = 'bandpass', q = 1, at = 0, dur = .08, gain = .1, attack = .004, same = false } = {}) {
  if (!hiss) {
    hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = hiss.getChannelData(0);
    let seed = 1; // the same noise on every visit
    for (let i = 0; i < data.length; i++) { seed = Math.imul(seed, 48271) % 2147483647; data[i] = seed / 1073741824 - Math.sign(seed); }
  }
  const t = ctx.currentTime + at, src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = hiss; src.loop = true;
  filter.type = type; filter.Q.value = q;
  filter.frequency.setValueAtTime(from, t);
  if (to !== from) filter.frequency.exponentialRampToValueAtTime(to, t + dur);
  shape(g.gain, t, dur, gain, attack);
  src.connect(filter).connect(g).connect(out);
  src.start(t, same ? .1 : Math.random() * .5); src.stop(t + dur + .02);
}

/** "Done": a dull little knock. Low, no note in it and exactly the same every time, because you hear it all the time. */
const tap = () => { noise({ type: 'lowpass', from: 420, q: .5, dur: .05, gain: .5, attack: .006, same: true }); tone(170, { dur: .05, gain: .16, attack: .006 }); };
/** A small metal bar, struck: the overtones die first. */
function strike(f, { at = 0, gain = .2, dur = 1 } = {}) {
  [[1, 1, 1], [1.003, .4, .9], [2.76, .3, .42], [5.4, .13, .2], [8.93, .05, .1]].forEach(([k, g, d]) => { if (f * k < 16000) tone(f * k, { at, dur: dur * d, gain: gain * g, attack: .002 }); });
}
/** A firework: the rocket whistles up for .55 s, then it bursts. */
const rocket = (from, to) => { tone(from, { to, dur: .56, gain: .07, attack: .2, wobble: 22 }); noise({ from: 700, to: 3000, q: .8, dur: .56, gain: .09, attack: .3 }); };
const bang = (at, size) => { tone(vary(128), { to: 42, at, dur: .3 + size * .4, gain: .85 * size, attack: .003 }); noise({ type: 'lowpass', from: 3200, to: 240, at, dur: .25 + size * .4, gain: .75 * size, attack: .002 }); };

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]; // pentatonic, so any run of pops sounds like a tune
const EFFECTS = {
  click() { tap(); },
  pop() { tap(); },
  flag() { tap(); },
  unflag() { tap(); },
  boom() {
    noise({ type: 'lowpass', from: vary(1100, .15), to: 70, q: .6, dur: .85, gain: .8, attack: .008 });
    tone(vary(120, .08), { to: 32, dur: .7, gain: .75 });
    noise({ type: 'lowpass', from: 500, to: 60, at: .12, dur: .9, gain: .16, attack: .05 });
  },
  win() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => { tone(f, { type: 'triangle', at: i * .1, dur: i === 3 ? .7 : .28, gain: .17 }); tone(f * 2, { at: i * .1, dur: .2, gain: .03 }); }); },
  lose() { [392, 311.13, 233.08].forEach((f, i) => tone(f, { to: f * .97, type: 'triangle', at: i * .19, dur: i === 2 ? .75 : .3, gain: .16, attack: .015 })); },
  card() { noise({ type: 'lowpass', from: vary(620, .1), to: 340, q: .5, dur: .12, gain: .4, attack: .05 }); tone(vary(170, .06), { to: 130, at: .05, dur: .06, gain: .16, attack: .012 }); },
  clue() { tone(vary(880, .006), { dur: .32, gain: .11 }); tone(1318.5, { at: .085, dur: .42, gain: .1 }); },
  error() { tone(vary(208), { to: 185, type: 'triangle', dur: .09, gain: .2 }); tone(vary(175), { to: 150, type: 'triangle', at: .11, dur: .14, gain: .2 }); },
  turn() { tone(587.33, { dur: .16, gain: .11, attack: .01 }); tone(783.99, { at: .11, dur: .34, gain: .12, attack: .01 }); },
  ghost() { tone(vary(300), { to: 560, dur: .42, gain: .13, attack: .08, wobble: 14 }); tone(vary(540), { to: 250, at: .34, dur: .6, gain: .12, attack: .09, wobble: 12 }); },
  /** A tower clock, one strike. */
  bell() { [[196, .2, 1.7], [392.6, .11, 1.2], [470, .07, .8], [588, .05, .6], [1177, .02, .3]].forEach(([f, gain, dur]) => tone(f, { dur, gain, attack: .006 })); noise({ from: 2400, dur: .03, gain: .05 }); },
  /** Low strings: somebody you did not want to meet. */
  sting() { [98, 103.8, 146.8].forEach((f, i) => tone(f, { to: f * .97, type: 'sawtooth', at: i * .035, dur: 1.25, gain: .085, attack: .03, wobble: 2 })); tone(62, { to: 34, dur: .8, gain: .6, attack: .008 }); },
  /** A handful of dice on a hard table. */
  dice() { for (let i = 0, at = 0; i < 7; at += vary(.045 + i * .012, .3), i++) { const loud = 1 - i * .11; noise({ from: vary(1100, .3), q: 2, at, dur: .03, gain: .2 * loud }); tone(vary(300, .25), { to: 160, at, dur: .035, gain: .24 * loud }); } },
  /** Tyres on a runway: two chirps, then the plane rolls out. */
  touchdown() { for (const at of [0, .14]) noise({ from: vary(2300, .08), to: 1500, q: 9, at, dur: .2, gain: .55, attack: .012 }); noise({ type: 'lowpass', from: 430, to: 85, at: .05, dur: 2.3, gain: .45, attack: .12 }); tone(74, { to: 42, at: .02, dur: .35, gain: .5 }); },
  /** Money: a small glass chime. */
  coin(quick) { purse = quick ? Math.min(purse + 1, SCALE.length - 1) : 0; const f = vary(698.46 * 2 ** (SCALE[purse] / 12), .003); tone(f, { dur: .5, gain: .13, attack: .006 }); tone(f * 2.76, { dur: .14, gain: .024 }); },
  /** Something soft that swims by. */
  jelly() { tone(vary(170), { to: 310, dur: .38, gain: .22, attack: .09, wobble: 8 }); tone(vary(340), { to: 590, at: .14, dur: .3, gain: .07, attack: .08, wobble: 10 }); },
  /** The word was found: a quick fanfare and a few people clapping. */
  cheer() {
    [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, { type: 'triangle', at: i * .075, dur: i === 4 ? .65 : .22, gain: .17 }));
    for (let i = 0; i < 15; i++) noise({ from: vary(1500, .3), q: 1.2, at: .32 + i * vary(.06, .3), dur: .035, gain: .17 * (1 - i / 19), attack: .002 });
  },
  /** A match is struck. */
  flame() { noise({ type: 'lowpass', from: 600, to: 1900, q: .6, dur: .22, gain: .22, attack: .07 }); noise({ type: 'lowpass', from: 800, to: 240, at: .1, dur: .5, gain: .16, attack: .1 }); },
  ping() { const f = vary(1046.5, .008); tone(f, { dur: .45, gain: .3, attack: .004 }); tone(f * 1.5, { dur: .16, gain: .08 }); tone(f, { at: .17, dur: .4, gain: .09 }); },
  // ---- Monster Match: gems that rise with every chain reaction, the elements, blows and the big moment
  ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`gem${i}`, () => { const f = vary(329.63 * 2 ** (SCALE[i] / 12), .004); tone(f, { type: 'triangle', dur: .2, gain: .24, attack: .005 }); tone(f * 2, { at: .045, dur: .2, gain: .045, attack: .01 }); }])),
  swap() { noise({ type: 'lowpass', from: vary(420), to: 900, dur: .08, gain: .06, attack: .03 }); tone(vary(230), { to: 320, dur: .08, gain: .16, attack: .014 }); },
  whoosh() { noise({ type: 'lowpass', from: 280, to: 1200, q: .7, dur: .36, gain: .28, attack: .2 }); },
  splash() { noise({ type: 'lowpass', from: 1500, to: 280, q: .5, dur: .42, gain: .3, attack: .03 }); for (const at of [.07, .16, .22]) tone(vary(250, .3), { to: vary(560, .2), at, dur: .07, gain: .12 }); },
  leaves() { for (let i = 0; i < 5; i++) noise({ type: 'lowpass', from: vary(1400, .3), q: .6, at: i * vary(.035, .3), dur: .08, gain: .13, attack: .035 }); },
  zap() { tone(vary(700), { to: 110, type: 'triangle', dur: .16, gain: .2, wobble: 110 }); noise({ from: 1300, q: .6, dur: .11, gain: .1 }); tone(vary(420), { to: 140, type: 'triangle', at: .09, dur: .1, gain: .12, wobble: 70 }); },
  cosmos() { [587.33, 880, 1174.7].forEach((f, i) => tone(vary(f, .01), { to: f * 1.12, at: i * .06, dur: .42, gain: .085 - i * .02, attack: .03, wobble: 6 })); },
  ice() { [880, 1174.7, 1480].forEach((f, i) => tone(vary(f, .02), { at: i * .045, dur: .24, gain: .05, attack: .004 })); noise({ from: 1900, q: .7, dur: .08, gain: .03, attack: .012 }); },
  guard() { tone(vary(392), { type: 'triangle', dur: .22, gain: .26, attack: .003 }); tone(vary(784), { dur: .26, gain: .07, attack: .003 }); noise({ from: 1100, dur: .03, gain: .08 }); },
  hit() { tone(vary(230), { to: 88, dur: .12, gain: .55, attack: .002 }); noise({ type: 'lowpass', from: 2600, to: 500, dur: .07, gain: .3, attack: .002 }); },
  thump() { tone(vary(150), { to: 38, dur: .36, gain: .85, attack: .003 }); noise({ type: 'lowpass', from: 1700, to: 120, dur: .26, gain: .5, attack: .003 }); },
  mend() { [659.25, 880, 1174.7].forEach((f, i) => tone(f, { at: i * .07, dur: .26, gain: .12, attack: .012 })); },
  charge() { tone(vary(330), { to: 660, type: 'triangle', dur: .15, gain: .19, attack: .012 }); tone(990, { at: .1, dur: .14, gain: .025 }); },
  drain() { tone(vary(640), { to: 130, type: 'triangle', dur: .36, gain: .22, wobble: 14 }); },
  crunch() { for (const at of [0, .075]) { noise({ type: 'lowpass', from: vary(1000), to: 320, at, dur: .055, gain: .42, attack: .003 }); tone(vary(190), { to: 90, at, dur: .05, gain: .3 }); } },
  slash() { noise({ type: 'lowpass', from: vary(1700), to: 380, q: .6, dur: .15, gain: .3, attack: .035 }); },
  tick() { [[880, 0], [660, .16], [880, .32]].forEach(([f, at]) => { tone(f, { to: f * .8, at, dur: .045, gain: .2, attack: .002 }); noise({ from: f, q: 4, at, dur: .02, gain: .1 }); }); },
  bass() { tone(vary(98), { to: 46, dur: .42, gain: .85, attack: .004 }); tone(196, { to: 92, type: 'triangle', dur: .16, gain: .2 }); },
  /** Light gathers, for about a second and a half ... */
  evolve() { tone(146.8, { to: 587.3, dur: 1.75, gain: .16, attack: .5, wobble: 5 }); [293.7, 370, 440, 587.3, 740, 880, 1174.7, 1480, 1760].forEach((f, i) => tone(f, { at: .1 + i * .17 - i * i * .003, dur: .3, gain: .05 + i * .006, attack: .02 })); noise({ from: 700, to: 7000, q: .8, dur: 1.7, gain: .1, attack: 1.3 }); },
  /** ... and bursts. */
  bloom() { [293.7, 440, 587.3, 740, 880].forEach((f, i) => { tone(f, { type: 'triangle', at: i * .018, dur: 1.15, gain: .13, attack: .006 }); tone(f * 2, { at: i * .018, dur: .7, gain: .03 }); }); tone(110, { to: 41, dur: .6, gain: .75, attack: .004 }); noise({ from: 6500, to: 1200, q: .6, dur: .6, gain: .2, attack: .005 }); },
  // ---- Hanabi: a card that fits rings a bell, higher with every number. A finished colour gets its own firework: the rocket climbs for
  //      .55 s, then it bursts (the animation in the game keeps the same time).
  ...Object.fromEntries([659.25, 783.99, 880, 1046.5, 1318.5].map((f, i) => [`ding${i + 1}`, () => strike(f, { gain: .3, dur: 1.15 + i * .12 })])),
  /** Peony: one big round bang, then it crackles. */
  burstRed() {
    rocket(420, 1250); bang(.55, 1);
    [523.25, 659.25, 783.99].forEach((f, i) => strike(f, { at: .6 + i * .05, gain: .13, dur: 1.5 }));
    for (let i = 0; i < 20; i++) noise({ from: vary(3000, .4), q: 2, at: .85 + i * vary(.05, .5), dur: .028, gain: .3 * (1 - i / 24), attack: .001 });
  },
  /** Willow: a soft burst, then golden rain that takes its time coming down. */
  burstYellow() {
    rocket(360, 980); bang(.55, .6);
    noise({ type: 'highpass', from: 7200, to: 2600, at: .6, dur: 2, gain: .13, attack: .12 });
    [1567.98, 1318.51, 1174.66, 987.77, 880, 783.99, 659.25].forEach((f, i) => strike(f, { at: .66 + i * .15, gain: .15 * (1 - i * .07), dur: 1 }));
  },
  /** Palm: the trunk goes up, five fronds snap open one after the other. */
  burstGreen() {
    rocket(300, 1500); bang(.55, .8);
    [349.23, 440, 523.25, 698.46, 880].forEach((f, i) => { const at = .72 + i * .115; bang(at, .28); strike(f * 2, { at, gain: .15, dur: .75 }); });
    for (let i = 0; i < 9; i++) noise({ from: vary(4400, .3), q: 1.4, at: 1.4 + i * .06, dur: .06, gain: .1, attack: .012 });
  },
  /** Ring: two bangs, and a ring of glass that keeps humming. */
  burstBlue() {
    rocket(620, 1750); bang(.55, .75); bang(.79, .45);
    [587.33, 880, 1174.66].forEach((f, i) => { tone(f, { at: .82 + i * .03, dur: 1.75, gain: .16 - i * .035, attack: .02, wobble: 5 }); tone(f * 1.004, { at: .82 + i * .03, dur: 1.75, gain: .09, attack: .02 }); });
    strike(1760, { at: .84, gain: .12, dur: 1.4 });
  },
  /** Glitter: a dry crack, then a sky full of tiny lights. */
  burstWhite() {
    rocket(800, 2300); bang(.55, .36); noise({ type: 'highpass', from: 5200, at: .55, dur: .16, gain: .16, attack: .003 });
    for (let i = 0; i < 26; i++) strike([2093, 2349.3, 2637, 3136, 3520, 4186][Math.floor(Math.random() * 6)], { at: .68 + i * vary(.058, .5), gain: .17 * (1 - i / 34), dur: .3 });
  },
  // ---- Something from each game's own world. Whatever has no sound of its own gets the quiet `click` every button has (core/shell/sound.js).
  /** Word Spies: a lamp goes on behind a window. */
  lamp() { noise({ from: 2600, q: 3, dur: .018, gain: .3, attack: .001 }); tone(vary(310), { to: 262, dur: .03, gain: .3, attack: .001 }); [392, 493.88, 587.33].forEach((f, i) => tone(f, { type: 'triangle', at: .05 + i * .02, dur: .6, gain: .11, attack: .03 })); },
  /** Only somebody walking home: two soft low notes, like a friendly "hm-mm". */
  passer() { tone(392, { type: 'triangle', dur: .34, gain: .15, attack: .07 }); tone(311.13, { type: 'triangle', at: .17, dur: .55, gain: .15, attack: .07 }); },
  /** A clue goes out in Morse. */
  morse() { [[0, .05], [.09, .15], [.27, .05], [.36, .05]].forEach(([at, dur]) => tone(784, { type: 'triangle', at, dur: dur + .03, gain: .13, attack: .003 })); },
  /** Land the Plane: a cockpit switch snaps over. */
  toggle() { for (const [f, at] of [[320, 0], [240, .06]]) { noise({ type: 'lowpass', from: 1100, q: .5, at, dur: .02, gain: .24, attack: .002 }); tone(vary(f), { to: f * .7, at, dur: .035, gain: .24, attack: .002 }); } },
  /** The tower answers. */
  radio() { noise({ from: 850, q: .8, dur: .32, gain: .1, attack: .04 }); tone(523.25, { at: .05, dur: .13, gain: .13, attack: .01 }); tone(659.25, { at: .18, dur: .2, gain: .13, attack: .01 }); },
  /** Coffee into a cup. */
  pour() { noise({ from: 700, to: 1500, q: 2.2, dur: .75, gain: .17, attack: .09 }); for (let i = 0; i < 7; i++) tone(vary(420 + i * 45, .12), { to: vary(640 + i * 60, .1), at: .08 + i * vary(.085, .3), dur: .05, gain: .1 }); },
  /** Metal Market: two bars touch. */
  clink() { strike(vary(587.33), { gain: .2, dur: .5 }); strike(vary(783.99), { at: .055, gain: .12, dur: .4 }); },
  // ---- Packmates: how pets grow, eggs, new lands, trophies, and what a fight between big ones sounds like
  /** The second form: light gathers quickly ... */
  grow() { [392, 493.88, 587.33, 783.99].forEach((f, i) => tone(f, { type: 'triangle', at: i * .14, dur: .34, gain: .1 + i * .02, attack: .05 })); tone(130.8, { to: 196, dur: .74, gain: .2, attack: .5 }); noise({ type: 'lowpass', from: 260, to: 1300, q: .6, dur: .74, gain: .12, attack: .6 }); },
  /** ... and there it stands. */
  grown() { [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, { type: 'triangle', at: i * .04, dur: i === 4 ? .9 : .5, gain: .15, attack: .005 })); tone(140, { to: 58, dur: .34, gain: .7, attack: .004 }); noise({ type: 'lowpass', from: 2400, to: 420, dur: .24, gain: .2, attack: .004 }); },
  /** The last form: something enormous draws breath for a second and a quarter, falls into one point, and it is silent. */
  gather() {
    for (const f of [73.4, 110, 146.8]) tone(f, { dur: 1.32, gain: .2, attack: 1.2, wobble: 2 });
    [220, 293.7, 370, 440, 587.3].forEach((f, i) => { const at = .2 + i * .19; tone(f, { type: 'triangle', at, dur: 1.32 - at, gain: .06, attack: (1.32 - at) * .88 }); });
    noise({ type: 'lowpass', from: 160, to: 1500, q: .5, dur: 1.32, gain: .24, attack: 1.22 });
  },
  heartbeat() { for (const [at, loud] of [[0, 1], [.14, .55]]) { tone(84, { to: 42, at, dur: .22, gain: .85 * loud, attack: .008 }); noise({ type: 'lowpass', from: 240, to: 80, at, dur: .1, gain: .3 * loud, attack: .008 }); } },
  /** ... and then it stands there. The greatest sound of the game. */
  glory() {
    tone(104, { to: 34, dur: 1.2, gain: .9, attack: .003 }); noise({ type: 'lowpass', from: 3600, to: 140, q: .5, dur: 1, gain: .75, attack: .003 });
    [146.8, 220, 293.7, 370, 440, 587.3].forEach((f, i) => { tone(f, { type: 'triangle', at: i * .012, dur: 2.2, gain: .14, attack: .012 }); tone(f * 1.005, { type: 'triangle', at: .02 + i * .012, dur: 1.9, gain: .06, attack: .05 }); });
    [587.3, 740, 880, 1174.7].forEach((f, i) => strike(f, { at: .2 + i * .12, gain: .11, dur: 1.5 }));
  },
  /** A present comes flying, and turns over as it does. */
  egg() { for (let i = 0; i < 4; i++) noise({ type: 'lowpass', from: 330, to: 760, q: .6, at: i * .19, dur: .17, gain: .2 * (1 - i * .12), attack: .08 }); [392, 523.25, 659.25].forEach((f, i) => tone(f, { type: 'triangle', at: .02 + i * .11, dur: .42, gain: .13, attack: .012 })); },
  crack() { for (const [at, f] of [[0, 1250], [.045, 900]]) { noise({ from: vary(f, .15), q: 1.3, at, dur: .024, gain: .4, attack: .001 }); tone(vary(260, .1), { to: 130, at, dur: .03, gain: .24, attack: .002 }); } },
  /** The lid flies off, and somebody says hello. */
  hatch() { noise({ type: 'lowpass', from: 1300, to: 320, dur: .1, gain: .4, attack: .003 }); tone(210, { to: 95, dur: .09, gain: .4, attack: .003 }); for (const [at, f] of [[.2, 784], [.33, 932]]) { tone(f, { to: f * 1.1, at, dur: .09, gain: .15, attack: .014 }); tone(f * 2, { to: f * 2.2, at, dur: .06, gain: .02, attack: .014 }); } },
  /** A star falls, lands after a quarter of a second, and it gets warm. */
  star() { [1174.7, 987.8, 784].forEach((f, i) => tone(f, { at: i * .07, dur: .1, gain: .05, attack: .01 })); [261.6, 329.6, 392].forEach((f) => tone(f, { type: 'triangle', at: .23, dur: 1, gain: .12, attack: .012 })); strike(1046.5, { at: .23, gain: .2, dur: 1.1 }); strike(1318.5, { at: .32, gain: .11, dur: .9 }); },
  /** New lands: a wave runs up the beach, the mountain mumbles, the wind has a harp. */
  arriveSea() { noise({ type: 'lowpass', from: 240, to: 820, q: .5, dur: 1.25, gain: .5, attack: .75 }); noise({ type: 'lowpass', from: 700, to: 240, q: .5, at: .85, dur: 1.3, gain: .36, attack: .25 }); [293.7, 440, 587.3, 740].forEach((f, i) => tone(f, { type: 'triangle', at: .1 + i * .1, dur: 1, gain: .13, attack: .012 })); },
  arriveVolcano() { noise({ type: 'lowpass', from: 170, to: 75, q: .6, dur: 2, gain: .9, attack: .5 }); tone(55, { dur: 1.9, gain: .4, attack: .5, wobble: 2 }); for (let i = 0; i < 6; i++) tone(vary(120, .25), { to: vary(230, .2), at: .25 + i * vary(.21, .3), dur: .08, gain: .2, attack: .02 }); [220, 261.6, 329.6, 440].forEach((f, i) => tone(f, { type: 'triangle', at: .1 + i * .12, dur: 1.1, gain: .13, attack: .014 })); },
  arriveSky() { noise({ type: 'lowpass', from: 480, to: 1100, q: .8, dur: 1.9, gain: .2, attack: 1 }); [392, 587.3, 659.3, 880, 1174.7].forEach((f, i) => { tone(f, { type: 'triangle', at: .08 + i * .085, dur: 1.2, gain: .12, attack: .008 }); tone(f / 2, { at: .08 + i * .085, dur: 1, gain: .05, attack: .02 }); }); },
  /** Somebody large is there, in the dark. */
  growl() { tone(74, { to: 55, type: 'sawtooth', dur: .85, gain: .1, attack: .25, wobble: 7 }); tone(76.5, { to: 56, type: 'sawtooth', dur: .85, gain: .08, attack: .28, wobble: 9 }); noise({ type: 'lowpass', from: 300, to: 110, q: 1.2, dur: .85, gain: .5, attack: .25 }); },
  /** A ruler gets angry: large, round, and a little silly. */
  roar() {
    tone(105, { to: 165, type: 'sawtooth', dur: .42, gain: .13, attack: .08, wobble: 13 }); tone(165, { to: 68, type: 'sawtooth', at: .24, dur: .72, gain: .17, attack: .06, wobble: 11 }); tone(167, { to: 71, type: 'triangle', at: .24, dur: .72, gain: .3, attack: .06, wobble: 14 });
    noise({ from: 360, to: 820, q: 1.3, dur: .4, gain: .6, attack: .1 }); noise({ from: 820, to: 210, q: 1.1, at: .26, dur: .7, gain: .7, attack: .05 }); tone(64, { to: 38, dur: .85, gain: .55, attack: .05 });
  },
  /** The light goes out. */
  hush() { noise({ type: 'lowpass', from: 1100, to: 110, q: .5, dur: .3, gain: .5, attack: .02 }); tone(196, { to: 49, dur: .34, gain: .4, attack: .02 }); },
  /** The power that was used against you is yours now. */
  trophy() { tone(110, { to: 44, dur: .5, gain: .75, attack: .003 }); noise({ type: 'lowpass', from: 2200, to: 260, dur: .3, gain: .3, attack: .003 }); [[293.7, 0], [440, .11], [587.3, .22], [740, .36], [880, .36], [1174.7, .36]].forEach(([f, at]) => tone(f, { type: 'triangle', at, dur: at === .36 ? 1.4 : .3, gain: .15, attack: .008 })); strike(1174.7, { at: .36, gain: .16, dur: 1.6 }); strike(1760, { at: .5, gain: .08, dur: 1.2 }); },
  /** The heaviest blow there is. */
  wham() { noise({ from: 1900, to: 700, q: .7, dur: .045, gain: .8, attack: .001 }); tone(vary(185), { to: 34, dur: .5, gain: 1, attack: .002 }); noise({ type: 'lowpass', from: 2400, to: 90, dur: .3, gain: .75, attack: .002 }); noise({ type: 'lowpass', from: 150, to: 60, at: .1, dur: .5, gain: .7, attack: .06 }); },
  /** A young wolf, sweet and proud. */
  howl() { for (const [k, gain, type] of [[1, .15, 'triangle'], [2, .025, 'sine']]) { tone(330 * k, { to: 622 * k, type, dur: .36, gain, attack: .14 }); tone(622 * k, { type, at: .2, dur: .62, gain, attack: .14, wobble: 7 * k }); tone(622 * k, { to: 415 * k, type, at: .56, dur: .44, gain: gain * .8, attack: .12 }); } },
  /** A crack, and then it rolls away. */
  thunder() { for (const [at, gain] of [[0, .9], [.055, .6]]) noise({ type: 'lowpass', from: 4200, to: 500, q: .4, at, dur: .13, gain, attack: .001 }); tone(92, { to: 32, dur: .9, gain: .7, attack: .004 }); for (let i = 0; i < 6; i++) noise({ type: 'lowpass', from: vary(260, .3), to: 65, at: .12 + i * vary(.14, .3), dur: .34, gain: .8 * (1 - i * .14), attack: .05 }); },
  /** The ground growls, and stones knock against each other. */
  quake() { noise({ type: 'lowpass', from: 210, to: 80, q: .8, dur: .85, gain: .95, attack: .14 }); tone(54, { to: 43, dur: .85, gain: .6, attack: .12, wobble: 5 }); for (let i = 0; i < 7; i++) { const at = .05 + i * vary(.1, .35); tone(vary(270, .3), { to: 130, at, dur: .045, gain: .3, attack: .002 }); noise({ type: 'lowpass', from: vary(1100, .3), to: 400, at, dur: .035, gain: .28, attack: .002 }); } },
  /** A whole team comes running to help. */
  stampede() { for (let i = 0, at = 0; i < 15; at += .062 - i * .0012, i++) { const loud = .3 + i * .05; tone(vary(i % 2 ? 175 : 138, .08), { to: 72, at, dur: .06, gain: .6 * loud, attack: .003 }); noise({ type: 'lowpass', from: vary(620, .2), to: 220, at, dur: .045, gain: .4 * loud, attack: .003 }); } [392, 523.25, 659.25].forEach((f, i) => tone(f, { type: 'triangle', at: .42 + i * .1, dur: .34, gain: .11, attack: .015 })); },
  /** Hit so hard that it flies over the horizon: it gets smaller, nothing, ting. */
  twinkle() { tone(1175, { to: 330, dur: .55, gain: .15, attack: .05, wobble: 9 }); tone(590, { to: 165, type: 'triangle', dur: .5, gain: .08, attack: .05 }); strike(1568, { at: .68, gain: .3, dur: .7 }); },
  /** Rubber, with a voice. */
  quack() { tone(vary(470, .03), { to: 300, type: 'sawtooth', dur: .17, gain: .13, attack: .012, wobble: 24 }); noise({ from: 1000, to: 700, q: 4, dur: .15, gain: .6, attack: .01 }); tone(vary(235, .03), { to: 150, type: 'triangle', dur: .15, gain: .3, attack: .01 }); },
  /** An old camera: click, clack, and it hands you the picture. */
  shutter() { for (const [at, f, loud] of [[0, 1500, 1], [.075, 1050, .8]]) { noise({ from: f, to: f * .6, q: 1.1, at, dur: .03, gain: .75 * loud, attack: .001 }); tone(290, { to: 120, at, dur: .045, gain: .4 * loud, attack: .001 }); } tone(118, { to: 132, type: 'triangle', at: .24, dur: .5, gain: .1, attack: .05, wobble: 6 }); noise({ type: 'lowpass', from: 420, to: 760, q: .8, at: .24, dur: .5, gain: .22, attack: .05 }); },
  /** Somebody gets a ribbon: ta, daa. */
  award() { tone(392, { type: 'triangle', dur: .12, gain: .17, attack: .006 }); tone(196, { dur: .12, gain: .12, attack: .006 }); [523.25, 659.25, 783.99].forEach((f, i) => tone(f, { type: 'triangle', at: .13 + i * .008, dur: .62, gain: .12, attack: .008 })); tone(261.63, { at: .13, dur: .6, gain: .13, attack: .01 }); strike(1046.5, { at: .15, gain: .08, dur: .8 }); },
  /** In, and out again with a little whistle. */
  snore() { noise({ type: 'lowpass', from: 150, to: 420, q: 1.6, dur: .62, gain: .42, attack: .4 }); tone(68, { to: 92, type: 'triangle', dur: .6, gain: .16, attack: .3, wobble: 16 }); noise({ type: 'lowpass', from: 620, to: 260, q: .6, at: .82, dur: .6, gain: .16, attack: .14 }); tone(560, { to: 430, at: .84, dur: .5, gain: .05, attack: .12 }); },
  // ---- Seven or Bust: breath, rubber and a bang
  /** Rubber under tension while everybody waits for the card. There are three, for a short wait and for a long one. */
  ...Object.fromEntries([9, 14, 20].map((n, k) => [`creak${k + 1}`, () => { for (let i = 0, at = 0; i < n; at += vary(.036 - i * .0004, .12), i++) { const f = vary(560, .1), loud = .5 + .5 * i / n; noise({ from: f, q: 5, at, dur: .026, gain: .4 * loud, attack: .003 }); tone(f / 2, { to: f * .42, type: 'triangle', at, dur: .03, gain: .15 * loud, attack: .003 }); } }])),
  /** One more breath into the balloon. The fuller it is, the higher it sounds. */
  ...Object.fromEntries([.11, .1, .075, .058, .054, .054].map((gain, i) => [`puff${i + 1}`, () => { const f = vary(261.63 * 2 ** (SCALE[i] / 12), .004); noise({ type: 'lowpass', from: 950, to: 340, q: .5, dur: .2, gain: .14, attack: .05 }); tone(f, { type: 'triangle', at: .05, dur: .26, gain, attack: .02 }); tone(f * 2, { at: .06, dur: .18, gain: gain * .22, attack: .02 }); }])),
  /** It bursts, and the shreds flutter down. */
  bust() { noise({ type: 'lowpass', from: 6000, to: 320, q: .4, dur: .13, gain: .78, attack: .001 }); tone(vary(230), { to: 58, dur: .2, gain: .75, attack: .001 }); noise({ type: 'lowpass', from: 900, to: 160, q: .5, at: .05, dur: .3, gain: .3, attack: .01 }); for (let i = 0; i < 5; i++) noise({ from: vary(620 - i * 60, .1), q: 2.5, at: .22 + i * vary(.055, .2), dur: .035, gain: .3 * (1 - i * .16), attack: .004 }); },
  /** A bow is tied: pulled once, pulled twice, and it holds. */
  knot() { for (const [at, loud] of [[0, .7], [.12, 1]]) noise({ type: 'lowpass', from: 760, to: 380, q: .7, at, dur: .1, gain: .2 * loud, attack: .045 }); tone(vary(262, .01), { to: 196, type: 'triangle', at: .21, dur: .18, gain: .11, attack: .006 }); tone(392, { at: .24, dur: .3, gain: .028, attack: .02 }); },
  /** Three strokes with the pump. */
  pump() { for (const at of [0, .21, .42]) { noise({ type: 'lowpass', from: 480, to: 1000, q: .8, at, dur: .15, gain: .3, attack: .09 }); tone(vary(175, .02), { to: 128, at: at + .13, dur: .07, gain: .4, attack: .004 }); } },
  /** A plaster: smoothed down, patted twice, and all is well. */
  patched() { noise({ type: 'lowpass', from: 1500, to: 500, q: .6, dur: .09, gain: .16, attack: .03 }); for (const at of [.1, .2]) { tone(vary(210), { to: 140, at, dur: .07, gain: .2, attack: .003 }); noise({ type: 'lowpass', from: 700, to: 260, at, dur: .05, gain: .14, attack: .003 }); } [392, 523.25].forEach((f, i) => tone(f, { type: 'triangle', at: .28 + i * .09, dur: .36, gain: .055, attack: .012 })); },
  /** The seventh number: it takes off. The six breaths were the scale, this is the chord. */
  liftoff() { [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(f, { type: 'triangle', at: i * .07, dur: i === 4 ? 1.1 : .34, gain: .042, attack: .006 })); [523.25, 783.99].forEach((f) => tone(f, { type: 'triangle', at: .28, dur: 1, gain: .026, attack: .02 })); tone(130.8, { dur: .5, gain: .17, attack: .006 }); noise({ type: 'lowpass', from: 300, to: 1500, q: .5, dur: .9, gain: .1, attack: .5 }); strike(1568, { at: .36, gain: .042, dur: 1.2 }); },
  // ---- Spice Caravan: sand, cloth and bells
  /** A handful of spice runs into a bag. */
  spice() { for (let i = 0; i < 9; i++) noise({ type: 'lowpass', from: vary(1500, .3), to: 700, q: .8, at: i * vary(.013, .5), dur: .03, gain: .2 * (1 - i * .07), attack: .003 }); noise({ type: 'lowpass', from: 420, to: 180, q: .5, at: .05, dur: .1, gain: .3, attack: .02 }); tone(vary(146, .04), { to: 104, at: .06, dur: .08, gain: .22, attack: .012 }); },
  /** The pestle goes round in the mortar. */
  grind() { for (const at of [0, .15]) { noise({ from: 420, to: 760, q: 1.4, at, dur: .09, gain: .34, attack: .03 }); noise({ from: 760, to: 380, q: 1.4, at: at + .07, dur: .1, gain: .3, attack: .03 }); } tone(174, { to: 220, type: 'triangle', dur: .26, gain: .1, attack: .04 }); tone(110, { dur: .06, gain: .2, attack: .006 }); },
  /** A heavy cloth is thrown open. */
  cloth() { noise({ type: 'lowpass', from: 320, to: 1150, q: .6, dur: .13, gain: .34, attack: .07 }); noise({ type: 'lowpass', from: 1000, to: 220, q: .5, at: .09, dur: .22, gain: .42, attack: .03 }); tone(130, { to: 82, at: .11, dur: .12, gain: .3, attack: .012 }); },
  /** The animal sets off, and the bells on its cloth ring. */
  bells() { [[523.25, 0], [659.25, .09], [783.99, .19], [659.25, .33], [1046.5, .42]].forEach(([f, at], i) => strike(f, { at, gain: i > 3 ? .17 : .12, dur: i > 3 ? 1.1 : .5 })); [0, .19, .42].forEach((at) => tone(120, { to: 74, at, dur: .07, gain: .24, attack: .006 })); },
  /** A tent, a fire, and quiet. */
  camp() { noise({ type: 'lowpass', from: 520, to: 170, q: .5, dur: .5, gain: .3, attack: .16 }); tone(261.63, { type: 'triangle', dur: .4, gain: .12, attack: .04 }); tone(196, { type: 'triangle', at: .24, dur: .62, gain: .14, attack: .05 }); for (let i = 0; i < 4; i++) noise({ from: vary(1300, .3), q: 2, at: .1 + i * vary(.13, .4), dur: .02, gain: .22, attack: .002 }); },
};

/** How much each effect is turned up so that all sit well next to each other. Measured: node tests/e2e/sound.mjs --levels prints this line. */
const LEVELS = { click: 0.19, pop: 0.19, flag: 0.19, unflag: 0.19, boom: 1.8, win: 0.99, lose: 1.9, card: 0.18, clue: 1.3, error: 0.8, turn: 0.99, ghost: 0.59, bell: 0.39, sting: 0.95, dice: 1, touchdown: 2, coin: 0.51, jelly: 1, cheer: 0.96, flame: 3.8, ping: 0.51, gem0: 0.63, gem1: 0.52, gem2: 0.47, gem3: 0.47, gem4: 0.49, gem5: 0.54, gem6: 0.56, gem7: 0.59, swap: 5, whoosh: 3, splash: 1.7, leaves: 4.8, zap: 1.3, cosmos: 0.96, ice: 2, guard: 0.63, hit: 5.5, thump: 2.9, mend: 0.81, charge: 1.5, drain: 0.59, crunch: 2.1, slash: 6, tick: 1.7, bass: 2.3, evolve: 1.5, bloom: 0.42, ding1: 0.26, ding2: 0.28, ding3: 0.29, ding4: 0.32, ding5: 0.37, burstRed: 0.33, burstYellow: 0.62, burstGreen: 0.53, burstBlue: 0.26, burstWhite: 0.31, lamp: 0.5, passer: 0.56, morse: 1.1, toggle: 0.67, radio: 1.1, pour: 1.7, clink: 0.2, grow: 0.78, grown: 0.5, gather: 1.4, heartbeat: 3.2, glory: 0.28, egg: 0.57, crack: 1.5, hatch: 1.6, star: 0.26, arriveSea: 0.79, arriveVolcano: 0.78, arriveSky: 0.67, growl: 2.2, roar: 0.76, hush: 0.91, trophy: 0.3, wham: 0.84, howl: 0.66, thunder: 0.87, quake: 0.88, stampede: 0.8, twinkle: 0.19, quack: 0.97, shutter: 1.2, award: 0.41, snore: 1, spice: 2, grind: 2.4, cloth: 1.1, bells: 0.39, camp: 1.9 };

export const sound = {
  get names() { return Object.keys(EFFECTS); },
  /** How many effects were asked for so far. */
  get asked() { return asked; },
  get muted() { return muted; },
  setMuted(value) {
    muted = !!value;
    if (muted) try { ctx?.suspend()?.catch?.(() => {}); } catch { /* nothing to stop */ } // an iPhone may go on with its music
    try { localStorage.setItem(STORE, muted ? '1' : '0'); } catch { /* the choice just lasts for this page */ }
  },
  /** Plays an effect by name. Unknown names, blocked audio and missing WebAudio are all silently ignored. */
  play(name) {
    if (!Object.hasOwn(EFFECTS, name)) return;
    asked++;
    if (muted) return;
    const now = performance.now(), gap = now - (last[name] ?? -Infinity);
    if (gap < (THROTTLE[name] ?? 30)) return;
    last[name] = now;
    try {
      if (!wakeAudio()) return;
      const go = () => { level = LEVELS[name] ?? 2; const clip = clipFor(name); try { if (clip) recording(clip); else EFFECTS[name](gap < 260); } catch { /* never let a sound break a game */ } };
      if (ctx.state === 'running') go();
      else ctx.resume()?.then(() => { if (!muted && performance.now() - now < 250) go(); }, () => {});
    } catch { /* audio unavailable */ }
  },
};
