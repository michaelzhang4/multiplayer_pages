// Creatures as pictures. A drawing of ten thousand characters is painted once, in the size in which it is needed, and from then on only a sheet of pixels
// moves. That costs a phone nothing, while an SVG that moves is painted again and again. Its white shape, its dark one and its outline are sheets, too:
// no filter anywhere, because that is what phones are slow with.
//
//   figure(id, form)             a creature as an element for the page. It fills its box, stands on the ground of it, and moves with transform and opacity
//   paintAhead([{ id, form, wide }, …])   who will be needed soon: they are painted one by one, while nobody waits for them
//   painted(svg, px, pad)        any drawing as a sheet (a canvas) of one's own, and with it what can be done: tinted, edged, smaller, cut, stood …
//   sketch(g, markup, colours)   a small drawing out of simple shapes, straight onto a canvas and without any waiting
import { CREATURES, creature, drawnLater, fit, isDrawn, loadCreature } from './creatures.js';
import { FILL } from './fill.js';

const sheet = (w, h = w) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const dots = () => Math.min(3, Math.max(1, globalThis.devicePixelRatio || 1));

// ---------------------------------------------------------------- any drawing as a sheet

/** So far down in its frame a creature has its feet. */
export const FOOT = 0.93;
/** So much room it needs around its frame, in parts of it: some let a wing or a tail hang out. */
export const padOf = (id, form = 1) => ((FILL[id]?.[form - 1] ?? 95) > 112 ? 0.42 : 0.16);
/** So many pixels for something that is `wide` on the page. Nobody sees more than that, and a phone has to carry them. */
export const sharp = (wide, most = 860, many = 2.5) => Math.round(Math.min(most, wide * Math.min(many, globalThis.devicePixelRatio || 1)));

/** A drawing that is given as text becomes an image. It needs a size of its own: not every browser takes one from the viewBox. `pad`: so much more room on
 *  every side, in parts of its frame, because an image shows nothing that hangs out of it. */
export function picture(svg, w = 240, h = w, pad = 0) {
  return new Promise((ok, fail) => {
    const img = new Image(), more = /^\s*<svg[^>]*\sxmlns=/.test(svg) ? '' : 'xmlns="http://www.w3.org/2000/svg" ';
    img.onload = () => ok(img);
    img.onerror = () => fail(new Error('this drawing cannot be painted'));
    let text = svg.replace(/^\s*<svg /, `<svg ${more}width="${w}" height="${h}" `);
    if (pad) text = text.replace(/viewBox="([-\d.]+)[ ,]+([-\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)"/, (_, x, y, a, b) => `viewBox="${x - a * pad} ${y - b * pad} ${a * (1 + 2 * pad)} ${b * (1 + 2 * pad)}"`);
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  });
}

/** An image (see picture) as a sheet, `px` for its frame and `pad` around it. `flip`: it looks the other way. `under(g)`: paints first, and 1 is its frame. */
export function sheetOf(img, px, pad = 0.16, { flip = false, under = null } = {}) {
  const c = sheet(px * (1 + 2 * pad)), g = c.getContext('2d');
  if (under) { g.save(); g.scale(px, px); g.translate(pad, pad); under(g); g.restore(); }
  if (flip) { g.translate(c.width, 0); g.scale(-1, 1); }
  g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
/** A drawing, `px` wide, as a sheet with `pad` around it. */
export const painted = async (svg, px, pad = 0.16, how) => sheetOf(await picture(svg, px * (1 + 2 * pad), px * (1 + 2 * pad), pad), px, pad, how);
/** Something as large as the page, or a part of it: `w` and `h` as they are seen, `many` pixels for each. */
export async function plate(svg, w, h, many = 1) {
  const c = sheet(w * many, h * many);
  c.getContext('2d').drawImage(await picture(svg, w * many, h * many), 0, 0, c.width, c.height);
  return c;
}
/** The same sheet, smaller: for a small place it is not carried around in its full size. */
export function smaller(from, px) {
  const c = sheet(px), g = c.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, c.width, c.height);
  return c;
}
/** Puts a sheet on the page: its frame is `size` wide and has its feet at (x, foot), and around them it turns and is squeezed. */
export function stood(c, { x, foot, size, pad = 0.16, cls = '' }) {
  const all = size * (1 + 2 * pad), at = (FOOT + pad) / (1 + 2 * pad);
  c.className = `pmm-sheet ${cls}`;
  Object.assign(c.style, { left: `${x - all / 2}px`, top: `${foot - all * at}px`, width: `${all}px`, height: `${all}px`, transformOrigin: `50% ${at * 100}%` });
  return c;
}

