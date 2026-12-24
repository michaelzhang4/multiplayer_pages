// Recorded sounds (sounds/SOURCES.md) for the effects you hear most. They are decoded as soon as the page loads, so the very first click has the
// same sound as every later one. If a file is missing, the effect of the same name in sound.js stands in.
const FILES = { click: 'tap', flag: 'tap', unflag: 'tap', pop: 'tap', card: 'card', error: 'no', toggle: 'switch', steps: 'steps', dice: 'dice' };
const buffers = new Map();

async function load(file) {
  const Ctx = globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext;
  const res = await fetch(new URL(`../../sounds/${file}.wav`, import.meta.url));
  if (!res.ok) return;
  const data = await res.arrayBuffer();
  buffers.set(file, await new Promise((done, fail) => { new Ctx(1, 1, 44100).decodeAudioData(data, done, fail)?.catch?.(fail); }));
}

/** Resolves when every recording is there or has failed. */
export const ready = globalThis.document ? Promise.all([...new Set(Object.values(FILES))].map((file) => load(file).catch(() => {}))) : Promise.resolve();
export const clipFor = (name) => (Object.hasOwn(FILES, name) ? buffers.get(FILES[name]) : undefined);
