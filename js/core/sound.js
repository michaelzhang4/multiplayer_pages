// Synthesised sound effects: no files, nothing to download. Short, soft, and a little different every time.
const STORE = 'mp.muted';
const THROTTLE = { pop: 42, click: 25, ping: 90, card: 40 }; // ms between two of the same

let ctx = null, out = null, hiss = null;
let muted = false;
try { muted = localStorage.getItem(STORE) === '1'; } catch { /* storage blocked, or not in a browser */ }
const last = {};
let run = 0; // pops in quick succession climb a scale

/** The context is only created once the page has seen a gesture; before that browsers block audio anyway. */
function wakeAudio() {
  const Ctx = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!Ctx) return false;
  if (!ctx) {
    if (globalThis.navigator?.userActivation?.hasBeenActive === false) return false;
    ctx = new Ctx({ latencyHint: 'interactive' });
    const soft = ctx.createDynamicsCompressor(); // keeps overlapping effects from adding up
    out = ctx.createGain();
    out.gain.value = .55;
    out.connect(soft).connect(ctx.destination);
  }
  return true;
}

const vary = (v, by = .03) => v * (1 + (Math.random() * 2 - 1) * by);

function shape(gain, t, dur, peak, attack) {
  gain.setValueAtTime(.0001, t);
  gain.exponentialRampToValueAtTime(peak, t + attack);
  gain.exponentialRampToValueAtTime(.0001, t + dur);
}
function tone(f, { to = f, type = 'sine', at = 0, dur = .1, gain = .2, attack = .005, wobble = 0 } = {}) {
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
function noise({ from = 1000, to = from, type = 'bandpass', q = 1, at = 0, dur = .08, gain = .1, attack = .004 } = {}) {
  if (!hiss) {
    hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime + at, src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = hiss; src.loop = true;
  filter.type = type; filter.Q.value = q;
  filter.frequency.setValueAtTime(from, t);
  if (to !== from) filter.frequency.exponentialRampToValueAtTime(to, t + dur);
  shape(g.gain, t, dur, gain, attack);
  src.connect(filter).connect(g).connect(out);
  src.start(t, Math.random() * .5); src.stop(t + dur + .02);
}

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]; // pentatonic, so any run of pops sounds like a tune
const EFFECTS = {
  click() { tone(vary(560, .05), { to: 380, dur: .06, gain: .42 }); noise({ from: 3200, dur: .02, gain: .12 }); },
  pop(quick) {
    run = quick ? Math.min(run + 1, SCALE.length - 1) : 0;
    const f = vary(390 * 2 ** (SCALE[run] / 12), .012);
    tone(f, { to: f * 1.45, dur: .08, gain: .36 });
  },
  flag() { tone(vary(170), { to: 95, dur: .08, gain: .6 }); tone(vary(640), { to: 860, type: 'triangle', at: .025, dur: .12, gain: .3 }); },
  unflag() { tone(vary(700), { to: 420, type: 'triangle', dur: .12, gain: .34 }); },
  boom() {
    noise({ type: 'lowpass', from: vary(1100, .15), to: 70, q: .6, dur: .85, gain: .8, attack: .008 });
    tone(vary(120, .08), { to: 32, dur: .7, gain: .75 });
    noise({ type: 'lowpass', from: 500, to: 60, at: .12, dur: .9, gain: .16, attack: .05 });
  },
  win() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => { tone(f, { type: 'triangle', at: i * .1, dur: i === 3 ? .7 : .28, gain: .17 }); tone(f * 2, { at: i * .1, dur: .2, gain: .03 }); }); },
  lose() { [392, 311.13, 233.08].forEach((f, i) => tone(f, { to: f * .97, type: 'triangle', at: i * .19, dur: i === 2 ? .75 : .3, gain: .16, attack: .015 })); },
  card() { noise({ from: vary(1500, .12), to: vary(4200, .12), q: .8, dur: .085, gain: .17, attack: .02 }); tone(vary(230, .08), { to: 160, at: .06, dur: .045, gain: .16 }); },
  clue() { tone(vary(880, .006), { dur: .32, gain: .11 }); tone(1318.5, { at: .085, dur: .42, gain: .1 }); },
  error() { tone(vary(208), { to: 185, type: 'triangle', dur: .09, gain: .2 }); tone(vary(175), { to: 150, type: 'triangle', at: .11, dur: .14, gain: .2 }); },
  turn() { tone(587.33, { dur: .16, gain: .11, attack: .01 }); tone(783.99, { at: .11, dur: .34, gain: .12, attack: .01 }); },
  ghost() { tone(vary(300), { to: 560, dur: .42, gain: .13, attack: .08, wobble: 14 }); tone(vary(540), { to: 250, at: .34, dur: .6, gain: .12, attack: .09, wobble: 12 }); },
  ping() { const f = vary(1046.5, .008); tone(f, { dur: .45, gain: .3, attack: .004 }); tone(f * 1.5, { dur: .16, gain: .08 }); tone(f, { at: .17, dur: .4, gain: .09 }); },
};

export const sound = {
  get muted() { return muted; },
  setMuted(value) {
    muted = !!value;
    try { localStorage.setItem(STORE, muted ? '1' : '0'); } catch { /* the choice just lasts for this page */ }
  },
  /** Plays an effect by name. Unknown names, blocked audio and missing WebAudio are all silently ignored. */
  play(name) {
    if (muted || !Object.hasOwn(EFFECTS, name)) return;
    const now = performance.now(), gap = now - (last[name] ?? -Infinity);
    if (gap < (THROTTLE[name] ?? 30)) return;
    last[name] = now;
    try {
      if (!wakeAudio()) return;
      const go = () => { try { EFFECTS[name](gap < 260); } catch { /* never let a sound break a game */ } };
      if (ctx.state === 'running') go();
      else ctx.resume()?.then(() => { if (!muted && performance.now() - now < 250) go(); }, () => {});
    } catch { /* audio unavailable */ }
  },
};