const SMALL = 80;
/** What it fills of its frame, read once from a small sheet: reading a large one makes the whole page wait. { box: [left, top, right, bottom], light: the same with every faint light, top(x, y): the highest point above a place }, all in parts of the frame. */
export function measure(img, pad) {
  const c = sheet(SMALL), g = c.getContext('2d', { willReadFrequently: true }), all = 1 + 2 * pad, n = SMALL;
  g.drawImage(img, 0, 0, n, n);
  const { data } = g.getImageData(0, 0, n, n), at = (v) => Math.max(0, Math.min(n - 1, Math.round(((v + pad) / all) * n))), full = (x, y, more = 110) => data[(y * n + x) * 4 + 3] > more;
  const around = (more) => {
    let l = n, t = n, r = 0, b = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (full(x, y, more)) { l = Math.min(l, x); r = Math.max(r, x + 1); t = Math.min(t, y); b = Math.max(b, y + 1); }
    return [l, t, r, b].map((v) => (v / n) * all - pad);
  };
  return { box: around(110), light: around(4), top(x, y) { const i = at(x); let j = at(y); while (j > 0 && full(i, j - 1)) j--; return (j / n) * all - pad; } };
}
/** What is on a sheet, as large as fits into a square of its own. */
export function cut(from, pad, [l, t, r, b], size) {
  const c = sheet(size), one = from.width / (1 + 2 * pad), w = (r - l) * one, h = (b - t) * one, k = size / Math.max(w, h);
  c.getContext('2d').drawImage(from, (l + pad) * one, (t + pad) * one, w, h, (size - w * k) / 2, (size - h * k) / 2, w * k, h * k);
  return c;
}

/** The same shape in one colour. */
export function tinted(from, color) {
  const c = sheet(from.width, from.height), g = c.getContext('2d');
  g.drawImage(from, 0, 0);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  return c;
}
/** With edges around it, as on a sticker: [[how wide in px, colour], …], the outermost first. Each is its shape, pushed once around a circle. */
export function edged(from, edges, on = from) {
  const c = sheet(from.width, from.height), g = c.getContext('2d');
  for (const [wide, color] of edges) {
    const flat = tinted(from, color), n = Math.max(12, Math.min(40, Math.round(wide * 4)));
    for (let i = 0; i < n; i++) g.drawImage(flat, Math.cos((i / n) * 2 * Math.PI) * wide, Math.sin((i / n) * 2 * Math.PI) * wide);
  }
  if (on) g.drawImage(on, 0, 0);
  return c;
}

/** Its face, found in one go: { eyes: { x, y } the middle of them in parts of the frame, shut: the same drawing with its eyes shut }. */
export function face(svg) {
  const box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true'); box.style.cssText = 'position:fixed;left:-9999px;top:0;width:240px;height:240px;visibility:hidden;contain:strict'; box.innerHTML = svg; // a drawing of ours, never anything from the state
  document.body.append(box);
  try {
    const root = box.firstElementChild, all = root.getBoundingClientRect(), found = [...root.querySelectorAll('[data-part="eyes"]')], b = found[0]?.getBoundingClientRect(), sizes = found.map((e) => e.getBBox());
    found.forEach((eyes, i) => {
      const middle = sizes[i].y + sizes[i].height * 0.62, lids = document.createElementNS('http://www.w3.org/2000/svg', 'g'); // a group of its own: many eyes turn around a point that they have in their style
      lids.append(...eyes.childNodes);
      lids.setAttribute('transform', `translate(0 ${middle.toFixed(1)}) scale(1 .11) translate(0 ${(-middle).toFixed(1)})`);
      eyes.append(lids);
    });
    return { eyes: b?.width ? { x: (b.x + b.width / 2 - all.x) / all.width, y: (b.y + b.height / 2 - all.y) / all.height } : { x: 0.6, y: 0.4 }, shut: root.outerHTML };
  } finally { box.remove(); }
}

// ---------------------------------------------------------------- creatures that are kept

