// Reads a picture as far as it takes to trust it: what it is, judged by its bytes and not by its name, how large it is and how many frames it has.
// What comes out holds the image and nothing else: place, date, camera, comments and whatever hides behind the end stay behind.
// It runs on what a person adds and again on what a partner's page sends. No DOM in here.

/** What may travel: WhatsApp makes moving stickers of up to 500 KB, 512 pixels wide. */
export const LIMITS = { bytes: 512_000, side: 1024, frames: 600 };

const text = (b, at, n) => String.fromCharCode(...b.subarray(at, at + n));
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
const u24 = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255];
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// ---------------------------------------------------------------- the four kinds. Each returns the parts worth keeping

const PNG_PARTS = new Set(['IHDR', 'PLTE', 'tRNS', 'sRGB', 'gAMA', 'IDAT', 'IEND', 'acTL', 'fcTL', 'fdAT']);
function png(b, v) {
  const keep = [b.subarray(0, 8)];
  let at = 8, frames = 0, image = false;
  for (;;) {
    const name = text(b, at + 4, 4), end = at + 12 + v.getUint32(at);
    if (end > b.length || (at === 8 && name !== 'IHDR')) return null;
    if (name === 'IDAT') image = true;
    if (name === 'fcTL') frames++;
    if (PNG_PARTS.has(name)) keep.push(b.subarray(at, end));
    at = end;
    if (name === 'IEND') return image && { type: 'image/png', width: v.getUint32(16), height: v.getUint32(20), frames: frames || 1, keep };
  }
}

function gif(b, v) {
  const table = (flags) => (flags & 0x80 ? 6 << (flags & 7) : 0); // bytes in a colour table
  const skip = (at) => { while (b[at]) at += b[at] + 1; if (at >= b.length) throw new RangeError('cut off'); return at + 1; };
  let at = 13 + table(b[10]), width = v.getUint16(6, true), height = v.getUint16(8, true), frames = 0;
  const keep = [b.subarray(0, at)];
  while (at < b.length && b[at] !== 0x3b) {
    const from = at, kind = b[at + 1];
    if (b[from] === 0x2c) {
      width = Math.max(width, v.getUint16(from + 1, true) + v.getUint16(from + 5, true)); // a frame may be larger than the picture says it is
      height = Math.max(height, v.getUint16(from + 3, true) + v.getUint16(from + 7, true));
      frames++;
      at = skip(from + 11 + table(b[from + 9]));
      keep.push(b.subarray(from, at));
    } else if (b[from] === 0x21) {
      at = skip(from + 2);
      const timing = kind === 0xf9 && at - from === 8, loop = kind === 0xff && at - from === 19 && /^(NETSCAPE2\.0|ANIMEXTS1\.0)$/.test(text(b, from + 3, 11));
      if (timing || loop) keep.push(b.subarray(from, at));
    } else return null;
  }
  keep.push([0x3b]);
  return frames > 0 && { type: 'image/gif', width, height, frames, keep };
}

/** A WebP is made of named chunks, and so is each frame of a moving one. */
function* chunks(b, v, at, end) {
  while (at + 8 <= end) {
    const size = v.getUint32(at + 4, true);
    if (at + 8 + size > end) throw new RangeError('cut off');
    yield { name: text(b, at, 4), at: at + 8, data: b.subarray(at + 8, at + 8 + size) };
    at += 8 + size + (size & 1);
  }
}
const chunk = (name, data) => concat([ascii(name), u24(data.length), [data.length >>> 24], data, data.length & 1 ? [0] : []]);
const riff = (parts) => { const size = parts.reduce((n, p) => n + p.length, 4); return [ascii('RIFF'), u24(size), [size >>> 24], ascii('WEBP'), ...parts]; };
const PIXELS = new Set(['VP8 ', 'VP8L', 'ALPH']);
const pixels = (b, v, at, end) => [...chunks(b, v, at, end)].filter((c) => PIXELS.has(c.name)).map((c) => chunk(c.name, c.data));

