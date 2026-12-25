// The picture for friends: photo, names, level and awards on one sheet, 1200 x 1600, as large as a phone shows it. Nothing on it tells where you play:
// no room, no link. Names come from the players, so they are only ever painted as text.
import { picture } from '../art/picture.js';

const W = 1200, H = 1600, INK = '#241536';
const font = (weight, size) => `${weight} ${size}px "Bricolage Grotesque Variable", "Segoe UI", system-ui, sans-serif`;
const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/** A ribbon with a place for a picture in the middle. `color`: of the player who gets it. */
const lobes = Array.from({ length: 14 }, (_, i) => { const at = (k, r) => `${(50 + Math.cos(k) * r).toFixed(1)} ${(46 + Math.sin(k) * r).toFixed(1)}`, a = (i / 14) * 2 * Math.PI, b = ((i + 1) / 14) * 2 * Math.PI; return `${i ? '' : `M${at(a, 37)}`}Q${at((a + b) / 2, 51)} ${at(b, 37)}`; }).join('');
export const ribbon = (color) => `<svg viewBox="0 0 100 114" aria-hidden="true"><path d="M30 66L17 107L35 99L46 111L56 74ZM70 66L83 107L65 99L54 111L44 74Z" fill="${color}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/><path d="${lobes}Z" fill="#ffc93a" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/><circle cx="50" cy="46" r="33" fill="#fff6d8" stroke="#d99a1c" stroke-width="3"/></svg>`;

function short(g, text, wide) {
  let t = [...String(text)];
  if (g.measureText(t.join('')).width <= wide) return t.join('');
  while (t.length > 1 && g.measureText(`${t.join('')}…`).width > wide) t = t.slice(0, -1);
  return `${t.join('').trimEnd()}…`;
}
function lines(g, text, wide, most) {
  const out = [''];
  for (const word of String(text).split(' ')) {
    const more = out.at(-1) ? `${out.at(-1)} ${word}` : word;
    if (g.measureText(more).width <= wide || !out.at(-1)) out[out.length - 1] = more; else out.push(word);
  }
  if (out.length > most) out.splice(most - 1, out.length, short(g, out.slice(most - 1).join(' '), wide));
  return out.map((l) => short(g, l, wide));
}
const rounded = (g, x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); };
const edged = (g, text, x, y, wide, color) => { g.lineJoin = 'round'; g.lineWidth = wide; g.strokeStyle = INK; g.strokeText(text, x, y); g.fillStyle = color; g.fillText(text, x, y); };