const HUE = { fire: [255, 122, 74], water: [87, 180, 255], leaf: [123, 224, 111], spark: [255, 216, 74], stone: [214, 203, 189], sky: [194, 232, 255], dark: [165, 131, 255] };
/** The quiet glow behind a last form, where style.css has it, too. `k`: how many times the frame is larger than the box. */
const halo = (type, k) => {
  const [r, gr, b] = HUE[type], light = (v) => Math.round(v * 0.78 + 255 * 0.22), y = (0.46 - 0.95) / k + 0.95, w = 0.62 / k, h = 0.6 / k;
  return {
    box: [0.5 - w, y - h, 0.5 + w, y + h],
    paint(g) {
      const ray = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      ray.addColorStop(0, `rgba(${light(r)}, ${light(gr)}, ${light(b)}, .8)`); ray.addColorStop(0.52, `rgba(${r}, ${gr}, ${b}, .5)`); ray.addColorStop(1, `rgba(${r}, ${gr}, ${b}, 0)`);
      g.translate(0.5, y); g.scale(w, h);
      g.fillStyle = ray; g.beginPath(); g.arc(0, 0, 1, 0, 2 * Math.PI); g.fill();
    },
  };
};

const opened = (svg) => new DOMParser().parseFromString(/^\s*<svg[^>]*\sxmlns=/.test(svg) ? svg : svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '), 'image/svg+xml').documentElement;
const written = (root) => new XMLSerializer().serializeToString(root);
/**
 * Whatever is not wanted goes into a group without opacity. It must not be hidden: a hidden shape cuts nothing out any more, and is missing wherever the
 * drawing uses it a second time.
 */
const veil = (x) => { const g = x.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'g'); g.setAttribute('opacity', '0'); x.replaceWith(g); g.append(x); };
/** Of a drawing only this part can be seen, and with `what` instead all that lies 'behind' it or 'before' it. */
function only(root, part, what = '') {
  for (let n = part; n !== root; n = n.parentNode) {
    const all = [...n.parentNode.children], at = all.indexOf(n);
    all.forEach((x, i) => { if (i !== at && !/^(defs|clipPath|mask|pattern|symbol|style|marker|filter|\w+Gradient)$/.test(x.localName) && (i < at ? what !== 'behind' : what !== 'before')) veil(x); });
  }
  if (what) veil(part);
}
/**
 * A drawing taken apart, for one whose head turns: what lies behind the head, the head itself, what lies before it, each { text, eyes: whether some are in
 * it }. Null if it has no head with eyes.
 */
export function layersOf(svg) {
  const parts = ['behind', '', 'before'].map((what) => {
    const root = opened(svg), head = root.querySelector('[data-part="eyes"]')?.closest('[data-part="head"]');
    if (!head) return null;
    only(root, head, what);
    return { text: written(root), eyes: [...root.querySelectorAll('[data-part="eyes"]')].some((x) => !x.closest('g[opacity="0"]')) };
  });
  return parts.every(Boolean) ? parts : null;
}
/** One head of a creature by itself, on a square sheet of `px`. `nr`: which one, as they come in its drawing. `back`: it looks the other way. Null if there is none, or no drawing yet. */
export async function headOf(id, form, nr, px, back = false) {
  await loadCreature(id, form);
  if (!isDrawn(id, form)) return null;
  const root = opened(creature(id, form, 'h')), head = root.querySelectorAll('[data-part="head"]')[nr], [x, y, w, h] = boxOf(written(root)), pad = padOf(id, form);
  if (!head) return null;
  only(root, head);
  const [l, t, r, b] = measure(await picture(written(root), SMALL, SMALL, pad), pad).box, side = Math.max(r - l, b - t) + 0.04;
  if (r <= l) return null;
  root.setAttribute('viewBox', `${x + ((l + r - side) / 2) * w} ${y + ((t + b - side) / 2) * h} ${side * w} ${side * h}`);
  return settle(sheetOf(await picture(written(root), px), px, 0, { flip: back }));
}

