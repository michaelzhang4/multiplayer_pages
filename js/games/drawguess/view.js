// The attic studio: the easel in the middle, the wall of frames on one side, the guesses on the other. The tray under the
// paper always holds what I can do now: three cards, the paint box, or a line to type on.
import { clamp, el, render } from '../../core/dom.js';
import { flagSVG } from '../../core/flags.js';
import { local } from '../../core/shell/storage.js';
import { names } from '../../core/shell/words.js';
import { ICONS, KIND_ICONS, TWIST_NAMES, atticSVG, gallerySVG, splat, twistSVG } from './art.js';
import { createCanvas } from './canvas.js';
import { createEasel } from './easel.js';
import { MAX_GUESS, sameGuess, tidy } from './guess.js';
import { TOTALS, TWISTS } from './logic.js';
import { savePoster } from './poster.js';
import { createInk } from './sync.js';
import { createTools } from './tools.js';
import { createWall, fit } from './wall.js';

const FINALE_MS = 1900;      // the drawing stays on the easel this long after it was found
const GUARD_MS = 350;        // a button that has just appeared under the pointer does not count yet
const KINDS = ['easy', 'hard', 'silly'];

// ---------------------------------------------------------------- the state, checked. It may come from a hostile host.

const whole = (v, max, or = 0) => (Number.isSafeInteger(v) && v >= 0 && v <= max ? v : or);
const items = (v, max) => (Array.isArray(v) ? v.slice(0, max).filter((x) => x && typeof x === 'object') : []);
const line = (v) => tidy(v).slice(0, 80);
/** @param {number} seats   how many play */
function read(raw, seats) {
  const s = raw && typeof raw === 'object' ? raw : {}, seen = new Set(), many = seats > 2;
  const seatOf = (v) => whole(v, seats - 1), seatsIn = (v) => [...new Set((Array.isArray(v) ? v : []).slice(0, seats).filter((x) => Number.isInteger(x) && x >= 0 && x < seats))];
  let total = TOTALS.includes(s.total) ? s.total : 10;
  const wall = items(s.wall, total).filter((w) => Number.isSafeInteger(w.d) && w.d > 0 && !seen.has(w.d) && seen.add(w.d)).map((w) => {
    const wrong = (Array.isArray(w.best) ? w.best : []).slice(0, 3).map((text, i) => ({ text: line(text), by: seatOf(w.who?.[i]) })).filter((x) => x.text);
    return { d: w.d, artist: seatOf(w.artist), twist: TWISTS.includes(w.twist) ? w.twist : null, lit: w.lit === true, text: line(w.text), best: wrong.map((x) => x.text), who: wrong.map((x) => x.by), finders: seatsIn(w.finders) };
  });
  if (many && s.phase === 'over') total = Math.max(1, wall.length); // the others have left: the exhibition has no empty frames
  const last = s.last && typeof s.last === 'object' ? s.last : {}, word = (v) => (typeof v === 'string' ? v.slice(0, 12) : '');
  const cards = items(s.cards, 3).map((c) => ({ kind: KINDS.includes(c.kind) ? c.kind : 'easy', text: line(c.text) }));
  return {
    tag: whole(s.tag, 2 ** 31), total, wall, limit: whole(s.limit, 9e6),
    phase: ['choose', 'draw', 'over'].includes(s.phase) ? s.phase : 'choose',
    artist: seatOf(s.artist), twist: TWISTS.includes(s.twist) ? s.twist : null,
    d: whole(s.d, 1e9), deal: whole(s.deal, 1e9), cards: cards.length === 3 ? cards : null,
    parts: items(s.parts, 2).map((p) => ({ found: p.found === true, text: line(p.text) })),
    guesses: items(s.guesses, 100).filter((g) => Number.isSafeInteger(g.id)).map((g) => ({ id: g.id, text: line(g.text), hot: g.hot === true, hit: whole(g.hit, 3), by: seatOf(g.by) })),
    endsAt: Number.isFinite(s.endsAt) ? s.endsAt : null,
    away: Array.from({ length: seats }, (_, i) => s.away?.[i] === true), quit: seatsIn(s.quit),
    last: { n: whole(last.n, 1e9), type: word(last.type), how: word(last.how), seat: seatOf(last.seat), on: last.on === true },
  };
}

// ---------------------------------------------------------------- where everything goes

