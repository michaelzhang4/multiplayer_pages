// "Save": the whole wall as one picture, painted in this browser. Nothing is uploaded.
import { el } from '../../core/dom.js';
import { PAPER, gallerySVG, lights } from './art.js';
import { sheet } from './ink.js';
import { createStudio, tiltOf } from './wall.js';

const CELL = { w: 560, h: 420, gapX: 96, gapY: 96, text: 126 }, EDGE = 120, TOP = 150, FOOT = 120;
const CREDITS = 30; // with three or four a line more: who drew it, and who found it
const WOOD = [['#b98a3a', '#e2bd6d'], ['#5a3a2a', '#83563d'], ['#d9cdb6', '#f6ecd8'], ['#2f4a52', '#4d727c']];
const FONT = "'Bricolage Grotesque Variable', 'Segoe UI', system-ui, sans-serif";
const pause = () => new Promise((r) => setTimeout(r));

/** @param {{ entries: object[], get: (d: number) => object | null, names: string[], colours: string[] }} o   names and colours in the order of the seats */
export async function savePoster({ entries, get, names, colours }) {
  const n = entries.length, cols = n <= 4 ? 2 : n <= 6 ? 3 : 4, rows = Math.ceil(n / cols), below = CELL.text + (names.length > 2 ? CREDITS : 0);
  const w = EDGE * 2 + cols * CELL.w + (cols - 1) * CELL.gapX, h = TOP + rows * (CELL.h + below) + (rows - 1) * CELL.gapY + FOOT;
  let lost = false; // the browser has taken a canvas away (canvas.js): better no picture than an empty one
  const canvas = el('canvas', { width: w, height: h, oncontextlost: () => { lost = true; } }), c = canvas.getContext('2d');
  await document.fonts?.load?.(`700 40px ${FONT}`).catch(() => {});
  const room = [Math.round(w / 2), Math.round(h / 2)];
  c.fillStyle = '#1b2134';
  c.fillRect(0, 0, w, h);
  await paint(c, w, h, colours, gallerySVG(...room, 0, names.length));

  const places = entries.map((_, i) => {
    const row = Math.floor(i / cols), inRow = row === rows - 1 ? n - row * cols : cols;
    return [(w - inRow * CELL.w - (inRow - 1) * CELL.gapX) / 2 + (i % cols) * (CELL.w + CELL.gapX), TOP + row * (CELL.h + below + CELL.gapY)];
  });
  entries.forEach((e, i) => { if (e.lit) glow(c, ...places[i]); }); // the light falls on the wall, not on the picture above
  await paint(c, w, h, colours, `<svg viewBox="0 0 ${room.join(' ')}" width="${room[0]}" height="${room[1]}">${lights(room[0], 2, 17, 58, room[0] / 2, 0, names.length)}</svg>`);
  const studio = createStudio(() => { lost = true; });
  for (const [i, e] of entries.entries()) {
    studio.start({ ops: sheet(get(e.d) ?? { ops: [] }) });
    while (!studio.step(Infinity, 12)) await pause();
    studio.show();
    lost ||= !!studio.ctx.isContextLost?.();
    frame(c, studio.ctx.canvas, ...places[i], i, e, names, colours);
    await pause();
  }
  c.font = `650 40px ${FONT}`;
  line(c, [...list(names, colours), [`  ·  ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}`, GREY]], w / 2, h - 58);

  const blob = await new Promise((ok, fail) => canvas.toBlob((b) => (b && !lost ? ok(b) : fail(new Error('no picture'))), 'image/png'));
  const link = el('a', { href: URL.createObjectURL(blob), download: 'draw-and-guess.png' });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

const GREY = '#a9aec0';
/** "Ana, Ben & Cem", everybody in their colour. */
const list = (names, colours) => names.flatMap((t, i) => [...(i ? [[i < names.length - 1 ? ', ' : ' & ', GREY]] : []), [t, colours[i]]]);
/** One line of words in several colours, around x. */
function line(c, parts, x, y, most = Infinity) {
  const long = parts.reduce((sum, [t]) => sum + c.measureText(t).width, 0), k = Math.min(1, most / long);
  c.save();
  c.translate(x - long * k / 2, y);
  c.scale(k, 1);
  c.textAlign = 'left';
  let left = 0;
  for (const [t, colour] of parts) { c.fillStyle = colour; c.fillText(t, left, 0); left += c.measureText(t).width; }
  c.restore();
}

/** Art of the room, over the whole picture. */
async function paint(c, w, h, colours, svg) {
  const art = svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace(/var\(--p(\d)\)/g, (all, seat) => colours[seat] ?? all);
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(art)}`;
  try { await image.decode(); c.drawImage(image, 0, 0, w, h); } catch { /* a plainer wall then */ }
}

function glow(c, x, y) {
  const mx = x + CELL.w / 2, my = y + CELL.h * 0.42, r = CELL.w * 0.86, light = c.createRadialGradient(mx, y + 40, 20, mx, my, r);
  light.addColorStop(0, 'rgba(255,205,115,.62)'); light.addColorStop(0.55, 'rgba(255,190,90,.2)'); light.addColorStop(1, 'rgba(255,190,90,0)');
  c.fillStyle = light;
  c.fillRect(mx - r, my - r, 2 * r, 2 * r);
}

function frame(c, picture, x, y, i, e, names, colours) {
  const { w, h } = CELL, b = 24;
  c.save();
  c.translate(x + w / 2, y);
  c.rotate((e.lit ? tiltOf(i, true) * 0.6 : tiltOf(i, false)) * Math.PI / 180);
  c.translate(-w / 2, 0);
  const wood = c.createLinearGradient(0, 0, 0, h);
  wood.addColorStop(0, WOOD[i % 4][1]); wood.addColorStop(1, WOOD[i % 4][0]);
  c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 34; c.shadowOffsetY = 16;
  c.fillStyle = wood;
  c.beginPath(); c.roundRect(0, 0, w, h, 8); c.fill();
  c.shadowColor = 'transparent';
  c.fillStyle = PAPER;
  c.fillRect(b, b, w - 2 * b, h - 2 * b);
  c.imageSmoothingQuality = 'high';
  c.drawImage(picture, b, b, w - 2 * b, h - 2 * b);
  if (!e.lit) { c.fillStyle = 'rgba(20,24,40,.5)'; c.fillRect(0, 0, w, h); }
  c.fillStyle = e.lit ? '#ffe2a0' : '#59607a'; // the picture light
  c.beginPath(); c.roundRect(w / 2 - 95, -26, 190, 17, 8); c.fill();
  c.fillStyle = e.lit ? '#c9983f' : '#3f465e';
  c.fillRect(w / 2 - 5, -14, 10, 20);
  c.restore();

  c.textAlign = 'center';
  let size = 36;
  do { c.font = `650 ${size}px ${FONT}`; size -= 2; } while (size > 20 && c.measureText(e.text).width > w + 50);
  c.fillStyle = e.lit ? '#f5f0e6' : '#a9aec0';
  c.fillText(e.text, x + w / 2, y + h + 56);
  const many = names.length > 2, low = many ? CREDITS : 0;
  if (many) {
    const who = e.lit ? e.finders : [];
    c.font = `600 23px ${FONT}`;
    line(c, [['drawn by ', GREY], [names[e.artist], colours[e.artist]], ...(who.length ? [[', found by ', GREY], ...list(who.map((s) => names[s]), who.map((s) => colours[s]))] : [])], x + w / 2, y + h + 92, w + 60);
  } else {
    c.fillStyle = colours[e.artist];
    c.fillRect(x + w / 2 - 26, y + h + 70, 52, 5);
  }
  if (!e.best.length) return;
  c.font = `500 24px ${FONT}`;
  const words = [...e.best];
  while (words.length > 1 && c.measureText(words.join('')).width + words.length * 44 > w + 70) words.pop();
  let left = x + w / 2 - (words.reduce((s, t) => s + c.measureText(t).width + 32, 0) + (words.length - 1) * 12) / 2;
  words.forEach((t, k) => {
    const tw = Math.min(w, c.measureText(t).width);
    c.fillStyle = colours[many ? e.who[k] : 1 - e.artist];
    c.beginPath(); c.roundRect(left, y + h + 90 + low, tw + 32, 38, 19); c.fill();
    c.fillStyle = '#171a26';
    c.textAlign = 'left';
    c.fillText(t, left + 16, y + h + 117 + low, w);
    left += tw + 44;
  });
}