const kept = new Map();   // name -> { id, form, head, side, layers: [{ all: [{ c: sheet, by: who has it, since }], box, nr }] }. head: true, or 'shut': only the parts with eyes, and those are shut
const coming = new Map(); // name -> { id, form, head, side, ready, job }
const MOST = 16e6;        // so many pixels are kept at most, of four bytes each: an older iPhone has 224 MB for all canvases of a page, and beyond that it gives none
/** Which sheets are needed: `side` pixels for the frame. One that is there already, or on its way, and nearly as large will do. */
function wanted(id, form, wide, head) {
  const need = Math.min(1296, wide * fit(id, form) * dots()), side = Math.min(1296, Math.ceil(need / 48) * 48), close = (it) => it.id === id && it.form === form && it.head === head && it.side >= need * 0.88 && it.side <= need * 1.5;
  for (const all of [kept, coming]) for (const [name, it] of all) if (close(it)) return { name, id, form, head, side: it.side };
  return { name: `${id}.${form}.${side}${head === 'shut' ? '.shut' : head ? '.head' : ''}`, id, form, head, side };
}

/** Whoever has it is not on the page any more. For a moment that means nothing: they may only be on their way to another place. */
const idle = (x) => !x.by || (!x.by.isConnected && performance.now() - x.since > 3000);
/** What nobody has on the page, and nobody has asked for lately, makes room. An empty canvas gives its memory back at once, on every phone. `made`: the newest, that nobody has fetched yet. */
function tidy(made) {
  let sum = 0;
  for (const it of kept.values()) for (const l of it.layers) for (const { c } of l.all) sum += c.width * c.height;
  for (const [name, it] of kept) {
    if (sum <= MOST || it === made) return;
    const away = it.layers.every((l) => l.all.every(idle)); // whoever is on the page keeps its own, only the copies beside it go
    for (const l of it.layers) {
      for (const x of l.all) if (idle(x)) { x.by?.lost(); sum -= x.c.width * x.c.height; x.c.width = x.c.height = 0; }
      if (!away) l.all = l.all.filter((x) => x.c.width);
    }
    if (away) kept.delete(name);
  }
}

const speck = globalThis.document ? sheet(1) : null;
/** A browser may paint a sheet only when it is needed. This makes it do that now. */
export const settle = (c) => { speck.getContext('2d').drawImage(c, 0, 0, 1, 1); return c; };

/** Paints one creature: { layers }, each as large as what is on it. `there`: this is really it, not what stands in for a drawing that has not come. Between its steps the page can do something else. */
async function paint(id, form, px, head, breathe) {
  const { kind, type } = CREATURES[id], pad = padOf(id, form), all = 1 + 2 * pad, flip = kind !== 'pet', m = 0.03;
  await loadCreature(id, form);
  const there = isDrawn(id, form), open = creature(id, form, 'p'), svg = head === 'shut' ? face(open).shut : open, parts = (head && layersOf(svg)) || [{ text: svg, eyes: true }], layers = [], seen = ([l, t, r, b]) => (flip ? [1 - r, t, 1 - l, b] : [l, t, r, b]);
  for (const [i, { text, eyes }] of parts.entries()) {
    if (head === 'shut' && !eyes) continue;
    await breathe();
    const img = await picture(text, px * all, px * all, pad), it = measure(img, pad), glow = !i && !flip && form === 3 ? halo(type, fit(id, form)) : null;
    if (it.light[2] <= it.light[0]) continue; // nothing lies before the head
    const [l, t, r, b] = seen(it.box), [x0, y0, x1, y1] = seen(it.light).map((v, side) => (glow ? Math[side < 2 ? 'min' : 'max'](v, glow.box[side]) : v));
    const box = [Math.max(-pad, Math.floor((x0 - m) * px) / px), Math.max(-pad, Math.floor((y0 - m) * px) / px), Math.min(1 + pad, Math.ceil((x1 + m) * px) / px), Math.min(1 + pad, Math.ceil((y1 + m) * px) / px)];
    const c = sheet((box[2] - box[0]) * px, (box[3] - box[1]) * px), g = c.getContext('2d');
    g.translate(-box[0] * px, -box[1] * px);
    if (glow) { g.save(); g.scale(px, px); glow.paint(g); g.restore(); }
    if (flip) { g.translate(px, 0); g.scale(-1, 1); }
    g.drawImage(img, -pad * px, -pad * px, px * all, px * all);
    layers.push({ all: [{ c: settle(c) }], box, nr: i, body: [l, t, r, b], turn: i === 1 ? [((flip ? 0.75 : 0.25) * (r - l) + l - box[0]) / (box[2] - box[0]), (0.8 * (b - t) + t - box[1]) / (box[3] - box[1])] : null });
  }
  return { layers, there };
}

