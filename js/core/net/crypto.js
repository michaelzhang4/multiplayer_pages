// Everything secret is derived from the room code, which never leaves the browser.
import { APP_ID } from './config.js';

const utf8 = new TextEncoder();
const text = new TextDecoder();
const IV_BYTES = 12;
// Topic names are visible to relay operators. A slow derivation keeps them from guessing room codes offline.
const ITERATIONS = 100_000;

export const hasCrypto = () => Boolean(globalThis.crypto?.subtle);

const toHex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

/** One slow derivation, then a separate label per purpose so no value reveals another. */
export async function deriveSecrets(room) {
  const { subtle } = crypto;
  const code = await subtle.importKey('raw', utf8.encode(room), 'PBKDF2', false, ['deriveBits']);
  const master = await subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: utf8.encode(`${APP_ID}/master`), iterations: ITERATIONS }, code, 256);
  const root = await subtle.importKey('raw', master, 'HKDF', false, ['deriveBits', 'deriveKey']);
  const hkdf = (label) => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: utf8.encode(label) });
  const hex = async (label, bits) => toHex(await subtle.deriveBits(hkdf(label), root, bits));
  const [key, everybody, p2pRoom, p2pPassword, toHost, toGuest] = await Promise.all([
    subtle.deriveKey(hkdf('relay-key'), root, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
    hex('topic-everybody', 160), hex('p2p-room-of-four', 160), hex('p2p-password', 256),
    hex('topic-to-host', 160), hex('topic-to-guest', 160), // see old.js
  ]);
  return { key, everybody, p2pRoom, p2pPassword, toHost, toGuest };
}

/** A topic that looks like the others and that nobody can guess. */
export const randomTopic = () => toHex(crypto.getRandomValues(new Uint8Array(20)));

// The state of a game is mostly the same few words over and over. Packed it is four times smaller, and on mobile data that is time. Not every browser can do it.
const PACKED = 1, MOST_BYTES = 4_000_000;
export const canPack = (() => { try { return Boolean(new CompressionStream('deflate-raw') && new DecompressionStream('deflate-raw')); } catch { return false; } })();

async function through(stream, bytes, most = Infinity) {
  const writer = stream.writable.getWriter(), reader = stream.readable.getReader(), parts = [];
  writer.write(bytes).catch(() => {}); // what is wrong shows when reading
  writer.close().catch(() => {});
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > most) { reader.cancel().catch(() => {}); throw new Error('That is too long'); }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

/** string -> iv + ciphertext. `packed`: for somebody who can unpack it. Then it starts with the byte 1, and otherwise with "{". */
export async function seal(key, str, packed = false) {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  let plain = utf8.encode(str);
  if (packed) { const small = await through(new CompressionStream('deflate-raw'), plain); plain = new Uint8Array(1 + small.length); plain[0] = PACKED; plain.set(small, 1); }
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  const out = new Uint8Array(IV_BYTES + body.length);
  out.set(iv);
  out.set(body, IV_BYTES);
  return out;
}

/** iv + ciphertext -> string. Rejects if it was not sealed with our key. */
export async function unseal(key, bytes) {
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, IV_BYTES) }, key, bytes.subarray(IV_BYTES)));
  return text.decode(plain[0] === PACKED ? await through(new DecompressionStream('deflate-raw'), plain.subarray(1), MOST_BYTES) : plain);
}

/** The random iv doubles as a packet id: the same packet arrives once per broker. */
export const packetId = (bytes) => String.fromCharCode(...bytes.subarray(0, IV_BYTES));