/**
 * @param {object} o { won, photo: canvas, caption, title, under, names: [a, b], colors: [a, b], awards: [{ seat, title, words, image: canvas | null, svg?: string }] }
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function poster({ won, photo, caption, title, under, names, colors, awards }) {
  await Promise.race([Promise.all([800, 700, 600].map((w) => document.fonts?.load(font(w, 40)))), new Promise((ok) => setTimeout(ok, 1500))]).catch(() => {});
  const c = sheet(W, H), g = c.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.textBaseline = 'alphabetic';
  const night = g.createLinearGradient(0, 0, 0, H);
  for (const [at, color] of won ? [[0, '#4a2f9e'], [0.55, '#2f1f70'], [1, '#1c1147']] : [[0, '#1d1a52'], [0.55, '#241a4e'], [1, '#3a1d47']]) night.addColorStop(at, color);
  g.fillStyle = night; g.fillRect(0, 0, W, H);
  g.save(); g.translate(W / 2, 640); g.fillStyle = won ? 'rgba(255,226,140,.13)' : 'rgba(255,170,90,.06)';
  for (let i = 0; i < 16; i++) { g.rotate(Math.PI / 8); g.beginPath(); g.moveTo(0, 0); g.lineTo(-150, -1300); g.lineTo(150, -1300); g.fill(); }
  g.restore();

  g.textAlign = 'center';
  g.font = font(800, 88); edged(g, short(g, title, W - 120), W / 2, 112, 18, won ? '#ffe07a' : '#ffd9b0');
  g.font = font(700, 37); g.fillStyle = '#efe9ff'; g.fillText(short(g, under, W - 100), W / 2, 170);

  // The photo in its frame
  const side = 838, edge = 32, foot = 100, w = side + 2 * edge, h = side + edge + foot;
  g.save(); g.translate(W / 2, 200 + h / 2); g.rotate(-0.022);
  g.fillStyle = 'rgba(10,4,34,.45)'; rounded(g, -w / 2 + 8, -h / 2 + 16, w, h, 18); g.fill();
  g.fillStyle = '#fffdf6'; rounded(g, -w / 2, -h / 2, w, h, 14); g.fill();
  g.drawImage(photo, -side / 2, -h / 2 + edge, side, side);
  g.fillStyle = '#3a2a52'; let size = 40; g.font = font(600, size);
  while (g.measureText(caption).width > side && size > 26) g.font = font(600, --size);
  g.fillText(short(g, caption, side), 0, h / 2 - foot / 2 + size * 0.34);
  g.restore();

  // What each of them was good at, below their side of the photo
  const top = 1212, step = 106;
  for (const seat of [0, 1]) {
    const x = seat ? 620 : 44, wide = 536;
    g.textAlign = 'left'; g.font = font(800, 40);
    const name = short(g, names[seat], wide - 60), nw = g.measureText(name).width;
    g.fillStyle = INK; rounded(g, x, top - 34, nw + 44, 56, 28); g.fill(); g.fillStyle = colors[seat]; rounded(g, x + 4, top - 30, nw + 36, 48, 24); g.fill(); g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = 9; g.lineJoin = 'round'; g.strokeText(name, x + 22, top + 8); g.fillText(name, x + 22, top + 8);
    let y = top + 38;
    for (const a of awards.filter((q) => q.seat === seat).slice(0, 3)) {
      g.drawImage(await picture(ribbon(colors[seat]), 96, 110), x, y, 88, 100);
      if (a.image) g.drawImage(a.image, x + 13, y + 9, 62, 62); else if (a.svg) g.drawImage(await picture(a.svg, 60), x + 21, y + 17, 46, 46);
      g.font = font(800, 33); g.fillStyle = '#ffe07a'; g.fillText(short(g, a.title, wide - 106), x + 104, y + 31);
      g.font = font(600, 26); g.fillStyle = '#f4efff'; lines(g, a.words, wide - 106, 2).forEach((l, i) => g.fillText(l, x + 104, y + 62 + i * 29));
      y += step;
    }
  }
  g.textAlign = 'center'; g.font = font(700, 28); g.fillStyle = 'rgba(255,255,255,.6)'; g.fillText('Packmates', W / 2, H - 22);
  return c;
}

const png = (canvas) => new Promise((ok, no) => { canvas.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/png'); });
const NAME = 'packmates.png';

/**
 * What can be done with a finished picture on this machine. The file is made first: a phone opens its share sheet only right after a tap.
 * @returns {Promise<{ kind: 'share' | 'save', send(): Promise<string>, copy: null | (() => Promise<string>) }>}   what they return is a word for the player, '' when there is nothing to say
 */
export async function shipping(canvas) {
  const blob = await png(canvas), file = new File([blob], NAME, { type: 'image/png' }), touch = matchMedia('(pointer: coarse)').matches;
  const save = () => {
    const url = URL.createObjectURL(blob), a = Object.assign(document.createElement('a'), { href: url, download: NAME });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 20000);
    return 'Saved with your downloads.';
  };
  let can = false;
  try { can = touch && !!navigator.canShare?.({ files: [file] }); } catch { /* an old browser */ }
  return {
    kind: can ? 'share' : 'save',
    async send() {
      if (!can) return save();
      try { await navigator.share({ files: [file] }); return ''; } catch (e) { return e?.name === 'AbortError' ? '' : save(); }
    },
    copy: !touch && navigator.clipboard?.write && globalThis.ClipboardItem ? async () => {
      try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); return 'Copied. Paste it into a chat.'; } catch { return save(); }
    } : null,
  };
}