/** Something small for a moment when nobody waits: `run` is called once, `name` keeps the same thing from standing in the queue twice. Returns a promise. What goes wrong in it is reported, and the queue goes on. */
export function inSpareTime(name, run) {
  const had = soon.find((job) => job.name === name);
  if (had) return had.done;
  const job = { name };
  job.done = new Promise((ok) => { job.run = async () => { try { await run(); } catch (e) { Promise.reject(e); } finally { ok(); } }; job.drop = ok; });
  soon.push(job);
  work();
  return job.done;
}
/** What nobody needs any more is taken out of the queue. */
export function forget(which) { for (const job of [...soon]) if (!job.want && which(job.name)) { soon.splice(soon.indexOf(job), 1); job.drop?.(); } }

// One thing after the other. Whoever is waited for comes first and without a break. The others come while nobody waits and nobody touches anything, and
// after each of them the page has more time for itself than the painting has taken. All drawings are fetched side by side, and whichever is there is painted.
const now = [], soon = [];
const next = (jobs) => jobs.splice(Math.max(0, jobs.findIndex(({ want }) => !want || isDrawn(want.id, want.form))), 1)[0];
let busy = false, touched = -1e4;
for (const what of ['pointerdown', 'pointermove', 'pointerup', 'keydown']) globalThis.addEventListener?.(what, () => { touched = performance.now(); }, { passive: true, capture: true });
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function work() {
  if (busy) return;
  busy = true;
  while (now.length || soon.length) {
    if (!now.length && performance.now() - touched < 400) { await pause(100); continue; } // somebody is dragging something
    const job = next(now.length ? now : soon), from = performance.now();
    await job.run(() => pause(job.now || now.length ? 0 : 45));
    if (!now.length) await pause(40 + Math.min(120, performance.now() - from));
  }
  busy = false;
}
/** The sheets of a creature, painted if nobody has asked for it yet. `wide`: the box it stands in, in px of the page. */
function sheets(want, waits) {
  const { name, id, form, head, side } = want, had = kept.get(name);
  if (had) { kept.delete(name); kept.set(name, had); return had; } // the one that was used last goes last
  let it = coming.get(name);
  if (!it) {
    const job = { name, want, now: false };
    it = { ...want, job, ready: new Promise((ok, fail) => { job.run = async (breathe) => { try { const made = { ...want, ...(await paint(id, form, side, head, breathe)) }; if (made.there) { kept.set(name, made); tidy(made); } ok(made); } catch (e) { fail(e); } coming.delete(name); }; }) };
    it.ready.catch(() => {});
    coming.set(name, it);
    loadCreature(id, form);
    soon.push(job);
  }
  if (waits && !it.job.now) { it.job.now = true; const i = soon.indexOf(it.job); if (i >= 0) { soon.splice(i, 1); now.push(it.job); } }
  work();
  return it.ready;
}
/** One sheet for `by`: one that nobody uses, or a copy. */
function lend(layer, by) {
  let x = layer.all.find((y) => !y.by) ?? layer.all.find(idle);
  if (x) x.by?.lost();
  else {
    const from = layer.all[0].c, c = sheet(from.width, from.height);
    c.getContext('2d').drawImage(from, 0, 0);
    layer.all.push(x = { c });
  }
  return Object.assign(x, { by, since: performance.now() });
}

/**
 * Who will be needed soon: [{ id, form, wide, head }]. They are painted one after the other, while nobody waits for them. What was asked for earlier, was not
 * begun yet and is not in the list any more is forgotten. Returns a promise: all of them are there.
 */
export function paintAhead(list) {
  const all = list.map((x) => wanted(x.id, x.form ?? 1, x.wide, !!x.head)), names = new Set(all.map((x) => x.name));
  for (const job of [...soon]) if (job.want && !names.has(job.name)) { soon.splice(soon.indexOf(job), 1); coming.delete(job.name); }
  return Promise.all(all.map((x) => Promise.resolve(sheets(x, false)).catch(() => {})));
}
/** Is it there already? */
export const isPainted = (id, form, wide, head = false) => kept.has(wanted(id, form, wide, head).name);

