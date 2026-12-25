// The stickers of this browser. A picture file becomes a sticker here: small enough to travel and with nothing in it but the image.
// They are kept in IndexedDB. What that refuses, because it is blocked or full, lasts until the page is closed.
import { LIMITS, dataUrl, fits, movingWebp, readPicture } from '../picture.js';
import { randomId } from '../rng.js';

export const MOST = 60;
const FILE_BYTES = 20_000_000, FILE_PIXELS = 60_000_000; // what we try to open at all
const SIDE = 512, STILL_BYTES = 120_000;                 // a still picture has no reason to be larger than the ones WhatsApp makes
const THUMB = 144;
const MOVES_MS = 5000;                                   // of a moving one that has to be made smaller. It is not shown any longer than that
const FRAME_MS = 1000 / 15;

// ---------------------------------------------------------------- where they are kept

const held = new Map(); // id -> sticker, for the ones that could not be stored
let base = null;
const openBase = () => {
  base ??= new Promise((ok, fail) => {
    const request = indexedDB.open('mp', 1);
    request.onupgradeneeded = () => { for (const name of ['stickers', 'pictures']) request.result.createObjectStore(name, { keyPath: 'id' }); };
    request.onsuccess = () => { request.result.onclose = () => { base = null; }; ok(request.result); };
    request.onerror = request.onblocked = () => fail(request.error);
  });
  base.catch(() => { base = null; });
  return base;
};
/** The list with its small pictures is apart from the pictures themselves, which are only read when one is used. */
async function store(mode, work) {
  const db = await openBase();
  return new Promise((ok, fail) => {
    const t = db.transaction(['stickers', 'pictures'], mode), answer = work(t.objectStore('stickers'), t.objectStore('pictures'));
    t.oncomplete = () => ok(answer?.result);
    t.onerror = t.onabort = () => fail(t.error);
  });
}

/** Newest first: { id, thumb, moving, at } */
export async function listStickers() {
  const stored = await store('readonly', (list) => list.getAll()).catch(() => []);
  return [...stored, ...held.values()].sort((a, b) => b.at - a.at);
}
/** @returns {Promise<{ id: string, type: string, bytes: Uint8Array, moving: boolean } | undefined>} */
export const openSticker = async (id) => held.get(id)?.picture ?? store('readonly', (_, pictures) => pictures.get(id)).catch(() => undefined);
export async function removeSticker(id) {
  held.delete(id);
  await store('readwrite', (list, pictures) => { list.delete(id); pictures.delete(id); }).catch(() => {});
}

// ---------------------------------------------------------------- from a file to a sticker

function draw(source, w, h, side) {
  const k = Math.min(1, side / Math.max(w, h)), canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * k));
  canvas.height = Math.max(1, Math.round(h * k));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}
const encode = async (canvas, type, quality) => new Uint8Array(await (await new Promise((ok) => { canvas.toBlob(ok, type, quality); })).arrayBuffer());
const seeThrough = (canvas) => { const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height); for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true; return false; };

/** The browser goes by the bytes and turns the picture the right way up. The type says PNG so that no SVG is ever opened. */
async function openImage(bytes) {
  const img = new Image();
  img.src = dataUrl({ type: 'image/png', bytes });
  await img.decode();
  return img;
}

async function still(source, w, h) {
  let made = null;
  for (const [side, quality] of [[SIDE, .9], [SIDE, .75], [384, .75], [256, .75]]) {
    const canvas = draw(source, w, h, side);
    made = readPicture(await encode(canvas, 'image/webp', quality));
    if (made.type !== 'image/webp' && !seeThrough(canvas)) made = readPicture(await encode(canvas, 'image/jpeg', quality)); // Safari does not write WebP
    if (made.bytes.length <= STILL_BYTES) break;
  }
  return made;
}

