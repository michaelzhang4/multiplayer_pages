// The group photo at the end of a run: who stands where, what they do when the flash goes off, and the painter. The live scene uses the same places and the
// same sheets of pixels. Everything comes from the state, so both players get the same picture. The photo is a square, 1000 units wide.
import { nameOf } from '../about.js';
import { WILD, formOf } from '../roster.js';
import { floats, fit } from '../art/creatures.js';
import { landPicture } from '../art/lands.js';
import { face, measure, padOf, picture, sheetOf } from '../art/picture.js';
import { runOf } from './awards.js';
import { chances } from './light.js';

export const UNIT = 1.04; // pixels of the photo for one unit
const INK = '#241536', TURN = Math.PI / 180;
const seeded = (text) => { let n = 7; for (const c of String(text)) n = (n * 31 + c.charCodeAt(0)) | 0; return chances(n >>> 0); };
const sheet = (w, h = w) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };

const BACK = { 1: [250], 2: [128, 342] }, FRONT = { 1: [255], 2: [142, 352], 3: [88, 238, 392] };
/** The two teams, each on its side, the large ones behind. Everybody looks to the middle. */
function placed({ teams }) {
  const all = [];
  for (const seat of [0, 1]) {
    const list = teams[seat].line.map((p) => ({ id: p.id, form: formOf(p.steps), u: p.u, seat })).sort((a, b) => b.form - a.form || fit(b.id, b.form) - fit(a.id, a.form));
    const behind = list.length > 2 ? Math.floor(list.length / 2) : 0;
    list.forEach((p, i) => {
      const back = i < behind, row = back ? BACK[behind] : FRONT[list.length - behind], x = row[back ? i : i - behind];
      const size = 268 * fit(p.id, p.form), y = back ? 772 : 930 - (i % 2) * 14;
      all.push({ ...p, back, x: seat ? 1000 - x : x, y, size, small: size, flip: seat === 1, looks: seat === 1, flies: floats(p.id, p.form) });
    });
  }
  return all;
}

/** What each of them does in the moment of the flash. One of a kind each, so that it stays a surprise. */
const SAYS = {
  close: [(n) => `${n} wanted to be in the middle.`, (n) => `A bit too close, ${n}.`, (n) => `${n} did not see the camera. Then it did.`],
  hands: [(n) => `Nobody asked ${n} to do that.`, (n) => `${n} has been practising.`],
  blink: [(n) => `${n} blinked.`, (n) => `Of course ${n} blinked.`],
  away: [(n) => `Over here, ${n}.`, (n) => `${n} is still looking for the camera.`],
  tower: [(n, on) => `${n} has the best place, on top of ${on}.`, (n, on) => `${on} has not noticed ${n} yet.`],
  jump: [(n) => `${n} jumped on two, not on one.`, (n) => `${n} has never been this happy.`],
  flat: [(n) => `${n} fell over just in time.`, (n) => `It was a long day for ${n}.`],
};
function posed(all, rng) {
  const pick = (list) => list[Math.floor(rng() * list.length)], free = (test = () => true) => all.filter((p) => !p.role && test(p));
  const give = (role, test, more) => { const p = pick(free(test)); if (p) Object.assign(p, { role }, more?.(p)); return p; };
  const front = (p) => !p.back, small = (p) => p.form < 3;
  const outer = (p) => front(p) && !all.some((o) => o !== p && o.seat === p.seat && front(o) && (p.seat ? o.x > p.x : o.x < p.x));
  // The first two make the picture, the others come in any order for as long as there is somebody left
  const near = give('close', (p) => outer(p) && small(p)) ?? give('close', outer), beside = (p) => near && p.seat === near.seat && !p.back;
  if (near) {
    for (const p of all) if (p !== near && beside(p)) p.x += ((p.seat ? 555 : 445) - p.x) * 0.34; // out of its way, a little
    Object.assign(near, { x: near.seat ? 930 : 70, y: 1072, size: near.size * (small(near) ? 1.66 : 1.4), turn: (near.seat ? -1 : 1) * (14 + rng() * 8), top: true });
  }
  give('blink', (p) => !beside(p)) ?? give('blink');
  const rest = [
    () => { const on = all.filter((p) => p.back && p.role !== 'close').sort((a, b) => b.size - a.size)[0]; if (on) give('tower', (p) => small(p) && p !== on && p.seat !== on.seat, () => ({ on, size: 178 })) ; },
    () => give('hands', (p) => front(p) && !p.flies && !beside(p), () => ({ turn: 180 + (rng() - 0.5) * 16 })),
    () => give('jump', () => true, (p) => ({ up: 62 + rng() * 50, turn: (rng() - 0.5) * 34, z: p.y })),
    () => give('away', () => true, (p) => ({ flip: !p.flip })),
    () => give('flat', (p) => front(p) && small(p) && !p.flies && !beside(p), (p) => ({ turn: (p.seat ? -1 : 1) * -82, y: 962 })),
    () => give('jump', () => true, () => ({ up: 40 + rng() * 40, turn: (rng() - 0.5) * 30 })),
  ];
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  for (const f of rest) if (free().length > 1) f();
  for (const p of free()) Object.assign(p, { role: 'lean', turn: (p.seat ? -1 : 1) * (4 + rng() * 8) });
  return all;
}