// Boxes whose size is not known beforehand. One that is hidden has none, and gets its picture as soon as it is shown
const eye = globalThis.ResizeObserver && new ResizeObserver((list) => { for (const { target, contentRect: r } of list) target.fills?.(r.width, r.height); });
/**
 * A creature as an element for the page. It fills its box (which needs a `position`; `.pm-figure` in battle.css, any other rule wins), has its feet on the ground of it, and its right size, its glow and the
 * way it looks are in the picture. It appears as soon as it is painted: at once, if `paintAhead` knew about it. `ready` is a promise for that.
 * It can be thrown away without a word, and it can change: `draw(form)`.
 * `wide`: how wide its box will be, in px, if you know that: then nothing has to be measured, and another size later is told by `resize`. `head`: it can turn
 * its head, see `look`, and shut its eyes, see `sleep` (`paintAhead` with `head: 'shut'` has that ready in time).
 */
export function figure(id, form = 1, wide = 0, { head = false, cls = '' } = {}) {
  const node = document.createElement('span'), box = wide ? node : document.createElement('span'), flip = CREATURES[id].kind !== 'pet';
  let mine = [], turn = [], crown = null, solid = null, name = '', size = wide, told = null, gone = false, tilt = '', asleep = false;
  node.className = `pm-figure ${cls}`;
  if (box !== node) { box.style.cssText = 'position:absolute;bottom:0;display:block'; node.append(box); }
  const back = () => { for (const x of mine) if (x.by === node) { x.c.remove(); x.by = null; } mine = []; turn = []; };
  const wait = () => { node.ready = new Promise((ok) => { told = ok; }); }, pc = (v) => `${(v * 100).toFixed(2)}%`;
  const over = (v, middle) => middle + (v - middle) * fit(id, form);
  /** One layer on the page. */
  function lay(layer) {
    const { box: [l, t, r, b], turn: at, nr } = layer, x = lend(layer, node), { c } = x, k = fit(id, form);
    c.className = ''; c.dataset.nr = nr;
    c.style.cssText = `position:absolute;left:${pc(over(l, 0.5))};top:${pc(over(t, 0.95))};width:${pc((r - l) * k)};height:${pc((b - t) * k)};max-width:none`;
    if (at) { turn.push(c); c.classList.add('is-head'); c.style.transformOrigin = `${pc(at[0])} ${pc(at[1])}`; const [x0, y0, x1] = layer.body; crown = { x: over((x0 + x1) / 2, 0.5), y: over(y0, 0.95), w: (x1 - x0) * k }; c.style.transform = tilt; }
    mine.push(x);
    return c;
  }
  function put({ layers }) {
    if (gone) return;
    back();
    const all = layers.map(({ body }) => body), side = (i, how, middle) => over(Math[how](...all.map((b) => b[i])), middle);
    solid = [side(0, 'min', 0.5), side(1, 'min', 0.95), side(2, 'max', 0.5), side(3, 'max', 0.95)];
    box.append(...layers.map(lay));
    if (asleep) lids();
    told?.(); told = null;
  }
  /** The shut eyes over the open ones. */
  async function lids(ms = 0) {
    const { layers } = await sheets(wanted(id, form, size, 'shut'), true);
    if (gone || !mine.length || box.querySelector('.is-lid')) return;
    for (const layer of layers) {
      const below = [...box.children].find((c) => c.dataset.nr === String(layer.nr)), c = lay(layer);
      c.classList.add('is-lid');
      if (below) below.after(c); else box.append(c);
      if (ms) c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, easing: 'ease-in-out' });
    }
  }
  function ask() {
    const next = wanted(id, form, size, head);
    if (gone || !size || (next.name === name && (mine.length || told))) return;
    name = next.name;
    if (!told) wait();
    const got = sheets(next, true);
    if (!(got instanceof Promise)) return put(got);
    got.then((it) => { if (name !== next.name) return; put(it); if (!it.there) drawnLater(id, form, () => { if (name === next.name) { name = ''; ask(); } }); }, () => {});
  }
  Object.assign(node, {
    resize(to) { size = to; ask(); return node.ready; },
    fills(w, h) { size = Math.min(w, h); Object.assign(box.style, { width: `${size}px`, height: `${size}px`, left: `${(w - size) / 2}px` }); ask(); },
    /** It has another form now. The old picture stays until the new one is there. */
    draw(next) { form = next; node.dataset.form = next; ask(); return node.ready; },
    /** Its head goes down (up to 1) or up (down to -1). */
    look(way) { tilt = way ? `rotate(${(flip ? -5 : 5) * way}deg)` : ''; for (const c of turn) c.style.transform = tilt; },
    /** It shuts its eyes, and they stay shut. `ms`: how long that takes. */
    sleep(ms = 0) { asleep = true; if (mine.length) lids(ms); },
    /** The top of its head: { x, y, w } in parts of its box. Null if it has none of its own. */
    get crown() { return crown; },
    /** What it fills of its box: [left, top, right, bottom], in parts of it. Null as long as it is not painted. */
    get solid() { return solid; },
    /** Somebody else gets its sheets, because it is not on the page. It asks again when it comes back. */
    lost() { mine = []; turn = []; name = ''; box.replaceChildren(); },
    /** It is not needed any more. */
    drop() { gone = true; back(); eye?.unobserve(node); },
  });
  Object.assign(node.dataset, { creature: id, form });
  wait();
  if (wide) ask(); else eye?.observe(node);
  return node;
}

