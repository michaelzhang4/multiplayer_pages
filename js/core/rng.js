// Deterministic RNG. Same seed => same sequence on every machine.
// Game logic must use this instead of Math.random().

function hash32(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

/** @param {string|number} seed */
export function createRng(seed) {
  const s = hash32(String(seed));
  let a = s(), b = s(), c = s(), d = s();
  const next = () => {
    a |= 0; b |= 0; c |= 0; d |= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();
  const int = (n) => Math.floor(next() * n); // 0..n-1
  return {
    next,
    int,
    pick: (arr) => arr[int(arr.length)],
    shuffle(arr) { // returns a new array
      const out = arr.slice();
      for (let i = out.length - 1; i > 0; i--) { const j = int(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
      return out;
    },
  };
}

/** Non-deterministic seed/ID for use OUTSIDE game logic. */
export function randomId(len = 12, alphabet = '23456789abcdefghjkmnpqrstuvwxyz') {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (x) => alphabet[x % alphabet.length]).join('');
}