/** Lost: a fire, and everybody has fallen asleep around it. One keeps watch. */
const NIGHT = { back: { 1: [232], 2: [118, 312] }, front: { 1: [230], 2: [120, 322], 3: [82, 214, 352] } };
function asleepAround(all, rng) {
  const watch = all[Math.floor(rng() * all.length)];
  for (const p of all) {
    const n = all.filter((o) => o.seat === p.seat && o.back === p.back), i = n.indexOf(p), x = NIGHT[p.back ? 'back' : 'front'][n.length][i], down = !p.flies && !p.back && p.form < 3 && p !== watch && rng() < 0.6;
    Object.assign(p, { x: p.seat ? 1000 - x : x, y: p.back ? 748 : 936 - (i % 2) * 16, size: p.size * 0.94, role: p === watch ? 'watch' : 'sleep', shut: p !== watch, turn: p === watch ? 0 : down ? (p.seat ? -1 : 1) * -(72 + rng() * 16) : (p.seat ? -1 : 1) * (3 + rng() * 7) });
  }
  return watch;
}

/** Who stood against them last: the ruler, or the largest one. */
const RANK = { boss: 3, elite: 2, small: 1 };
export function hostOf(state) {
  const all = (state.battle?.foes?.boards ?? state.foes?.boards ?? []).flat().map((f) => f?.id).filter((id) => WILD[id]);
  return all.sort((a, b) => RANK[WILD[b].kind] - RANK[WILD[a].kind])[0] ?? null;
}

/** A little hat, in the colours of both players. (x, y): the middle of its lower edge. */
export function hat(g, x, y, size, turn, [a, b]) {
  g.save(); g.translate(x, y); g.rotate(turn); g.scale(size / 100, size / 100); g.lineJoin = 'round';
  const cone = new Path2D('M0-104L42-4Q0 14-42-4Z');
  g.lineWidth = 11; g.strokeStyle = INK; g.stroke(cone); g.fillStyle = a; g.fill(cone);
  g.save(); g.clip(cone); g.fillStyle = b; g.beginPath(); g.moveTo(-60, -30); g.lineTo(60, -62); g.lineTo(60, -90); g.lineTo(-60, -58); g.fill(); g.beginPath(); g.moveTo(-60, 26); g.lineTo(60, -6); g.lineTo(60, -34); g.lineTo(-60, -2); g.fill();
  g.fillStyle = '#fff'; g.globalAlpha = 0.25; g.beginPath(); g.moveTo(0, -104); g.lineTo(-42, 10); g.lineTo(-14, 10); g.fill(); g.restore();
  const puff = new Path2D(); for (let i = 0; i < 9; i++) { const w = (i / 9) * 2 * Math.PI; puff.moveTo(Math.cos(w) * 9 + 11, -108 + Math.sin(w) * 9); puff.arc(Math.cos(w) * 9, -108 + Math.sin(w) * 9, 11, 0, 2 * Math.PI); }
  g.lineWidth = 10; g.stroke(puff); g.fillStyle = '#fff6d8'; g.fill(puff);
  g.restore();
}