// ---------------------------------------------------------------- small drawings, straight onto a canvas

const TRANSFORM = {
  translate: (g, x, y = 0) => g.translate(x, y), scale: (g, x, y = x) => g.scale(x, y), matrix: (g, ...m) => g.transform(...m), skewX: (g, a) => g.transform(1, 0, Math.tan((a * Math.PI) / 180), 1, 0, 0),
  rotate(g, a, x = 0, y = 0) { g.translate(x, y); g.rotate((a * Math.PI) / 180); g.translate(-x, -y); },
};
/**
 * Draws markup of ours that has only <g>, <path>, <circle> and <ellipse> in it, with colours that are written out: all things of the game, all bursts.
 * `paint`: { a, b, c } for var(--a) and so on, `color` for currentColor. The numbers are those of its viewBox, see `boxOf`.
 */
export function sketch(g, markup, paint = {}) {
  const deep = [{ fill: '#000', stroke: 'none', 'stroke-width': 1, 'stroke-linejoin': 'miter', 'stroke-linecap': 'butt' }], ink = (v) => (v === 'currentColor' ? paint.color ?? '#000' : v.startsWith('var(') ? paint[v.slice(6, -1)] ?? '#000' : v);
  for (const [, end, tag, words, closed] of markup.matchAll(/<(\/?)(\w+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/g)) {
    if (tag === 'svg') continue;
    if (end) { if (tag === 'g') { g.restore(); deep.pop(); } continue; }
    const own = Object.fromEntries([...words.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v])), look = { ...deep.at(-1), ...own };
    g.save();
    if (own.opacity) g.globalAlpha *= Number(own.opacity);
    for (const [, how, numbers] of (own.transform ?? '').matchAll(/(\w+)\(([^)]*)\)/g)) TRANSFORM[how]?.(g, ...numbers.trim().split(/[\s,]+/).map(Number));
    if (tag === 'g' && !closed) { const { transform, opacity, ...rest } = look; deep.push(rest); continue; }
    const n = (k) => Number(own[k] ?? 0), shape = new Path2D(tag === 'path' ? own.d : undefined);
    if (tag === 'circle') shape.arc(n('cx'), n('cy'), n('r'), 0, 2 * Math.PI);
    if (tag === 'ellipse') shape.ellipse(n('cx'), n('cy'), n('rx'), n('ry'), 0, 0, 2 * Math.PI);
    if (look.fill !== 'none') { g.fillStyle = ink(look.fill); g.fill(shape, look['fill-rule'] === 'evenodd' ? 'evenodd' : 'nonzero'); }
    if (look.stroke !== 'none' && Number(look['stroke-width']) > 0) { g.strokeStyle = ink(look.stroke); g.lineWidth = Number(look['stroke-width']); g.lineJoin = look['stroke-linejoin']; g.lineCap = look['stroke-linecap']; g.stroke(shape); }
    g.restore();
  }
}
/** The four numbers of a viewBox. */
export const boxOf = (svg) => /viewBox="([^"]*)"/.exec(svg)?.[1].trim().split(/[\s,]+/).map(Number) ?? [0, 0, 100, 100];