/** Fewer, smaller and rougher frames until it fits. Null where the browser cannot do it. */
async function shrinkMoving({ type, bytes }) {
  const kind = type === 'image/png' ? 'image/apng' : type;
  if (!globalThis.ImageDecoder || !await ImageDecoder.isTypeSupported(kind)) return null;
  const decoder = new ImageDecoder({ data: bytes, type: kind });
  await Promise.all([decoder.tracks.ready, decoder.completed]);
  const frames = [], { frameCount } = decoder.tracks.selectedTrack;
  for (let i = 0, time = 0, next = 0; i < frameCount && time < MOVES_MS; i++) {
    const { image } = await decoder.decode({ frameIndex: i }), ms = Math.max(10, (image.duration ?? 100_000) / 1000);
    if (time >= next) { frames.push({ canvas: draw(image, image.displayWidth, image.displayHeight, 320), ms: 0 }); next = time + FRAME_MS - 5; }
    frames.at(-1).ms += ms;
    time += ms;
    image.close();
  }
  decoder.close();
  for (const [side, every, quality] of [[320, 1, .75], [256, 1, .6], [224, 2, .6], [160, 2, .5], [128, 3, .4]]) {
    const out = [];
    let size = 0, canvas = null;
    for (let i = 0; i < frames.length && size < LIMITS.bytes; i += every) {
      canvas = draw(frames[i].canvas, frames[i].canvas.width, frames[i].canvas.height, side);
      const part = await encode(canvas, 'image/webp', quality);
      if (readPicture(part)?.type !== 'image/webp') return null;
      out.push({ bytes: part, ms: frames.slice(i, i + every).reduce((n, f) => n + f.ms, 0) });
      size += part.length;
    }
    const made = readPicture(movingWebp(out, canvas.width, canvas.height));
    if (made && fits(made)) return made;
  }
  return null;
}

/** @param {Blob | HTMLImageElement} source @returns {Promise<{ id, thumb, moving, at, stored }>} rejects with a sentence for the person who added it */
export async function addSticker(source) {
  let made = null;
  if (source instanceof HTMLImageElement) made = await source.decode().then(() => still(source, source.naturalWidth, source.naturalHeight)).catch(() => null);
  else {
    if (source.size > FILE_BYTES) throw new Error('That file is too large.');
    const bytes = new Uint8Array(await source.arrayBuffer()), found = readPicture(bytes); // null: not one of the four kinds. The browser may know it
    if (found && found.width * found.height > FILE_PIXELS) throw new Error('That picture is too large.');
    if (found?.frames > 1) {
      made = fits(found) ? found : await shrinkMoving(found).catch(() => null);
      if (!made) throw new Error(`A moving sticker can have ${Math.round(LIMITS.bytes / 1024)} KB. This one has ${Math.ceil(source.size / 1024)}.`);
    } else if (found && found.type !== 'image/jpeg' && found.bytes.length <= STILL_BYTES && Math.max(found.width, found.height) <= SIDE) made = found;
    else made = await openImage(bytes).then((img) => still(img, img.naturalWidth, img.naturalHeight)).catch(() => null);
  }
  const image = made && await openImage(made.bytes).catch(() => null);
  if (!image) throw new Error('That is not a picture.');

  const digest = await crypto.subtle?.digest('SHA-256', made.bytes);
  const id = digest ? Array.from(new Uint8Array(digest, 0, 16), (b) => b.toString(16).padStart(2, '0')).join('') : randomId(16);
  const all = await listStickers(), moving = made.frames > 1;
  if (all.length >= MOST && !all.some((s) => s.id === id)) throw new Error(`There is room for ${MOST} stickers. Remove one first.`);
  const sticker = { id, moving, at: Date.now(), thumb: draw(image, image.naturalWidth, image.naturalHeight, THUMB).toDataURL('image/webp', .85) };
  const picture = { id, moving, type: made.type, bytes: made.bytes };
  const stored = await store('readwrite', (list, pictures) => { list.put(sticker); pictures.put(picture); }).then(() => true, () => false);
  if (!stored) held.set(id, { ...sticker, picture });
  return { ...sticker, stored };
}