/** The whole layout from the size of the root. Two shapes: three columns, or everything in one. `drawing`: I am the artist, so the tray is a paint box and my sign is the big one. */
export function plan(w, h, total, drawing) {
  const tight = h < 470;
  if (w >= 600 && w / h > 1.2) {
    const pad = w < 1000 ? 8 : 16, head = tight ? 36 : 46, top = tight ? 2 : 14, tray = tight ? 44 : 78, gap = tight ? 4 : 8;
    const minWall = tight ? 60 : w < 1000 ? 104 : 150, minTalk = tight ? 140 : w < 1000 ? 196 : 240;
    const paperW = Math.max(120, Math.min(w - minWall - minTalk - 4 * pad, (h - top - head - tray - 3 * gap) / 0.75)), paperH = paperW * 0.75;
    const spare = w - paperW - 4 * pad, talkW = clamp(spare * 0.54, minTalk, 420), wallW = clamp(spare - talkW, minWall, 380);
    const x = Math.max(0, (w - wallW - paperW - talkW - 4 * pad) / 2) + pad, y = top + Math.max(0, (h - top - head - tray - 3 * gap - paperH) / 2);
    const paper = { x: x + wallW + pad, y: y + head + gap, w: paperW, h: paperH }, low = paper.y + paperH;
    const trayW = clamp(tight ? 760 : 720, paperW + 24, w - 2 * pad), edge = x + wallW + 6, beside = w - pad - edge >= trayW; // the wall reaches down beside the tray, or ends above it
    return {
      wide: true, tight, one: true, plates: !tight, wall: { x, y: top + (tight ? 0 : 20), w: wallW, h: (beside ? h - (tight ? 4 : 12) : low) - top - (tight ? 0 : 20) },
      head: { x: paper.x, y, w: paperW + (tight ? pad + talkW : 0), h: head }, cable: tight ? { y: -2, sag: 4 } : { y: 0, sag: 7 }, sign: tight ? { y: y + 5, h: 30 } : drawing ? { y: y - 1, h: 50 } : { y: y + 4, h: 42 }, paper, tray: { x: clamp(paper.x + paperW / 2 - trayW / 2, beside ? edge : pad, w - trayW - pad), y: low + gap, w: trayW, h: tray },
      talk: { x: paper.x + paperW + pad, y: tight ? paper.y : y + 20, w: talkW, h: low - (tight ? paper.y : y + 20) },
    };
  }
  const pad = 8, gap = h < 620 ? 5 : 8, one = w >= 640, head = tight && h < 400 ? 0 : 42, tools = one ? 78 : h < 620 ? 134 : 146;
  const tray = drawing ? tools : 50, least = tight ? 34 : h < 620 ? 74 : 104;
  // The wall is one row of frames, or two where that makes them larger and still leaves the guesses their room.
  const across = (n) => Math.min(76, (w - 2 * pad - (n - 1) * 5) / n), row = (size) => size * 0.93, free = h - head - (w - 2 * pad) * 0.75 - tools - 5 * gap - 150;
  const single = across(total), double = Math.min(56, across(Math.ceil(total / 2)), ((free - 12) / 2) / 0.93);
  const strip = tight ? 0 : Math.round(double > single * 1.15 ? 2 * row(double) + 12 : row(single) + 8);
  const paperH = Math.max(90, Math.min((w - 2 * pad) * 0.75, h - strip - head - (tight ? tray : tools) - least - (tight ? 4 : 5) * gap)), paperW = paperH / 0.75;
  const top = tight ? gap : gap + 2, y = top + strip + (strip ? gap : 0);
  const paper = { x: (w - paperW) / 2, y: y + head + (head ? 2 : 0), w: paperW, h: paperH }, below = paper.y + paperH + gap;
  return {
    wide: false, tight, one, plates: false, wall: { x: pad, y: top, w: w - 2 * pad, h: strip },
    head: { x: pad, y: head ? y : paper.y, w: w - 2 * pad, h: head || 38 }, cable: strip ? { y: y - gap, sag: 4 } : { y: 0, sag: 4 }, sign: tight ? { y: head ? y + 8 : paper.y + 4, h: 31 } : drawing ? { y: y - gap + 8, h: gap + 32 } : { y: y + 5, h: 35 }, paper, tray: { x: pad, y: below, w: w - 2 * pad, h: tray },
    talk: { x: pad, y: below + tray + gap, w: w - 2 * pad, h: Math.max(0, h - below - tray - 2 * gap) },
  };
}

// ---------------------------------------------------------------- mount

