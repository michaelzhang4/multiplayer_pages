// Writes a moving GIF of any size. It is not compressed, so its size is easy to choose: about 1.13 bytes for each pixel of each frame.

/** @param {{ width: number, height: number, frames?: number, ms?: number }} o @returns {Uint8Array} */
export function gif({ width, height, frames = 4, ms = 80 }) {
  const u16 = (n) => [n & 255, n >> 8], out = [Buffer.from('GIF89a'), Buffer.from([...u16(width), ...u16(height), 0xf7, 0, 0])];
  out.push(Buffer.from(Array.from({ length: 256 }, (_, i) => [i, 255 - i, (i * 5) & 255]).flat()), Buffer.from([0x21, 0xff, 0x0b, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0]));
  for (let f = 0; f < frames; f++) {
    const bits = [];
    let word = 0, have = 0;
    const put = (code) => { word |= code << have; have += 9; while (have >= 8) { bits.push(word & 255); word >>>= 8; have -= 8; } };
    for (let i = 0; i < width * height; i++) { // "start again" often enough that the codes never grow longer than nine bits
      if (i % 250 === 0) put(256);
      const x = i % width, y = (i / width) | 0;
      put((x * 3 + y * 2 + f * 31 + ((x ^ y) & 7) * 9) & 255);
    }
    put(257);
    if (have) bits.push(word & 255);
    out.push(Buffer.from([0x21, 0xf9, 4, 4, ...u16(Math.round(ms / 10)), 0, 0, 0x2c, 0, 0, 0, 0, ...u16(width), ...u16(height), 0, 8]));
    for (let i = 0; i < bits.length; i += 255) { const part = bits.slice(i, i + 255); out.push(Buffer.from([part.length, ...part])); }
    out.push(Buffer.from([0]));
  }
  out.push(Buffer.from([0x3b]));
  return new Uint8Array(Buffer.concat(out));
}
