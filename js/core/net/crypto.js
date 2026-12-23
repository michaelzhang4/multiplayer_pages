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
  const [key, toHost, toGuest, p2pRoom, p2pPassword] = await Promise.all([
    subtle.deriveKey(hkdf('relay-key'), root, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
    hex('topic-to-host', 160), hex('topic-to-guest', 160), hex('p2p-room', 160), hex('p2p-password', 256),
  ]);
  return { key, toHost, toGuest, p2pRoom, p2pPassword };
}

/** string -> iv + ciphertext */
export async function seal(key, str) {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, utf8.encode(str)));
  const out = new Uint8Array(IV_BYTES + body.length);
  out.set(iv);
  out.set(body, IV_BYTES);
  return out;
}

/** iv + ciphertext -> string. Rejects if it was not sealed with our key. */
export async function unseal(key, bytes) {
  return text.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, IV_BYTES) }, key, bytes.subarray(IV_BYTES)));
}

/** The random iv doubles as a packet id: the same packet arrives once per broker. */
export const packetId = (bytes) => String.fromCharCode(...bytes.subarray(0, IV_BYTES));