export function mount(root, api) {
  const me = api.seat, seats = api.players.map((_, seat) => seat), others = seats.filter((seat) => seat !== me), many = seats.length > 2;
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), fine = matchMedia('(pointer: fine)');
  const name = (seat) => (seat === me ? 'you' : line(api.players[seat]?.name) || 'your partner');
  const Name = (seat) => (seat === me ? 'You' : line(api.players[seat]?.name) || 'Your partner');
  const flag = (seat) => flagSVG(api.players[seat]?.flag, api.players[seat]?.color);
  const offs = [], timers = new Set();
  const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); return id; };
  const online = new Set(others.filter((seat) => api.players[seat]?.connected));
  let model = null, dead = false, show = false, appeared = 0, shifted = 0;
  let finale = null;            // { entry, timer } while a finished drawing is still on the easel
  let pending = [];             // my guesses that the host has not confirmed yet

  // ---------------------------------------------------------------- parts

  const prefix = `mp:draw:${me}:`;
  const store = { // of the latest match in this browser: whoever comes back another day finds the wall as it was
    get: (k) => local.getItem(prefix + k),
    set: (k, v) => { try { local.setItem(prefix + k, v); } catch { /* full: the others have a copy */ } },
    reset: () => { local.removeItem(`${prefix}tag`); for (let d = 1; d <= 400; d++) local.removeItem(prefix + d); },
  };
  const ink = createInk({ me, others, here: () => [...online], store, send: (m, to = null) => api.send('dg', m, { to }), onChange: (d) => { if (model?.phase === 'draw' && d === model.d) { easel.wake(); level(); } else { if (finale?.entry.d === d) easel.wake(); wall.changed(d); } } });
  const tools = createTools({ onChange: () => easel.cursor(), onUndo: () => easel.undo(), onClear: () => easel.clear() });
  const easel = createEasel({ ink, tool: tools.now, sound: api.sound, onInk: () => level() });
  const wall = createWall({ get: ink.get, version: ink.version, name, Name, flag: many ? flag : null, sound: api.sound, calm });

  const scene = el('div', { class: 'dg-scene', 'aria-hidden': 'true' }), mood = el('div', { class: 'dg-mood', 'aria-hidden': 'true' }, el('i'), el('i'), el('i')), gallery = el('div', { class: 'dg-gallery', 'aria-hidden': 'true' });
  const badge = el('div', { class: 'dg-twist', 'data-testid': 'dg-twist', hidden: true });
  const status = el('div', { class: 'dg-status', 'data-testid': 'dg-status', role: 'status' });
  const clock = el('span', { class: 'dg-clock', 'data-testid': 'dg-clock', hidden: true });
  const headButton = (testid, label, icon, action) => el('button', { type: 'button', class: 'dg-act', 'data-testid': testid, 'aria-label': label, title: label, hidden: true, onclick: () => { if (performance.now() - appeared > GUARD_MS) action(); } }, el('span', { class: 'dg-act-icon', html: icon }), el('span', { class: 'dg-act-label' }, label));
  const newCards = headButton('dg-new-cards', 'New cards', ICONS.cards, () => api.dispatch(model.phase === 'choose' ? { type: 'cards', deal: model.deal } : { type: 'back', d: model.d }));
  const giveUp = headButton('dg-give-up', 'Give up', ICONS.giveup, () => api.dispatch({ type: 'giveup', d: model.d, ...(many && { want: !model.quit.includes(me) }) }));
  const votes = many && el('i', { class: 'dg-votes', 'data-testid': 'dg-votes', hidden: true });
  if (many) giveUp.append(votes);
  const head = el('div', { class: 'dg-head' }, badge, status, el('div', { class: 'dg-right' }, clock, newCards, giveUp));

  const cards = el('div', { class: 'dg-cards', role: 'group', 'aria-label': 'Your cards', hidden: true });
  const input = el('input', { class: 'dg-input', type: 'text', maxlength: MAX_GUESS, enterkeyhint: 'send', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', placeholder: 'Your guess', 'aria-label': 'Your guess', 'data-testid': 'dg-input' });
  const send = el('button', { type: 'submit', class: 'dg-send', 'aria-label': 'Send', 'data-testid': 'dg-send', html: ICONS.send, onmousedown: (e) => e.preventDefault() });
  const form = el('form', { class: 'dg-form', hidden: true, onsubmit: (e) => { e.preventDefault(); sendGuess(); } }, input, send);
  const tray = el('div', { class: 'dg-tray' }, cards, tools.node, form);
  const talk = el('ol', { class: 'dg-talk', role: 'log', 'aria-label': 'Guesses', 'data-testid': 'dg-talk' });
  const wish = many && el('li', { class: 'dg-wish', 'data-testid': 'dg-wish', hidden: true }, el('span', { html: ICONS.giveup }), el('b')); // who wants to give up: always the last line
  const fx = el('div', { class: 'dg-fx', 'aria-hidden': 'true' });
  const save = el('button', { type: 'button', class: 'btn dg-save', 'data-testid': 'dg-save', onclick: download }, el('span', { class: 'icon', html: ICONS.save }), 'Save');
  const dock = el('div', { class: 'dg-dock', hidden: true }, el('div', { class: 'dg-result', 'data-result-dock': '' }), save);

  root.classList.add('g-drawguess');
  root.classList.toggle('is-many', many);
  root.style.setProperty('--mine', `var(--p${me})`);
  render(root, scene, mood, gallery, el('div', { class: 'dg-studio' }, easel.node, head, tray, talk), wall.node, fx, dock, wall.viewer);

  // ---------------------------------------------------------------- layout

  let shape = null, drawn = '';
  const put = (node, r) => Object.assign(node.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  function place(still = false) {
    const w = root.clientWidth, h = root.clientHeight;
    if (!w || !h || !model) return;
    shape = plan(w, h, model.total, me === model.artist);
    Object.assign(root.dataset, { shape: shape.wide ? 'wide' : 'tall', tight: shape.tight ? '1' : '', one: shape.one ? '1' : '' });
    for (const [node, box] of [[head, shape.head], [easel.node, shape.paper], [tray, shape.tray], [talk, shape.talk]]) put(node, box);
    easel.resize(shape.paper.w);
    wall.node.classList.toggle('is-away', !show && shape.tight && !shape.wide);
    let named = show; // the word under each frame
    if (show) placeShow(w, h, still);
    else {
      let cells, line = false;
      if (shape.wide) {
        const grid = (head) => fit(model.total, shape.wall, { head, ratio: 0.92, gapX: 12, gapY: 6, max: 190, most: 4 }), tall = many && grid(51);
        line = tall.size >= 84; // and below it who found it
        cells = line ? tall : grid(34);
        named = shape.plates && cells.size >= 84; // unless that would make the pictures tiny
        if (!named) cells = grid(2);
      } else cells = fit(model.total, shape.wall, { head: 0, ratio: 0.93, gapX: 5, gapY: 4, max: 76 });
      wall.place(cells, still);
      if (many) wall.node.classList.toggle('is-badged', !(named && line) && cells.size >= 60);
    }
    wall.node.classList.toggle('has-plates', named);
    const { sign, cable, tray: low } = shape, middle = shape.paper.x + shape.paper.w / 2;
    for (const [k, v] of [['--board', sign.h], ['--drop', sign.y - shape.head.y], ['--cord', sign.y - cable.y - cable.sag]]) head.style.setProperty(k, `${v.toFixed(1)}px`);
    for (const [k, v] of [['--sx', middle], ['--sy', sign.y + sign.h / 2], ['--tx', low.x + low.w / 2], ['--ty', low.y + low.h / 2], ['--tw', low.w]]) mood.style.setProperty(k, `${Math.round(v)}px`);
    fitSign();
    const key = `${w}x${h}${shape.wide}${show}`;
    if (key !== drawn) {
      drawn = key;
      const size = { w: Math.round(w), h: Math.round(h) };
      if (show) gallery.innerHTML = gallerySVG(size.w, size.h, h > 560 ? (w - 780) / 2 : 0, seats.length); else scene.innerHTML = atticSVG({ ...size, seats: seats.length, wide: shape.wide, paper: shape.paper, cable: { ...cable, x: middle, hole: Math.min(118, shape.tight ? 80 : shape.head.w * 0.25) }, shelf: shape.tray.y + shape.tray.h, talk: shape.talk });
    }
    scrollTalk();
  }
  function placeShow(w, h, still) {
    const foot = dock.offsetHeight || 96, wide = w > 700, area = { x: wide ? 34 : 12, y: wide ? 36 : 20, w: w - (wide ? 68 : 24), h: h - foot - (wide ? 58 : 34) };
    const grid = (head) => fit(model.total, area, { head, ratio: 0.9, gapX: wide ? 26 : 12, gapY: wide ? 14 : 8, max: 430 });
    const layout = (more) => {
      const bare = grid((wide ? 40 : 34) + more), full = grid((wide ? 71 : 66) + more), said = full.size > 120 && full.size > bare.size * 0.72; // the wrong guesses, unless they would make everything tiny
      return { more, said, best: said ? full : bare };
    };
    let use = layout(0);
    if (many) { // one more line that says who found it, or only a flag on the frame
      const line = layout(19), fits = line.best.size > use.best.size * 0.8;
      if (fits) use = line;
      wall.node.classList.toggle('is-badged', !fits);
      wall.node.classList.toggle('is-narrow', use.best.size < 150);
    }
    const { more, said, best } = use, font = clamp(best.size * 0.06, shape.tight ? 12 : 13, 18);
    wall.node.classList.toggle('has-said', said);
    wall.node.style.setProperty('--word', `${font.toFixed(1)}px`);
    wall.node.style.setProperty('--lines', clamp(Math.floor((best.below - best.size * 0.022 - (said ? 39 : 10) - more) / (font * 1.12)), 1, 4));
    wall.place(best, still);
  }
  const watcher = new ResizeObserver(() => place(true));
  watcher.observe(root);

  // ---------------------------------------------------------------- a finished drawing

  function celebrate(entry, last) {
    const missed = last.how === 'time' ? 'Time is up' : last.how === 'giveup' ? `${many ? 'Everybody' : Name(last.seat)} gave up` : last.how === 'away' ? `${Name(last.seat)} is gone` : '';
    finale = { entry, timer: later(finishFinale, calm.matches ? 1300 : FINALE_MS) };
    easel.finish({ text: entry.text, note: !entry.lit ? missed : many && entry.finders.length ? `${names(entry.finders.map(Name))} found it` : '', lit: entry.lit });
    if (entry.lit) { api.sound('cheer'); burst(); root.dataset.cat = 'awake'; later(() => { delete root.dataset.cat; }, 3600); } else api.sound('unflag');
  }
  /** To the wall with it. At once if the next drawing has begun already. */
  function finishFinale() {
    if (!finale) return;
    const { entry, timer } = finale;
    clearTimeout(timer);
    timers.delete(timer);
    finale = null;
    easel.settle();
    const box = easel.node.getBoundingClientRect(), home = root.getBoundingClientRect();
    wall.hang(entry, easel.ctx, { x: box.x - home.x, y: box.y - home.y, width: box.width, height: box.height }, fx, () => { if (!dead && model.phase === 'over') openShow(); });
    if (model.phase !== 'draw') blankSheet(true);
    paintLight();
  }
  function blankSheet(fresh) {
    easel.show(null);
    paperOf(model.artist);
    easel.announce(model.phase === 'choose' ? model.twist : null);
    if (fresh && !calm.matches) easel.node.animate([{ transform: 'translateY(-26px) rotate(-1.4deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  /** With several the tapes and the pencil have the colour of whoever draws. */
  function paperOf(seat) { if (many) easel.node.style.setProperty('--pen', `var(--p${seat})`); }
  /** The artist wants other cards: the sheet falls off the easel. */
  function dropSheet() {
    if (calm.matches || !shape) return;
    const copy = createCanvas({ width: 480, height: 360 }), r = shape.paper;
    copy.ctx.drawImage(easel.ctx.canvas, 0, 0, 480, 360);
    const sheet = el('div', { class: 'dg-flying', style: { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` } }, copy.canvas);
    fx.append(sheet);
    sheet.animate([{ transform: 'none' }, { transform: `translate(${r.w * 0.06}px, ${root.clientHeight}px) rotate(14deg)` }], { duration: 650, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' });
    later(() => sheet.remove(), 660);
  }

  /** Paint in everybody's colours, and confetti. */
  function burst() {
    if (calm.matches || !shape) return;
    const { x, y, w, h } = shape.paper, size = Math.min(w, h) * 0.34;
    for (const [i, [px, py]] of [[0.02, 0.1], [0.96, 0.2], [0.05, 0.8], [0.94, 0.78]].entries()) {
      const node = el('span', { class: 'dg-splat', html: splat(i, `var(--p${i % seats.length})`), style: { left: `${x + px * w - size / 2}px`, top: `${y + py * h - size / 2}px`, width: `${size}px`, '--turn': `${i * 67}deg`, '--delay': `${i * 70}ms` } });
      fx.append(node);
      later(() => node.remove(), FINALE_MS);
    }
    const colours = [...seats.map((seat) => `var(--p${seat})`), 'var(--accent)', '#fbf4e4'];
    for (let i = 0; i < 44; i++) {
      const side = i % 2 ? 1 : -1, bit = el('i', { class: 'dg-bit', style: { left: `${x + w / 2 + side * w * 0.42}px`, top: `${y + h * 0.8}px`, background: colours[i % colours.length], width: `${7 + (i % 3) * 3}px`, height: `${10 + (i % 4) * 2}px`, borderRadius: i % 5 ? '2px' : '50%' } });
      fx.append(bit);
      const dx = -side * w * (0.1 + Math.random() * 0.75), up = -h * (0.45 + Math.random() * 0.55), turn = 300 + Math.random() * 700;
      bit.animate([
        { transform: 'none', opacity: 1, easing: 'cubic-bezier(.1,.7,.4,1)' },
        { transform: `translate(${dx * 0.7}px, ${up}px) rotate(${turn * 0.5}deg) rotateX(${turn}deg)`, opacity: 1, offset: 0.42, easing: 'cubic-bezier(.4,0,.9,.6)' },
        { transform: `translate(${dx}px, ${h * 0.35}px) rotate(${turn}deg) rotateX(${turn * 2}deg)`, opacity: 0 },
      ], { duration: 1500 + Math.random() * 700, delay: (i % 6) * 30, fill: 'both' });
      later(() => bit.remove(), 2500);
    }
  }

  // ---------------------------------------------------------------- the exhibition

  function openShow() {
    if (show) return;
    show = true;
    root.dataset.phase = 'show';
    dock.hidden = false;
    const lit = model.wall.filter((e) => e.lit).length;
    api.result({ tone: 'neutral', title: 'The exhibition', subtitle: `${lit} of ${model.wall.length} found` });
    dock.querySelector('.result-actions')?.append(save); // one row of buttons
    paintLight();
    place();
  }
  async function download() {
    if (save.disabled) return;
    save.disabled = true;
    const colours = seats.map((i) => getComputedStyle(root).getPropertyValue(`--p${i}`).trim());
    try { await savePoster({ entries: model.wall, get: ink.get, names: seats.map((i) => line(api.players[i]?.name)), colours }); } catch { api.toast('The picture could not be saved', { tone: 'bad' }); }
    save.disabled = false;
  }

  // ---------------------------------------------------------------- whose turn it is, and the line at the top

  /** The light of the room: on my cards, on the partner's sign, or on the paper while somebody draws. */
  function paintLight() {
    const mine = model.artist === me;
    root.dataset.light = show || model.phase !== 'choose' || (finale && !mine) ? 'paper' : mine ? 'mine' : 'theirs';
  }
  /** The name stands above the verb where one line is too short. The sign hangs over the paper, also where the line at the top is longer than that. */
  function fitSign() {
    const sign = status.querySelector('.dg-sign');
    status.style.translate = '';
    if (!sign || !shape) return;
    sign.classList.remove('is-two');
    const text = sign.querySelector('b'), last = sign.lastElementChild;
    if (last.offsetLeft + last.offsetWidth - text.offsetLeft > sign.clientWidth - 2 * parseFloat(getComputedStyle(sign).paddingLeft) + 1) sign.classList.add('is-two');
    if (!shape.tight || !shape.wide) return;
    const box = status.getBoundingClientRect(), start = badge.hidden ? shape.head.x : badge.getBoundingClientRect().right - root.getBoundingClientRect().left + 8;
    status.style.translate = `${Math.round(Math.max(start, shape.paper.x + shape.paper.w / 2 - box.width / 2) - box.left + root.getBoundingClientRect().left)}px 0`;
  }
  /** `called`: it has just become my turn. */
  function paintHead(called = false) {
    const { phase, artist, twist, parts } = model, mine = artist === me;
    badge.hidden = !twist || phase !== 'draw'; // before that the empty sheet shows it
    if (badge.dataset.id !== (twist ?? '')) { badge.dataset.id = twist ?? ''; render(badge, el('span', { html: twistSVG(twist) }), el('b', {}, twist ? TWIST_NAMES[twist] : '')); }
    newCards.hidden = !(mine && phase !== 'over');
    giveUp.hidden = !(!mine && phase === 'draw');
    if (many) paintVotes();
    const key = JSON.stringify([phase, artist, parts, Name(artist)]);
    if (status.dataset.key === key) return;
    status.dataset.key = key;
    status.dataset.kind = phase === 'draw' && mine ? 'word' : phase === 'choose' && mine ? 'turn' : 'wait';
    if (phase === 'over') return render(status);
    // Two parts to find: a number for each on the artist's side, a lamp for each on the other.
    const two = parts.length > 1, bulb = () => el('span', { class: 'dg-bulb', html: ICONS.bulb }), choosing = phase === 'choose';
    if (choosing || (!mine && !parts.some((p) => p.found))) {
      return render(status, el('div', { class: called ? 'dg-sign is-new' : 'dg-sign' }, el('i', { class: 'dg-cord' }), el('i', { class: 'dg-cord' }),
        el('b', {}, choosing && mine ? 'Your turn' : [el('span', {}, Name(artist)), choosing ? ' is choosing' : ' is drawing']), !choosing && two && parts.map(bulb)));
    }
    return render(status, parts.map((p, i) => (mine || p.found
      ? el('span', { class: 'dg-part', 'data-found': p.found ? '1' : null, 'data-testid': `dg-part-${i}` }, p.found ? bulb() : two && el('i', { class: 'dg-number' }, i + 1), el('b', {}, p.text))
      : el('span', { class: 'dg-who' }, bulb()))));
  }

  /** With several who guess all of them have to want it. How many do stands on the button, and who that is at the end of the guesses, where the artist sees it, too. */
  function paintVotes() {
    const { quit, away, artist, phase } = model, all = seats.filter((seat) => seat !== artist && !away[seat]).length, want = phase === 'draw' ? quit : [], mine = want.includes(me);
    giveUp.setAttribute('aria-pressed', String(mine));
    giveUp.title = want.length ? `Give up: ${want.length} of ${all}` : 'Give up';
    votes.hidden = !want.length;
    render(votes, `${want.length}/${all}`);
    const text = want.length ? `${names([...want].sort((a, b) => (b === me) - (a === me) || a - b).map(Name))} ${mine || want.length > 1 ? 'want' : 'wants'} to give up` : '', word = wish.querySelector('b');
    if (word.textContent !== text) render(word, text);
    if (wish.hidden === !!want.length) { wish.hidden = !want.length; if (want.length) scrollTalk(); }
  }

  let clockTimer = 0, rang = -Infinity;
  function paintClock() {
    clearTimeout(clockTimer);
    const { endsAt, phase, d } = model;
    clock.hidden = !(phase === 'draw' && endsAt !== null);
    if (clock.hidden) return;
    const left = Math.min(endsAt - api.now(), 6e6), s = Math.max(0, Math.ceil(left / 1000));
    render(clock, el('span', { html: ICONS.clock }), el('b', {}, s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : s));
    clock.classList.toggle('is-low', s <= 10);
    clockTimer = setTimeout(paintClock, left <= 0 ? 400 : Math.min(60_000, (left % 1000) + 20));
    // The host's clock decides and may be a moment behind mine, so ask again, but not in a loop: every answer comes through here.
    if (left <= 0 && performance.now() - rang > 390) { rang = performance.now(); api.dispatch({ type: 'time', d }); }
  }

  /** The bottle of the "Little ink" twist empties for both. */
  let levelTimer = 0;
  function level() {
    if (levelTimer || model?.twist !== 'ink') return;
    levelTimer = setTimeout(() => { levelTimer = 0; badge.style.setProperty('--level', easel.bottle.toFixed(3)); }, 120);
  }

  // ---------------------------------------------------------------- the tray

  function paintTray(fresh) {
    const { phase, artist } = model, mine = artist === me;
    const what = phase === 'over' ? 'none' : !mine ? 'form' : phase === 'choose' ? 'cards' : 'tools';
    if (tray.dataset.what !== what) { tray.dataset.what = what; appeared = performance.now(); }
    cards.hidden = what !== 'cards';
    tools.node.hidden = what !== 'tools';
    form.hidden = what !== 'form';
    if (what === 'cards') {
      const key = JSON.stringify([model.deal, model.cards]);
      if (cards.dataset.key !== key) {
        cards.dataset.key = key;
        appeared = performance.now();
        render(cards, (model.cards ?? []).map((c, i) => el('button', { type: 'button', class: 'dg-card', 'data-kind': c.kind, 'data-testid': `dg-card-${i}`, style: { '--i': i }, onclick: () => { if (performance.now() - appeared > GUARD_MS) api.dispatch({ type: 'pick', deal: model.deal, card: i }); } },
          el('span', { class: 'dg-card-icon', html: KIND_ICONS[c.kind] }), el('b', {}, c.text))));
      }
    }
    const open = what === 'form' && phase === 'draw';
    if (input.disabled === open) {
      input.disabled = !open;
      send.disabled = !open;
      if (!open) { input.value = ''; input.blur(); } else if (fine.matches && !wall.isViewing) input.focus({ preventScroll: true });
    }
    if (fresh && what !== 'form') input.blur();
  }

  function sendGuess() {
    const text = tidy(input.value);
    if (!text || model.phase !== 'draw' || model.artist === me) return;
    input.value = '';
    const twin = [...model.guesses, ...pending].find((g) => sameGuess(g.text, text));
    if (twin) return nudge(twin);
    const { d } = model;
    api.dispatch({ type: 'guess', d, text });
    if (model.phase !== 'draw' || model.d !== d || model.guesses.some((g) => sameGuess(g.text, text))) return; // I am the host: done already
    pending.push({ id: `p${text}`, text, hot: false, hit: 0, by: me });
    api.sound('pop');
    paintTalk();
    scrollTalk();
  }

  // ---------------------------------------------------------------- guesses

  const rows = new Map(); // id -> { node, text, … }
  const mini = (cls, testid, label, html, action, extra) => el('button', { type: 'button', class: `dg-mini ${cls}`, 'data-testid': testid, 'aria-label': label, title: label, onclick: () => { if (performance.now() - shifted > 250) action(); } }, el('span', { html }), extra);
  function row(g) {
    const node = el('li', { class: 'dg-said-row', style: { '--lean': `${((g.text.length * 7) % 5 - 2) * 0.55}deg` } }, el('span', { class: 'dg-bubble' }, el('span', { class: 'dg-bubble-icon' }), many && [el('span', { class: 'dg-flag' }), el('span', { class: 'dg-name' })], el('b', {}, g.text)));
    if (many) wish.before(node); else talk.append(node);
    return { node, text: g.text, icon: node.querySelector('.dg-bubble-icon'), key: '', from: '' };
  }
  /** Whose guess it is. If two had the same idea at the same moment, my bubble may turn out to be theirs. */
  function sign(r, seat) {
    const from = `${Name(seat)} ${seat} ${api.players[seat]?.flag} ${api.players[seat]?.color}`;
    if (r.from === from) return;
    r.from = from;
    r.node.style.setProperty('--guesser', `var(--p${seat})`);
    r.node.querySelector('.dg-flag').innerHTML = flag(seat);
    render(r.node.querySelector('.dg-name'), Name(seat));
  }
  function paintTalk() {
    const { guesses, phase, parts, d } = model, author = phase === 'draw' ? model.artist : model.wall.at(-1)?.artist ?? null, judge = author === me && phase !== 'over';
    if (!many) root.style.setProperty('--guesser', `var(--p${1 - (author ?? model.artist)})`);
    else if (!wish.parentNode) talk.append(wish);
    // A guess that was shown right away keeps its bubble when the host confirms it.
    for (const g of guesses) if (!rows.has(g.id)) for (const [id, r] of rows) if (typeof id === 'string' && sameGuess(r.text, g.text)) { rows.delete(id); rows.set(g.id, r); break; }
    const list = [...guesses, ...pending], keep = new Set(list.map((g) => g.id));
    for (const [id, r] of rows) if (!keep.has(id)) { rows.delete(id); r.node.remove(); if (list.length) shifted = performance.now(); }
    for (const g of list) {
      let r = rows.get(g.id);
      if (!r) { r = row(g); rows.set(g.id, r); }
      if (many) sign(r, g.by);
      const key = JSON.stringify([g.id, g.hot, g.hit, judge, phase, parts.map((p) => p.found)]);
      if (r.key === key) continue;
      r.key = key;
      Object.assign(r.node.dataset, { testid: `dg-guess-${g.id}`, hot: g.hot ? '1' : '', hit: g.hit ? '1' : '' });
      r.icon.innerHTML = g.hit ? ICONS.bulb : g.hot ? ICONS.flame : '';
      r.node.querySelector('.dg-minis')?.remove();
      if (!judge || typeof g.id !== 'number') continue;
      const two = parts.length > 1, minis = el('span', { class: 'dg-minis' });
      if (phase === 'draw') parts.forEach((p, part) => {
        if (!p.found && !(g.hit & (1 << part))) minis.append(mini('dg-tick', two ? `dg-tick-${g.id}-${part}` : `dg-tick-${g.id}`, two ? `Accept for part ${part + 1}` : 'Accept', ICONS.tick, () => api.dispatch({ type: 'tick', d, id: g.id, part }), two && el('i', {}, part + 1)));
      });
      if (!g.hit) { const b = mini('dg-flame', `dg-flame-${g.id}`, 'Flame', ICONS.flame, () => api.dispatch({ type: 'flame', d, id: g.id })); b.setAttribute('aria-pressed', String(g.hot)); minis.append(b); }
      if (minis.childElementCount) r.node.append(minis);
    }
  }
  function scrollTalk() {
    const { scrollTop, scrollLeft } = talk;
    talk.scrollTop = talk.scrollHeight;
    talk.scrollLeft = talk.scrollWidth;
    if (talk.scrollTop !== scrollTop || talk.scrollLeft !== scrollLeft) shifted = performance.now(); // a click that was meant for another guess
  }
  function nudge({ id }) {
    const r = rows.get(id);
    r?.node.scrollIntoView({ block: 'nearest' });
    r?.node.querySelector('.dg-bubble').animate([{ rotate: '0deg' }, { rotate: '-5deg' }, { rotate: '5deg' }, { rotate: '-3deg' }, { rotate: '0deg' }], { duration: 380 });
    api.sound();
  }

  // ---------------------------------------------------------------- every change of the state

  function update(raw, info = {}) {
    const was = model, s = read(raw, seats.length);
    // The partner's page coming back brings everything once more. If it is still the same drawing, the brush stays where it is.
    const same = !!was && was.tag === s.tag && was.phase === s.phase && was.d === s.d;
    // Has just the drawing on my easel ended meanwhile, because somebody's page was asleep? Then I see how, as always.
    const ended = !!was && was.tag === s.tag && was.phase === 'draw' && s.wall.length === was.wall.length + 1 && s.wall.at(-1).d === was.d;
    const first = !was || was.tag !== s.tag || (info.initial && !same && !ended);
    model = s;
    ink.follow({ tag: s.tag, drawing: s.phase === 'draw' ? { d: s.d, by: s.artist } : null, wall: s.wall.map((w) => ({ d: w.d, by: w.artist })) }, info.initial === true);
    const news = !first && s.last.n > was.last.n, { last } = s, turned = !was || was.phase !== s.phase || was.artist !== s.artist || was.total !== s.total;
    root.dataset.phase = show ? 'show' : s.phase;
    root.dataset.role = s.artist === me ? 'artist' : 'guesser';
    const waited = pending.length;
    pending = first || was.d !== s.d || was.phase !== s.phase ? [] : pending.filter((p) => !s.guesses.some((g) => sameGuess(g.text, p.text)));
    if (turned) place();

    const added = !first && s.wall.length > was.wall.length ? s.wall.at(-1) : null;
    if (s.phase === 'draw' && (first || was.phase !== 'draw' || was.d !== s.d)) {
      finishFinale();
      wall.closeViewer();
      tools.reset(s.twist);
      badge.style.setProperty('--level', '1');
      easel.show(ink.get(s.d), { mine: s.artist === me, live: true, twist: s.twist });
      if (news) api.sound('card');
      paperOf(s.artist);
      level();
    } else if (added) {
      finishFinale();
      celebrate(added, last);
    } else if (!first && was.phase === 'draw' && s.phase === 'choose') {
      dropSheet();
      api.sound('card');
      blankSheet(true);
    } else if (first) {
      finale = null;
      if (s.phase !== 'draw') blankSheet(false);
    }

    wall.sync(s.wall, s.total, finale?.entry.d ?? null);
    if (turned) place(); // new frames, if the number of drawings changed
    root.style.setProperty('--turn', `var(--p${s.artist})`);
    paintHead(!first && s.phase === 'choose' && s.artist === me && was.artist !== me);
    paintLight();
    paintTray(turned);
    paintClock();
    fitSign(); // everything beside it is in its place now
    const count = talk.childElementCount;
    paintTalk();
    if (talk.childElementCount > count) scrollTalk();

    if (news) {
      if (last.type === 'cards') api.sound('card');
      if (last.type === 'guess' && pending.length === waited) api.sound('pop'); // my own one has sounded already
      if (last.type === 'part') api.sound('clue');
      if (last.type === 'flame' && last.on) api.sound('flame');
    }
    if (s.phase === 'over' && (first || (!added && !finale && !wall.isFlying))) openShow(); // the others have left while nothing was on the easel
    for (const seat of seats) {
      const draws = seat === s.artist, busy = !s.away[seat] && (s.phase === 'draw' || (s.phase === 'choose' && draws));
      root.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark: busy ? 'turn' : null, label: !busy ? '' : draws ? (s.phase === 'draw' ? 'Drawing' : 'Choosing') : s.quit.includes(seat) ? 'Wants to give up' : 'Guessing' } }));
    }
  }

  // ---------------------------------------------------------------- the rest of the world

  offs.push(api.on('dg', (m, seat) => ink.receive(m, seat)));
  offs.push(api.onPlayers((players) => {
    for (const seat of others) {
      const now = players[seat]?.connected ?? false;
      if (now === online.has(seat)) continue;
      if (now) { online.add(seat); ink.met(seat); } else { online.delete(seat); ink.lost(seat); }
    }
    if (model) { paintHead(); fitSign(); if (many) paintTalk(); wall.sync(model.wall, model.total, finale?.entry.d ?? null); }
  }));
  const onKey = (e) => {
    if (!model || e.defaultPrevented || document.querySelector('dialog[open]')) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z' && model.phase === 'draw' && model.artist === me) { e.preventDefault(); easel.undo(); return; }
    // Typing goes to the guess, wherever the focus is.
    if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey && !input.disabled && !form.hidden && !wall.isViewing && !document.activeElement?.closest('input, textarea, select')) input.focus({ preventScroll: true });
  };
  const onHide = () => ink.save();
  document.addEventListener('keydown', onKey);
  window.addEventListener('pagehide', onHide);
  // Safari has no event for an emptied canvas (canvas.js), and it would happen in the background. So everything is painted once more when the page is shown again, as soon as the browser is awake.
  const onShow = () => { if (!document.hidden) later(() => { easel.repaint(); wall.repaint(); }, 300); };
  document.addEventListener('visibilitychange', onShow);
  // The very first fill is slow, so it happens here, off screen, and not under somebody's pen.
  const warm = setTimeout(() => { if (wall.isSettled && !wall.isViewing) { wall.studio.start({ ops: [{ k: 's', c: 1, s: 1, f: 0, p: 'BkBkCgCg', work: 0 }, { k: 'f', c: 2, p: 'IAIA', work: 0 }] }); wall.studio.step(Infinity, Infinity); } wall.queue(); }, 1500);

  let greeted = false;
  return {
    update(state, info) {
      update(state, info);
      if (!greeted) { greeted = true; ink.hello(); }
    },
    destroy() {
      dead = true;
      ink.destroy(); easel.destroy(); wall.destroy(); watcher.disconnect();
      for (const off of offs) off();
      for (const id of timers) clearTimeout(id);
      clearTimeout(clockTimer); clearTimeout(levelTimer); clearTimeout(warm);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onShow);
      for (const seat of seats) root.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark: null, label: '' } }));
      root.classList.remove('g-drawguess', 'is-many');
      for (const key of ['shape', 'tight', 'one', 'phase', 'role', 'cat', 'light']) delete root.dataset[key];
      for (const key of ['--mine', '--guesser', '--turn']) root.style.removeProperty(key);
    },
  };
}