/**
 * Loads and paints what a photo needs, in two steps: `land`, then `ready`.
 * @param {object} o { state (vetted), draw, load, colors: [seat 0, seat 1], wide?, breathe? }   `wide`: how much of the land the live scene needs, 1 is the photo alone. `breathe`: lets a frame pass
 * @returns {{ won, order, host, hatOf, caption, land: Promise, ready: Promise, paint(), backdrop(w, h, left, top, side, scale), dream(p), sheets() }}   order: everybody, from back to front. hatOf and caption are there when it is `ready`. sheets: what they are painted on
 */
export function groupPhoto({ state, draw, load, colors, wide = 1, breathe = async () => {} }) {
  const won = state.won === true, rng = seeded(`${runOf(state)}:${state.day}:${state.teams.map((t) => t.line.map((p) => p.id + p.steps)).join()}`), floor = state.route[Math.max(0, Math.min(2, Math.floor(state.day / 3)))];
  const all = placed(state), homes = new Map(all.map((p) => [p.u, { x: p.x, y: p.y }])), watch = won ? null : asleepAround(all, rng), hostId = won ? floor.boss : hostOf(state);
  if (won) posed(all, rng);
  const kind = WILD[hostId]?.kind, wideHost = (kind === 'boss' ? 640 : kind === 'elite' ? 420 : 300) * (won ? 1 : 0.8);
  const host = hostId ? { id: hostId, form: 1, u: 'host', name: nameOf(hostId), size: wideHost * fit(hostId, 1), x: 500, y: won ? 668 : 650, shut: true } : null;
  for (const p of all) { p.name = nameOf(p.id, p.form); p.shut ??= p.role === 'blink'; }
  const order = [...all].sort((a, b) => (a.top ? 1 : 0) - (b.top ? 1 : 0) || (a.z ?? (a.back ? 0 : 1000) + a.y) - (b.z ?? (b.back ? 0 : 1000) + b.y));
  const photo = { won, order, host, watch, region: floor.region, caption: '', hatOf: null, paint, backdrop, dream, sheets: () => (host ? [host, ...all] : all).flatMap((p) => [p.sheets?.open, p.sheets?.shut]).filter(Boolean) };

  const ground = sheet(1000 * UNIT * wide, 1000 * UNIT);
  photo.land = (async () => {
    const place = landPicture({ region: floor.region, boss: won || floor.boss === hostId ? floor.boss : null, step: Math.min(3, (state.day % 3) + 1), part: 'upper', id: 'gp-land' }).replace(/(viewBox="[-\d.]+ [-\d.]+ [\d.]+) 500"/, '$1 466"'); // without the ladder at its lower edge
    ground.getContext('2d').drawImage(await picture(won ? place : place.replace(/<svg [^>]*viewBox="-50 -92 100 112"[^>]*>.*?<\/svg>/gs, ''), ground.width, ground.height), 0, 0); // the camp's own fire goes out, there is a larger one
  })();

  photo.ready = (async () => {
    const cast = host ? [host, ...all] : all;
    await Promise.all(cast.map((p) => load(p.id, p.form)));
    await photo.land;
    let u = 0;
    for (const p of cast) { // the drawings are turned into pictures side by side, the browser does that by itself
      const svg = draw(p.id, p.form, `gp${++u}`), pad = padOf(p.id, p.form), wants = Math.round(p.size * UNIT * (1 + 2 * pad));
      p.sheets = { pad };
      if (p.shut) { await breathe(); const f = face(svg); p.sheets.eyes = f.eyes; p.getShut = picture(f.shut, wants, wants, pad); }
      p.getOpen = picture(svg, wants, wants, pad);
    }
    for (const p of cast) {
      const open = await p.getOpen, shut = await p.getShut;
      await breathe();
      const look = measure(open, p.sheets.pad);
      Object.assign(p.sheets, { box: look.box, top: look.top, open: sheetOf(open, p.size * UNIT, p.sheets.pad), shut: shut ? sheetOf(shut, p.size * UNIT, p.sheets.pad) : null });
      delete p.getOpen; delete p.getShut;
    }
    settle();
  })();

  /** Where everybody is, now that it is known what they fill of their frame. */
  function settle() {
    const stand = (p, y = p.y, size = p.size) => ({ x: p.x, y: y - (Math.min(1, p.sheets.box[3]) - 0.5) * size });
    if (host) host.at = stand(host);
    for (const p of all) {
      p.at = stand(p);
      const from = won ? homes.get(p.u) : p; // and where it stands before anybody poses, `small` wide
      if (!won) p.small = p.size;
      p.home = { x: from.x, y: from.y - (Math.min(1, p.sheets.box[3]) - 0.5) * p.small, foot: from.y };
    }
    for (const p of all) {
      const [l, t, r, b] = p.sheets.box, turn = p.turn ?? 0;
      if (p.role === 'hands') p.pose = { x: p.x, y: p.y - (0.5 - t) * p.size, turn };
      else if (Math.abs(turn) > 60 && Math.abs(turn) < 120) p.pose = { x: p.x, y: p.y - (Math.max(r - 0.5, 0.5 - l) - 0.06) * p.size, turn };
      else if (p.role === 'tower') { const q = p.on; p.pose = { x: q.x + (q.flip ? -1 : 1) * 8, y: q.at.y + (q.sheets.box[1] - 0.5) * q.size + 26 - (b - 0.5) * p.size, turn: (rng() - 0.5) * 10 }; }
      else { const y = p.at.y - (p.up ?? 0), k = turn * TURN, h = (Math.min(1, b) - 0.5) * p.size; p.pose = p.up ? { x: p.x, y, turn } : { x: p.x + Math.sin(k) * h, y: y + (1 - Math.cos(k)) * h, turn }; }
    }
    if (won && host) {
      const e = host.sheets.eyes, y = Math.max(host.sheets.box[1], host.sheets.top(e.x, e.y));
      photo.hatOf = { x: host.x + (e.x - 0.5) * host.size, y: host.at.y + (y - 0.5) * host.size + 12, size: host.size * 0.2, turn: Math.max(-0.35, Math.min(0.35, (e.x - 0.5) * 1.6)) };
    }
    // One sentence below the picture, about somebody in it
    const rank = 'close hands tower flat away blink jump'.split(' '), told = all.filter((p) => SAYS[p.role]).sort((a, b) => rank.indexOf(a.role) - rank.indexOf(b.role)).slice(0, 4), one = told[Math.floor(rng() * told.length)];
    const lines = won ? null : [host && (kind === 'boss' ? `Even ${host.name} came to the fire.` : `${host.name} came to the fire, too.`), `${watch?.name} keeps watch.`, 'Nobody knows who took this picture.', 'Tomorrow is another day.'].filter(Boolean);
    photo.caption = won ? (one ? SAYS[one.role][Math.floor(rng() * SAYS[one.role].length)](one.name, one.on?.name) : 'Everybody is in it.') : lines[Math.floor(rng() * lines.length)];
  }
  const bits = Array.from({ length: 64 }, () => ({ x: rng() * 1000, y: rng() * 620 - 20, r: 7 + rng() * 8, a: rng() * 6.3, k: 0.25 + rng() * 0.75, c: Math.floor(rng() * 5) }));

  function creatureAt(g, p, { x, y, turn = 0 }, shut) {
    const wants = p.size * (1 + 2 * p.sheets.pad);
    g.save(); g.translate(x, y); g.rotate(turn * TURN); if (p.flip) g.scale(-1, 1);
    g.drawImage((shut && p.sheets.shut) || p.sheets.open, -wants / 2, -wants / 2, wants, wants); g.restore();
  }
  const shadow = (g, x, y, w, a = 0.3) => { g.save(); g.fillStyle = INK; g.globalAlpha = a; g.beginPath(); g.ellipse(x, y, w, w * 0.2, 0, 0, 7); g.fill(); g.restore(); };
  const lamp = (g, x, y, r, stops) => { const c = g.createRadialGradient(x, y, 0, x, y, r); for (const [at, color] of stops) c.addColorStop(at, color); g.fillStyle = c; g.fillRect(x - r, y - r, 2 * r, 2 * r); };

  /** Above its head, wherever that is when it lies down. */
  function dream(p) {
    const e = p.sheets.eyes, side = p.flip ? -1 : 1, k = (p.pose.turn ?? 0) * TURN, x = (e.x - 0.5) * p.size * side, y = (e.y - 0.5) * p.size;
    return [p.pose.x + x * Math.cos(k) - y * Math.sin(k) + side * 26, p.pose.y + x * Math.sin(k) + y * Math.cos(k) - p.size * 0.3];
  }
  /** What lies over the land: light and flags, or the night. From x0 to x1 in units, the photo is 0 to 1000. */
  function mood(g, x0 = 0, x1 = 1000, y0 = 0, y1 = 1000) {
    if (won) {
      lamp(g, 500, 360, 620, [[0, 'rgba(255,246,206,.62)'], [0.5, 'rgba(255,236,180,.2)'], [1, 'rgba(255,236,180,0)']]);
      for (let i = Math.floor(x0 / 1000); i * 1000 < x1; i++) { g.save(); g.translate(i * 1000, 0); bunting(g, colors, i & 1); g.restore(); }
    } else {
      g.fillStyle = 'rgba(14,9,50,.68)'; g.fillRect(x0, y0, x1 - x0, y1 - y0);
      lamp(g, 500, 860, 560, [[0, 'rgba(255,186,96,.72)'], [0.3, 'rgba(255,140,66,.36)'], [0.65, 'rgba(230,96,60,.12)'], [1, 'rgba(255,110,50,0)']]);
    }
  }
  /** The land of the live scene: the photo is `side` px of it, from (left, top) on, and everything goes on to all sides. */
  function backdrop(w, h, left, top, side, scale) {
    const c = sheet(w * scale, h * scale), g = c.getContext('2d'), k = side / 1000, full = (ground.width / (1000 * UNIT)) * side, x = left + side / 2 - full / 2;
    g.scale(scale, scale); g.imageSmoothingQuality = 'high';
    const on = (from, y, tall) => { if (tall <= 0) return; const soft = sheet(9, 1); soft.getContext('2d').drawImage(ground, 0, from, ground.width, 24, 0, 0, 9, 1); g.drawImage(soft, 0, 0, 9, 1, x, y, full, tall); };
    on(0, 0, top + 1); on(ground.height - 24, top + side - 1, h - top - side + 1);
    g.drawImage(ground, x, top, full, side);
    g.save(); g.translate(left, top); g.scale(k, k); mood(g, -left / k, (w - left) / k, -top / k, (h - top) / k); g.restore();
    if (!won) for (let i = 0; i < 40; i++) { const y = rng() * (top + side * 0.3), r = 0.7 + rng() * 1.3; g.fillStyle = `rgba(236,230,255,${(0.25 + rng() * 0.5).toFixed(2)})`; g.beginPath(); g.arc(rng() * w, y, r, 0, 7); g.fill(); }
    const low = g.createLinearGradient(0, h * 0.55, 0, h); low.addColorStop(0, 'rgba(24,12,56,0)'); low.addColorStop(1, 'rgba(24,12,56,.42)'); g.fillStyle = low; g.fillRect(0, 0, w, h);
    return c;
  }
  /** The photo itself, without its frame, as a sheet. */
  function paint() {
    const c = sheet(1000 * UNIT), g = c.getContext('2d');
    g.scale(UNIT, UNIT); g.imageSmoothingQuality = 'high';
    g.drawImage(ground, (ground.width - 1000 * UNIT) / 2, 0, 1000 * UNIT, 1000 * UNIT, 0, 0, 1000, 1000);
    mood(g);
    if (won) for (const b of bits) confetti(g, b, colors);
    if (host) { shadow(g, host.x, host.y - 4, host.size * 0.36); creatureAt(g, host, host.at, true); if (photo.hatOf) hat(g, photo.hatOf.x, photo.hatOf.y, photo.hatOf.size, photo.hatOf.turn, colors); }
    for (const p of order) {
      if (p.role !== 'tower' && p.role !== 'close') shadow(g, p.x, p.y - 4, p.size * (p.up ? 0.24 : 0.34), p.up ? 0.2 : 0.3);
      if (p === order.find((o) => !o.back) && !won) fire(g, 500, 900, 172);
      creatureAt(g, p, p.pose, p.shut);
    }
    if (!won) for (const p of all.filter((q) => q.shut).slice(0, 5)) zed(g, ...dream(p), 36);
    const edge = g.createRadialGradient(500, 480, 420, 500, 500, 760); edge.addColorStop(0, 'rgba(30,12,60,0)'); edge.addColorStop(1, won ? 'rgba(30,12,60,.38)' : 'rgba(8,3,30,.6)');
    g.fillStyle = edge; g.fillRect(0, 0, 1000, 1000);
    return c;
  }
  return photo;
}

const PAPERS = ['#ffd23f', '#ff7eb6', '#7fe0ff'];
const confetti = (g, { x, y, r, a, k, c }, colors) => { g.save(); g.translate(x, y); g.rotate(a); g.scale(1, k); g.fillStyle = [...PAPERS, ...colors][c]; g.strokeStyle = INK; g.lineWidth = 2.4; g.beginPath(); g.rect(-r, -r * 0.6, 2 * r, 1.2 * r); g.stroke(); g.fill(); g.restore(); };

/** Little flags on a string, from corner to corner. */
function bunting(g, colors, odd = 0) {
  const at = (k) => [k * 1000, 26 + Math.sin(k * Math.PI) * 74];
  g.save(); g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.moveTo(-10, 20);
  for (let i = 0; i <= 40; i++) g.lineTo(...at(i / 40));
  g.stroke();
  for (let i = 0; i < 11; i++) {
    const [x, y] = at((i + 0.5) / 11), [x2, y2] = at((i + 0.55) / 11), turn = Math.atan2(y2 - y, x2 - x);
    g.save(); g.translate(x, y); g.rotate(turn); const p = new Path2D('M-34-2H34L0 66Z'); g.lineWidth = 9; g.stroke(p); g.fillStyle = colors[(i + odd) % 2]; g.fill(p); g.fillStyle = 'rgba(255,255,255,.25)'; g.fill(new Path2D('M-34-2H-12L0 66Z')); g.restore();
  }
  g.restore();
}

export function fire(g, x, y, size) {
  g.save(); g.translate(x, y); g.scale(size / 100, size / 100); g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 7;
  const draw = (d, color) => { const p = new Path2D(d); g.stroke(p); g.fillStyle = color; g.fill(p); };
  draw('M-46 6L30-14L36-2L-40 18Z', '#8a5a3c'); draw('M46 6L-30-14L-36-2L40 18Z', '#a56f49');
  draw('M0-104C10-76 40-62 38-28C37-6 20 4 0 4C-20 4-37-6-38-28C-39-48-22-54-20-74C-12-70-8-64-6-56C2-68 4-84 0-104Z', '#ff8a2b');
  g.fillStyle = '#ffd75a'; g.fill(new Path2D('M2-62C8-46 24-38 22-18C21-6 12 0 0 0C-12 0-21-6-22-18C-22-30-12-34-10-46C-4-42-2-38 0-34C4-42 4-52 2-62Z'));
  g.restore();
}
export function zed(g, x, y, size) {
  g.save(); g.lineJoin = 'round'; g.lineCap = 'round'; g.translate(x, y);
  for (const [dx, dy, k] of [[0, 0, 0.7], [size * 0.7, -size * 0.8, 1]]) { const s = size * k * 0.5, p = new Path2D(`M${dx - s} ${dy - s}H${dx + s}L${dx - s} ${dy + s}H${dx + s}`); g.lineWidth = s * 0.95; g.strokeStyle = INK; g.stroke(p); g.lineWidth = s * 0.42; g.strokeStyle = '#eae4ff'; g.stroke(p); }
  g.restore();
}