function webp(b, v) {
  const parts = [];
  let width = 0, height = 0, frames = 0, image = false;
  for (const { name, at, data } of chunks(b, v, 12, Math.min(b.length, v.getUint32(4, true) + 8))) {
    if (name === 'VP8X') {
      width = 1 + (v.getUint32(at + 4, true) & 0xffffff);
      height = 1 + (v.getUint32(at + 6, true) >>> 8);
      parts.push(chunk(name, [data[0] & 0x12, 0, 0, 0, ...data.subarray(4, 10)])); // see-through and moving, no longer "with place and date"
    } else if (name === 'ANIM') parts.push(chunk(name, data.subarray(0, 6)));
    else if (name === 'ANMF') { frames++; parts.push(chunk(name, concat([data.subarray(0, 16), ...pixels(b, v, at + 16, at + data.length)]))); }
    else if (PIXELS.has(name)) {
      if (name !== 'ALPH') image = true;
      if (!width && name === 'VP8 ') { width = v.getUint16(at + 6, true) & 0x3fff; height = v.getUint16(at + 8, true) & 0x3fff; }
      if (!width && name === 'VP8L') { const size = v.getUint32(at + 1, true); width = 1 + (size & 0x3fff); height = 1 + ((size >>> 14) & 0x3fff); }
      parts.push(chunk(name, data));
    }
  }
  return (image || frames > 0) && { type: 'image/webp', width, height, frames: frames || 1, keep: riff(parts) };
}

const MOST_SCANS = 64; // a small file can pile up thousands of them and take minutes to open
function jpeg(b, v) {
  const keep = [b.subarray(0, 2)];
  let at = 2, width = 0, height = 0, scans = 0;
  for (;;) {
    while (b[at] === 0xff && b[at + 1] === 0xff) at++;
    if (b[at] !== 0xff) return null;
    const mark = b[at + 1];
    if (mark === 0xd9) { keep.push([0xff, 0xd9]); return scans > 0 && { type: 'image/jpeg', width, height, frames: 1, keep }; }
    let end = at + 2 + v.getUint16(at + 2);
    const frame = mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark);
    if (frame) { height = v.getUint16(at + 5); width = v.getUint16(at + 7); }
    if (mark === 0xda) { // the image itself, up to the next mark
      if (++scans > MOST_SCANS) return null;
      while (end < b.length && !(b[end] === 0xff && b[end + 1] !== 0 && !(b[end + 1] >= 0xd0 && b[end + 1] <= 0xd7))) end++;
    }
    if (end > b.length) return null;
    const adobe = mark === 0xee && end - at === 16 && text(b, at + 4, 5) === 'Adobe'; // how the colours are stored
    if (frame || adobe || [0xc4, 0xda, 0xdb, 0xdd].includes(mark)) keep.push(b.subarray(at, end));
    at = end;
  }
}

/** @param {Uint8Array} bytes @returns {{ type: string, width: number, height: number, frames: number, bytes: Uint8Array } | null} */
export function readPicture(bytes) {
  try {
    const head = text(bytes, 0, 12);
    const read = head.startsWith('\x89PNG\r\n\x1a\n') ? png : /^GIF8[79]a/.test(head) ? gif : /^RIFF[^]{4}WEBP$/.test(head) ? webp : head.startsWith('\xff\xd8\xff') ? jpeg : null;
    const found = read?.(bytes, view(bytes));
    if (!found || !found.width || !found.height) return null;
    const { keep, ...rest } = found;
    return { ...rest, bytes: concat(keep) };
  } catch { return null; } // it ends in the middle of something
}
export const fits = (p) => p.bytes.length <= LIMITS.bytes && Math.max(p.width, p.height) <= LIMITS.side && p.frames <= LIMITS.frames;

/** Still WebP files of one size become a moving one that repeats. A browser itself writes only still ones. @param {{ bytes: Uint8Array, ms: number }[]} frames */
export function movingWebp(frames, width, height) {
  const size = [...u24(width - 1), ...u24(height - 1)];
  return concat(riff([chunk('VP8X', [0x12, 0, 0, 0, ...size]), chunk('ANIM', [0, 0, 0, 0, 0, 0]),
    ...frames.map(({ bytes, ms }) => chunk('ANMF', concat([[0, 0, 0, 0, 0, 0, ...size, ...u24(Math.round(ms)), 2], ...pixels(bytes, view(bytes), 12, bytes.length)])))]));
}

// ---------------------------------------------------------------- as text

export function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}
export const fromBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const dataUrl = ({ type, bytes }) => `data:${type};base64,${toBase64(bytes)}`;
